import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { ApproverType } from '../approvals/approval.entities';
import { ApprovalTypes } from '../approvals/approval-types';
import type { DayPart } from './leave.entities';
import { LeaveService } from './leave.service';

export const LEAVE_REQUEST = 'LEAVE_REQUEST';

export interface LeavePayload {
  leaveTypeId: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  paid: boolean;
  deductsBalance: boolean;
  startDate: string;
  endDate: string;
  startPart: DayPart;
  endPart: DayPart;
  days: number;
  reason: string;
  /** Phép còn có thể dùng lúc gửi, để người duyệt tham khảo */
  available: number | null;
}

const PART: Record<DayPart, string> = { FULL: '', AM: ' (sáng)', PM: ' (chiều)' };
const dm = (d: string) => d.split('-').reverse().slice(0, 2).join('/');

/** Đơn xin nghỉ. Trạng thái đơn được chép sang bảng leaves để tính phép và ghi vào bảng công */
@Injectable()
export class LeaveRequestType implements OnModuleInit {
  constructor(
    private readonly types: ApprovalTypes,
    private readonly leave: LeaveService,
  ) {}

  onModuleInit() {
    this.types.register<LeavePayload>({
      type: LEAVE_REQUEST,
      label: 'Nghỉ phép',
      description: 'Nghỉ phép năm, ốm, cưới, tang, không lương…; duyệt xong ngày nghỉ được ghi vào bảng công',
      conditionFields: [
        { key: 'days', label: 'Số ngày nghỉ', type: 'number' },
        { key: 'unpaid', label: 'Nghỉ không lương', type: 'boolean' },
      ],
      defaultSteps: [{ name: 'Quản lý duyệt', approverType: ApproverType.MANAGER }],
      prepare: async (raw, { employeeId }) => {
        const p = (raw ?? {}) as Record<string, unknown>;
        const reason = String(p.reason ?? '').trim();
        if (!reason) throw new BadRequestException('Nhập lý do nghỉ');
        if (reason.length > 500) throw new BadRequestException('Lý do tối đa 500 ký tự');
        const c = await this.leave.check(employeeId, p, { strict: true });
        const r = c.range;
        const when =
          r.startDate === r.endDate
            ? `${dm(r.startDate)}${PART[r.startPart]}`
            : `${dm(r.startDate)}${PART[r.startPart]} – ${dm(r.endDate)}${PART[r.endPart]}`;
        return {
          payload: {
            leaveTypeId: c.type.id,
            leaveTypeCode: c.type.code,
            leaveTypeName: c.type.name,
            paid: c.type.paid,
            deductsBalance: c.type.deductsBalance,
            ...r,
            days: c.total,
            reason,
            available: c.type.deductsBalance ? c.balance.available : null,
          },
          title: `${c.type.name} ${String(c.total).replace('.', ',')} ngày, ${when}`,
        };
      },
      context: (p) => ({ days: p.days, unpaid: !p.paid }),
      onStatusChange: (req) => this.leave.sync(req),
    });
  }
}
