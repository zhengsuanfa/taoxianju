// #19 外卖评价回复助手 · 业务接口（全部要求店主登录，只读写当前店主自己店铺的评价）。
//   GET  /reviews?filter=&label=&status=&q=   列表 + 分类统计
//   POST /reviews/import                      导入 50 条模拟样本（source:"samples"），或粘贴 CSV / 每行一条（text）
//   POST /reviews/simulate                    模拟收到一条新评价（预置轮换，或店主手动输入一条，标注模拟）
//   POST /reviews/classify                    重新分类：engine = rule（立即）| ai（后台批量，进度经 owner:<id> 推送）
//   GET  /reviews/accuracy                    分类准确率：50 条样本 + 20 条留出集，规则 / 模型 / 最终，混淆矩阵
//   GET  /reviews/export.csv                  导出登记表（评价已打码）
//   GET  /reviews/:id                         详情（含草稿、回复、处理记录）
//   POST /reviews/:id/draft                   生成回复草稿 + 小陶建议（tone、hint）；模型优先，规则兜底；拒绝「写评价 / 刷好评」。
//                                             auto:true 是页面打开一条还没有草稿的待回复评价时自动发起的：已有草稿直接返回，同一条正在起草就等那一次，不重复调用模型
//   PUT  /reviews/:id/draft                   店主修改草稿
//   POST /reviews/:id/preview                 发送前检查 + 签发一次性确认码（绑定店主、评价、草稿内容哈希，5 分钟有效）
//   POST /reviews/:id/confirm                 凭确认码模拟发送，生成模拟回执
// 红线：没有任何自动发送、批量发送的路径；发送只能是「预览 → 店主确认」一条一条来；回复过个人信息检查才可发送；
// 评价导入时即打码，原文中的个人信息不落库、不进模型；工具不生成评价、不刷好评。
import { createHash, randomBytes } from "node:crypto";
import { HttpError } from "../app.mjs";
import { col, seeder } from "../store.mjs";
import { publish } from "../bus.mjs";
import { registerReset } from "../lib/reset.mjs";
import { dateOf, timeOf } from "../clock.mjs";
import { SAMPLES, HOLDOUT, INCOMING, sampleRows, intake } from "../seed/19-reviews.mjs";
import {
  LABELS, TONES, POLICY, REFUSE_MESSAGE,
  classifyRule, classifyAI, draftRule, draftAI, checkReply, suggestion, fakeReviewIntent, aiReady, aiReason,
} from "../tasks/t19.mjs";

const R = () => col("reviews");
const CONF = () => col("review_confirms");
const EVAL = () => col("review_evals");
export const TOKEN_TTL = 5 * 60 * 1000;

seeder("reviews", () => sampleRows("txj", "u1"));
seeder("review_confirms", () => []);
seeder("review_evals", () => []);

// 重置本题：50 条样本回到初始状态（4 条待回复、都没有预置草稿；46 条带规则模板生成的示例回复），清掉模拟收到的评价和未用的确认码；模型的准确率记录保留
registerReset("19", () => {
  R().replace(() => true, sampleRows("txj", "u1"));
  CONF().replace(() => true, []);
});

const G = (globalThis.__txj19 ||= { jobs: new Map() });
G.drafting ||= new Map(); // 评价 id → 正在进行的起草（Promise），用来合并重复的自动起草
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const ymd = (ts) => dateOf(ts).replace(/-/g, "");

/* ---------------- 工具函数 ---------------- */
function rowsOf(shopId) {
  return R().all((r) => r.shopId === shopId);
}
function getRow(owner, no) {
  const r = R().get(`${owner.shopId}-${String(no || "").toUpperCase()}`);
  if (!r || r.shopId !== owner.shopId) throw new HttpError(404, "no_review", "没有这条评价，或它不属于当前店铺。");
  return r;
}
/** 给分类 / 起草 / 检查用的视图（id 用评价编号） */
const view = (r) => ({ id: r.no, no: r.no, text: r.text, stars: r.stars, label: r.label, tags: r.tags });
/** 本店其他评价的回复和草稿（雷同检查用），最近的在前 */
function othersOf(shopId, exceptNo) {
  return rowsOf(shopId)
    .filter((r) => r.no !== exceptNo && (r.reply?.text || r.draft?.text))
    .sort((a, b) => (b.reply?.sentAt || b.draft?.at || b.at) - (a.reply?.sentAt || a.draft?.at || a.at))
    .slice(0, 80)
    .map((r) => ({ id: r.no, text: r.reply?.text || r.draft?.text }));
}
function nextNo(shopId) {
  const n = Math.max(0, ...rowsOf(shopId).map((r) => Number(r.no.slice(1)) || 0));
  return "R" + String(n + 1).padStart(3, "0");
}
function counts(rows) {
  const c = { all: rows.length, good: 0, mid: 0, bad: 0, pending: 0, replied: 0, pendingBad: 0 };
  for (const r of rows) {
    c[r.label] = (c[r.label] || 0) + 1;
    c[r.status] = (c[r.status] || 0) + 1;
    if (r.label === "bad" && r.status === "pending") c.pendingBad++;
  }
  return c;
}
const firstLog = (r, t) => r.log?.find((x) => x.t === t);

