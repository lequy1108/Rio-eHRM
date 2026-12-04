'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** "5 phút trước", "hôm qua"… */
function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 172800) return 'hôm qua';
  if (s < 604800) return `${Math.floor(s / 86400)} ngày trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
}

/** Chuông thông báo trên thanh trên cùng, tự kiểm tra mỗi 30 giây */
export function NotificationBell() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ items: Notification[]; unread: number }>('/notifications', { query: { limit: 20 } }),
    enabled: !!user,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const unread = data?.unread ?? 0;
  const read = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const readAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative size-11 rounded-xl bg-card hover:bg-muted" aria-label={unread ? `${unread} thông báo chưa đọc` : 'Thông báo'}>
          <Bell />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 font-mono text-[10px] leading-none text-white tabular-nums">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <span className="text-sm font-medium">Thông báo</span>
          {unread > 0 && (
            <Button variant="ghost" size="sm" className="-mr-2 h-7 text-muted-foreground" onClick={() => readAll.mutate()}>
              <CheckCheck /> Đánh dấu đã đọc hết
            </Button>
          )}
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {!data?.items.length ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
              <Inbox className="size-6" strokeWidth={1.5} />
              Chưa có thông báo nào
            </div>
          ) : (
            <ul className="divide-y">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    className={cn('flex w-full gap-3 px-4 py-3 text-left hover:bg-muted/60', !n.readAt && 'bg-primary/[0.04]')}
                    onClick={() => {
                      if (!n.readAt) read.mutate(n.id);
                      setOpen(false);
                      if (n.link) router.push(n.link);
                    }}
                  >
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} />
                    <span className="min-w-0 flex-1 space-y-0.5">
                      <span className={cn('block text-sm', !n.readAt && 'font-medium')}>{n.title}</span>
                      {n.body && <span className="line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>}
                      <span className="block text-xs text-muted-foreground">{ago(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
