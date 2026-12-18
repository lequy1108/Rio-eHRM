import { Injectable } from '@nestjs/common';
import type { ApprovalRequest, FlowStep } from './approval.entities';

export interface ConditionField {
  key: string;
  label: string;
  type: 'number' | 'boolean';
}

/** Mô tả một loại đơn. Module nghiệp vụ (nghỉ phép, OT…) đăng ký vào ApprovalTypes khi khởi động */
export interface ApprovalTypeDef<P = Record<string, unknown>> {
  type: string;
  label: string;
  description?: string;
  /** Trường dùng được trong điều kiện rẽ nhánh của luồng duyệt */
  conditionFields?: ConditionField[];
  /** Luồng mặc định khi chưa cấu hình */
  defaultSteps: FlowStep[];
  /** Kiểm tra, chuẩn hoá payload khi gửi; ném lỗi nếu không hợp lệ */
  prepare(payload: unknown, ctx: { employeeId: string; userId: string }): Promise<{ payload: P; title: string }>;
  /** Giá trị cho điều kiện rẽ nhánh */
  context?(payload: P): Record<string, unknown>;
  /** Chạy khi đơn được duyệt xong bước cuối */
  onApproved?(req: ApprovalRequest & { payload: P }, actorId: string | null): Promise<void>;
  /** Chạy sau mọi lần đổi trạng thái (gửi, duyệt, từ chối, trả lại, huỷ, gửi lại) để đồng bộ dữ liệu riêng */
  onStatusChange?(req: ApprovalRequest & { payload: P }): Promise<void>;
}

@Injectable()
export class ApprovalTypes {
  private readonly defs = new Map<string, ApprovalTypeDef<never>>();

  register<P>(def: ApprovalTypeDef<P>) {
    this.defs.set(def.type, def as unknown as ApprovalTypeDef<never>);
  }

  get(type: string) {
    return this.defs.get(type) as ApprovalTypeDef<Record<string, unknown>> | undefined;
  }

  list() {
    return [...this.defs.values()].map((d) => ({
      type: d.type,
      label: d.label,
      description: d.description ?? null,
      conditionFields: d.conditionFields ?? [],
      defaultSteps: d.defaultSteps,
    }));
  }
}
