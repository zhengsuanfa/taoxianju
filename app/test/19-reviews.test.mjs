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
// 测试里用到的个人信息：任何一样出现在发给模型的内容里都算泄露
const PII_RX = /1[3-9]\d{9}|幸福小区|\d栋\d单元|王阿姨|李先生|lily_2024/;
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
  // 待回复的 4 条没有预置草稿（打开时由模型当场起草）；46 条已回复的是规则模板生成的示例回复，明确标出来源
  const pending = r.body.items.filter((x) => x.status === "pending");
  assert.deepEqual(pending.map((x) => x.id).sort(), ["R043", "R044", "R049", "R050"]);
  assert.ok(pending.every((x) => !x.hasDraft), "待回复的样本不预置草稿");
  const replied = r.body.items.filter((x) => x.status === "replied");
  assert.equal(replied.length, 46);
  assert.ok(replied.every((x) => x.replySeeded && x.replySource === "template"), "示例回复标为规则模板");
  const d50 = await call("GET", "reviews/R050", undefined, u1);
  assert.equal(d50.body.review.draft, null);
  assert.equal(d50.body.check, null);
  assert.equal(d50.body.review.suggestion.source, "rule", "还没起草时小陶建议只有规则提示");
  assert.equal(d50.body.review.suggestion.label, "规则提示");
  assert.ok(col("reviews").get("txj-R050").log.every((l) => l.t !== "drafted"), "R050 没有预置的起草记录");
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
  // 模型不可用：草稿标规则版本并写明原因；小陶建议退回查表，标「规则提示」并写明原因
  assert.match(d.body.draft.error, /SAIG_DISABLED/);
  assert.equal(d.body.draft.advice, null);
  assert.equal(d.body.suggestion.source, "rule");
  assert.equal(d.body.suggestion.label, "规则提示");
  assert.match(d.body.suggestion.error, /SAIG_DISABLED/);
  assert.ok(d.body.suggestion.text.length > 4);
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

