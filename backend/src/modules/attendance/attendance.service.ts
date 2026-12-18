import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Brackets, In, Repository } from 'typeorm';
import { AuditService } from '../../common/audit/audit.service';
import type { JwtUser } from '../../common/decorators/current-user.decorator';
import { AuditAction, EmployeeStatus } from '../../common/enums';
import { ExcelService } from '../../common/shared/excel.service';
import { Employee } from '../employees/entities/employee.entity';
import { Holiday } from '../holidays/holiday.entity';
import { SettingsService } from '../settings/settings.service';
import { Leave, leaveFraction } from '../leave/leave.entities';
import { AttendanceDay, AttendanceLog, AttendancePeriod, PunchSource, Shift } from './attendance.entities';
import { ShiftResolver, ShiftsService } from './shifts';
import { addDays, at, ipAllowed, isoWeekday, minutes, monthDays, vnDate, vnTime } from './time';

export type DayStatus =
  | 'ON_TIME' // Đủ công
  | 'LATE' // Đi muộn
  | 'EARLY' // Về sớm
  | 'LATE_EARLY' // Đi muộn và về sớm
  | 'WORKING' // Đang làm (hôm nay, đã vào chưa ra)
  | 'NOT_YET' // Hôm nay, chưa tới giờ / chưa chấm
  | 'MISSING_IN' // Thiếu giờ vào
  | 'MISSING_OUT' // Quên chấm ra
  | 'ABSENT' // Vắng không chấm
  | 'HOLIDAY' // Ngày lễ
  | 'LEAVE' // Nghỉ cả ngày theo đơn đã duyệt
  | 'HALF_LEAVE' // Nghỉ nửa ngày theo đơn đã duyệt
  | 'OFF' // Ngày nghỉ theo lịch
  | 'NO_SHIFT' // Chưa được gán ca
  | 'FUTURE'; // Chưa tới

