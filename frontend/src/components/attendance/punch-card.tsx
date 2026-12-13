'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fingerprint, LogIn, LogOut, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import type { TodayInfo } from '@/lib/attendance';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { DayStatusBadge } from './parts';

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Thẻ chấm công hôm nay: đồng hồ, ca, giờ vào/ra và nút chấm */
export function PunchCard({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const now = useClock();
  const { data, isLoading, error } = useQuery({
    queryKey: ['attendance', 'today'],
    queryFn: () => api<TodayInfo>('/attendance/today'),
    enabled: !!user?.employeeId,
    refetchInterval: 60_000,
  });
  const punch = useMutation({
    mutationFn: () => api<TodayInfo>('/attendance/punch', { method: 'POST' }),
    onSuccess: (d) => {
      qc.setQueryData(['attendance', 'today'], d);
      qc.invalidateQueries({ queryKey: ['attendance', 'me'] });
      toast.success(d.day.checkOut ? `Đã chấm ra lúc ${d.day.checkOut}` : `Đã chấm vào lúc ${d.day.checkIn}`);
    },
  });

  if (!user?.employeeId) return null;
  if (isLoading) return <Skeleton className={cn('rounded-2xl', compact ? 'h-40' : 'h-64')} />;
  if (error || !data) return null;

  const d = data.day;
  const isIn = !d.checkIn;
  const blocked = !data.ipAllowed || data.locked || d.manual;
  const time = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: compact ? undefined : '2-digit' });

  return (
    <Card>
      <CardContent className={cn('flex flex-col gap-5 p-6', compact && 'gap-4 p-5')}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm text-muted-foreground">
              {now.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric' }).replace(/^./, (c) => c.toUpperCase())}
            </div>
            <div className={cn('font-mono font-semibold tracking-tight tabular-nums', compact ? 'text-3xl' : 'text-5xl')}>{time}</div>
          </div>
          <span className={cn('tone-chip grid shrink-0 place-items-center rounded-xl', compact ? 'size-10' : 'size-12', d.shift ? `tone-${d.shift.color}` : 'tone-blue')}>
            <Fingerprint className={compact ? 'size-5' : 'size-6'} />
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-muted/60 px-2 py-2.5">
            <div className={cn('font-mono font-semibold whitespace-nowrap tabular-nums', compact ? 'text-xs leading-5' : 'text-sm')}>{d.shift ? `${d.shift.startTime}–${d.shift.endTime}` : '—'}</div>
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{d.shift?.name ?? 'Chưa có ca'}</div>
          </div>
          <div className="rounded-xl bg-muted/60 px-2 py-2.5">
            <div className="font-mono text-sm font-semibold tabular-nums">{d.checkIn ?? '--:--'}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">Giờ vào</div>
          </div>
          <div className="rounded-xl bg-muted/60 px-2 py-2.5">
            <div className="font-mono text-sm font-semibold tabular-nums">{d.checkOut ?? '--:--'}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">Giờ ra</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {d.holiday ? (
            <span className="text-sm text-muted-foreground">Hôm nay nghỉ lễ: {d.holiday}</span>
          ) : (
            <DayStatusBadge status={d.status} />
          )}
          <Button size={compact ? 'default' : 'lg'} disabled={blocked} loading={punch.isPending} onClick={() => punch.mutate()} className="min-w-36">
            {isIn ? <LogIn /> : <LogOut />} {isIn ? 'Chấm vào' : d.checkOut ? 'Chấm ra lại' : 'Chấm ra'}
          </Button>
        </div>
        {!data.ipAllowed && (
          <p className="flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            Chỉ chấm công được khi dùng mạng công ty. Địa chỉ IP hiện tại: <span className="font-mono">{data.ip}</span>
          </p>
        )}
        {d.manual && <p className="text-xs text-muted-foreground">Ngày này đã được phòng Nhân sự sửa công{d.note ? `: ${d.note}` : ''}</p>}
        {data.locked && <p className="text-xs text-muted-foreground">Tháng này đã chốt công</p>}
      </CardContent>
    </Card>
  );
}
