'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { MonthNav } from '@/components/attendance/parts';
import { CodeTag } from '@/components/code-tag';
import { EmptyState } from '@/components/empty-state';
import { LeaveDialog } from '@/components/leave/leave-dialog';
import { LeaveTypeChip } from '@/components/leave/parts';
import { PageHeader } from '@/components/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Skeleton } from '@/components/ui/skeleton';
import { useUrlState } from '@/hooks/use-url-state';
import { api, fileUrl } from '@/lib/api';
import { thisMonth, weekday } from '@/lib/attendance';
import { fmtDays, rangeText, type CalendarItem } from '@/lib/leave';
import { useDepartmentOptions } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

const WD = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function monthDates(m: string) {
  const [y, mo] = m.split('-').map(Number);
  const n = new Date(y, mo, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
}

export default function LeaveCalendarPage() {
  const { can, user } = useAuth();
  const router = useRouter();
  const seeAll = can('leave.manage') || can('attendance.view');
  const [q, setQ] = useUrlState({ month: thisMonth(), departmentId: '' });
  const [create, setCreate] = useState<string | null>(null);
  const { data: departments = [] } = useDepartmentOptions();
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['leave', 'calendar', q.month, q.departmentId],
    queryFn: () => api<{ items: CalendarItem[]; scope: string }>('/leave/calendar', { query: { month: q.month, departmentId: q.departmentId } }),
    placeholderData: (p) => p,
  });
  const dates = useMemo(() => monthDates(q.month), [q.month]);
  const today = new Date().toLocaleDateString('sv-SE');

  // Gom đơn theo nhân viên
  const rows = useMemo(() => {
    const m = new Map<string, { employee: CalendarItem['employee']; items: CalendarItem[] }>();
    for (const it of data?.items ?? []) {
      const r = m.get(it.employee.id) ?? { employee: it.employee, items: [] };
      r.items.push(it);
      m.set(it.employee.id, r);
    }
    return [...m.values()].sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName, 'vi'));
  }, [data, dates]);
  const types = useMemo(() => {
    const m = new Map<string, NonNullable<CalendarItem['type']>>();
    for (const it of data?.items ?? []) if (it.type) m.set(it.type.code, it.type);
    return [...m.values()];
  }, [data]);
  // Số người nghỉ mỗi ngày
  const perDay = useMemo(() => dates.map((d) => (data?.items ?? []).filter((it) => it.status === 'APPROVED' && it.dates.some((x) => x.date === d)).length), [data, dates]);

  return (
    <>
      <PageHeader
        title="Lịch nghỉ"
        description={seeAll ? 'Ai nghỉ ngày nào trong tháng, gồm cả đơn đang chờ duyệt' : 'Lịch nghỉ của phòng ban và nhóm bạn quản lý'}
        breadcrumbs={[{ label: 'Nghỉ phép' }, { label: 'Lịch nghỉ' }]}
        actions={
          <>
            <MonthNav month={q.month} onChange={(month) => setQ({ month })} future />
            {user?.employeeId && (
              <Button onClick={() => setCreate(today)}>
                <Plus /> Tạo đơn nghỉ
              </Button>
            )}
          </>
        }
      />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          {seeAll && (
            <Combobox
              className="h-8 w-full sm:w-56"
              value={q.departmentId}
              onChange={(departmentId) => setQ({ departmentId })}
              options={departments}
              placeholder="Mọi phòng ban"
              searchPlaceholder="Tìm phòng ban…"
              clearable
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            {types.map((t) => (
              <LeaveTypeChip key={t.code} type={t} />
            ))}
          </div>
          <span className="ml-auto inline-flex items-center gap-2 text-xs text-muted-foreground">
            <span className="size-3 rounded border border-dashed border-muted-foreground/60" /> Đang chờ duyệt
          </span>
        </div>
        {isLoading ? (
          <Skeleton className="m-4 h-72" />
        ) : !rows.length ? (
          <EmptyState icon={CalendarDays} title="Tháng này chưa có ai nghỉ" className="py-16" />
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', isFetching && 'opacity-70')}>
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="sticky left-0 z-20 min-w-56 bg-card px-4 py-2 text-left font-medium">Nhân viên</th>
                  {dates.map((d) => (
                    <th key={d} className={cn('w-8 min-w-8 px-0 py-2 text-center font-medium', weekday(d) >= 6 && 'text-muted-foreground/50', d === today && 'text-primary')}>
                      <div className="font-mono tabular-nums">{d.slice(8)}</div>
                      <div className="text-[10px] font-normal">{WD[weekday(d)]}</div>
                    </th>
                  ))}
                  <th className="min-w-20 px-4 py-2 text-right font-medium" title="Tổng số ngày của các đơn đã duyệt">Số ngày</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.employee.id} className="group">
                    <td className="sticky left-0 z-10 border-t bg-card px-4 py-2 group-hover:bg-muted">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.employee.fullName} src={fileUrl(r.employee.avatarUrl)} className="size-8" />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{r.employee.fullName}</div>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <CodeTag>{r.employee.code}</CodeTag>
                            <span className="truncate">{r.employee.department}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    {dates.map((d) => {
                      const hit = r.items.map((it) => ({ it, f: it.dates.find((x) => x.date === d)?.fraction ?? 0 })).filter((x) => x.f > 0);
                      const off = weekday(d) >= 6;
                      return (
                        <td key={d} className={cn('border-t px-0.5 py-2 group-hover:bg-muted/40', off && 'bg-muted/20')}>
                          {hit.length > 0 && (
                            <button
                              onClick={() => router.push(`/requests/${hit[0].it.requestId}`)}
                              title={hit.map((x) => `${x.it.type?.name} · ${rangeText(x.it)} · ${fmtDays(x.it.days)} ngày${x.it.status === 'PENDING' ? ' · chờ duyệt' : ''}${x.it.reason ? ` · ${x.it.reason}` : ''}`).join('\n')}
                              className="mx-auto flex h-7 w-7 gap-px"
                            >
                              {hit.map(({ it, f }) => (
                                <span
                                  key={it.id}
                                  className={cn(
                                    'h-full rounded-md',
                                    `tone-${it.type?.color ?? 'cyan'}`,
                                    f < 1 ? 'w-1/2' : 'w-full',
                                    it.status === 'PENDING' ? 'tone-chip border border-dashed border-[var(--tone)]' : 'tone-bg opacity-85',
                                  )}
                                />
                              ))}
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td className="border-t px-4 py-2 text-right font-mono tabular-nums group-hover:bg-muted/40">
                      {(() => {
                        const ok = r.items.filter((x) => x.status === 'APPROVED').reduce((a, x) => a + x.days, 0);
                        const wait = r.items.filter((x) => x.status === 'PENDING').reduce((a, x) => a + x.days, 0);
                        return (
                          <>
                            {ok ? fmtDays(ok) : '–'}
                            {wait > 0 && <div className="text-[11px] text-muted-foreground">+{fmtDays(wait)} chờ</div>}
                          </>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-xs text-muted-foreground">
                  <td className="sticky left-0 z-10 border-t bg-card px-4 py-2">Số người nghỉ</td>
                  {perDay.map((n, i) => (
                    <td key={dates[i]} className={cn('border-t py-2 text-center font-mono tabular-nums', n >= 3 && 'tone-amber tone-text font-semibold')}>
                      {n || ''}
                    </td>
                  ))}
                  <td className="border-t" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
      <LeaveDialog open={!!create} onOpenChange={(o) => !o && setCreate(null)} date={create ?? undefined} />
    </>
  );
}
