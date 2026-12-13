/** Giờ Việt Nam (UTC+7, không đổi giờ mùa hè) dùng cho mọi phép tính chấm công */
export const VN_OFFSET = 7 * 3_600_000;

/** 'YYYY-MM-DD' theo giờ Việt Nam */
export const vnDate = (d: Date) => new Date(d.getTime() + VN_OFFSET).toISOString().slice(0, 10);
/** 'HH:mm' theo giờ Việt Nam */
export const vnTime = (d: Date) => new Date(d.getTime() + VN_OFFSET).toISOString().slice(11, 16);
/** Ghép ngày + giờ Việt Nam thành Date */
export const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+07:00`);
export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** 1 = Thứ 2 … 7 = Chủ nhật */
export const isoWeekday = (date: string) => {
  const w = new Date(`${date}T00:00:00Z`).getUTCDay();
  return w === 0 ? 7 : w;
};
export const minutes = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60_000);
export const monthDays = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};
export const parseDays = (s: string) => new Set((s || '').split(',').map((x) => Number(x.trim())).filter((x) => x >= 1 && x <= 7));

/** IP v4 nằm trong danh sách (IP đơn hoặc CIDR); danh sách trống = cho phép */
export function ipAllowed(ip: string, list: string) {
  const items = (list || '').split(/[\s,;]+/).filter(Boolean);
  if (!items.length) return true;
  const clean = ip.replace(/^::ffff:/, '');
  const toInt = (x: string) => x.split('.').reduce((a, p) => (a << 8) + (Number(p) & 255), 0) >>> 0;
  for (const it of items) {
    if (it === clean) return true;
    const [base, bits] = it.split('/');
    if (bits && /^\d+\.\d+\.\d+\.\d+$/.test(base) && /^\d+\.\d+\.\d+\.\d+$/.test(clean)) {
      const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0;
      if ((toInt(base) & mask) === (toInt(clean) & mask)) return true;
    }
  }
  return false;
}
