// #21 老顾客复购助手（街坊会员）业务接口。
//
// 顾客（凭本机会员号）：入会、街坊卡、积分流水、生日月、到店提醒的同意与退订、我收到的提醒、会员订单的核销详情。
// 店主（登录后，只看本店）：复购率统计、会员名单（只有会员编号与汇总）、到店提醒的预览与发送、发送记录、同意 / 退订审计。
//
// 红线「未经顾客同意不发任何消息」：所有发消息的代码路径只经过 sendMessage()，它每次都重新读取会员最新的同意状态，
// 没有对应渠道的同意一律拦截（不写入会员收件箱）；还按顾客选的频率与时段发送，退订后排队中的提醒立即作废。
// 入会不等于订阅：新会员所有渠道默认关闭。会员只有编号，没有姓名、手机号、地址。
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { HttpError } from "../app.mjs";
import { col, nextSeq, uid } from "../store.mjs";
import { publish } from "../bus.mjs";
import { today, addDays, at, timeOf, dateOf } from "../clock.mjs";
import { RULES } from "../lib/pricing.mjs";
import { scanRedline, scanPII } from "../guard.mjs";
import { birthdayCoupon, DEMO_MEMBER } from "../seed/members.mjs";
import { templateText, templates, storeFacts } from "../tasks/t21.mjs";
import "../seed/index.mjs"; // 共用种子（会员、积分、订单、消息）与 #21 重置

/* ---------- 规则常量 ---------- */
export const CHANNELS = { wechat: "微信服务通知", sms: "短信", phone: "电话" };
/** 本店不收集手机号：短信和电话提醒不开通，只能选微信服务通知（模拟） */
export const OPEN_CHANNELS = ["wechat"];
export const FREQS = { "每月 1 次": 1, "每月 2 次": 2 };
export const WINDOWS = { "11:00 – 12:00": "午市前", "17:00 – 18:00": "晚市前", "10:30 – 20:30": "营业时间内" };
export const TOPIC = "到店用餐提醒";
export const FOOTER = "（可在陶仙居会员页「到店提醒」一键退订）";
/** 模板正文（按门店资料与会员规则生成；店主没写正文、模型不可用时用） */
export const defaultText = (shopId = "txj", audience = "all") => templateText(audience, storeFacts(shopId));
const DEFAULT_CONSENT = () => ({
  wechat: { on: false, at: null },
  sms: { on: false, at: null },
  phone: { on: false, at: null },
  topic: TOPIC,
  freq: "每月 1 次",
  window: "11:00 – 12:00",
});
const INVALID = new Set(["cancelled", "refunded"]);
export const isValidOrder = (o) => !INVALID.has(o.status);

/** 「现在」：营业日 + 北京时间时刻（TXJ_TODAY 固定日期时也一致） */
export const nowMs = () => {
  const t = Date.now();
  return at(today(), timeOf(t)) + (t % 1000);
};
/** 新的在前；同一时刻按写入顺序倒排 */
const newestFirst = (list, key = "at") =>
  list
    .map((x, i) => [x, i])
    .sort((a, b) => (b[0][key] || 0) - (a[0][key] || 0) || b[1] - a[1])
    .map(([x]) => x);
const month = (d) => +d.slice(5, 7);
const pad = (n, w = 2) => String(n).padStart(w, "0");
const money = (n) => Math.round(n * 100) / 100;

/* ---------- 会员与本机密钥 ---------- */
const hashKey = (k) => createHash("sha256").update(String(k)).digest("hex");

export function getMember(id) {
  const m = col("members").get(String(id || ""));
  if (!m) throw new HttpError(404, "no_member", "没有找到这个会员号（演示数据可能已重置），请重新入会。");
  return m;
}

/** 改设置只能由会员本人的手机发起（入会时发给本机的密钥）。公开的演示会员 M0618 例外。 */
function checkKey(m, key) {
  if (m.demo) return;
  if (!m.keyHash) throw new HttpError(403, "readonly", "这是模拟会员，只能查看，不能代为修改设置。");
  const a = Buffer.from(hashKey(key || ""), "hex");
  const b = Buffer.from(m.keyHash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, "not_owner", "只有会员本人的手机可以修改这项设置。");
}

function parseMonth(v) {
  if (v === null || v === undefined || v === "" || v === 0 || v === "0") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new HttpError(400, "bad_month", "生日月只能是 1–12 月，或者不填。");
  return n;
}

function ownerTopic(shopId) {
  const s = col("shops").get(shopId);
  return s?.ownerId ? "owner:" + s.ownerId : null;
}