/** 对外的评价视图：不含真值（真值只在准确率页出现）；评价文字已在导入时打码 */
function pub(r, full = false) {
  const alerted = firstLog(r, "alerted");
  const o = {
    id: r.no,
    platform: r.platform,
    stars: r.stars,
    text: r.text,
    pii: r.pii || [],
    at: r.at,
    label: r.label,
    labelName: LABELS[r.label],
    labelSource: r.labelSource,
    labelModel: r.labelModel || null,
    reason: r.reason,
    tags: r.tags || [],
    status: r.status,
    sample: Boolean(r.sample),
    source: r.source,
    alertedAt: alerted?.at || null,
    alertMs: alerted && !alerted.seed ? alerted.ms ?? null : null,
    hasDraft: Boolean(r.draft?.text),
    drafting: G.drafting.has(r.id),
    sentAt: r.reply?.sentAt || null,
    // 已回复的来源：template = 模拟样本自带的示例回复（规则模板生成，不是模型现场起草）
    replySource: r.reply?.source || null,
    replySeeded: Boolean(r.reply?.seeded),
  };
  if (full) Object.assign(o, { draft: r.draft || null, reply: r.reply || null, log: r.log || [], suggestion: adviceOf(r) });
  return o;
}

/**
 * 「小陶建议」：起草时模型一并给出的处理建议（source:"ai"，带模型名）；
 * 没有模型建议时（模型不可用 / 出错 / 没给出可用建议 / 还没起草）用规则查表，标「规则提示」并写原因。
 */
function adviceOf(r) {
  const a = r.draft?.advice;
  if (a?.text) return { text: a.text, source: "ai", model: a.model || null, ms: a.ms ?? null };
  const error = r.draft ? r.draft.adviceError || (r.draft.source === "owner" ? "草稿是店主手写的，没有模型建议" : null) : r.status === "pending" ? "还没有起草" : null;
  return { text: suggestion(r), source: "rule", label: "规则提示", error };
}

/** 错误原因后面接「，已改用规则版本」时去掉原因末尾的句号 */
const why = (e) => String(e?.message || e || "模型暂不可用").replace(/[。.\s]+$/, "");

function pushLog(id, entry) {
  return R().update(id, (r) => ({ ...r, log: [...(r.log || []), { at: Date.now(), ...entry }] }));
}

/** 差评即时提醒：只推给本店店主（owner:<店主id>），推送内容是打码后的评价；记录从收到到推送的耗时 */
function alertBad(row, via = "receive", t0 = Date.now()) {
  if (row.label !== "bad" || row.status !== "pending") return null;
  publish("owner:" + row.ownerId, "review.bad", { id: row.no, text: row.text, at: row.at, tags: row.tags, via });
  const done = Date.now();
  const ms = done - t0;
  pushLog(row.id, { t: "alerted", at: done, ms, via });
  return ms;
}

/* ---------------- 模型分类（后台） ---------------- */
function jobState(shopId) {
  const j = G.jobs.get(shopId);
  return j ? { running: j.running, done: j.done, total: j.total, startedAt: j.startedAt, finishedAt: j.finishedAt || null, error: j.error || null, model: j.model || null } : null;
}

