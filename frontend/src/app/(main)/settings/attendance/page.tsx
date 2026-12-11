'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { WeekdayPicker } from '@/components/attendance/parts';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { api } from '@/lib/api';
import type { Shift } from '@/lib/attendance';
import { SettingsCard } from '../_components/settings-kit';

interface Cfg {
  defaultShiftId: string;
  workDays: string;
  allowedIps: string;
  maxLatePerMonth: number;
}

export default function AttendanceSettingsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['settings', 'attendance'], queryFn: () => api<Cfg>('/settings/attendance') });
  const { data: shifts = [] } = useQuery({ queryKey: ['shifts'], queryFn: () => api<Shift[]>('/shifts') });
  const { data: me } = useQuery({ queryKey: ['attendance', 'ip'], queryFn: () => api<{ ip: string }>('/attendance/ip') });
  const [f, setF] = useState<Cfg | null>(null);
  useEffect(() => {
    if (data) setF(data);
  }, [data]);
  const dirty = useMemo(() => !!f && !!data && JSON.stringify(f) !== JSON.stringify(data), [f, data]);
  const save = useMutation({
    mutationFn: () => api<Cfg>('/settings/attendance', { method: 'PUT', body: { ...f, maxLatePerMonth: Number(f!.maxLatePerMonth) || 0 } }),
    onSuccess: (d) => {
      qc.setQueryData(['settings', 'attendance'], d);
      qc.invalidateQueries({ queryKey: ['attendance'] });
      toast.success('Đã lưu cài đặt chấm công');
    },
  });
  const set = (p: Partial<Cfg>) => setF((x) => (x ? { ...x, ...p } : x));
  const ips = (f?.allowedIps ?? '').split(/[\s,;]+/).filter(Boolean);

  return (
    <form
      id="attendance-settings"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <SettingsCard
        title="Chấm công"
        description="Ca mặc định cho người chưa được gán ca, nơi được phép chấm công và quy định đi muộn"
        formId="attendance-settings"
        dirty={dirty}
        saving={save.isPending}
        onReset={() => data && setF(data)}
        loading={isLoading || !f}
        className="sm:grid-cols-2"
      >
        {f && (
          <>
            <FormField label="Ca mặc định" hint={shifts.length ? 'Áp dụng cho nhân viên và phòng ban chưa được gán ca' : undefined}>
              {shifts.length ? (
                <Select
                  value={f.defaultShiftId}
                  onChange={(defaultShiftId) => set({ defaultShiftId })}
                  options={shifts.filter((s) => s.isActive).map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}–${s.endTime})` }))}
                  placeholder="Chưa chọn"
                  clearable
                  clearLabel="Không dùng ca mặc định"
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Chưa có ca nào.{' '}
                  <Link href="/attendance/shifts" className="text-primary hover:underline">
                    Thêm ca
                  </Link>
                </p>
              )}
            </FormField>
            <FormField label="Số lần đi muộn tối đa mỗi tháng" hint="Vượt mức sẽ được đánh dấu trên bảng công. 0 = không giới hạn">
              <Input type="number" min={0} max={31} className="w-32" value={f.maxLatePerMonth} onChange={(e) => set({ maxLatePerMonth: Number(e.target.value) })} />
            </FormField>
            <FormField label="Ngày làm việc của ca mặc định" className="sm:col-span-2">
              <WeekdayPicker value={f.workDays} onChange={(workDays) => set({ workDays })} />
            </FormField>
            <FormField
              label="Chỉ cho chấm công từ các IP"
              className="sm:col-span-2"
              hint="Mỗi dòng một IP hoặc dải IP, ví dụ 113.161.10.25 hoặc 192.168.1.0/24. Bỏ trống thì chấm công ở đâu cũng được"
            >
              <Textarea rows={3} className="font-mono" value={f.allowedIps} placeholder="Chấm ở đâu cũng được" onChange={(e) => set({ allowedIps: e.target.value })} />
            </FormField>
            {me?.ip && (
              <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2">
                <span className="text-muted-foreground">
                  IP máy bạn đang dùng: <span className="font-mono text-foreground">{me.ip}</span>
                </span>
                {!ips.includes(me.ip) && (
                  <Button type="button" size="sm" variant="outline" onClick={() => set({ allowedIps: [...ips, me.ip].join('\n') })}>
                    Thêm IP này
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </SettingsCard>
    </form>
  );
}
