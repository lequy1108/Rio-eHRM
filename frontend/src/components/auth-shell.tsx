'use client';

import { BadgeCheck, CalendarDays, Inbox, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { AppName, LogoMark } from '@/components/layout/sidebar';
import { useBranding } from '@/lib/branding';
import { cn } from '@/lib/utils';

function Copyright() {
  const b = useBranding();
  return (
    <p className="relative text-sm text-white/50">
      © {new Date().getFullYear()} {b.companyName || b.appName}
    </p>
  );
}

/** Thẻ kính nhỏ trang trí bên trái màn đăng nhập */
function Glass({ className, icon: Icon, tone, title, sub }: { className?: string; icon: typeof Users; tone: string; title: string; sub: string }) {
  return (
    <div className={cn('flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 shadow-2xl backdrop-blur-xl', className)}>
      <span className={cn('tone-chip grid size-10 place-items-center rounded-xl', tone)}>
        <Icon className="size-5" />
      </span>
      <span>
        <span className="block text-sm font-medium text-white">{title}</span>
        <span className="block text-xs text-white/55">{sub}</span>
      </span>
    </div>
  );
}

/** Khung chung của các trang chưa đăng nhập: đăng nhập, quên mật khẩu, đặt mật khẩu */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="dark relative hidden flex-col justify-between overflow-hidden bg-[oklch(0.15_0.035_268)] p-10 text-white lg:flex">
        {/* Quầng màu phía sau */}
        <span className="pointer-events-none absolute -top-40 -left-32 size-[520px] rounded-full bg-primary/50 blur-[120px]" />
        <span className="pointer-events-none absolute right-[-120px] bottom-[-160px] size-[520px] rounded-full bg-tone-violet/40 blur-[120px]" />
        <span className="pointer-events-none absolute top-1/3 right-1/4 size-64 rounded-full bg-tone-pink/20 blur-[100px]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgb(255_255_255/0.06)_1px,transparent_0)] [background-size:28px_28px]" />

        <div className="relative flex items-center gap-2.5">
          <LogoMark className="size-10 rounded-[10px]" />
          <AppName className="text-lg font-semibold" />
        </div>

        <div className="relative space-y-10">
          <h2 className="max-w-md text-[40px] leading-[1.1] font-semibold tracking-tight">
            Mọi việc nhân sự của công ty <span className="bg-gradient-to-r from-tone-cyan via-primary to-tone-violet bg-clip-text text-transparent">ở một chỗ</span>
          </h2>
          <div className="relative h-56 max-w-lg">
            <Glass className="absolute top-0 left-0" icon={Users} tone="tone-blue" title="Hồ sơ nhân viên" sub="Tìm theo tên, mã, số điện thoại" />
            <Glass className="absolute top-16 right-0" icon={Inbox} tone="tone-pink" title="3 đơn chờ duyệt" sub="Duyệt nhanh, duyệt hàng loạt" />
            <Glass className="absolute top-32 left-10" icon={CalendarDays} tone="tone-amber" title="Ngày lễ, sinh nhật" sub="Lịch sự kiện của cả công ty" />
            <Glass className="absolute right-12 bottom-0" icon={BadgeCheck} tone="tone-green" title="Hợp đồng lao động" sub="Nhắc trước khi hết hạn" />
          </div>
        </div>
        <Copyright />
      </div>
      <div className="relative flex items-center justify-center overflow-hidden p-6">
        <span className="pointer-events-none absolute -top-32 -right-32 size-96 rounded-full bg-primary/10 blur-3xl lg:hidden" />
        <div className="relative w-full max-w-sm">{children}</div>
      </div>
    </main>
  );
}