/** 用模型给一批评价分类，校验后落库；失败的条目保留规则版本结果。withHoldout 时同时跑留出集并记下准确率评测结果 */
async function runAiClassify(owner, nos, { withHoldout = false } = {}) {
  const shopId = owner.shopId;
  if (G.jobs.get(shopId)?.running) return jobState(shopId);
  const rows = rowsOf(shopId).filter((r) => !nos || nos.includes(r.no));
  const items = rows.map((r) => ({ id: r.no, stars: r.stars, text: r.text }));
  if (withHoldout) for (const [id, stars, raw] of HOLDOUT) items.push({ id, stars, text: intake(raw).text });
  const job = { running: true, done: 0, total: items.length, startedAt: Date.now() };
  G.jobs.set(shopId, job);
  const topic = "owner:" + owner.id;
  publish(topic, "reviews.progress", { done: 0, total: items.length });
  (async () => {
    try {
      const r = await classifyAI(items, {
        batchSize: 20,
        concurrency: 2,
        onBatch: (p) => {
          job.done = p.done;
          publish(topic, "reviews.progress", p);
        },
      });
      job.model = r.model;
      const failed = new Set(r.errors.flatMap((e) => e.ids));
      let changed = 0;
      for (const row of rows) {
        const a = r.results.get(row.no);
        if (!a) continue;
        const cur = R().get(row.id);
        if (!cur) continue;
        if (cur.label !== a.label) changed++;
        const next = R().update(row.id, (x) => ({
          ...x,
          label: a.label,
          labelSource: "ai",
          labelModel: r.model,
          reason: a.reason || x.reason,
          tags: a.tags.length ? a.tags : x.tags,
          ruleLabel: x.labelSource === "rule" ? x.label : x.ruleLabel,
          log: [...x.log, { t: "classified", at: Date.now(), source: "ai", model: r.model, label: a.label }],
        }));
        if (next.label === "bad" && !firstLog(next, "alerted")) alertBad(next, "ai");
      }
      // 准确率评测记录（每家店一份，重置本题不清除）
      const evalItems = {};
      for (const it of items) if (r.results.has(it.id)) evalItems[it.id] = r.results.get(it.id);
      const prev = EVAL().get("eval-" + shopId);
      const doc = { id: "eval-" + shopId, shopId, at: Date.now(), model: r.model, ms: r.ms, items: { ...(withHoldout ? {} : prev?.items || {}), ...evalItems }, errors: r.errors, n: items.length, failed: failed.size };
      if (prev) EVAL().update(doc.id, doc);
      else EVAL().insert(doc);
      job.error = r.errors.length ? `${failed.size} 条模型没给出合法结果，保留规则版本：${r.errors[0].message}` : null;
      publish(topic, "reviews.classified", { changed, model: r.model, failed: failed.size, counts: counts(rowsOf(shopId)) });
    } catch (e) {
      job.error = e.message || String(e);
      publish(topic, "reviews.classified", { error: job.error, counts: counts(rowsOf(shopId)) });
    } finally {
      job.running = false;
      job.finishedAt = Date.now();
    }
  })();
  return jobState(shopId);
}

/* ---------------- 起草（模型优先，规则兜底） ---------------- */
/**
 * 起草一条回复，并在同一次模型调用里拿到「小陶建议」；结果写进这条评价的 draft。
 * 不跟随请求的取消信号：店主起草中途离开页面，这次起草照样完成并保存，回来就能看到，不会因为「请求已取消」落成规则草稿。
 */
