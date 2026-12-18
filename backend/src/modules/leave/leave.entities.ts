import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Relation, UpdateDateColumn } from 'typeorm';
import { Employee } from '../employees/entities/employee.entity';

const num = { to: (v: number | null) => v, from: (v: string | null) => (v === null ? null : Number(v)) };

/** Loại nghỉ: phép năm, ốm, cưới, tang… */
@Entity('leave_types')
export class LeaveType {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ length: 20 })
  code!: string;

  @Column({ length: 100 })
  name!: string;

  /** Công ty trả lương những ngày nghỉ này (tính đủ công trên bảng công) */
  @Column({ default: true })
  paid!: boolean;

  /** Trừ vào quỹ phép năm */
  @Column({ default: false })
  deductsBalance!: boolean;

  /** Số ngày tối đa mỗi lần nghỉ (vd cưới 3 ngày); null = không giới hạn */
  @Column({ type: 'numeric', precision: 5, scale: 1, nullable: true, transformer: num })
  maxDays?: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description?: string | null;

  @Column({ length: 20, default: 'cyan' })
  color!: string;

  @Column({ default: true })
  isActive!: boolean;

  @Column({ type: 'int', default: 0 })
  sortOrder!: number;
}

export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'CANCELLED';
/** FULL cả ngày; AM chỉ buổi sáng; PM chỉ buổi chiều */
export type DayPart = 'FULL' | 'AM' | 'PM';

/** Bản sao gọn của đơn nghỉ (đơn gốc nằm ở approval_requests) để tra theo ngày, tính phép, ghi vào bảng công */
@Entity('leaves')
@Index(['employeeId', 'startDate', 'endDate'])
export class Leave {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'uuid' })
  requestId!: string;

  @Column({ length: 30 })
  code!: string;

  @Column({ type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employeeId' })
  employee?: Relation<Employee>;

  @Column({ type: 'uuid' })
  leaveTypeId!: string;

  @ManyToOne(() => LeaveType, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'leaveTypeId' })
  leaveType?: Relation<LeaveType>;

  @Column({ type: 'date' })
  startDate!: string;

  @Column({ type: 'date' })
  endDate!: string;

  /** Phần nghỉ của ngày đầu (FULL hoặc PM) và ngày cuối (FULL hoặc AM); nghỉ 1 ngày thì dùng startPart */
  @Column({ type: 'varchar', length: 4, default: 'FULL' })
  startPart!: DayPart;

  @Column({ type: 'varchar', length: 4, default: 'FULL' })
  endPart!: DayPart;

  @Column({ type: 'numeric', precision: 5, scale: 1, transformer: num })
  days!: number;

  @Column({ type: 'varchar', length: 20 })
  status!: LeaveStatus;

  @Column({ type: 'text', nullable: true })
  reason?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

/** HR cộng / trừ phép thủ công cho một năm */
@Entity('leave_adjustments')
@Index(['employeeId', 'year'])
export class LeaveAdjustment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  employeeId!: string;

  @Column({ type: 'int' })
  year!: number;

  @Column({ type: 'numeric', precision: 5, scale: 1, transformer: num })
  days!: number;

  @Column({ length: 255 })
  reason!: string;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Loại nghỉ mặc định theo Bộ luật Lao động 2019 (Điều 113, 115) */
export const DEFAULT_LEAVE_TYPES: Partial<LeaveType>[] = [
  { code: 'PN', name: 'Phép năm', paid: true, deductsBalance: true, color: 'blue', sortOrder: 1, description: 'Trừ vào quỹ phép năm' },
  { code: 'OM', name: 'Nghỉ ốm', paid: false, deductsBalance: false, color: 'pink', sortOrder: 2, description: 'BHXH chi trả theo chế độ ốm đau, cần giấy của cơ sở y tế' },
  { code: 'CO', name: 'Con ốm', paid: false, deductsBalance: false, color: 'orange', sortOrder: 3, description: 'BHXH chi trả chế độ chăm con ốm' },
  { code: 'TS', name: 'Thai sản', paid: false, deductsBalance: false, color: 'violet', sortOrder: 4, description: 'BHXH chi trả chế độ thai sản' },
  { code: 'KH', name: 'Kết hôn', paid: true, deductsBalance: false, maxDays: 3, color: 'green', sortOrder: 5, description: 'Bản thân kết hôn: 3 ngày hưởng lương' },
  { code: 'CKH', name: 'Con kết hôn', paid: true, deductsBalance: false, maxDays: 1, color: 'green', sortOrder: 6, description: 'Con đẻ, con nuôi kết hôn: 1 ngày hưởng lương' },
  { code: 'TANG', name: 'Tang', paid: true, deductsBalance: false, maxDays: 3, color: 'amber', sortOrder: 7, description: 'Cha, mẹ, vợ/chồng, con chết: 3 ngày hưởng lương' },
  { code: 'NB', name: 'Nghỉ bù', paid: true, deductsBalance: false, color: 'blue', sortOrder: 8, description: 'Nghỉ bù cho ngày đã làm thêm, trực lễ' },
  { code: 'KL', name: 'Nghỉ không lương', paid: false, deductsBalance: false, color: 'cyan', sortOrder: 9, description: 'Việc riêng khác, thoả thuận với công ty' },
];

/** Phần ngày nghỉ của một đơn vào một ngày: 1 cả ngày, 0.5 nửa ngày, 0 ngoài khoảng */
export function leaveFraction(l: Pick<Leave, 'startDate' | 'endDate' | 'startPart' | 'endPart'>, date: string) {
  if (date < l.startDate || date > l.endDate) return 0;
  if (l.startDate === l.endDate) return l.startPart === 'FULL' ? 1 : 0.5;
  if (date === l.startDate && l.startPart === 'PM') return 0.5;
  if (date === l.endDate && l.endPart === 'AM') return 0.5;
  return 1;
}

/** Buổi nghỉ của một đơn vào một ngày, dùng để kiểm tra trùng (sáng nghỉ đơn này, chiều nghỉ đơn kia thì không trùng) */
export function leaveSlots(l: Pick<Leave, 'startDate' | 'endDate' | 'startPart' | 'endPart'>, date: string): ('AM' | 'PM')[] {
  if (date < l.startDate || date > l.endDate) return [];
  const part = l.startDate === l.endDate ? l.startPart : date === l.startDate ? l.startPart : date === l.endDate ? l.endPart : 'FULL';
  return part === 'FULL' ? ['AM', 'PM'] : [part];
}
