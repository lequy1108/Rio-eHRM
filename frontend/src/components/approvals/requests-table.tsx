'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { CodeTag } from '@/components/code-tag';
import { DataTable, type DataTableProps } from '@/components/data-table/data-table';
import { Avatar } from '@/components/ui/avatar';
import { fileUrl } from '@/lib/api';
import type { ApprovalRequest } from '@/lib/approvals';
import { formatDateTime } from '@/lib/format';
import { RequestStatusBadge, StepProgress } from './parts';

/** Bảng đơn dùng chung cho Chờ tôi duyệt, Tất cả đơn, Đơn của tôi */
export function RequestsTable({
  showRequester = true,
  ...props
}: Omit<DataTableProps<ApprovalRequest>, 'columns' | 'onRowClick'> & { showRequester?: boolean }) {
  const router = useRouter();
  const columns = useMemo<ColumnDef<ApprovalRequest>[]>(
    () => [
      {
        id: 'code',
        header: 'Mã đơn',
        meta: { title: 'Mã đơn', alwaysVisible: true, className: 'w-32' },
        cell: ({ row }) => <CodeTag>{row.original.code}</CodeTag>,
      },
      ...(showRequester
        ? [
            {
              id: 'requester',
              header: 'Người gửi',
              meta: { title: 'Người gửi' },
              cell: ({ row }) => {
                const e = row.original.employee;
                return e ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={e.fullName} src={fileUrl(e.avatarUrl)} className="size-7" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{e.fullName}</div>
                      <div className="truncate text-xs text-muted-foreground">{[e.code, e.department?.name].filter(Boolean).join(' · ')}</div>
                    </div>
                  </div>
                ) : null;
              },
            } satisfies ColumnDef<ApprovalRequest>,
          ]
        : []),
      {
        id: 'title',
        header: 'Nội dung',
        meta: { title: 'Nội dung' },
        cell: ({ row }) => {
          const r = row.original;
          const n = Array.isArray(r.payload?.changes) ? (r.payload.changes as unknown[]).length : null;
          return (
            <div className="min-w-0">
              <div className="truncate">{r.title}</div>
              {n !== null && <div className="text-xs text-muted-foreground">{n} thông tin thay đổi</div>}
            </div>
          );
        },
      },
      {
        id: 'createdAt',
        header: 'Ngày gửi',
        meta: { title: 'Ngày gửi' },
        cell: ({ row }) => <span className="font-mono text-xs whitespace-nowrap tabular-nums">{formatDateTime(row.original.createdAt)}</span>,
      },
      {
        id: 'progress',
        header: 'Tiến độ',
        meta: { title: 'Tiến độ' },
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-1">
              <StepProgress done={r.stepDone} total={r.stepCount} status={r.status} />
              {r.currentStepName && <div className="text-xs text-muted-foreground">Chờ {r.currentStepName.toLowerCase()}</div>}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: 'Trạng thái',
        meta: { title: 'Trạng thái' },
        cell: ({ row }) => <RequestStatusBadge status={row.original.status} />,
      },
    ],
    [showRequester],
  );
  return <DataTable {...props} columns={columns} onRowClick={(r) => router.push(`/requests/${r.id}`)} />;
}
