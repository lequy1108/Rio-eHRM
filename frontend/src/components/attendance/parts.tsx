'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DAY_STATUS, monthLabel, shiftMonth, thisMonth, WEEKDAYS, type DayStatus } from '@/lib/attendance';
import { cn } from '@/lib/utils';

export function MonthNav({ month, onChange, future }: { month: string; onChange: (m: string) => void; future?: boolean }) {
  return (
    <div className="flex items-center gap-1 rounded-xl bg-card p-1">
      <Button variant="ghost" size="icon-sm" aria-label="Tháng trước" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft />
      </Button>
      <span className="min-w-28 text-center text-sm font-medium tabular-nums">{monthLabel(month)}</span>
      <Button variant="ghost" size="icon-sm" aria-label="Tháng sau" disabled={!future && month >= thisMonth()} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight />
      </Button>
    </div>
  );
}

export function DayStatusBadge({ status, className }: { status: DayStatus; className?: string }) {
  const s = DAY_STATUS[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs whitespace-nowrap', s.tone, className)}>
      <span className={cn('size-1.5 rounded-full', s.tone ? 'tone-bg' : 'bg-muted-foreground/40')} />
      {s.label}
    </span>
  );
}

/** Chú thích màu cho lịch / bảng công */
export function StatusLegend({ only }: { only?: DayStatus[] }) {
  const list = only ?? (['ON_TIME', 'LATE', 'EARLY', 'MISSING_OUT', 'ABSENT', 'LEAVE', 'HOLIDAY', 'OFF'] as DayStatus[]);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {list.map((k) => {
        const s = DAY_STATUS[k];
        return (
          <span key={k} className={cn('inline-flex items-center gap-1.5', s.tone)}>
            <span className={cn('size-2.5 rounded-[4px]', s.tone ? 'tone-chip ring-1 ring-[var(--tone)]/40' : 'bg-muted')} />
            {s.label}
          </span>
        );
      })}
    </div>
  );
}

/** Ô chọn các ngày trong tuần */
export function WeekdayPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const set = new Set(value.split(',').filter(Boolean).map(Number));
  return (
    <div className="flex flex-wrap gap-1.5">
      {WEEKDAYS.map((d) => {
        const on = set.has(d.value);
        return (
          <button
            type="button"
            key={d.value}
            onClick={() => {
              const n = new Set(set);
              if (on) n.delete(d.value);
              else n.add(d.value);
              onChange([...n].sort().join(','));
            }}
            className={cn('h-9 w-11 rounded-lg text-sm font-medium', on ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground')}
          >
            {d.short}
          </button>
        );
      })}
    </div>
  );
}

