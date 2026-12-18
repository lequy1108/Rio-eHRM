import {
  Briefcase,
  Building2,
  FileSignature,
  FileText,
  Clock,
  CalendarClock,
  CalendarDays,
  Palmtree,
  Wallet,
  Timer,
  Inbox,
  LayoutDashboard,
  ListTree,
  Network,
  Settings,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Cần MỘT trong các quyền này để thấy menu. Bỏ trống = ai đăng nhập cũng xem được */
  anyOf?: string[];
  /** Từ khoá phụ cho ô tìm kiếm nhanh Ctrl+K */
  keywords?: string;
  /** Hiện số đếm cạnh menu */
  badge?: 'pendingApprovals';
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Menu chính. Thêm module mới: thêm 1 dòng vào nhóm phù hợp.
 * Quyền ở đây chỉ để ẩn menu; backend vẫn kiểm tra quyền thật.
 */
export const NAV: NavGroup[] = [
  {
    label: 'Tổng quan',
    items: [{ href: '/dashboard', label: 'Bảng điều khiển', icon: LayoutDashboard, keywords: 'dashboard trang chu' }],
  },
  {
    label: 'Phê duyệt',
    items: [
      { href: '/approvals', label: 'Chờ tôi duyệt', icon: Inbox, badge: 'pendingApprovals', keywords: 'phe duyet don cho duyet uy quyen' },
      { href: '/requests', label: 'Đơn của tôi', icon: FileText, keywords: 'don tu de nghi cap nhat thong tin' },
    ],
  },
  {
    label: 'Chấm công',
    items: [
      { href: '/attendance/me', label: 'Chấm công của tôi', icon: Timer, keywords: 'cham cong check in vao ra giai trinh' },
      { href: '/attendance', label: 'Bảng công', icon: CalendarClock, anyOf: ['attendance.view'], keywords: 'bang cong thang chot cong' },
      { href: '/attendance/shifts', label: 'Ca làm việc', icon: Clock, anyOf: ['attendance.manage'], keywords: 'ca lam viec gan ca' },
    ],
  },
  {
    label: 'Nghỉ phép',
    items: [
      { href: '/leave', label: 'Nghỉ phép của tôi', icon: Palmtree, keywords: 'nghi phep don nghi phep nam xin nghi' },
      { href: '/leave/calendar', label: 'Lịch nghỉ', icon: CalendarDays, keywords: 'lich nghi ai nghi team' },
      { href: '/leave/balances', label: 'Quỹ phép', icon: Wallet, anyOf: ['leave.manage'], keywords: 'quy phep ton phep dieu chinh bao cao' },
    ],
  },
  {
    label: 'Nhân sự',
    items: [
      { href: '/employees', label: 'Nhân viên', icon: Users, anyOf: ['employees.view'], keywords: 'nhan vien ho so' },
      { href: '/org-chart', label: 'Sơ đồ tổ chức', icon: Network, anyOf: ['employees.view'], keywords: 'so do to chuc quan ly cap tren cap duoi' },
      { href: '/departments', label: 'Phòng ban', icon: Building2, keywords: 'phong ban to chuc' },
      { href: '/positions', label: 'Chức vụ', icon: Briefcase, keywords: 'chuc vu cap bac' },
      {
        href: '/contracts',
        label: 'Hợp đồng',
        icon: FileSignature,
        anyOf: ['contracts.view'],
        keywords: 'hop dong lao dong gia han het han phu luc',
      },
    ],
  },
  {
    label: 'Hệ thống',
    items: [
      { href: '/catalogs', label: 'Danh mục', icon: ListTree, anyOf: ['catalogs.manage'], keywords: 'danh muc dan toc ton giao ngan hang tinh thanh' },
      { href: '/users', label: 'Tài khoản', icon: UserCog, anyOf: ['users.manage'], keywords: 'tai khoan dang nhap user' },
      {
        href: '/settings',
        label: 'Cài đặt',
        icon: Settings,
        anyOf: ['settings.manage', 'roles.manage', 'contracts.manage', 'approvals.manage', 'attendance.manage'],
        keywords: 'cai dat cau hinh cong ty logo mau email bao mat phan quyen vai tro truong tuy chinh',
      },
    ],
  },
];

export function canSee(item: NavItem, can: (...p: string[]) => boolean) {
  if (!item.anyOf?.length) return true;
  return item.anyOf.some((p) => can(p));
}

/** Tìm mục menu tương ứng với đường dẫn hiện tại (khớp dài nhất, vd /attendance/me thắng /attendance) */
export function findNavItem(pathname: string) {
  let best: NavItem | undefined;
  for (const g of NAV) {
    for (const i of g.items) {
      if ((pathname === i.href || pathname.startsWith(i.href + '/')) && (!best || i.href.length > best.href.length)) best = i;
    }
  }
  return best;
}
