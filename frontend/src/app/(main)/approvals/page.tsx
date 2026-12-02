'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Inbox, UserRoundCheck } from 'lucide-react';
import { toast } from 'sonner';
import { DelegationDialog } from '@/components/approvals/delegation-dialog';
import { RequestsTable } from '@/components/approvals/requests-table';
import { SearchInput } from '@/components/data-table/search-input';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUrlState } from '@/hooks/use-url-state';
import { api } from '@/lib/api';
import { REQUEST_STATUS, usePendingCount, type ApprovalRequest } from '@/lib/approvals';
import type { Paginated } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';
import { useConfirm } from '@/providers/confirm-provider';
import { useState } from 'react';

const STATUS_OPTIONS = Object.entries(REQUEST_STATUS).map(([value, s]) => ({ value, label: s.label }));

export default function ApprovalsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const canAll = can('approvals.manage');
  const [q, setQ, { activeFilters, reset }] = useUrlState({ tab: 'pending', status: '' });
  const tab = canAll && q.tab === 'all' ? 'all' : 'pending';
  const [delegating, setDelegating] = useState(false);
  const { data: count } = usePendingCount();

  const { data, isFetching } = useQuery({
    queryKey: ['requests', tab, q],
    queryFn: () =>
      api<Paginated<ApprovalRequest>>(tab === 'all' ? '/requests' : '/requests/pending', {
        query: { page: q.page, limit: q.limit, search: q.search, status: tab === 'all' ? q.status : undefined },
      }),
    placeholderData: (p) => p,
    refetchInterval: tab === 'pending' ? 30_000 : false,
  });

  const bulk = useMutation({
    mutationFn: (ids: string[]) => api<{ approved: number; results: { ok: boolean; error?: string }[] }>('/requests/bulk-approve', { method: 'POST', body: { ids } }),
    onSuccess: (r, ids) => {
      const failed = ids.length - r.approved;
      if (failed) toast.warning(`Đã duyệt ${r.approved} đơn, ${failed} đơn không duyệt được vì đã có người xử lý`);
      else toast.success(`Đã duyệt ${r.approved} đơn`);
      qc.invalidateQueries({ queryKey: ['requests'] });
    },
  });

  return (
    <>
      <PageHeader
        title="Phê duyệt"
        description="Đơn đang chờ bạn duyệt, kể cả đơn được uỷ quyền duyệt thay"
        breadcrumbs={[{ label: 'Phê duyệt' }]}
        actions={
          <Button variant="outline" onClick={() => setDelegating(true)}>
            <UserRoundCheck /> Uỷ quyền duyệt
          </Button>
        }
      />
      {canAll && (
        <Tabs value={tab} onValueChange={(v) => setQ({ tab: v, page: 1, status: '' })} className="mb-4">
          <TabsList>
            <TabsTrigger value="pending">
              Chờ tôi duyệt
              {!!count && <span className="rounded-full bg-primary px-1.5 font-mono text-[11px] leading-4 text-primary-foreground tabular-nums">{count}</span>}
            </TabsTrigger>
            <TabsTrigger value="all">Tất cả đơn</TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      <RequestsTable
        id={`requests-${tab}`}
        data={data}
        loading={isFetching}
        onPageChange={(page) => setQ({ page })}
        onLimitChange={(limit) => setQ({ limit })}
        selectable={tab === 'pending'}
        bulkActions={(rows, clear) => (
          <Button
            size="sm"
            loading={bulk.isPending}
            onClick={async () => {
              if (await confirm({ title: `Duyệt ${rows.length} đơn đã chọn?`, description: 'Các đơn chuyển sang bước tiếp theo hoặc hoàn tất', confirmText: 'Duyệt' })) {
                bulk.mutate(rows.map((r) => r.id), { onSuccess: clear });
              }
            }}
          >
            <CheckCheck /> Duyệt {rows.length} đơn
          </Button>
        )}
        toolbar={
          <>
            <SearchInput value={q.search} onChange={(search) => setQ({ search })} placeholder="Mã đơn, tên, mã NV…" />
            {tab === 'all' && (
              <Select
                className="h-8 w-full sm:w-44"
                value={q.status}
                onChange={(status) => setQ({ status })}
                options={STATUS_OPTIONS}
                placeholder="Trạng thái"
                clearable
                clearLabel="Mọi trạng thái"
              />
            )}
            {tab === 'all' && activeFilters > 1 && (
              <Button variant="ghost" size="sm" onClick={reset}>
                Xoá lọc
              </Button>
            )}
          </>
        }
        empty={
          <EmptyState
            icon={Inbox}
            title={tab === 'pending' ? (q.search ? 'Không có đơn phù hợp' : 'Không có đơn nào chờ bạn duyệt') : 'Chưa có đơn nào'}
            description={tab === 'pending' && !q.search ? 'Đơn mới sẽ hiện ở đây và trên chuông thông báo' : undefined}
          />
        }
      />
      <DelegationDialog open={delegating} onOpenChange={setDelegating} />
    </>
  );
}
