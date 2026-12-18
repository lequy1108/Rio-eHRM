import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Not, Repository } from 'typeorm';
import { AuditService } from '../../common/audit/audit.service';
import type { JwtUser } from '../../common/decorators/current-user.decorator';
import { AuditAction, EmployeeStatus } from '../../common/enums';
import { hasPermission } from '../../common/permissions';
import { ExcelService } from '../../common/shared/excel.service';
import { AttendanceService } from '../attendance/attendance.service';
import { ShiftResolver, ShiftsService } from '../attendance/shifts';
import { addDays, isoWeekday, vnDate } from '../attendance/time';
import { Employee } from '../employees/entities/employee.entity';
import { Holiday } from '../holidays/holiday.entity';
import { SettingsService } from '../settings/settings.service';
import { DayPart, DEFAULT_LEAVE_TYPES, Leave, LeaveAdjustment, LeaveStatus, LeaveType, leaveFraction, leaveSlots } from './leave.entities';

export interface LeaveRange {
  startDate: string;
  endDate: string;
  startPart: DayPart;
  endPart: DayPart;
}

const half = (n: number) => Math.round(n * 2) / 2;
const round1 = (n: number) => Math.round(n * 10) / 10;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

@Injectable()
export class LeaveService implements OnModuleInit {
  constructor(
    @InjectRepository(LeaveType) private readonly types: Repository<LeaveType>,
    @InjectRepository(Leave) private readonly leaves: Repository<Leave>,
    @InjectRepository(LeaveAdjustment) private readonly adjustments: Repository<LeaveAdjustment>,
    @InjectRepository(Employee) private readonly employees: Repository<Employee>,
    @InjectRepository(Holiday) private readonly holidays: Repository<Holiday>,
    private readonly shifts: ShiftsService,
    private readonly attendance: AttendanceService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly excel: ExcelService,
  ) {}

  async onModuleInit() {
    if ((await this.types.count()) === 0) await this.types.save(DEFAULT_LEAVE_TYPES.map((t) => this.types.create(t)));
  }

  // ---------- Loại nghỉ ----------

  listTypes(all = false) {
    return this.types.find({ where: all ? {} : { isActive: true }, order: { sortOrder: 'ASC', name: 'ASC' } });
  }

  async getType(id: string) {
    const t = await this.types.findOne({ where: { id } });
    if (!t) throw new NotFoundException('Không tìm thấy loại nghỉ');
    return t;
  }

  async saveType(id: string | null, body: Partial<LeaveType>) {
    const code = body.code?.trim().toUpperCase();
    if (code !== undefined) {
      if (!/^[A-Z0-9_]{1,20}$/.test(code)) throw new BadRequestException('Mã chỉ gồm chữ in hoa, số, gạch dưới; tối đa 20 ký tự');
      const dup = await this.types.findOne({ where: { code, ...(id ? { id: Not(id) } : {}) } });
      if (dup) throw new BadRequestException(`Mã ${code} đã có`);
    }
    const t = id ? await this.getType(id) : this.types.create({ sortOrder: (await this.types.count()) + 1 });
    Object.assign(t, {
      ...body,
      ...(code !== undefined ? { code } : {}),
      name: body.name?.trim() ?? t.name,
      description: body.description === undefined ? t.description : body.description?.trim() || null,
    });
    if (!t.code || !t.name) throw new BadRequestException('Nhập mã và tên loại nghỉ');
    return this.types.save(t);
  }

  async removeType(id: string) {
    const t = await this.getType(id);
    if (await this.leaves.exists({ where: { leaveTypeId: id } })) {
      throw new BadRequestException('Loại nghỉ đã có đơn, chỉ ngừng dùng được, không xoá được');
    }
    await this.types.remove(t);
  }

  // ---------- Đếm ngày ----------

  private async holidaySet(from: string, to: string) {
    const rows = await this.holidays.createQueryBuilder('h').where('h.date BETWEEN :from AND :to', { from, to }).getMany();
    return new Set(rows.map((h) => h.date));
  }

