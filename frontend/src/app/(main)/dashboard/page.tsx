'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BadgeCheck, FileClock, FileText, Hourglass, Inbox, UserPen, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { CodeTag } from '@/components/code-tag';
import { StatusBadge } from '@/components/status-badge';
import { Avatar } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, fileUrl } from '@/lib/api';
import { usePendingCount, type ApprovalRequest } from '@/lib/approvals';
import { formatDate } from '@/lib/format';
import { GENDER_LABEL, type EmployeeStats, type EmployeeStatus, type Paginated } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { PunchCard } from '@/components/attendance/punch-card';
import { CalendarRail } from './_components/calendar-rail';
import { ExpiringContracts } from './_components/expiring-contracts';
import { HeadcountChart, type TrendPoint } from './_components/headcount-chart';
import { BannerAction, GreetingBanner, MeCard, PendingApprovalsCard, Ring, StatTile } from './_components/widgets';

const diff = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : 'Không đổi');
const TODAY = () =>
  new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
const DEP_TONES = ['tone-blue', 'tone-violet', 'tone-pink', 'tone-orange', 'tone-green', 'tone-cyan', 'tone-amber'];
const GENDER_TONES: Record<string, string> = { MALE: 'tone-blue', FEMALE: 'tone-pink', OTHER: 'tone-violet', UNKNOWN: 'tone-amber' };

function Header({ title, href, link = 'Xem tất cả' }: { title: string; href?: string; link?: string }) {
  return (
    <CardHeader className="flex-row items-center justify-between">
      <CardTitle>{title}</CardTitle>
      {href && (
        <Link href={href} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          {link} <ArrowRight className="size-4" />
        </Link>
      )}
    </CardHeader>
  );
}

/** Bảng điều khiển của nhân viên (không có quyền xem nhân sự) */
function StaffDashboard() {
  const { user } = useAuth();
  const { data: pending = 0 } = usePendingCount();
  const useMine = (status: string) =>
    useQuery({
      queryKey: ['requests', 'mine', { status, dashboard: true }],
      queryFn: () => api<Paginated<ApprovalRequest>>('/requests/mine', { query: { status, limit: 1 } }),
    });
  const waiting = useMine('PENDING');
  const done = useMine('APPROVED');
  const returned = useMine('RETURNED');
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-6">
        <GreetingBanner name={user?.employee?.fullName ?? user?.email ?? ''} line={TODAY()}>
          <BannerAction href="/profile" icon={UserPen} primary>
            Hồ sơ của tôi
          </BannerAction>
          <BannerAction href="/requests" icon={FileText}>
            Đơn của tôi
          </BannerAction>
        </GreetingBanner>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatTile label="Đơn đang chờ duyệt" value={waiting.data?.meta.total} icon={Hourglass} tone="tone-amber" href="/requests?status=PENDING" />
          <StatTile label="Đơn trả lại cần sửa" value={returned.data?.meta.total} icon={FileClock} tone="tone-pink" href="/requests?status=RETURNED" />
          <StatTile label="Đơn đã duyệt" value={done.data?.meta.total} icon={BadgeCheck} tone="tone-green" href="/requests?status=APPROVED" />
        </div>
        {pending > 0 && <PendingApprovalsCard />}
        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <span className="tone-chip tone-violet grid size-11 shrink-0 place-items-center rounded-xl">
              <Inbox className="size-5" />
            </span>
            <p className="flex-1 text-sm text-muted-foreground">Nghỉ phép và phiếu lương của bạn sẽ hiện ở đây khi công ty bật các chức năng đó</p>
          </CardContent>
        </Card>
      </div>
      <aside className="space-y-4">
        <PunchCard compact />
        <CalendarRail />
        <MeCard />
      </aside>
    </div>
  );
}

