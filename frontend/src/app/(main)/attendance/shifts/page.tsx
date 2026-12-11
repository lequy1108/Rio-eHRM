'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Clock, Pencil, Plus, Trash2, User } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CodeTag } from '@/components/code-tag';
import { EmployeePicker } from '@/components/employee-picker';
import { EmptyState } from '@/components/empty-state';
import { FormField } from '@/components/form-field';
import { Forbidden } from '@/components/forbidden';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api } from '@/lib/api';
import { WeekdayPicker } from '@/components/attendance/parts';
import { SHIFT_COLORS, WEEKDAYS, type Shift } from '@/lib/attendance';
import { formatDate } from '@/lib/format';
import { useDepartmentOptions } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { useConfirm } from '@/providers/confirm-provider';

interface Assignment {
  id: string;
  targetType: 'DEPARTMENT' | 'EMPLOYEE';
  targetId: string;
  target: { name: string; code?: string };
  shiftId: string;
  shift: Shift;
  workDays: string;
  effectiveFrom: string;
  note: string | null;
}

const EMPTY_SHIFT = { code: '', name: '', startTime: '08:30', endTime: '17:30', breakStart: '12:00', breakEnd: '13:00', workValue: '1', lateGrace: '5', earlyGrace: '0', color: 'blue', isActive: true };

function hours(s: Pick<Shift, 'startTime' | 'endTime' | 'breakStart' | 'breakEnd'>) {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  let total = m(s.endTime) - m(s.startTime);
  if (total <= 0) total += 1440;
  if (s.breakStart && s.breakEnd) total -= (m(s.breakEnd) - m(s.breakStart) + 1440) % 1440;
  return `${Math.floor(total / 60)}${total % 60 ? `h${String(total % 60).padStart(2, '0')}` : ' giờ'}`;
}

