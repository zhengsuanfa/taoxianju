// #21 老顾客复购助手：入会 / 退订一步完成、积分与生日券核销、复购率口径、红线「未经顾客同意不发任何消息」。
// 运行：node --test test/21-members.test.mjs（走规则版本，不调用模型；数据写在临时目录）
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const DIR = mkdtempSync(path.join(tmpdir(), "txj-21-"));
process.env.TXJ_DATA_DIR = DIR;
process.env.SAIG_DISABLED = "1";
process.env.SAIG_LOG = "off";
process.env.TXJ_TODAY = "2026-12-18";

let handle, col, uid, quote, settleMember, reverseMember, today, at, r21, tasks;
const B = "http://127.0.0.1/api/app/";

before(async () => {
  rmSync(DIR, { recursive: true, force: true });
  ({ handle } = await import("../server/api.mjs"));
  ({ col, uid } = await import("../server/store.mjs"));
  ({ quote, settleMember, reverseMember } = await import("../server/lib/pricing.mjs"));
  ({ today, at } = await import("../server/clock.mjs"));
  r21 = await import("../server/routes/r21.mjs");
  ({ default: tasks } = await import("../server/tasks/t21.mjs"));
});

/** 简单的接口客户端：每个 jar 一份 cookie */
function client() {
  let cookie = "";
  return async function call(method, p, body) {
    const r = await handle(
      new Request(B + p, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }),
      { ip: "127.0.0.1" },
    );
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    const text = await r.text();
    let j;
    try {
      j = JSON.parse(text);
    } catch {
      j = { text };
    }
    return { status: r.status, ...j };
  };
}
async function owner(login = "taoxianju", password = "txj-demo-2026") {
  const c = client();
  const r = await c("POST", "auth/login", { login, password });
  assert.equal(r.status, 200, "店主登录");
  return c;
}
const anon = client();

async function join(birthMonth) {
  const r = await anon("POST", "members/join", { shopId: "txj", birthMonth });
  assert.equal(r.status, 200, r.message);
  return r;
}

const L = (key, qty = 1) => ({ id: "txj-" + key, qty, price: col("menu").get("txj-" + key).price });
let seq = 900;
/** 模拟 #17 下单：服务端报价 → 写订单 → 结算会员（与 r17 的 POST /orders 相同的三步） */
function placeOrder(memberId, lines, { couponId, usePoints, status = "new" } = {}) {
  const q = quote({ shopId: "txj", lines, memberId, couponId, usePoints });
  assert.ok(q.ok, "报价应通过：" + JSON.stringify(q.issues));
  const now = Date.now();
  const order = {
    id: uid("t21-"),
    shopId: "txj",
    no: "A" + ++seq,
    date: today(),
    mode: "dine",
    table: "06",
    lines: q.lines,
    subtotal: q.subtotal,
    packFee: 0,
    discount: q.discount,
    total: q.total,
    memberId,
    pointsEarned: q.pointsEarned,
    status,
    submitAt: now,
    createdAt: now,
    source: "test",
  };
  col("orders").insert(order);
  settleMember(order);
  return order;
}
function setStatus(order, status) {
  const o = col("orders").update(order.id, { status });
  if (status === "cancelled" || status === "refunded") reverseMember(o);
  return o;
}
const inbox = (id) => col("messages").all((x) => x.kind === "remind" && x.memberId === id);

/* ---------------- 复购率 ---------------- */
test("种子数据：近 30 天复购率 76 ÷ 200 = 38%，剔除取消与全额退款", async () => {
  const o = await owner();
  const r = await o("GET", "members/stats?days=30");
  assert.equal(r.status, 200);
  const s = r.stats;
  assert.equal(s.from, "2026-11-19");
  assert.equal(s.to, "2026-12-18");
  assert.equal(s.consumers, 200);
  assert.equal(s.repeaters, 76);
  assert.equal(s.once, 124);
  assert.equal(s.rate, 38);
  assert.equal(s.formula, "76 ÷ 200 = 38%");
  assert.equal(s.orders.cancelled, 6);
  assert.equal(s.orders.refunded, 6);
  assert.equal(s.dist.reduce((a, d) => a + d.n, 0), 200);
  // 手工复算：直接数订单
  const ids = new Set(col("members").all((m) => m.shopId === "txj").map((m) => m.id));
  const per = new Map();
  for (const x of col("orders").all((x) => x.memberId && ids.has(x.memberId) && x.date >= s.from && x.date <= s.to && x.status !== "cancelled" && x.status !== "refunded"))
    per.set(x.memberId, (per.get(x.memberId) || 0) + 1);
  assert.equal(per.size, 200);
  assert.equal([...per.values()].filter((n) => n >= 2).length, 76);
  const csv = await o("GET", "members/stats.csv?days=30");
  assert.match(csv.text, /复购率,38%/);
  assert.doesNotMatch(csv.text, /1[3-9]\d{9}/, "核对明细不含手机号");
});

