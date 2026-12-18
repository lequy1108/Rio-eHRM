import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  MinLength,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * Toàn bộ cài đặt admin chỉnh được trên web, chia theo nhóm.
 * Mỗi nhóm lưu một dòng trong bảng `settings` (key = tên nhóm, value = jsonb).
 * Thêm cài đặt mới: thêm vào DEFAULTS + DTO của nhóm, rồi đọc bằng `settings.get('nhóm')`.
 */

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const optionalText = (max = 255) => [IsOptional(), IsString(), MaxLength(max), trim()];
const intRange = (min: number, max: number, label: string) => {
  const message = `${label} phải là số nguyên từ ${min} đến ${max}`;
  return [IsInt({ message }), Min(min, { message }), Max(max, { message })];
};
const apply = (...decorators: PropertyDecorator[]) => (target: object, key: string) =>
  decorators.forEach((d) => d(target, key));

export class CompanySettings {
  @IsString()
  @MinLength(1, { message: 'Vui lòng nhập tên công ty' })
  @MaxLength(255)
  @trim()
  name!: string;

  @apply(...optionalText(100)) shortName!: string;
  @apply(...optionalText(20)) taxCode!: string;
  @apply(...optionalText(500)) address!: string;
  @apply(...optionalText(30)) phone!: string;

  @IsOptional()
  @ValidateIf((o: CompanySettings) => !!o.email)
  @IsEmail({}, { message: 'Email công ty không hợp lệ' })
  email!: string;

  @apply(...optionalText(255)) website!: string;

  /** Người đại diện ký hợp đồng phía công ty */
  @apply(...optionalText(255)) representativeName!: string;
  @apply(...optionalText(100)) representativeTitle!: string;
}

export class ContractSettings {
  /**
   * Mẫu số hợp đồng. Biến: {seq} số thứ tự trong năm, {year} năm ký, {code} mã nhân viên, {type} mã loại HĐ.
   * Vd {seq}/{year}/HĐLĐ → 001/2026/HĐLĐ
   */
  @Matches(/\{seq\}/, { message: 'Mẫu số hợp đồng phải có {seq}' })
  @MaxLength(60)
  numberFormat!: string;

  @apply(...intRange(1, 8, 'Số chữ số thứ tự'))
  seqLength!: number;

  /** Các mốc nhắc trước khi hết hạn, vd "30,15,7" */
  @Matches(/^\s*\d{1,3}(\s*,\s*\d{1,3}){0,5}\s*$/, { message: 'Mốc nhắc là các số ngày ngăn cách bằng dấu phẩy, vd 30,15,7' })
  remindDays!: string;

  @apply(...optionalText(255)) defaultWorkLocation!: string;
}

export class BrandingSettings {
  @IsString()
  @MinLength(1, { message: 'Vui lòng nhập tên hiển thị' })
  @MaxLength(40, { message: 'Tên hiển thị tối đa 40 ký tự' })
  @trim()
  appName!: string;

  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Màu phải ở dạng #RRGGBB' })
  primaryColor!: string;

  @apply(...optionalText(120)) loginTitle!: string;
  @apply(...optionalText(255)) loginSubtitle!: string;

  /** Địa chỉ người dùng mở hệ thống, dùng để tạo link trong email (mời, đặt lại mật khẩu) */
  @IsOptional()
  @ValidateIf((o: BrandingSettings) => !!o.appUrl)
  @Matches(/^https?:\/\/[^\s]+$/, { message: 'Địa chỉ phải bắt đầu bằng http:// hoặc https://' })
  appUrl!: string;

  /** Đường dẫn ảnh, chỉ đổi qua API tải ảnh */
  @IsOptional() @IsString() logoUrl!: string;
  @IsOptional() @IsString() faviconUrl!: string;
  /** Ảnh nửa trái trang đăng nhập; trống thì dùng hình minh hoạ mặc định */
  @IsOptional() @IsString() loginImageUrl!: string;
}

