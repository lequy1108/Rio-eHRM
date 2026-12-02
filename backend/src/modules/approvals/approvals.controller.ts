import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type JwtUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { hasPermission } from '../../common/permissions';
import { ApprovalsService } from './approvals.service';
import { ActDto, BulkApproveDto, CreateRequestDto, DelegationDto, QueryRequestsDto, ResubmitDto, SaveFlowDto } from './dto';
import { PROFILE_FIELDS } from './profile-update.type';

@ApiTags('Approvals')
@ApiBearerAuth()
@Controller('requests')
export class RequestsController {
  constructor(private readonly service: ApprovalsService) {}

  @Post()
  submit(@CurrentUser() user: JwtUser, @Body() dto: CreateRequestDto) {
    return this.service.submit(user, dto.type, dto.payload, dto.note);
  }

  /** Đơn tôi đã gửi */
  @Get('mine')
  mine(@CurrentUser() user: JwtUser, @Query() q: QueryRequestsDto) {
    return this.service.mine(user, q);
  }

  /** Đơn chờ tôi duyệt */
  @Get('pending')
  pending(@CurrentUser() user: JwtUser, @Query() q: QueryRequestsDto) {
    return this.service.pending(user, q);
  }

  @Get('pending-count')
  pendingCount(@CurrentUser() user: JwtUser) {
    return this.service.pendingCount(user);
  }

  /** Mọi đơn trong công ty */
  @Get()
  @Permissions('approvals.manage')
  all(@Query() q: QueryRequestsDto) {
    return this.service.all(q);
  }

  /** Các trường được đề nghị sửa trong đơn cập nhật thông tin */
  @Get('profile-fields')
  profileFields() {
    return PROFILE_FIELDS;
  }

  @Post('bulk-approve')
  @HttpCode(200)
  bulk(@CurrentUser() user: JwtUser, @Body() dto: BulkApproveDto) {
    return this.service.bulkApprove(user, dto.ids, dto.comment);
  }

  @Get(':id')
  findOne(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(user, id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActDto) {
    return this.service.approve(user, id, dto.comment);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActDto) {
    return this.service.rejectOrReturn(user, id, 'REJECT', dto.comment);
  }

  /** Trả lại để người gửi sửa */
  @Post(':id/return')
  @HttpCode(200)
  return(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActDto) {
    return this.service.rejectOrReturn(user, id, 'RETURN', dto.comment);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(user, id);
  }

  @Post(':id/resubmit')
  @HttpCode(200)
  resubmit(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResubmitDto) {
    return this.service.resubmit(user, id, dto.payload, dto.note);
  }
}

@ApiTags('Approvals')
@ApiBearerAuth()
@Controller('approval-flows')
export class ApprovalFlowsController {
  constructor(private readonly service: ApprovalsService) {}

  @Get()
  @Permissions('approvals.manage')
  list() {
    return this.service.listFlows();
  }

  @Put(':type')
  @Permissions('approvals.manage')
  save(@Param('type') type: string, @Body() dto: SaveFlowDto) {
    return this.service.saveFlow(type, dto);
  }
}

@ApiTags('Approvals')
@ApiBearerAuth()
@Controller('delegations')
export class DelegationsController {
  constructor(private readonly service: ApprovalsService) {}

  /** Uỷ quyền liên quan đến tôi; all=1 xem tất cả (cần quyền cấu hình duyệt) */
  @Get()
  list(@CurrentUser() user: JwtUser, @Query('all') all?: string) {
    return this.service.listDelegations(user, all === '1' && hasPermission(user.permissions, 'approvals.manage'));
  }

  /** Tài khoản chọn được làm người nhận uỷ quyền / người duyệt */
  @Get('user-options')
  userOptions() {
    return this.service.userOptions();
  }

  @Post()
  create(@CurrentUser() user: JwtUser, @Body() dto: DelegationDto) {
    return this.service.createDelegation(user, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.removeDelegation(user, id);
  }
}
