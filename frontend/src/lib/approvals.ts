import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Employee } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';

export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'CANCELLED';
export type StepStatus = 'WAITING' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'SKIPPED';
export type ApproverType = 'MANAGER' | 'DEPT_HEAD' | 'ROLE' | 'USER';
export type ConditionOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq';

export interface RequestStep {
  name: string;
  approverType: ApproverType;
  approverIds: string[];
  status: StepStatus;
  actedBy?: string | null;
  onBehalfOf?: string | null;
  actedAt?: string | null;
  comment?: string | null;
  note?: string | null;
}

export interface ApprovalRequest {
  id: string;
  code: string;
  type: string;
  typeLabel: string;
  title: string;
  requesterId: string;
  employeeId: string;
  employee?: Employee;
  payload: Record<string, unknown>;
  note?: string | null;
  status: RequestStatus;
  currentStep: number;
  currentStepName: string | null;
  stepCount: number;
  stepDone: number;
  steps: RequestStep[];
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string | null;
}

export interface RequestDetail extends ApprovalRequest {
  people: Record<string, Person>;
  timeline: {
    id: string;
    action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'RETURN' | 'RESUBMIT' | 'CANCEL' | 'AUTO';
    stepIndex: number | null;
    comment: string | null;
    createdAt: string;
    onBehalfOf: string | null;
    actor: Person | null;
  }[];
  can: { approve: boolean; onBehalfOf: string | null; cancel: boolean; resubmit: boolean };
}

export interface ProfileChange {
  key: string;
  label: string;
  before: string | null;
  after: string | null;
  beforeText: string | null;
  afterText: string | null;
}

export interface FlowStep {
  name: string;
  approverType: ApproverType;
  roleId?: string | null;
  userId?: string | null;
  condition?: { field: string; op: ConditionOp; value: number | string | boolean } | null;
}

export interface FlowConfig {
  type: string;
  label: string;
  description: string | null;
  conditionFields: { key: string; label: string; type: 'number' | 'boolean' }[];
  steps: FlowStep[];
  emailNotify: boolean;
  updatedAt: string | null;
}

export interface UserOption {
  id: string;
  name: string;
  email: string;
  position: string | null;
  avatarUrl: string | null;
}

export interface Delegation {
  id: string;
  startDate: string;
  endDate: string;
  note: string | null;
  from: { id: string; name: string; email: string } | null;
  to: { id: string; name: string; email: string } | null;
}

export const REQUEST_STATUS: Record<RequestStatus, { label: string; dot: string }> = {
  PENDING: { label: 'Đang chờ duyệt', dot: 'bg-warning' },
  APPROVED: { label: 'Đã duyệt', dot: 'bg-success' },
  REJECTED: { label: 'Bị từ chối', dot: 'bg-destructive' },
  RETURNED: { label: 'Trả lại để sửa', dot: 'bg-primary' },
  CANCELLED: { label: 'Đã huỷ', dot: 'bg-muted-foreground/40' },
};

export const APPROVER_LABEL: Record<ApproverType, string> = {
  MANAGER: 'Quản lý trực tiếp',
  DEPT_HEAD: 'Trưởng phòng ban',
  ROLE: 'Theo vai trò',
  USER: 'Người cụ thể',
};

export const OP_LABEL: Record<ConditionOp, string> = {
  gt: 'lớn hơn',
  gte: 'từ',
  lt: 'nhỏ hơn',
  lte: 'không quá',
  eq: 'bằng',
  neq: 'khác',
};

/** Số đơn chờ mình duyệt, tự làm mới mỗi 30 giây (badge ở menu) */
export function usePendingCount() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['requests', 'pending-count'],
    queryFn: () => api<{ count: number }>('/requests/pending-count').then((r) => r.count),
    enabled: !!user,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useUserOptions(enabled = true) {
  return useQuery({
    queryKey: ['delegations', 'user-options'],
    queryFn: () => api<UserOption[]>('/delegations/user-options'),
    enabled,
    staleTime: 60_000,
  });
}
