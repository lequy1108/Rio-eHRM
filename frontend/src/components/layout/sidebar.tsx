'use client';

import { ArrowRight, Inbox, UserPen } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { spring } from '@/components/motion';
import { Tooltip } from '@/components/ui/tooltip';
import { fileUrl } from '@/lib/api';
import { useBranding } from '@/lib/branding';
import { usePendingCount } from '@/lib/approvals';
import { canSee, findNavItem, NAV } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

/** Biểu tượng logo: ảnh admin tải lên ở Cài đặt → Giao diện, chưa có thì dùng public/logo.png */
export function LogoMark({ className }: { className?: string }) {
  const { logoUrl, appName } = useBranding();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={fileUrl(logoUrl) ?? '/logo.png'}
      alt={appName}
      width={256}
      height={256}
      className={cn('shrink-0 object-contain select-none', className)}
      draggable={false}
    />
  );
}

export function AppName({ className }: { className?: string }) {
  const { appName } = useBranding();
  return <span className={cn('truncate', className)}>{appName}</span>;
}

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5">
      <LogoMark className="size-8" />
      {!collapsed && <AppName className="text-lg font-semibold tracking-tight text-foreground" />}
    </Link>
  );
}

/** Danh sách menu, dùng chung cho sidebar máy tính và ngăn kéo trên điện thoại */
export function SidebarNav({
  collapsed,
  onNavigate,
  layoutId = 'sidebar-active',
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  /** Mỗi danh sách menu cần id riêng để thanh chọn trượt đúng chỗ */
  layoutId?: string;
}) {
  const pathname = usePathname();
  const current = findNavItem(pathname);
  const { can } = useAuth();
  const { data: pending = 0 } = usePendingCount();
  const badges = { pendingApprovals: pending };

  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-4">
      {NAV.map((group) => {
        const items = group.items.filter((i) => canSee(i, can));
        if (!items.length) return null;
        return (
          <div key={group.label} className="space-y-0.5">
            {!collapsed && (
              <div className="px-3 pb-2 text-[11px] font-medium tracking-wide text-muted-foreground/80">
                {group.label}
              </div>
            )}
            {items.map((item) => {
              const active = current?.href === item.href;
              const Icon = item.icon;
              return (
                <Tooltip key={item.href} content={item.label} side="right" disabled={!collapsed}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      'pressable relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium',
                      collapsed && 'justify-center px-0',
                      active ? 'text-foreground' : 'text-sidebar-foreground hover:bg-muted/70 hover:text-foreground',
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId={layoutId}
                        transition={spring}
                        className="absolute inset-0 z-0 rounded-xl bg-primary/10 dark:bg-white/[0.06]"
                      >
                        {/* Vạch sáng bên trái mục đang chọn */}
                        <span className="absolute top-1/2 -left-4 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary" />
                      </motion.span>
                    )}
                    <Icon className={cn('relative z-10 size-[18px] shrink-0', active && 'text-primary')} />
                    {item.badge && badges[item.badge] > 0 && collapsed && (
                      <span className="absolute top-1 right-1 z-10 size-2 rounded-full bg-primary" />
                    )}
                    {!collapsed && (
                      <motion.span
                        className="relative z-10 truncate"
                        initial={{ opacity: 0, x: -4 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.25, delay: 0.05 }}
                      >
                        {item.label}
                      </motion.span>
                    )}
                    {!collapsed && item.badge && badges[item.badge] > 0 && (
                      <span className="relative z-10 ml-auto rounded-full bg-primary px-1.5 font-mono text-[11px] leading-[18px] text-primary-foreground tabular-nums">
                        {badges[item.badge]}
                      </span>
                    )}
                  </Link>
                </Tooltip>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

/** Thẻ nổi bật cuối menu: có đơn chờ duyệt thì nhắc duyệt, không thì gợi ý cập nhật hồ sơ */
export function SidebarSpotlight() {
  const { user } = useAuth();
  const { data: pending = 0 } = usePendingCount();
  if (!pending && !user?.employeeId) return null;
  const approvals = pending > 0;
  const Icon = approvals ? Inbox : UserPen;
  return (
    <div className="relative mx-4 mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-primary to-[color-mix(in_oklab,var(--primary)_60%,var(--tone-violet))] p-4 text-primary-foreground">
      {/* Vòng trang trí */}
      <span className="pointer-events-none absolute -top-8 -right-8 size-28 rounded-full border-[14px] border-white/10" />
      <span className="pointer-events-none absolute -bottom-10 -left-6 size-24 rounded-full bg-white/10 blur-xl" />
      <span className="relative mb-3 grid size-10 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25">
        <Icon className="size-5" />
      </span>
      <p className="relative text-sm leading-snug font-medium">
        {approvals ? (
          <>
            <span className="font-mono tabular-nums">{pending}</span> đơn đang chờ bạn duyệt
          </>
        ) : (
          'Thông tin của bạn đã đúng chưa'
        )}
      </p>
      <Link
        href={approvals ? '/approvals' : '/profile'}
        className="pressable relative mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-medium text-primary hover:bg-white/90"
      >
        {approvals ? 'Duyệt ngay' : 'Xem hồ sơ'} <ArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-sidebar transition-[width] duration-300 ease-(--ease-apple) lg:flex dark:border-transparent',
        collapsed ? 'w-[76px]' : 'w-64',
      )}
    >
      <div className={cn('flex h-20 items-center px-7', collapsed && 'justify-center px-0')}>
        <Logo collapsed={collapsed} />
      </div>
      <SidebarNav collapsed={collapsed} />
      {!collapsed && <SidebarSpotlight />}
    </aside>
  );
}
