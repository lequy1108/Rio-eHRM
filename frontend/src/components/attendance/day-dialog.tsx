'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareWarning, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CodeTag } from '@/components/code-tag';
import { FormField } from '@/components/form-field';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, fileUrl } from '@/lib/api';
import { fmtMinutes, NEEDS_EXPLAIN, SOURCE_LABEL, type DayDetail, type DayResult } from '@/lib/attendance';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { useConfirm } from '@/providers/confirm-provider';
import { DayStatusBadge } from './parts';

const SOURCE_TONE = { WEB: 'tone-blue', MANUAL: 'tone-amber', EXPLANATION: 'tone-violet', DEVICE: 'tone-cyan' } as const;

/** Chi tiết công một ngày; người có quyền sửa công thì sửa ngay trong hộp thoại */
export function DayDialog({
  target,
  onClose,
  onExplain,
}: {
  target: { employeeId: string; date: string } | null;
  onClose: () => void;
  onExplain?: (d: DayResult) => void;
}) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { user, can } = useAuth();
  const canEdit = can('attendance.manage');
  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'day', target?.employeeId, target?.date],
    queryFn: () => api<DayDetail>(`/attendance/day/${target!.employeeId}/${target!.date}`),
    enabled: !!target,
  });
  const [checkIn, setIn] = useState('');
  const [checkOut, setOut] = useState('');
  const [workValue, setWV] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!data) return;
    setIn(data.day.checkIn ?? '');
    setOut(data.day.checkOut ?? '');
    setWV(data.day.manual && data.day.workValue != null ? String(data.day.workValue) : '');
    setNote('');
  }, [data]);

  const done = (d: DayDetail, msg: string) => {
    qc.setQueryData(['attendance', 'day', target?.employeeId, target?.date], d);
    qc.invalidateQueries({ queryKey: ['attendance', 'monthly'] });
    qc.invalidateQueries({ queryKey: ['attendance', 'me'] });
    toast.success(msg);
  };
  const save = useMutation({
    mutationFn: () =>
      api<DayDetail>(`/attendance/day/${target!.employeeId}/${target!.date}`, {
        method: 'PUT',
        body: { checkIn: checkIn || null, checkOut: checkOut || null, workValue: workValue === '' ? null : Number(workValue), note },
      }),
    onSuccess: (d) => done(d, 'Đã sửa công'),
  });
  const reset = useMutation({
    mutationFn: () => api<DayDetail>(`/attendance/day/${target!.employeeId}/${target!.date}`, { method: 'DELETE' }),
    onSuccess: (d) => done(d, 'Đã bỏ sửa tay, tính lại theo lần chấm gốc'),
  });

  const d = data?.day;
  const mine = data?.employee.id === user?.employeeId;
  const today = new Date().toISOString().slice(0, 10);
  const editable = canEdit && !data?.locked && (target?.date ?? '') <= today;

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Công ngày {target && formatDate(target.date)}</DialogTitle>
          <DialogDescription>{data?.locked ? 'Tháng đã chốt công, chỉ xem' : d?.shift ? `Ca ${d.shift.name} ${d.shift.startTime}–${d.shift.endTime}` : ' '}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-5">
          {isLoading || !data || !d ? (
            <Skeleton className="h-48" />
          ) : (
            <>
              <div className="flex items-center gap-3">
                <Avatar name={data.employee.fullName} src={fileUrl(data.employee.avatarUrl)} className="size-10" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium">
                    {data.employee.fullName} <CodeTag>{data.employee.code}</CodeTag>
                  </div>
                  <div className="text-xs text-muted-foreground">{data.employee.department ?? 'Chưa có phòng ban'}</div>
                </div>
                <DayStatusBadge status={d.status} />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ['Giờ vào', d.checkIn ?? '--:--'],
                  ['Giờ ra', d.checkOut ?? '--:--'],
                  ['Đi muộn / về sớm', d.lateMinutes || d.earlyMinutes ? `${d.lateMinutes}′ / ${d.earlyMinutes}′` : '0′'],
                  ['Công', `${d.workValue}${d.standardValue ? ` / ${d.standardValue}` : ''}`],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-muted/60 px-3 py-2.5">
                    <div className="font-mono text-base font-semibold tabular-nums">{v}</div>
                    <div className="text-[11px] text-muted-foreground">{k}</div>
                  </div>
                ))}
              </div>
              {d.workedMinutes > 0 && <p className="text-xs text-muted-foreground">Thời gian làm trong ca: {fmtMinutes(d.workedMinutes)}</p>}
              {d.holiday && <p className="text-sm">Ngày lễ: {d.holiday}</p>}
              {d.leave && (
                <p className="text-sm">
                  Nghỉ theo đơn: {d.leave.name}
                  {d.leave.fraction < 1 ? ' nửa ngày' : ''} · {d.leave.paid ? 'có lương' : 'không lương'}
                </p>
              )}
              {d.manual && (
                <p className="rounded-xl bg-[color-mix(in_oklab,var(--tone-amber)_12%,transparent)] px-3 py-2 text-sm">
                  Đã sửa tay{d.note ? `: ${d.note}` : ''}
                </p>
              )}

              <div className="space-y-2">
                <div className="text-sm font-medium">Các lần chấm</div>
                {data.logs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Chưa có lần chấm nào</p>
                ) : (
                  <ul className="space-y-1.5">
                    {data.logs.map((l) => (
                      <li key={l.id} className={cn('flex items-center gap-3 rounded-xl bg-muted/40 px-3 py-2 text-sm', l.voided && 'opacity-50')}>
                        <span className={cn('tone-chip rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums', SOURCE_TONE[l.source])}>{l.time}</span>
                        <span className={cn('flex-1', l.voided && 'line-through')}>{SOURCE_LABEL[l.source]}</span>
                        <span className="truncate text-xs text-muted-foreground">{l.note ?? l.ip ?? ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {editable && (
                <div className="space-y-3 rounded-xl border border-dashed p-4">
                  <div className="text-sm font-medium">Sửa công</div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <FormField label="Giờ vào" htmlFor="dd-in">
                      <Input id="dd-in" type="time" value={checkIn} onChange={(e) => setIn(e.target.value)} />
                    </FormField>
                    <FormField label="Giờ ra" htmlFor="dd-out">
                      <Input id="dd-out" type="time" value={checkOut} onChange={(e) => setOut(e.target.value)} />
                    </FormField>
                    <FormField label="Công cố định" htmlFor="dd-wv" hint="Trống = tính theo giờ">
                      <Input id="dd-wv" type="number" step="0.05" min="0" max="3" value={workValue} placeholder="Tự tính" onChange={(e) => setWV(e.target.value)} />
                    </FormField>
                    <FormField label="Lý do" required className="sm:col-span-3">
                      <Input value={note} placeholder="Ví dụ: đi công tác, nghỉ nửa ngày có phép" onChange={(e) => setNote(e.target.value)} />
                    </FormField>
                  </div>
                </div>
              )}
            </>
          )}
        </DialogBody>
        <DialogFooter>
          {editable && d?.manual && (
            <Button
              variant="ghost"
              className="mr-auto"
              loading={reset.isPending}
              onClick={async () => {
                if (await confirm({ title: 'Bỏ sửa tay?', description: 'Công được tính lại theo các lần chấm gốc' })) reset.mutate();
              }}
            >
              <RotateCcw /> Bỏ sửa tay
            </Button>
          )}
          {mine && d && onExplain && NEEDS_EXPLAIN.includes(d.status) && !data?.locked && (
            <Button variant="outline" className={cn(!(editable && d.manual) && 'mr-auto')} onClick={() => onExplain(d)}>
              <MessageSquareWarning /> Giải trình
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
          {editable && (
            <Button disabled={!note.trim()} loading={save.isPending} onClick={() => save.mutate()}>
              Lưu công
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