test("打开没有草稿的待回复评价：自动起草只做一次，已有草稿或正在起草都不重复调用", async () => {
  const drafted = (id) => col("reviews").get("txj-" + id).log.filter((l) => l.t === "drafted").length;
  assert.equal(col("reviews").get("txj-R044").draft, null);
  // 两个页面同时打开（或 React 重复挂载）→ 两次 auto 请求，只起草一次
  const [a, b] = await Promise.all([call("POST", "reviews/R044/draft", { auto: true }, u1), call("POST", "reviews/R044/draft", { auto: true }, u1)]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(a.body.draft.text, b.body.draft.text);
  assert.equal(drafted("R044"), 1);
  assert.equal(col("reviews").get("txj-R044").draftCount, 1);
  assert.equal(col("reviews").get("txj-R044").log.find((l) => l.t === "drafted").auto, true);
  // 已有草稿：再自动调用直接返回原草稿
  const c = await call("POST", "reviews/R044/draft", { auto: true }, u1);
  assert.equal(c.body.reused, true);
  assert.equal(c.body.draft.text, a.body.draft.text);
  assert.equal(drafted("R044"), 1);
  // 店主主动「重新生成」不受影响
  const m = await call("POST", "reviews/R044/draft", { tone: "short", again: true }, u1);
  assert.equal(m.status, 200);
  assert.equal(drafted("R044"), 2);
  // 同一条正在起草（模型还没返回）：自动请求等那一次的结果，不另起一次
  const G = globalThis.__txj19;
  let release;
  const gate = new Promise((r) => (release = r));
  const job = gate.then(() => ({ draft: { text: "进行中的那一次", source: "ai", model: "m" }, check: null, suggestion: null }));
  G.drafting.set("txj-R043", job);
  const waiting = call("POST", "reviews/R043/draft", { auto: true }, u1);
  const mid = await call("GET", "reviews/R043", undefined, u1);
  assert.equal(mid.body.review.drafting, true);
  release();
  const w = await waiting;
  assert.equal(w.status, 200);
  assert.equal(w.body.reused, true);
  assert.equal(w.body.draft.text, "进行中的那一次");
  assert.equal(drafted("R043"), 0, "没有另起一次起草");
  G.drafting.delete("txj-R043");
});

test("模型起草：同一次调用返回回复和小陶建议；建议打码、去掉引导好评；提示词里只有打码后的评价", async () => {
  const review = { id: "R900", text: "少送了一个卤蛋，电话13812345678", stars: 2, label: "bad", tags: ["漏送餐品"] };
  let sent = null;
  const stub = (data) => async (o) => ((sent = o), { data, model: "stub-model", ms: 12 });
  const r = await t19.draftAI(review, { chat: stub({ refuse: false, reply: "卤蛋漏装了，抱歉。请在订单页申请这份卤蛋的退款，我们核对后同意。", advice: "先私信致歉，再核对打包清单" }) });
  assert.equal(r.advice, "先私信致歉，再核对打包清单");
  assert.equal(r.model, "stub-model");
  assert.doesNotMatch(sent.user, /13812345678/, "发给模型的评价已打码");
  assert.match(sent.system, /advice/);
  // 评价、最近的回复（可能是店主改过的草稿）、补充要求、现有草稿里的个人信息都不发给模型
  await t19.draftAI(
    { id: "R901", text: "幸福小区5栋2单元301的王阿姨，电话13912345678，微信 lily_2024，卤蛋没给", stars: 1, label: "bad", tags: ["漏送餐品"] },
    {
      chat: stub({ reply: "卤蛋漏了，抱歉。请在订单页申请这份卤蛋的退款。", advice: "先私信致歉" }),
      others: [{ id: "R049", text: "面软了抱歉，回电 13812345678，幸福小区3栋2单元502" }],
      hint: "提一下 13700001111 那位顾客的单",
      current: "李先生您好，卤蛋漏了，回电 13600002222",
    },
  );
  const all = JSON.stringify([sent.system, sent.user]);
  assert.doesNotMatch(all, PII_RX, "发给模型的内容不含个人信息");
  assert.match(sent.user, /〔已隐去/);
  const pii = await t19.draftAI(review, { chat: stub({ reply: "卤蛋漏了，抱歉。请在订单页申请这份卤蛋的退款。", advice: "打 13812345678 跟顾客道歉" }) });
  assert.doesNotMatch(pii.advice, /13812345678/);
  const induce = await t19.draftAI(review, { chat: stub({ reply: "卤蛋漏了，抱歉。请在订单页申请这份卤蛋的退款。", advice: "私信请顾客改一下评价" }) });
  assert.equal(induce.advice, "", "引导改评价的建议直接丢弃，改用规则提示");
  const none = await t19.draftAI(review, { chat: stub({ reply: "卤蛋漏了，抱歉。请在订单页申请这份卤蛋的退款。" }) });
  assert.equal(none.advice, "");
  // 无状态任务在模型不可用时：草稿和建议都标规则并写原因
  const t = await t19.default["review-reply"].run({ text: "面有点软。", stars: 3 }, { chat: () => Promise.reject(new Error("不应调用模型")), fail: (m) => { throw new Error(m); } });
  assert.equal(t.source, "rule");
  assert.match(t.error, /SAIG_DISABLED/);
  assert.equal(t.advice.source, "rule");
  assert.equal(t.advice.label, "规则提示");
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
  assert.ok(r.body.split("\r\n")[0].includes("回复来源"));
  const r046 = r.body.split("\r\n").find((l) => l.startsWith("R046,"));
  assert.match(r046, /示例回复（规则模板）/, "示例回复在登记表里标明是规则模板");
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

test("隐私（接口层 spy）：自动起草、重新生成、小陶建议发给 SAIG 的只有打码后的文字", async () => {
  const { loadConfig } = await import("../server/config.mjs");
  // 顾客评价带手机号、门牌、称呼、微信号（模型不可用时先收进来：入库即打码）
  const sim = await call("POST", "reviews/simulate", { text: "送到幸福小区5栋2单元301，王阿姨收的，电话13912345678，微信 lily_2024，卤蛋没给", stars: 1 }, u1);
  assert.equal(sim.status, 200);
  const id = sim.body.review.id;
  // 另一条评价上店主存了一份带手机号的草稿（会作为「最近的回复」带给模型，用来避免雷同）
  await call("PUT", "reviews/R049/draft", { text: "面软了抱歉，回电 13812345678，幸福小区3栋2单元502" }, u1);
  // 打开模型：假的 SAIG 配置 + spy 截获发出去的请求体，不连网，也不用真实密钥
  const bodies = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    bodies.push({ url: String(url), body: String(init?.body || "") });
    const content = JSON.stringify({ refuse: false, reply: "卤蛋没装进去，抱歉。请在订单页对这份卤蛋申请退款，我们核对后同意。", advice: "先私信致歉，再核对打包清单" });
    return new Response(JSON.stringify({ model: "spy-model", choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] }), { headers: { "content-type": "application/json" } });
  };
  loadConfig({ fresh: true, env: { SAIG_API_KEY: "spy-key", SAIG_BASE_URL: "http://saig.invalid/v1", SAIG_MODEL: "spy-model", SAIG_DISABLED: "0", SAIG_KEYCHAIN: "off" } });
  try {
    assert.equal(t19.aiReady(), true);
    const auto = await call("POST", `reviews/${id}/draft`, { auto: true }, u1);
    assert.equal(auto.status, 200);
    assert.equal(auto.body.draft.source, "ai");
    assert.equal(auto.body.draft.model, "spy-model", "模型名取接口返回");
    assert.equal(auto.body.suggestion.source, "ai");
    assert.equal(auto.body.suggestion.text, "先私信致歉，再核对打包清单");
    const again = await call("POST", `reviews/${id}/draft`, { tone: "sincere", again: true, hint: "提一下 13700001111 那位顾客的单", current: "李先生您好，回电 13600002222" }, u1);
    assert.equal(again.status, 200);
    assert.equal(bodies.length, 2, "自动起草 1 次 + 重新生成 1 次");
    for (const b of bodies) {
      assert.match(b.url, /saig\.invalid/);
      const msgs = JSON.parse(b.body).messages.map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
      assert.doesNotMatch(msgs, PII_RX, "发给模型的内容不含个人信息");
      assert.match(msgs, /〔已隐去手机号〕/, "评价以打码后的形式发送");
    }
  } finally {
    globalThis.fetch = realFetch;
    loadConfig({ fresh: true });
  }
  assert.equal(t19.aiReady(), false, "测试结束恢复 SAIG_DISABLED");
});
