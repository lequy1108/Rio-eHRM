'use client';

import { useQuery } from '@tanstack/react-query';
import { AlarmClock, CalendarCheck, CalendarX, FileClock, LogOut, Palmtree, Timer } from 'lucide-react';
import { useState } from 'react';
import { DayDialog } from '@/components/attendance/day-dialog';
import { ExplainDialog } from '@/components/attendance/explain-dialog';
import { MonthNav, StatusLegend } from '@/components/attendance/parts';
import { PunchCard } from '@/components/attendance/punch-card';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useUrlState } from '@/hooks/use-url-state';
import { api } from '@/lib/api';
import { DAY_STATUS, thisMonth, weekday, type DayResult, type MonthRow } from '@/lib/attendance';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { StatTile } from '../../dashboard/_components/widgets';

const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function Calendar({ days, onPick }: { days: DayResult[]; onPick: (d: DayResult) => void }) {
  const lead = days.length ? weekday(days[0].date) - 1 : 0;
  const today = new Date().toLocaleDateString('sv-SE');
  return (
    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
      {WD.map((d) => (
        <div key={d} className="pb-1 text-center text-xs text-muted-foreground">
          {d}
        </div>
      ))}
      {Array.from({ length: lead }, (_, i) => (
        <div key={`e${i}`} />
      ))}
      {days.map((d) => {
        const s = DAY_STATUS[d.status];
        const quiet = d.status === 'OFF' || d.status === 'FUTURE' || d.status === 'NO_SHIFT';
        return (
          <button
            key={d.date}
            onClick={() => !quiet || d.checkIn || d.manual ? onPick(d) : undefined}
            className={cn(
              'group relative flex min-h-20 flex-col rounded-xl p-2 text-left transition-colors sm:min-h-24 sm:p-2.5',
              quiet ? 'bg-muted/30 text-muted-foreground' : cn('tone-chip hover:brightness-110', s.tone),
              d.date === today && 'ring-2 ring-primary',
            )}
          >
            <span className="flex items-center justify-between">
              <span className={cn('text-sm font-semibold tabular-nums', !quiet && 'text-foreground')}>{Number(d.date.slice(8))}</span>
              {d.manual && <span className="size-1.5 rounded-full bg-[var(--tone-amber)]" title="Đã sửa tay" />}
            </span>
            {d.status === 'HOLIDAY' ? (
              <span className="mt-auto line-clamp-2 text-[11px] leading-tight">{d.holiday}</span>
            ) : d.leave && !d.checkIn ? (
              <span className="mt-auto line-clamp-2 text-[11px] leading-tight">
                {d.leave.name}
                {d.leave.fraction < 1 && ' ½'}
              </span>
            ) : d.checkIn || d.checkOut ? (
              <span className="mt-auto font-mono text-[11px] leading-tight text-foreground/80 tabular-nums">
                {d.checkIn ?? '--:--'}
                <br />
                {d.checkOut ?? '--:--'}
              </span>
            ) : (
              !quiet && <span className="mt-auto text-[11px]">{s.label}</span>
            )}
            {d.workValue > 0 && <span className="absolute right-2 bottom-2 font-mono text-[11px] font-semibold tabular-nums">{d.workValue}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default function MyAttendancePage() {
  const { user } = useAuth();
  const [q, setQ] = useUrlState({ month: thisMonth() });
  const [picked, setPicked] = useState<DayResult | null>(null);
  const [explain, setExplain] = useState<DayResult | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'me', q.month],
    queryFn: () => api<MonthRow & { locked: boolean }>('/attendance/me', { query: { month: q.month } }),
    enabled: !!user?.employeeId,
  });

  if (!user?.employeeId) {
    return (
      <>
        <PageHeader title="Chấm công của tôi" breadcrumbs={[{ label: 'Chấm công' }]} />
        <EmptyState icon={Timer} title="Tài khoản chưa gắn với hồ sơ nhân viên" description="Liên hệ phòng Nhân sự để gắn tài khoản với hồ sơ của bạn" />
      </>
    );
  }
  const s = data?.summary;

  return (
    <>
      <PageHeader title="Chấm công của tôi" description="Chấm vào, chấm ra và xem công từng ngày" breadcrumbs={[{ label: 'Chấm công' }]} actions={<MonthNav month={q.month} onChange={(month) => setQ({ month })} />} />
      <div className="grid gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        <PunchCard />
        <div className="grid content-start gap-4 sm:grid-cols-3">
          <StatTile label="Công tháng" value={s?.workValue} icon={CalendarCheck} tone="tone-green" note={s ? `Công chuẩn đến hôm nay ${s.standard}` : undefined} />
          <StatTile label="Số lần đi muộn" value={s?.lateCount} icon={AlarmClock} tone="tone-amber" note={s ? (s.overLateLimit ? 'Vượt mức cho phép' : `${s.lateMinutes} phút`) : undefined} />
          <StatTile label="Số lần về sớm" value={s?.earlyCount} icon={LogOut} tone="tone-orange" note={s ? `${s.earlyMinutes} phút` : undefined} />
          <StatTile label="Quên chấm" value={s?.missing} icon={FileClock} tone="tone-pink" note="Bấm vào ngày để giải trình" />
          <StatTile label="Vắng" value={s?.absent} icon={CalendarX} tone="tone-pink" />
          <StatTile label="Ngày nghỉ" value={s ? s.paidLeave + s.unpaidLeave : undefined} icon={Palmtree} tone="tone-cyan" note={s ? `Có lương ${s.paidLeave} · ngày lễ ${s.holidays}` : undefined} />
        </div>
      </div>
      <Card className="mt-6">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Lịch công {data?.locked && <span className="ml-2 text-xs font-normal text-muted-foreground">Đã chốt công</span>}</CardTitle>
          <StatusLegend />
        </CardHeader>
        <CardContent>{isLoading || !data ? <Skeleton className="h-96" /> : <Calendar days={data.days} onPick={setPicked} />}</CardContent>
      </Card>
      <DayDialog
        target={picked && user.employeeId ? { employeeId: user.employeeId, date: picked.date } : null}
        onClose={() => setPicked(null)}
        onExplain={(d) => (setPicked(null), setExplain(d))}
      />
      <ExplainDialog day={explain} onClose={() => setExplain(null)} />
    </>
  );
}