  /** Ngày làm việc của nhân viên trong khoảng (theo ca được gán, bỏ ngày nghỉ tuần và ngày lễ) kèm phần nghỉ mỗi ngày */
  async breakdown(emp: Pick<Employee, 'id' | 'departmentId'>, r: LeaveRange, resolver?: ShiftResolver) {
    const res = resolver ?? (await this.shifts.resolver());
    const hol = await this.holidaySet(r.startDate, r.endDate);
    const days: { date: string; fraction: number }[] = [];
    for (let d = r.startDate; d <= r.endDate; d = addDays(d, 1)) {
      const s = res.resolve(emp, d);
      if (!s || !s.workDays.has(isoWeekday(d)) || hol.has(d)) continue;
      const f = leaveFraction(r, d);
      if (f) days.push({ date: d, fraction: f });
    }
    return { days, total: days.reduce((a, x) => a + x.fraction, 0) };
  }

  /** Chuẩn hoá khoảng nghỉ từ dữ liệu người dùng */
  normalize(raw: Partial<LeaveRange>): LeaveRange {
    const startDate = String(raw.startDate ?? '');
    const endDate = String(raw.endDate ?? raw.startDate ?? '');
    if (!DATE.test(startDate) || !DATE.test(endDate)) throw new BadRequestException('Chọn ngày bắt đầu và kết thúc');
    if (endDate < startDate) throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
    if (startDate.slice(0, 4) !== endDate.slice(0, 4)) throw new BadRequestException('Đơn nghỉ qua năm mới cần tách làm hai đơn');
    const parts: DayPart[] = ['FULL', 'AM', 'PM'];
    let startPart = (parts.includes(raw.startPart as DayPart) ? raw.startPart : 'FULL') as DayPart;
    let endPart = (parts.includes(raw.endPart as DayPart) ? raw.endPart : 'FULL') as DayPart;
    if (startDate === endDate) endPart = startPart;
    else {
      if (startPart === 'AM') startPart = 'FULL'; // Ngày đầu chỉ nghỉ cả ngày hoặc buổi chiều
      if (endPart === 'PM') endPart = 'FULL'; // Ngày cuối chỉ nghỉ cả ngày hoặc buổi sáng
    }
    return { startDate, endDate, startPart, endPart };
  }

  // ---------- Quỹ phép ----------

  private async employee(id: string) {
    const e = await this.employees.findOne({ where: { id }, relations: { department: true, position: true } });
    if (!e) throw new NotFoundException('Không tìm thấy nhân viên');
    return e;
  }

  /** Số phép năm được hưởng: phép cơ bản + thâm niên, tính theo tháng làm việc trong năm */
  private async entitlement(emp: Pick<Employee, 'hireDate'>, year: number, today = vnDate(new Date())) {
    const cfg = await this.settings.get('leave');
    const hire = emp.hireDate || `${year}-01-01`;
    const hireYear = Number(hire.slice(0, 4));
    if (hireYear > year) return { base: 0, seniority: 0, entitled: 0, accrued: 0, months: 0 };
    // Thâm niên tính đến cuối năm xét
    const endOfYear = `${year}-12-31`;
    let years = year - hireYear;
    if (hire.slice(5) > endOfYear.slice(5)) years -= 1;
    const seniority = cfg.seniorityYears > 0 ? Math.floor(Math.max(0, years) / cfg.seniorityYears) : 0;
    const full = cfg.baseDays + seniority;
    // Năm vào làm: tính từ tháng vào làm (vào sau ngày 15 thì bắt đầu từ tháng sau)
    let firstMonth = 1;
    if (hireYear === year) firstMonth = Number(hire.slice(5, 7)) + (Number(hire.slice(8, 10)) > 15 ? 1 : 0);
    const months = Math.max(0, 13 - firstMonth);
    const entitled = hireYear === year ? half((full * months) / 12) : full;
    let accrued = entitled;
    if (cfg.accrual === 'MONTHLY') {
      const curYear = Number(today.slice(0, 4));
      const lastMonth = year < curYear ? 12 : year > curYear ? 0 : Number(today.slice(5, 7));
      const worked = Math.max(0, lastMonth - firstMonth + 1);
      accrued = Math.min(entitled, half((full * worked) / 12));
    }
    return { base: cfg.baseDays, seniority, entitled, accrued, months };
  }