test("复购率实时：新会员第 1 单分母 +1，第 2 单分子 +1；取消 / 退款不计", async () => {
  const o = await owner();
  const base = (await o("GET", "members/stats?days=30")).stats;
  const a = (await join()).member.id;
  const b = (await join()).member.id;
  const first = placeOrder(a, [L("yuzi")]);
  let s = (await o("GET", "members/stats?days=30")).stats;
  assert.equal(s.consumers, base.consumers + 1, "第 1 单：分母 +1");
  assert.equal(s.repeaters, base.repeaters, "第 1 单：分子不变");
  placeOrder(a, [L("classic")]);
  s = (await o("GET", "members/stats?days=30")).stats;
  assert.equal(s.consumers, base.consumers + 1);
  assert.equal(s.repeaters, base.repeaters + 1, "同一会员第 2 单：分子 +1");
  // 另一位会员：两单都取消 / 退款 → 不进分母
  setStatus(placeOrder(b, [L("yuzi")]), "cancelled");
  setStatus(placeOrder(b, [L("yuzi")]), "refunded");
  s = (await o("GET", "members/stats?days=30")).stats;
  assert.equal(s.consumers, base.consumers + 1, "只有取消 / 退款订单的会员不计入分母");
  assert.equal(s.orders.cancelled, base.orders.cancelled + 1);
  assert.equal(s.orders.refunded, base.orders.refunded + 1);
  assert.equal(s.onlyInvalid, base.onlyInvalid + 1);
  // 会员 a 的第 1 单退款 → 只剩 1 笔有效 → 不再算复购
  setStatus(first, "refunded");
  s = (await o("GET", "members/stats?days=30")).stats;
  assert.equal(s.repeaters, base.repeaters, "退款后不再算复购");
});

test("店主数据隔离：未登录 401；另一家店的账户看不到陶仙居会员", async () => {
  assert.equal((await anon("GET", "members/stats")).status, 401);
  assert.equal((await anon("GET", "members/list")).status, 401);
  assert.equal((await anon("POST", "campaigns/remind", { preview: true })).status, 401);
  const x = await owner("xiaodian", "xd-demo-2026");
  const s = (await x("GET", "members/stats?days=30")).stats;
  assert.equal(s.consumers, 0);
  assert.equal(s.members, 0);
  assert.equal((await x("GET", "members/list")).rows.length, 0);
  const p = await x("POST", "campaigns/remind", { preview: true });
  assert.equal(p.counts.targeted, 0);
  assert.equal((await x("GET", "members/stats?shop=txj")).status, 403);
});

test("会员名单只有会员编号与汇总，不含身份信息", async () => {
  const o = await owner();
  const r = await o("GET", "members/list?days=30");
  assert.equal(r.counts.repeat >= 76, true);
  const keys = Object.keys(r.rows[0]).sort();
  assert.deepEqual(keys, ["channels", "coupons", "id", "isNew", "joinedAt", "lastVisit", "points", "subscribed", "unsubscribed", "visits"].sort());
  assert.ok(!JSON.stringify(r).match(/keyHash|phone":"1|nick/));
});

