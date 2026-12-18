export type DayStatus =
  | 'ON_TIME'
  | 'LATE'
  | 'EARLY'
  | 'LATE_EARLY'
  | 'WORKING'
  | 'NOT_YET'
  | 'MISSING_IN'
  | 'MISSING_OUT'
  | 'ABSENT'
  | 'HOLIDAY'
  | 'LEAVE'
  | 'HALF_LEAVE'
  | 'OFF'
  | 'NO_SHIFT'
  | 'FUTURE';

export interface ShiftBrief {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  color: string;
}

export interface DayResult {
  date: string;
  status: DayStatus;
  shift: ShiftBrief | null;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  earlyMinutes: number;
  workedMinutes: number;
  workValue: number;
  standardValue: number;
  holiday: string | null;
  /** Đơn nghỉ đã duyệt phủ ngày này */
  leave: { code: string; name: string; fraction: number; paid: boolean } | null;
  manual: boolean;
  note: string | null;
}

export interface MonthSummary {
  workValue: number;
  standard: number;
  lateCount: number;
  lateMinutes: number;
  earlyCount: number;
  earlyMinutes: number;
  missing: number;
  absent: number;
  holidays: number;
  paidLeave: number;
  unpaidLeave: number;
  overLateLimit: boolean;
}

export interface MonthRow {
  employee: { id: string; code: string; fullName: string; avatarUrl?: string | null; department: string | null; position?: string | null };
  days: DayResult[];
  summary: MonthSummary;
}

export interface Shift extends ShiftBrief {
  breakStart: string | null;
  breakEnd: string | null;
  workValue: number;
  lateGrace: number;
  earlyGrace: number;
  isActive: boolean;
}

export interface DayDetail {
  employee: { id: string; code: string; fullName: string; avatarUrl?: string | null; department: string | null };
  day: DayResult;
  workDays: number[];
  shiftSource: 'EMPLOYEE' | 'DEPARTMENT' | 'DEFAULT' | null;
  locked: boolean;
  logs: { id: string; time: string; date: string; source: 'WEB' | 'MANUAL' | 'EXPLANATION' | 'DEVICE'; ip: string | null; note: string | null; voided: boolean }[];
}

export interface TodayInfo {
  date: string;
  now: string;
  day: DayResult;
  punches: { time: string; source: string }[];
  ip: string;
  ipAllowed: boolean;
  locked: boolean;
}

/** Nhãn, màu (tone-*) và ký hiệu ngắn của từng trạng thái ngày công */
export const DAY_STATUS: Record<DayStatus, { label: string; tone: string; short: string }> = {
  ON_TIME: { label: 'Đủ công', tone: 'tone-green', short: '✓' },
  LATE: { label: 'Đi muộn', tone: 'tone-amber', short: 'M' },
  EARLY: { label: 'Về sớm', tone: 'tone-orange', short: 'S' },
  LATE_EARLY: { label: 'Muộn và về sớm', tone: 'tone-orange', short: 'MS' },
  WORKING: { label: 'Đang làm', tone: 'tone-blue', short: '…' },
  NOT_YET: { label: 'Chưa chấm', tone: 'tone-cyan', short: '' },
  MISSING_IN: { label: 'Thiếu giờ vào', tone: 'tone-pink', short: 'TV' },
  MISSING_OUT: { label: 'Quên chấm ra', tone: 'tone-pink', short: 'TR' },
  ABSENT: { label: 'Vắng', tone: 'tone-pink', short: 'V' },
  HOLIDAY: { label: 'Ngày lễ', tone: 'tone-violet', short: 'L' },
  LEAVE: { label: 'Nghỉ phép', tone: 'tone-cyan', short: 'P' },
  HALF_LEAVE: { label: 'Nghỉ nửa ngày', tone: 'tone-cyan', short: 'P/2' },
  OFF: { label: 'Nghỉ theo lịch', tone: '', short: '' },
  NO_SHIFT: { label: 'Chưa có ca', tone: '', short: '–' },
  FUTURE: { label: 'Chưa tới', tone: '', short: '' },
};

/** Trạng thái cần giải trình */
export const NEEDS_EXPLAIN: DayStatus[] = ['LATE', 'EARLY', 'LATE_EARLY', 'MISSING_IN', 'MISSING_OUT', 'ABSENT'];

export const SOURCE_LABEL = { WEB: 'Chấm trên web', MANUAL: 'Nhân sự sửa', EXPLANATION: 'Giải trình được duyệt', DEVICE: 'Máy chấm công' } as const;

export const WEEKDAYS = [
  { value: 1, short: 'T2', label: 'Thứ 2' },
  { value: 2, short: 'T3', label: 'Thứ 3' },
  { value: 3, short: 'T4', label: 'Thứ 4' },
  { value: 4, short: 'T5', label: 'Thứ 5' },
  { value: 5, short: 'T6', label: 'Thứ 6' },
  { value: 6, short: 'T7', label: 'Thứ 7' },
  { value: 7, short: 'CN', label: 'Chủ nhật' },
];

export const SHIFT_COLORS = ['blue', 'violet', 'pink', 'orange', 'green', 'amber', 'cyan'];

export const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const shiftMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const monthLabel = (m: string) => `Tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
/** 1 = Thứ 2 … 7 = Chủ nhật */
export const weekday = (date: string) => {
  const w = new Date(`${date}T00:00:00`).getDay();
  return w === 0 ? 7 : w;
};
export const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ''}`.trim() : `${m} phút`);
