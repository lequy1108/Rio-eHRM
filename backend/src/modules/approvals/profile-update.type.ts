import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { UpdateEmployeeDto } from '../employees/dto/employee.dto';
import { EmployeesService } from '../employees/employees.service';
import { ApproverType } from './approval.entities';
import { ApprovalTypes } from './approval-types';

export const PROFILE_UPDATE = 'PROFILE_UPDATE';

/** Trường nhân viên được tự đề nghị sửa, nhóm theo mục hiển thị */
export const PROFILE_FIELDS: { key: string; label: string; group: string; sensitive?: boolean; kind?: 'date' | 'catalog' | 'marital' }[] = [
  { key: 'phone', label: 'Số điện thoại', group: 'Liên hệ' },
  { key: 'address', label: 'Nơi ở hiện tại', group: 'Liên hệ' },
  { key: 'permanentAddress', label: 'Địa chỉ thường trú', group: 'Liên hệ' },
  { key: 'maritalStatus', label: 'Tình trạng hôn nhân', group: 'Liên hệ', kind: 'marital' },
  { key: 'emergencyContactName', label: 'Người liên hệ khẩn cấp', group: 'Liên hệ khẩn cấp' },
  { key: 'emergencyContactRelation', label: 'Quan hệ', group: 'Liên hệ khẩn cấp' },
  { key: 'emergencyContactPhone', label: 'Số điện thoại khẩn cấp', group: 'Liên hệ khẩn cấp' },
  { key: 'identityNumber', label: 'Số CCCD', group: 'Căn cước công dân' },
  { key: 'identityIssuedDate', label: 'Ngày cấp CCCD', group: 'Căn cước công dân', kind: 'date' },
  { key: 'identityIssuedPlace', label: 'Nơi cấp CCCD', group: 'Căn cước công dân' },
  { key: 'personalTaxCode', label: 'Mã số thuế cá nhân', group: 'Thuế · Ngân hàng', sensitive: true },
  { key: 'bankId', label: 'Ngân hàng', group: 'Thuế · Ngân hàng', sensitive: true, kind: 'catalog' },
  { key: 'bankAccountNumber', label: 'Số tài khoản', group: 'Thuế · Ngân hàng', sensitive: true },
  { key: 'bankAccountName', label: 'Tên chủ tài khoản', group: 'Thuế · Ngân hàng', sensitive: true },
  { key: 'bankBranch', label: 'Chi nhánh', group: 'Thuế · Ngân hàng', sensitive: true },
];
const KEYS = new Set(PROFILE_FIELDS.map((f) => f.key));
const MARITAL: Record<string, string> = { SINGLE: 'Độc thân', MARRIED: 'Đã kết hôn', DIVORCED: 'Ly hôn', WIDOWED: 'Goá' };

export interface ProfileChange {
  key: string;
  label: string;
  before: string | null;
  after: string | null;
  /** Giá trị hiển thị (tên ngân hàng, ngày dd/mm/yyyy…) */
  beforeText: string | null;
  afterText: string | null;
}
export interface ProfilePayload {
  changes: ProfileChange[];
  sensitive: boolean;
}

const norm = (v: unknown) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());
const vnDate = (s: string | null) => (s ? s.slice(0, 10).split('-').reverse().join('/') : null);

/** Loại đơn "Đề nghị cập nhật thông tin cá nhân": duyệt xong thì ghi vào hồ sơ */
@Injectable()
export class ProfileUpdateType implements OnModuleInit {
  constructor(
    private readonly types: ApprovalTypes,
    private readonly employees: EmployeesService,
    private readonly ds: DataSource,
  ) {}

  private async catalogName(id: string | null) {
    if (!id) return null;
    const [row] = await this.ds.query(`SELECT name FROM catalog_items WHERE id = $1`, [id]);
    return (row?.name as string) ?? null;
  }

  private async text(kind: string | undefined, v: string | null) {
    if (v === null) return null;
    if (kind === 'date') return vnDate(v);
    if (kind === 'marital') return MARITAL[v] ?? v;
    if (kind === 'catalog') return this.catalogName(v);
    return v;
  }

  onModuleInit() {
    this.types.register<ProfilePayload>({
      type: PROFILE_UPDATE,
      label: 'Đề nghị cập nhật thông tin',
      description: 'Nhân viên tự sửa thông tin cá nhân, liên hệ, ngân hàng; duyệt xong hồ sơ được cập nhật',
      conditionFields: [{ key: 'sensitive', label: 'Có sửa thông tin thuế, ngân hàng', type: 'boolean' }],
      defaultSteps: [{ name: 'Nhân sự duyệt', approverType: ApproverType.ROLE, roleCode: 'HR' }],
      prepare: async (raw, { employeeId }) => {
        const input = ((raw as { values?: Record<string, unknown> })?.values ?? {}) as Record<string, unknown>;
        const unknown = Object.keys(input).filter((k) => !KEYS.has(k));
        if (unknown.length) throw new BadRequestException(`Không được đề nghị sửa: ${unknown.join(', ')}`);
        const values = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, norm(v)]));
        // Kiểm tra định dạng bằng chính DTO sửa nhân viên
        const errors = await validate(plainToInstance(UpdateEmployeeDto, values), { skipMissingProperties: true });
        const bad = errors.filter((e) => KEYS.has(e.property) && values[e.property] !== null);
        if (bad.length) throw new BadRequestException(bad.flatMap((e) => Object.values(e.constraints ?? {})));
        const emp = await this.employees.findOne(employeeId);
        const changes: ProfileChange[] = [];
        for (const f of PROFILE_FIELDS) {
          if (!(f.key in values)) continue;
          const before = norm((emp as unknown as Record<string, unknown>)[f.key]);
          const after = values[f.key];
          if ((before ?? '').slice(0, f.kind === 'date' ? 10 : undefined) === (after ?? '')) continue;
          changes.push({
            key: f.key,
            label: f.label,
            before,
            after,
            beforeText: await this.text(f.kind, before),
            afterText: await this.text(f.kind, after),
          });
        }
        if (!changes.length) throw new BadRequestException('Chưa có thông tin nào thay đổi');
        const sensitive = changes.some((c) => PROFILE_FIELDS.find((f) => f.key === c.key)?.sensitive);
        return { payload: { changes, sensitive }, title: 'Đề nghị cập nhật thông tin' };
      },
      context: (p) => ({ sensitive: p.sensitive }),
      onApproved: async (req) => {
        const dto = Object.fromEntries(req.payload.changes.map((c) => [c.key, c.after])) as UpdateEmployeeDto;
        await this.employees.update(req.employeeId, dto, { canSensitive: true });
      },
    });
  }
}
