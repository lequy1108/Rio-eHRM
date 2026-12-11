'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { api } from '@/lib/api';
import type { ApprovalRequest } from '@/lib/approvals';
import { DAY_STATUS, type DayResult } from '@/lib/attendance';
import { formatDate } from '@/lib/format';

/** Gửi đơn giải trình chấm công cho một ngày; duyệt xong giờ được ghi vào bảng công */
export function ExplainDialog({ day, onClose }: { day: DayResult | null; onClose: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [checkIn, setIn] = useState('');
  const [checkOut, setOut] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (!day) return;
    // Gợi ý giờ ca cho phần đang thiếu, giữ giờ đã chấm
    setIn(day.checkIn ?? (day.status === 'MISSING_IN' || day.status === 'ABSENT' ? (day.shift?.startTime ?? '') : ''));
    setOut(day.checkOut ?? (day.status === 'MISSING_OUT' || day.status === 'ABSENT' ? (day.shift?.endTime ?? '') : ''));
    setReason('');
  }, [day]);

  const send = useMutation({
    mutationFn: () =>
      api<ApprovalRequest>('/requests', {
        method: 'POST',
        body: { type: 'ATTENDANCE_EXPLAIN', payload: { date: day!.date, checkIn: checkIn || null, checkOut: checkOut || null, reason } },
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['attendance'] });
      toast.success(`Đã gửi đơn ${r.code}${r.currentStepName ? `, đang chờ ${r.currentStepName.toLowerCase()}` : ''}`);
      onClose();
      router.push(`/requests/${r.id}`);
    },
  });

  return (
    <Dialog open={!!day} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Giải trình chấm công</DialogTitle>
          <DialogDescription>
            Ngày <span className="font-mono tabular-nums">{day && formatDate(day.date)}</span>
            {day && ` · ${DAY_STATUS[day.status].label}`}
            {day?.shift && ` · ca ${day.shift.startTime}–${day.shift.endTime}`}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-4 sm:grid-cols-2">
          <FormField label="Giờ vào đúng" htmlFor="ex-in" hint={day?.checkIn ? `Đã chấm ${day.checkIn}` : 'Chưa chấm'}>
            <Input id="ex-in" type="time" value={checkIn} onChange={(e) => setIn(e.target.value)} />
          </FormField>
          <FormField label="Giờ ra đúng" htmlFor="ex-out" hint={day?.checkOut ? `Đã chấm ${day.checkOut}` : 'Chưa chấm'}>
            <Input id="ex-out" type="time" value={checkOut} onChange={(e) => setOut(e.target.value)} />
          </FormField>
          <FormField label="Lý do" required className="sm:col-span-2">
            <Textarea rows={3} value={reason} placeholder="Ví dụ: quên chấm ra do họp với khách hàng đến 18:00" onChange={(e) => setReason(e.target.value)} />
          </FormField>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button disabled={!reason.trim() || (!checkIn && !checkOut)} loading={send.isPending} onClick={() => send.mutate()}>
            <Send /> Gửi giải trình
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
