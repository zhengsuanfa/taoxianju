// #21 老顾客复购助手 · 端到端检查（Playwright，真实页面点击）。
// 用法：BASE=http://127.0.0.1:5181/ node scripts/check-21.mjs   （SHOTS=目录 时顺便截图）
// 会先重置 #21 演示数据（会员、积分、提醒、会员订单），跑完后再重置一次。
// 到店提醒一段走真实 SAIG 模型：打开提醒页自动起草，要求返回 source = ai，正文和发给模型的内容都不含个人信息。
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE || "http://127.0.0.1:5181/").replace(/\/?$/, "/");
const SHOTS = process.env.SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "✓ 通过" : "✗ 未通过"}  ${name}${detail ? "  —  " + detail : ""}`);
}
const shot = async (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, name + ".png") });

const browser = await chromium.launch({ channel: "chrome" });
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const p = await phone.newPage();
const w = await desk.newPage();
const errors = [];
for (const pg of [p, w]) pg.on("pageerror", (e) => errors.push(e.message));
const api = (pg, method, url, body) =>
  pg.evaluate(
    async ([m, u, b]) => {
      const r = await fetch("api/app/" + u, { method: m, headers: { "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
      return { status: r.status, ...(await r.json().catch(() => ({}))) };
    },
    [method, url, body],
  );

try {
  /* ---------- 入会：一步完成，入会 ≠ 订阅 ---------- */
  await p.goto(BASE + "?reset=21#/m/club?t=06");
  await p.getByRole("button", { name: "一键入会" }).waitFor();
  await shot(p, "01-自愿入会");
  const t0 = Date.now();
  await p.getByRole("button", { name: "一键入会" }).click();
  await p.getByText("入会成功", { exact: true }).first().waitFor();
  const myId = await p.evaluate(() => JSON.parse(localStorage.getItem("txj.member")));
  const me = await api(p, "GET", "members/" + myId);
  check("入会一步完成（点 1 次「一键入会」）", /^M\d{4}$/.test(myId) && me.member?.points === 0, `会员号 ${myId}，用时 ${Date.now() - t0} ms`);
  check("入会不等于订阅：新会员所有提醒默认关闭", me.member?.consent?.subscribed === false && me.member.consent.channels.length === 0);
  await shot(p, "01b-入会成功");

  /* ---------- 老顾客示例：生日券 + 100 积分 ---------- */
  await p.getByRole("button", { name: "查看老顾客示例" }).click();
  await p.getByText("正在查看模拟老顾客").waitFor();
  const card = await api(p, "GET", "members/M0618");
  check("示例老顾客：120 积分、1 张未使用生日券、最近 3 笔积分", card.member.points === 120 && card.member.couponCount === 1 && card.recentPoints.map((x) => x.delta).join() === "20,18,20");
  await shot(p, "02-街坊卡与权益");

  await p.getByRole("button", { name: "去使用" }).click();
  await p.getByRole("button", { name: /再来一份上次点的/ }).click();
  await p.waitForURL(/#\/m\/checkout/);
  await p.getByText("应付").first().waitFor();
  await p.waitForTimeout(800);
  await shot(p, "03a-确认订单带会员优惠");
  const payText = await p.locator(".m17-pay .money").first().textContent().catch(() => "");
  check("确认订单页预选生日券 + 100 积分：应付 ¥14", /14/.test(payText || ""), `页面显示 ${payText}`);
  await p.getByRole("button", { name: "确认下单" }).click();
  await p.waitForURL(/#\/m\/order\//, { timeout: 8000 });
  const orderId = decodeURIComponent(p.url().split("#/m/order/")[1].split("?")[0]);
  const after = await api(p, "GET", "members/M0618");
  const detail = await api(p, "GET", `members/M0618/orders/${orderId}`);
  check(
    "核销正确：20 − 5 − 1 = 14 元；积分 120 − 100 + 14 = 34",
    detail.order?.total === 14 && after.member.points === 34 && [detail.points.before, detail.points.used, detail.points.earned, detail.points.after].join() === "120,100,14,34",
    `订单 ${detail.order?.no}，实付 ${detail.order?.total}，积分 ${after.member.points}`,
  );
  check("生日券变为已使用", after.member.coupons[0].status === "used" && after.member.couponCount === 0);
  const reuse = await api(p, "POST", "quote", { shopId: "txj", lines: [{ id: "txj-yuzi", qty: 1, price: 18 }], memberId: "M0618", couponId: after.member.coupons[0].id });
  check("同一张券不能重复核销", reuse.quote?.issues?.some((i) => i.code === "coupon_used"));

  await p.goto(BASE + "#/m/club");
  await p.getByRole("button", { name: "已使用" }).waitFor();
  await shot(p, "02b-核销后余额");
  await p.getByRole("button", { name: "已使用" }).click();
  await p.getByText("积分变动").waitFor();
  const red = await p.locator(".c21-pchg__g").innerText();
  check("核销详情页：原有 120 / 抵扣 −100 / 获得 +14 / 剩余 34", /120[\s\S]*−100[\s\S]*\+14[\s\S]*34/.test(red));
  await shot(p, "03-优惠核销");

  /* ---------- 店主：复购率 ---------- */
  await w.goto(BASE);
  await api(w, "POST", "auth/login", { login: "taoxianju", password: "txj-demo-2026" });
  await w.goto(BASE + "#/w/members");
  await w.reload();
  await w.locator(".w21-formula").waitFor();
  await w.waitForTimeout(900);
  const formula = (await w.locator(".w21-formula").innerText()).replace(/\s+/g, " ");
  const stats = await api(w, "GET", "members/stats?days=30");
  check("复购率看板：76 ÷ 200 = 38%（与接口复算一致）", /76 ÷ 200 = 38%/.test(formula) && stats.stats.formula === "76 ÷ 200 = 38%", formula);
  await shot(w, "05-复购看板");

  /* ---------- 到店提醒：单独授权 → 店主发送 → 一键退订 ---------- */
  await p.goto(BASE + "#/m/club/remind");
  await p.getByRole("button", { name: "同意接收微信提醒" }).click();
  await p.getByText("已主动订阅").waitFor();
  const on = await api(p, "GET", "members/M0618");
  check("单独授权：点「同意接收微信提醒」后才订阅，记录同意时间与内容", on.member.consent.subscribed && on.member.consent.wechat.at && /我同意/.test(on.member.consent.wechat.text || ""));
  await shot(p, "04a-已订阅");

  // 打开提醒页：自动请 SAIG 起草一次（真实模型）；起草中正文显示占位
  const drafts = [];
  w.on("request", (r) => r.url().includes("/api/ai/task/member.remind") && drafts.push(r));
  const draftRes = w.waitForResponse((r) => r.url().includes("/api/ai/task/member.remind"), { timeout: 90000 });
  await w.goto(BASE + "#/w/members?tab=remind");
  const pending = await w.locator(".w21-ai .ai-badge.pending").waitFor({ timeout: 8000 }).then(() => true, () => false);
  const busyBox = pending && (await w.locator(".w21-send textarea[aria-busy=true]").count()) === 1;
  const res = await draftRes;
  const dj = await res.json().catch(() => ({}));
  const body = res.request().postDataJSON() || {};
  await w.locator(".w21-ai .ai-badge.ai, .w21-ai .ai-badge.rule").first().waitFor({ timeout: 30000 });
  const box = (await w.locator(".w21-send textarea").inputValue()).trim();
  const badge = await w.locator(".w21-ai .ai-badge").first().innerText();
  const PII = /M\d{4}|1[3-9]\d{9}|街坊\s*\d{3,4}/;
  check(
    "打开提醒页自动起草：真实模型返回 source = ai，页面显示 SAIG 徽标与接口返回的模型名",
    pending && busyBox && dj.source === "ai" && Boolean(dj.model) && box === dj.text && /SAIG/.test(badge) && badge.includes(dj.model),
    `起草中占位 ${pending ? "有" : "无"}；${dj.source}${dj.model ? " · " + dj.model : ""}${dj.error ? "（" + dj.error.friendly + "）" : ""}：${box}`,
  );
  check(
    "发给模型的只有门店与活动信息，正文不含会员编号、手机号、昵称",
    JSON.stringify(Object.keys(body.input || {})) === '["audience"]' && /陶仙居/.test(dj.context || "") && /积分每 100 分可抵 1 元/.test(dj.context || "") && !PII.test(dj.context || "") && !PII.test(box),
    `页面请求 ${JSON.stringify(body)}`,
  );
  await w.getByRole("tab", { name: "会员与授权" }).click().catch(() => w.goto(BASE + "#/w/members?tab=list"));
  await w.locator(".w21-members").waitFor();
  await w.goto(BASE + "#/w/members?tab=remind");
  await w.locator(".w21-send textarea").waitFor();
  await w.waitForTimeout(1500);
  const kept = (await w.locator(".w21-send textarea").inputValue()).trim();
  check("自动起草只触发一次：切到别的标签再回来沿用草稿，不重复调用模型", drafts.length === 1 && kept === box, `member.remind 调用 ${drafts.length} 次`);
  await shot(w, "04b-自动起草");

  await w.getByRole("button", { name: "先预览发送范围" }).click();
  await w.locator(".w21-preview").waitFor();
  const total = (await api(w, "GET", "members/list")).counts.all;
  const subscribed = (await api(w, "GET", "members/consent-log")).summary.subscribed;
  await w.getByRole("button", { name: /确认发送给/ }).click();
  await w.locator(".w21-preview.is-done").waitFor();
  const camps = await api(w, "GET", "campaigns");
  const c0 = camps.campaigns[0];
  check("店主发送：只发给已同意的会员，未同意的全部拦截", c0.counts.delivered === subscribed && c0.counts.blocked === total - subscribed, `发送 ${c0.counts.delivered}（立即 ${c0.counts.sent} / 排队 ${c0.counts.scheduled}），拦截 ${c0.counts.blocked}，频率限制 ${c0.counts.limited}`);
  const chip = await w.locator(".w21-camp", { hasText: "SAIG 起草" }).first().innerText({ timeout: 8000 }).catch(() => "");
  check("发送记录：模型起草且店主没改 → 记为 SAIG 起草（带模型名）", c0.textSource === "ai" && c0.model === dj.model && /SAIG 起草/.test(chip), `textSource ${c0.textSource} · ${c0.model || "—"}`);
  await w.locator(".w21-send textarea").fill(box + "周末见。");
  const owned = await w.locator(".w21-ai .w21-owner").innerText().catch(() => "");
  const ownPv = await api(w, "POST", "campaigns/remind", { preview: true, text: box + "周末见。", textSource: "owner" });
  const tplPv = await api(w, "POST", "campaigns/remind", { preview: true });
  check("店主改过正文 → 标「店主撰写」；不写正文 → 记为模板", owned === "店主撰写" && ownPv.textSource === "owner" && tplPv.textSource === "template", `页面 ${owned || "—"}，接口 ${ownPv.textSource} / ${tplPv.textSource}`);
  const mine = await api(p, "GET", `members/${myId}/messages`);
  check("未同意的新会员收件箱为空", mine.messages.length === 0);
  const demoBox = await api(p, "GET", "members/M0618/messages");
  check("已同意的示例会员收到 1 条提醒（送达或排队到其时段）", demoBox.messages.length === 1);
  await shot(w, "04c-发送提醒");

  await p.goto(BASE + "#/m/club/remind");
  await p.getByRole("button", { name: "一键退订全部提醒" }).waitFor();
  await p.getByRole("button", { name: "一键退订全部提醒" }).click();
  await p.getByText("已退订全部提醒").first().waitFor();
  const off = await api(p, "GET", "members/M0618");
  const box2 = await api(p, "GET", "members/M0618/messages");
  check(
    "一键退订（点 1 次）立即生效：排队中的提醒作废，积分和券不变",
    !off.member.consent.subscribed && off.member.points === 34 && box2.messages.every((x) => x.status !== "scheduled"),
    `积分 ${off.member.points}，提醒状态 ${box2.messages.map((x) => x.status).join(",")}`,
  );
  await shot(p, "04-提醒与退订");
  const again = await api(w, "POST", "campaigns/remind", { preview: true });
  check("退订后店主再发：这位会员被拦截", again.counts.blocked === total - subscribed + 1);

  /* ---------- 数据隔离与说明 ---------- */
  const other = await browser.newContext();
  const o = await other.newPage();
  await o.goto(BASE);
  await api(o, "POST", "auth/login", { login: "xiaodian", password: "xd-demo-2026" });
  const iso = await api(o, "GET", "members/stats?days=30");
  check("另一家店的账户看不到陶仙居会员数据", iso.stats?.consumers === 0 && iso.stats?.members === 0);
  await other.close();
  const docs = await Promise.all(
    ["说明.md", "会员规则.md", "复购率口径与核对.md", "guide.json"].map((f) =>
      p.evaluate(async (u) => {
        const r = await fetch(u, { cache: "no-store" });
        const t = await r.text();
        return r.ok && !/^\s*<!doctype/i.test(t) && t.length > 200 && (!u.endsWith(".json") || Boolean(JSON.parse(t).steps?.length));
      }, "docs/21/" + encodeURIComponent(f)),
    ),
  );
  check("交付文档齐全（说明、会员规则、复购率口径、guide.json）", docs.every(Boolean), docs.map((x) => (x ? "有" : "缺")).join(","));
  check("页面没有脚本错误", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (e) {
  check("检查过程出错", false, e.message.split("\n")[0]);
} finally {
  await p.goto(BASE + "?reset=21#/").catch(() => {});
  await p.waitForTimeout(600).catch(() => {});
  await browser.close();
}

const bad = results.filter((r) => !r.ok);
console.log(`\n#21 端到端：${results.length - bad.length} / ${results.length} 项通过`);
process.exit(bad.length ? 1 : 0);
