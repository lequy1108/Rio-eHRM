'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { RequestStatusBadge } from '@/components/approvals/parts';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fmtDays, type Balance, type LeaveStatus } from '@/lib/leave';

export function LeaveTypeChip({ type, className }: { type?: { code: string; name: string; color: string } | null; className?: string }) {
  if (!type) return null;
  return (
    <span className={cn('tone-chip inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', `tone-${type.color}`, className)}>
      <span className="size-1.5 rounded-full bg-[var(--tone)]" />
      {type.name}
    </span>
  );
}

export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  return <RequestStatusBadge status={status} />;
}

/** Các dòng cấu thành quỹ phép, dùng trong thẻ quỹ phép và hộp thoại chi tiết */
export function BalanceLines({ b }: { b: Balance }) {
  const full = b.base + b.seniority;
  const rows: [string, string, string?][] = [
    [
      'Phép năm được hưởng',
      fmtDays(b.entitled),
      b.entitled < full ? `${fmtDays(full)} ngày cả năm, tính theo tháng làm việc` : b.seniority ? `${fmtDays(b.base)} ngày + ${fmtDays(b.seniority)} ngày thâm niên` : undefined,
    ],
  ];
  if (b.accrued < b.entitled) rows.push(['Đã tích luỹ đến tháng này', fmtDays(b.accrued)]);
  if (b.carried)
    rows.push([
      'Phép tồn năm trước',
      `+${fmtDays(b.carried)}`,
      b.carryLost ? `hết hạn ${b.carryExpiry.split('-').reverse().join('/')}, mất ${fmtDays(b.carryLost)}` : `dùng đến ${b.carryExpiry.split('-').reverse().join('/')}`,
    ]);
  if (b.adjusted) rows.push(['Điều chỉnh', `${b.adjusted > 0 ? '+' : ''}${fmtDays(b.adjusted)}`]);
  rows.push(['Đã nghỉ', b.used ? `−${fmtDays(b.used)}` : '0']);
  if (b.pending) rows.push(['Đơn đang chờ duyệt', `−${fmtDays(b.pending)}`]);
  return (
    <dl className="space-y-2 text-sm">
      {rows.map(([k, v, note]) => (
        <div key={k} className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">
            {k}
            {note && <span className="block text-xs">{note}</span>}
          </dt>
          <dd className="font-mono tabular-nums">{v}</dd>
        </div>
      ))}
      <div className="flex items-baseline justify-between gap-4 border-t pt-2 font-medium">
        <dt>Còn có thể xin</dt>
        <dd className="font-mono text-base tabular-nums">{fmtDays(b.available)}</dd>
      </div>
    </dl>
  );
}

export function YearNav({ year, onChange }: { year: number; onChange: (y: number) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-xl bg-card p-1">
      <Button variant="ghost" size="icon-sm" aria-label="Năm trước" onClick={() => onChange(year - 1)}>
        <ChevronLeft />
      </Button>
      <span className="min-w-20 text-center text-sm font-medium tabular-nums">Năm {year}</span>
      <Button variant="ghost" size="icon-sm" aria-label="Năm sau" disabled={year > new Date().getFullYear()} onClick={() => onChange(year + 1)}>
        <ChevronRight />
      </Button>
    </div>
  );
}
