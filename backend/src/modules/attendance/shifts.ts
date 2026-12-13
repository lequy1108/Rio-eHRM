import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { In, Repository } from 'typeorm';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Department } from '../departments/entities/department.entity';
import { Employee } from '../employees/entities/employee.entity';
import { SettingsService } from '../settings/settings.service';
import { AssignTarget, Shift, ShiftAssignment } from './attendance.entities';
import { parseDays } from './time';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : value);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLORS = ['blue', 'violet', 'pink', 'orange', 'green', 'amber', 'cyan'];

export class ShiftDto {
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Nhập mã ca' }) @MaxLength(20) code!: string;
  @Transform(trim) @IsString() @IsNotEmpty({ message: 'Nhập tên ca' }) @MaxLength(100) name!: string;
  @Matches(HHMM, { message: 'Giờ vào dạng HH:mm' }) startTime!: string;
  @Matches(HHMM, { message: 'Giờ ra dạng HH:mm' }) endTime!: string;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((o: ShiftDto) => o.breakStart != null) @Matches(HHMM, { message: 'Giờ nghỉ dạng HH:mm' }) breakStart?: string | null;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((o: ShiftDto) => o.breakEnd != null) @Matches(HHMM, { message: 'Giờ nghỉ dạng HH:mm' }) breakEnd?: string | null;
  @IsNumber({}, { message: 'Số công không hợp lệ' }) @Min(0.1) @Max(3) workValue!: number;
  @IsInt() @Min(0) @Max(240) lateGrace!: number;
  @IsInt() @Min(0) @Max(240) earlyGrace!: number;
  @IsIn(COLORS) color!: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AssignmentDto {
  @IsIn(['DEPARTMENT', 'EMPLOYEE']) targetType!: AssignTarget;
  @IsUUID('all', { message: 'Chọn phòng ban hoặc nhân viên' }) targetId!: string;
  @IsUUID('all', { message: 'Chọn ca' }) shiftId!: string;
  @Matches(/^\s*[1-7](\s*,\s*[1-7]){0,6}\s*$/, { message: 'Chọn ít nhất một ngày làm việc' }) workDays!: string;
  @IsDateString({}, { message: 'Ngày áp dụng không hợp lệ' }) effectiveFrom!: string;
  @IsOptional() @Transform(emptyToNull) @IsString() @MaxLength(255) note?: string | null;
}

export interface Resolved {
  shift: Shift;
  workDays: Set<number>;
  source: 'EMPLOYEE' | 'DEPARTMENT' | 'DEFAULT';
}

/** Tìm ca của một nhân viên vào một ngày. Tạo một lần cho mỗi yêu cầu rồi dùng cho nhiều ngày, nhiều người */
export class ShiftResolver {
  constructor(
    private readonly shifts: Map<string, Shift>,
    private readonly byTarget: Map<string, ShiftAssignment[]>,
    private readonly parentOf: Map<string, string | null>,
    private readonly defaultShift: Shift | null,
    private readonly defaultDays: Set<number>,
  ) {}

  private pick(targetId: string, date: string) {
    return (this.byTarget.get(targetId) ?? []).find((a) => a.effectiveFrom <= date && this.shifts.has(a.shiftId));
  }

  resolve(emp: Pick<Employee, 'id' | 'departmentId'>, date: string): Resolved | null {
    const own = this.pick(emp.id, date);
    if (own) return { shift: this.shifts.get(own.shiftId)!, workDays: parseDays(own.workDays), source: 'EMPLOYEE' };
    let dep = emp.departmentId ?? null;
    for (let i = 0; dep && i < 30; i++) {
      const a = this.pick(dep, date);
      if (a) return { shift: this.shifts.get(a.shiftId)!, workDays: parseDays(a.workDays), source: 'DEPARTMENT' };
      dep = this.parentOf.get(dep) ?? null;
    }
    return this.defaultShift ? { shift: this.defaultShift, workDays: this.defaultDays, source: 'DEFAULT' } : null;
  }
}

@Injectable()
export class ShiftsService {
  constructor(
    @InjectRepository(Shift) private readonly shifts: Repository<Shift>,
    @InjectRepository(ShiftAssignment) private readonly assigns: Repository<ShiftAssignment>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(Employee) private readonly employees: Repository<Employee>,
    private readonly settings: SettingsService,
  ) {}

  async resolver() {
    const [shifts, assigns, deps] = await Promise.all([
      this.shifts.find(),
      this.assigns.find({ order: { effectiveFrom: 'DESC', createdAt: 'DESC' } }),
      this.departments.find({ select: { id: true, parentId: true }, withDeleted: true }),
    ]);
    const map = new Map(shifts.map((s) => [s.id, s]));
    const byTarget = new Map<string, ShiftAssignment[]>();
    for (const a of assigns) byTarget.set(a.targetId, [...(byTarget.get(a.targetId) ?? []), a]);
    const cfg = this.settings.get('attendance');
    return new ShiftResolver(map, byTarget, new Map(deps.map((d) => [d.id, d.parentId ?? null])), map.get(cfg.defaultShiftId) ?? null, parseDays(cfg.workDays));
  }

