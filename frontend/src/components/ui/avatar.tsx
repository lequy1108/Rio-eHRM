'use client';

import { Avatar as AvatarPrimitive } from 'radix-ui';
import { cn, initials } from '@/lib/utils';

const TONES = ['tone-blue', 'tone-violet', 'tone-pink', 'tone-orange', 'tone-green', 'tone-cyan', 'tone-amber'];
/** Màu cố định theo tên để cùng một người luôn cùng màu */
export function toneOf(name?: string | null) {
  let h = 0;
  for (const c of name ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

export function Avatar({
  name,
  src,
  className,
}: {
  name?: string | null;
  src?: string | null;
  className?: string;
}) {
  return (
    <AvatarPrimitive.Root className={cn('relative flex size-9 shrink-0 overflow-hidden rounded-full', className)}>
      {src && <AvatarPrimitive.Image src={src} alt={name ?? ''} className="aspect-square size-full object-cover" />}
      <AvatarPrimitive.Fallback className={cn('tone-chip flex size-full items-center justify-center text-xs font-semibold', toneOf(name))}>
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