async function generateDraft(me, row, { tone, hint, current, engine, again, auto }) {
  const others = othersOf(me.shopId, row.no);
  let text = "", source = "rule", model = null, ms = null, error = null, fixes = [];
  let advice = null, adviceError = null;
  if (engine !== "rule" && aiReady()) {
    try {
      const r = await draftAI(view(row), { tone, hint, current, others });
      if (r.refuse) {
        // 只有店主写了补充要求（或带着现有草稿重写）时，模型拒绝才算拒绝；自动起草时模型无故拒绝按失败处理，改用规则版本
        if (hint || current) {
          pushLog(row.id, { t: "refused", note: "模型拒绝：" + r.reason });
          throw new HttpError(422, "refuse_fake_review", REFUSE_MESSAGE, { matched: r.reason });
        }
        error = "模型没有起草（" + why(r.reason) + "），已改用规则版本";
        adviceError = error;
      } else {
        if (r.advice) advice = { text: r.advice, source: "ai", model: r.model, ms: r.ms };
        else adviceError = "模型没有给出可用的处理建议";
        const ck = checkReply(r.text, { review: view(row), others });
        const similar = ck.warnings.find((w) => w.kind === "similar" || w.kind === "cliche");
        if (!ck.ok) error = "模型草稿没通过检查（" + ck.blocking.map((x) => x.label).join("、") + "），已改用规则版本";
        else if (similar) error = "模型草稿" + similar.label + "，已改用规则版本";
        else (text = r.text), (source = "ai"), (model = r.model), (ms = r.ms), (fixes = r.fixes || []);
      }
    } catch (e) {
      if (e instanceof HttpError) throw e;
      error = why(e) + "，已改用规则版本";
      adviceError = error;
    }
  } else if (engine !== "rule") error = adviceError = aiReason();
  else adviceError = "店主选择了规则版本";
  if (!text) text = draftRule(view(row), { tone, others, salt: again ? (row.draftCount || 0) + 1 : 0 });
  const check = checkReply(text, { review: view(row), others });
  const draft = { text, tone, source, model, ms, error, fixes, advice, adviceError, at: Date.now(), edited: false, hint: hint || null, auto: Boolean(auto) };
  const next = R().update(row.id, (o) => ({ ...o, draft, draftCount: (o.draftCount || 0) + 1, log: [...o.log, { t: "drafted", at: draft.at, source, model, tone, auto: Boolean(auto) }] }));
  CONF().remove((t) => t.reviewId === row.id);
  return { draft, check, suggestion: adviceOf(next || { ...row, draft }) };
}

/* ---------------- 导入解析 ---------------- */
/** 粘贴的文本：每行一条，可写成「星级,评价」「5星 评价」「★★★★ 评价」或只有评价；第一行是表头时跳过 */
export function parsePasted(text) {
  const out = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    line = line.trim();
    if (!line) continue;
    if (/^(星级|stars?|评分)\s*[,，\t]/i.test(line) || /^(评价|内容|text)\s*$/i.test(line)) continue;
    let stars = null;
    let m;
    if ((m = /^"?([1-5])"?\s*(?:星|分)?\s*[,，\t|]\s*(.+)$/.exec(line))) (stars = +m[1]), (line = m[2]);
    else if ((m = /^([1-5])\s*(?:星|分)\s*(.+)$/.exec(line))) (stars = +m[1]), (line = m[2]);
    else if ((m = /^(★{1,5})☆*\s*(.+)$/.exec(line))) (stars = m[1].length), (line = m[2]);
    line = line.replace(/^"(.*)"$/, "$1").replace(/""/g, '"').trim();
    if (line) out.push({ stars, text: line.slice(0, 300) });
  }
  return out;
}

function newRow(owner, { no, stars, raw, platform, source, at, note }) {
  const { text, pii } = intake(raw);
  const c = classifyRule({ stars, text });
  const log = [{ t: "received", at, note }];
  if (pii.length) log.push({ t: "masked", at, note: "已隐去" + pii.join("、") });
  log.push({ t: "classified", at: Date.now(), source: "rule", label: c.label });
  return {
    id: `${owner.shopId}-${no}`,
    no,
    shopId: owner.shopId,
    ownerId: owner.id,
    platform,
    stars: stars || null,
    text,
    pii,
    at,
    receivedAt: at,
    truth: null,
    sample: false,
    source,
    label: c.label,
    labelSource: "rule",
    reason: c.reason,
    tags: c.tags,
    status: "pending",
    draft: null,
    reply: null,
    log,
  };
}

/* ---------------- 准确率 ---------------- */
function metrics(list, key) {
  const L = ["good", "mid", "bad"];
  const matrix = Object.fromEntries(L.map((t) => [t, Object.fromEntries(L.map((p) => [p, 0]))]));
  let n = 0, correct = 0;
  for (const x of list) {
    const p = x[key];
    if (!p) continue;
    n++;
    matrix[x.truth][p]++;
    if (p === x.truth) correct++;
  }
  if (!n) return null;
  const per = Object.fromEntries(
    L.map((t) => {
      const tp = matrix[t][t];
      const predicted = L.reduce((s, a) => s + matrix[a][t], 0);
      const actual = L.reduce((s, p) => s + matrix[t][p], 0);
      return [t, { precision: predicted ? tp / predicted : null, recall: actual ? tp / actual : null }];
    }),
  );
  return { n, correct, acc: correct / n, matrix, per };
}