export class EmployeeSettings {
  @Matches(/^[A-Za-z0-9_-]{0,10}$/, { message: 'Tiền tố chỉ gồm chữ không dấu, số, - và _, tối đa 10 ký tự' })
  codePrefix!: string;

  @apply(...intRange(2, 10, 'Độ dài số thứ tự'))
  codeLength!: number;

  @apply(...intRange(0, 12, 'Số tháng thử việc'))
  probationMonths!: number;

  @apply(...intRange(0, 60, 'Số ngày nhắc trước'))
  probationRemindDays!: number;

  /** Giờ gửi email nhắc việc hằng ngày (giờ Việt Nam) */
  @apply(...intRange(0, 23, 'Giờ gửi nhắc'))
  reminderHour!: number;

  /** Nhắc chứng chỉ sắp hết hạn trước bao nhiêu ngày; 0 = không nhắc */
  @apply(...intRange(0, 180, 'Số ngày nhắc chứng chỉ'))
  certificateRemindDays!: number;

  @apply(...intRange(1, 20, 'Dung lượng ảnh đại diện'))
  avatarMaxMB!: number;

  @apply(...optionalText(100)) defaultNationality!: string;
}

export class MailSettings {
  @IsBoolean({ message: 'Giá trị bật/tắt không hợp lệ' })
  enabled!: boolean;

  @apply(...optionalText(255)) host!: string;

  @apply(...intRange(1, 65535, 'Cổng SMTP'))
  port!: number;

  @IsBoolean({ message: 'Giá trị bật/tắt không hợp lệ' })
  secure!: boolean;

  @apply(...optionalText(255)) user!: string;
  /** Để trống khi cập nhật = giữ mật khẩu cũ */
  @IsOptional() @IsString() @MaxLength(255) pass!: string;

  @apply(...optionalText(100)) fromName!: string;

  @IsOptional()
  @ValidateIf((o: MailSettings) => !!o.fromEmail)
  @IsEmail({}, { message: 'Email gửi đi không hợp lệ' })
  fromEmail!: string;
}

export class SecuritySettings {
  @apply(...intRange(6, 64, 'Độ dài mật khẩu tối thiểu'))
  passwordMinLength!: number;

  @IsBoolean({ message: 'Giá trị bật/tắt không hợp lệ' }) passwordRequireUpper!: boolean;
  @IsBoolean({ message: 'Giá trị bật/tắt không hợp lệ' }) passwordRequireNumber!: boolean;
  @IsBoolean({ message: 'Giá trị bật/tắt không hợp lệ' }) passwordRequireSymbol!: boolean;

  /** Thời gian giữ đăng nhập (giờ) */
  @apply(...intRange(1, 24 * 90, 'Thời gian giữ đăng nhập'))
  sessionHours!: number;

  /** Số lần nhập sai trước khi tạm khoá; 0 = không khoá */
  @apply(...intRange(0, 50, 'Số lần nhập sai'))
  maxLoginAttempts!: number;

  @apply(...intRange(1, 24 * 60, 'Thời gian tạm khoá'))
  lockMinutes!: number;
}

export class AttendanceSettings {
  /** Ca mặc định khi nhân viên và phòng ban chưa được gán ca ('' = chưa có) */
  @IsOptional() @IsString() defaultShiftId!: string;

  /** Ngày làm việc của ca mặc định, 1 = Thứ 2 … 7 = Chủ nhật, vd "1,2,3,4,5" */
  @Matches(/^\s*[1-7](\s*,\s*[1-7]){0,6}\s*$/, { message: 'Ngày làm việc là các số 1–7 ngăn cách bằng dấu phẩy' })
  workDays!: string;

  /** IP hoặc dải IP (CIDR) được chấm công, mỗi dòng hoặc dấu phẩy một mục; trống = chấm ở đâu cũng được */
  @IsOptional() @IsString() @MaxLength(2000) @trim() allowedIps!: string;

  /** Số lần đi muộn tối đa mỗi tháng trước khi bị đánh dấu (0 = không giới hạn) */
  @apply(...intRange(0, 31, 'Số lần đi muộn tối đa'))
  maxLatePerMonth!: number;
}

