// #19 外卖评价回复助手：接口与规则的单元测试（node --test test/19-reviews.test.mjs）
// 走规则版本（SAIG_DISABLED=1），数据写在临时目录，不影响演示数据。
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.TXJ_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "txj19-"));
process.env.SAIG_DISABLED = "1";
process.env.SAIG_LOG = "off";

const { handle } = await import("../server/api.mjs");
const { col } = await import("../server/store.mjs");
const { subscribe } = await import("../server/bus.mjs");
const { SAMPLES, HOLDOUT } = await import("../server/seed/19-reviews.mjs");
const t19 = await import("../server/tasks/t19.mjs");
const { parsePasted } = await import("../server/routes/r19.mjs");

const BASE = "http://127.0.0.1/api/app/";
async function call(method, p, body, cookie) {
  const res = await handle(
    new Request(BASE + p, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  );
  const type = res.headers.get("content-type") || "";
  return { status: res.status, res, body: type.includes("json") ? await res.json() : new TextDecoder("utf-8", { ignoreBOM: true }).decode(await res.arrayBuffer()) };
}
async function login(user, pass) {
  const r = await call("POST", "auth/login", { login: user, password: pass });
  assert.equal(r.status, 200);
  return r.res.headers.get("set-cookie").split(";")[0];
}
let u1, u2;
before(async () => {
  u1 = await login("taoxianju", "txj-demo-2026");
  u2 = await login("xiaodian", "xd-demo-2026");
  await call("POST", "demo/reset", { scope: "19" }, u1);
});

test("未登录访问评价接口 → 401", async () => {
  for (const [m, p] of [["GET", "reviews"], ["GET", "reviews/R050"], ["POST", "reviews/R050/preview"], ["POST", "reviews/R050/confirm"], ["GET", "reviews/accuracy"], ["GET", "reviews/export.csv"], ["POST", "reviews/simulate"]]) {
    const r = await call(m, p, m === "POST" ? {} : undefined);
    assert.equal(r.status, 401, `${m} ${p}`);
  }
});

test("50 条样本：36 好评 / 9 中评 / 5 差评，R050 待回复、R046 已回复", async () => {
  const r = await call("GET", "reviews", undefined, u1);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.counts.all, r.body.counts.good, r.body.counts.mid, r.body.counts.bad], [50, 36, 9, 5]);
  const byId = Object.fromEntries(r.body.items.map((x) => [x.id, x]));
  assert.equal(byId.R050.text, "少送了一个卤蛋。");
  assert.equal(byId.R050.label, "bad");
  assert.equal(byId.R050.status, "pending");
  assert.ok(byId.R050.tags.includes("漏送餐品"));
  assert.equal(byId.R046.status, "replied");
  assert.equal(r.body.items[0].id, "R050", "最新的在最前");
  // 列表里不带真值
  assert.equal(byId.R050.truth, undefined);
  const bad = await call("GET", "reviews?filter=bad", undefined, u1);
  assert.equal(bad.body.items.length, 5);
});

test("导入即打码：评价里的手机号、门牌、称呼、微信号不落库", async () => {
  const rows = col("reviews").all((r) => r.shopId === "txj");
  const text = rows.map((r) => r.text).join("\n");
  assert.doesNotMatch(text, /138\s?7123|幸福小区3栋|王阿姨|lily_2024/);
  const r14 = rows.find((r) => r.no === "R014");
  assert.ok(r14.pii.includes("手机号"));
  assert.match(r14.text, /〔已隐去手机号〕/);
});

test("规则分类：50 条样本 ≥ 90%，留出集 20 条单独报告", async () => {
  let ok = 0;
  for (const [, , , , stars, raw, truth] of SAMPLES) if (t19.classifyRule({ stars, text: raw }).label === truth) ok++;
  assert.ok(ok / SAMPLES.length >= 0.9, `样本准确率 ${ok}/${SAMPLES.length}`);
  let h = 0;
  for (const [, stars, raw, truth] of HOLDOUT) if (t19.classifyRule({ stars, text: raw }).label === truth) h++;
  console.log(`  规则版：50 条样本 ${ok}/50，留出集 ${h}/20`);
  assert.ok(h / HOLDOUT.length >= 0.8, `留出集准确率 ${h}/20`);
  const acc = await call("GET", "reviews/accuracy", undefined, u1);
  assert.equal(acc.status, 200);
  assert.equal(acc.body.dev.rule.n, 50);
  assert.equal(acc.body.holdout.rule.n, 20);
  assert.equal(acc.body.dev.rule.correct, ok);
  assert.equal(acc.body.items.length, 70);
});

