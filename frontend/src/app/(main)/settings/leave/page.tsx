'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CodeTag } from '@/components/code-tag';
import { FormField } from '@/components/form-field';
import { LeaveTypeChip } from '@/components/leave/parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { api } from '@/lib/api';
import { SHIFT_COLORS } from '@/lib/attendance';
import { fmtDays, type LeaveType } from '@/lib/leave';
import { cn } from '@/lib/utils';
import { useConfirm } from '@/providers/confirm-provider';
import { SettingsCard, ToggleRow } from '../_components/settings-kit';

interface Cfg {
  baseDays: number;
  seniorityYears: number;
  accrual: 'YEARLY' | 'MONTHLY';
  carryOverMax: number;
  carryOverExpireMonth: number;
  allowNegative: boolean;
}

type TypeForm = { code: string; name: string; paid: boolean; deductsBalance: boolean; maxDays: string; description: string; color: string; isActive: boolean };
const blank: TypeForm = { code: '', name: '', paid: true, deductsBalance: false, maxDays: '', description: '', color: 'cyan', isActive: true };

function TypeDialog({ type, open, onOpenChange }: { type: LeaveType | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<TypeForm>(blank);
  const set = (p: Partial<TypeForm>) => setF((s) => ({ ...s, ...p }));
  useEffect(() => {
    if (open) setF(type ? { ...type, maxDays: type.maxDays == null ? '' : String(type.maxDays), description: type.description ?? '' } : blank);
  }, [open, type]);
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, maxDays: f.maxDays === '' ? null : Number(f.maxDays.replace(',', '.')), description: f.description || null };
      return type ? api(`/leave/types/${type.id}`, { method: 'PUT', body }) : api('/leave/types', { method: 'POST', body });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leave'] });
      toast.success(type ? 'Đã lưu loại nghỉ' : 'Đã thêm loại nghỉ');
      onOpenChange(false);
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{type ? `Sửa loại nghỉ ${type.name}` : 'Thêm loại nghỉ'}</DialogTitle>
          <DialogDescription>Loại nghỉ có lương được tính đủ công trên bảng công; loại trừ phép năm sẽ trừ vào quỹ phép</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-4 sm:grid-cols-4">
          <FormField label="Mã" required hint="Hiện trên bảng công">
            <Input value={f.code} maxLength={20} className="font-mono uppercase" onChange={(e) => set({ code: e.target.value.toUpperCase() })} />
          </FormField>
          <FormField label="Tên" required className="sm:col-span-2">
            <Input value={f.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} />
          </FormField>
          <FormField label="Tối đa mỗi lần" hint="Ngày, trống = không giới hạn">
            <Input inputMode="decimal" value={f.maxDays} onChange={(e) => set({ maxDays: e.target.value })} />
          </FormField>
          <FormField label="Mô tả" className="sm:col-span-4" hint="Nhân viên thấy dòng này khi chọn loại nghỉ">
            <Input value={f.description} maxLength={255} onChange={(e) => set({ description: e.target.value })} />
          </FormField>
          <div className="space-y-3 sm:col-span-4">
            <ToggleRow id="lt-paid" checked={f.paid} onChange={(paid) => set({ paid })} label="Có lương" description="Ngày nghỉ được tính công như ngày đi làm" />
            <ToggleRow id="lt-deduct" checked={f.deductsBalance} onChange={(deductsBalance) => set({ deductsBalance })} label="Trừ vào phép năm" description="Kiểm tra số phép còn lại khi gửi đơn" />
            {type && <ToggleRow id="lt-active" checked={f.isActive} onChange={(isActive) => set({ isActive })} label="Đang dùng" description="Tắt để ẩn khỏi form tạo đơn, đơn cũ giữ nguyên" />}
          </div>
          <FormField label="Màu" className="sm:col-span-4">
            <div className="flex gap-2">
              {SHIFT_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  aria-label={c}
                  onClick={() => set({ color: c })}
                  className={cn(`tone-${c} tone-bg size-6 rounded-full`, f.color === c && 'ring-2 ring-foreground ring-offset-2 ring-offset-card')}
                />
              ))}
            </div>
          </FormField>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button disabled={!f.code.trim() || !f.name.trim()} loading={save.isPending} onClick={() => save.mutate()}>
            Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Hết tháng ${i + 1}` }));

export default function LeaveSettingsPage() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { data, isLoading } = useQuery({ queryKey: ['settings', 'leave'], queryFn: () => api<Cfg>('/settings/leave') });
  const { data: types = [] } = useQuery({ queryKey: ['leave', 'types', 'all'], queryFn: () => api<LeaveType[]>('/leave/types', { query: { all: 'true' } }) });
  const [f, setF] = useState<Cfg | null>(null);
  const [edit, setEdit] = useState<{ type: LeaveType | null } | null>(null);
  useEffect(() => {
    if (data) setF(data);
  }, [data]);
  const dirty = useMemo(() => !!f && !!data && JSON.stringify(f) !== JSON.stringify(data), [f, data]);
  const set = (p: Partial<Cfg>) => setF((x) => (x ? { ...x, ...p } : x));
  const save = useMutation({
    mutationFn: () => api<Cfg>('/settings/leave', { method: 'PUT', body: f }),
    onSuccess: (d) => {
      qc.setQueryData(['settings', 'leave'], d);
      qc.invalidateQueries({ queryKey: ['leave'] });
      toast.success('Đã lưu cài đặt nghỉ phép');
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/leave/types/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leave'] });
      toast.success('Đã xoá loại nghỉ');
    },
  });
  const int = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

  return (
    <div className="space-y-6">
      <form
        id="leave-settings"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <SettingsCard
          title="Phép năm"
          description="Mặc định theo Bộ luật Lao động 2019: 12 ngày mỗi năm, cứ đủ 5 năm làm việc được thêm 1 ngày"
          formId="leave-settings"
          dirty={dirty}
          saving={save.isPending}
          onReset={() => data && setF(data)}
          loading={isLoading || !f}
          className="sm:grid-cols-2"
        >
          {f && (
            <>
              <FormField label="Số ngày phép mỗi năm" hint="Người vào làm giữa năm được tính theo số tháng làm việc">
                <Input type="number" min={0} max={60} className="w-32" value={f.baseDays} onChange={(e) => set({ baseDays: int(e.target.value) })} />
              </FormField>
              <FormField label="Cộng 1 ngày sau mỗi" hint="Năm làm việc. 0 = không cộng thâm niên">
                <Input type="number" min={0} max={20} className="w-32" value={f.seniorityYears} onChange={(e) => set({ seniorityYears: int(e.target.value) })} />
              </FormField>
              <FormField label="Cách cấp phép">
                <Select
                  value={f.accrual}
                  onChange={(v) => set({ accrual: v as Cfg['accrual'] })}
                  options={[
                    { value: 'YEARLY', label: 'Có đủ phép cả năm ngay từ đầu năm' },
                    { value: 'MONTHLY', label: 'Mỗi tháng làm việc được cộng 1/12' },
                  ]}
                />
              </FormField>
              <div />
              <FormField label="Số ngày tối đa chuyển sang năm sau" hint="0 = không chuyển, phép còn lại mất khi hết năm">
                <Input type="number" min={0} max={60} className="w-32" value={f.carryOverMax} onChange={(e) => set({ carryOverMax: int(e.target.value) })} />
              </FormField>
              <FormField label="Phép chuyển sang được dùng đến">
                <Select value={String(f.carryOverExpireMonth)} onChange={(v) => set({ carryOverExpireMonth: Number(v) })} options={MONTHS} disabled={!f.carryOverMax} />
              </FormField>
              <div className="sm:col-span-2">
                <ToggleRow id="lv-neg" checked={f.allowNegative} onChange={(allowNegative) => set({ allowNegative })} label="Cho nghỉ quá số phép còn lại" description="Bật thì nhân viên vẫn gửi được đơn khi hết phép, số phép sẽ âm" />
              </div>
            </>
          )}
        </SettingsCard>
      </form>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle>Loại nghỉ</CardTitle>
            <CardDescription>Các loại nghỉ nhân viên chọn khi tạo đơn</CardDescription>
          </div>
          <Button size="sm" onClick={() => setEdit({ type: null })}>
            <Plus /> Thêm loại nghỉ
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-5 py-2 text-left font-medium">Mã</th>
                <th className="px-3 py-2 text-left font-medium">Loại nghỉ</th>
                <th className="px-3 py-2 text-left font-medium">Tính công</th>
                <th className="px-3 py-2 text-left font-medium">Phép năm</th>
                <th className="px-3 py-2 text-right font-medium">Tối đa</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {types.map((t) => (
                <tr key={t.id} className={cn('border-t', !t.isActive && 'opacity-50')}>
                  <td className="px-5 py-2.5">
                    <CodeTag>{t.code}</CodeTag>
                  </td>
                  <td className="px-3 py-2.5">
                    <LeaveTypeChip type={t} />
                    {!t.isActive && <span className="ml-2 text-xs text-muted-foreground">Ngừng dùng</span>}
                    {t.description && <div className="mt-1 text-xs text-muted-foreground">{t.description}</div>}
                  </td>
                  <td className="px-3 py-2.5">{t.paid ? 'Có lương' : <span className="text-muted-foreground">Không lương</span>}</td>
                  <td className="px-3 py-2.5">{t.deductsBalance ? 'Trừ phép' : <span className="text-muted-foreground">Không trừ</span>}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{t.maxDays ? `${fmtDays(t.maxDays)} ngày` : '–'}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <Button variant="ghost" size="icon-sm" aria-label="Sửa" onClick={() => setEdit({ type: t })}>
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Xoá"
                      onClick={async () => {
                        if (await confirm({ title: `Xoá loại nghỉ ${t.name}?`, description: 'Loại đã có đơn thì không xoá được, hãy tắt "Đang dùng" thay vì xoá', destructive: true, confirmText: 'Xoá' }))
                          remove.mutate(t.id);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <TypeDialog open={!!edit} type={edit?.type ?? null} onOpenChange={(o) => !o && setEdit(null)} />
    </div>
  );
}
