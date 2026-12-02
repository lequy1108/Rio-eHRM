'use client';

import { REQUEST_STATUS, type RequestStatus } from '@/lib/approvals';
import { cn } from '@/lib/utils';

export function RequestStatusBadge({ status, className }: { status: RequestStatus; className?: string }) {
  const s = REQUEST_STATUS[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs whitespace-nowrap', className)}>
      <span className={cn('size-1.5 rounded-full', s.dot)} />
      {s.label}
    </span>
  );
}

/** Thanh tiến độ các bước duyệt: ô đặc = đã duyệt */
export function StepProgress({ done, total, status }: { done: number; total: number; status: RequestStatus }) {
  if (total === 0) return <span className="text-xs text-muted-foreground">Không cần duyệt</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="flex gap-0.5">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn(
              'h-1.5 w-4 rounded-full',
              i < done ? 'bg-success' : i === done && status === 'REJECTED' ? 'bg-destructive' : 'bg-muted-foreground/20',
            )}
          />
        ))}
      </span>
      <span className="font-mono text-xs text-muted-foreground tabular-nums">
        {done}/{total}
      </span>
    </span>
  );
}
