// 营业日期：按北京时间计算。演示或截图时可用 TXJ_TODAY=2026-12-18 固定「今天」。
const TZ = "Asia/Shanghai";

export function today() {
  if (process.env.TXJ_TODAY) return process.env.TXJ_TODAY;
  return dateOf(new Date());
}

/** Date → 'YYYY-MM-DD'（北京时间） */
export function dateOf(d) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
  return p; // en-CA 输出 2026-12-18
}

/** 'HH:MM:SS'（北京时间） */
export function timeOf(d) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(d));
}

export function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** 两个日期之间的天数（b - a） */
export function diffDays(a, b) {
  const p = (s) => Date.UTC(...s.split("-").map((x, i) => (i === 1 ? x - 1 : +x)));
  return Math.round((p(b) - p(a)) / 86400000);
}

/** 某营业日某个时刻（北京时间）的时间戳 */
export function at(date, hhmmss = "12:00:00") {
  return Date.parse(`${date}T${hhmmss}+08:00`);
}

export const md = (date) => `${+date.slice(5, 7)}月${+date.slice(8, 10)}日`;
export const slash = (date) => `${+date.slice(5, 7)}/${+date.slice(8, 10)}`;