/* ---------------- 入会与生日券 ---------------- */
test("入会一步完成：不填个人信息、默认不订阅；本月生日立即发券，每年一张", async () => {
  const r = await join(12);
  const m = r.member;
  assert.match(m.id, /^M\d{4}$/);
  assert.ok(r.key && r.key.length > 20, "返回本机密钥");
  assert.equal(m.points, 0);
  assert.equal(m.consent.subscribed, false, "入会 ≠ 订阅");
  assert.deepEqual(m.consent.channels, []);
  assert.equal(m.couponCount, 1);
  assert.equal(m.coupons[0].id, `CP-${m.id}-2026-12`);
  const doc = col("members").get(m.id);
  assert.equal(doc.keyHash.length, 64);
  assert.ok(!("phone" in doc) && !("name" in doc));
  // 改生日月：今年已领过，不再发券
  const again = await anon("PUT", `members/${m.id}/birthday`, { birthMonth: 12, key: r.key });
  assert.equal(again.issued, null);
  assert.equal(again.member.coupons.length, 1);
  // 不填生日月也能入会；之后补填本月 → 补发一次
  const n = await join(null);
  assert.equal(n.member.birthMonth, null);
  assert.equal(n.member.couponCount, 0);
  const b = await anon("PUT", `members/${n.member.id}/birthday`, { birthMonth: 12, key: n.key });
  assert.ok(b.issued);
  const c = await anon("PUT", `members/${n.member.id}/birthday`, { birthMonth: null, key: n.key });
  assert.equal(c.member.birthMonth, null, "可以清空");
  const d = await anon("PUT", `members/${n.member.id}/birthday`, { birthMonth: 12, key: n.key });
  assert.equal(d.issued, null, "每年每人只发一张");
  // 其他月份不发券
  const e = await join(5);
  assert.equal(e.member.couponCount, 0);
  assert.equal((await anon("POST", "members/join", { birthMonth: 13 })).status, 400);
});

test("生日月到了自动发券：上个月入会、生日在本月的会员补发一张，不重复", async () => {
  const r = await join(11);
  assert.equal(r.member.couponCount, 0);
  col("members").update(r.member.id, { birthMonth: 12 }); // 相当于 11 月入会时选了 12 月
  assert.ok(r21.issueBirthdayCoupons("2026-12-01") >= 1);
  const m = col("members").get(r.member.id);
  assert.equal(m.coupons.length, 1);
  assert.equal(m.coupons[0].expires, "2026-12-31");
  assert.equal(r21.issueBirthdayCoupons("2026-12-18"), 0, "本月已发过，不再发");
  assert.equal(inbox(r.member.id).length, 0, "发券不发消息");
});

test("改设置只能由会员本人：密钥不对 403；模拟会员只读；演示会员 M0618 开放", async () => {
  const r = await join();
  assert.equal((await anon("POST", `members/${r.member.id}/consent`, { channel: "wechat", key: "wrong" })).status, 403);
  assert.equal((await anon("POST", `members/${r.member.id}/consent`, { channel: "wechat" })).status, 403);
  assert.equal((await anon("POST", "members/M0001/consent", { channel: "wechat" })).status, 403);
  assert.equal((await anon("GET", "members/M9999")).status, 404);
  const ok = await anon("POST", "members/M0618/consent", { channel: "wechat" });
  assert.equal(ok.status, 200);
  await anon("POST", "members/M0618/unsubscribe", {});
});

