'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarHeart, CalendarMinus, Hourglass, Palmtree, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/empty-state';
import { BalanceLines, LeaveStatusBadge, LeaveTypeChip, YearNav } from '@/components/leave/parts';
import { LeaveDialog } from '@/components/leave/leave-dialog';
import { CodeTag } from '@/components/code-tag';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useUrlState } from '@/hooks/use-url-state';
import { api } from '@/lib/api';
import { fmtDays, rangeText, thisYear, type Balance, type LeaveItem } from '@/lib/leave';
import { useAuth } from '@/providers/auth-provider';
import { StatTile } from '../dashboard/_components/widgets';

export default function MyLeavePage() {
  const { user } = useAuth();
  const [q, setQ] = useUrlState({ year: String(thisYear()) });
  const year = Number(q.year) || thisYear();
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['leave', 'me', year],
    queryFn: () => api<{ balance: Balance; items: LeaveItem[] }>('/leave/me', { query: { year } }),
    enabled: !!user?.employeeId,
  });

  if (!user?.employeeId) {
    return (
      <>
        <PageHeader title="Nghỉ phép của tôi" breadcrumbs={[{ label: 'Nghỉ phép' }]} />
        <EmptyState icon={Palmtree} title="Tài khoản chưa gắn với hồ sơ nhân viên" description="Liên hệ phòng Nhân sự để gắn tài khoản với hồ sơ của bạn" />
      </>
    );
  }
  const b = data?.balance;
  const other = data?.items.filter((l) => l.status === 'APPROVED' && !l.leaveType?.deductsBalance).reduce((a, l) => a + l.days, 0);

  return (
    <>
      <PageHeader
        title="Nghỉ phép của tôi"
        description="Quỹ phép năm và các đơn nghỉ đã gửi"
        breadcrumbs={[{ label: 'Nghỉ phép' }]}
        actions={
          <>
            <YearNav year={year} onChange={(y) => setQ({ year: String(y) })} />
            <Button onClick={() => setOpen(true)}>
              <Plus /> Tạo đơn nghỉ
            </Button>
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Phép còn có thể xin" value={b ? fmtDays(b.available) : undefined} icon={Palmtree} tone="tone-cyan" note={b ? `Trên tổng ${fmtDays(b.accrued + b.carried - b.carryLost + b.adjusted)} ngày` : undefined} />
            <StatTile label="Đã nghỉ phép năm" value={b ? fmtDays(b.used) : undefined} icon={CalendarMinus} tone="tone-blue" />
            <StatTile label="Đang chờ duyệt" value={b ? fmtDays(b.pending) : undefined} icon={Hourglass} tone="tone-amber" note="Ngày phép trong đơn chưa duyệt" />
            <StatTile label="Nghỉ loại khác" value={other === undefined ? undefined : fmtDays(other)} icon={CalendarHeart} tone="tone-violet" note="Ốm, cưới, tang, không lương…" />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Đơn nghỉ năm {year}</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <Skeleton className="m-5 h-40" />
              ) : !data?.items.length ? (
                <EmptyState
                  icon={Palmtree}
                  title="Chưa có đơn nghỉ nào"
                  action={
                    <Button size="sm" onClick={() => setOpen(true)}>
                      <Plus /> Tạo đơn nghỉ
                    </Button>
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2 text-left font-medium">Đơn</th>
                        <th className="px-3 py-2 text-left font-medium">Loại nghỉ</th>
                        <th className="px-3 py-2 text-left font-medium">Thời gian</th>
                        <th className="px-3 py-2 text-right font-medium">Số ngày</th>
                        <th className="px-5 py-2 text-left font-medium">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((l) => (
                        <tr key={l.id} className="border-t hover:bg-muted/40">
                          <td className="px-5 py-3">
                            <Link href={`/requests/${l.requestId}`} className="hover:underline">
                              <CodeTag>{l.code}</CodeTag>
                            </Link>
                          </td>
                          <td className="px-3 py-3">
                            <LeaveTypeChip type={l.leaveType} />
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums">{rangeText(l)}</td>
                          <td className="px-3 py-3 text-right font-mono font-medium tabular-nums">{fmtDays(l.days)}</td>
                          <td className="px-5 py-3">
                            <LeaveStatusBadge status={l.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Quỹ phép năm {year}</CardTitle>
          </CardHeader>
          <CardContent>{b ? <BalanceLines b={b} /> : <Skeleton className="h-48" />}</CardContent>
        </Card>
      </div>
      <LeaveDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