export class LeaveSettings {
  /** Số ngày phép năm cơ bản (Điều 113 BLLĐ: 12 ngày với điều kiện bình thường) */
  @apply(...intRange(0, 60, 'Số ngày phép năm'))
  baseDays!: number;

  /** Cứ đủ bao nhiêu năm làm việc thì cộng 1 ngày (Điều 114 BLLĐ: 5 năm); 0 = không cộng */
  @apply(...intRange(0, 20, 'Số năm để cộng thêm phép'))
  seniorityYears!: number;

  /** YEARLY: có đủ phép cả năm từ đầu năm; MONTHLY: mỗi tháng làm việc được cộng 1/12 */
  @IsIn(['YEARLY', 'MONTHLY'])
  accrual!: 'YEARLY' | 'MONTHLY';

  /** Số ngày phép còn lại tối đa được chuyển sang năm sau (0 = không chuyển) */
  @apply(...intRange(0, 60, 'Số ngày chuyển sang năm sau'))
  carryOverMax!: number;

  /** Phép chuyển sang dùng được đến hết tháng này của năm sau */
  @apply(...intRange(1, 12, 'Tháng hết hạn phép tồn'))
  carryOverExpireMonth!: number;

  /** Cho phép nghỉ quá số phép còn lại (âm phép) */
  @IsBoolean()
  allowNegative!: boolean;
}

export const SETTING_CLASSES = {
  company: CompanySettings,
  branding: BrandingSettings,
  employee: EmployeeSettings,
  mail: MailSettings,
  security: SecuritySettings,
  contract: ContractSettings,
  attendance: AttendanceSettings,
  leave: LeaveSettings,
};

export type SettingGroup = keyof typeof SETTING_CLASSES;
export type SettingsMap = { [K in SettingGroup]: InstanceType<(typeof SETTING_CLASSES)[K]> };

export const SETTING_GROUP_LABEL: Record<SettingGroup, string> = {
  company: 'Thông tin công ty',
  branding: 'Giao diện',
  employee: 'Quy tắc nhân sự',
  mail: 'Email',
  security: 'Bảo mật',
  contract: 'Hợp đồng',
  attendance: 'Chấm công',
  leave: 'Nghỉ phép',
};

export const SETTING_DEFAULTS: SettingsMap = {
  company: {
    name: 'Công ty của bạn',
    shortName: '',
    taxCode: '',
    address: '',
    phone: '',
    email: '',
    website: '',
    representativeName: '',
    representativeTitle: 'Giám đốc',
  },
  leave: { baseDays: 12, seniorityYears: 5, accrual: 'YEARLY', carryOverMax: 5, carryOverExpireMonth: 3, allowNegative: false },
  attendance: { defaultShiftId: '', workDays: '1,2,3,4,5', allowedIps: '', maxLatePerMonth: 0 },
  contract: { numberFormat: '{seq}/{year}/HĐLĐ', seqLength: 3, remindDays: '30,15,7', defaultWorkLocation: '' },
  branding: {
    appName: 'eHRM',
    primaryColor: '#0049EA',
    loginTitle: 'Đăng nhập',
    loginSubtitle: 'Dùng email công ty mà quản trị viên đã cấp',
    appUrl: '',
    logoUrl: '',
    faviconUrl: '',
    loginImageUrl: '',
  },
  employee: {
    codePrefix: 'NV',
    codeLength: 4,
    probationMonths: 2,
    probationRemindDays: 7,
    reminderHour: 8,
    certificateRemindDays: 30,
    avatarMaxMB: 2,
    defaultNationality: 'Việt Nam',
  },
  mail: {
    enabled: false,
    host: '',
    port: 587,
    secure: false,
    user: '',
    pass: '',
    fromName: '',
    fromEmail: '',
  },
  security: {
    passwordMinLength: 8,
    passwordRequireUpper: false,
    passwordRequireNumber: true,
    passwordRequireSymbol: false,
    sessionHours: 24,
    maxLoginAttempts: 5,
    lockMinutes: 15,
  },
};
