'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CodeTag } from '@/components/code-tag';
import { FormField } from '@/components/form-field';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, fileUrl } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { fmtDays, rangeText, type Adjustment, type Balance, type LeaveItem } from '@/lib/leave';
import { useConfirm } from '@/providers/confirm-provider';
import { BalanceLines, LeaveStatusBadge, LeaveTypeChip } from './parts';

interface Detail {
  employee: { id: string; code: string; fullName: string; avatarUrl: string | null; hireDate: string | null; department: string | null };
  balance: Balance;
  adjustments: Adjustment[];
  items: LeaveItem[];
}

/** Quỹ phép chi tiết của một nhân viên: cộng/trừ phép, xem và huỷ ngày nghỉ đã duyệt */
export function BalanceDialog({ employeeId, year, onClose }: { employeeId: string | null; year: number; onClose: () => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [days, setDays] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    setDays('');
    setReason('');
  }, [employeeId]);
  const { data, isLoading } = useQuery({
    queryKey: ['leave', 'detail', employeeId, year],
    queryFn: () => api<Detail>(`/leave/employees/${employeeId}`, { query: { year } }),
    enabled: !!employeeId,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['leave'] });
  const add = useMutation({
    mutationFn: () => api('/leave/adjustments', { method: 'POST', body: { employeeId, year, days: Number(days.replace(',', '.')), reason } }),
    onSuccess: () => {
      toast.success('Đã điều chỉnh phép');
      setDays('');
      setReason('');
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/leave/adjustments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Đã xoá điều chỉnh');
      refresh();
    },
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api(`/leave/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Đã huỷ ngày nghỉ, bảng công được tính lại');
      refresh();
      qc.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
  const n = Number(days.replace(',', '.'));
  const e = data?.employee;

  return (
    <Dialog open={!!employeeId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl lg:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Quỹ phép năm {year}</DialogTitle>
          <DialogDescription asChild>
            {e ? (
              <Link href={`/employees/${e.id}`} className="inline-flex items-center gap-2 hover:underline">
                <Avatar name={e.fullName} src={fileUrl(e.avatarUrl)} className="size-6" />
                {e.fullName} · {e.code}
                {e.hireDate && ` · vào làm ${formatDate(e.hireDate)}`}
              </Link>
            ) : (
              <span>Đang tải…</span>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {isLoading || !data ? (
            <Skeleton className="h-72" />
          ) : (
            <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
              <div className="space-y-6">
                <div className="rounded-xl bg-muted/50 p-4">
                  <BalanceLines b={data.balance} />
                </div>
                <div className="space-y-3">
                  <div className="text-sm font-medium">Cộng hoặc trừ phép</div>
                  <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
                    <FormField label="Số ngày" hint="Âm để trừ">
                      <Input inputMode="decimal" value={days} placeholder="1,5" onChange={(x) => setDays(x.target.value)} />
                    </FormField>
                    <FormField label="Lý do">
                      <Input value={reason} placeholder="Thưởng dự án, bù trực Tết…" onChange={(x) => setReason(x.target.value)} />
                    </FormField>
                  </div>
                  <Button size="sm" disabled={!n || !reason.trim() || Number.isNaN(n)} loading={add.isPending} onClick={() => add.mutate()}>
                    <Plus /> Điều chỉnh
                  </Button>
                  {data.adjustments.length > 0 && (
                    <ul className="divide-y text-sm">
                      {data.adjustments.map((a) => (
                        <li key={a.id} className="flex items-center gap-3 py-2">
                          <span className="w-12 font-mono font-medium tabular-nums">
                            {a.days > 0 ? '+' : ''}
                            {fmtDays(a.days)}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{a.reason}</span>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Xoá điều chỉnh"
                            onClick={async () => {
                              if (await confirm({ title: 'Xoá điều chỉnh này?', destructive: true, confirmText: 'Xoá' })) remove.mutate(a.id);
                            }}
                          >
                            <Trash2 />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <div className="mb-3 text-sm font-medium">Đơn nghỉ trong năm</div>
                {!data.items.length ? (
                  <p className="text-sm text-muted-foreground">Chưa có đơn nghỉ nào</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 text-xs text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Đơn</th>
                          <th className="px-3 py-2 text-left font-medium">Loại</th>
                          <th className="px-3 py-2 text-left font-medium">Thời gian</th>
                          <th className="px-3 py-2 text-right font-medium">Ngày</th>
                          <th className="px-3 py-2 text-left font-medium">Trạng thái</th>
                          <th className="w-10" />
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {data.items.map((l) => (
                          <tr key={l.id}>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Link href={`/requests/${l.requestId}`} className="hover:underline">
                                <CodeTag>{l.code}</CodeTag>
                              </Link>
                            </td>
                            <td className="px-3 py-2">
                              <LeaveTypeChip type={l.leaveType} />
                            </td>
                            <td className="px-3 py-2 font-mono text-xs tabular-nums">{rangeText(l)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtDays(l.days)}</td>
                            <td className="px-3 py-2">
                              <LeaveStatusBadge status={l.status} />
                            </td>
                            <td className="px-1">
                              {l.status === 'APPROVED' && (
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label="Huỷ ngày nghỉ"
                                  title="Huỷ ngày nghỉ đã duyệt"
                                  onClick={async () => {
                                    if (
                                      await confirm({
                                        title: `Huỷ ngày nghỉ ${l.code}?`,
                                        description: 'Dùng khi nhân viên đi làm lại, không nghỉ nữa. Phép được hoàn lại và bảng công tính lại theo chấm công thực tế',
                                        destructive: true,
                                        confirmText: 'Huỷ ngày nghỉ',
                                        cancelText: 'Giữ lại',
                                      })
                                    )
                                      cancel.mutate(l.id);
                                  }}
                                >
                                  <Ban />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
