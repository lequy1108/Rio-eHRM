import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, In, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import type { JwtUser } from '../../common/decorators/current-user.decorator';
import { paginate } from '../../common/dto/pagination-query.dto';
import { hasPermission } from '../../common/permissions';
import { Department } from '../departments/entities/department.entity';
import { Employee } from '../employees/entities/employee.entity';
import { NotificationsService } from '../notifications/notifications';
import { AppRole } from '../roles/role.entity';
import { User } from '../users/entities/user.entity';
import {
  ActionType,
  ApprovalAction,
  ApprovalDelegation,
  ApprovalFlow,
  ApprovalRequest,
  ApproverType,
  FlowStep,
  RequestStatus,
  RequestStep,
  StepCondition,
} from './approval.entities';
import { ApprovalTypes } from './approval-types';
import { DelegationDto, QueryRequestsDto, SaveFlowDto } from './dto';

const MANAGE = 'approvals.manage';
/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD */
const todayVN = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

function check(c: StepCondition, ctx: Record<string, unknown>) {
  const v = ctx[c.field];
  const t = c.value;
  switch (c.op) {
    case 'gt':
      return Number(v) > Number(t);
    case 'gte':
      return Number(v) >= Number(t);
    case 'lt':
      return Number(v) < Number(t);
    case 'lte':
      return Number(v) <= Number(t);
    case 'eq':
      return String(v) === String(t);
    case 'neq':
      return String(v) !== String(t);
  }
}

export const APPROVER_LABEL: Record<ApproverType, string> = {
  MANAGER: 'Quản lý trực tiếp',
  DEPT_HEAD: 'Trưởng phòng ban',
  ROLE: 'Theo vai trò',
  USER: 'Người cụ thể',
};