  /** Ngày đã dùng / đang chờ theo loại trừ phép trong năm, tách trước và sau hạn dùng phép tồn */
  private async usage(employeeIds: string[], year: number) {
    const cfg = await this.settings.get('leave');
    const expiry = new Date(Date.UTC(year, cfg.carryOverExpireMonth, 0)).toISOString().slice(0, 10);
    const rows = employeeIds.length
      ? await this.leaves
          .createQueryBuilder('l')
          .where('l.employeeId IN (:...ids)', { ids: employeeIds })
          .andWhere('l.startDate BETWEEN :a AND :b', { a: `${year}-01-01`, b: `${year}-12-31` })
          .andWhere('l.status IN (:...st)', { st: ['APPROVED', 'PENDING'] })
          .getMany()
      : [];
    const deducts = new Map((await this.types.find()).map((t) => [t.id, t.deductsBalance]));
    const m = new Map<string, { used: number; pending: number; usedBeforeExpiry: number; byType: Record<string, number> }>();
    for (const id of employeeIds) m.set(id, { used: 0, pending: 0, usedBeforeExpiry: 0, byType: {} });
    for (const l of rows) {
      const u = m.get(l.employeeId)!;
      if (l.status === 'APPROVED') u.byType[l.leaveTypeId] = (u.byType[l.leaveTypeId] ?? 0) + l.days;
      if (!deducts.get(l.leaveTypeId)) continue;
      if (l.status === 'PENDING') u.pending += l.days;
      else {
        u.used += l.days;
        if (l.startDate <= expiry) u.usedBeforeExpiry += l.days;
      }
    }
    return { map: m, expiry };
  }

  private async adjustedSum(employeeIds: string[], year: number) {
    const rows = employeeIds.length
      ? await this.adjustments
          .createQueryBuilder('a')
          .select('a.employeeId', 'employeeId')
          .addSelect('SUM(a.days)', 'sum')
          .where('a.employeeId IN (:...ids)', { ids: employeeIds })
          .andWhere('a.year = :year', { year })
          .groupBy('a.employeeId')
          .getRawMany<{ employeeId: string; sum: string }>()
      : [];
    return new Map(rows.map((r) => [r.employeeId, Number(r.sum)]));
  }

  /** Quỹ phép của nhiều nhân viên trong một năm. depth giới hạn số năm lùi lại khi tính phép tồn */
  async balances(emps: Pick<Employee, 'id' | 'hireDate'>[], year: number, depth = 2): Promise<Map<string, Balance>> {
    const cfg = await this.settings.get('leave');
    const today = vnDate(new Date());
    const ids = emps.map((e) => e.id);
    const [{ map: use, expiry }, adj, prev] = await Promise.all([
      this.usage(ids, year),
      this.adjustedSum(ids, year),
      depth > 0 && cfg.carryOverMax > 0
        ? this.balances(
            emps.filter((e) => !e.hireDate || Number(e.hireDate.slice(0, 4)) < year),
            year - 1,
            depth - 1,
          )
        : Promise.resolve(new Map<string, Balance>()),
    ]);
    const out = new Map<string, Balance>();
    for (const e of emps) {
      const ent = await this.entitlement(e, year, today);
      const u = use.get(e.id)!;
      const p = prev.get(e.id);
      const carried = p ? Math.min(cfg.carryOverMax, Math.max(0, p.yearEndRemaining)) : 0;
      const carryUsed = Math.min(carried, u.usedBeforeExpiry);
      const expired = today > expiry || Number(today.slice(0, 4)) > year;
      const carryLost = expired ? carried - carryUsed : 0;
      const adjusted = adj.get(e.id) ?? 0;
      const remaining = round1(ent.accrued + carried - carryLost + adjusted - u.used);
      out.set(e.id, {
        year,
        base: ent.base,
        seniority: ent.seniority,
        entitled: ent.entitled,
        accrued: ent.accrued,
        carried,
        carryExpiry: expiry,
        carryUsed,
        carryLost,
        adjusted,
        used: round1(u.used),
        pending: round1(u.pending),
        remaining,
        available: round1(remaining - u.pending),
        // Phần còn lại cuối năm dùng để chuyển sang năm sau: phép tồn đã hết hạn không được chuyển tiếp
        yearEndRemaining: round1(ent.entitled + carryUsed + adjusted - u.used),
        byType: u.byType,
      });
    }
    return out;
  }