function notify(m, what, extra = {}) {
  publish("member:" + m.id, "member.update", { id: m.id, what, ...extra });
  const t = ownerTopic(m.shopId);
  if (t) publish(t, "member." + what, { id: m.id });
}

/** 同意 / 退订 / 入会 / 生日月审计（存在 messages 集合，kind = consent；随 #21 重置一起清空） */
function audit(m, action, detail = {}) {
  const ts = nowMs();
  return col("messages").insert({
    id: uid("cs-"),
    kind: "consent",
    shopId: m.shopId,
    memberId: m.id,
    action,
    channel: detail.channel || null,
    detail,
    by: "会员本人（会员页）",
    at: ts,
    date: dateOf(ts),
  });
}

const consentOn = (m, channel) => Boolean(m?.consent?.[channel]?.on);
const channelsOn = (m) => Object.keys(CHANNELS).filter((k) => consentOn(m, k));

export function consentText(channel, freq, window) {
  return `我同意陶仙居通过${CHANNELS[channel]}向我发送「${TOPIC}」，${freq}，只在 ${window} 发送；可随时一键退订。`;
}

/* ---------- 视图 ---------- */
function couponView(c, d = today()) {
  return { ...c, status: c.usedAt ? "used" : c.expires < d ? "expired" : "usable" };
}

function consentView(m) {
  const c = { ...DEFAULT_CONSENT(), ...(m.consent || {}) };
  const channels = channelsOn(m);
  return {
    wechat: c.wechat,
    sms: c.sms,
    phone: c.phone,
    topic: c.topic,
    freq: c.freq,
    window: c.window,
    channels,
    subscribed: channels.length > 0,
    updatedAt: c.updatedAt || null,
    unsubscribedAt: c.unsubscribedAt || null,
  };
}

/** 积分流水（按时间正序）并算出每笔之后的余额 */
function pointsLog(id) {
  let s = 0;
  return col("points")
    .all((p) => p.memberId === id)
    .map((p, i) => ({ ...p, _i: i }))
    .sort((a, b) => (a.at || 0) - (b.at || 0) || a._i - b._i)
    .map(({ _i, ...p }) => ({ ...p, balance: (s += p.delta) }));
}

function memberOrders(id) {
  return col("orders")
    .all((o) => o.memberId === id)
    .sort((a, b) => (b.submitAt || 0) - (a.submitAt || 0));
}

/** 「再来一份上次点的」：按当前菜单价格重算，售罄的菜不放进餐篮 */
function reorderOf(m) {
  const o = memberOrders(m.id).find(isValidOrder);
  if (!o) return null;
  const menu = new Map(col("menu").all((x) => x.shopId === m.shopId).map((x) => [x.id, x]));
  const lines = (o.lines || [])
    .map((l) => {
      const it = menu.get(l.id);
      if (!it) return null;
      return { id: it.id, key: it.key, name: it.name, qty: l.qty, price: it.price, options: (l.options || []).filter((op) => it.options?.includes(op)), soldOut: Boolean(it.soldOut), img: it.img };
    })
    .filter(Boolean);
  const ok = lines.filter((l) => !l.soldOut);
  return { orderId: o.id, no: o.no, date: o.date, lines, subtotal: money(ok.reduce((s, l) => s + l.price * l.qty, 0)), available: ok.length };
}

export function memberView(m) {
  const d = today();
  const coupons = (m.coupons || []).map((c) => couponView(c, d));
  const valid = memberOrders(m.id).filter(isValidOrder);
  return {
    id: m.id,
    shopId: m.shopId,
    nick: m.nick,
    joinedAt: m.joinedAt,
    birthMonth: m.birthMonth ?? null,
    points: m.points,
    pointsValue: Math.floor(m.points / RULES.pointsPerYuan),
    coupons,
    couponCount: coupons.filter((c) => c.status === "usable").length,
    consent: consentView(m),
    demo: Boolean(m.demo),
    visits: valid.length,
    lastVisit: valid[0]?.date || null,
  };
}

function pointView(p, orders) {
  const o = p.orderId ? orders.get(p.orderId) : null;
  return {
    id: p.id,
    delta: p.delta,
    reason: p.reason,
    date: p.date,
    at: p.at,
    balance: p.balance,
    orderId: p.orderId || null,
    orderNo: o?.no || null,
    redeem: Boolean(o && (o.discount?.coupon || o.discount?.points)),
  };
}

function orderView(o) {
  return {
    id: o.id,
    no: o.no,
    date: o.date,
    mode: o.mode,
    table: o.table,
    status: o.status,
    lines: (o.lines || []).map((l) => ({ id: l.id, key: l.key, name: l.name, price: l.price, qty: l.qty, options: l.options || [], amount: l.amount, img: l.img || `art/dish/${l.key}.jpg` })),
    subtotal: o.subtotal,
    discount: o.discount || null,
    total: o.total,
    pointsEarned: o.pointsEarned || 0,
    submitAt: o.submitAt,
    source: o.source || "",
  };
}