export interface DayResult {
  date: string;
  status: DayStatus;
  shift: { id: string; code: string; name: string; startTime: string; endTime: string; color: string } | null;
  checkIn: string | null; // HH:mm
  checkOut: string | null;
  lateMinutes: number;
  earlyMinutes: number;
  workedMinutes: number;
  workValue: number;
  /** Công tối đa của ngày (để tính tỉ lệ) */
  standardValue: number;
  holiday: string | null;
  /** Đơn nghỉ đã duyệt phủ ngày này */
  leave: { code: string; name: string; fraction: number; paid: boolean } | null;
  manual: boolean;
  note: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const overlap = (a1: Date, a2: Date, b1: Date, b2: Date) => Math.max(0, Math.min(a2.getTime(), b2.getTime()) - Math.max(a1.getTime(), b1.getTime())) / 60_000;

/** Khung giờ thực của ca vào một ngày (xử lý ca qua đêm) */
export function shiftWindow(s: Shift, date: string) {
  const start = at(date, s.startTime);
  const end = at(s.endTime <= s.startTime ? addDays(date, 1) : date, s.endTime);
  let b1: Date | null = null;
  let b2: Date | null = null;
  if (s.breakStart && s.breakEnd) {
    b1 = at(s.breakStart < s.startTime ? addDays(date, 1) : date, s.breakStart);
    b2 = at(s.breakEnd < s.startTime ? addDays(date, 1) : date, s.breakEnd);
  }
  const brk = b1 && b2 ? overlap(start, end, b1, b2) : 0;
  return { start, end, b1, b2, required: minutes(start, end) - brk };
}

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(AttendanceLog) private readonly logs: Repository<AttendanceLog>,
    @InjectRepository(AttendanceDay) private readonly days: Repository<AttendanceDay>,
    @InjectRepository(AttendancePeriod) private readonly periods: Repository<AttendancePeriod>,
    @InjectRepository(Employee) private readonly employees: Repository<Employee>,
    @InjectRepository(Holiday) private readonly holidays: Repository<Holiday>,
    @InjectRepository(Leave) private readonly leaves: Repository<Leave>,
    private readonly shifts: ShiftsService,
    private readonly settings: SettingsService,
    private readonly excel: ExcelService,
    private readonly audit: AuditService,
  ) {}

  /* ---------------- Tính công một ngày ---------------- */

  evaluate(
    date: string,
    r: ReturnType<ShiftResolver['resolve']>,
    day: AttendanceDay | undefined,
    holiday: Holiday | undefined,
    now = new Date(),
    leave?: DayResult['leave'],
  ): DayResult {
    const res = this.evaluateBase(date, r, day, holiday, now);
    if (!leave || !r || !['ON_TIME', 'LATE', 'EARLY', 'LATE_EARLY', 'WORKING', 'NOT_YET', 'MISSING_IN', 'MISSING_OUT', 'ABSENT', 'FUTURE'].includes(res.status)) {
      return res;
    }
    // Ngày làm việc có đơn nghỉ đã duyệt
    res.leave = leave;
    const std = r.shift.workValue;
    res.standardValue = std;
    const leaveValue = leave.paid ? round2(std * leave.fraction) : 0;
    if (day?.manualWorkValue != null) {
      res.status = leave.fraction >= 1 ? 'LEAVE' : 'HALF_LEAVE';
      return res;
    }
    if (leave.fraction >= 1) {
      Object.assign(res, { status: 'LEAVE', workValue: leaveValue, lateMinutes: 0, earlyMinutes: 0 });
    } else {
      // Nửa ngày nghỉ, nửa ngày làm: không tính muộn/sớm, công = phần làm + phần nghỉ có lương
      const worked = res.status === 'FUTURE' || res.status === 'NOT_YET' ? 0 : res.workValue;
      Object.assign(res, { status: 'HALF_LEAVE', workValue: round2(Math.min(std, worked + leaveValue)), lateMinutes: 0, earlyMinutes: 0 });
    }
    return res;
  }

  private evaluateBase(date: string, r: ReturnType<ShiftResolver['resolve']>, day: AttendanceDay | undefined, holiday: Holiday | undefined, now = new Date()): DayResult {
    const today = vnDate(now);
    const base: DayResult = {
      date,
      status: 'NO_SHIFT',
      shift: r ? { id: r.shift.id, code: r.shift.code, name: r.shift.name, startTime: r.shift.startTime, endTime: r.shift.endTime, color: r.shift.color } : null,
      checkIn: day?.checkIn ? vnTime(day.checkIn) : null,
      checkOut: day?.checkOut ? vnTime(day.checkOut) : null,
      lateMinutes: 0,
      earlyMinutes: 0,
      workedMinutes: 0,
      workValue: 0,
      standardValue: 0,
      holiday: holiday?.name ?? null,
      leave: null,
      manual: !!day?.manual,
      note: day?.note ?? null,
    };
    const isWorkday = !!r && r.workDays.has(isoWeekday(date));
    if (holiday) base.status = 'HOLIDAY';
    else if (!r) base.status = 'NO_SHIFT';
    else if (!isWorkday) base.status = 'OFF';
    if (base.status !== 'NO_SHIFT' || !r) {
      if (day?.manualWorkValue != null) base.workValue = day.manualWorkValue;
      if (holiday || !isWorkday || !r) return base;
    }
    // Ngày làm việc có ca
    const s = r.shift;
    const w = shiftWindow(s, date);
    base.standardValue = s.workValue;
    const inT = day?.checkIn ?? null;
    const outT = day?.checkOut ?? null;
    if (date > today) {
      base.status = 'FUTURE';
      return base;
    }
    if (!inT && !outT) {
      base.status = date === today && now < w.end ? 'NOT_YET' : 'ABSENT';
    } else if (inT && !outT) {
      base.status = date === today && now < new Date(w.end.getTime() + 4 * 3_600_000) ? 'WORKING' : 'MISSING_OUT';
    } else if (!inT && outT) {
      base.status = 'MISSING_IN';
    } else {
      let late = Math.max(0, minutes(w.start, inT!));
      let early = Math.max(0, minutes(outT!, w.end));
      if (late <= s.lateGrace) late = 0;
      if (early <= s.earlyGrace) early = 0;
      const effIn = late === 0 && inT! > w.start ? w.start : inT!;
      const effOut = early === 0 && outT! < w.end ? w.end : outT!;
      let worked = overlap(effIn, effOut, w.start, w.end);
      if (w.b1 && w.b2) worked -= overlap(effIn, effOut, w.b1, w.b2);
      base.lateMinutes = late;
      base.earlyMinutes = early;
      base.workedMinutes = Math.max(0, Math.round(worked));
      base.workValue = round2(s.workValue * Math.min(1, Math.max(0, worked / Math.max(w.required, 1))));
      base.status = late && early ? 'LATE_EARLY' : late ? 'LATE' : early ? 'EARLY' : 'ON_TIME';
    }
    if (day?.manualWorkValue != null) base.workValue = day.manualWorkValue;
    return base;
  }

  /** Tổng hợp một tháng */
  summarize(list: DayResult[]) {
    const s = { workValue: 0, standard: 0, lateCount: 0, lateMinutes: 0, earlyCount: 0, earlyMinutes: 0, missing: 0, absent: 0, holidays: 0, paidLeave: 0, unpaidLeave: 0 };
    for (const d of list) {
      s.workValue += d.workValue;
      if (['ON_TIME', 'LATE', 'EARLY', 'LATE_EARLY', 'MISSING_IN', 'MISSING_OUT', 'ABSENT', 'WORKING', 'NOT_YET', 'LEAVE', 'HALF_LEAVE'].includes(d.status)) s.standard += d.standardValue;
      if (d.leave) {
        if (d.leave.paid) s.paidLeave += d.leave.fraction;
        else s.unpaidLeave += d.leave.fraction;
      }
      if (d.lateMinutes) (s.lateCount++, (s.lateMinutes += d.lateMinutes));
      if (d.earlyMinutes) (s.earlyCount++, (s.earlyMinutes += d.earlyMinutes));
      if (d.status === 'MISSING_IN' || d.status === 'MISSING_OUT') s.missing++;
      if (d.status === 'ABSENT') s.absent++;
      if (d.status === 'HOLIDAY') s.holidays++;
    }
    s.workValue = round2(s.workValue);
    s.standard = round2(s.standard);
    const max = this.settings.get('attendance').maxLatePerMonth;
    return { ...s, overLateLimit: max > 0 && s.lateCount > max };
  }

  /** Đơn nghỉ đã duyệt theo nhân viên + ngày trong khoảng */
  private async leaveMap(employeeIds: string[], from: string, to: string) {
    const m = new Map<string, DayResult['leave']>();
    if (!employeeIds.length) return m;
    const rows = await this.leaves
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.leaveType', 't')
      .where('l.employeeId IN (:...ids)', { ids: employeeIds })
      .andWhere("l.status = 'APPROVED'")
      .andWhere('l.startDate <= :to AND l.endDate >= :from', { from, to })
      .getMany();
    for (const l of rows) {
      for (let d = l.startDate < from ? from : l.startDate; d <= l.endDate && d <= to; d = addDays(d, 1)) {
        const f = leaveFraction(l, d);
        if (!f) continue;
        const key = `${l.employeeId}:${d}`;
        const cur = m.get(key);
        m.set(key, {
          code: l.leaveType?.code ?? '',
          name: cur ? `${cur.name}, ${l.leaveType?.name}` : (l.leaveType?.name ?? 'Nghỉ'),
          fraction: Math.min(1, (cur?.fraction ?? 0) + f),
          paid: cur ? cur.paid && !!l.leaveType?.paid : !!l.leaveType?.paid,
        });
      }
    }
    return m;
  }

  private async holidayMap(from: string, to: string) {
    const rows = await this.holidays.find({ where: { date: Between(from, to) } });
    return new Map(rows.map((h) => [h.date, h]));
  }

  /* ---------------- Chốt công ---------------- */

  async isLocked(date: string) {
    return this.periods.exists({ where: { month: date.slice(0, 7) } });
  }

  async assertOpen(date: string) {
    if (await this.isLocked(date)) throw new BadRequestException(`Tháng ${date.slice(5, 7)}/${date.slice(0, 4)} đã chốt công, không sửa được nữa`);
  }

  async listPeriods(year: number) {
    return this.periods.find({ where: { month: Between(`${year}-01`, `${year}-12`) }, order: { month: 'ASC' } });
  }

  async lock(month: string, userId: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Tháng không hợp lệ');
    if (month > vnDate(new Date()).slice(0, 7)) throw new BadRequestException('Không chốt công tháng chưa tới');
    if (await this.periods.exists({ where: { month } })) return { message: 'Tháng đã chốt từ trước' };
    await this.periods.save(this.periods.create({ month, lockedBy: userId }));
    await this.audit.log({ entityType: 'AttendancePeriod', entityId: month, action: AuditAction.CREATE, label: `Chốt công tháng ${month}` });
    return { message: `Đã chốt công tháng ${month.slice(5)}/${month.slice(0, 4)}` };
  }

  async unlock(month: string) {
    await this.periods.delete({ month });
    await this.audit.log({ entityType: 'AttendancePeriod', entityId: month, action: AuditAction.DELETE, label: `Mở chốt công tháng ${month}` });
    return { message: `Đã mở chốt tháng ${month.slice(5)}/${month.slice(0, 4)}` };
  }

  /* ---------------- Chấm công ---------------- */

  /** Gộp log thành giờ vào (sớm nhất) và giờ ra (muộn nhất); giữ nguyên nếu ngày đã sửa tay */
  private async rebuild(employeeId: string, workDate: string) {
    const existing = await this.days.findOne({ where: { employeeId, workDate } });
    if (existing?.manual) return existing;
    const list = await this.logs.find({ where: { employeeId, workDate, voided: false }, order: { time: 'ASC' } });
    const day = existing ?? this.days.create({ employeeId, workDate, manual: false });
    day.checkIn = list[0]?.time ?? null;
    day.checkOut = list.length > 1 ? list[list.length - 1].time : null;
    return this.days.save(day);
  }

  /** Ngày công của một lần chấm: ca qua đêm hôm trước còn chưa xong thì tính cho hôm trước */
  private workDateFor(emp: Employee, now: Date, resolver: ShiftResolver) {
    const today = vnDate(now);
    const y = addDays(today, -1);
    const ry = resolver.resolve(emp, y);
    if (ry && ry.shift.endTime <= ry.shift.startTime && ry.workDays.has(isoWeekday(y))) {
      const w = shiftWindow(ry.shift, y);
      if (now < new Date(w.end.getTime() + 4 * 3_600_000)) return y;
    }
    return today;
  }

  private async myEmployee(user: JwtUser) {
    if (!user.employeeId) throw new BadRequestException('Tài khoản chưa gắn với hồ sơ nhân viên nên không chấm công được');
    const emp = await this.employees.findOne({ where: { id: user.employeeId } });
    if (!emp) throw new NotFoundException('Không tìm thấy hồ sơ nhân viên');
    return emp;
  }

  /** Trạng thái hôm nay cho nút chấm công */
  async today(user: JwtUser, ip: string) {
    const emp = await this.myEmployee(user);
    const now = new Date();
    const resolver = await this.shifts.resolver();
    const date = this.workDateFor(emp, now, resolver);
    const [day, hol, logs, lv] = await Promise.all([
      this.days.findOne({ where: { employeeId: emp.id, workDate: date } }),
      this.holidays.findOne({ where: { date } }),
      this.logs.find({ where: { employeeId: emp.id, workDate: date, voided: false }, order: { time: 'ASC' } }),
      this.leaveMap([emp.id], date, date),
    ]);
    const cfg = this.settings.get('attendance');
    return {
      date,
      now: now.toISOString(),
      day: this.evaluate(date, resolver.resolve(emp, date), day ?? undefined, hol ?? undefined, now, lv.get(`${emp.id}:${date}`)),
      punches: logs.map((l) => ({ time: vnTime(l.time), source: l.source })),
      ip: ip.replace(/^::ffff:/, ''),
      ipAllowed: ipAllowed(ip, cfg.allowedIps),
      locked: await this.isLocked(date),
    };
  }

  async punch(user: JwtUser, ip: string) {
    const emp = await this.myEmployee(user);
    if (emp.status === EmployeeStatus.RESIGNED) throw new ForbiddenException('Nhân viên đã nghỉ việc');
    const cfg = this.settings.get('attendance');
    if (!ipAllowed(ip, cfg.allowedIps)) {
      throw new ForbiddenException(`Chỉ chấm công được ở mạng công ty. Địa chỉ IP của bạn: ${ip.replace(/^::ffff:/, '')}`);
    }
    const now = new Date();
    const resolver = await this.shifts.resolver();
    const date = this.workDateFor(emp, now, resolver);
    await this.assertOpen(date);
    const last = await this.logs.findOne({ where: { employeeId: emp.id, workDate: date, voided: false }, order: { time: 'DESC' } });
    if (last && now.getTime() - last.time.getTime() < 60_000) throw new BadRequestException('Bạn vừa chấm công, thử lại sau một phút');
    const day = await this.days.findOne({ where: { employeeId: emp.id, workDate: date } });
    if (day?.manual) throw new BadRequestException('Ngày này đã được phòng Nhân sự sửa công, không chấm thêm được');
    await this.logs.save(this.logs.create({ employeeId: emp.id, workDate: date, time: now, source: 'WEB', ip: ip.replace(/^::ffff:/, ''), createdBy: user.sub }));
    await this.rebuild(emp.id, date);
    return this.today(user, ip);
  }

  /** Ghi giờ vào/ra từ giải trình đã duyệt: thay toàn bộ log cũ của ngày bằng giờ được duyệt */
  async applyTimes(employeeId: string, date: string, checkIn: string | null, checkOut: string | null, source: PunchSource, actorId: string | null, note: string | null) {
    await this.assertOpen(date);
    const emp = await this.employees.findOne({ where: { id: employeeId } });
    if (!emp) throw new NotFoundException('Không tìm thấy nhân viên');
    const r = (await this.shifts.resolver()).resolve(emp, date);
    const overnight = !!r && r.shift.endTime <= r.shift.startTime;
    const inT = checkIn ? at(date, checkIn) : null;
    let outT = checkOut ? at(date, checkOut) : null;
    if (outT && inT && outT <= inT) outT = at(addDays(date, 1), checkOut!);
    else if (outT && !inT && overnight && r && checkOut! <= r.shift.startTime) outT = at(addDays(date, 1), checkOut!);
    // Giữ giờ cũ cho phần không giải trình
    const cur = await this.days.findOne({ where: { employeeId, workDate: date } });
    const finalIn = inT ?? cur?.checkIn ?? null;
    const finalOut = outT ?? cur?.checkOut ?? null;
    await this.logs.update({ employeeId, workDate: date, voided: false }, { voided: true });
    for (const t of [finalIn, finalOut]) {
      if (t) await this.logs.save(this.logs.create({ employeeId, workDate: date, time: t, source, createdBy: actorId, note }));
    }
    const day = cur ?? this.days.create({ employeeId, workDate: date });
    Object.assign(day, { checkIn: finalIn, checkOut: finalOut, manual: false, note: note ?? day.note ?? null, editedBy: actorId });
    return this.days.save(day);
  }

  /** HR sửa công một ngày; ghi lịch sử */
  async editDay(employeeId: string, date: string, dto: { checkIn: string | null; checkOut: string | null; workValue?: number | null; note: string }, user: JwtUser) {
    if (!dto.note?.trim()) throw new BadRequestException('Nhập lý do sửa công');
    if (date > vnDate(new Date())) throw new BadRequestException('Không sửa công ngày chưa tới');
    const before = await this.days.findOne({ where: { employeeId, workDate: date } });
    await this.applyTimes(employeeId, date, dto.checkIn, dto.checkOut, 'MANUAL', user.sub, dto.note);
    const day = (await this.days.findOne({ where: { employeeId, workDate: date } }))!;
    // Sửa tay: giờ đúng bằng giờ HR nhập, kể cả xoá trống
    day.checkIn = dto.checkIn ? at(date, dto.checkIn) : null;
    day.checkOut = dto.checkOut ? (dto.checkIn && dto.checkOut <= dto.checkIn ? at(addDays(date, 1), dto.checkOut) : at(date, dto.checkOut)) : null;
    day.manual = true;
    day.manualWorkValue = dto.workValue ?? null;
    day.note = dto.note.trim();
    day.editedBy = user.sub;
    await this.days.save(day);
    const fmt = (d?: AttendanceDay | null) => ({
      'Giờ vào': d?.checkIn ? vnTime(d.checkIn) : null,
      'Giờ ra': d?.checkOut ? vnTime(d.checkOut) : null,
      'Công sửa tay': d?.manualWorkValue ?? null,
    });
    await this.audit.log({
      entityType: 'AttendanceDay',
      entityId: `${employeeId}:${date}`,
      action: AuditAction.UPDATE,
      before: fmt(before),
      after: fmt(day),
      parentType: 'Employee',
      parentId: employeeId,
      label: `Sửa công ngày ${date.split('-').reverse().join('/')}: ${day.note}`,
    });
    return this.dayDetail(employeeId, date, user, true);
  }

  /** Bỏ sửa tay, tính lại theo log chấm công gốc */
  async resetDay(employeeId: string, date: string, user: JwtUser) {
    await this.assertOpen(date);
    const day = await this.days.findOne({ where: { employeeId, workDate: date } });
    if (!day) throw new NotFoundException('Ngày này chưa có dữ liệu');
    await this.logs.update({ employeeId, workDate: date, source: 'MANUAL' }, { voided: true });
    await this.logs.update({ employeeId, workDate: date, source: In(['WEB', 'DEVICE']) }, { voided: false });
    Object.assign(day, { manual: false, manualWorkValue: null, note: null, editedBy: user.sub });
    await this.days.save(day);
    await this.rebuild(employeeId, date);
    return this.dayDetail(employeeId, date, user, true);
  }

  /* ---------------- Xem ---------------- */

  async dayDetail(employeeId: string, date: string, user: JwtUser, canViewAll: boolean) {
    if (!canViewAll && user.employeeId !== employeeId) throw new ForbiddenException('Bạn chỉ xem được công của mình');
    const emp = await this.employees.findOne({ where: { id: employeeId }, relations: { department: true, position: true } });
    if (!emp) throw new NotFoundException('Không tìm thấy nhân viên');
    const [day, hol, logs, locked, lv] = await Promise.all([
      this.days.findOne({ where: { employeeId, workDate: date } }),
      this.holidays.findOne({ where: { date } }),
      this.logs.find({ where: { employeeId, workDate: date }, order: { time: 'ASC' } }),
      this.isLocked(date),
      this.leaveMap([employeeId], date, date),
    ]);
    const r = (await this.shifts.resolver()).resolve(emp, date);
    return {
      employee: { id: emp.id, code: emp.code, fullName: emp.fullName, avatarUrl: emp.avatarUrl, department: emp.department?.name ?? null },
      day: this.evaluate(date, r, day ?? undefined, hol ?? undefined, new Date(), lv.get(`${employeeId}:${date}`)),
      workDays: r ? [...r.workDays] : [],
      shiftSource: r?.source ?? null,
      locked,
      logs: logs.map((l) => ({ id: l.id, time: vnTime(l.time), date: vnDate(l.time), source: l.source, ip: l.ip, note: l.note, voided: l.voided })),
    };
  }

  async myMonth(user: JwtUser, month: string) {
    const emp = await this.myEmployee(user);
    const [row] = await this.compute([emp], month);
    return { ...row, locked: await this.periods.exists({ where: { month } }) };
  }

  /** Tính bảng công cho một nhóm nhân viên trong tháng */
  private async compute(emps: Employee[], month: string) {
    const dates = monthDays(month);
    const [resolver, hol, rows, lv] = await Promise.all([
      this.shifts.resolver(),
      this.holidayMap(dates[0], dates[dates.length - 1]),
      emps.length ? this.days.find({ where: { employeeId: In(emps.map((e) => e.id)), workDate: Between(dates[0], dates[dates.length - 1]) } }) : [],
      this.leaveMap(
        emps.map((e) => e.id),
        dates[0],
        dates[dates.length - 1],
      ),
    ]);
    const key = new Map(rows.map((d) => [`${d.employeeId}:${d.workDate}`, d]));
    const now = new Date();
    return emps.map((e) => {
      const list = dates.map((date) => {
        // Trước ngày vào làm / sau ngày nghỉ việc thì không tính
        if (e.hireDate && date < e.hireDate) {
          return { ...this.evaluate(date, null, undefined, undefined, now), status: 'OFF' as DayStatus, shift: null };
        }
        return this.evaluate(date, resolver.resolve(e, date), key.get(`${e.id}:${date}`), hol.get(date), now, lv.get(`${e.id}:${date}`));
      });
      return {
        employee: { id: e.id, code: e.code, fullName: e.fullName, avatarUrl: e.avatarUrl, department: e.department?.name ?? null, position: e.position?.name ?? null },
        days: list,
        summary: this.summarize(list),
      };
    });
  }

  private employeeQuery(q: { departmentId?: string; search?: string; month: string }) {
    const [y, m] = q.month.split('-').map(Number);
    const first = `${q.month}-01`;
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const qb = this.employees
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.department', 'd')
      .leftJoinAndSelect('e.position', 'p')
      .where('(e.hireDate IS NULL OR e.hireDate <= :last)', { last })
      // Người đã nghỉ việc chỉ hiện nếu còn dữ liệu công trong tháng
      .andWhere(
        new Brackets((w) =>
          w
            .where('e.status != :resigned', { resigned: EmployeeStatus.RESIGNED })
            .orWhere('EXISTS (SELECT 1 FROM attendance_days a WHERE a."employeeId" = e.id AND a."workDate" BETWEEN :first AND :last)', { first, last }),
        ),
      );
    if (q.departmentId) qb.andWhere('e.departmentId = :dep', { dep: q.departmentId });
    if (q.search?.trim()) {
      const k = `%${q.search.trim()}%`;
      qb.andWhere(new Brackets((w) => w.where('e.fullName ILIKE :k', { k }).orWhere('e.code ILIKE :k').orWhere('e.email ILIKE :k')));
    }
    return qb.orderBy('e.code', 'ASC');
  }

  async monthly(q: { month: string; departmentId?: string; search?: string; page: number; limit: number }) {
    const [emps, total] = await this.employeeQuery(q).skip((q.page - 1) * q.limit).take(q.limit).getManyAndCount();
    const items = await this.compute(emps, q.month);
    return { items, meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) }, locked: await this.periods.exists({ where: { month: q.month } }) };
  }

  async export(q: { month: string; departmentId?: string; search?: string }) {
    const emps = await this.employeeQuery(q).getMany();
    const rows = await this.compute(emps, q.month);
    const dates = monthDays(q.month);
    const CODE: Partial<Record<DayStatus, string>> = { HOLIDAY: 'L', OFF: '', ABSENT: 'V', MISSING_IN: 'TV', MISSING_OUT: 'TR', NO_SHIFT: '', FUTURE: '', NOT_YET: '' };
    const leaveCode = (x: DayResult) => (x.leave ? `${x.leave.code}${x.leave.fraction < 1 ? '/2' : ''}` : null);
    type Row = (typeof rows)[number];
    const columns = [
      { header: 'Mã NV', key: 'code', width: 10, value: (r: Row) => r.employee.code },
      { header: 'Họ tên', key: 'name', width: 24, value: (r: Row) => r.employee.fullName },
      { header: 'Phòng ban', key: 'dep', width: 18, value: (r: Row) => r.employee.department ?? '' },
      ...dates.map((d, i) => ({
        header: d.slice(8),
        key: `d${i}`,
        width: 5,
        value: (r: Row) => {
          const x = r.days[i];
          return leaveCode(x) ?? CODE[x.status] ?? (x.workValue ? x.workValue : '');
        },
      })),
      { header: 'Tổng công', key: 'total', width: 10, value: (r: Row) => r.summary.workValue },
      { header: 'Công chuẩn', key: 'std', width: 10, value: (r: Row) => r.summary.standard },
      { header: 'Ngày lễ', key: 'hol', width: 8, value: (r: Row) => r.summary.holidays },
      { header: 'Nghỉ có lương', key: 'pl', width: 12, value: (r: Row) => r.summary.paidLeave },
      { header: 'Nghỉ không lương', key: 'ul', width: 14, value: (r: Row) => r.summary.unpaidLeave },
      { header: 'Số lần muộn', key: 'lc', width: 10, value: (r: Row) => r.summary.lateCount },
      { header: 'Phút muộn', key: 'lm', width: 10, value: (r: Row) => r.summary.lateMinutes },
      { header: 'Số lần về sớm', key: 'ec', width: 12, value: (r: Row) => r.summary.earlyCount },
      { header: 'Quên chấm', key: 'ms', width: 10, value: (r: Row) => r.summary.missing },
      { header: 'Vắng', key: 'ab', width: 8, value: (r: Row) => r.summary.absent },
    ];
    return this.excel.export(`Công ${q.month}`, columns, rows);
  }
}