  async balanceOf(employeeId: string, year: number) {
    const e = await this.employee(employeeId);
    return (await this.balances([e], year)).get(e.id)!;
  }

  // ---------- Kiểm tra khi tạo đơn ----------

  /** Tính số ngày + kiểm tra trùng lịch, quá số ngày, quá phép. Dùng cho cả xem trước và gửi đơn */
  async check(employeeId: string, raw: Record<string, unknown>, opts: { strict: boolean }) {
    const type = await this.getType(String(raw.leaveTypeId ?? ''));
    if (!type.isActive) throw new BadRequestException('Loại nghỉ này đã ngừng dùng');
    const range = this.normalize(raw as Partial<LeaveRange>);
    const emp = await this.employee(employeeId);
    const { days, total } = await this.breakdown(emp, range);
    const year = Number(range.startDate.slice(0, 4));
    const balance = (await this.balances([emp], year)).get(emp.id)!;
    const cfg = await this.settings.get('leave');
    const problems: string[] = [];
    if (!total) problems.push('Khoảng đã chọn không có ngày làm việc nào');
    if (type.maxDays && total > type.maxDays) problems.push(`${type.name} tối đa ${type.maxDays} ngày mỗi lần`);
    if (type.deductsBalance && !cfg.allowNegative && total > balance.available) {
      problems.push(`Không đủ phép: còn ${balance.available} ngày có thể dùng, đơn này ${total} ngày`);
    }
    const overlap = await this.leaves
      .createQueryBuilder('l')
      .where('l.employeeId = :id', { id: employeeId })
      .andWhere("l.status IN ('PENDING','APPROVED')")
      .andWhere('l.startDate <= :end AND l.endDate >= :start', { start: range.startDate, end: range.endDate })
      .getMany();
    const clash = overlap.filter((l) => days.some((d) => leaveSlots(l, d.date).some((x) => leaveSlots(range, d.date).includes(x))));
    if (clash.length) problems.push(`Trùng với đơn ${clash.map((l) => l.code).join(', ')}`);
    if (opts.strict) {
      if (problems.length) throw new BadRequestException(problems[0]);
      await this.attendance.assertOpen(range.startDate);
      await this.attendance.assertOpen(range.endDate);
    }
    return { type, range, days, total, balance, problems };
  }

  // ---------- Đồng bộ với đơn duyệt ----------

  async sync(req: { id: string; code: string; employeeId: string; status: string; payload: Record<string, unknown> }) {
    const p = req.payload as Record<string, unknown> & LeaveRange & { leaveTypeId: string; days: number; reason?: string };
    let row = await this.leaves.findOne({ where: { requestId: req.id } });
    const before = row?.status;
    row ??= this.leaves.create({ requestId: req.id });
    Object.assign(row, {
      code: req.code,
      employeeId: req.employeeId,
      leaveTypeId: p.leaveTypeId,
      startDate: p.startDate,
      endDate: p.endDate,
      startPart: p.startPart,
      endPart: p.endPart,
      days: Number(p.days) || 0,
      reason: p.reason ?? null,
      status: req.status as LeaveStatus,
    });
    await this.leaves.save(row);
    if (before !== row.status && (before === 'APPROVED' || row.status === 'APPROVED')) {
      const t = await this.types.findOne({ where: { id: row.leaveTypeId } });
      await this.audit.log({
        entityType: 'Leave',
        entityId: row.id,
        action: row.status === 'APPROVED' ? AuditAction.CREATE : AuditAction.DELETE,
        after: row.status === 'APPROVED' ? { code: row.code, type: t?.name, from: row.startDate, to: row.endDate, days: row.days } : undefined,
        parentType: 'Employee',
        parentId: row.employeeId,
        label: `${row.status === 'APPROVED' ? 'Duyệt' : 'Huỷ'} nghỉ ${t?.name ?? ''} ${row.days} ngày (${row.code})`,
      });
    }
  }