export default function DashboardPage() {
  const { user, can } = useAuth();
  const isStaff = !can('employees.view');
  const { data: pending = 0 } = usePendingCount();
  const { data: s } = useQuery({
    queryKey: ['employees', 'stats'],
    queryFn: () => api<EmployeeStats & { headcountTrend: TrendPoint[] }>('/employees/stats'),
    enabled: !isStaff,
  });

  if (isStaff) return <StaffDashboard />;

  const count = (st: EmployeeStatus) => s?.byStatus.find((x) => x.status === st)?.count ?? 0;
  const trend = s?.headcountTrend ?? [];
  const prev = trend.length > 1 ? trend[trend.length - 2] : undefined;
  const cur = trend[trend.length - 1];
  const prevMonth = prev ? `tháng ${Number(prev.month.slice(5))}` : '';
  const pct = (n: number) => (s?.total ? Math.round((n / s.total) * 100) : 0);
  const maxDep = Math.max(...(s?.byDepartment.map((d) => d.count) ?? [1]), 1);
  const genderTotal = s?.byGender.reduce((a, g) => a + g.count, 0) || 0;
  const name = user?.employee?.fullName ?? user?.email ?? '';

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-6">
        <GreetingBanner
          name={name}
          line={
            <>
              {TODAY()}
              {pending > 0 && (
                <>
                  {' · '}
                  <span className="font-medium text-foreground">{pending} đơn</span> đang chờ bạn duyệt
                </>
              )}
            </>
          }
        >
          {pending > 0 && (
            <BannerAction href="/approvals" icon={Inbox} primary>
              Duyệt đơn
            </BannerAction>
          )}
          {can('employees.create') && (
            <BannerAction href="/employees?new=1" icon={UserPlus} primary={!pending}>
              Thêm nhân viên
            </BannerAction>
          )}
          <BannerAction href="/org-chart" icon={Users}>
            Sơ đồ tổ chức
          </BannerAction>
        </GreetingBanner>

        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
          <StatTile
            label="Tổng nhân sự"
            value={s?.total}
            icon={Users}
            tone="tone-blue"
            note={cur && prev ? `${diff(cur.total - prev.total)} so với ${prevMonth}` : undefined}
            href="/employees"
          />
          <StatTile label="Chính thức" value={s && count('ACTIVE')} icon={BadgeCheck} tone="tone-green" note={s && `${pct(count('ACTIVE'))}% tổng nhân sự`} href="/employees?status=ACTIVE" />
          <StatTile
            label="Đang thử việc"
            value={s && count('PROBATION')}
            icon={Hourglass}
            tone="tone-amber"
            note={s && `${pct(count('PROBATION'))}% tổng nhân sự`}
            href="/employees?status=PROBATION"
          />
          <StatTile
            label="Vào làm tháng này"
            value={s?.newThisMonth}
            icon={UserPlus}
            tone="tone-violet"
            note={cur && prev ? `${diff(cur.hires - prev.hires)} so với ${prevMonth}` : undefined}
            href="/employees?sortBy=hireDate&order=DESC"
          />
        </div>

        <div className="grid gap-6 2xl:grid-cols-5">
          <Card className="2xl:col-span-3">
            <Header title="Biến động nhân sự 12 tháng" />
            <CardContent>{s ? <HeadcountChart data={trend} /> : <Skeleton className="h-72 w-full" />}</CardContent>
          </Card>
          <Card className="2xl:col-span-2">
            <Header title="Giới tính" />
            <CardContent className="flex flex-col items-center gap-6 sm:flex-row 2xl:flex-col">
              {!s ? (
                <Skeleton className="size-32 rounded-full" />
              ) : (
                <>
                  <Ring parts={s.byGender.map((g) => ({ value: g.count, tone: GENDER_TONES[g.gender] ?? 'tone-amber' }))} label={genderTotal} sub="người" size={148} />
                  <div className="w-full space-y-2.5">
                    {s.byGender.map((g) => (
                      <div key={g.gender} className={cn('flex items-center gap-2.5 text-sm', GENDER_TONES[g.gender] ?? 'tone-amber')}>
                        <span className="tone-bg size-2.5 rounded-full" />
                        <span className="flex-1">{g.gender === 'UNKNOWN' ? 'Chưa cập nhật' : GENDER_LABEL[g.gender]}</span>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {g.count} · {Math.round((g.count / (genderTotal || 1)) * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <Header title="Theo phòng ban" href="/departments" />
            <CardContent className="space-y-3.5">
              {!s
                ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)
                : s.byDepartment.map((d, i) => (
                    <div key={d.department} className={cn('space-y-1.5', DEP_TONES[i % DEP_TONES.length])}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="truncate">{d.department}</span>
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">{d.count}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="tone-bg h-2 rounded-full" style={{ width: `${(d.count / maxDep) * 100}%` }} />
                      </div>
                    </div>
                  ))}
            </CardContent>
          </Card>
          <PendingApprovalsCard />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <Header title="Vào làm gần đây" href="/employees?sortBy=hireDate&order=DESC" />
            <CardContent className="space-y-1">
              {!s
                ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="my-2 h-10 w-full" />)
                : s.recentHires.map((e) => (
                    <Link key={e.id} href={`/employees/${e.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-muted/70">
                      <Avatar name={e.fullName} src={fileUrl(e.avatarUrl)} className="size-10" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{e.fullName}</span>
                          <CodeTag>{e.code}</CodeTag>
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {[e.position?.name, e.department?.name].filter(Boolean).join(' · ') || e.email} · <span className="font-mono tabular-nums">{formatDate(e.hireDate)}</span>
                        </div>
                      </div>
                      <StatusBadge status={e.status} />
                    </Link>
                  ))}
            </CardContent>
          </Card>
          {can('contracts.view') ? <ExpiringContracts /> : <div className="hidden lg:block" />}
        </div>
      </div>

      <aside className="space-y-4">
        <PunchCard compact />
        <CalendarRail />
        <MeCard />
      </aside>
    </div>
  );
}
