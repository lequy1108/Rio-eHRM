'use client';

import { useQuery } from '@tanstack/react-query';
import { FileText, UserPen } from 'lucide-react';
import { useState } from 'react';
import { ProfileUpdateDialog } from '@/components/approvals/profile-update-dialog';
import { RequestsTable } from '@/components/approvals/requests-table';
import { SearchInput } from '@/components/data-table/search-input';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useUrlState } from '@/hooks/use-url-state';
import { api } from '@/lib/api';
import { REQUEST_STATUS, type ApprovalRequest } from '@/lib/approvals';
import type { Paginated } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';

const STATUS_OPTIONS = Object.entries(REQUEST_STATUS).map(([value, s]) => ({ value, label: s.label }));

export default function MyRequestsPage() {
  const { user } = useAuth();
  const [q, setQ] = useUrlState({ status: '' });
  const [open, setOpen] = useState(false);
  const { data, isFetching } = useQuery({
    queryKey: ['requests', 'mine', q],
    queryFn: () => api<Paginated<ApprovalRequest>>('/requests/mine', { query: { page: q.page, limit: q.limit, search: q.search, status: q.status } }),
    placeholderData: (p) => p,
  });
  const hasEmployee = !!user?.employeeId;

  return (
    <>
      <PageHeader
        title="Đơn của tôi"
        description="Các đơn bạn đã gửi và tình trạng duyệt"
        breadcrumbs={[{ label: 'Đơn của tôi' }]}
        actions={
          hasEmployee && (
            <Button onClick={() => setOpen(true)}>
              <UserPen /> Đề nghị cập nhật thông tin
            </Button>
          )
        }
      />
      <RequestsTable
        id="requests-mine"
        showRequester={false}
        data={data}
        loading={isFetching}
        onPageChange={(page) => setQ({ page })}
        onLimitChange={(limit) => setQ({ limit })}
        toolbar={
          <>
            <SearchInput value={q.search} onChange={(search) => setQ({ search })} placeholder="Mã đơn…" />
            <Select
              className="h-8 w-full sm:w-44"
              value={q.status}
              onChange={(status) => setQ({ status })}
              options={STATUS_OPTIONS}
              placeholder="Trạng thái"
              clearable
              clearLabel="Mọi trạng thái"
            />
          </>
        }
        empty={
          <EmptyState
            icon={FileText}
            title={q.status || q.search ? 'Không có đơn phù hợp' : 'Bạn chưa gửi đơn nào'}
            description={
              hasEmployee
                ? 'Nghỉ phép, làm thêm giờ và các loại đơn khác sẽ có ở đây khi công ty bật các chức năng đó'
                : 'Tài khoản chưa gắn với hồ sơ nhân viên nên chưa gửi được đơn'
            }
            action={
              hasEmployee && !q.status && !q.search ? (
                <Button size="sm" onClick={() => setOpen(true)}>
                  <UserPen /> Đề nghị cập nhật thông tin
                </Button>
              ) : undefined
            }
          />
        }
      />
      <ProfileUpdateDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
