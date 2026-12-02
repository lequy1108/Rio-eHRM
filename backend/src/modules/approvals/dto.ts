import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { ApproverType, RequestStatus } from './approval.entities';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : value);

export class CreateRequestDto {
  @IsString()
  @IsNotEmpty()
  type!: string;

  @IsObject()
  payload!: Record<string, unknown>;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class ResubmitDto {
  @IsObject()
  payload!: Record<string, unknown>;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class ActDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class BulkApproveDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  ids!: string[];

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class QueryRequestsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(RequestStatus)
  status?: RequestStatus;

  @IsOptional()
  @IsString()
  type?: string;
}

class ConditionDto {
  @IsString()
  @IsNotEmpty()
  field!: string;

  @IsIn(['gt', 'gte', 'lt', 'lte', 'eq', 'neq'])
  op!: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq';

  @IsNotEmpty()
  value!: number | string | boolean;
}

export class FlowStepDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Nhập tên bước' })
  @MaxLength(100)
  name!: string;

  @IsEnum(ApproverType)
  approverType!: ApproverType;

  @ValidateIf((o: FlowStepDto) => o.approverType === ApproverType.ROLE)
  @IsUUID('all', { message: 'Chọn vai trò duyệt' })
  roleId?: string | null;

  @ValidateIf((o: FlowStepDto) => o.approverType === ApproverType.USER)
  @IsUUID('all', { message: 'Chọn người duyệt' })
  userId?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => ConditionDto)
  condition?: ConditionDto | null;
}

export class SaveFlowDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Luồng duyệt cần ít nhất một bước' })
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => FlowStepDto)
  steps!: FlowStepDto[];

  @IsOptional()
  @IsBoolean()
  emailNotify?: boolean;
}

export class DelegationDto {
  @IsUUID('all', { message: 'Chọn người được uỷ quyền' })
  toUserId!: string;

  /** Bỏ trống = uỷ quyền của chính mình; chỉ người có quyền cấu hình duyệt mới đặt cho người khác */
  @IsOptional()
  @IsUUID()
  fromUserId?: string;

  @IsDateString({}, { message: 'Ngày bắt đầu không hợp lệ' })
  startDate!: string;

  @IsDateString({}, { message: 'Ngày kết thúc không hợp lệ' })
  endDate!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(255)
  note?: string | null;
}