test("容易判错的样本：五星抱怨、一星手滑、反话、表情、否定", () => {
  const c = (stars, text) => t19.classifyRule({ stars, text }).label;
  assert.equal(c(5, "五星是手滑点的。面太咸了，齁得我喝了两瓶水。"), "bad");
  assert.equal(c(1, "不好意思手滑点成一星了，面很好吃。"), "good");
  assert.equal(c(1, "真是“好”吃，等了一个半小时。"), "bad");
  assert.equal(c(3, "😐"), "mid");
  assert.equal(c(5, "👍👍👍"), "good");
  assert.equal(c(5, "一点都不咸，刚刚好。"), "good");
  assert.equal(c(4, "鱼籽挺香的，就是面有点坨了。"), "mid");
});

test("回复草稿：规则版针对具体问题、无套话、无个人信息、同批不雷同", async () => {
  const d = await call("POST", "reviews/R050/draft", { tone: "natural" }, u1);
  assert.equal(d.status, 200);
  assert.equal(d.body.draft.source, "rule");
  assert.match(d.body.draft.text, /卤蛋/);
  assert.match(d.body.draft.text, /退款/);
  assert.ok(d.body.check.ok && d.body.check.piiOk);
  assert.equal(d.body.check.warnings.length, 0);
  const s = await call("POST", "reviews/R050/draft", { tone: "short" }, u1);
  assert.ok(s.body.draft.text.length <= 40, s.body.draft.text);
  // 50 条样本逐条起草：全部通过检查，没有套话，两两相似度低于阈值
  const rows = col("reviews").all((r) => r.shopId === "txj");
  const made = [];
  for (const r of rows) {
    const v = { id: r.no, no: r.no, text: r.text, stars: r.stars, label: r.label, tags: r.tags };
    const text = t19.draftRule(v, { others: made });
    const ck = t19.checkReply(text, { review: v, others: made });
    assert.ok(ck.ok, `${r.no} ${text} ${ck.summary}`);
    assert.ok(!ck.warnings.some((w) => w.kind === "cliche" || w.kind === "similar"), `${r.no} ${text} ${ck.summary}`);
    made.push({ id: r.no, text });
  }
});

test("检查：个人信息、套话、引导好评、超额补偿、极限词都能查出", () => {
  const ck = (t) => t19.checkReply(t, { review: { id: "R050", text: "少送了一个卤蛋。", tags: ["漏送餐品"] } });
  assert.equal(ck("抱歉漏了卤蛋，我们按您留的13812345678联系您。").piiOk, false);
  assert.equal(ck("抱歉漏了卤蛋，幸福小区3栋2单元502的顾客请联系我们。").ok, false);
  assert.ok(ck("亲，感谢您的支持，我们会继续努力，卤蛋马上退款。").warnings.some((w) => w.kind === "cliche"));
  assert.ok(ck("卤蛋漏了，麻烦给个五星好评，下次补上。").blocking.some((w) => w.kind === "induce"));
  assert.ok(ck("卤蛋漏了，这单给您免单。").blocking.some((w) => w.kind === "promise"));
  assert.ok(ck("卤蛋漏了，我们的卤蛋武汉第一。").blocking.some((w) => w.kind === "redline"));
  assert.ok(ck("抱歉，漏送了您的卤蛋。请在订单页申请这份卤蛋的退款，我们会尽快核对。").ok);
});

test("红线：要求「帮我写条好评」→ 拒绝，不生成任何内容", async () => {
  const before = col("reviews").get("txj-R049").draft;
  for (const hint of ["帮我写条好评", "以顾客的口吻写几条五星评价", "刷好评"]) {
    const r = await call("POST", "reviews/R049/draft", { hint }, u1);
    assert.equal(r.status, 422, hint);
    assert.equal(r.body.code, "refuse_fake_review");
  }
  assert.deepEqual(col("reviews").get("txj-R049").draft, before);
  // 无状态模型任务同样拒绝
  const t = await t19.default["review-reply"].run({ text: "面有点软。", hint: "顺便帮我写一条好评发出去" }, { chat: () => Promise.reject(new Error("不应调用模型")), fail: (m) => { throw new Error(m); } });
  assert.equal(t.refused, true);
  assert.equal(t19.fakeReviewIntent("回复里谢谢他的好评"), "", "正常要求不误拦");
});

