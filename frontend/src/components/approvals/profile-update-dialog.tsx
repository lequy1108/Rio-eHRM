'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import type { ApprovalRequest, ProfileChange } from '@/lib/approvals';
import { useCatalogOptions } from '@/lib/queries';
import { MARITAL_LABEL, toOptions, type Employee } from '@/lib/types';
import { cn } from '@/lib/utils';

interface FieldDef {
  key: string;
  label: string;
  group: string;
  sensitive?: boolean;
  kind?: 'date' | 'catalog' | 'marital';
}

type Values = Record<string, string>;
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).slice(0, 10).length === 10 && /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v).slice(0, 10) : String(v));
const WIDE = new Set(['address', 'permanentAddress']);

/**
 * Nhân viên đề nghị sửa thông tin của mình; HR (hoặc luồng đã cấu hình) duyệt xong mới ghi vào hồ sơ.
 * Truyền `request` để sửa và gửi lại đơn bị trả lại.
 */
export function ProfileUpdateDialog({
  open,
  onOpenChange,
  request,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  request?: ApprovalRequest | null;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: fields = [] } = useQuery({
    queryKey: ['requests', 'profile-fields'],
    queryFn: () => api<FieldDef[]>('/requests/profile-fields'),
    staleTime: Infinity,
    enabled: open,
  });
  const { data: me, isLoading } = useQuery({
    queryKey: ['employees', 'me'],
    queryFn: () => api<Employee>('/employees/me'),
    enabled: open,
  });
  const { data: banks = [] } = useCatalogOptions('BANK');
  const [values, setValues] = useState<Values>({});
  const [note, setNote] = useState('');

  const original = useMemo<Values>(
    () => Object.fromEntries(fields.map((f) => [f.key, str((me as unknown as Record<string, unknown> | undefined)?.[f.key])])),
    [fields, me],
  );

  useEffect(() => {
    if (!open || !me || !fields.length) return;
    const fromReq = ((request?.payload?.changes as ProfileChange[] | undefined) ?? []).reduce<Values>((m, c) => ({ ...m, [c.key]: str(c.after) }), {});
    setValues({ ...original, ...fromReq });
    setNote(request?.note ?? '');
  }, [open, me, fields.length, original, request]);

  const changed = fields.filter((f) => (values[f.key] ?? '').trim() !== (original[f.key] ?? '').trim());
  const groups = [...new Set(fields.map((f) => f.group))];

  const send = useMutation({
    mutationFn: () => {
      const payload = { values: Object.fromEntries(changed.map((f) => [f.key, values[f.key]?.trim() || null])) };
      return request
        ? api<ApprovalRequest>(`/requests/${request.id}/resubmit`, { method: 'POST', body: { payload, note } })
        : api<ApprovalRequest>('/requests', { method: 'POST', body: { type: 'PROFILE_UPDATE', payload, note } });
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['employees'] });
      onOpenChange(false);
      if (r.status === 'APPROVED') toast.success('Đã cập nhật hồ sơ, đơn không cần duyệt');
      else toast.success(`Đã gửi đơn ${r.code}${r.currentStepName ? `, đang chờ ${r.currentStepName.toLowerCase()}` : ''}`);
      router.push(`/requests/${r.id}`);
    },
  });

  const input = (f: FieldDef) => {
    const v = values[f.key] ?? '';
    const set = (x: string) => setValues((s) => ({ ...s, [f.key]: x }));
    if (f.kind === 'marital') return <Select value={v} onChange={set} options={toOptions(MARITAL_LABEL)} clearable clearLabel="—" placeholder="Chọn" />;
    if (f.kind === 'catalog') return <Combobox value={v} onChange={set} options={banks} placeholder="Chọn ngân hàng" searchPlaceholder="Tìm ngân hàng…" />;
    if (f.kind === 'date') return <Input type="date" value={v} onChange={(e) => set(e.target.value)} />;
    if (WIDE.has(f.key)) return <Textarea rows={2} value={v} onChange={(e) => set(e.target.value)} />;
    return (
      <Input
        value={v}
        inputMode={/phone|Number|TaxCode/i.test(f.key) ? 'numeric' : undefined}
        className={cn(/Number|TaxCode/.test(f.key) && 'font-mono')}
        onChange={(e) => set(e.target.value)}
      />
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl lg:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{request ? `Sửa và gửi lại ${request.code}` : 'Đề nghị cập nhật thông tin'}</DialogTitle>
          <DialogDescription>Sửa những ô cần thay đổi. Hồ sơ chỉ được cập nhật sau khi đơn được duyệt</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {isLoading || !fields.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14" />)}
            </div>
          ) : (
            <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
              {groups.map((g) => (
                <section key={g} className="grid content-start gap-4 sm:grid-cols-2">
                  <h3 className="text-sm font-medium text-muted-foreground sm:col-span-2">{g}</h3>
                  {fields
                    .filter((f) => f.group === g)
                    .map((f) => {
                      const dirty = (values[f.key] ?? '').trim() !== (original[f.key] ?? '').trim();
                      return (
                        <FormField
                          key={f.key}
                          label={f.label}
                          className={cn(WIDE.has(f.key) && 'sm:col-span-2')}
                          hint={dirty ? `Hiện tại: ${original[f.key] ? (f.kind === 'catalog' ? (banks.find((b) => b.value === original[f.key])?.label ?? '—') : f.kind === 'marital' ? MARITAL_LABEL[original[f.key] as keyof typeof MARITAL_LABEL] : f.kind === 'date' ? original[f.key].split('-').reverse().join('/') : original[f.key]) : 'trống'}` : undefined}
                        >
                          <div className={cn('rounded-md', dirty && 'ring-2 ring-primary/30')}>{input(f)}</div>
                        </FormField>
                      );
                    })}
                </section>
              ))}
              <FormField label="Ghi chú cho người duyệt" className="lg:col-span-2">
                <Textarea rows={2} value={note} placeholder="Ví dụ: đổi số điện thoại do mất sim" onChange={(e) => setNote(e.target.value)} />
              </FormField>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <span className="mr-auto self-center text-sm text-muted-foreground">
            {changed.length ? (
              <>
                <span className="font-mono tabular-nums">{changed.length}</span> thông tin thay đổi
              </>
            ) : (
              'Chưa thay đổi gì'
            )}
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button disabled={!changed.length} loading={send.isPending} onClick={() => send.mutate()}>
            <Send /> {request ? 'Gửi lại' : 'Gửi đề nghị'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
