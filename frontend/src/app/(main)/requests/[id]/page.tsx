'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Ban, Check, CornerUpLeft, Pencil, Send, X } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { RequestStatusBadge } from '@/components/approvals/parts';
import { ExplainPayload, LeavePayload } from '@/components/approvals/payload-view';
import { ProfileUpdateDialog } from '@/components/approvals/profile-update-dialog';
import { CodeTag } from '@/components/code-tag';
import { FormField } from '@/components/form-field';
import { LeaveDialog } from '@/components/leave/leave-dialog';
import { PageHeader } from '@/components/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, fileUrl } from '@/lib/api';
import { APPROVER_LABEL, type ProfileChange, type RequestDetail, type RequestStep } from '@/lib/approvals';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { useConfirm } from '@/providers/confirm-provider';

/** Loại đơn có form sửa để gửi lại */
const EDITABLE = ['PROFILE_UPDATE', 'LEAVE_REQUEST'];

type Mode = 'approve' | 'reject' | 'return';
const MODE: Record<Mode, { title: string; button: string; required: boolean; placeholder: string }> = {
  approve: { title: 'Duyệt đơn', button: 'Duyệt', required: false, placeholder: 'Ý kiến (không bắt buộc)' },
  reject: { title: 'Từ chối đơn', button: 'Từ chối', required: true, placeholder: 'Lý do từ chối, người gửi sẽ thấy nội dung này' },
  return: { title: 'Trả lại để sửa', button: 'Trả lại', required: true, placeholder: 'Cần sửa gì, người gửi sửa xong sẽ gửi lại' },
};

const ACTION_TEXT: Record<RequestDetail['timeline'][number]['action'], string> = {
  SUBMIT: 'gửi đơn',
  RESUBMIT: 'sửa và gửi lại',
  APPROVE: 'duyệt',
  REJECT: 'từ chối',
  RETURN: 'trả lại để sửa',
  CANCEL: 'huỷ đơn',
  AUTO: 'Hệ thống',
};

const STEP_DOT: Record<RequestStep['status'], string> = {
  APPROVED: 'bg-success text-white',
  REJECTED: 'bg-destructive text-white',
  RETURNED: 'bg-primary text-primary-foreground',
  PENDING: 'bg-warning/20 text-warning ring-2 ring-warning/60',
  WAITING: 'bg-muted text-muted-foreground',
  SKIPPED: 'bg-muted text-muted-foreground/60',
};
const STEP_TEXT: Record<RequestStep['status'], string> = {
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  RETURNED: 'Trả lại',
  PENDING: 'Đang chờ',
  WAITING: 'Chưa tới',
  SKIPPED: 'Bỏ qua',
};