/** 一笔订单的积分变动：原有 → 抵扣 → 获得 → 剩余（按积分流水的余额推算） */
function pointsChange(m, o) {
  const log = pointsLog(m.id);
  const i = log.findIndex((p) => p.orderId === o.id);
  const before = i < 0 ? null : i === 0 ? 0 : log[i - 1].balance;
  const used = o.discount?.points || 0;
  const earned = o.pointsEarned || 0;
  const reversed = log.some((p) => p.orderId === o.id && (p.reason === "取消退回" || p.reason === "取消扣回"));
  return { before, used, earned, after: before === null ? null : before - used + earned, reversed, current: m.points };
}

/* ---------- 发消息：唯一出口 ---------- */
function parseWindow(w) {
  const m = /(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/.exec(String(w || ""));
  if (!m) return [11 * 60, 12 * 60];
  return [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]];
}
const hhmm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}:00`;

/** 按顾客选的时段算发送时刻：时段内立即发，时段前排到今天，时段后排到明天 */
export function nextSlot(window, now = nowMs()) {
  const [s, e] = parseWindow(window);
  const d = dateOf(now);
  const [h, mi] = timeOf(now).split(":").map(Number);
  const cur = h * 60 + mi;
  if (cur >= s && cur < e) return now;
  if (cur < s) return at(d, hhmm(s));
  return at(addDays(d, 1), hhmm(s));
}

/**
 * 唯一的发消息出口。每次都重新读取会员最新的同意状态（不用调用方传来的旧对象）。
 *   · 没有这个渠道的同意 → blocked，不写入会员收件箱；
 *   · 超过顾客选的频率（每月 N 次，按自然月）→ limited；
 *   · 在顾客选的接收时段内 → sent；时段外 → scheduled（到点时再经过本函数检查一次同意，退订了就作废）。
 * dryRun = true 只做判断不落库（店主发送前预览）。
 * @returns {{ status: "sent"|"scheduled"|"blocked"|"limited"|"skip", reason?: string, message?: object, sendAt?: number }}
 */
export function sendMessage(member, msg = {}, { now = nowMs(), dryRun = false } = {}) {
  const id = typeof member === "string" ? member : member?.id;
  const m = col("members").get(String(id || ""));
  const box = col("messages");

  // 排队中的提醒到点：再检查一次同意
  if (msg.pendingId) {
    const p = box.get(msg.pendingId);
    if (!p || p.kind !== "remind" || p.status !== "scheduled") return { status: "skip" };
    if (!m || !consentOn(m, p.channel)) {
      box.update(p.id, { status: "cancelled", cancelledAt: now, cancelReason: "顾客已退订，未发送" });
      return { status: "blocked", reason: "no_consent" };
    }
    if (p.sendAt > now) return { status: "scheduled", sendAt: p.sendAt };
    const done = box.update(p.id, { status: "sent", sentAt: p.sendAt });
    publish("member:" + m.id, "member.message", { id: p.id, status: "sent" });
    return { status: "sent", message: done };
  }

  if (!m) return { status: "blocked", reason: "no_member" };
  const channel = String(msg.channel || "wechat");
  if (!CHANNELS[channel]) return { status: "blocked", reason: "bad_channel" };
  if (!consentOn(m, channel)) return { status: "blocked", reason: channelsOn(m).length ? "channel_off" : "no_consent" };

  const c = m.consent;
  const slot = nextSlot(c.window, now);
  const mon = dateOf(slot).slice(0, 7);
  const limit = FREQS[c.freq] || 1;
  const used = box.count((x) => x.kind === "remind" && x.memberId === m.id && (x.status === "sent" || x.status === "scheduled") && x.month === mon);
  if (used >= limit) return { status: "limited", reason: "freq", month: mon };

  const status = slot <= now ? "sent" : "scheduled";
  if (dryRun) return { status, sendAt: slot, dryRun: true };
  const doc = {
    id: uid("msg-"),
    kind: "remind",
    shopId: m.shopId,
    memberId: m.id,
    campaignId: msg.campaignId || null,
    channel,
    title: msg.title || TOPIC,
    text: String(msg.text || defaultText(m.shopId) + FOOTER),
    status,
    createdAt: now,
    sendAt: slot,
    sentAt: status === "sent" ? now : null,
    month: mon,
    date: dateOf(slot),
    consentAt: c[channel].at,
    simulated: true,
  };
  box.insert(doc);
  publish("member:" + m.id, "member.message", { id: doc.id, status });
  return { status, message: doc, sendAt: slot };
}

/** 到点的排队提醒逐条交给 sendMessage 再检查一次同意 */
export function flushDue(now = nowMs()) {
  const due = col("messages").all((x) => x.kind === "remind" && x.status === "scheduled" && x.sendAt <= now);
  for (const d of due) sendMessage(d.memberId, { pendingId: d.id }, { now });
  return due.length;
}

/** 生日月到了自动发券：生日月是本月、今年还没领过的会员补发一张（每人每年一张；只发券，不发消息） */
export function issueBirthdayCoupons(d = today()) {
  const mon = month(d);
  const year = d.slice(0, 4);
  let n = 0;
  for (const m of col("members").all((x) => x.birthMonth === mon)) {
    if ((m.coupons || []).some((x) => x.type === "birthday" && String(x.issuedAt).slice(0, 4) === year)) continue;
    const coupon = birthdayCoupon(m.id, d);
    col("members").update(m.id, (x) => ({ ...x, coupons: [...(x.coupons || []), coupon] }));
    publish("member:" + m.id, "member.update", { id: m.id, reason: "birthday" });
    n++;
  }
  return n;
}

// 每分钟检查一次排队的提醒（开发热更新后用最新的函数）
const G = (globalThis.__txj21 ||= {});
G.flush = () => {
  flushDue();
  if (G.couponDay !== today()) {
    G.couponDay = today();
    issueBirthdayCoupons();
  }
};
if (!G.timer) {
  G.timer = setInterval(() => {
    try {
      G.flush?.();
    } catch {}
  }, 60000);
  G.timer.unref?.();
}

/* ---------- 复购率 ---------- */
/**
 * 复购率口径：窗口 [今天-(days-1), 今天]；有效订单 = 状态不是取消 / 全额退款；
 * 分母 = 窗口内有 ≥1 笔有效订单的会员（按会员号去重）；分子 = 其中有 ≥2 笔有效订单的会员。
 */
export function repurchaseStats(shopId, days = 30, d0 = today()) {
  const n = Math.max(1, Math.min(366, Math.floor(Number(days) || 30)));
  const from = addDays(d0, -(n - 1));
  const to = d0;
  const ids = new Set(col("members").all((m) => m.shopId === shopId).map((m) => m.id));
  const orders = col("orders").all((o) => o.shopId === shopId && o.memberId && ids.has(o.memberId) && o.date >= from && o.date <= to);
  const per = new Map();
  const touched = new Set();
  let cancelled = 0, refunded = 0, valid = 0;
  for (const o of orders) {
    touched.add(o.memberId);
    if (o.status === "cancelled") cancelled++;
    else if (o.status === "refunded") refunded++;
    else {
      valid++;
      per.set(o.memberId, (per.get(o.memberId) || 0) + 1);
    }
  }
  const counts = [...per.values()];
  const consumers = per.size;
  const repeaters = counts.filter((k) => k >= 2).length;
  const once = consumers - repeaters;
  const rate = consumers ? repeaters / consumers : 0;
  const pct = Math.round(rate * 1000) / 10;
  const dist = [
    { k: "1 次", n: counts.filter((k) => k === 1).length },
    { k: "2 次", n: counts.filter((k) => k === 2).length },
    { k: "3 次", n: counts.filter((k) => k === 3).length },
    { k: "4 次及以上", n: counts.filter((k) => k >= 4).length },
  ];
  return {
    shopId,
    days: n,
    from,
    to,
    members: ids.size,
    consumers,
    repeaters,
    once,
    rate: pct,
    rateExact: rate,
    formula: `${repeaters} ÷ ${consumers} = ${pct}%`,
    dist,
    orders: { total: orders.length, valid, cancelled, refunded },
    onlyInvalid: [...touched].filter((id) => !per.has(id)).length,
    definition: {
      window: `${from} 至 ${to}（含首尾，共 ${n} 天）`,
      valid: "有效订单 = 状态不是「已取消」或「全额退款」的会员订单",
      denominator: "分母 = 期内有至少 1 笔有效订单的会员（按会员号去重）",
      numerator: "分子 = 其中期内有至少 2 笔有效订单的会员",
    },
    perMember: per,
  };
}

function statsOut(s) {
  const { perMember, ...rest } = s;
  return rest;
}

/* ---------- 店主：提醒正文校验 ---------- */
const plain = (raw) =>
  String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(FOOTER, "")
    .trim();

function remindText(raw, fallback) {
  let t = plain(raw);
  if (!t) t = fallback;
  if (t.length > 80) throw new HttpError(400, "too_long", `提醒正文请控制在 80 字以内（现在 ${t.length} 字）。`);
  const red = scanRedline(t);
  if (red.length) throw new HttpError(400, "redline", "提醒里有不能用的词：" + [...new Set(red.map((h) => h.word))].join("、") + "。", { hits: red });
  const pii = scanPII(t);
  if (pii.length) throw new HttpError(400, "pii", "提醒是群发的，不能带顾客个人信息（" + [...new Set(pii.map((h) => h.kind))].join("、") + "）。");
  return t + FOOTER;
}

/**
 * 正文来源由服务端判定，不只听页面的：
 *   · 没写正文（用模板）或正文和门店任一模板逐字相同 → template；
 *   · 页面说明是模型当场起草且店主没改过 → ai（记下模型名）；
 *   · 其余（店主自己写、或改过模型 / 模板的文字）→ owner。
 */
export function textSourceOf(rawText, claimed, shopId) {
  const t = plain(rawText);
  if (!t || Object.values(templates(shopId)).includes(t)) return "template";
  return claimed === "ai" ? "ai" : "owner";
}

/** 发送记录视图：早期记录里的 "rule" 就是模板；"owner" 但正文是模板原文的也按模板显示 */
function campaignView(x) {
  const src = x.textSource === "rule" ? "template" : x.textSource || "owner";
  return { ...x, textSource: src === "owner" ? textSourceOf(x.text, "owner", x.shopId) : src };
}

function lastVisitMap(shopId) {
  const last = new Map();
  for (const o of col("orders").all((x) => x.shopId === shopId && x.memberId && isValidOrder(x))) {
    if (!last.has(o.memberId) || last.get(o.memberId) < o.date) last.set(o.memberId, o.date);
  }
  return last;
}

function audienceOf(shopId, audience) {
  const all = col("members").all((m) => m.shopId === shopId);
  if (audience !== "lapsed") return all;
  const since = addDays(today(), -13);
  const last = lastVisitMap(shopId);
  return all.filter((m) => !last.has(m.id) || last.get(m.id) < since);
}

const AUDIENCE = { all: "全部会员", lapsed: "近 14 天没来过的会员" };

function campaignLive(c) {
  const list = col("messages").all((x) => x.kind === "remind" && x.campaignId === c.id);
  return {
    sent: list.filter((x) => x.status === "sent").length,
    scheduled: list.filter((x) => x.status === "scheduled").length,
    cancelled: list.filter((x) => x.status === "cancelled").length,
  };
}

/* ---------- 路由 ---------- */
export default [
  /* ===== 店主（放在 /members/:id 前面） ===== */
  [
    "GET",
    "/members/stats",
    (c) => {
      const o = c.need(c.query.shop || undefined);
      return { stats: statsOut(repurchaseStats(o.shopId, c.query.days || 30)), today: today() };
    },
  ],
  [
    "GET",
    "/members/stats.csv",
    (c) => {
      const o = c.need(c.query.shop || undefined);
      const s = repurchaseStats(o.shopId, c.query.days || 30);
      const rows = [["会员编号", `期内有效订单数（${s.from}~${s.to}）`, "是否复购"]];
      for (const [id, k] of [...s.perMember].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) rows.push([id, k, k >= 2 ? "是" : "否"]);
      rows.push([]);
      rows.push(["消费会员（分母）", s.consumers]);
      rows.push(["复购会员（分子）", s.repeaters]);
      rows.push(["复购率", s.rate + "%"]);
      rows.push(["剔除：已取消订单", s.orders.cancelled]);
      rows.push(["剔除：全额退款订单", s.orders.refunded]);
      const body = "\ufeff" + rows.map((r) => r.join(",")).join("\r\n");
      return new Response(body, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "cache-control": "no-store",
          "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`复购率核对-近${s.days}天-${s.to}.csv`)}`,
        },
      });
    },
  ],
  [
    "GET",
    "/members/list",
    (c) => {
      const o = c.need(c.query.shop || undefined);
      const days = Math.max(1, Math.min(366, Number(c.query.days) || 30));
      const s = repurchaseStats(o.shopId, days);
      const last = lastVisitMap(o.shopId);
      const filter = String(c.query.filter || "all");
      const d = today();
      let rows = col("members")
        .all((m) => m.shopId === o.shopId)
        .map((m) => {
          const ch = channelsOn(m);
          return {
            id: m.id,
            joinedAt: m.joinedAt,
            points: m.points,
            coupons: (m.coupons || []).filter((x) => !x.usedAt && x.expires >= d).length,
            visits: s.perMember.get(m.id) || 0,
            lastVisit: last.get(m.id) || null,
            subscribed: ch.length > 0,
            channels: ch.map((k) => CHANNELS[k]),
            unsubscribed: !ch.length && Boolean(m.consent?.unsubscribedAt),
            isNew: m.source === "join",
          };
        });
      const counts = {
        all: rows.length,
        repeat: rows.filter((r) => r.visits >= 2).length,
        once: rows.filter((r) => r.visits === 1).length,
        idle: rows.filter((r) => r.visits === 0).length,
        subscribed: rows.filter((r) => r.subscribed).length,
      };
      if (filter === "repeat") rows = rows.filter((r) => r.visits >= 2);
      else if (filter === "once") rows = rows.filter((r) => r.visits === 1);
      else if (filter === "idle") rows = rows.filter((r) => r.visits === 0);
      else if (filter === "subscribed") rows = rows.filter((r) => r.subscribed);
      rows.sort((a, b) => b.visits - a.visits || (b.lastVisit || "").localeCompare(a.lastVisit || "") || a.id.localeCompare(b.id));
      return { rows, counts, days: s.days, from: s.from, to: s.to };
    },
  ],
  [
    "GET",
    "/members/consent-log",
    (c) => {
      const o = c.need(c.query.shop || undefined);
      const live = col("messages").all((x) => x.kind === "consent" && x.shopId === o.shopId);
      const seeded = col("members")
        .all((m) => m.shopId === o.shopId && m.source === "seed" && m.consent?.wechat?.on && typeof m.consent.wechat.at === "string")
        .map((m) => ({ id: "seed-" + m.id, memberId: m.id, action: "subscribe", channel: "wechat", detail: { freq: m.consent.freq, window: m.consent.window }, at: at(m.consent.wechat.at, "12:00:00"), date: m.consent.wechat.at, seed: true }));
      const entries = newestFirst([...seeded, ...live]);
      const members = col("members").all((m) => m.shopId === o.shopId);
      const limit = Math.max(1, Math.min(500, Number(c.query.limit) || 80));
      return {
        entries: entries.slice(0, limit),
        total: entries.length,
        summary: {
          members: members.length,
          subscribed: members.filter((m) => channelsOn(m).length).length,
          unsubscribed: members.filter((m) => !channelsOn(m).length && m.consent?.unsubscribedAt).length,
          neverAsked: members.filter((m) => !channelsOn(m).length && !m.consent?.unsubscribedAt).length,
          events: live.length,
        },
      };
    },
  ],
  [
    "POST",
    "/campaigns/remind",
    async (c) => {
      const o = c.need(c.query.shop || undefined);
      const b = await c.body();
      const channel = CHANNELS[b.channel] ? b.channel : "wechat";
      const audience = AUDIENCE[b.audience] ? b.audience : "all";
      const text = remindText(b.text, defaultText(o.shopId, audience));
      const textSource = textSourceOf(b.text, b.textSource, o.shopId);
      const preview = Boolean(b.preview);
      const now = nowMs();
      flushDue(now);
      const id = uid("cp-");
      const targets = audienceOf(o.shopId, audience);
      const counts = { targeted: targets.length, sent: 0, scheduled: 0, blocked: 0, limited: 0, noConsent: 0, channelOff: 0 };
      const slots = new Map();
      for (const m of targets) {
        const r = sendMessage(m, { channel, text, campaignId: id, title: TOPIC }, { now, dryRun: preview });
        if (r.status === "sent") counts.sent++;
        else if (r.status === "scheduled") {
          counts.scheduled++;
          slots.set(r.sendAt, (slots.get(r.sendAt) || 0) + 1);
        } else if (r.status === "limited") counts.limited++;
        else {
          counts.blocked++;
          if (r.reason === "channel_off") counts.channelOff++;
          else counts.noConsent++;
        }
      }
      counts.delivered = counts.sent + counts.scheduled;
      const schedule = [...slots].sort((a, b) => a[0] - b[0]).map(([t, n]) => ({ at: t, date: dateOf(t), time: timeOf(t).slice(0, 5), n }));
      const out = { channel, channelName: CHANNELS[channel], audience, audienceName: AUDIENCE[audience], text, textSource, counts, schedule, now };
      if (preview) return { preview: true, ...out };
      const doc = {
        id,
        kind: "campaign",
        shopId: o.shopId,
        ownerId: o.id,
        channel,
        audience,
        text,
        textSource,
        model: textSource === "ai" ? String(b.model || "").slice(0, 60) || null : null,
        counts,
        schedule,
        at: now,
        date: dateOf(now),
        simulated: true,
      };
      col("messages").insert(doc);
      publish("owner:" + o.id, "campaign.sent", { id, counts });
      return { campaign: { ...doc, live: campaignLive(doc) }, ...out };
    },
  ],
  [
    "GET",
    "/campaigns",
    (c) => {
      const o = c.need(c.query.shop || undefined);
      flushDue();
      const list = newestFirst(col("messages").all((x) => x.kind === "campaign" && x.shopId === o.shopId)).map((x) => ({ ...campaignView(x), live: campaignLive(x), audienceName: AUDIENCE[x.audience], channelName: CHANNELS[x.channel] }));
      const tpl = templates(o.shopId);
      return {
        campaigns: list,
        options: { audiences: AUDIENCE, channels: CHANNELS, open: OPEN_CHANNELS, defaultText: tpl.all, templates: tpl, footer: FOOTER },
      };
    },
  ],

  /* ===== 顾客 ===== */
  [
    "POST",
    "/members/join",
    async (c) => {
      const b = await c.body();
      const shopId = String(b.shopId || "txj");
      if (!col("shops").get(shopId)) throw new HttpError(404, "no_shop", "没有这家店铺。");
      const birthMonth = parseMonth(b.birthMonth);
      if (col("members").count((m) => m.shopId === shopId) >= 5000) throw new HttpError(429, "full", "会员数量已达上限，请联系店员。");
      let id;
      do id = "M" + pad(nextSeq("member:seq", 237), 4);
      while (col("members").get(id));
      const key = randomBytes(18).toString("base64url");
      const d = today();
      const coupons = birthMonth === month(d) ? [birthdayCoupon(id, d)] : [];
      const m = col("members").insert({
        id,
        shopId,
        nick: "街坊 " + id.slice(1),
        joinedAt: d,
        joinedTs: nowMs(),
        birthMonth,
        points: 0,
        coupons,
        consent: DEFAULT_CONSENT(),
        demo: false,
        source: "join",
        keyHash: hashKey(key),
      });
      audit(m, "join", { birthMonth, coupon: coupons[0]?.id || null, subscribed: false });
      notify(m, "join");
      return { member: memberView(m), key, coupon: coupons[0] || null };
    },
  ],
  [
    "GET",
    "/members/:id",
    (c) => {
      flushDue();
      if (G.couponDay !== today()) {
        G.couponDay = today();
        issueBirthdayCoupons();
      }
      const m = getMember(c.params.id);
      const orders = new Map(memberOrders(m.id).map((o) => [o.id, o]));
      const log = pointsLog(m.id);
      const inbox = col("messages").all((x) => x.kind === "remind" && x.memberId === m.id);
      return {
        member: memberView(m),
        recentPoints: log.slice(-3).reverse().map((p) => pointView(p, orders)),
        pointsCount: log.length,
        inbox: { total: inbox.length, sent: inbox.filter((x) => x.status === "sent").length, scheduled: inbox.filter((x) => x.status === "scheduled").length },
        reorder: reorderOf(m),
        rules: RULES,
        options: { freqs: Object.keys(FREQS), windows: WINDOWS, channels: CHANNELS, open: OPEN_CHANNELS },
        today: today(),
      };
    },
  ],
  [
    "GET",
    "/members/:id/points",
    (c) => {
      const m = getMember(c.params.id);
      const orders = new Map(memberOrders(m.id).map((o) => [o.id, o]));
      const log = pointsLog(m.id).reverse().map((p) => pointView(p, orders));
      return { points: m.points, log, rules: RULES };
    },
  ],
  [
    "PUT",
    "/members/:id/birthday",
    async (c) => {
      const b = await c.body();
      const m = getMember(c.params.id);
      checkKey(m, b.key);
      const bm = parseMonth(b.birthMonth);
      const d = today();
      const thisYear = (m.coupons || []).some((x) => x.type === "birthday" && String(x.issuedAt).slice(0, 4) === d.slice(0, 4));
      const issued = bm === month(d) && !thisYear ? birthdayCoupon(m.id, d) : null;
      const next = col("members").update(m.id, (x) => ({ ...x, birthMonth: bm, coupons: issued ? [...(x.coupons || []), issued] : x.coupons || [] }));
      audit(m, "birthday", { birthMonth: bm, coupon: issued?.id || null });
      notify(next, "birthday");
      return { member: memberView(next), issued, yearly: thisYear && bm === month(d) };
    },
  ],
  [
    "POST",
    "/members/:id/consent",
    async (c) => {
      const b = await c.body();
      const m = getMember(c.params.id);
      checkKey(m, b.key);
      const channel = String(b.channel || "wechat");
      if (!CHANNELS[channel]) throw new HttpError(400, "bad_channel", "没有这种提醒方式。");
      if (!OPEN_CHANNELS.includes(channel)) throw new HttpError(400, "channel_closed", "本店不收集手机号，短信和电话提醒不开通；可以选择微信服务通知。");
      const cur = { ...DEFAULT_CONSENT(), ...(m.consent || {}) };
      const freq = b.freq === undefined ? cur.freq : String(b.freq);
      const window = b.window === undefined ? cur.window : String(b.window);
      if (!FREQS[freq]) throw new HttpError(400, "bad_freq", "提醒频率只能选：" + Object.keys(FREQS).join("、"));
      if (!WINDOWS[window]) throw new HttpError(400, "bad_window", "接收时段只能选：" + Object.keys(WINDOWS).join("、"));
      const ts = nowMs();
      const text = consentText(channel, freq, window);
      const was = cur[channel]?.on;
      const next = col("members").update(m.id, (x) => ({
        ...x,
        consent: { ...cur, [channel]: { on: true, at: ts, text }, freq, window, topic: TOPIC, updatedAt: ts },
      }));
      audit(next, was ? "update" : "subscribe", { channel, freq, window, topic: TOPIC, text });
      notify(next, "consent");
      return { member: memberView(next), consent: consentView(next), text };
    },
  ],
  [
    "POST",
    "/members/:id/unsubscribe",
    async (c) => {
      const b = await c.body();
      const m = getMember(c.params.id);
      checkKey(m, b.key);
      const ts = nowMs();
      const before = channelsOn(m);
      const cur = { ...DEFAULT_CONSENT(), ...(m.consent || {}) };
      const consent = { ...cur, unsubscribedAt: ts, updatedAt: ts };
      for (const k of Object.keys(CHANNELS)) consent[k] = { ...(cur[k] || {}), on: false, offAt: cur[k]?.on ? ts : cur[k]?.offAt || null };
      const next = col("members").update(m.id, (x) => ({ ...x, consent }));
      // 退订立即生效：排队中的提醒全部作废
      const box = col("messages");
      const pending = box.all((x) => x.kind === "remind" && x.memberId === m.id && x.status === "scheduled");
      for (const p of pending) box.update(p.id, { status: "cancelled", cancelledAt: ts, cancelReason: "顾客已退订，未发送" });
      audit(next, "unsubscribe", { channels: before, cancelled: pending.length });
      notify(next, "unsubscribe");
      const view = memberView(next);
      return { member: view, cancelled: pending.length, kept: { points: view.points, coupons: view.couponCount } };
    },
  ],
  [
    "GET",
    "/members/:id/messages",
    (c) => {
      const m = getMember(c.params.id);
      flushDue();
      const all = col("messages").all((x) => x.memberId === m.id && (x.kind === "remind" || x.kind === "consent"));
      const messages = newestFirst(all.filter((x) => x.kind === "remind"), "createdAt").map((x) => ({ id: x.id, channel: x.channel, channelName: CHANNELS[x.channel], title: x.title, text: x.text, status: x.status, createdAt: x.createdAt, sendAt: x.sendAt, sentAt: x.sentAt, cancelledAt: x.cancelledAt || null, cancelReason: x.cancelReason || "", simulated: true }));
      const consentLog = newestFirst(all.filter((x) => x.kind === "consent")).map((x) => ({ id: x.id, action: x.action, channel: x.channel, detail: x.detail, at: x.at, date: x.date }));
      // 种子会员的历史订阅
      const w = m.consent?.wechat;
      if (m.source === "seed" && w?.on && typeof w.at === "string") consentLog.push({ id: "seed", action: "subscribe", channel: "wechat", detail: { freq: m.consent.freq, window: m.consent.window }, at: at(w.at, "12:00:00"), date: w.at, seed: true });
      return { messages, consentLog, consent: consentView(m) };
    },
  ],
  [
    "GET",
    "/members/:id/orders",
    (c) => {
      const m = getMember(c.params.id);
      return { orders: memberOrders(m.id).map(orderView) };
    },
  ],
  [
    "GET",
    "/members/:id/orders/:orderId",
    (c) => {
      const m = getMember(c.params.id);
      const o = col("orders").get(String(c.params.orderId));
      if (!o || o.memberId !== m.id) throw new HttpError(404, "no_order", "这张订单不属于当前会员，或已不存在。");
      const coupon = o.discount?.couponId ? (m.coupons || []).find((x) => x.id === o.discount.couponId) : null;
      return { order: orderView(o), points: pointsChange(m, o), coupon: coupon ? couponView(coupon) : null, member: { id: m.id, points: m.points } };
    },
  ],
];

export { DEMO_MEMBER };
