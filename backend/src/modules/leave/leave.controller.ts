import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import type { Response } from 'express';
import { CurrentUser, type JwtUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { vnDate } from '../attendance/time';
import { LeaveService } from './leave.service';

const thisYear = () => Number(vnDate(new Date()).slice(0, 4));

export class YearQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

export class BalanceQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

export class CalendarQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Tháng dạng YYYY-MM' })
  month!: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

export class LeaveTypeDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  code?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Nhập tên loại nghỉ' })
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsBoolean()
  paid?: boolean;

  @IsOptional()
  @IsBoolean()
  deductsBalance?: boolean;

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === null ? null : Number(value)))
  @IsNumber({}, { message: 'Số ngày tối đa không hợp lệ' })
  @Min(0.5)
  @Max(365)
  maxDays?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string | null;

  @IsOptional()
  @IsIn(['blue', 'violet', 'pink', 'orange', 'green', 'amber', 'cyan'])
  color?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class AdjustDto {
  @IsUUID()
  employeeId!: string;

  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @IsNumber({}, { message: 'Số ngày không hợp lệ' })
  @Min(-60)
  @Max(60)
  days!: number;

  @IsString()
  @IsNotEmpty({ message: 'Nhập lý do' })
  @MaxLength(255)
  reason!: string;
}

@ApiTags('Nghỉ phép')
@ApiBearerAuth()
@Controller('leave')
export class LeaveController {
  constructor(private readonly service: LeaveService) {}

  @Get('types')
  types(@Query('all') all?: string) {
    return this.service.listTypes(all === 'true');
  }

  @Post('types')
  @Permissions('leave.manage')
  createType(@Body() dto: LeaveTypeDto) {
    return this.service.saveType(null, dto);
  }

  @Put('types/:id')
  @Permissions('leave.manage')
  updateType(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LeaveTypeDto) {
    return this.service.saveType(id, dto);
  }

  @Delete('types/:id')
  @Permissions('leave.manage')
  @HttpCode(204)
  removeType(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.removeType(id);
  }

  /** Quỹ phép và đơn nghỉ của tôi */
  @Get('me')
  me(@CurrentUser() user: JwtUser, @Query() q: YearQueryDto) {
    return this.service.mine(user, q.year ?? thisYear());
  }

  /** Xem trước số ngày nghỉ và cảnh báo khi điền đơn */
  @Post('preview')
  async preview(@CurrentUser() user: JwtUser, @Body() body: Record<string, unknown>) {
    if (!user.employeeId) return { total: 0, days: [], balance: null, problems: ['Tài khoản chưa gắn với hồ sơ nhân viên'] };
    const c = await this.service.check(user.employeeId, body ?? {}, { strict: false });
    return { total: c.total, days: c.days, range: c.range, balance: c.type.deductsBalance ? c.balance : null, problems: c.problems };
  }

  @Get('calendar')
  calendar(@CurrentUser() user: JwtUser, @Query() q: CalendarQueryDto) {
    return this.service.calendar(user, q);
  }

  @Get('balances')
  @Permissions('leave.manage')
  balances(@Query() q: BalanceQueryDto) {
    return this.service.list({ ...q, year: q.year ?? thisYear(), page: q.page ?? 1, limit: q.limit ?? 20 });
  }

  @Get('balances/export')
  @Permissions('leave.manage')
  async export(@Query() q: BalanceQueryDto, @Res({ passthrough: true }) res: Response) {
    const year = q.year ?? thisYear();
    const buf = await this.service.export({ ...q, year });
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="nghi-phep-${year}.xlsx"`,
    });
    return new StreamableFile(buf);
  }

  /** Quỹ phép chi tiết của một nhân viên (của mình hoặc cần quyền quản lý nghỉ phép) */
  @Get('employees/:id')
  detail(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: YearQueryDto) {
    return this.service.detail(user, id, q.year ?? thisYear());
  }

  @Post('adjustments')
  @Permissions('leave.manage')
  adjust(@CurrentUser() user: JwtUser, @Body() dto: AdjustDto) {
    return this.service.adjust(user, dto);
  }

  @Delete('adjustments/:id')
  @Permissions('leave.manage')
  @HttpCode(204)
  removeAdjustment(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.removeAdjustment(id);
  }

  /** Huỷ ngày nghỉ đã duyệt */
  @Post(':id/cancel')
  @Permissions('leave.manage')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancelApproved(id);
  }
}
