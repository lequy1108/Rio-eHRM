'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, GitBranch, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { APPROVER_LABEL, OP_LABEL, useUserOptions, type ApproverType, type ConditionOp, type FlowConfig, type FlowStep } from '@/lib/approvals';
import { useRoleOptions } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { ToggleRow } from '../_components/settings-kit';

const APPROVER_OPTIONS = (Object.keys(APPROVER_LABEL) as ApproverType[]).map((k) => ({ value: k, label: APPROVER_LABEL[k] }));
const NUM_OPS: ConditionOp[] = ['gt', 'gte', 'lt', 'lte', 'eq'];

function StepRow({
  step,
  index,
  total,
  flow,
  onChange,
  onMove,
  onRemove,
}: {
  step: FlowStep;
  index: number;
  total: number;
  flow: FlowConfig;
  onChange: (s: FlowStep) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { data: roles = [] } = useRoleOptions();
  const { data: users = [] } = useUserOptions();
  const fields = flow.conditionFields;
  const cond = step.condition;
  const field = fields.find((f) => f.key === cond?.field);

  return (
    <li className="relative flex gap-3">
      <span className="relative z-10 mt-1.5 grid size-6 shrink-0 place-items-center rounded-full bg-muted font-mono text-xs tabular-nums">{index + 1}</span>
      <div className="grid min-w-0 flex-1 gap-2 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-[1fr_180px_1fr_auto]">
        <Input value={step.name} placeholder="Tên bước, ví dụ Trưởng phòng duyệt" onChange={(e) => onChange({ ...step, name: e.target.value })} />
        <Select
          value={step.approverType}
          onChange={(v) => onChange({ ...step, approverType: v as ApproverType, roleId: null, userId: null })}
          options={APPROVER_OPTIONS}
        />
        {step.approverType === 'ROLE' ? (
          <Select value={step.roleId ?? ''} onChange={(v) => onChange({ ...step, roleId: v })} options={roles} placeholder="Chọn vai trò" />
        ) : step.approverType === 'USER' ? (
          <Combobox
            value={step.userId ?? ''}
            onChange={(v) => onChange({ ...step, userId: v })}
            options={users.map((u) => ({ value: u.id, label: u.name, hint: u.email }))}
            placeholder="Chọn người duyệt"
            searchPlaceholder="Tìm tên, email…"
          />
        ) : (
          <span className="self-center text-xs text-muted-foreground">
            {step.approverType === 'MANAGER' ? 'Lấy theo ô Quản lý trực tiếp trong hồ sơ người gửi' : 'Lấy theo trưởng phòng ban của người gửi'}
          </span>
        )}
        <div className="flex items-center justify-end gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="Lên" disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Xuống" disabled={index === total - 1} onClick={() => onMove(1)}>
            <ArrowDown />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Xoá bước" disabled={total === 1} onClick={onRemove}>
            <Trash2 />
          </Button>
        </div>

        {fields.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
            <GitBranch className="size-4 text-muted-foreground" />
            {!cond ? (
              <>
                <span className="text-muted-foreground">Luôn áp dụng</span>
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => onChange({ ...step, condition: { field: fields[0].key, op: fields[0].type === 'boolean' ? 'eq' : 'gt', value: fields[0].type === 'boolean' ? true : 0 } })}
                >
                  Thêm điều kiện
                </Button>
              </>
            ) : (
              <>
                <span className="text-muted-foreground">Chỉ áp dụng khi</span>
                <Select
                  className="h-8 w-auto min-w-48"
                  value={cond.field}
                  onChange={(v) => {
                    const f = fields.find((x) => x.key === v)!;
                    onChange({ ...step, condition: { field: v, op: f.type === 'boolean' ? 'eq' : 'gt', value: f.type === 'boolean' ? true : 0 } });
                  }}
                  options={fields.map((f) => ({ value: f.key, label: f.label }))}
                />
                {field?.type === 'boolean' ? (
                  <Select
                    className="h-8 w-28"
                    value={String(cond.value)}
                    onChange={(v) => onChange({ ...step, condition: { ...cond, op: 'eq', value: v === 'true' } })}
                    options={[
                      { value: 'true', label: 'đúng' },
                      { value: 'false', label: 'sai' },
                    ]}
                  />
                ) : (
                  <>
                    <Select
                      className="h-8 w-32"
                      value={cond.op}
                      onChange={(v) => onChange({ ...step, condition: { ...cond, op: v as ConditionOp } })}
                      options={NUM_OPS.map((o) => ({ value: o, label: OP_LABEL[o] }))}
                    />
                    <Input
                      type="number"
                      className="h-8 w-24"
                      value={String(cond.value)}
                      onChange={(e) => onChange({ ...step, condition: { ...cond, value: Number(e.target.value) } })}
                    />
                  </>
                )}
                <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground" onClick={() => onChange({ ...step, condition: null })}>
                  Bỏ điều kiện
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function FlowCard({ flow }: { flow: FlowConfig }) {
  const qc = useQueryClient();
  const [steps, setSteps] = useState<FlowStep[]>(flow.steps);
  const [emailNotify, setEmail] = useState(flow.emailNotify);
  useEffect(() => {
    setSteps(flow.steps);
    setEmail(flow.emailNotify);
  }, [flow]);
  const dirty = useMemo(() => JSON.stringify(steps) !== JSON.stringify(flow.steps) || emailNotify !== flow.emailNotify, [steps, emailNotify, flow]);

  const save = useMutation({
    mutationFn: () => api<FlowConfig>(`/approval-flows/${flow.type}`, { method: 'PUT', body: { steps, emailNotify } }),
    onSuccess: () => {
      toast.success('Đã lưu luồng duyệt. Đơn gửi từ giờ sẽ theo luồng mới');
      qc.invalidateQueries({ queryKey: ['approval-flows'] });
    },
  });
  const set = (i: number, s: FlowStep) => setSteps((x) => x.map((y, j) => (j === i ? s : y)));
  const move = (i: number, d: -1 | 1) =>
    setSteps((x) => {
      const n = [...x];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{flow.label}</CardTitle>
        {flow.description && <CardDescription>{flow.description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-5">
        <ol className="relative space-y-3 before:absolute before:top-4 before:bottom-4 before:left-3 before:w-px before:bg-border">
          {steps.map((s, i) => (
            <StepRow
              key={i}
              step={s}
              index={i}
              total={steps.length}
              flow={flow}
              onChange={(n) => set(i, n)}
              onMove={(d) => move(i, d)}
              onRemove={() => setSteps((x) => x.filter((_, j) => j !== i))}
            />
          ))}
        </ol>
        <Button
          variant="outline"
          size="sm"
          disabled={steps.length >= 10}
          onClick={() => setSteps((x) => [...x, { name: `Bước ${x.length + 1}`, approverType: 'MANAGER', condition: null }])}
        >
          <Plus /> Thêm bước
        </Button>
        <div className="space-y-1.5 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
          <p>Một bước chỉ cần một người trong danh sách duyệt là xong. Người gửi đơn không tự duyệt đơn của mình, bước đó được bỏ qua</p>
          <p>Không tìm thấy người duyệt (ví dụ nhân viên chưa có quản lý trực tiếp) thì đơn chuyển cho người có quyền cấu hình phê duyệt</p>
          <p>Thay đổi chỉ áp dụng cho đơn gửi sau khi lưu, đơn đang chờ vẫn theo luồng cũ</p>
        </div>
        <ToggleRow
          id={`email-${flow.type}`}
          checked={emailNotify}
          onChange={setEmail}
          label="Gửi email kèm thông báo"
          description="Người duyệt nhận email khi có đơn mới, người gửi nhận email khi có kết quả. Cần cấu hình gửi email trong Cài đặt → Email"
        />
        <div className="flex justify-end gap-2 border-t pt-4">
          {dirty && (
            <Button variant="ghost" onClick={() => (setSteps(flow.steps), setEmail(flow.emailNotify))}>
              Huỷ thay đổi
            </Button>
          )}
          <Button disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>
            Lưu luồng duyệt
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function ApprovalFlowsPage() {
  const { data, isLoading } = useQuery({ queryKey: ['approval-flows'], queryFn: () => api<FlowConfig[]>('/approval-flows') });
  if (isLoading) return <Skeleton className={cn('h-80 w-full')} />;
  return (
    <div className="space-y-6">
      {(data ?? []).map((f) => (
        <FlowCard key={f.type} flow={f} />
      ))}
    </div>
  );
}
