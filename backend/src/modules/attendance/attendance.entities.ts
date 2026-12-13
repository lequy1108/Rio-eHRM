import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn, Relation, UpdateDateColumn } from 'typeorm';
import { Employee } from '../employees/entities/employee.entity';

const num = { to: (v: number | null) => v, from: (v: string | null) => (v === null ? null : Number(v)) };

/** Ca làm việc. Giờ dạng 'HH:mm' theo giờ Việt Nam; giờ ra nhỏ hơn giờ vào = ca qua đêm */
@Entity('shifts')
export class Shift {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ length: 20 })
  code!: string;

  @Column({ length: 100 })
  name!: string;

  @Column({ length: 5 })
  startTime!: string;

  @Column({ length: 5 })
  endTime!: string;

  @Column({ type: 'varchar', length: 5, nullable: true })
  breakStart?: string | null;

  @Column({ type: 'varchar', length: 5, nullable: true })
  breakEnd?: string | null;

  /** Số công của ca khi làm đủ, vd 1 hoặc 0.5 */
  @Column({ type: 'numeric', precision: 4, scale: 2, default: 1, transformer: num })
  workValue!: number;

  /** Số phút đi muộn được bỏ qua */
  @Column({ type: 'int', default: 0 })
  lateGrace!: number;

  /** Số phút về sớm được bỏ qua */
  @Column({ type: 'int', default: 0 })
  earlyGrace!: number;

  /** Màu hiển thị: blue, violet, pink, orange, green, amber, cyan */
  @Column({ length: 20, default: 'blue' })
  color!: string;

  @Column({ default: true })
  isActive!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

export type AssignTarget = 'DEPARTMENT' | 'EMPLOYEE';

/** Gán ca cho phòng ban hoặc nhân viên từ một ngày. Ưu tiên: nhân viên > phòng ban (gần nhất trong cây) > ca mặc định */
@Entity('shift_assignments')
@Index(['targetType', 'targetId', 'effectiveFrom'])
export class ShiftAssignment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  targetType!: AssignTarget;

  @Column({ type: 'uuid' })
  targetId!: string;

  @Column({ type: 'uuid' })
  shiftId!: string;

  @ManyToOne(() => Shift, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'shiftId' })
  shift?: Relation<Shift>;

  /** Ngày làm việc, 1 = Thứ 2 … 7 = Chủ nhật */
  @Column({ length: 20, default: '1,2,3,4,5' })
  workDays!: string;

  @Column({ type: 'date' })
  effectiveFrom!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

export type PunchSource = 'WEB' | 'MANUAL' | 'EXPLANATION' | 'DEVICE';

/** Mỗi lần chấm (bấm nút, sửa tay, giải trình được duyệt) */
@Entity('attendance_logs')
@Index(['employeeId', 'workDate'])
export class AttendanceLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  employeeId!: string;

  @Column({ type: 'date' })
  workDate!: string;

  @Column({ type: 'timestamptz' })
  time!: Date;

  @Column({ type: 'varchar', length: 20 })
  source!: PunchSource;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note?: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdBy?: string | null;

  /** Bản ghi bị thay bằng sửa tay / giải trình thì không tính nữa */
  @Column({ default: false })
  voided!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Giờ vào/ra của một ngày (tổng hợp từ log hoặc sửa tay). Công, đi muộn… tính lại khi đọc theo ca */
@Entity('attendance_days')
export class AttendanceDay {
  @PrimaryColumn({ type: 'uuid' })
  employeeId!: string;

  @PrimaryColumn({ type: 'date' })
  workDate!: string;

  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employeeId' })
  employee?: Relation<Employee>;

  @Column({ type: 'timestamptz', nullable: true })
  checkIn?: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  checkOut?: Date | null;

  /** HR sửa tay: công cố định (null = tính theo giờ) */
  @Column({ type: 'numeric', precision: 4, scale: 2, nullable: true, transformer: num })
  manualWorkValue?: number | null;

  @Column({ default: false })
  manual!: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note?: string | null;

  @Column({ type: 'uuid', nullable: true })
  editedBy?: string | null;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

/** Tháng đã chốt công: không ai chấm bù, sửa hay duyệt giải trình được nữa */
@Entity('attendance_periods')
export class AttendancePeriod {
  @PrimaryColumn({ length: 7 })
  month!: string;

  @Column({ type: 'uuid', nullable: true })
  lockedBy?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  lockedAt!: Date;
}