function accuracy(owner) {
  const ev = EVAL().get("eval-" + owner.shopId);
  const store = new Map(rowsOf(owner.shopId).filter((r) => r.sample).map((r) => [r.no, r]));
  const dev = SAMPLES.map(([no, , , , stars, raw, truth]) => {
    const { text } = intake(raw);
    const rule = classifyRule({ stars, text });
    const row = store.get(no);
    return { set: "dev", id: no, stars, text, truth, rule: rule.label, ruleReason: rule.reason, ai: ev?.items?.[no]?.label || null, aiReason: ev?.items?.[no]?.reason || "", final: row?.label || null, finalSource: row?.labelSource || null };
  });
  const hold = HOLDOUT.map(([id, stars, raw, truth]) => {
    const { text } = intake(raw);
    const rule = classifyRule({ stars, text });
    const ai = ev?.items?.[id]?.label || null;
    return { set: "holdout", id, stars, text, truth, rule: rule.label, ruleReason: rule.reason, ai, aiReason: ev?.items?.[id]?.reason || "", final: ai || rule.label, finalSource: ai ? "ai" : "rule" };
  });
  const pack = (list) => ({ rule: metrics(list, "rule"), ai: metrics(list, "ai"), final: metrics(list, "final") });
  return {
    dev: pack(dev),
    holdout: pack(hold),
    items: [...dev, ...hold],
    eval: ev ? { at: ev.at, model: ev.model, ms: ev.ms, n: ev.n, failed: ev.failed || 0, errors: (ev.errors || []).map((e) => e.message).slice(0, 3) } : null,
    job: jobState(owner.shopId),
    ai: { ready: aiReady(), reason: aiReason() },
  };
}