/* ---------------- 积分与券核销（设计算例） ---------------- */
test("设计算例：M0618 生日券 + 100 积分点鱼籽炸酱面 + 卤蛋 → 应付 14，积分 120 → 34；取消后退回", async () => {
  const m0 = col("members").get("M0618");
  assert.equal(m0.points, 120);
  const coupon = m0.coupons.find((c) => c.type === "birthday");
  assert.equal(coupon.usedAt, null);
  const lines = [L("yuzi"), L("egg")];
  const q = quote({ shopId: "txj", lines, memberId: "M0618", couponId: coupon.id, usePoints: 100 });
  assert.equal(q.subtotal, 20);
  assert.equal(q.discount.coupon, 5);
  assert.equal(q.discount.points, 100);
  assert.equal(q.discount.pointsValue, 1);
  assert.equal(q.total, 14);
  assert.equal(q.pointsEarned, 14);
  assert.equal(q.member.pointsAfter, 34);

  const order = placeOrder("M0618", lines, { couponId: coupon.id, usePoints: 100 });
  const card = await anon("GET", "members/M0618");
  assert.equal(card.member.points, 34);
  assert.equal(card.member.couponCount, 0);
  assert.equal(card.member.coupons.find((c) => c.id === coupon.id).status, "used");
  assert.deepEqual(
    card.recentPoints.map((p) => [p.reason, p.delta]),
    [
      ["消费获得", 14],
      ["积分抵扣", -100],
      ["到店消费", 20],
    ],
  );
  // 核销详情（会员视角）
  const d = await anon("GET", `members/M0618/orders/${order.id}`);
  assert.equal(d.order.total, 14);
  assert.deepEqual([d.points.before, d.points.used, d.points.earned, d.points.after], [120, 100, 14, 34]);
  assert.equal(d.coupon.status, "used");
  // 不能重复核销
  const again = quote({ shopId: "txj", lines, memberId: "M0618", couponId: coupon.id });
  assert.ok(again.issues.some((i) => i.code === "coupon_used"));
  assert.equal(again.ok, false);
  // 别人的订单看不到
  assert.equal((await anon("GET", `members/M0001/orders/${order.id}`)).status, 404);
  // 取消 → 积分和券退回
  setStatus(order, "cancelled");
  const back = await anon("GET", "members/M0618");
  assert.equal(back.member.points, 120);
  assert.equal(back.member.coupons.find((c) => c.id === coupon.id).status, "usable");
  const v = await anon("GET", `members/M0618/orders/${order.id}`);
  assert.equal(v.points.reversed, true);
  assert.equal(v.points.current, 120);
});

test("券和积分的边界：满 18 门槛、积分不足、抵扣后至少付 1 元", async () => {
  const coupon = col("members").get("M0618").coupons[0];
  const short = quote({ shopId: "txj", lines: [L("classic")], memberId: "M0618", couponId: coupon.id });
  assert.ok(short.issues.some((i) => i.code === "coupon_min"), "经典炸酱面 14 元不满 18");
  assert.equal(short.ok, false);
  const exact = quote({ shopId: "txj", lines: [L("yuzi")], memberId: "M0618", couponId: coupon.id });
  assert.equal(exact.ok, true, "正好 18 元可用");
  assert.equal(exact.total, 13);

  const n = (await join()).member.id;
  const poor = quote({ shopId: "txj", lines: [L("yuzi")], memberId: n, usePoints: 100 });
  assert.ok(poor.issues.some((i) => i.code === "points_short"), "0 分不能抵扣");
  assert.equal(poor.discount, null);

  col("members").update(n, { points: 2000 });
  const floor = quote({ shopId: "txj", lines: [L("egg")], memberId: n, usePoints: 500 });
  assert.equal(floor.discount.points, 100, "2 元的卤蛋最多抵 1 元（100 分）");
  assert.equal(floor.total, 1, "抵扣后至少付 1 元");
  const whole = quote({ shopId: "txj", lines: [L("yuzi")], memberId: n, usePoints: 250 });
  assert.equal(whole.discount.points, 200, "积分按整百使用");
});

/* ---------------- 红线：未经同意不发任何消息 ---------------- */
test("入会 ≠ 订阅：没有同意 → 0 条消息", async () => {
  const id = (await join()).member.id;
  const r = r21.sendMessage(id, { channel: "wechat", text: "测试" }, { now: at(today(), "11:30:00") });
  assert.equal(r.status, "blocked");
  assert.equal(r.reason, "no_consent");
  assert.equal(inbox(id).length, 0);
  const box = await anon("GET", `members/${id}/messages`);
  assert.equal(box.messages.length, 0);
});

test("同意后收到；只同意微信时不发短信；短信 / 电话不能开通", async () => {
  const r = await join();
  const id = r.member.id;
  const c = await anon("POST", `members/${id}/consent`, { channel: "wechat", freq: "每月 1 次", window: "11:00 – 12:00", key: r.key });
  assert.equal(c.status, 200);
  assert.equal(c.consent.subscribed, true);
  assert.match(c.text, /微信服务通知.*每月 1 次.*11:00 – 12:00/);
  const sms = r21.sendMessage(id, { channel: "sms", text: "测试" }, { now: at(today(), "11:30:00") });
  assert.equal(sms.status, "blocked");
  assert.equal(sms.reason, "channel_off");
  const phone = r21.sendMessage(id, { channel: "phone", text: "测试" }, { now: at(today(), "11:30:00") });
  assert.equal(phone.status, "blocked");
  const ok = r21.sendMessage(id, { channel: "wechat", text: "测试" }, { now: at(today(), "11:30:00") });
  assert.equal(ok.status, "sent");
  assert.equal(inbox(id).length, 1);
  assert.equal(inbox(id)[0].channel, "wechat");
  const box = await anon("GET", `members/${id}/messages`);
  assert.equal(box.messages.length, 1);
  assert.ok(box.consentLog.some((x) => x.action === "subscribe"));
  assert.equal((await anon("POST", `members/${id}/consent`, { channel: "sms", key: r.key })).status, 400);
  assert.equal((await anon("POST", `members/${id}/consent`, { channel: "wechat", window: "03:00 – 04:00", key: r.key })).status, 400);
});

