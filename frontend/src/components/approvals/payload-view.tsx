'use client';

import { ArrowRight } from 'lucide-react';
import { DAY_STATUS, type DayStatus } from '@/lib/attendance';
import { fmtDays, rangeText, type DayPart } from '@/lib/leave';
import { formatDate } from '@/lib/format';

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[160px_minmax(0,1fr)]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Nội dung đơn nghỉ */
export function LeavePayload({ p, approved }: { p: Record<string, unknown>; approved: boolean }) {
  const r = p as { leaveTypeName: string; paid: boolean; deductsBalance: boolean; startDate: string; endDate: string; startPart: DayPart; endPart: DayPart; days: number; reason: string; available: number | null };
  return (
    <div className="space-y-4">
      <Rows
        rows={[
          ['Loại nghỉ', `${r.leaveTypeName}${r.paid ? '' : ' (không lương)'}`],
          ['Thời gian', <span key="t" className="font-mono tabular-nums">{rangeText(r)}</span>],
          ['Số ngày', <span key="d" className="font-mono font-semibold tabular-nums">{fmtDays(r.days)}</span>],
          ...(r.deductsBalance && r.available != null
            ? ([['Phép còn lúc gửi', <span key="a">
                  <span className="font-mono tabular-nums">{fmtDays(r.available)}</span> ngày, sau đơn này còn <span className="font-mono tabular-nums">{fmtDays(r.available - r.days)}</span>
                </span>]] as [string, React.ReactNode][])
            : []),
          ['Lý do', <span key="r" className="whitespace-pre-line">{r.reason}</span>],
        ]}
      />
      {approved && <p className="text-sm text-muted-foreground">Ngày nghỉ đã được ghi vào bảng công</p>}
    </div>
  );
}

/** Nội dung đơn giải trình chấm công */
export function ExplainPayload({ p, approved }: { p: Record<string, unknown>; approved: boolean }) {
  const r = p as { date: string; checkIn: string | null; checkOut: string | null; reason: string; before: { checkIn: string | null; checkOut: string | null; status: DayStatus } };
  const t = (a: string | null) => <span className="font-mono tabular-nums">{a ?? '--:--'}</span>;
  return (
    <div className="space-y-4">
      <Rows
        rows={[
          ['Ngày', <span key="d" className="font-mono tabular-nums">{formatDate(r.date)}</span>],
          [
            'Đang ghi nhận',
            <span key="b" className="text-muted-foreground">
              {t(r.before?.checkIn)} – {t(r.before?.checkOut)} · {DAY_STATUS[r.before?.status]?.label ?? ''}
            </span>,
          ],
          [
            'Đề nghị sửa thành',
            <span key="a" className="inline-flex items-center gap-2 font-medium">
              <ArrowRight className="size-3.5 text-muted-foreground" />
              {t(r.checkIn ?? r.before?.checkIn)} – {t(r.checkOut ?? r.before?.checkOut)}
            </span>,
          ],
          ['Lý do', <span key="r" className="whitespace-pre-line">{r.reason}</span>],
        ]}
      />
      {approved && <p className="text-sm text-muted-foreground">Giờ chấm công đã được cập nhật theo đơn này</p>}
    </div>
  );
}