  /** HR huỷ một ngày nghỉ đã duyệt (vd nhân viên đi làm lại sớm) */
  async cancelApproved(id: string) {
    const row = await this.leaves.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Không tìm thấy đơn nghỉ');
    if (row.status !== 'APPROVED') throw new BadRequestException('Chỉ huỷ được đơn đã duyệt');
    await this.attendance.assertOpen(row.startDate);
    await this.attendance.assertOpen(row.endDate);
    row.status = 'CANCELLED';
    await this.leaves.save(row);
    await this.audit.log({
      entityType: 'Leave',
      entityId: row.id,
      action: AuditAction.DELETE,
      parentType: 'Employee',
      parentId: row.employeeId,
      label: `Huỷ nghỉ đã duyệt ${row.code}`,
    });
    return row;
  }

  // ---------- Danh sách ----------

  async mine(user: JwtUser, year: number) {
    if (!user.employeeId) throw new BadRequestException('Tài khoản chưa gắn với hồ sơ nhân viên');
    const balance = await this.balanceOf(user.employeeId, year);
    const list = await this.leaves
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.leaveType', 't')
      .where('l.employeeId = :id', { id: user.employeeId })
      .andWhere('l.startDate BETWEEN :a AND :b', { a: `${year}-01-01`, b: `${year}-12-31` })
      .orderBy('l.startDate', 'DESC')
      .getMany();
    return { balance, items: list };
  }

  /** Lịch nghỉ: ai nghỉ ngày nào trong tháng */
  async calendar(user: JwtUser, q: { month: string; departmentId?: string }) {
    const [y, m] = q.month.split('-').map(Number);
    const first = `${q.month}-01`;
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const seeAll = hasPermission(user.permissions, 'leave.manage') || hasPermission(user.permissions, 'attendance.view');
    const qb = this.leaves
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.leaveType', 't')
      .innerJoinAndSelect('l.employee', 'e')
      .leftJoinAndSelect('e.department', 'd')
      .where("l.status IN ('PENDING','APPROVED')")
      .andWhere('l.startDate <= :last AND l.endDate >= :first', { first, last });
    let scope: string | null = q.departmentId ?? null;
    if (!seeAll) {
      // Nhân viên chỉ xem người cùng phòng ban và người mình quản lý
      const me = user.employeeId ? await this.employees.findOne({ where: { id: user.employeeId } }) : null;
      if (!me) return { items: [], scope: 'NONE' };
      qb.andWhere(new Brackets((w) => (me.departmentId ? w.where('e.departmentId = :md', { md: me.departmentId }) : w.where('1=0')).orWhere('e.managerId = :me', { me: me.id }).orWhere('e.id = :me')));
      scope = 'TEAM';
    } else if (q.departmentId) qb.andWhere('e.departmentId = :dep', { dep: q.departmentId });
    const rows = await qb.orderBy('l.startDate', 'ASC').getMany();
    const resolver = await this.shifts.resolver();
    const dates = await Promise.all(rows.map((l) => this.breakdown(l.employee!, l, resolver)));
    return {
      scope: seeAll ? (scope ? 'DEPARTMENT' : 'ALL') : 'TEAM',
      items: rows.map((l, i) => ({
        id: l.id,
        /** Ngày làm việc thực sự nghỉ (bỏ ngày nghỉ tuần, ngày lễ) */
        dates: dates[i].days,
        requestId: l.requestId,
        code: l.code,
        status: l.status,
        startDate: l.startDate,
        endDate: l.endDate,
        startPart: l.startPart,
        endPart: l.endPart,
        days: l.days,
        // Lý do chỉ hiện với người quản lý nghỉ phép
        reason: seeAll ? l.reason : null,
        type: l.leaveType ? { code: l.leaveType.code, name: l.leaveType.name, color: l.leaveType.color } : null,
        employee: { id: l.employee!.id, code: l.employee!.code, fullName: l.employee!.fullName, avatarUrl: l.employee!.avatarUrl ?? null, department: l.employee!.department?.name ?? null },
      })),
    };
  }

