import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Relation, UpdateDateColumn } from 'typeorm';
import { Employee } from '../employees/entities/employee.entity';
import { User } from '../users/entities/user.entity';

/** Ai duyệt một bước */
export enum ApproverType {
  MANAGER = 'MANAGER', // Quản lý trực tiếp của người gửi
  DEPT_HEAD = 'DEPT_HEAD', // Trưởng phòng ban của người gửi
  ROLE = 'ROLE', // Bất kỳ ai có vai trò này
  USER = 'USER', // Một tài khoản cụ thể
}

export type ConditionOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq';

/** Bước chỉ áp dụng khi điều kiện đúng, ví dụ { field: 'days', op: 'gt', value: 3 } */
export interface StepCondition {
  field: string;
  op: ConditionOp;
  value: number | string | boolean;
}

export interface FlowStep {
  name: string;
  approverType: ApproverType;
  roleId?: string | null;
  /** Chỉ dùng cho luồng mặc định trong code; lưu vào DB sẽ đổi thành roleId */
  roleCode?: string | null;
  userId?: string | null;
  condition?: StepCondition | null;
}

/** Luồng duyệt của một loại đơn, quản trị tự cấu hình */
@Entity('approval_flows')
export class ApprovalFlow {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ length: 50 })
  requestType!: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  steps!: FlowStep[];

  /** Gửi email kèm thông báo trong ứng dụng */
  @Column({ default: true })
  emailNotify!: boolean;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

export enum RequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  RETURNED = 'RETURNED', // Trả lại để người gửi sửa
  CANCELLED = 'CANCELLED',
}

export type StepStatus = 'WAITING' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'SKIPPED';

/** Bước đã chốt người duyệt lúc gửi đơn (đổi cấu hình sau không ảnh hưởng đơn đang chạy) */
export interface RequestStep {
  name: string;
  approverType: ApproverType;
  /** Tài khoản được duyệt bước này (một người duyệt là đủ) */
  approverIds: string[];
  status: StepStatus;
  actedBy?: string | null;
  /** Duyệt thay cho ai khi được uỷ quyền */
  onBehalfOf?: string | null;
  actedAt?: string | null;
  comment?: string | null;
  /** Ghi chú hệ thống: bỏ qua vì sao, chuyển người duyệt dự phòng… */
  note?: string | null;
}

/** Một đơn cần duyệt; nội dung riêng của từng loại nằm trong payload */
@Entity('approval_requests')
@Index(['status', 'type'])
export class ApprovalRequest {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ length: 30 })
  code!: string;

  @Column({ length: 50 })
  type!: string;

  @Column({ length: 255 })
  title!: string;

  @Index()
  @Column({ type: 'uuid' })
  requesterId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'requesterId' })
  requester?: Relation<User>;

  /** Nhân viên của người gửi (đơn luôn gắn với một nhân viên) */
  @Index()
  @Column({ type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employeeId' })
  employee?: Relation<Employee>;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  payload!: Record<string, unknown>;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @Column({ type: 'enum', enum: RequestStatus, default: RequestStatus.PENDING })
  status!: RequestStatus;

  @Column({ type: 'int', default: 0 })
  currentStep!: number;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  steps!: RequestStep[];

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

export enum ActionType {
  SUBMIT = 'SUBMIT',
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
  RETURN = 'RETURN',
  RESUBMIT = 'RESUBMIT',
  CANCEL = 'CANCEL',
  AUTO = 'AUTO', // Hệ thống tự duyệt/bỏ qua
}

/** Dòng thời gian của đơn */
@Entity('approval_actions')
export class ApprovalAction {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  requestId!: string;

  @Column({ type: 'uuid', nullable: true })
  actorId?: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'actorId' })
  actor?: Relation<User> | null;

  @Column({ type: 'uuid', nullable: true })
  onBehalfOf?: string | null;

  @Column({ type: 'enum', enum: ActionType })
  action!: ActionType;

  @Column({ type: 'int', nullable: true })
  stepIndex?: number | null;

  @Column({ type: 'text', nullable: true })
  comment?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

/** Uỷ quyền duyệt: trong khoảng ngày, toUser được duyệt thay fromUser */
@Entity('approval_delegations')
export class ApprovalDelegation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  fromUserId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fromUserId' })
  fromUser?: Relation<User>;

  @Index()
  @Column({ type: 'uuid' })
  toUserId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'toUserId' })
  toUser?: Relation<User>;

  @Column({ type: 'date' })
  startDate!: string;

  @Column({ type: 'date' })
  endDate!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