/* ---------------- CSV ---------------- */
/** 回复来源：示例回复（规则模板）/ SAIG 模型（模型名取当时接口返回）/ 规则版本 / 店主手写；店主改过的加注 */
function replySource(rp) {
  if (!rp) return "";
  const base = rp.seeded || rp.source === "template" ? "示例回复（规则模板）" : rp.source === "ai" ? "SAIG 模型" + (rp.model ? " " + rp.model : "") : rp.source === "owner" ? "店主手写" : "规则版本";
  return base + (rp.edited ? "，店主修改过" : "");
}
const csvCell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const STATUS = { pending: "待回复", replied: "已回复（模拟发送）" };
function toCsv(rows) {
  const head = ["编号", "平台", "星级", "时间", "评价内容（已打码）", "隐去的个人信息", "真值（人工标注）", "分类", "分类来源", "问题标签", "分类依据", "状态", "回复内容", "回复来源", "模拟回执号", "店主确认时间", "是否模拟样本"];
  const lines = [head.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.no, r.platform, r.stars ?? "", `${dateOf(r.at)} ${timeOf(r.at)}`, r.text, (r.pii || []).join("、"), r.truth ? LABELS[r.truth] : "", LABELS[r.label],
        r.labelSource === "ai" ? "模型 " + (r.labelModel || "") : "规则", (r.tags || []).join("、"), r.reason || "", STATUS[r.status] || r.status, r.reply?.text || "", replySource(r.reply),
        r.reply?.receiptNo || "", r.reply?.confirmedAt ? `${dateOf(r.reply.confirmedAt)} ${timeOf(r.reply.confirmedAt)}` : "", r.sample ? "是" : "否",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}

/* ---------------- 路由 ---------------- */
export default [
  [
    "GET",
    "/reviews",
    (c) => {
      const me = c.need();
      const all = rowsOf(me.shopId).sort((a, b) => b.at - a.at);
      const f = String(c.query.filter || "");
      const label = String(c.query.label || (["good", "mid", "bad"].includes(f) ? f : ""));
      const status = String(c.query.status || (["pending", "replied"].includes(f) ? f : ""));
      const q = String(c.query.q || "").trim();
      const items = all.filter((r) => (!label || r.label === label) && (!status || r.status === status) && (!q || r.text.includes(q) || r.no === q.toUpperCase() || (r.tags || []).some((t) => t.includes(q))));
      return { items: items.map((r) => pub(r)), counts: counts(all), total: items.length, job: jobState(me.shopId), ai: { ready: aiReady(), reason: aiReason() } };
    },
  ],

  [
    "POST",
    "/reviews/import",
    async (c) => {
      const me = c.need();
      const b = await c.body();
      const t0 = Date.now();
      let fresh = [];
      if (b.source === "samples" || (!b.text && !b.source)) {
        const rows = sampleRows(me.shopId, me.id);
        R().replace((r) => r.shopId === me.shopId && r.sample, rows);
        fresh = rows;
      } else {
        const lines = parsePasted(b.text);
        if (!lines.length) throw new HttpError(400, "empty", "没有读到评价：每行一条，可写成「星级,评价」或只写评价。");
        if (lines.length > 100) throw new HttpError(413, "too_many", "一次最多导入 100 条。");
        let n = Math.max(0, ...rowsOf(me.shopId).map((r) => Number(r.no.slice(1)) || 0));
        fresh = lines.map((x, i) => newRow(me, { no: "R" + String(++n).padStart(3, "0"), stars: x.stars, raw: x.text, platform: "手动导入（模拟）", source: "paste", at: t0 + i, note: "店主粘贴导入" }));
        R().insertMany(fresh);
      }
      // 待回复的差评立即提醒店主
      const alerted = [];
      for (const r of fresh) {
        const cur = R().get(r.id);
        if (cur.label === "bad" && cur.status === "pending") {
          const ms = alertBad(cur, "import", t0);
          alerted.push({ id: cur.no, ms });
        }
      }
      publish("owner:" + me.id, "reviews.imported", { n: fresh.length });
      const job = aiReady() ? await runAiClassify(me, fresh.map((r) => r.no)) : null;
      const now = fresh.map((r) => R().get(r.id));
      return {
        imported: fresh.length,
        ids: fresh.map((r) => r.no),
        kind: b.source === "samples" || !b.text ? "samples" : "paste",
        distribution: counts(now),
        counts: counts(rowsOf(me.shopId)),
        alerted,
        items: now.sort((a, b2) => b2.at - a.at).slice(0, 8).map((r) => pub(r)),
        job,
        ai: { ready: aiReady(), reason: aiReason() },
        note: "已导入模拟数据，未连接外卖平台。",
      };
    },
  ],

  [
    "POST",
    "/reviews/simulate",
    async (c) => {
      const me = c.need();
      const t0 = Date.now();
      const b = await c.body();
      let stars, raw, platform, source, note;
      if (b.text != null && String(b.text).trim()) {
        raw = String(b.text).trim();
        if (raw.length > 300) throw new HttpError(400, "too_long", "模拟评价最多 300 字。");
        stars = Math.max(1, Math.min(5, Math.round(Number(b.stars) || 0))) || null;
        platform = "店主手动输入（模拟）";
        source = "manual";
        note = "店主手动输入的模拟评价";
      } else {
        const k = rowsOf(me.shopId).filter((r) => r.source === "simulate").length;
        const pre = INCOMING[k % INCOMING.length];
        [stars, platform, raw] = pre;
        source = "simulate";
        note = "模拟收到的新评价（预置第 " + ((k % INCOMING.length) + 1) + " 条）";
      }
      const row = newRow(me, { no: nextNo(me.shopId), stars, raw, platform, source, at: t0, note });
      R().insert(row);
      publish("owner:" + me.id, "review.new", { id: row.no, label: row.label });
      const ms = alertBad(row, "receive", t0);
      // 模型在后台复核这一条；结果不同就更新（变成差评时也会补发提醒）
      if (aiReady()) runAiClassify(me, [row.no]).catch(() => {});
      return { review: pub(R().get(row.id), true), alerted: ms != null, latencyMs: ms };
    },
  ],

  [
    "POST",
    "/reviews/classify",
    async (c) => {
      const me = c.need();
      const b = await c.body();
      if (b.engine === "ai") {
        if (!aiReady()) throw new HttpError(503, "ai_unavailable", "模型暂不可用（" + aiReason() + "），列表继续使用规则版本的分类。");
        const job = await runAiClassify(me, null, { withHoldout: true });
        return { job };
      }
      let changed = 0;
      for (const r of rowsOf(me.shopId)) {
        const x = classifyRule({ stars: r.stars, text: r.text });
        if (x.label !== r.label) changed++;
        const next = R().update(r.id, (o) => ({ ...o, label: x.label, labelSource: "rule", labelModel: null, reason: x.reason, tags: x.tags, log: [...o.log, { t: "classified", at: Date.now(), source: "rule", label: x.label }] }));
        if (next.label === "bad" && !firstLog(next, "alerted")) alertBad(next, "rule");
      }
      const cnt = counts(rowsOf(me.shopId));
      publish("owner:" + me.id, "reviews.classified", { changed, counts: cnt, source: "rule" });
      return { changed, counts: cnt, source: "rule" };
    },
  ],

  ["GET", "/reviews/accuracy", (c) => accuracy(c.need())],

  [
    "GET",
    "/reviews/export.csv",
    (c) => {
      const me = c.need();
      const rows = rowsOf(me.shopId).sort((a, b) => a.no.localeCompare(b.no));
      const name = encodeURIComponent(`陶仙居-模拟评价-${dateOf(Date.now())}.csv`);
      return new Response(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="reviews.csv"; filename*=UTF-8''${name}`, "cache-control": "no-store" } });
    },
  ],

  [
    "GET",
    "/reviews/:id",
    (c) => {
      const me = c.need();
      const r = getRow(me, c.params.id);
      const others = othersOf(me.shopId, r.no);
      const check = r.status === "pending" && r.draft?.text ? checkReply(r.draft.text, { review: view(r), others }) : null;
      return { review: pub(r, true), check, policy: POLICY, ai: { ready: aiReady(), reason: aiReason() } };
    },
  ],

  [
    "POST",
    "/reviews/:id/draft",
    async (c) => {
      const me = c.need();
      const first = getRow(me, c.params.id);
      if (first.status === "replied") throw new HttpError(409, "already_replied", "这条评价已经回复过了。");
      const b = await c.body();
      // 读完请求体再取一次最新状态：并发的另一次起草可能刚刚写完草稿
      const row = R().get(first.id) || first;
      if (row.status === "replied") throw new HttpError(409, "already_replied", "这条评价已经回复过了。");
      const auto = b.auto === true;
      // 自动起草：已有草稿就不再调用模型；同一条正在起草（另一个页面或刚才那次请求）就等那一次的结果
      if (auto) {
        if (row.draft?.text) return { draft: row.draft, check: checkReply(row.draft.text, { review: view(row), others: othersOf(me.shopId, row.no) }), suggestion: adviceOf(row), reused: true };
        const running = G.drafting.get(row.id);
        if (running) return { ...(await running), reused: true };
      }
      const tone = TONES[b.tone] ? b.tone : "natural";
      const hint = auto ? "" : String(b.hint || "").slice(0, 200);
      const current = auto ? "" : String(b.current || "").slice(0, 300);
      // 红线：不生成评价、不刷好评、不冒充顾客
      const intent = fakeReviewIntent(hint, current);
      if (intent) {
        pushLog(row.id, { t: "refused", note: "拒绝生成评价：" + intent });
        throw new HttpError(422, "refuse_fake_review", REFUSE_MESSAGE, { matched: intent });
      }
      const job = generateDraft(me, row, { tone, hint, current, engine: b.engine, again: Boolean(b.again), auto });
      G.drafting.set(row.id, job);
      try {
        return await job;
      } finally {
        if (G.drafting.get(row.id) === job) G.drafting.delete(row.id);
      }
    },
  ],

  [
    "PUT",
    "/reviews/:id/draft",
    async (c) => {
      const me = c.need();
      const row = getRow(me, c.params.id);
      if (row.status === "replied") throw new HttpError(409, "already_replied", "这条评价已经回复过了。");
      const b = await c.body();
      const text = String(b.text ?? "").trim();
      if (text.length > 500) throw new HttpError(400, "too_long", "回复最多 500 字。");
      const tone = TONES[b.tone] ? b.tone : row.draft?.tone || "natural";
      const changed = text !== (row.draft?.text || "");
      const draft = { ...(row.draft || { source: "owner" }), text, tone, at: Date.now(), edited: Boolean(row.draft?.edited || changed) };
      R().update(row.id, (o) => ({ ...o, draft, log: changed ? [...o.log, { t: "edited", at: Date.now(), by: me.id }] : o.log }));
      // 内容变了，之前签发的确认码全部作废
      if (changed) CONF().remove((t) => t.reviewId === row.id);
      return { draft, check: checkReply(text, { review: view(row), others: othersOf(me.shopId, row.no) }) };
    },
  ],

  [
    "POST",
    "/reviews/:id/preview",
    async (c) => {
      const me = c.need();
      let row = getRow(me, c.params.id);
      if (row.status === "replied") throw new HttpError(409, "already_replied", "这条评价已经回复过了。");
      const b = await c.body();
      const text = String(b.text ?? row.draft?.text ?? "").trim();
      if (!text) throw new HttpError(422, "empty", "还没有回复内容。");
      if (text.length > 500) throw new HttpError(400, "too_long", "回复最多 500 字。");
      if (text !== (row.draft?.text || "")) {
        row = R().update(row.id, (o) => ({
          ...o,
          draft: { ...(o.draft || { source: "owner" }), text, at: Date.now(), edited: true },
          log: [...o.log, { t: "edited", at: Date.now(), by: me.id }],
        }));
      }
      const check = checkReply(text, { review: view(row), others: othersOf(me.shopId, row.no) });
      pushLog(row.id, { t: "previewed", ok: check.ok, note: check.summary });
      if (!check.ok) throw new HttpError(422, "check_failed", "回复没通过发送前检查：" + check.blocking.map((x) => x.label).join("、") + "。请修改后再预览。", { check });
      const token = randomBytes(18).toString("base64url");
      const now = Date.now();
      CONF().remove((t) => t.reviewId === row.id || t.exp < now - 3600000);
      CONF().insert({ id: sha(token), ownerId: me.id, shopId: me.shopId, reviewId: row.id, textHash: sha(text), exp: now + TOKEN_TTL, createdAt: now, used: false });
      return { token, expiresAt: now + TOKEN_TTL, ttlMs: TOKEN_TTL, text, check, review: pub(row), notice: "仅模拟发送，不连接真实平台。" };
    },
  ],

  [
    "POST",
    "/reviews/:id/confirm",
    async (c) => {
      const me = c.need();
      const row = getRow(me, c.params.id);
      if (row.status === "replied") throw new HttpError(409, "already_replied", "这条评价已经回复过了。");
      const b = await c.body();
      const token = String(b.token || "");
      if (!token) throw new HttpError(428, "need_preview", "请先预览回复，再由店主确认发送。");
      const rec = CONF().get(sha(token));
      if (!rec || rec.reviewId !== row.id) throw new HttpError(403, "need_preview", "确认码无效，请先预览回复。");
      if (rec.ownerId !== me.id) throw new HttpError(403, "forbidden", "确认码不属于当前店主。");
      if (rec.used) throw new HttpError(409, "token_used", "这个确认码已经用过了，请重新预览。");
      if (rec.exp < Date.now()) throw new HttpError(410, "token_expired", "确认码已过期（5 分钟内有效），请重新预览。");
      const text = String(b.text ?? "").trim();
      const draftText = String(row.draft?.text || "").trim();
      if (sha(text) !== rec.textHash || sha(draftText) !== rec.textHash) throw new HttpError(409, "stale", "回复内容在预览之后改过了，请重新预览确认。");
      const check = checkReply(text, { review: view(row), others: othersOf(me.shopId, row.no) });
      if (!check.ok) throw new HttpError(422, "check_failed", "回复没通过发送前检查：" + check.summary, { check });
      CONF().update(rec.id, { used: true, usedAt: Date.now() });
      const confirmedAt = Date.now();
      // 模拟平台回执：只写在本系统里，不连接任何外卖平台
      const receiptNo = `SIM-${ymd(confirmedAt)}-${row.no.slice(1)}-${randomBytes(2).toString("hex").toUpperCase()}`;
      const sentAt = Date.now();
      const reply = {
        text,
        tone: row.draft?.tone || "natural",
        source: row.draft?.source || "owner",
        model: row.draft?.model || null,
        edited: Boolean(row.draft?.edited),
        confirmedBy: me.id,
        confirmedByName: me.name,
        confirmedAt,
        sentAt,
        receiptNo,
        platform: row.platform,
        simulated: true,
        note: "仅模拟发送，未连接外卖平台",
        check: { ok: check.ok, piiOk: check.piiOk, summary: check.summary },
      };
      const next = R().update(row.id, (o) => ({
        ...o,
        status: "replied",
        reply,
        log: [...o.log, { t: "confirmed", at: confirmedAt, by: me.id }, { t: "sent", at: sentAt, receiptNo, simulated: true }],
      }));
      publish("owner:" + me.id, "review.replied", { id: row.no, receiptNo });
      return { review: pub(next, true), receipt: reply };
    },
  ],
];
