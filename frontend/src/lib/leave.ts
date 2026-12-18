export type DayPart = 'FULL' | 'AM' | 'PM';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'CANCELLED';

export interface LeaveType {
  id: string;
  code: string;
  name: string;
  paid: boolean;
  deductsBalance: boolean;
  maxDays: number | null;
  description: string | null;
  color: string;
  isActive: boolean;
  sortOrder: number;
}

export interface Balance {
  year: number;
  base: number;
  seniority: number;
  entitled: number;
  accrued: number;
  carried: number;
  carryExpiry: string;
  carryUsed: number;
  carryLost: number;
  adjusted: number;
  used: number;
  pending: number;
  remaining: number;
  available: number;
  byType: Record<string, number>;
}

export interface LeaveItem {
  id: string;
  requestId: string;
  code: string;
  employeeId: string;
  leaveTypeId: string;
  leaveType?: LeaveType;
  startDate: string;
  endDate: string;
  startPart: DayPart;
  endPart: DayPart;
  days: number;
  status: LeaveStatus;
  reason: string | null;
  createdAt: string;
}

export interface Adjustment {
  id: string;
  year: number;
  days: number;
  reason: string;
  createdAt: string;
}

export interface CalendarItem {
  id: string;
  dates: { date: string; fraction: number }[];
  requestId: string;
  code: string;
  status: LeaveStatus;
  startDate: string;
  endDate: string;
  startPart: DayPart;
  endPart: DayPart;
  days: number;
  reason: string | null;
  type: { code: string; name: string; color: string } | null;
  employee: { id: string; code: string; fullName: string; avatarUrl: string | null; department: string | null };
}

export interface LeavePreview {
  total: number;
  days: { date: string; fraction: number }[];
  balance: Balance | null;
  problems: string[];
}

export const PART_LABEL: Record<DayPart, string> = { FULL: 'Cả ngày', AM: 'Buổi sáng', PM: 'Buổi chiều' };

/** Số ngày dạng 1,5 */
export const fmtDays = (n: number | null | undefined) => (n == null ? '–' : String(Math.round(n * 10) / 10).replace('.', ','));

const dm = (d: string) => d.split('-').reverse().join('/');
/** "24/12/2026 chiều – 29/12/2026 sáng" */
export function rangeText(l: { startDate: string; endDate: string; startPart: DayPart; endPart: DayPart }) {
  const p = (x: DayPart) => (x === 'AM' ? ' sáng' : x === 'PM' ? ' chiều' : '');
  if (l.startDate === l.endDate) return `${dm(l.startDate)}${p(l.startPart)}`;
  return `${dm(l.startDate)}${p(l.startPart)} – ${dm(l.endDate)}${p(l.endPart)}`;
}

/** Phần nghỉ của đơn vào một ngày: 1, 0.5 hoặc 0 */
export function fractionOn(l: { startDate: string; endDate: string; startPart: DayPart; endPart: DayPart }, date: string) {
  if (date < l.startDate || date > l.endDate) return 0;
  if (l.startDate === l.endDate) return l.startPart === 'FULL' ? 1 : 0.5;
  if (date === l.startDate && l.startPart === 'PM') return 0.5;
  if (date === l.endDate && l.endPart === 'AM') return 0.5;
  return 1;
}

export const thisYear = () => new Date().getFullYear();