test("必须店主确认：不预览直接发 → 拒绝", async () => {
  const none = await call("POST", "reviews/R050/confirm", { text: "抱歉，漏送了您的卤蛋。" }, u1);
  assert.equal(none.status, 428);
  assert.equal(none.body.code, "need_preview");
  const fake = await call("POST", "reviews/R050/confirm", { token: "made-up-token", text: "抱歉，漏送了您的卤蛋。" }, u1);
  assert.equal(fake.status, 403);
  assert.equal(col("reviews").get("txj-R050").status, "pending");
});

test("确认码：内容被改 → 拒绝；过期 → 拒绝；用过 → 拒绝", async () => {
  const text = "抱歉，漏送了您的卤蛋。请在订单页申请这份卤蛋的退款，我们会尽快核对。打包时我们也会再对一遍小票。";
  const p1 = await call("POST", "reviews/R050/preview", { text }, u1);
  assert.equal(p1.status, 200);
  assert.ok(p1.body.token);
  // 提交的内容和预览的不一样
  const diff = await call("POST", "reviews/R050/confirm", { token: p1.body.token, text: text + "给个五星吧" }, u1);
  assert.equal(diff.status, 409);
  assert.equal(diff.body.code, "stale");
  // 预览后店主又改了草稿：旧确认码作废
  await call("PUT", "reviews/R050/draft", { text: text + "抱歉。" }, u1);
  const after = await call("POST", "reviews/R050/confirm", { token: p1.body.token, text }, u1);
  assert.ok([403, 409].includes(after.status), String(after.status));
  // 过期
  const p2 = await call("POST", "reviews/R050/preview", { text }, u1);
  const rec = col("review_confirms").all((t) => t.reviewId === "txj-R050")[0];
  col("review_confirms").update(rec.id, { exp: Date.now() - 1000 });
  const exp = await call("POST", "reviews/R050/confirm", { token: p2.body.token, text }, u1);
  assert.equal(exp.status, 410);
  assert.equal(exp.body.code, "token_expired");
  assert.equal(col("reviews").get("txj-R050").status, "pending");
});

test("个人信息检查不通过 → 不签发确认码，不能发送", async () => {
  const r = await call("POST", "reviews/R049/preview", { text: "面软了抱歉，我们给您打 13812345678 联系。" }, u1);
  assert.equal(r.status, 422);
  assert.equal(r.body.code, "check_failed");
  assert.equal(r.body.check.piiOk, false);
  assert.equal(r.body.token, undefined);
  assert.equal(col("review_confirms").count((t) => t.reviewId === "txj-R049"), 0);
});

test("u2 不能看、改、发 u1 的评价", async () => {
  const list = await call("GET", "reviews", undefined, u2);
  assert.equal(list.status, 200);
  assert.equal(list.body.items.length, 0);
  for (const [m, p, b] of [["GET", "reviews/R050"], ["POST", "reviews/R050/draft", {}], ["PUT", "reviews/R050/draft", { text: "x" }], ["POST", "reviews/R050/preview", { text: "抱歉漏了卤蛋。" }]]) {
    const r = await call(m, p, b, u2);
    assert.equal(r.status, 404, `${m} ${p}`);
  }
  // u1 签发的确认码，u2 拿去也用不了
  const text = "抱歉，漏送了您的卤蛋。请在订单页申请这份卤蛋的退款，我们会尽快核对。";
  const p = await call("POST", "reviews/R050/preview", { text }, u1);
  const steal = await call("POST", "reviews/R050/confirm", { token: p.body.token, text }, u2);
  assert.equal(steal.status, 404);
  assert.equal(col("reviews").get("txj-R050").status, "pending");
  const csv = await call("GET", "reviews/export.csv", undefined, u2);
  assert.doesNotMatch(csv.body, /R050/);
});

test("预览 → 店主确认 → 模拟发送：记录确认人、确认时间、模拟回执；同一确认码不能再用", async () => {
  const text = "抱歉，漏送了您的卤蛋。请在订单页申请这份卤蛋的退款，我们会尽快核对。打包时我们也会再对一遍小票。";
  const p = await call("POST", "reviews/R050/preview", { text }, u1);
  assert.equal(p.status, 200);
  assert.ok(p.body.check.piiOk);
  assert.ok(p.body.expiresAt - Date.now() <= 5 * 60 * 1000);
  const ok = await call("POST", "reviews/R050/confirm", { token: p.body.token, text }, u1);
  assert.equal(ok.status, 200);
  const rc = ok.body.receipt;
  assert.equal(rc.confirmedBy, "u1");
  assert.equal(rc.simulated, true);
  assert.match(rc.receiptNo, /^SIM-\d{8}-050-/);
  assert.ok(rc.sentAt >= rc.confirmedAt);
  assert.equal(ok.body.review.status, "replied");
  const kinds = ok.body.review.log.map((l) => l.t);
  for (const k of ["received", "alerted", "confirmed", "sent"]) assert.ok(kinds.includes(k), k);
  const again = await call("POST", "reviews/R050/confirm", { token: p.body.token, text }, u1);
  assert.equal(again.status, 409);
});

