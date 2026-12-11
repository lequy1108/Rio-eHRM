import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { ApproverType } from '../approvals/approval.entities';
import { ApprovalTypes } from '../approvals/approval-types';
import { AttendanceService } from './attendance.service';
import { vnDate } from './time';

export const ATTENDANCE_EXPLAIN = 'ATTENDANCE_EXPLAIN';

export interface ExplainPayload {
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  reason: string;
  /** Giờ đang ghi nhận lúc gửi, để người duyệt so sánh */
  before: { checkIn: string | null; checkOut: string | null; status: string };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Đơn giải trình chấm công (quên chấm, đi muộn có lý do…). Duyệt xong giờ được ghi vào công */
@Injectable()
export class AttendanceExplainType implements OnModuleInit {
  constructor(
    private readonly types: ApprovalTypes,
    private readonly attendance: AttendanceService,
  ) {}

  onModuleInit() {
    this.types.register<ExplainPayload>({
      type: ATTENDANCE_EXPLAIN,
      label: 'Giải trình chấm công',
      description: 'Quên chấm vào/ra, chấm sai giờ; duyệt xong giờ được ghi vào bảng công',
      defaultSteps: [{ name: 'Quản lý duyệt', approverType: ApproverType.MANAGER }],
      prepare: async (raw, { employeeId, userId }) => {
        const p = (raw ?? {}) as Partial<ExplainPayload>;
        const date = String(p.date ?? '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('Chọn ngày cần giải trình');
        if (date > vnDate(new Date())) throw new BadRequestException('Không giải trình cho ngày chưa tới');
        const checkIn = p.checkIn ? String(p.checkIn) : null;
        const checkOut = p.checkOut ? String(p.checkOut) : null;
        if (!checkIn && !checkOut) throw new BadRequestException('Nhập giờ vào hoặc giờ ra');
        if ((checkIn && !HHMM.test(checkIn)) || (checkOut && !HHMM.test(checkOut))) throw new BadRequestException('Giờ dạng HH:mm');
        const reason = String(p.reason ?? '').trim();
        if (!reason) throw new BadRequestException('Nhập lý do');
        if (reason.length > 500) throw new BadRequestException('Lý do tối đa 500 ký tự');
        await this.attendance.assertOpen(date);
        const cur = await this.attendance.dayDetail(employeeId, date, { sub: userId, employeeId } as never, true);
        return {
          payload: { date, checkIn, checkOut, reason, before: { checkIn: cur.day.checkIn, checkOut: cur.day.checkOut, status: cur.day.status } },
          title: `Giải trình chấm công ${date.split('-').reverse().join('/')}`,
        };
      },
      onApproved: async (req, actorId) => {
        const p = req.payload;
        await this.attendance.applyTimes(req.employeeId, p.date, p.checkIn, p.checkOut, 'EXPLANATION', actorId, `Giải trình ${req.code}: ${p.reason}`);
      },
    });
  }
}
