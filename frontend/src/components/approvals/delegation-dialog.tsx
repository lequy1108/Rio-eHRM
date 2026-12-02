'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Trash2, UserRoundCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/empty-state';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useUserOptions, type Delegation } from '@/lib/approvals';
import { formatDate } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { useConfirm } from '@/providers/confirm-provider';

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** Uỷ quyền duyệt khi vắng mặt: người nhận duyệt thay các đơn của mình trong khoảng ngày */
export function DelegationDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { user } = useAuth();
  const { data: users = [] } = useUserOptions(open);
  const { data: list = [] } = useQuery({ queryKey: ['delegations'], queryFn: () => api<Delegation[]>('/delegations'), enabled: open });
  const [toUserId, setTo] = useState('');
  const [startDate, setStart] = useState(today());
  const [endDate, setEnd] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (open) {
      setTo('');
      setStart(today());
      setEnd('');
      setNote('');
    }
  }, [open]);

  const create = useMutation({
    mutationFn: () => api('/delegations', { method: 'POST', body: { toUserId, startDate, endDate, note } }),
    onSuccess: () => {
      toast.success('Đã uỷ quyền');
      qc.invalidateQueries({ queryKey: ['delegations'] });
      setTo('');
      setEnd('');
      setNote('');
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/delegations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Đã huỷ uỷ quyền');
      qc.invalidateQueries({ queryKey: ['delegations'] });
      qc.invalidateQueries({ queryKey: ['requests'] });
    },
  });

  const options = users.filter((u) => u.id !== user?.id).map((u) => ({ value: u.id, label: u.name, hint: u.email }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Uỷ quyền duyệt</DialogTitle>
          <DialogDescription>Khi bạn vắng mặt, người được uỷ quyền duyệt thay các đơn đang chờ bạn. Đơn vẫn ghi rõ duyệt thay cho ai</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Người duyệt thay" required className="sm:col-span-2">
              <Combobox value={toUserId} onChange={setTo} options={options} placeholder="Chọn người" searchPlaceholder="Tìm tên, email…" />
            </FormField>
            <FormField label="Từ ngày" required>
              <Input type="date" value={startDate} onChange={(e) => setStart(e.target.value)} />
            </FormField>
            <FormField label="Đến ngày" required>
              <Input type="date" min={startDate} value={endDate} onChange={(e) => setEnd(e.target.value)} />
            </FormField>
            <FormField label="Ghi chú" className="sm:col-span-2">
              <Input value={note} placeholder="Nghỉ phép, công tác…" onChange={(e) => setNote(e.target.value)} />
            </FormField>
            <div className="sm:col-span-2">
              <Button disabled={!toUserId || !startDate || !endDate} loading={create.isPending} onClick={() => create.mutate()}>
                <UserRoundCheck /> Uỷ quyền
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">Đang và sắp có hiệu lực</h3>
            {list.length === 0 ? (
              <EmptyState icon={UserRoundCheck} title="Chưa có uỷ quyền nào" />
            ) : (
              <ul className="divide-y rounded-lg border">
                {list.map((d) => {
                  const mine = d.from?.id === user?.id;
                  return (
                    <li key={d.id} className="flex items-center gap-3 px-3 py-2.5">
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="flex items-center gap-1.5 font-medium">
                          <span className="truncate">{mine ? 'Bạn' : d.from?.name}</span>
                          <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate">{d.to?.id === user?.id ? 'bạn' : d.to?.name}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          <span className="font-mono tabular-nums">
                            {formatDate(d.startDate)} → {formatDate(d.endDate)}
                          </span>
                          {d.note && ` · ${d.note}`}
                        </div>
                      </div>
                      {mine && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Huỷ uỷ quyền"
                          onClick={async () => {
                            if (await confirm({ title: `Huỷ uỷ quyền cho ${d.to?.name}?`, destructive: true })) remove.mutate(d.id);
                          }}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