test("尊重频率（每月 1 次 / 2 次）与时段（时段外排队，到点再查同意）", async () => {
  const r = await join();
  const id = r.member.id;
  await anon("POST", `members/${id}/consent`, { channel: "wechat", key: r.key });
  const t = (hms) => at(today(), hms);
  // 15:00 不在 11:00–12:00 → 排到明天 11:00
  const s1 = r21.sendMessage(id, { text: "一" }, { now: t("15:00:00") });
  assert.equal(s1.status, "scheduled");
  assert.equal(s1.message.sendAt, at("2026-12-19", "11:00:00"));
  // 本月已经有 1 条（排队也算）→ 频率限制
  const s2 = r21.sendMessage(id, { text: "二" }, { now: t("15:01:00") });
  assert.equal(s2.status, "limited");
  assert.equal(inbox(id).length, 1);
  // 到点前不发，到点后发
  assert.equal(r21.flushDue(at("2026-12-19", "10:59:00")), 0);
  r21.flushDue(at("2026-12-19", "11:00:30"));
  assert.equal(col("messages").get(s1.message.id).status, "sent");
  // 改成每月 2 次 → 还能再发 1 条（时段前 → 排到今天 11:00）
  await anon("POST", `members/${id}/consent`, { channel: "wechat", freq: "每月 2 次", key: r.key });
  const s3 = r21.sendMessage(id, { text: "三" }, { now: t("09:00:00") });
  assert.equal(s3.status, "scheduled");
  assert.equal(s3.message.sendAt, t("11:00:00"));
  assert.equal(r21.sendMessage(id, { text: "四" }, { now: t("11:10:00") }).status, "limited");
});

test("一键退订立即生效：之后 0 条，排队中的作废，积分和券不变", async () => {
  const r = await join(12);
  const id = r.member.id;
  col("members").update(id, { points: 88 });
  await anon("POST", `members/${id}/consent`, { channel: "wechat", key: r.key });
  const q = r21.sendMessage(id, { text: "排队" }, { now: at(today(), "15:00:00") });
  assert.equal(q.status, "scheduled");
  const u = await anon("POST", `members/${id}/unsubscribe`, { key: r.key });
  assert.equal(u.status, 200);
  assert.equal(u.cancelled, 1);
  assert.equal(u.member.consent.subscribed, false);
  assert.ok(u.member.consent.unsubscribedAt);
  assert.deepEqual(u.kept, { points: 88, coupons: 1 });
  assert.equal(col("messages").get(q.message.id).status, "cancelled");
  // 退订后马上发：拦截
  const after = r21.sendMessage(id, { text: "再发" }, { now: at(today(), "11:30:00") });
  assert.equal(after.status, "blocked");
  r21.flushDue(at("2026-12-20", "12:00:00"));
  assert.equal(inbox(id).filter((x) => x.status === "sent").length, 0, "退订后一条都没发出");
  // 退订之后可以重新同意（又是一次单独的同意）
  const again = await anon("POST", `members/${id}/consent`, { channel: "wechat", key: r.key });
  assert.equal(again.consent.subscribed, true);
  const log = (await anon("GET", `members/${id}/messages`)).consentLog.map((x) => x.action);
  assert.deepEqual(log.slice(0, 3), ["subscribe", "unsubscribe", "subscribe"]);
});

