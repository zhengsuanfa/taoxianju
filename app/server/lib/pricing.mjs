// 计价与会员结算（#17 下单、#21 积分与生日券共用）。
// 原则：金额永远由服务端按「当前菜单价格」重新计算，前端传来的价格只用于比对——
//   · 菜品售罄 → 不能下单；
//   · 前端看到的价格与当前价格不同（店主刚改价）→ 返回 price_changed，让顾客重新确认；
//   · 下单成功后，订单里保存价格快照，之后再改价不影响已成单金额。
// 会员：生日券满 18 减 5；每 100 积分抵 1 元（按整百使用）；每实付 1 元积 1 分（向下取整）。
import { col } from "../store.mjs";
import { today } from "../clock.mjs";

export const RULES = { couponMin: 18, couponValue: 5, pointsPerYuan: 100, earnPerYuan: 1 };

export class QuoteError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const money = (n) => Math.round(n * 100) / 100;

/**
 * 报价（不落库）。
 * @param {{ shopId:string, lines:{id:string, qty:number, price?:number, options?:string[]}[], mode?:'dine'|'pack',
 *           memberId?:string, couponId?:string, usePoints?:number }} input  usePoints = 想用的积分（取整百）
 */
export function quote(input) {
  const shopId = String(input.shopId || "txj");
  const menu = col("menu").all((m) => m.shopId === shopId);
  const byId = new Map(menu.map((m) => [m.id, m]));
  const issues = [];
  const lines = [];
  for (const raw of Array.isArray(input.lines) ? input.lines.slice(0, 30) : []) {
    const qty = Math.max(0, Math.min(20, Math.floor(Number(raw.qty) || 0)));
    if (!qty) continue;
    const m = byId.get(String(raw.id));
    if (!m) {
      issues.push({ id: raw.id, code: "missing", message: "菜品已下架" });
      continue;
    }
    if (m.soldOut) issues.push({ id: m.id, name: m.name, code: "sold_out", message: `${m.name}已售罄` });
    if (raw.price != null && Number(raw.price) !== m.price)
      issues.push({ id: m.id, name: m.name, code: "price_changed", message: `${m.name}已调价：¥${raw.price} → ¥${m.price}`, was: Number(raw.price), now: m.price });
    const options = (Array.isArray(raw.options) ? raw.options : []).map(String).filter((o) => m.options?.includes(o)).slice(0, 6);
    lines.push({ id: m.id, key: m.key, name: m.name, price: m.price, qty, options, amount: money(m.price * qty), img: m.img });
  }
  const subtotal = money(lines.reduce((s, l) => s + l.amount, 0));
  const packFee = 0;

  // 会员优惠
  let member = null, coupon = null, points = 0, pointsValue = 0;
  if (input.memberId) {
    member = col("members").get(String(input.memberId));
    if (!member || member.shopId !== shopId) issues.push({ code: "no_member", message: "会员不存在" });
  }
  if (member && input.couponId) {
    const c = (member.coupons || []).find((x) => x.id === input.couponId);
    const todayStr = today();
    if (!c) issues.push({ code: "coupon_missing", message: "优惠券不存在" });
    else if (c.usedAt) issues.push({ code: "coupon_used", message: "这张券已使用，不能重复核销" });
    else if (c.expires < todayStr) issues.push({ code: "coupon_expired", message: "这张券已过期" });
    else if (subtotal < c.min) issues.push({ code: "coupon_min", message: `满 ${c.min} 元可用，还差 ¥${money(c.min - subtotal)}` });
    else coupon = { id: c.id, name: c.name, value: c.value };
  }
  const afterCoupon = subtotal - (coupon?.value || 0);
  if (member && input.usePoints) {
    const want = Math.floor(Number(input.usePoints) / RULES.pointsPerYuan) * RULES.pointsPerYuan;
    // 不能超过余额；抵扣后至少实付 1 元
    const cap = Math.min(member.points, Math.max(0, Math.floor(afterCoupon - 1)) * RULES.pointsPerYuan);
    points = Math.max(0, Math.min(want, Math.floor(cap / RULES.pointsPerYuan) * RULES.pointsPerYuan));
    pointsValue = points / RULES.pointsPerYuan;
    if (want > member.points) issues.push({ code: "points_short", message: `积分不足：可用 ${member.points} 分` });
  }
  const total = money(afterCoupon - pointsValue + packFee);
  const pointsEarned = member ? Math.floor(total * RULES.earnPerYuan) : 0;
  return {
    shopId,
    mode: input.mode === "pack" ? "pack" : "dine",
    lines,
    count: lines.reduce((s, l) => s + l.qty, 0),
    subtotal,
    packFee,
    discount: coupon || points ? { couponId: coupon?.id || null, couponName: coupon?.name || "", coupon: coupon?.value || 0, points, pointsValue } : null,
    total,
    member: member ? { id: member.id, nick: member.nick, points: member.points, pointsAfter: member.points - points + pointsEarned } : null,
    pointsEarned,
    issues,
    ok: lines.length > 0 && !issues.length,
  };
}

/** 下单成功后结算会员：扣积分、核销券、记获得积分（一次完成，写积分流水） */
export function settleMember(order) {
  if (!order.memberId) return null;
  const members = col("members");
  const m = members.get(order.memberId);
  if (!m) return null;
  const d = order.discount || {};
  const log = col("points");
  const at = order.submitAt || Date.now();
  if (d.points) log.insert({ id: "pt-use-" + order.id, memberId: m.id, delta: -d.points, reason: "积分抵扣", orderId: order.id, date: order.date, at });
  if (order.pointsEarned) log.insert({ id: "pt-earn-" + order.id, memberId: m.id, delta: order.pointsEarned, reason: "消费获得", orderId: order.id, date: order.date, at: at + 1 });
  return members.update(m.id, (x) => ({
    ...x,
    points: x.points - (d.points || 0) + (order.pointsEarned || 0),
    coupons: (x.coupons || []).map((c) => (c.id === d.couponId ? { ...c, usedAt: at, orderId: order.id } : c)),
  }));
}

/** 订单取消或全额退款：退回积分与券、扣回获得的积分 */
export function reverseMember(order) {
  if (!order.memberId) return null;
  const d = order.discount || {};
  const log = col("points");
  const at = Date.now();
  if (d.points) log.insert({ id: "pt-back-" + order.id, memberId: order.memberId, delta: d.points, reason: "取消退回", orderId: order.id, date: order.date, at });
  if (order.pointsEarned) log.insert({ id: "pt-void-" + order.id, memberId: order.memberId, delta: -order.pointsEarned, reason: "取消扣回", orderId: order.id, date: order.date, at: at + 1 });
  return col("members").update(order.memberId, (x) => ({
    ...x,
    points: x.points + (d.points || 0) - (order.pointsEarned || 0),
    coupons: (x.coupons || []).map((c) => (c.orderId === order.id ? { ...c, usedAt: null, orderId: null } : c)),
  }));
}