@Injectable()
export class ApprovalsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ApprovalsService.name);

  constructor(
    @InjectRepository(ApprovalRequest) private readonly requests: Repository<ApprovalRequest>,
    @InjectRepository(ApprovalAction) private readonly actions: Repository<ApprovalAction>,
    @InjectRepository(ApprovalFlow) private readonly flows: Repository<ApprovalFlow>,
    @InjectRepository(ApprovalDelegation) private readonly delegations: Repository<ApprovalDelegation>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(AppRole) private readonly roles: Repository<AppRole>,
    @InjectRepository(Employee) private readonly employees: Repository<Employee>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    private readonly types: ApprovalTypes,
    private readonly notifications: NotificationsService,
    private readonly ds: DataSource,
  ) {}

  /** Tạo luồng mặc định cho loại đơn chưa có cấu hình */
  async onApplicationBootstrap() {
    for (const t of this.types.list()) {
      if (await this.flows.exists({ where: { requestType: t.type } })) continue;
      await this.flows.save(this.flows.create({ requestType: t.type, steps: await this.normalizeSteps(t.defaultSteps) }));
      this.logger.log(`Tạo luồng duyệt mặc định cho ${t.type}`);
    }
  }

  private async normalizeSteps(steps: FlowStep[]): Promise<FlowStep[]> {
    const out: FlowStep[] = [];
    for (const s of steps) {
      let roleId = s.roleId ?? null;
      if (s.approverType === ApproverType.ROLE && !roleId && s.roleCode) {
        roleId = (await this.roles.findOne({ where: { code: s.roleCode } }))?.id ?? null;
      }
      out.push({
        name: s.name,
        approverType: s.approverType,
        roleId: s.approverType === ApproverType.ROLE ? roleId : null,
        userId: s.approverType === ApproverType.USER ? (s.userId ?? null) : null,
        condition: s.condition ?? null,
      });
    }
    return out;
  }

  /* ---------------- Người duyệt ---------------- */

  private async userOfEmployee(employeeId?: string | null) {
    if (!employeeId) return [];
    const u = await this.users.findOne({ where: { employeeId, isActive: true }, select: { id: true } });
    return u ? [u.id] : [];
  }

  /** Người có quyền cấu hình duyệt: nhận đơn khi không tìm thấy người duyệt theo cấu hình */
  private async fallbackApprovers() {
    const roles = await this.roles
      .createQueryBuilder('r')
      .where(`r.permissions @> '["*"]'::jsonb OR r.permissions @> :p::jsonb`, { p: JSON.stringify([MANAGE]) })
      .getMany();
    if (!roles.length) return [];
    const us = await this.users.find({ where: { roleId: In(roles.map((r) => r.id)), isActive: true }, select: { id: true } });
    return us.map((u) => u.id);
  }

  private async resolve(step: FlowStep, emp: Employee): Promise<string[]> {
    switch (step.approverType) {
      case ApproverType.MANAGER:
        return this.userOfEmployee(emp.managerId);
      case ApproverType.DEPT_HEAD: {
        if (!emp.departmentId) return [];
        const d = await this.departments.findOne({ where: { id: emp.departmentId } });
        return this.userOfEmployee(d?.managerId);
      }
      case ApproverType.ROLE: {
        if (!step.roleId) return [];
        const us = await this.users.find({ where: { roleId: step.roleId, isActive: true }, select: { id: true } });
        return us.map((u) => u.id);
      }
      case ApproverType.USER: {
        if (!step.userId) return [];
        return (await this.users.exists({ where: { id: step.userId, isActive: true } })) ? [step.userId] : [];
      }
    }
  }

  /** Chốt danh sách người duyệt từng bước lúc gửi đơn */
  private async buildSteps(type: string, emp: Employee, requesterId: string, payload: Record<string, unknown>) {
    const def = this.types.get(type)!;
    const flow = await this.flows.findOne({ where: { requestType: type } });
    const steps = flow?.steps?.length ? flow.steps : await this.normalizeSteps(def.defaultSteps);
    const ctx = def.context?.(payload) ?? {};
    const out: RequestStep[] = [];
    for (const s of steps) {
      if (s.condition && !check(s.condition, ctx)) continue;
      let ids = await this.resolve(s, emp);
      let note: string | null = null;
      if (!ids.length) {
        ids = await this.fallbackApprovers();
        note = `Không tìm thấy ${APPROVER_LABEL[s.approverType].toLowerCase()} có tài khoản, chuyển cho người quản lý phê duyệt`;
      }
      // Không tự duyệt đơn của mình
      const others = ids.filter((id) => id !== requesterId);
      if (!others.length) {
        out.push({ name: s.name, approverType: s.approverType, approverIds: [], status: 'SKIPPED', note: 'Bỏ qua vì người duyệt là người gửi đơn' });
        continue;
      }
      out.push({ name: s.name, approverType: s.approverType, approverIds: others, status: 'WAITING', note });
    }
    return out;
  }

  /** Những người đang uỷ quyền cho userId (hôm nay) */
  private async delegatorsOf(userId: string) {
    const d = todayVN();
    const rows = await this.delegations.find({
      where: { toUserId: userId, startDate: LessThanOrEqual(d), endDate: MoreThanOrEqual(d) },
      select: { fromUserId: true },
    });
    return rows.map((r) => r.fromUserId);
  }

  /** Người dùng có được duyệt bước hiện tại không; trả về đang duyệt thay ai */
  private async canAct(userId: string, req: ApprovalRequest): Promise<{ ok: boolean; onBehalfOf: string | null }> {
    if (req.status !== RequestStatus.PENDING) return { ok: false, onBehalfOf: null };
    const step = req.steps[req.currentStep];
    if (!step || step.status !== 'PENDING') return { ok: false, onBehalfOf: null };
    if (step.approverIds.includes(userId)) return { ok: true, onBehalfOf: null };
    const from = (await this.delegatorsOf(userId)).find((id) => step.approverIds.includes(id) && id !== req.requesterId);
    return from && userId !== req.requesterId ? { ok: true, onBehalfOf: from } : { ok: false, onBehalfOf: null };
  }

  /* ---------------- Gửi, duyệt ---------------- */

  private async nextCode() {
    const year = new Date().getFullYear();
    const [{ max }] = await this.ds.query(
      `SELECT COALESCE(MAX(CAST(split_part(code, '-', 3) AS int)), 0) AS max FROM approval_requests WHERE code LIKE $1`,
      [`DX-${year}-%`],
    );
    return `DX-${year}-${String(Number(max) + 1).padStart(4, '0')}`;
  }

  private async log(requestId: string, action: ActionType, actorId: string | null, extra: Partial<ApprovalAction> = {}) {
    await this.actions.save(this.actions.create({ requestId, action, actorId, ...extra }));
  }

  private link(req: ApprovalRequest) {
    return `/requests/${req.id}`;
  }

  private async emailOn(type: string) {
    return (await this.flows.findOne({ where: { requestType: type } }))?.emailNotify ?? true;
  }

  private async requesterName(req: ApprovalRequest) {
    return req.employee?.fullName ?? (await this.employees.findOne({ where: { id: req.employeeId } }))?.fullName ?? 'Nhân viên';
  }

  /**
   * Chuyển sang bước kế tiếp còn hiệu lực. Bước có người vừa duyệt ở bước trước thì tự duyệt luôn.
   * Hết bước thì đơn được duyệt và chạy xử lý của loại đơn.
   */
  private async advance(req: ApprovalRequest, from: number, lastActor: string | null) {
    let i = from;
    while (i < req.steps.length) {
      const s = req.steps[i];
      if (s.status === 'SKIPPED') {
        i++;
        continue;
      }
      if (lastActor && s.approverIds.includes(lastActor)) {
        Object.assign(s, { status: 'APPROVED', actedBy: lastActor, actedAt: new Date().toISOString(), note: 'Tự duyệt vì đã duyệt ở bước trước' });
        await this.log(req.id, ActionType.AUTO, lastActor, { stepIndex: i, comment: s.note });
        i++;
        continue;
      }
      s.status = 'PENDING';
      req.currentStep = i;
      await this.requests.save(req);
      await this.notifications.notify(s.approverIds, {
        type: 'APPROVAL_PENDING',
        title: `${await this.requesterName(req)} gửi ${req.title.toLowerCase()} cần bạn duyệt`,
        body: `${req.code} · ${s.name}`,
        link: this.link(req),
        email: await this.emailOn(req.type),
      });
      // Người được uỷ quyền cũng nhận thông báo
      const d = todayVN();
      const dels = await this.delegations.find({
        where: { fromUserId: In(s.approverIds), startDate: LessThanOrEqual(d), endDate: MoreThanOrEqual(d) },
      });
      if (dels.length) {
        await this.notifications.notify(
          dels.map((x) => x.toUserId).filter((id) => id !== req.requesterId),
          { type: 'APPROVAL_PENDING', title: `Đơn ${req.code} cần duyệt thay theo uỷ quyền`, body: req.title, link: this.link(req) },
        );
      }
      return;
    }
    // Hết bước: duyệt xong
    req.currentStep = req.steps.length;
    req.status = RequestStatus.APPROVED;
    req.completedAt = new Date();
    const def = this.types.get(req.type);
    if (def?.onApproved) await def.onApproved(req, lastActor);
    await this.requests.save(req);
    await this.notifications.notify([req.requesterId], {
      type: 'APPROVAL_RESULT',
      title: `${req.title} ${req.code} đã được duyệt`,
      link: this.link(req),
      email: await this.emailOn(req.type),
    });
  }

  /** Báo cho loại đơn biết trạng thái vừa đổi */
  private async changed(id: string) {
    const req = await this.requests.findOne({ where: { id } });
    const def = req && this.types.get(req.type);
    if (req && def?.onStatusChange) await def.onStatusChange(req);
  }

  async submit(user: JwtUser, type: string, payload: Record<string, unknown>, note?: string | null) {
    const def = this.types.get(type);
    if (!def) throw new BadRequestException('Loại đơn không tồn tại');
    if (!user.employeeId) throw new BadRequestException('Tài khoản chưa gắn với hồ sơ nhân viên nên không gửi đơn được');
    const emp = await this.employees.findOne({ where: { id: user.employeeId } });
    if (!emp) throw new BadRequestException('Không tìm thấy hồ sơ nhân viên');
    const prepared = await def.prepare(payload, { employeeId: emp.id, userId: user.sub });
    const steps = await this.buildSteps(type, emp, user.sub, prepared.payload);

    let req!: ApprovalRequest;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        req = await this.requests.save(
          this.requests.create({
            code: await this.nextCode(),
            type,
            title: prepared.title,
            requesterId: user.sub,
            employeeId: emp.id,
            payload: prepared.payload,
            note: note ?? null,
            steps,
            currentStep: 0,
          }),
        );
        break;
      } catch (e) {
        if (attempt === 2 || !String((e as Error).message).includes('duplicate')) throw e;
      }
    }
    req.employee = emp;
    await this.log(req.id, ActionType.SUBMIT, user.sub, { comment: note ?? null });
    for (const [i, s] of steps.entries()) {
      if (s.status === 'SKIPPED') await this.log(req.id, ActionType.AUTO, null, { stepIndex: i, comment: s.note });
    }
    await this.advance(req, 0, null);
    await this.changed(req.id);
    return this.findOne(user, req.id);
  }

  private async load(id: string) {
    const req = await this.requests.findOne({ where: { id }, relations: { employee: { department: true, position: true } } });
    if (!req) throw new NotFoundException('Không tìm thấy đơn');
    return req;
  }

  async approve(user: JwtUser, id: string, comment?: string) {
    const req = await this.load(id);
    const { ok, onBehalfOf } = await this.canAct(user.sub, req);
    if (!ok) throw new ForbiddenException('Bạn không phải người duyệt bước hiện tại hoặc đơn đã được xử lý');
    const i = req.currentStep;
    Object.assign(req.steps[i], { status: 'APPROVED', actedBy: user.sub, onBehalfOf, actedAt: new Date().toISOString(), comment: comment || null });
    await this.log(req.id, ActionType.APPROVE, user.sub, { stepIndex: i, comment: comment || null, onBehalfOf });
    await this.advance(req, i + 1, user.sub);
    await this.changed(id);
    return this.findOne(user, id);
  }

  async rejectOrReturn(user: JwtUser, id: string, kind: 'REJECT' | 'RETURN', comment?: string) {
    if (!comment?.trim()) throw new BadRequestException(kind === 'REJECT' ? 'Nhập lý do từ chối' : 'Nhập nội dung cần sửa');
    const req = await this.load(id);
    const { ok, onBehalfOf } = await this.canAct(user.sub, req);
    if (!ok) throw new ForbiddenException('Bạn không phải người duyệt bước hiện tại hoặc đơn đã được xử lý');
    const i = req.currentStep;
    const reject = kind === 'REJECT';
    Object.assign(req.steps[i], { status: reject ? 'REJECTED' : 'RETURNED', actedBy: user.sub, onBehalfOf, actedAt: new Date().toISOString(), comment });
    req.status = reject ? RequestStatus.REJECTED : RequestStatus.RETURNED;
    if (reject) req.completedAt = new Date();
    await this.requests.save(req);
    await this.log(req.id, reject ? ActionType.REJECT : ActionType.RETURN, user.sub, { stepIndex: i, comment, onBehalfOf });
    await this.notifications.notify([req.requesterId], {
      type: 'APPROVAL_RESULT',
      title: reject ? `${req.title} ${req.code} bị từ chối` : `${req.title} ${req.code} được trả lại để sửa`,
      body: comment,
      link: this.link(req),
      email: await this.emailOn(req.type),
    });
    await this.changed(id);
    return this.findOne(user, id);
  }

  async bulkApprove(user: JwtUser, ids: string[], comment?: string) {
    const out: { id: string; ok: boolean; error?: string }[] = [];
    for (const id of ids) {
      try {
        await this.approve(user, id, comment);
        out.push({ id, ok: true });
      } catch (e) {
        out.push({ id, ok: false, error: (e as Error).message });
      }
    }
    return { approved: out.filter((x) => x.ok).length, results: out };
  }

  async cancel(user: JwtUser, id: string) {
    const req = await this.load(id);
    if (req.requesterId !== user.sub) throw new ForbiddenException('Chỉ người gửi mới huỷ được đơn');
    if (![RequestStatus.PENDING, RequestStatus.RETURNED].includes(req.status)) throw new BadRequestException('Đơn đã xử lý xong, không huỷ được');
    const pending = req.steps[req.currentStep];
    req.status = RequestStatus.CANCELLED;
    req.completedAt = new Date();
    await this.requests.save(req);
    await this.log(req.id, ActionType.CANCEL, user.sub);
    if (pending?.status === 'PENDING') {
      await this.notifications.notify(pending.approverIds, { type: 'APPROVAL_RESULT', title: `Đơn ${req.code} đã được người gửi huỷ`, link: this.link(req) });
    }
    await this.changed(id);
    return this.findOne(user, id);
  }

  /** Gửi lại đơn bị trả lại: cập nhật nội dung, chạy lại luồng từ đầu */
  async resubmit(user: JwtUser, id: string, payload: Record<string, unknown>, note?: string | null) {
    const req = await this.load(id);
    if (req.requesterId !== user.sub) throw new ForbiddenException('Chỉ người gửi mới sửa được đơn');
    if (req.status !== RequestStatus.RETURNED) throw new BadRequestException('Chỉ gửi lại được đơn đang bị trả lại');
    const def = this.types.get(req.type)!;
    const prepared = await def.prepare(payload, { employeeId: req.employeeId, userId: user.sub });
    Object.assign(req, {
      payload: prepared.payload,
      title: prepared.title,
      note: note === undefined ? req.note : note,
      status: RequestStatus.PENDING,
      steps: await this.buildSteps(req.type, req.employee!, user.sub, prepared.payload),
      currentStep: 0,
      completedAt: null,
    });
    await this.log(req.id, ActionType.RESUBMIT, user.sub, { comment: note ?? null });
    await this.advance(req, 0, null);
    await this.changed(id);
    return this.findOne(user, id);
  }

  /* ---------------- Xem ---------------- */

  private baseQuery() {
    return this.requests
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.employee', 'e')
      .leftJoinAndSelect('e.department', 'd')
      .leftJoinAndSelect('e.position', 'p');
  }

  private async page(qb: ReturnType<ApprovalsService['baseQuery']>, q: QueryRequestsDto) {
    if (q.status) qb.andWhere('r.status = :status', { status: q.status });
    if (q.type) qb.andWhere('r.type = :type', { type: q.type });
    if (q.search?.trim()) {
      qb.andWhere(
        new Brackets((w) =>
          w
            .where('r.code ILIKE :k', { k: `%${q.search!.trim()}%` })
            .orWhere('e.fullName ILIKE :k')
            .orWhere('e.code ILIKE :k'),
        ),
      );
    }
    const [items, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .skip((q.page - 1) * q.limit)
      .take(q.limit)
      .getManyAndCount();
    return paginate(items.map((r) => this.summary(r)), total, q);
  }

  private summary(r: ApprovalRequest) {
    const s = r.steps[r.currentStep];
    return {
      ...r,
      typeLabel: this.types.get(r.type)?.label ?? r.type,
      currentStepName: r.status === RequestStatus.PENDING ? (s?.name ?? null) : null,
      stepCount: r.steps.filter((x) => x.status !== 'SKIPPED').length,
      stepDone: r.steps.filter((x) => x.status === 'APPROVED').length,
    };
  }

  mine(user: JwtUser, q: QueryRequestsDto) {
    return this.page(this.baseQuery().where('r.requesterId = :u', { u: user.sub }), q);
  }

  /** Đơn đang chờ mình duyệt (kể cả duyệt thay theo uỷ quyền) */
  async pending(user: JwtUser, q: QueryRequestsDto) {
    const ids = [user.sub, ...(await this.delegatorsOf(user.sub))];
    const qb = this.baseQuery()
      .where('r.status = :st', { st: RequestStatus.PENDING })
      .andWhere(`(r.steps -> r."currentStep" -> 'approverIds') ?| ARRAY[:...ids]::text[]`, { ids })
      .andWhere('r.requesterId != :me', { me: user.sub });
    return this.page(qb, { ...q, status: undefined } as QueryRequestsDto);
  }

  async pendingCount(user: JwtUser) {
    const ids = [user.sub, ...(await this.delegatorsOf(user.sub))];
    const count = await this.requests
      .createQueryBuilder('r')
      .where('r.status = :st', { st: RequestStatus.PENDING })
      .andWhere(`(r.steps -> r."currentStep" -> 'approverIds') ?| ARRAY[:...ids]::text[]`, { ids })
      .andWhere('r.requesterId != :me', { me: user.sub })
      .getCount();
    return { count };
  }

  all(q: QueryRequestsDto) {
    return this.page(this.baseQuery(), q);
  }

  async findOne(user: JwtUser, id: string) {
    const req = await this.load(id);
    const involved = req.requesterId === user.sub || req.steps.some((s) => s.approverIds.includes(user.sub) || s.actedBy === user.sub);
    const act = await this.canAct(user.sub, req);
    if (!involved && !act.ok && !hasPermission(user.permissions, MANAGE)) {
      throw new ForbiddenException('Bạn không có quyền xem đơn này');
    }
    const timeline = await this.actions.find({ where: { requestId: id }, relations: { actor: { employee: true } }, order: { createdAt: 'ASC' } });
    // Tên người duyệt cho từng bước
    const uids = [...new Set(req.steps.flatMap((s) => [...s.approverIds, s.actedBy, s.onBehalfOf]).concat(timeline.map((t) => t.onBehalfOf)).filter((x): x is string => !!x))];
    const people = uids.length
      ? await this.users.find({ where: { id: In(uids) }, relations: { employee: true }, select: { id: true, email: true, employee: { id: true, fullName: true, avatarUrl: true } } })
      : [];
    await this.notifications.markLinkRead(user.sub, this.link(req));
    const def = this.types.get(req.type);
    return {
      ...this.summary(req),
      typeLabel: def?.label ?? req.type,
      people: Object.fromEntries(people.map((u) => [u.id, { id: u.id, email: u.email, name: u.employee?.fullName ?? u.email, avatarUrl: u.employee?.avatarUrl ?? null }])),
      timeline: timeline.map((t) => ({
        id: t.id,
        action: t.action,
        stepIndex: t.stepIndex,
        comment: t.comment,
        createdAt: t.createdAt,
        onBehalfOf: t.onBehalfOf,
        actor: t.actor ? { id: t.actor.id, name: t.actor.employee?.fullName ?? t.actor.email, avatarUrl: t.actor.employee?.avatarUrl ?? null } : null,
      })),
      can: {
        approve: act.ok,
        onBehalfOf: act.onBehalfOf,
        cancel: req.requesterId === user.sub && [RequestStatus.PENDING, RequestStatus.RETURNED].includes(req.status),
        resubmit: req.requesterId === user.sub && req.status === RequestStatus.RETURNED,
      },
    };
  }

  /* ---------------- Cấu hình ---------------- */

  async listFlows() {
    const flows = await this.flows.find();
    return this.types.list().map((t) => {
      const f = flows.find((x) => x.requestType === t.type);
      return { ...t, steps: f?.steps ?? [], emailNotify: f?.emailNotify ?? true, updatedAt: f?.updatedAt ?? null };
    });
  }

  async saveFlow(type: string, dto: SaveFlowDto) {
    const def = this.types.get(type);
    if (!def) throw new NotFoundException('Loại đơn không tồn tại');
    const fields = new Set((def.conditionFields ?? []).map((f) => f.key));
    for (const s of dto.steps) {
      if (s.condition && !fields.has(s.condition.field)) throw new BadRequestException(`Điều kiện không hợp lệ ở bước ${s.name}`);
      if (s.approverType === ApproverType.ROLE && !(await this.roles.exists({ where: { id: s.roleId! } }))) {
        throw new BadRequestException(`Vai trò ở bước ${s.name} không tồn tại`);
      }
      if (s.approverType === ApproverType.USER && !(await this.users.exists({ where: { id: s.userId! } }))) {
        throw new BadRequestException(`Người duyệt ở bước ${s.name} không tồn tại`);
      }
    }
    const steps = await this.normalizeSteps(dto.steps as FlowStep[]);
    const flow = (await this.flows.findOne({ where: { requestType: type } })) ?? this.flows.create({ requestType: type });
    flow.steps = steps;
    if (dto.emailNotify !== undefined) flow.emailNotify = dto.emailNotify;
    await this.flows.save(flow);
    return (await this.listFlows()).find((f) => f.type === type);
  }

  /** Danh sách tài khoản đang hoạt động (chọn người duyệt, người được uỷ quyền) */
  async userOptions() {
    const us = await this.users.find({ where: { isActive: true }, relations: { employee: { position: true } }, order: { email: 'ASC' } });
    return us.map((u) => ({
      id: u.id,
      name: u.employee?.fullName ?? u.email,
      email: u.email,
      position: u.employee?.position?.name ?? null,
      avatarUrl: u.employee?.avatarUrl ?? null,
    }));
  }

  /* ---------------- Uỷ quyền ---------------- */

  async listDelegations(user: JwtUser, all: boolean) {
    const qb = this.delegations
      .createQueryBuilder('d')
      .leftJoinAndSelect('d.fromUser', 'fu')
      .leftJoinAndSelect('fu.employee', 'fe')
      .leftJoinAndSelect('d.toUser', 'tu')
      .leftJoinAndSelect('tu.employee', 'te')
      .where('d.endDate >= :d', { d: todayVN() })
      .orderBy('d.startDate', 'ASC');
    if (!all) qb.andWhere('(d.fromUserId = :u OR d.toUserId = :u)', { u: user.sub });
    const rows = await qb.getMany();
    const name = (u?: User) => (u ? { id: u.id, name: u.employee?.fullName ?? u.email, email: u.email } : null);
    return rows.map((d) => ({ id: d.id, startDate: d.startDate, endDate: d.endDate, note: d.note, from: name(d.fromUser), to: name(d.toUser) }));
  }

  async createDelegation(user: JwtUser, dto: DelegationDto) {
    const fromUserId = dto.fromUserId ?? user.sub;
    if (fromUserId !== user.sub && !hasPermission(user.permissions, MANAGE)) throw new ForbiddenException('Chỉ uỷ quyền được cho chính mình');
    if (dto.toUserId === fromUserId) throw new BadRequestException('Không uỷ quyền cho chính mình');
    if (dto.endDate < dto.startDate) throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
    if (!(await this.users.exists({ where: { id: dto.toUserId, isActive: true } }))) throw new BadRequestException('Người được uỷ quyền không tồn tại');
    const overlap = await this.delegations
      .createQueryBuilder('d')
      .where('d.fromUserId = :f', { f: fromUserId })
      .andWhere('d.startDate <= :e AND d.endDate >= :s', { s: dto.startDate, e: dto.endDate })
      .getExists();
    if (overlap) throw new BadRequestException('Đã có uỷ quyền khác trùng khoảng ngày này');
    const d = await this.delegations.save(this.delegations.create({ ...dto, fromUserId, note: dto.note ?? null }));
    await this.notifications.notify([dto.toUserId], {
      type: 'DELEGATION',
      title: 'Bạn được uỷ quyền duyệt đơn',
      body: `Từ ${dto.startDate.split('-').reverse().join('/')} đến ${dto.endDate.split('-').reverse().join('/')}`,
      link: '/approvals',
    });
    return d;
  }

  async removeDelegation(user: JwtUser, id: string) {
    const d = await this.delegations.findOne({ where: { id } });
    if (!d) throw new NotFoundException('Không tìm thấy uỷ quyền');
    if (d.fromUserId !== user.sub && !hasPermission(user.permissions, MANAGE)) throw new ForbiddenException('Không xoá được uỷ quyền của người khác');
    await this.delegations.delete(id);
    return { message: 'Đã xoá uỷ quyền' };
  }
}