function ShiftDialog({ open, onOpenChange, shift }: { open: boolean; onOpenChange: (o: boolean) => void; shift: Shift | null }) {
  const qc = useQueryClient();
  const [f, setF] = useState(EMPTY_SHIFT);
  useEffect(() => {
    if (!open) return;
    setF(
      shift
        ? {
            code: shift.code,
            name: shift.name,
            startTime: shift.startTime,
            endTime: shift.endTime,
            breakStart: shift.breakStart ?? '',
            breakEnd: shift.breakEnd ?? '',
            workValue: String(shift.workValue),
            lateGrace: String(shift.lateGrace),
            earlyGrace: String(shift.earlyGrace),
            color: shift.color,
            isActive: shift.isActive,
          }
        : EMPTY_SHIFT,
    );
  }, [open, shift]);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, workValue: Number(f.workValue), lateGrace: Number(f.lateGrace || 0), earlyGrace: Number(f.earlyGrace || 0) };
      return shift ? api(`/shifts/${shift.id}`, { method: 'PATCH', body }) : api('/shifts', { method: 'POST', body });
    },
    onSuccess: () => {
      toast.success(shift ? 'Đã cập nhật ca' : 'Đã thêm ca');
      qc.invalidateQueries({ queryKey: ['shifts'] });
      onOpenChange(false);
    },
  });
  const overnight = f.endTime && f.startTime && f.endTime <= f.startTime;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{shift ? `Sửa ca ${shift.name}` : 'Thêm ca làm việc'}</DialogTitle>
        </DialogHeader>
        <DialogBody className="grid gap-4 sm:grid-cols-4">
          <FormField label="Mã ca" required>
            <Input value={f.code} className="font-mono uppercase" placeholder="HC" onChange={(e) => set({ code: e.target.value.toUpperCase() })} />
          </FormField>
          <FormField label="Tên ca" required className="sm:col-span-3">
            <Input value={f.name} placeholder="Hành chính" onChange={(e) => set({ name: e.target.value })} />
          </FormField>
          <FormField label="Giờ vào" required>
            <Input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} />
          </FormField>
          <FormField label="Giờ ra" required hint={overnight ? 'Ca qua đêm, ra vào hôm sau' : undefined}>
            <Input type="time" value={f.endTime} onChange={(e) => set({ endTime: e.target.value })} />
          </FormField>
          <FormField label="Nghỉ từ" hint="Bỏ trống nếu không nghỉ">
            <Input type="time" value={f.breakStart} onChange={(e) => set({ breakStart: e.target.value })} />
          </FormField>
          <FormField label="Nghỉ đến">
            <Input type="time" value={f.breakEnd} onChange={(e) => set({ breakEnd: e.target.value })} />
          </FormField>
          <FormField label="Số công" hint="Làm đủ ca được tính">
            <Input type="number" step="0.5" min="0.1" max="3" value={f.workValue} onChange={(e) => set({ workValue: e.target.value })} />
          </FormField>
          <FormField label="Cho phép muộn" hint="Số phút không tính muộn">
            <Input type="number" min="0" max="240" value={f.lateGrace} onChange={(e) => set({ lateGrace: e.target.value })} />
          </FormField>
          <FormField label="Cho phép về sớm" hint="Số phút">
            <Input type="number" min="0" max="240" value={f.earlyGrace} onChange={(e) => set({ earlyGrace: e.target.value })} />
          </FormField>
          <FormField label="Màu">
            <div className="flex h-9 items-center gap-1.5">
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
          {shift && (
            <label className="flex items-center gap-2 text-sm sm:col-span-4">
              <input type="checkbox" checked={f.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Đang dùng
            </label>
          )}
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

function AssignDialog({ open, onOpenChange, shifts }: { open: boolean; onOpenChange: (o: boolean) => void; shifts: Shift[] }) {
  const qc = useQueryClient();
  const { data: departments = [] } = useDepartmentOptions();
  const [f, setF] = useState({ targetType: 'DEPARTMENT', targetId: '', shiftId: '', workDays: '1,2,3,4,5', effectiveFrom: '', note: '' });
  useEffect(() => {
    if (open) setF({ targetType: 'DEPARTMENT', targetId: '', shiftId: shifts.find((s) => s.isActive)?.id ?? '', workDays: '1,2,3,4,5', effectiveFrom: new Date().toLocaleDateString('sv-SE'), note: '' });
  }, [open, shifts]);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const save = useMutation({
    mutationFn: () => api('/shift-assignments', { method: 'POST', body: f }),
    onSuccess: () => {
      toast.success('Đã gán ca');
      qc.invalidateQueries({ queryKey: ['shift-assignments'] });
      qc.invalidateQueries({ queryKey: ['attendance'] });
      onOpenChange(false);
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Gán ca</DialogTitle>
        </DialogHeader>
        <DialogBody className="grid gap-4 sm:grid-cols-2">
          <FormField label="Gán cho" className="sm:col-span-2">
            <div className="flex gap-2">
              {[
                ['DEPARTMENT', 'Phòng ban', Building2],
                ['EMPLOYEE', 'Nhân viên', User],
              ].map(([v, l, I]) => {
                const Icon = I as typeof User;
                return (
                  <button
                    type="button"
                    key={v as string}
                    onClick={() => set({ targetType: v as string, targetId: '' })}
                    className={cn('flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium', f.targetType === v ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}
                  >
                    <Icon className="size-4" /> {l as string}
                  </button>
                );
              })}
            </div>
          </FormField>
          <FormField label={f.targetType === 'DEPARTMENT' ? 'Phòng ban' : 'Nhân viên'} required className="sm:col-span-2" hint={f.targetType === 'DEPARTMENT' ? 'Áp dụng cho cả các phòng ban con chưa có ca riêng' : undefined}>
            {f.targetType === 'DEPARTMENT' ? (
              <Combobox value={f.targetId} onChange={(targetId) => set({ targetId })} options={departments} placeholder="Chọn phòng ban" searchPlaceholder="Tìm phòng ban…" />
            ) : (
              <EmployeePicker value={f.targetId} onChange={(targetId) => set({ targetId: targetId ?? '' })} />
            )}
          </FormField>
          <FormField label="Ca" required>
            <Select value={f.shiftId} onChange={(shiftId) => set({ shiftId })} options={shifts.filter((s) => s.isActive).map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}–${s.endTime})` }))} placeholder="Chọn ca" />
          </FormField>
          <FormField label="Áp dụng từ ngày" required>
            <Input type="date" value={f.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} />
          </FormField>
          <FormField label="Ngày làm việc" required className="sm:col-span-2">
            <WeekdayPicker value={f.workDays} onChange={(workDays) => set({ workDays })} />
          </FormField>
          <FormField label="Ghi chú" className="sm:col-span-2">
            <Input value={f.note} onChange={(e) => set({ note: e.target.value })} />
          </FormField>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button disabled={!f.targetId || !f.shiftId || !f.workDays || !f.effectiveFrom} loading={save.isPending} onClick={() => save.mutate()}>
            Gán ca
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function ShiftsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Shift | null>(null);
  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const { data: shifts = [], isLoading } = useQuery({ queryKey: ['shifts'], queryFn: () => api<Shift[]>('/shifts') });
  const { data: assigns = [] } = useQuery({ queryKey: ['shift-assignments'], queryFn: () => api<Assignment[]>('/shift-assignments'), enabled: can('attendance.manage') });
  const { data: cfg } = useQuery({ queryKey: ['settings', 'attendance'], queryFn: () => api<{ defaultShiftId: string; workDays: string }>('/settings/attendance'), enabled: can('attendance.manage') });
  const removeShift = useMutation({
    mutationFn: (id: string) => api(`/shifts/${id}`, { method: 'DELETE' }),
    onSuccess: () => (toast.success('Đã xoá ca'), qc.invalidateQueries({ queryKey: ['shifts'] })),
  });
  const removeAssign = useMutation({
    mutationFn: (id: string) => api(`/shift-assignments/${id}`, { method: 'DELETE' }),
    onSuccess: () => (toast.success('Đã xoá lượt gán'), qc.invalidateQueries({ queryKey: ['shift-assignments'] }), qc.invalidateQueries({ queryKey: ['attendance'] })),
  });

  if (!can('attendance.manage')) return <Forbidden />;
  const dayText = (s: string) =>
    s === '1,2,3,4,5' ? 'T2–T6' : s === '1,2,3,4,5,6' ? 'T2–T7' : s.split(',').map((x) => WEEKDAYS.find((w) => w.value === Number(x))?.short).join(', ');

  return (
    <>
      <PageHeader
        title="Ca làm việc"
        description="Khai báo ca và gán ca cho phòng ban hoặc từng nhân viên"
        breadcrumbs={[{ label: 'Chấm công' }, { label: 'Ca làm việc' }]}
        actions={
          <>
            <Button variant="outline" disabled={!shifts.length} onClick={() => setAssigning(true)}>
              <Building2 /> Gán ca
            </Button>
            <Button onClick={() => (setEditing(null), setOpen(true))}>
              <Plus /> Thêm ca
            </Button>
          </>
        }
      />
      {isLoading ? (
        <Skeleton className="h-40" />
      ) : shifts.length === 0 ? (
        <Card>
          <EmptyState icon={Clock} title="Chưa có ca nào" description="Thêm ca đầu tiên, ví dụ ca hành chính 08:30–17:30" />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {shifts.map((s) => (
            <Card key={s.id} className={cn(!s.isActive && 'opacity-60')}>
              <CardContent className="flex gap-4 p-5">
                <span className={cn('tone-chip grid size-12 shrink-0 place-items-center rounded-xl', `tone-${s.color}`)}>
                  <Clock className="size-5" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{s.name}</span>
                    <CodeTag>{s.code}</CodeTag>
                    {cfg?.defaultShiftId === s.id && <span className="rounded-md bg-primary/15 px-1.5 text-[11px] text-primary">Mặc định</span>}
                    {!s.isActive && <span className="text-xs text-muted-foreground">Đã tắt</span>}
                  </div>
                  <div className="font-mono text-xl font-semibold tabular-nums">
                    {s.startTime}–{s.endTime}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {hours(s)} · {s.workValue} công
                    {s.breakStart && ` · nghỉ ${s.breakStart}–${s.breakEnd}`}
                    {s.lateGrace > 0 && ` · muộn dưới ${s.lateGrace}′ không tính`}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label="Sửa" onClick={() => (setEditing(s), setOpen(true))}>
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Xoá"
                    onClick={async () => {
                      if (await confirm({ title: `Xoá ca ${s.name}?`, destructive: true })) removeShift.mutate(s.id);
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Gán ca</CardTitle>
          <CardDescription>
            Ưu tiên: ca gán riêng cho nhân viên, rồi ca của phòng ban (gần nhất trong cây), cuối cùng là ca mặc định trong{' '}
            <Link href="/settings/attendance" className="text-primary hover:underline">
              Cài đặt → Chấm công
            </Link>
            {cfg?.defaultShiftId && ` (${shifts.find((s) => s.id === cfg.defaultShiftId)?.name ?? ''}, ${dayText(cfg.workDays)})`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {assigns.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Chưa gán ca riêng, mọi người dùng ca mặc định</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Áp dụng cho</TableHead>
                  <TableHead>Ca</TableHead>
                  <TableHead>Ngày làm</TableHead>
                  <TableHead>Từ ngày</TableHead>
                  <TableHead>Ghi chú</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {assigns.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        {a.targetType === 'DEPARTMENT' ? <Building2 className="size-4 text-muted-foreground" /> : <User className="size-4 text-muted-foreground" />}
                        {a.target.name}
                        {a.target.code && <CodeTag>{a.target.code}</CodeTag>}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={cn('inline-flex items-center gap-2', `tone-${a.shift.color}`)}>
                        <span className="tone-bg size-2 rounded-full" />
                        {a.shift.name} <span className="font-mono text-xs text-muted-foreground tabular-nums">{a.shift.startTime}–{a.shift.endTime}</span>
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{dayText(a.workDays)}</TableCell>
                    <TableCell className="font-mono tabular-nums">{formatDate(a.effectiveFrom)}</TableCell>
                    <TableCell className="text-muted-foreground">{a.note}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Xoá"
                        onClick={async () => {
                          if (await confirm({ title: `Xoá lượt gán ca cho ${a.target.name}?`, destructive: true })) removeAssign.mutate(a.id);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <ShiftDialog open={open} onOpenChange={setOpen} shift={editing} />
      <AssignDialog open={assigning} onOpenChange={setAssigning} shifts={shifts} />
    </>
  );
}
