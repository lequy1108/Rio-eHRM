import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import type { Request, Response } from 'express';
import { CurrentUser, type JwtUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { hasPermission } from '../../common/permissions';
import { AttendanceService } from './attendance.service';
import { vnDate } from './time';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : value);

export class MonthlyQueryDto extends PaginationQueryDto {
  @Matches(MONTH, { message: 'Tháng dạng YYYY-MM' })
  month!: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

export class EditDayDto {
  @IsOptional() @Transform(emptyToNull) @ValidateIf((o: EditDayDto) => o.checkIn != null) @Matches(HHMM, { message: 'Giờ vào dạng HH:mm' })
  checkIn!: string | null;

  @IsOptional() @Transform(emptyToNull) @ValidateIf((o: EditDayDto) => o.checkOut != null) @Matches(HHMM, { message: 'Giờ ra dạng HH:mm' })
  checkOut!: string | null;

  /** Công cố định cho ngày, bỏ trống = tính theo giờ */
  @IsOptional() @ValidateIf((o: EditDayDto) => o.workValue != null) @IsNumber() @Min(0) @Max(3)
  workValue?: number | null;

  @IsString() @IsNotEmpty({ message: 'Nhập lý do sửa công' }) @MaxLength(255)
  note!: string;
}

const ip = (req: Request) => (req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
const date = (d: string) => {
  if (!DATE.test(d)) throw new BadRequestException('Ngày không hợp lệ');
  return d;
};

@ApiTags('Attendance')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly service: AttendanceService) {}

  /** Địa chỉ IP máy đang dùng (để thêm vào danh sách IP được chấm công) */
  @Get('ip')
  myIp(@Req() req: Request) {
    return { ip: ip(req) };
  }

  /** Trạng thái chấm công hôm nay của tôi */
  @Get('today')
  today(@CurrentUser() user: JwtUser, @Req() req: Request) {
    return this.service.today(user, ip(req));
  }

  /** Bấm chấm công: lần đầu là giờ vào, các lần sau cập nhật giờ ra */
  @Post('punch')
  @HttpCode(200)
  punch(@CurrentUser() user: JwtUser, @Req() req: Request) {
    return this.service.punch(user, ip(req));
  }

  @Get('me')
  me(@CurrentUser() user: JwtUser, @Query('month') month?: string) {
    const m = month && MONTH.test(month) ? month : vnDate(new Date()).slice(0, 7);
    return this.service.myMonth(user, m);
  }

  /** Bảng công tháng */
  @Get('monthly')
  @Permissions('attendance.view')
  monthly(@Query() q: MonthlyQueryDto) {
    return this.service.monthly(q);
  }

  @Get('export')
  @Permissions('attendance.view')
  async export(@Query() q: MonthlyQueryDto, @Res({ passthrough: true }) res: Response) {
    const buf = await this.service.export(q);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="bang-cong-${q.month}.xlsx"`,
    });
    return new StreamableFile(buf);
  }

  /** Chi tiết một ngày (của mình, hoặc của người khác nếu có quyền xem bảng công) */
  @Get('day/:employeeId/:date')
  day(@CurrentUser() user: JwtUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Param('date') d: string) {
    return this.service.dayDetail(employeeId, date(d), user, hasPermission(user.permissions, 'attendance.view'));
  }

  @Put('day/:employeeId/:date')
  @Permissions('attendance.manage')
  edit(@CurrentUser() user: JwtUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Param('date') d: string, @Body() dto: EditDayDto) {
    return this.service.editDay(employeeId, date(d), dto, user);
  }

  /** Bỏ sửa tay, tính lại theo lần chấm gốc */
  @Delete('day/:employeeId/:date')
  @Permissions('attendance.manage')
  reset(@CurrentUser() user: JwtUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Param('date') d: string) {
    return this.service.resetDay(employeeId, date(d), user);
  }

  @Get('periods')
  @Permissions('attendance.view')
  periods(@Query('year', new ParseIntPipe({ optional: true })) year?: number) {
    return this.service.listPeriods(year ?? new Date().getFullYear());
  }

  @Post('periods/:month/lock')
  @HttpCode(200)
  @Permissions('attendance.manage')
  lock(@CurrentUser() user: JwtUser, @Param('month') month: string) {
    return this.service.lock(month, user.sub);
  }

  @Delete('periods/:month/lock')
  @Permissions('attendance.manage')
  unlock(@Param('month') month: string) {
    return this.service.unlock(month);
  }
}
