'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Download, Lock, LockOpen } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DayDialog } from '@/components/attendance/day-dialog';
import { MonthNav, StatusLegend } from '@/components/attendance/parts';
import { CodeTag } from '@/components/code-tag';
import { DataTablePagination } from '@/components/data-table/pagination';
import { SearchInput } from '@/components/data-table/search-input';
import { EmptyState } from '@/components/empty-state';
import { Forbidden } from '@/components/forbidden';
import { PageHeader } from '@/components/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Skeleton } from '@/components/ui/skeleton';
import { useUrlState } from '@/hooks/use-url-state';
import { api, download, fileUrl } from '@/lib/api';
import { DAY_STATUS, monthLabel, thisMonth, weekday, type MonthRow } from '@/lib/attendance';
import { useDepartmentOptions } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { useConfirm } from '@/providers/confirm-provider';

interface Monthly {
  items: MonthRow[];
  meta: { page: number; limit: number; total: number; totalPages: number };
  locked: boolean;
}

export default function TimesheetPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [q, setQ] = useUrlState({ month: thisMonth(), departmentId: '' }, { limit: 20 });
  const { data: departments = [] } = useDepartmentOptions();
  const [target, setTarget] = useState<{ employeeId: string; date: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const { data, isFetching, isLoading } = useQuery({
    queryKey: ['attendance', 'monthly', q],
    queryFn: () =>
      api<Monthly>('/attendance/monthly', { query: { month: q.month, departmentId: q.departmentId, search: q.search, page: q.page, limit: q.limit } }),
    placeholderData: (p) => p,
    enabled: can('attendance.view'),
  });
  const lock = useMutation({
    mutationFn: (locked: boolean) => api<{ message: string }>(`/attendance/periods/${q.month}/lock`, { method: locked ? 'DELETE' : 'POST' }),
    onSuccess: (r) => {
      toast.success(r.message);
      qc.invalidateQueries({ queryKey: ['attendance'] });
    },
  });

  if (!can('attendance.view')) return <Forbidden />;
  const days = data?.items[0]?.days ?? [];
  const today = new Date().toLocaleDateString('sv-SE');

  return (
    <>
      <PageHeader
        title="Bảng công"
        description="Công từng ngày của nhân viên; bấm vào một ô để xem chi tiết hoặc sửa công"
        breadcrumbs={[{ label: 'Chấm công' }, { label: 'Bảng công' }]}
        actions={
          <>
            <MonthNav month={q.month} onChange={(month) => setQ({ month, page: 1 })} />
            <Button
              variant="outline"
              loading={exporting}
              onClick={async () => {
                setExporting(true);
                try {
                  await download('/attendance/export', { month: q.month, departmentId: q.departmentId, search: q.search }, `bang-cong-${q.month}.xlsx`);
                } finally {
                  setExporting(false);
                }
              }}
            >
              <Download /> Xuất Excel
            </Button>
            {can('attendance.manage') && data && (
              <Button
                variant={data.locked ? 'outline' : 'default'}
                loading={lock.isPending}
                onClick={async () => {
                  const ok = await confirm(
                    data.locked
                      ? { title: `Mở chốt công ${monthLabel(q.month).toLowerCase()}?`, description: 'Nhân viên lại chấm bù, giải trình và Nhân sự lại sửa công được' }
                      : { title: `Chốt công ${monthLabel(q.month).toLowerCase()}?`, description: 'Sau khi chốt không ai chấm bù, sửa công hay duyệt giải trình cho tháng này được nữa', confirmText: 'Chốt công' },
                  );
                  if (ok) lock.mutate(data.locked);
                }}
              >
                {data.locked ? <LockOpen /> : <Lock />} {data.locked ? 'Mở chốt' : 'Chốt công'}
              </Button>
            )}
          </>
        }
      />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <SearchInput value={q.search} onChange={(search) => setQ({ search })} placeholder="Tìm tên, mã, email…" />
          <Combobox
            className="h-8 w-full sm:w-56"
            value={q.departmentId}
            onChange={(departmentId) => setQ({ departmentId })}
            options={departments}
            placeholder="Mọi phòng ban"
            searchPlaceholder="Tìm phòng ban…"
            clearable
          />
          {data?.locked && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              <Lock className="size-3.5" /> Đã chốt công
            </span>
          )}
          <div className="ml-auto hidden xl:block">
            <StatusLegend />
          </div>
        </div>
        {isLoading ? (
          <Skeleton className="m-4 h-96" />
        ) : !data?.items.length ? (
          <EmptyState icon={CalendarClock} title="Không có nhân viên phù hợp" className="py-16" />
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', isFetching && 'opacity-70')}>
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="sticky left-0 z-20 min-w-56 bg-card px-4 py-2 text-left font-medium">Nhân viên</th>
                  {days.map((d) => {
                    const wk = weekday(d.date) >= 6;
                    return (
                      <th
                        key={d.date}
                        className={cn('w-9 min-w-9 px-0 py-2 text-center font-medium', wk && 'text-muted-foreground/50', d.holiday && 'tone-violet tone-text', d.date === today && 'text-primary')}
                        title={d.holiday ?? undefined}
                      >
                        <div className="font-mono tabular-nums">{d.date.slice(8)}</div>
                        <div className="text-[10px] font-normal">{['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][weekday(d.date)]}</div>
                      </th>
                    );
                  })}
                  <th className="min-w-16 px-2 py-2 text-right font-medium">Công</th>
                  <th className="min-w-16 px-2 py-2 text-right font-medium">Muộn</th>
                  <th className="min-w-16 px-2 py-2 text-right font-medium">Sớm</th>
                  <th className="min-w-16 px-2 py-2 text-right font-medium">Thiếu</th>
                  <th className="min-w-16 px-4 py-2 text-right font-medium">Vắng</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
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
                    {r.days.map((d) => {
                      const s = DAY_STATUS[d.status];
                      const quiet = !s.tone;
                      const label = d.status === 'ON_TIME' ? String(d.workValue) : d.leave ? `${d.leave.code}${d.leave.fraction < 1 ? '½' : ''}` : s.short;
                      return (
                        <td key={d.date} className="border-t px-0.5 py-2 text-center group-hover:bg-muted/40">
                          <button
                            onClick={() => setTarget({ employeeId: r.employee.id, date: d.date })}
                            disabled={d.status === 'FUTURE'}
                            title={`${d.date.split('-').reverse().join('/')} · ${d.leave ? `${d.leave.name}${d.leave.fraction < 1 ? ' nửa ngày' : ''}` : s.label}${d.checkIn ? ` · ${d.checkIn}–${d.checkOut ?? '--:--'}` : ''}${d.manual ? ' · đã sửa tay' : ''}`}
                            className={cn(
                              'relative mx-auto grid size-8 place-items-center rounded-lg font-mono text-[11px] font-medium tabular-nums',
                              quiet ? 'text-muted-foreground/40 hover:bg-muted' : cn('tone-chip hover:ring-1 hover:ring-[var(--tone)]', s.tone),
                              d.date === today && 'ring-1 ring-primary',
                            )}
                          >
                            {d.status === 'OFF' && d.workValue ? d.workValue : quiet ? (d.status === 'OFF' ? '·' : s.short) : label}
                            {d.manual && <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-[var(--tone-amber)]" />}
                          </button>
                        </td>
                      );
                    })}
                    <td className="border-t px-2 py-2 text-right font-mono font-semibold tabular-nums group-hover:bg-muted/40">
                      {r.summary.workValue}
                      <span className="text-xs font-normal text-muted-foreground">/{r.summary.standard}</span>
                    </td>
                    <td className={cn('border-t px-2 py-2 text-right font-mono tabular-nums group-hover:bg-muted/40', r.summary.overLateLimit && 'tone-amber tone-text font-semibold')}>
                      {r.summary.lateCount || '–'}
                    </td>
                    <td className="border-t px-2 py-2 text-right font-mono tabular-nums group-hover:bg-muted/40">{r.summary.earlyCount || '–'}</td>
                    <td className="border-t px-2 py-2 text-right font-mono tabular-nums group-hover:bg-muted/40">{r.summary.missing || '–'}</td>
                    <td className="border-t px-4 py-2 text-right font-mono tabular-nums group-hover:bg-muted/40">{r.summary.absent || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.meta.total > 0 && (
          <div className="border-t">
            <DataTablePagination meta={data.meta} onPageChange={(page) => setQ({ page })} onLimitChange={(limit) => setQ({ limit, page: 1 })} />
          </div>
        )}
      </Card>
      <DayDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}