  private employeeQuery(q: { year: number; departmentId?: string; search?: string }) {
    const qb = this.employees
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.department', 'd')
      .leftJoinAndSelect('e.position', 'p')
      .where('(e.hireDate IS NULL OR e.hireDate <= :end)', { end: `${q.year}-12-31` })
      .andWhere(
        new Brackets((w) =>
          w
            .where('e.status != :resigned', { resigned: EmployeeStatus.RESIGNED })
            .orWhere('EXISTS (SELECT 1 FROM leaves l WHERE l."employeeId" = e.id AND l."startDate" BETWEEN :a AND :b)', { a: `${q.year}-01-01`, b: `${q.year}-12-31` }),
        ),
      );
    if (q.departmentId) qb.andWhere('e.departmentId = :dep', { dep: q.departmentId });
    if (q.search?.trim()) {
      const k = `%${q.search.trim()}%`;
      qb.andWhere(new Brackets((w) => w.where('e.fullName ILIKE :k', { k }).orWhere('e.code ILIKE :k').orWhere('e.email ILIKE :k')));
    }
    return qb.orderBy('e.code', 'ASC');
  }

  async list(q: { year: number; departmentId?: string; search?: string; page: number; limit: number }) {
    const [emps, total] = await this.employeeQuery(q).skip((q.page - 1) * q.limit).take(q.limit).getManyAndCount();
    const b = await this.balances(emps, q.year);
    return {
      items: emps.map((e) => ({
        employee: { id: e.id, code: e.code, fullName: e.fullName, avatarUrl: e.avatarUrl ?? null, hireDate: e.hireDate, department: e.department?.name ?? null, position: e.position?.name ?? null },
        balance: b.get(e.id)!,
      })),
      meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
    };
  }

  async detail(user: JwtUser, employeeId: string, year: number) {
    if (employeeId !== user.employeeId && !hasPermission(user.permissions, 'leave.manage')) throw new ForbiddenException('Không có quyền xem quỹ phép người khác');
    const e = await this.employee(employeeId);
    const [balance, adjustments, items] = await Promise.all([
      this.balanceOf(employeeId, year),
      this.adjustments.find({ where: { employeeId, year }, order: { createdAt: 'DESC' } }),
      this.leaves
        .createQueryBuilder('l')
        .leftJoinAndSelect('l.leaveType', 't')
        .where('l.employeeId = :id', { id: employeeId })
        .andWhere('l.startDate BETWEEN :a AND :b', { a: `${year}-01-01`, b: `${year}-12-31` })
        .orderBy('l.startDate', 'DESC')
        .getMany(),
    ]);
    return {
      employee: { id: e.id, code: e.code, fullName: e.fullName, avatarUrl: e.avatarUrl ?? null, hireDate: e.hireDate, department: e.department?.name ?? null },
      balance,
      adjustments,
      items,
    };
  }

