'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebounce } from '@/hooks/use-debounce';
import { api } from '@/lib/api';
import type { ApprovalRequest } from '@/lib/approvals';
import { fmtDays, type DayPart, type LeavePreview, type LeaveType } from '@/lib/leave';
import { cn } from '@/lib/utils';
import { BalanceLines } from './parts';

interface Form {
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  startPart: DayPart;
  endPart: DayPart;
  reason: string;
}

const today = () => new Date().toLocaleDateString('sv-SE');
const empty = (date?: string): Form => ({ leaveTypeId: '', startDate: date ?? today(), endDate: date ?? today(), startPart: 'FULL', endPart: 'FULL', reason: '' });

/** Tạo đơn nghỉ (hoặc sửa và gửi lại đơn bị trả lại). Số ngày nghỉ và phép còn lại được tính ngay khi chọn ngày */
export function LeaveDialog({ open, onOpenChange, request, date }: { open: boolean; onOpenChange: (o: boolean) => void; request?: ApprovalRequest | null; date?: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [f, setF] = useState<Form>(empty());
  const set = (p: Partial<Form>) => setF((s) => ({ ...s, ...p }));

  const { data: types = [] } = useQuery({ queryKey: ['leave', 'types'], queryFn: () => api<LeaveType[]>('/leave/types'), enabled: open });

  useEffect(() => {
    if (!open) return;
    const p = request?.payload as Partial<Form> | undefined;
    setF(p ? { ...empty(), ...p, reason: String(p.reason ?? '') } : empty(date));
  }, [open, request, date]);
  useEffect(() => {
    if (open && !f.leaveTypeId && types.length) set({ leaveTypeId: types[0].id });
  }, [open, types, f.leaveTypeId]);

  const single = f.startDate === f.endDate;
  const range = useMemo(
    () => ({ leaveTypeId: f.leaveTypeId, startDate: f.startDate, endDate: f.endDate < f.startDate ? f.startDate : f.endDate, startPart: f.startPart, endPart: single ? f.startPart : f.endPart }),
    [f.leaveTypeId, f.startDate, f.endDate, f.startPart, f.endPart, single],
  );
  const q = useDebounce(range, 250);
  const preview = useQuery({
    queryKey: ['leave', 'preview', q, request?.id],
    queryFn: () => api<LeavePreview>('/leave/preview', { method: 'POST', body: q }),
    enabled: open && !!q.leaveTypeId && !!q.startDate,
    placeholderData: (p) => p,
    retry: false,
  });
  const type = types.find((t) => t.id === f.leaveTypeId);
  const p = preview.data;
  // Khi sửa đơn bị trả lại, đơn cũ không còn tính là đang chờ nên số liệu vẫn đúng
  const blocked = !!p?.problems.length;

  const send = useMutation({
    mutationFn: () => {
      const payload = { ...range, reason: f.reason };
      return request
        ? api<ApprovalRequest>(`/requests/${request.id}/resubmit`, { method: 'POST', body: { payload } })
        : api<ApprovalRequest>('/requests', { method: 'POST', body: { type: 'LEAVE_REQUEST', payload } });
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['leave'] });
      qc.invalidateQueries({ queryKey: ['attendance'] });
      onOpenChange(false);
      toast.success(r.status === 'APPROVED' ? `Đơn ${r.code} đã được duyệt` : `Đã gửi đơn ${r.code}${r.currentStepName ? `, đang chờ ${r.currentStepName.toLowerCase()}` : ''}`);
      router.push(`/requests/${r.id}`);
    },
  });

  const partOptions = (which: 'start' | 'end') =>
    single
      ? [
          { value: 'FULL', label: 'Cả ngày' },
          { value: 'AM', label: 'Buổi sáng' },
          { value: 'PM', label: 'Buổi chiều' },
        ]
      : which === 'start'
        ? [
            { value: 'FULL', label: 'Cả ngày' },
            { value: 'PM', label: 'Từ buổi chiều' },
          ]
        : [
            { value: 'FULL', label: 'Cả ngày' },
            { value: 'AM', label: 'Đến hết buổi sáng' },
          ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl lg:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{request ? `Sửa đơn ${request.code}` : 'Tạo đơn nghỉ'}</DialogTitle>
          <DialogDescription>Số ngày nghỉ chỉ tính ngày làm việc theo ca của bạn, không tính ngày nghỉ tuần và ngày lễ</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="grid content-start gap-4 sm:grid-cols-2">
            <FormField label="Loại nghỉ" required className="sm:col-span-2" hint={type?.description ?? undefined}>
              <Select
                value={f.leaveTypeId}
                onChange={(leaveTypeId) => set({ leaveTypeId })}
                options={types.map((t) => ({ value: t.id, label: `${t.name}${t.maxDays ? ` · tối đa ${fmtDays(t.maxDays)} ngày` : ''}${t.paid ? '' : ' · không lương'}` }))}
                placeholder="Chọn loại nghỉ"
              />
            </FormField>
            <FormField label="Từ ngày" required htmlFor="lv-from">
              <Input
                id="lv-from"
                type="date"
                value={f.startDate}
                onChange={(e) => {
                  const v = e.target.value;
                  set({ startDate: v, ...(f.endDate < v || f.startDate === f.endDate ? { endDate: v } : {}) });
                }}
              />
            </FormField>
            <FormField label="Đến ngày" required htmlFor="lv-to">
              <Input id="lv-to" type="date" min={f.startDate} value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} />
            </FormField>
            <FormField label={single ? 'Nghỉ' : 'Ngày đầu'}>
              <Select value={f.startPart === 'AM' && !single ? 'FULL' : f.startPart} onChange={(v) => set({ startPart: v as DayPart })} options={partOptions('start')} />
            </FormField>
            {!single && (
              <FormField label="Ngày cuối">
                <Select value={f.endPart === 'PM' ? 'FULL' : f.endPart} onChange={(v) => set({ endPart: v as DayPart })} options={partOptions('end')} />
              </FormField>
            )}
            <FormField label="Lý do" required className="sm:col-span-2">
              <Textarea rows={3} value={f.reason} maxLength={500} placeholder="Ví dụ: về quê dự đám cưới em gái" onChange={(e) => set({ reason: e.target.value })} />
            </FormField>
          </div>

          <div className="space-y-4 rounded-xl bg-muted/50 p-4">
            <div>
              <div className="text-sm text-muted-foreground">Số ngày nghỉ</div>
              {p ? (
                <div className={cn('mt-1 font-mono text-3xl font-semibold tabular-nums', preview.isFetching && 'opacity-60')}>{fmtDays(p.total)}</div>
              ) : (
                <Skeleton className="mt-1 h-9 w-16" />
              )}
              {p && p.days.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {p.days.map((d) => (
                    <span key={d.date} className="rounded-md bg-card px-1.5 py-0.5 font-mono text-[11px] tabular-nums" title={d.fraction < 1 ? 'Nửa ngày' : 'Cả ngày'}>
                      {d.date.slice(8)}/{d.date.slice(5, 7)}
                      {d.fraction < 1 && '½'}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {p?.balance ? (
              <div className="border-t pt-4">
                <div className="mb-3 text-sm font-medium">Phép năm {p.balance.year}</div>
                <BalanceLines b={p.balance} />
              </div>
            ) : (
              type && <p className="border-t pt-4 text-sm text-muted-foreground">{type.name} không trừ vào phép năm{type.paid ? ', vẫn được tính công' : ''}</p>
            )}
            {blocked && (
              <div className="space-y-1 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {p!.problems.map((x) => (
                  <p key={x} className="flex gap-2">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    {x}
                  </p>
                ))}
              </div>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button disabled={!f.leaveTypeId || !f.reason.trim() || blocked || !p?.total} loading={send.isPending} onClick={() => send.mutate()}>
            <Send /> {request ? 'Gửi lại' : 'Gửi đơn'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