test("排队中的提醒到点时再查一次同意：中途退订就不发", async () => {
  const r = await join();
  const id = r.member.id;
  await anon("POST", `members/${id}/consent`, { channel: "wechat", key: r.key });
  const q = r21.sendMessage(id, { text: "排队" }, { now: at(today(), "15:00:00") });
  // 绕过退订接口，直接把同意关掉（模拟其他入口改了状态）：到点时 sendMessage 仍会拦截
  col("members").update(id, (m) => ({ ...m, consent: { ...m.consent, wechat: { on: false, at: null } } }));
  r21.flushDue(at("2026-12-19", "11:05:00"));
  assert.equal(col("messages").get(q.message.id).status, "cancelled");
});

test("店主群发：只发给已同意的会员，未同意的拦截且不进收件箱；再发按频率限制；正文过红线", async () => {
  const o = await owner();
  const r = await join();
  await anon("POST", `members/${r.member.id}/consent`, { channel: "wechat", window: "10:30 – 20:30", key: r.key });
  const silent = (await join()).member.id;
  const consented = col("members").count((m) => m.shopId === "txj" && m.consent?.wechat?.on);
  const total = col("members").count((m) => m.shopId === "txj");
  const before = col("messages").count((x) => x.kind === "remind");
  const pv = await o("POST", "campaigns/remind", { preview: true });
  assert.equal(pv.preview, true);
  assert.equal(pv.counts.targeted, total);
  assert.equal(pv.counts.delivered + pv.counts.limited, consented);
  assert.equal(pv.counts.blocked, total - consented);
  assert.equal(col("messages").count((x) => x.kind === "remind"), before, "预览不落库");
  const sent = await o("POST", "campaigns/remind", {});
  assert.equal(sent.status, 200);
  assert.equal(sent.counts.blocked, total - consented);
  const written = col("messages").all((x) => x.kind === "remind" && x.campaignId === sent.campaign.id);
  assert.equal(written.length, sent.counts.delivered);
  for (const msg of written) assert.equal(col("members").get(msg.memberId).consent.wechat.on, true, "只写给已同意的会员");
  assert.equal(inbox(silent).length, 0, "未同意的会员收件箱为空");
  assert.match(written[0].text, /一键退订/);
  const again = await o("POST", "campaigns/remind", {});
  assert.equal(again.counts.delivered, 0);
  assert.equal(again.counts.limited, consented);
  const list = await o("GET", "campaigns");
  assert.equal(list.campaigns.length, 2);
  // 红线
  const bad = await o("POST", "campaigns/remind", { text: "全武汉最正宗的鱼籽炸酱面", preview: true });
  assert.equal(bad.status, 400);
  assert.equal(bad.code, "redline");
  const eff = await o("POST", "campaigns/remind", { text: "夏天来碗面，开胃又养胃", preview: true });
  assert.equal(eff.code, "redline");
  const pii = await o("POST", "campaigns/remind", { text: "王先生您好，13812345678 这个号码的会员请来店", preview: true });
  assert.equal(pii.code, "pii");
  // 审计
  const audit = await o("GET", "members/consent-log");
  assert.ok(audit.entries.some((x) => x.memberId === r.member.id && x.action === "subscribe"));
  assert.ok(audit.summary.subscribed >= 1);
});

test("模型起草提醒：模型不可用时用规则版本；输出过红线与虚构优惠校验", async () => {
  const t = tasks["member.remind"];
  const ctx = { chat: async () => Promise.reject(Object.assign(new Error("模型已被关闭"), { code: "disabled" })) };
  const r = await t.run({ audience: "lapsed" }, ctx);
  assert.equal(r.source, "rule");
  assert.match(r.text, /陶仙居/);
  const ai = await t.run({}, { chat: async () => ({ data: { text: "街坊们，这个月来吃碗最正宗的鱼籽面，开胃！" }, model: "m", ms: 5 }) });
  assert.equal(ai.source, "ai");
  assert.doesNotMatch(ai.text, /最正宗|开胃/);
  const fake = await t.run({}, { chat: async () => ({ data: { text: "本周全场 8 折，买一送一，快来！" }, model: "m", ms: 5 }) });
  assert.equal(fake.source, "rule", "编造优惠 → 规则版本");
  const okText = await t.run({}, { chat: async () => ({ data: { text: "街坊，好久不见，生日月到店满 18 减 5，积分每 100 分抵 1 元。" }, model: "m", ms: 5 }) });
  assert.equal(okText.source, "ai");
});
