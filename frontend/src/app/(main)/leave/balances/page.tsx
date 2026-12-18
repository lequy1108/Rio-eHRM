'use client';

import { useQuery } from '@tanstack/react-query';
import { Download, Palmtree } from 'lucide-react';
import { useState } from 'react';
import { CodeTag } from '@/components/code-tag';
import { DataTablePagination } from '@/components/data-table/pagination';
import { SearchInput } from '@/components/data-table/search-input';
import { EmptyState } from '@/components/empty-state';
import { Forbidden } from '@/components/forbidden';
import { BalanceDialog } from '@/components/leave/balance-dialog';
import { YearNav } from '@/components/leave/parts';
import { PageHeader } from '@/components/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Skeleton } from '@/components/ui/skeleton';
import { useUrlState } from '@/hooks/use-url-state';
import { api, download, fileUrl } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { fmtDays, thisYear, type Balance } from '@/lib/leave';
import { useDepartmentOptions } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

interface Row {
  employee: { id: string; code: string; fullName: string; avatarUrl: string | null; hireDate: string | null; department: string | null; position: string | null };
  balance: Balance;
}

export default function LeaveBalancesPage() {
  const { can } = useAuth();
  const [q, setQ] = useUrlState({ year: String(thisYear()), departmentId: '' }, { limit: 20 });
  const year = Number(q.year) || thisYear();
  const [picked, setPicked] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { data: departments = [] } = useDepartmentOptions();
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['leave', 'balances', q],
    queryFn: () =>
      api<{ items: Row[]; meta: { page: number; limit: number; total: number; totalPages: number } }>('/leave/balances', {
        query: { year, departmentId: q.departmentId, search: q.search, page: q.page, limit: q.limit },
      }),
    placeholderData: (p) => p,
    enabled: can('leave.manage'),
  });
  if (!can('leave.manage')) return <Forbidden />;

  const num = (n: number, cls?: string) => <td className={cn('px-3 py-3 text-right font-mono tabular-nums', cls)}>{n ? fmtDays(n) : '–'}</td>;

  return (
    <>
      <PageHeader
        title="Quỹ phép"
        description="Phép năm của từng nhân viên; bấm vào một dòng để cộng trừ phép hoặc xem chi tiết"
        breadcrumbs={[{ label: 'Nghỉ phép' }, { label: 'Quỹ phép' }]}
        actions={
          <>
            <YearNav year={year} onChange={(y) => setQ({ year: String(y), page: 1 })} />
            <Button
              variant="outline"
              loading={exporting}
              onClick={async () => {
                setExporting(true);
                try {
                  await download('/leave/balances/export', { year, departmentId: q.departmentId, search: q.search }, `nghi-phep-${year}.xlsx`);
                } finally {
                  setExporting(false);
                }
              }}
            >
              <Download /> Báo cáo Excel
            </Button>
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
        </div>
        {isLoading ? (
          <Skeleton className="m-4 h-80" />
        ) : !data?.items.length ? (
          <EmptyState icon={Palmtree} title="Không có nhân viên phù hợp" className="py-16" />
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', isFetching && 'opacity-70')}>
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Nhân viên</th>
                  <th className="px-3 py-2 text-left font-medium">Vào làm</th>
                  <th className="px-3 py-2 text-right font-medium">Được hưởng</th>
                  <th className="px-3 py-2 text-right font-medium">Tồn năm trước</th>
                  <th className="px-3 py-2 text-right font-medium">Điều chỉnh</th>
                  <th className="px-3 py-2 text-right font-medium">Đã nghỉ</th>
                  <th className="px-3 py-2 text-right font-medium">Chờ duyệt</th>
                  <th className="px-4 py-2 text-right font-medium">Còn lại</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map(({ employee: e, balance: b }) => (
                  <tr key={e.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setPicked(e.id)}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={e.fullName} src={fileUrl(e.avatarUrl)} className="size-8" />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{e.fullName}</div>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <CodeTag>{e.code}</CodeTag>
                            <span className="truncate">{e.department}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs tabular-nums">{formatDate(e.hireDate)}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {fmtDays(b.entitled)}
                      {b.seniority > 0 && <span className="ml-1 text-xs text-muted-foreground">(+{b.seniority})</span>}
                    </td>
                    <td className={cn('px-3 py-3 text-right font-mono tabular-nums', b.carryLost > 0 && 'text-muted-foreground line-through decoration-muted-foreground/50')} title={b.carryLost ? `Hết hạn, mất ${fmtDays(b.carryLost)} ngày` : undefined}>
                      {b.carried ? fmtDays(b.carried) : '–'}
                    </td>
                    {num(b.adjusted)}
                    {num(b.used)}
                    {num(b.pending, 'tone-amber tone-text')}
                    <td className={cn('px-4 py-3 text-right font-mono font-semibold tabular-nums', b.remaining < 0 && 'text-destructive')}>{fmtDays(b.remaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <DataTablePagination meta={data.meta} onPageChange={(page) => setQ({ page })} onLimitChange={(limit) => setQ({ limit, page: 1 })} />
          </div>
        )}
      </Card>
      <BalanceDialog employeeId={picked} year={year} onClose={() => setPicked(null)} />
    </>
  );
}
