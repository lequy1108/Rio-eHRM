'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Cake, ChevronLeft, ChevronRight, FileClock, Flag, PartyPopper } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import type { Contract, Holiday, Paginated, UpcomingEvent } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

type Kind = 'holiday' | 'birthday' | 'anniversary' | 'contract';
interface Agenda {
  date: string;
  kind: Kind;
  title: string;
  sub: string;
  href?: string;
}
const KIND: Record<Kind, { tone: string; icon: typeof Cake; label: string }> = {
  holiday: { tone: 'tone-pink', icon: Flag, label: 'Ngày lễ' },
  birthday: { tone: 'tone-orange', icon: Cake, label: 'Sinh nhật' },
  anniversary: { tone: 'tone-violet', icon: PartyPopper, label: 'Kỷ niệm' },
  contract: { tone: 'tone-amber', icon: FileClock, label: 'Hết hạn HĐ' },
};
const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

/** Cột phải của Bảng điều khiển: lịch tháng có chấm sự kiện, và danh sách sự kiện sắp tới */
export function CalendarRail() {
  const { can } = useAuth();
  const today = useMemo(() => iso(new Date()), []);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [picked, setPicked] = useState<string | null>(null);
  const year = cursor.getFullYear();

  const holidays = useQuery({ queryKey: ['holidays', year], queryFn: () => api<Holiday[]>('/holidays', { query: { year } }), staleTime: 10 * 60_000 });
  const events = useQuery({
    queryKey: ['employees', 'upcoming-events', 60],
    queryFn: () => api<UpcomingEvent[]>('/employees/upcoming-events', { query: { days: 60 } }),
    enabled: can('employees.view'),
    staleTime: 10 * 60_000,
  });
  const contracts = useQuery({
    queryKey: ['contracts', 'list', { state: 'expiring', rail: true }],
    queryFn: () => api<Paginated<Contract>>('/contracts', { query: { state: 'expiring', limit: 20, sortBy: 'endDate', order: 'ASC' } }),
    enabled: can('contracts.view'),
  });

  const agenda = useMemo<Agenda[]>(() => {
    const out: Agenda[] = [];
    for (const h of holidays.data ?? []) out.push({ date: h.date, kind: 'holiday', title: h.name, sub: h.paid ? 'Nghỉ hưởng lương' : 'Nghỉ không lương' });
    for (const e of events.data ?? []) {
      out.push({
        date: e.date,
        kind: e.type === 'BIRTHDAY' ? 'birthday' : 'anniversary',
        title: e.employee.fullName ?? '',
        sub: e.type === 'BIRTHDAY' ? 'Sinh nhật' : `${e.years} năm gắn bó`,
        href: `/employees/${e.employee.id}`,
      });
    }
    for (const c of contracts.data?.items ?? []) {
      if (c.endDate) out.push({ date: c.endDate.slice(0, 10), kind: 'contract', title: c.employee?.fullName ?? c.contractNumber, sub: `Hết hạn hợp đồng ${c.contractNumber}`, href: `/contracts/${c.id}` });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [holidays.data, events.data, contracts.data]);

  const byDay = useMemo(() => {
    const m = new Map<string, Kind[]>();
    for (const a of agenda) m.set(a.date, [...new Set([...(m.get(a.date) ?? []), a.kind])]);
    return m;
  }, [agenda]);

  const cells = useMemo(() => {
    const first = (cursor.getDay() + 6) % 7; // Thứ 2 đầu tuần
    const days = new Date(year, cursor.getMonth() + 1, 0).getDate();
    return [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => iso(new Date(year, cursor.getMonth(), i + 1)))];
  }, [cursor, year]);

  const list = (picked ? agenda.filter((a) => a.date === picked) : agenda.filter((a) => a.date >= today)).slice(0, 6);
  const loading = holidays.isLoading || events.isLoading;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <span className="flex items-center gap-2 font-medium">
              <CalendarDays className="size-[18px] text-muted-foreground" />
              Tháng {cursor.getMonth() + 1}, {year}
            </span>
            <span className="flex gap-1">
              <Button variant="ghost" size="icon-sm" aria-label="Tháng trước" onClick={() => (setCursor(new Date(year, cursor.getMonth() - 1, 1)), setPicked(null))}>
                <ChevronLeft />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Tháng sau" onClick={() => (setCursor(new Date(year, cursor.getMonth() + 1, 1)), setPicked(null))}>
                <ChevronRight />
              </Button>
            </span>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center">
            {WD.map((d) => (
              <span key={d} className="pb-2 text-xs text-muted-foreground">
                {d}
              </span>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={`e${i}`} />;
              const kinds = byDay.get(d) ?? [];
              const isToday = d === today;
              const isPicked = d === picked;
              const weekend = i % 7 >= 5;
              return (
                <button
                  key={d}
                  onClick={() => setPicked(isPicked ? null : d)}
                  className={cn(
                    'relative mx-auto grid size-9 place-items-center rounded-xl text-sm tabular-nums hover:bg-muted',
                    weekend && 'text-muted-foreground',
                    kinds.includes('holiday') && 'tone-pink tone-text font-medium',
                    isPicked && 'bg-muted ring-1 ring-primary/50',
                    isToday && 'bg-primary font-semibold text-primary-foreground hover:bg-primary/90',
                  )}
                >
                  {Number(d.slice(8))}
                  {kinds.length > 0 && (
                    <span className="absolute bottom-1 flex gap-0.5">
                      {kinds.slice(0, 3).map((k) => (
                        <span key={k} className={cn('tone-bg size-1 rounded-full', KIND[k].tone, isToday && 'bg-primary-foreground')} />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between px-1">
          <span className="text-sm font-medium">{picked ? `Ngày ${dm(picked)}` : 'Sắp tới'}</span>
          {picked && (
            <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setPicked(null)}>
              Xem tất cả
            </button>
          )}
        </div>
        {loading ? (
          Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
        ) : list.length === 0 ? (
          <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Không có sự kiện nào</p>
        ) : (
          list.map((a, i) => {
            const k = KIND[a.kind];
            const body = (
              <div className="lift flex items-center gap-3 rounded-2xl border bg-card px-4 py-3">
                <span className={cn('tone-chip grid size-10 shrink-0 place-items-center rounded-xl', k.tone)}>
                  <k.icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{a.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{a.sub}</span>
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">{a.date === today ? 'Hôm nay' : dm(a.date)}</span>
              </div>
            );
            return a.href ? (
              <Link key={i} href={a.href} className="block">
                {body}
              </Link>
            ) : (
              <div key={i}>{body}</div>
            );
          })
        )}
      </div>
    </div>
  );
}