function ProfileChanges({ changes }: { changes: ProfileChange[] }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Thông tin</th>
            <th className="px-3 py-2 text-left font-medium">Hiện tại</th>
            <th className="w-6" />
            <th className="px-3 py-2 text-left font-medium">Đề nghị đổi thành</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {changes.map((c) => (
            <tr key={c.key}>
              <td className="px-3 py-2.5 text-muted-foreground">{c.label}</td>
              <td className="px-3 py-2.5 text-muted-foreground line-through decoration-muted-foreground/40">{c.beforeText ?? <span className="no-underline">trống</span>}</td>
              <td>
                <ArrowRight className="size-3.5 text-muted-foreground" />
              </td>
              <td className="px-3 py-2.5 font-medium">{c.afterText ?? <span className="text-muted-foreground">xoá trống</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode | null>(null);
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);
  useEffect(() => setComment(''), [mode]);

  const { data: r, isLoading, error } = useQuery({
    queryKey: ['requests', 'detail', id],
    queryFn: () => api<RequestDetail>(`/requests/${id}`),
  });
  useEffect(() => {
    // Mở đơn thì thông báo liên quan được đánh dấu đã đọc ở server
    if (r) qc.invalidateQueries({ queryKey: ['notifications'] });
  }, [r?.id, qc]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = useMutation({
    mutationFn: (m: Mode) => api<RequestDetail>(`/requests/${id}/${m}`, { method: 'POST', body: { comment } }),
    onSuccess: (d, m) => {
      qc.setQueryData(['requests', 'detail', id], d);
      qc.invalidateQueries({ queryKey: ['requests'] });
      toast.success(m === 'approve' ? (d.status === 'APPROVED' ? 'Đã duyệt, đơn hoàn tất' : 'Đã duyệt, chuyển bước tiếp theo') : m === 'reject' ? 'Đã từ chối đơn' : 'Đã trả lại đơn');
      setMode(null);
    },
  });
  const cancel = useMutation({
    mutationFn: () => api<RequestDetail>(`/requests/${id}/cancel`, { method: 'POST' }),
    onSuccess: (d) => {
      qc.setQueryData(['requests', 'detail', id], d);
      qc.invalidateQueries({ queryKey: ['requests'] });
      toast.success('Đã huỷ đơn');
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }
  if (error || !r) return <p className="text-sm text-muted-foreground">{(error as Error)?.message ?? 'Không tìm thấy đơn'}</p>;

  const e = r.employee;
  const name = (uid?: string | null) => (uid ? (r.people[uid]?.name ?? 'Người dùng') : '');
  const changes = (r.payload.changes as ProfileChange[] | undefined) ?? [];
  const m = mode ? MODE[mode] : null;

  return (
    <>
      <PageHeader
        title={r.title}
        breadcrumbs={[r.requesterId === user?.id ? { label: 'Đơn của tôi', href: '/requests' } : { label: 'Phê duyệt', href: '/approvals' }, { label: r.code }]}
        description={
          <span className="inline-flex flex-wrap items-center gap-3">
            <CodeTag>{r.code}</CodeTag>
            <RequestStatusBadge status={r.status} />
            <span className="font-mono text-xs tabular-nums">Gửi lúc {formatDateTime(r.createdAt)}</span>
          </span>
        }
        actions={
          <>
            {r.can.cancel && (
              <Button
                variant="ghost"
                loading={cancel.isPending}
                onClick={async () => {
                  if (await confirm({ title: `Huỷ đơn ${r.code}?`, description: 'Đơn đã huỷ không gửi lại được, cần tạo đơn mới', destructive: true, confirmText: 'Huỷ đơn', cancelText: 'Giữ lại' })) cancel.mutate();
                }}
              >
                <Ban /> Huỷ đơn
              </Button>
            )}
            {r.can.resubmit && EDITABLE.includes(r.type) && (
              <Button onClick={() => setEditing(true)}>
                <Pencil /> Sửa và gửi lại
              </Button>
            )}
            {r.can.approve && (
              <>
                <Button variant="outline" onClick={() => setMode('return')}>
                  <CornerUpLeft /> Trả lại
                </Button>
                <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setMode('reject')}>
                  <X /> Từ chối
                </Button>
                <Button onClick={() => setMode('approve')}>
                  <Check /> Duyệt
                </Button>
              </>
            )}
          </>
        }
      />

      {r.can.onBehalfOf && (
        <p className="mb-4 rounded-lg bg-muted px-4 py-2.5 text-sm">
          Bạn đang duyệt thay <span className="font-medium">{name(r.can.onBehalfOf)}</span> theo uỷ quyền
        </p>
      )}
      {r.status === 'RETURNED' && r.can.resubmit && (
        <p className="mb-4 rounded-lg bg-primary/10 px-4 py-2.5 text-sm">
          Đơn được trả lại: <span className="font-medium">{r.steps.find((s) => s.status === 'RETURNED')?.comment}</span>. Sửa theo góp ý rồi gửi lại
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Người gửi</CardTitle>
            </CardHeader>
            <CardContent>
              {e && (
                <Link href={`/employees/${e.id}`} className="flex items-center gap-3 rounded-lg hover:opacity-80">
                  <Avatar name={e.fullName} src={fileUrl(e.avatarUrl)} className="size-10" />
                  <div className="min-w-0">
                    <div className="font-medium">{e.fullName}</div>
                    <div className="text-sm text-muted-foreground">{[e.code, e.position?.name, e.department?.name].filter(Boolean).join(' · ')}</div>
                  </div>
                </Link>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{r.typeLabel}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {r.type === 'PROFILE_UPDATE' ? (
                <ProfileChanges changes={changes} />
              ) : r.type === 'LEAVE_REQUEST' ? (
                <LeavePayload p={r.payload} approved={r.status === 'APPROVED'} />
              ) : r.type === 'ATTENDANCE_EXPLAIN' ? (
                <ExplainPayload p={r.payload} approved={r.status === 'APPROVED'} />
              ) : (
                <pre className="overflow-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(r.payload, null, 2)}</pre>
              )}
              {r.note && (
                <div className="space-y-1">
                  <div className="text-xs text-muted-foreground">Ghi chú của người gửi</div>
                  <p className="text-sm whitespace-pre-line">{r.note}</p>
                </div>
              )}
              {r.status === 'APPROVED' && r.type === 'PROFILE_UPDATE' && <p className="text-sm text-muted-foreground">Hồ sơ đã được cập nhật theo đơn này</p>}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Các bước duyệt</CardTitle>
            </CardHeader>
            <CardContent>
              {r.steps.length === 0 ? (
                <p className="text-sm text-muted-foreground">Đơn không cần duyệt</p>
              ) : (
                <ol className="relative space-y-5 before:absolute before:top-3 before:bottom-3 before:left-3 before:w-px before:bg-border">
                  {r.steps.map((s, i) => (
                    <li key={i} className={cn('relative flex gap-3', s.status === 'SKIPPED' && 'opacity-60')}>
                      <span className={cn('relative z-10 grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium', STEP_DOT[s.status])}>
                        {s.status === 'APPROVED' ? <Check className="size-3.5" /> : s.status === 'REJECTED' ? <X className="size-3.5" /> : i + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-medium">{s.name}</span>
                          <span className="text-xs text-muted-foreground">{STEP_TEXT[s.status]}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {s.actedBy ? (
                            <>
                              {name(s.actedBy)}
                              {s.onBehalfOf && ` (thay ${name(s.onBehalfOf)})`}
                              {s.actedAt && <span className="font-mono tabular-nums"> · {formatDateTime(s.actedAt)}</span>}
                            </>
                          ) : s.approverIds.length ? (
                            <>
                              {APPROVER_LABEL[s.approverType]}: {s.approverIds.slice(0, 3).map(name).join(', ')}
                              {s.approverIds.length > 3 && ` và ${s.approverIds.length - 3} người khác`}
                            </>
                          ) : null}
                        </div>
                        {s.comment && <p className="rounded-md bg-muted px-2.5 py-1.5 text-sm">{s.comment}</p>}
                        {s.note && <p className="text-xs text-muted-foreground italic">{s.note}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Lịch sử</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {r.timeline.map((t) => (
                  <li key={t.id} className="flex gap-3 text-sm">
                    {t.actor ? (
                      <Avatar name={t.actor.name} src={fileUrl(t.actor.avatarUrl)} className="size-6 text-[10px]" />
                    ) : (
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted">
                        <Send className="size-3 text-muted-foreground" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div>
                        {t.action === 'AUTO' ? (
                          <span className="text-muted-foreground">{t.comment}</span>
                        ) : (
                          <>
                            <span className="font-medium">{t.actor?.name ?? 'Người dùng'}</span> {ACTION_TEXT[t.action]}
                            {t.onBehalfOf && <span className="text-muted-foreground"> thay {name(t.onBehalfOf)}</span>}
                          </>
                        )}
                      </div>
                      {t.action !== 'AUTO' && t.comment && <p className="mt-1 text-muted-foreground">{t.comment}</p>}
                      <div className="font-mono text-xs text-muted-foreground tabular-nums">{formatDateTime(t.createdAt)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={!!mode} onOpenChange={(o) => !o && setMode(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{m?.title}</DialogTitle>
            <DialogDescription>
              {r.code} · {e?.fullName}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <FormField label={m?.required ? (mode === 'reject' ? 'Lý do' : 'Nội dung cần sửa') : 'Ý kiến'} required={m?.required}>
              <Textarea rows={3} autoFocus value={comment} placeholder={m?.placeholder} onChange={(ev) => setComment(ev.target.value)} />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMode(null)}>
              Huỷ
            </Button>
            <Button
              variant={mode === 'reject' ? 'destructive' : 'default'}
              disabled={!!m?.required && !comment.trim()}
              loading={act.isPending}
              onClick={() => mode && act.mutate(mode)}
            >
              {m?.button}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {r.type === 'LEAVE_REQUEST' ? (
        <LeaveDialog open={editing} onOpenChange={setEditing} request={r} />
      ) : (
        <ProfileUpdateDialog open={editing} onOpenChange={setEditing} request={r} />
      )}
    </>
  );
}