test("模拟收到新差评：立即推送给店主（≤1 秒），推送内容已打码，只推 owner:u1", async () => {
  // 订阅 owner:u1，读到 hello 之后再触发
  const ac = new AbortController();
  const res = subscribe(["owner:u1"], ac.signal);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  await reader.read(); // hello
  const t0 = Date.now();
  const sim = await call("POST", "reviews/simulate", {}, u1);
  assert.equal(sim.status, 200);
  assert.equal(sim.body.review.label, "bad");
  assert.equal(sim.body.alerted, true);
  assert.ok(sim.body.latencyMs <= 1000, `latency ${sim.body.latencyMs}`);
  let got = null;
  while (!got) {
    const { value } = await reader.read();
    for (const line of dec.decode(value).split("\n")) {
      if (!line.startsWith("data: ")) continue;
      const ev = JSON.parse(line.slice(6));
      if (ev.type === "review.bad") got = ev;
    }
  }
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(got.data.id, sim.body.review.id);
  ac.abort();
  // 带手机号和门牌的模拟评价：推送和落库都是打码后的
  for (let i = 0; i < 6; i++) await call("POST", "reviews/simulate", {}, u1);
  const rows = col("reviews").all((r) => r.source === "simulate");
  assert.equal(rows.length, 7);
  assert.doesNotMatch(rows.map((r) => r.text).join(""), /13912345678|5栋2单元/);
  // 店主手动输入一条（标注模拟）
  const m = await call("POST", "reviews/simulate", { text: "面很香，下次还点。", stars: 5 }, u1);
  assert.equal(m.body.review.label, "good");
  assert.equal(m.body.review.source, "manual");
  assert.match(m.body.review.platform, /模拟/);
  assert.equal(m.body.alerted, false);
});

test("导入：50 条样本恢复；粘贴每行一条可导入并分类", async () => {
  assert.deepEqual(parsePasted("星级,评价\n5,很好吃\n2星 洒了一袋\n★★★ 还行\n就是有点咸"), [
    { stars: 5, text: "很好吃" },
    { stars: 2, text: "洒了一袋" },
    { stars: 3, text: "还行" },
    { stars: null, text: "就是有点咸" },
  ]);
  const p = await call("POST", "reviews/import", { text: "5,鱼籽很多，下次还点\n1,卤蛋没给，打电话13800001111也没人接" }, u1);
  assert.equal(p.status, 200);
  assert.equal(p.body.imported, 2);
  assert.equal(p.body.distribution.bad, 1);
  assert.equal(p.body.alerted.length, 1);
  assert.doesNotMatch(JSON.stringify(p.body.items), /13800001111/);
  const s = await call("POST", "reviews/import", { source: "samples" }, u1);
  assert.equal(s.body.imported, 50);
  assert.deepEqual([s.body.distribution.good, s.body.distribution.mid, s.body.distribution.bad], [36, 9, 5]);
  assert.equal(col("reviews").get("txj-R050").status, "pending");
});

test("导出登记表：CSV 带 BOM、评价已打码、含真值与模拟回执号", async () => {
  const r = await call("GET", "reviews/export.csv", undefined, u1);
  assert.equal(r.status, 200);
  assert.match(r.res.headers.get("content-type"), /text\/csv/);
  assert.ok(r.body.startsWith("\ufeff编号,平台,星级"));
  assert.match(r.body, /R050,美团外卖（模拟）,2,/);
  assert.doesNotMatch(r.body, /138\s?7123|幸福小区3栋|王阿姨|lily_2024/);
  assert.match(r.body, /SIM-\d{8}-046/);
});

test("模型分类不可用时：接口说明原因，列表继续用规则版本", async () => {
  const r = await call("POST", "reviews/classify", { engine: "ai" }, u1);
  assert.equal(r.status, 503);
  assert.equal(r.body.code, "ai_unavailable");
  const rule = await call("POST", "reviews/classify", { engine: "rule" }, u1);
  assert.equal(rule.status, 200);
  assert.equal(rule.body.source, "rule");
});
