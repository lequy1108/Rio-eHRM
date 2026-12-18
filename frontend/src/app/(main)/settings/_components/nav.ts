import { Building2, CalendarDays, FileSignature, FormInput, Mail, Palette, Palmtree, ShieldCheck, UserCheck, Users, Timer, Workflow } from 'lucide-react';

/** Các mục trong trang Cài đặt và quyền cần có */
export const SETTINGS_NAV = [
  { href: '/settings/company', label: 'Thông tin công ty', icon: Building2, perm: 'settings.manage' },
  { href: '/settings/branding', label: 'Giao diện', icon: Palette, perm: 'settings.manage' },
  { href: '/settings/employee', label: 'Quy tắc nhân sự', icon: UserCheck, perm: 'settings.manage' },
  { href: '/settings/holidays', label: 'Ngày nghỉ lễ', icon: CalendarDays, perm: 'settings.manage' },
  { href: '/settings/contracts', label: 'Hợp đồng', icon: FileSignature, perm: 'contracts.manage' },
  { href: '/settings/custom-fields', label: 'Trường tuỳ chỉnh', icon: FormInput, perm: 'settings.manage' },
  { href: '/settings/attendance', label: 'Chấm công', icon: Timer, perm: 'attendance.manage' },
  { href: '/settings/leave', label: 'Nghỉ phép', icon: Palmtree, perm: 'leave.manage' },
  { href: '/settings/approval-flows', label: 'Luồng phê duyệt', icon: Workflow, perm: 'approvals.manage' },
  { href: '/settings/roles', label: 'Vai trò và quyền', icon: Users, perm: 'roles.manage' },
  { href: '/settings/security', label: 'Bảo mật', icon: ShieldCheck, perm: 'settings.manage' },
  { href: '/settings/mail', label: 'Email', icon: Mail, perm: 'settings.manage' },
] as const;
