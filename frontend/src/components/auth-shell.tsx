'use client';

import type { ReactNode } from 'react';
import { AppName, LogoMark } from '@/components/layout/sidebar';
import { fileUrl } from '@/lib/api';
import { useBranding } from '@/lib/branding';

/** Hình minh hoạ mặc định: một màn hình ứng dụng thu nhỏ, vẽ bằng SVG nên không phụ thuộc phông chữ */
function Illustration() {
  const row = (y: number, tone: string, w: number) => (
    <g key={y}>
      <circle cx="232" cy={y} r="11" style={{ fill: `var(${tone})` }} fillOpacity=".85" />
      <rect x="252" y={y - 8} width={w} height="7" rx="3.5" fill="white" fillOpacity=".55" />
      <rect x="252" y={y + 3} width={w * 0.6} height="5" rx="2.5" fill="white" fillOpacity=".2" />
      <rect x="430" y={y - 6} width="46" height="12" rx="6" style={{ fill: `var(${tone})` }} fillOpacity=".25" />
    </g>
  );
  return (
    <svg viewBox="0 0 560 430" className="h-auto w-full max-w-[560px]" aria-hidden>
      <defs>
        <linearGradient id="il-line" x1="0" x2="1">
          <stop offset="0" style={{ stopColor: 'var(--tone-cyan)' }} />
          <stop offset="1" style={{ stopColor: 'var(--tone-violet)' }} />
        </linearGradient>
        <linearGradient id="il-area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--primary)' }} stopOpacity=".35" />
          <stop offset="1" style={{ stopColor: 'var(--primary)' }} stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Cửa sổ ứng dụng */}
      <rect x="20" y="20" width="480" height="350" rx="24" fill="white" fillOpacity=".05" stroke="white" strokeOpacity=".1" />
      <circle cx="48" cy="46" r="5" fill="#ff5f57" fillOpacity=".8" />
      <circle cx="66" cy="46" r="5" fill="#febc2e" fillOpacity=".8" />
      <circle cx="84" cy="46" r="5" fill="#28c840" fillOpacity=".8" />
      {/* Menu trái */}
      <rect x="40" y="70" width="140" height="280" rx="16" fill="white" fillOpacity=".04" />
      <rect x="56" y="90" width="24" height="24" rx="7" style={{ fill: 'var(--primary)' }} />
      <rect x="88" y="98" width="60" height="8" rx="4" fill="white" fillOpacity=".6" />
      <rect x="52" y="132" width="116" height="26" rx="9" fill="white" fillOpacity=".08" />
      <rect x="52" y="136" width="3" height="18" rx="1.5" style={{ fill: 'var(--primary)' }} />
      {[142, 176, 206, 236, 266, 296].map((y, i) => (
        <g key={y}>
          <rect x="64" y={y} width="10" height="10" rx="3" fill="white" fillOpacity={i === 0 ? 0.8 : 0.3} />
          <rect x="82" y={y + 2} width={[56, 64, 48, 70, 52, 60][i]} height="6" rx="3" fill="white" fillOpacity={i === 0 ? 0.8 : 0.25} />
        </g>
      ))}
      {/* Thẻ số liệu */}
      {[
        ['--tone-blue', 200],
        ['--tone-green', 302],
        ['--tone-amber', 404],
      ].map(([tone, x]) => (
        <g key={tone as string}>
          <rect x={x as number} y="70" width="90" height="62" rx="14" fill="white" fillOpacity=".06" />
          <rect x={(x as number) + 12} y="82" width="20" height="20" rx="6" style={{ fill: `var(${tone})` }} fillOpacity=".35" />
          <rect x={(x as number) + 12} y="110" width="36" height="9" rx="4.5" fill="white" fillOpacity=".7" />
        </g>
      ))}
      {/* Biểu đồ */}
      <rect x="200" y="144" width="294" height="96" rx="14" fill="white" fillOpacity=".06" />
      <path d="M214 222 C250 220 262 214 290 212 S340 206 362 196 S410 168 440 170 S470 160 480 156 L480 230 L214 230 Z" fill="url(#il-area)" />
      <path d="M214 222 C250 220 262 214 290 212 S340 206 362 196 S410 168 440 170 S470 160 480 156" fill="none" stroke="url(#il-line)" strokeWidth="3" strokeLinecap="round" />
      {/* Danh sách nhân viên */}
      <rect x="200" y="252" width="294" height="98" rx="14" fill="white" fillOpacity=".06" />
      {row(276, '--tone-pink', 120)}
      {row(304, '--tone-violet', 96)}
      {row(332, '--tone-orange', 140)}
      {/* Lịch nổi */}
      <g>
        <rect x="392" y="236" width="150" height="160" rx="20" style={{ fill: 'oklch(0.24 0.04 268)' }} stroke="white" strokeOpacity=".12" />
        <rect x="408" y="254" width="70" height="8" rx="4" fill="white" fillOpacity=".7" />
        {Array.from({ length: 20 }, (_, i) => {
          const cx = 418 + (i % 5) * 26;
          const cy = 286 + Math.floor(i / 5) * 26;
          const today = i === 12;
          return today ? (
            <rect key={i} x={cx - 10} y={cy - 10} width="20" height="20" rx="7" style={{ fill: 'var(--primary)' }} />
          ) : (
            <circle key={i} cx={cx} cy={cy} r="3" fill="white" fillOpacity={i === 7 || i === 16 ? 0 : 0.3} style={i === 7 ? { fill: 'var(--tone-pink)', fillOpacity: 1 } : i === 16 ? { fill: 'var(--tone-amber)', fillOpacity: 1 } : undefined} />
          );
        })}
      </g>
    </svg>
  );
}

/** Khung chung của các trang chưa đăng nhập: đăng nhập, quên mật khẩu, đặt mật khẩu */
export function AuthShell({ children }: { children: ReactNode }) {
  const b = useBranding();
  const image = fileUrl(b.loginImageUrl);
  const name = b.companyName || b.appName;

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="dark relative hidden flex-col overflow-hidden bg-[oklch(0.15_0.035_268)] text-white lg:flex">
        {image ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/30" />
          </>
        ) : (
          <>
            <span className="pointer-events-none absolute -top-40 -left-32 size-[480px] rounded-full bg-primary/40 blur-[120px]" />
            <span className="pointer-events-none absolute right-[-140px] bottom-[-160px] size-[480px] rounded-full bg-tone-violet/30 blur-[120px]" />
          </>
        )}

        <div className="relative flex items-center gap-2.5 p-10">
          <LogoMark className="size-10 rounded-[10px]" />
          <AppName className="text-lg font-semibold" />
        </div>

        {!image && (
          <div className="relative flex flex-1 items-center justify-center px-12">
            <Illustration />
          </div>
        )}

        <div className={image ? 'relative mt-auto p-10' : 'relative p-10 pt-0'}>
          <p className="text-2xl font-semibold tracking-tight">{name}</p>
          <p className="mt-1 text-sm text-white/60">Hệ thống quản lý nhân sự</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </main>
  );
}
