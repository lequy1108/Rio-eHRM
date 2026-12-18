'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Inbox, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CodeTag } from '@/components/code-tag';
import { Avatar } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, fileUrl } from '@/lib/api';
import type { ApprovalRequest } from '@/lib/approvals';
import { formatTenure } from '@/lib/format';
import type { Employee, Paginated } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}

/** Băng chào đầu trang: cùng màu thẻ, hoạ tiết vòng tròn rất nhạt */
export function GreetingBanner({ name, line, children }: { name: string; line: ReactNode; children?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-card p-6 shadow-[0_1px_2px_rgb(0_0_0/0.03),0_8px_24px_-12px_rgb(30_40_90/0.08)] sm:p-7 dark:shadow-none">
      <svg className="pointer-events-none absolute -top-16 right-0 h-[150%] text-foreground" viewBox="0 0 400 400" fill="none" aria-hidden>
        <circle cx="300" cy="200" r="170" stroke="currentColor" strokeOpacity=".03" strokeWidth="40" />
        <circle cx="300" cy="200" r="95" stroke="currentColor" strokeOpacity=".05" strokeWidth="2" />
        <circle cx="300" cy="200" r="55" fill="currentColor" fillOpacity=".03" />
      </svg>
      <div className="relative max-w-xl space-y-1.5">
        <p className="text-sm text-muted-foreground">{greeting()},</p>
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight">{name}</h1>
        <p className="text-sm text-muted-foreground">{line}</p>
      </div>
      {children && <div className="relative mt-5 flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** Nút trong băng chào */
export function BannerAction({ href, icon: Icon, children, primary }: { href: string; icon: LucideIcon; children: ReactNode; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        'pressable inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-sm font-medium',
        primary ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-muted text-foreground hover:bg-muted/70',
      )}
    >
      <Icon className="size-4" /> {children}
    </Link>
  );
}

/** Thẻ số liệu có ô icon màu */
export function StatTile({
  label,
  value,
  note,
  href,
  icon: Icon,
  tone,
}: {
  label: string;
  value?: number | string;
  note?: string;
  href?: string;
  icon: LucideIcon;
  tone: string;
}) {
  const body = (
    <Card className={cn('h-full', href && 'lift')}>
      <CardContent className="flex h-full items-start gap-4 p-5">
        <span className={cn('tone-chip grid size-11 shrink-0 place-items-center rounded-xl', tone)}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 space-y-1">
          <div className="truncate text-sm text-muted-foreground">{label}</div>
          {value === undefined ? <Skeleton className="h-8 w-14" /> : <div className="text-[28px] leading-none font-semibold tabular-nums">{value}</div>}
          <div className="min-h-4 text-xs text-muted-foreground">{note}</div>
        </div>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/** Vòng tròn tỉ lệ (donut), mỗi phần một màu */
export function Ring({ parts, size = 132, label, sub }: { parts: { value: number; tone: string }[]; size?: number; label: ReactNode; sub?: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" className="stroke-muted" strokeWidth="12" />
        {parts.map((p, i) => {
          const len = (p.value / total) * c;
          const el = (
            <circle
              key={i}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              strokeWidth="12"
              strokeLinecap="round"
              className={cn(p.tone)}
              style={{ stroke: 'var(--tone)', strokeDasharray: `${Math.max(len - 3, 0.01)} ${c}`, strokeDashoffset: -offset }}
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-2xl leading-none font-semibold tabular-nums">{label}</div>
          {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
        </div>
      </div>
    </div>
  );
}

/** Đơn đang chờ mình duyệt, dạng hộp thư */
export function PendingApprovalsCard() {
  const { data, isLoading } = useQuery({
    queryKey: ['requests', 'pending', { dashboard: true }],
    queryFn: () => api<Paginated<ApprovalRequest>>('/requests/pending', { query: { limit: 4 } }),
    refetchInterval: 30_000,
  });
  const total = data?.meta.total ?? 0;
  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Chờ bạn duyệt</CardTitle>
        <Link href="/approvals" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          {total > 0 ? `Xem ${total}` : 'Mở'} <ArrowRight className="size-4" />
        </Link>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {isLoading ? (
          Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)
        ) : !data?.items.length ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
            <span className="tone-chip tone-green grid size-11 place-items-center rounded-xl">
              <Inbox className="size-5" />
            </span>
            Không có đơn nào đang chờ
          </div>
        ) : (
          data.items.map((r) => (
            <Link key={r.id} href={`/requests/${r.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-muted/70">
              <Avatar name={r.employee?.fullName} src={fileUrl(r.employee?.avatarUrl)} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{r.employee?.fullName}</span>
                <span className="block truncate text-xs text-muted-foreground">{r.title}</span>
              </span>
              <span className="size-2 shrink-0 rounded-full bg-primary" />
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/** Thẻ "tôi" cuối cột phải: ảnh, chức vụ và vài con số */
export function MeCard() {
  const { user } = useAuth();
  const { data: me } = useQuery({ queryKey: ['employees', 'me'], queryFn: () => api<Employee>('/employees/me'), enabled: !!user?.employeeId });
  if (!user) return null;
  const name = me?.fullName ?? user.employee?.fullName ?? user.email;
  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <Link href="/profile" className="flex items-center gap-3">
          <Avatar name={name} src={fileUrl(me?.avatarUrl ?? user.employee?.avatarUrl)} className="size-12 rounded-2xl text-sm" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{name}</span>
            <span className="block truncate text-xs text-muted-foreground">{me?.position?.name ?? user.role?.name}</span>
          </span>
        </Link>
        {me && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-muted/60 px-2 py-2.5">
              <CodeTag className="border-0 bg-transparent p-0 text-sm font-semibold text-foreground">{me.code}</CodeTag>
              <div className="mt-0.5 text-[11px] text-muted-foreground">Mã NV</div>
            </div>
            <div className="rounded-xl bg-muted/60 px-2 py-2.5">
              <div className="text-[13px] leading-tight font-semibold">{formatTenure(me.hireDate)}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">Thâm niên</div>
            </div>
            <div className="rounded-xl bg-muted/60 px-2 py-2.5">
              <div className="line-clamp-2 text-[13px] leading-tight font-semibold">{me.department?.name ?? "—"}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">Phòng ban</div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
