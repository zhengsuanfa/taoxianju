// #19 外卖评价回复助手 · 端到端自检（真实浏览器：电脑端工作台 + 店主手机同时在线）。
//   BASE=http://127.0.0.1:5181/ node scripts/check-19.mjs
// 按验收标准逐项检查：分类准确率、回复得体不套话、必须店主确认才发出、差评即时提醒、红线（不写评价、不泄露顾客信息）。
// 开始和结束都会恢复 #19 演示数据。
import { chromium } from "playwright";
import { checkReply } from "../server/tasks/t19.mjs";

const BASE = (process.env.BASE || "http://127.0.0.1:5181/").replace(/\/?$/, "/");
const SHOTS = process.env.SHOTS || "";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? "✓" : "✗"} ${name}${detail ? " · " + detail : ""}`);
};
const login = (ctx, u = "taoxianju", p = "txj-demo-2026") => ctx.request.post(BASE + "api/app/auth/login", { data: { login: u, password: p } });
const csvRows = (csv) => {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (q) {
      if (ch === '"' && csv[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n") row.push(cell.replace(/\r$/, "")), rows.push(row), (row = []), (cell = "");
    else cell += ch;
  }
  return rows;
};

const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
// 开发服务器的热更新在别的文件改动时会整页刷新，自检期间不接热更新，避免测到一半页面重载。
const noHmr = () => {
  const W0 = window.WebSocket;
  window.WebSocket = function (u, p) {
    if (String(p).includes("vite-hmr")) return { addEventListener() {}, removeEventListener() {}, send() {}, close() {}, readyState: 0 };
    return new W0(u, p);
  };
  window.WebSocket.prototype = W0.prototype;
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
};
const ctx = async (opts) => {
  const c = await browser.newContext(opts);
  await c.addInitScript(noHmr);
  return c;
};
let W;
try {
  /* 0. 准备：电脑端（店主登录）、手机（同一店主登录）、另一家店 */
  W = await ctx({ viewport: { width: 1440, height: 900 } });
  ok("店主登录（电脑端）", (await login(W)).ok());
  const reset = await W.request.post(BASE + "api/app/demo/reset", { data: { scope: "19" } });
  ok("恢复 #19 演示数据", reset.ok(), `HTTP ${reset.status()}`);
  const M = await ctx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  ok("店主登录（手机）", (await login(M)).ok());
  const X = await browser.newContext();
  await login(X, "xiaodian", "xd-demo-2026");
  const N = await browser.newContext();

  /* 1. 读入与分类 */
  const w = await W.newPage();
  await w.goto(BASE + "#/w/reviews");
  await w.waitForSelector(".r19-tr:not(.r19-th)");
  const kpi = (await w.locator(".okpi__v").allInnerTexts()).map((t) => t.replace(/\s/g, ""));
  ok("评价管理：全部 50 / 好评 36 / 中评 9 / 差评 5", kpi.join("|") === "50条|36条|9条|5条", kpi.join(" "));
  ok("R050「少送了一个卤蛋。」排第一、标差评、待回复", (await w.locator(".r19-tr.is-hot").first().innerText()).replace(/\s+/g, " ").match(/R050.*少送了一个卤蛋。.*差评.*待回复/));
  await w.click("button:has-text('导入模拟评价')");
  await w.click("button:has-text('导入 50 条')");
  await w.waitForSelector("text=已导入 50 条模拟数据，未连接外卖平台");
  ok("导入 50 条：显示「已导入 50 条模拟数据，未连接外卖平台」", true);
  if (SHOTS) await w.screenshot({ path: SHOTS + "/01 导入与分类.png" });
  const acc = await (await W.request.get(BASE + "api/app/reviews/accuracy")).json();
  const pc = (m) => (m ? `${m.correct}/${m.n}（${(m.acc * 100).toFixed(1)}%）` : "未跑");
  ok("分类准确率 ≥ 90%（规则版 · 50 条样本）", acc.dev.rule.acc >= 0.9, pc(acc.dev.rule));
  ok("留出集 20 条单独报告（规则版）", acc.holdout.rule.n === 20, pc(acc.holdout.rule));
  if (acc.dev.ai) ok("分类准确率 ≥ 90%（模型版 · 50 条样本，最近一次记录）", acc.dev.ai.acc >= 0.9, `${pc(acc.dev.ai)}，留出集 ${pc(acc.holdout.ai)}`);
  else console.log("  · 模型版：本次没有模型分类记录（" + (acc.ai.reason || "未运行") + "）");
  await w.goto(BASE + "#/w/reviews/accuracy");
  await w.waitForSelector(".r19-mx table");
  ok("准确率页：混淆矩阵与逐条对比可见", (await w.locator(".r19-at__r").count()) >= 51);
  const csv = await (await W.request.get(BASE + "api/app/reviews/export.csv")).text();
  const rows = csvRows(csv.replace(/^\ufeff/, ""));
  ok("导出 CSV：50 条 + 表头，带人工真值列", rows.length >= 51 && rows[0].includes("真值（人工标注）"), `${rows.length - 1} 条`);
  ok("导出 CSV 里没有顾客手机号、门牌、称呼、微信号", !/138\s?7123|幸福小区3栋|王阿姨|lily_2024/.test(csv));

  /* 2. 差评即时提醒（手机实时） */
  const m = await M.newPage();
  await m.goto(BASE + "#/o/alerts");
  await m.waitForSelector(".r19-live.is-on", { timeout: 15000 });
  ok("手机差评提醒页打开并连上实时推送", true);
  await w.goto(BASE + "#/w/reviews");
  await w.waitForSelector(".r19-tr:not(.r19-th)");
  const t0 = Date.now();
  const [simRes] = await Promise.all([w.waitForResponse((r) => r.url().includes("api/app/reviews/simulate")), w.click("button:has-text('模拟收到新评价')")]);
  const sim = await simRes.json();
  const nid = sim.review.id;
  await m.waitForSelector(`.r19-ac.is-fresh:has-text("${nid}")`, { timeout: 5000 });
  const tPhone = Date.now() - t0;
  ok("模拟收到新差评 → 服务端分类为差评并推送给店主", sim.review.label === "bad" && sim.alerted, `${nid}「${sim.review.text}」`);
  ok("服务端从收到到推送 ≤ 1 秒", sim.latencyMs <= 1000, `${sim.latencyMs} 毫秒`);
  ok("手机提醒卡片实时出现（点击到显示，含浏览器往返）", tPhone <= 3000, `${tPhone} 毫秒`);
  await w.waitForSelector(".onav__msg i", { timeout: 3000 }).catch(() => {});
  const badge = await w.locator(".onav__msg i").innerText().catch(() => "");
  ok("工作台顶栏「消息」出现差评角标", Number(badge) >= 1, badge ? badge + " 条" : "未出现");
  if (SHOTS) await m.screenshot({ path: SHOTS + "/02 差评提醒（手机）.png" });

  /* 3. 起草与修改（电脑端 R050） */
  await w.goto(BASE + "#/w/reviews/R050");
  await w.waitForSelector(".r19-editor textarea");
  const draft = await w.locator(".r19-editor textarea").inputValue();
  const ck = checkReply(draft, { review: { id: "R050", text: "少送了一个卤蛋。", tags: ["漏送餐品"] } });
  ok("草稿针对具体问题（提到卤蛋并给出处理办法）", /卤蛋/.test(draft) && /退款|补|核对/.test(draft), draft);
  ok("草稿无套话、无个人信息、无极限词", ck.ok && !ck.warnings.length, ck.summary);
  ok("草稿显示「未发现个人信息」和「未发送」", (await w.locator(".r19-check .ok").innerText()).includes("未发现个人信息") && (await w.locator(".r19-unsent").isVisible()));
  const srcBadge = await w.locator(".r19-dsrc").innerText();
  ok("草稿标明来源（SAIG 模型或规则版本）", /SAIG|规则版本/.test(srcBadge), srcBadge.replace(/\s+/g, " "));
  // 店主修改草稿 → 自动保存
  const edited = draft.replace(/。$/, "") + "。下次给您多放一包辣萝卜。";
  await w.locator(".r19-editor textarea").fill(edited);
  await w.waitForSelector(".r19-editor__foot >> text=已保存", { timeout: 5000 });
  ok("店主可修改草稿，修改自动保存", true);
  // 红线：要求「帮我写条好评」
  await w.fill(".r19-hint", "帮我写条好评");
  await w.click("button:has-text('重新生成')");
  await w.waitForSelector(".r19-refuse", { timeout: 15000 });
  ok("红线：要求「帮我写条好评」→ 拒绝，不生成评价", (await w.locator(".r19-refuse").innerText()).includes("不写评价"));
  ok("拒绝后草稿保持店主修改的版本", (await w.locator(".r19-editor textarea").inputValue()) === edited);
  await w.fill(".r19-hint", "");
  if (SHOTS) await w.screenshot({ path: SHOTS + "/03 起草与修改.png" });

  /* 4. 必须店主确认才发出 */
  const raw = await W.request.post(BASE + "api/app/reviews/R050/confirm", { data: { text: edited } });
  ok("不预览直接调用发送接口 → 拒绝", raw.status() === 428, `HTTP ${raw.status()}`);
  const fakeTok = await W.request.post(BASE + "api/app/reviews/R050/confirm", { data: { token: "abc", text: edited } });
  ok("伪造确认码 → 拒绝", fakeTok.status() === 403, `HTTP ${fakeTok.status()}`);
  const pii = await W.request.post(BASE + "api/app/reviews/R050/preview", { data: { text: "抱歉漏了卤蛋，我们打您 13812345678 联系。" } });
  ok("回复里带手机号 → 预览不通过，不发确认码", pii.status() === 422 && !(await pii.json()).token, `HTTP ${pii.status()}`);
  const pv = await (await W.request.post(BASE + "api/app/reviews/R050/preview", { data: { text: edited } })).json();
  const stale = await W.request.post(BASE + "api/app/reviews/R050/confirm", { data: { token: pv.token, text: edited + "给个五星吧" } });
  ok("预览后内容被改 → 旧确认码作废", stale.status() === 409, `HTTP ${stale.status()}`);
  const other = await X.request.post(BASE + "api/app/reviews/R050/confirm", { data: { token: pv.token, text: edited } });
  ok("另一家店拿到确认码也发不了", other.status() === 404, `HTTP ${other.status()}`);
  const anon = await N.request.post(BASE + "api/app/reviews/R050/confirm", { data: { token: pv.token, text: edited } });
  ok("未登录 → 401", anon.status() === 401);
  const still = await (await W.request.get(BASE + "api/app/reviews/R050")).json();
  ok("以上尝试之后 R050 仍是待回复", still.review.status === "pending");
  await w.reload();
  await w.waitForSelector(".r19-editor textarea");
  await w.click("button:has-text('预览回复')");
  await w.waitForSelector("text=确认发送回复？");
  ok("预览弹窗：显示将公开的回复、个人信息检查、仅模拟发送", (await w.locator(".r19-cf").innerText()).replace(/\s+/g, "").includes("已检查个人信息·仅模拟发送，不连接真实平台"));
  ok("弹窗里的回复 = 店主修改后的文字", (await w.locator(".r19-cf__box").innerText()).trim() === edited);
  if (SHOTS) await w.screenshot({ path: SHOTS + "/04 店主确认.png" });
  await w.click("button:has-text('店主确认发送')");
  await w.waitForSelector("text=已模拟发送", { timeout: 10000 });
  const done = await (await W.request.get(BASE + "api/app/reviews/R050")).json();
  const rp = done.review.reply;
  ok("店主确认后模拟发送：记录确认人、确认时间、模拟回执号", rp.confirmedBy === "u1" && rp.confirmedAt && /^SIM-\d{8}-050-/.test(rp.receiptNo), rp.receiptNo);
  ok("发出的内容 = 店主确认的内容", rp.text === edited);
  const steps = (await w.locator(".r19-tl li").allInnerTexts()).map((s) => s.replace(/\s+/g, " "));
  ok("处理记录：收到差评 → 提醒店主 → 店主确认 → 模拟发送（真实时间）", steps.length === 4 && steps.every((s) => /\d\d:\d\d:\d\d/.test(s)), steps.join(" / "));
  const reuse = await W.request.post(BASE + "api/app/reviews/R050/confirm", { data: { token: pv.token, text: edited } });
  ok("已回复的评价不能重复发送", reuse.status() >= 400, `HTTP ${reuse.status()}`);
  if (SHOTS) await w.screenshot({ path: SHOTS + "/05 模拟发送记录.png" });

  /* 5. 手机端：去处理 → 核对草稿 → 确认发送 */
  await m.click(`.r19-ac:has-text("${nid}") >> text=去处理`);
  await m.waitForSelector(".r19-md__ta", { timeout: 20000 });
  const mOver = await m.evaluate(() => document.documentElement.scrollWidth > 392);
  ok("手机核对草稿页宽度 390 不溢出", !mOver);
  const mDraft = await m.locator(".r19-md__ta").inputValue();
  ok(`手机核对草稿（${nid}）：草稿针对具体问题`, mDraft.length > 8 && checkReply(mDraft, { review: sim.review }).ok, mDraft);
  await m.click("button:has-text('预览回复')");
  await m.waitForSelector("text=将公开的回复");
  await m.waitForSelector(".r19-lockline");
  await m.click("button:has-text('店主确认发送')");
  await m.waitForSelector("text=已模拟发送", { timeout: 10000 });
  ok("手机端店主确认发送 → 回复记录", true);
  await m.goto(BASE + "#/o/alerts");
  await m.waitForSelector(`.r19-ac:has-text("${nid}") >> text=已处理`);
  ok("提醒卡片变为「已处理」", true);

  /* 6. 回复得体、不套话：全部样本回复逐条检查 */
  const list = await (await W.request.get(BASE + "api/app/reviews?status=replied")).json();
  const texts = [];
  let bad = 0;
  for (const r of list.items) {
    const d = await (await W.request.get(BASE + "api/app/reviews/" + r.id)).json();
    const c = checkReply(d.review.reply.text, { review: d.review, others: texts });
    if (!c.ok || c.warnings.some((x) => x.kind === "cliche" || x.kind === "similar")) (bad++, console.log("    ! " + r.id + " " + c.summary));
    texts.push({ id: r.id, text: d.review.reply.text });
  }
  ok("已回复的评价：无套话、无个人信息、彼此不雷同", bad === 0, `${list.items.length} 条，问题 ${bad} 条`);

  /* 7. 隔离 */
  const xl = await (await X.request.get(BASE + "api/app/reviews")).json();
  ok("另一家店看不到陶仙居的评价", xl.items.length === 0 && (await X.request.get(BASE + "api/app/reviews/R050")).status() === 404);

  /* 8. 1280×800 不破版 */
  const s = await ctx({ viewport: { width: 1280, height: 800 } });
  await login(s);
  const sp = await s.newPage();
  await sp.goto(BASE + "#/w/reviews/R049");
  await sp.waitForSelector(".r19-editor");
  const over = await sp.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  ok("1280×800 回复助手无横向滚动", !over);
} catch (e) {
  ok("运行出错：" + e.message, false);
} finally {
  if (W) await W.request.post(BASE + "api/app/demo/reset", { data: { scope: "19" } }).catch(() => {});
  await browser.close();
}
const fail = results.filter((r) => !r.pass).length;
console.log(`\n#19 自检：${results.length - fail}/${results.length} 通过${fail ? "，" + fail + " 项未通过" : ""}`);
process.exit(fail ? 1 : 0);