  async adjust(user: JwtUser, body: { employeeId: string; year: number; days: number; reason: string }) {
    const e = await this.employee(body.employeeId);
    if (!body.days) throw new BadRequestException('Nhập số ngày cộng hoặc trừ');
    if (Math.round(body.days * 2) !== body.days * 2) throw new BadRequestException('Số ngày theo bước 0,5');
    const row = await this.adjustments.save(
      this.adjustments.create({ employeeId: e.id, year: body.year, days: body.days, reason: body.reason.trim(), createdBy: user.sub }),
    );
    await this.audit.log({
      entityType: 'LeaveAdjustment',
      entityId: row.id,
      action: AuditAction.CREATE,
      after: { year: row.year, days: row.days, reason: row.reason },
      parentType: 'Employee',
      parentId: e.id,
      label: `${row.days > 0 ? 'Cộng' : 'Trừ'} ${String(Math.abs(row.days)).replace('.', ',')} ngày phép năm ${row.year}: ${row.reason}`,
    });
    return row;
  }

  async removeAdjustment(id: string) {
    const row = await this.adjustments.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Không tìm thấy điều chỉnh');
    await this.adjustments.remove(row);
    await this.audit.log({
      entityType: 'LeaveAdjustment',
      entityId: id,
      action: AuditAction.DELETE,
      before: { year: row.year, days: row.days, reason: row.reason },
      parentType: 'Employee',
      parentId: row.employeeId,
      label: `Xoá điều chỉnh phép năm ${row.year} (${row.days} ngày)`,
    });
  }

  /** Báo cáo sử dụng phép cả năm: quỹ phép + số ngày nghỉ theo từng loại */
  async export(q: { year: number; departmentId?: string; search?: string }) {
    const emps = await this.employeeQuery(q).getMany();
    const [b, types] = await Promise.all([this.balances(emps, q.year), this.listTypes(true)]);
    const rows = emps.map((e) => ({ e, b: b.get(e.id)! }));
    type Row = (typeof rows)[number];
    const columns = [
      { header: 'Mã NV', key: 'code', width: 10, value: (r: Row) => r.e.code },
      { header: 'Họ tên', key: 'name', width: 26, value: (r: Row) => r.e.fullName },
      { header: 'Phòng ban', key: 'dep', width: 20, value: (r: Row) => r.e.department?.name ?? '' },
      { header: 'Ngày vào làm', key: 'hire', width: 13, value: (r: Row) => (r.e.hireDate ? r.e.hireDate.split('-').reverse().join('/') : '') },
      { header: 'Phép năm', key: 'ent', width: 10, value: (r: Row) => r.b.entitled },
      { header: 'Thâm niên', key: 'sen', width: 10, value: (r: Row) => r.b.seniority },
      { header: 'Phép tồn', key: 'carry', width: 10, value: (r: Row) => r.b.carried },
      { header: 'Tồn hết hạn', key: 'lost', width: 11, value: (r: Row) => r.b.carryLost },
      { header: 'Điều chỉnh', key: 'adj', width: 10, value: (r: Row) => r.b.adjusted },
      { header: 'Đã dùng', key: 'used', width: 10, value: (r: Row) => r.b.used },
      { header: 'Đang chờ', key: 'pend', width: 10, value: (r: Row) => r.b.pending },
      { header: 'Còn lại', key: 'rem', width: 10, value: (r: Row) => r.b.remaining },
      ...types.map((t) => ({ header: t.name, key: `t_${t.code}`, width: 12, value: (r: Row) => r.b.byType[t.id] ?? 0 })),
    ];
    return this.excel.export(`Phép ${q.year}`, columns, rows);
  }
}

export interface Balance {
  year: number;
  base: number;
  seniority: number;
  /** Phép năm được hưởng (đã tính theo tháng nếu vào làm trong năm) */
  entitled: number;
  /** Phần đã có tới hiện tại (bằng entitled nếu cấp cả năm) */
  accrued: number;
  carried: number;
  carryExpiry: string;
  carryUsed: number;
  carryLost: number;
  adjusted: number;
  used: number;
  pending: number;
  remaining: number;
  /** Còn lại trừ đơn đang chờ duyệt: số có thể xin thêm */
  available: number;
  yearEndRemaining: number;
  byType: Record<string, number>;
}