  list() {
    return this.shifts.find({ order: { isActive: 'DESC', startTime: 'ASC' } });
  }

  private check(dto: ShiftDto) {
    if (dto.startTime === dto.endTime) throw new BadRequestException('Giờ vào và giờ ra không được trùng nhau');
    if (!!dto.breakStart !== !!dto.breakEnd) throw new BadRequestException('Nhập đủ giờ bắt đầu và kết thúc nghỉ giữa ca');
  }

  async create(dto: ShiftDto) {
    this.check(dto);
    if (await this.shifts.exists({ where: { code: dto.code } })) throw new ConflictException(`Mã ca ${dto.code} đã tồn tại`);
    return this.shifts.save(this.shifts.create({ ...dto, breakStart: dto.breakStart ?? null, breakEnd: dto.breakEnd ?? null }));
  }

  async update(id: string, dto: ShiftDto) {
    this.check(dto);
    const s = await this.shifts.findOne({ where: { id } });
    if (!s) throw new NotFoundException('Không tìm thấy ca');
    const other = await this.shifts.findOne({ where: { code: dto.code } });
    if (other && other.id !== id) throw new ConflictException(`Mã ca ${dto.code} đã tồn tại`);
    Object.assign(s, { ...dto, breakStart: dto.breakStart ?? null, breakEnd: dto.breakEnd ?? null });
    return this.shifts.save(s);
  }

  async remove(id: string) {
    if (this.settings.get('attendance').defaultShiftId === id) throw new BadRequestException('Đây là ca mặc định, đổi ca mặc định trước khi xoá');
    if (await this.assigns.exists({ where: { shiftId: id } })) {
      throw new BadRequestException('Ca đang được gán cho phòng ban hoặc nhân viên. Xoá các lượt gán, hoặc tắt ca thay vì xoá');
    }
    const r = await this.shifts.delete(id);
    if (!r.affected) throw new NotFoundException('Không tìm thấy ca');
    return { message: 'Đã xoá ca' };
  }

  /** Danh sách gán ca kèm tên phòng ban / nhân viên */
  async listAssignments() {
    const rows = await this.assigns.find({ relations: { shift: true }, order: { effectiveFrom: 'DESC', createdAt: 'DESC' } });
    const depIds = rows.filter((r) => r.targetType === 'DEPARTMENT').map((r) => r.targetId);
    const empIds = rows.filter((r) => r.targetType === 'EMPLOYEE').map((r) => r.targetId);
    const [deps, emps] = await Promise.all([
      depIds.length ? this.departments.find({ where: { id: In(depIds) }, withDeleted: true }) : [],
      empIds.length ? this.employees.find({ where: { id: In(empIds) }, withDeleted: true }) : [],
    ]);
    const name = new Map<string, { name: string; code?: string }>([
      ...deps.map((d) => [d.id, { name: d.name, code: d.code }] as const),
      ...emps.map((e) => [e.id, { name: e.fullName, code: e.code }] as const),
    ]);
    return rows.map((r) => ({ ...r, target: name.get(r.targetId) ?? { name: 'Đã xoá' } }));
  }

  async assign(dto: AssignmentDto) {
    if (!(await this.shifts.exists({ where: { id: dto.shiftId } }))) throw new BadRequestException('Ca không tồn tại');
    const exists =
      dto.targetType === 'DEPARTMENT'
        ? await this.departments.exists({ where: { id: dto.targetId } })
        : await this.employees.exists({ where: { id: dto.targetId } });
    if (!exists) throw new BadRequestException(dto.targetType === 'DEPARTMENT' ? 'Phòng ban không tồn tại' : 'Nhân viên không tồn tại');
    const same = await this.assigns.findOne({ where: { targetType: dto.targetType, targetId: dto.targetId, effectiveFrom: dto.effectiveFrom } });
    if (same) {
      Object.assign(same, dto);
      return this.assigns.save(same);
    }
    return this.assigns.save(this.assigns.create({ ...dto, note: dto.note ?? null }));
  }

  async unassign(id: string) {
    const r = await this.assigns.delete(id);
    if (!r.affected) throw new NotFoundException('Không tìm thấy lượt gán ca');
    return { message: 'Đã xoá' };
  }
}

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller('shifts')
export class ShiftsController {
  constructor(private readonly service: ShiftsService) {}

  /** Ai đăng nhập cũng xem được danh sách ca */
  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  @Permissions('attendance.manage')
  create(@Body() dto: ShiftDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Permissions('attendance.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ShiftDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Permissions('attendance.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(id);
  }
}

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller('shift-assignments')
export class ShiftAssignmentsController {
  constructor(private readonly service: ShiftsService) {}

  @Get()
  @Permissions('attendance.manage')
  list() {
    return this.service.listAssignments();
  }

  @Post()
  @Permissions('attendance.manage')
  assign(@Body() dto: AssignmentDto) {
    return this.service.assign(dto);
  }

  @Delete(':id')
  @Permissions('attendance.manage')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.unassign(id);
  }
}
