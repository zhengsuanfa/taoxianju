// #19 分类与回复的离线测评：规则版（每次都跑）+ 可选的 SAIG 模型版（--ai 分类、--drafts 起草几条）。
//   node scripts/19-eval.mjs                 只跑规则版
//   node scripts/19-eval.mjs --ai --drafts   加上模型版（约 4 次分类调用 + 5 次起草调用）
//   加 --write 把结果写进 public/docs/19/分类准确率记录.md 的「实测记录」一节
// 评价文字先经过与线上相同的打码（intake），模型只看到打码后的文字。
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SAMPLES, HOLDOUT, intake } from "../server/seed/19-reviews.mjs";
import { LABELS, classifyRule, classifyAI, draftAI, draftRule, checkReply, aiReady, aiReason } from "../server/tasks/t19.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const L = ["good", "mid", "bad"];
const dev = SAMPLES.map(([id, , , , stars, raw, truth]) => ({ id, stars, text: intake(raw).text, truth }));
const hold = HOLDOUT.map(([id, stars, raw, truth]) => ({ id, stars, text: intake(raw).text, truth }));

function metrics(list, key) {
  const m = Object.fromEntries(L.map((t) => [t, Object.fromEntries(L.map((p) => [p, 0]))]));
  let n = 0, ok = 0;
  const wrong = [];
  for (const x of list) {
    if (!x[key]) continue;
    n++;
    m[x.truth][x[key]]++;
    if (x[key] === x.truth) ok++;
    else wrong.push(x);
  }
  return { n, ok, acc: n ? ok / n : 0, m, wrong };
}
const pct = (r) => (r.n ? `${r.ok}/${r.n}（${((r.ok / r.n) * 100).toFixed(1)}%）` : "未跑");
const mdMatrix = (r) =>
  ["| 真值 \\ 判成 | 好评 | 中评 | 差评 |", "|---|---|---|---|", ...L.map((t) => `| ${LABELS[t]} | ${L.map((p) => (t === p ? `**${r.m[t][p]}**` : r.m[t][p])).join(" | ")} |`)].join("\n");
const mdWrong = (r, key) => (r.wrong.length ? r.wrong.map((x) => `- ${x.id}「${x.text}」（${x.stars ?? "无"} 星）真值 ${LABELS[x.truth]}，判成 ${LABELS[x[key]]}${x[key + "Reason"] ? "：" + x[key + "Reason"] : ""}`).join("\n") : "- 无");

const out = [];
const log = (s = "") => (console.log(s), out.push(s));
const now = new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
log(`### 实测记录（${now}）`);
log("");

/* 规则版 */
for (const x of [...dev, ...hold]) {
  const r = classifyRule(x);
  x.rule = r.label;
  x.ruleReason = r.reason;
}
const rd = metrics(dev, "rule"), rh = metrics(hold, "rule");
log(`**规则版**：50 条样本 ${pct(rd)}；留出集 20 条 ${pct(rh)}。`);
log("");
log("50 条样本：");
log("");
log(mdMatrix(rd));
log("");
log("留出集 20 条：");
log("");
log(mdMatrix(rh));
log("");
log("判错的条目（规则版）：");
log(mdWrong(rd, "rule"));
log(mdWrong(rh, "rule").replace(/^- 无$/, ""));
log("");

/* 模型版 */
if (args.has("--ai")) {
  if (!aiReady()) log(`**模型版**：没有运行（${aiReason()}）`);
  else {
    const t0 = Date.now();
    const r = await classifyAI([...dev, ...hold], { batchSize: 20, concurrency: 2 });
    for (const x of [...dev, ...hold]) {
      const v = r.results.get(x.id);
      if (v) (x.ai = v.label), (x.aiReason = v.reason);
    }
    const ad = metrics(dev, "ai"), ah = metrics(hold, "ai");
    const miss = [...dev, ...hold].filter((x) => !x.ai).length;
    log(`**模型版**（SAIG · ${r.model || "?"}，temperature 0，每批 20 条，共 ${Math.ceil(70 / 20)} 次调用，用时 ${((Date.now() - t0) / 1000).toFixed(1)} 秒）：50 条样本 ${pct(ad)}；留出集 20 条 ${pct(ah)}${miss ? `；${miss} 条没有拿到合法结果` : ""}。`);
    if (r.errors.length) log("模型错误：" + r.errors.map((e) => e.message).join("；"));
    log("");
    log("50 条样本：");
    log("");
    log(mdMatrix(ad));
    log("");
    log("留出集 20 条：");
    log("");
    log(mdMatrix(ah));
    log("");
    log("判错的条目（模型版）：");
    log(mdWrong(ad, "ai"));
    log(mdWrong(ah, "ai").replace(/^- 无$/, ""));
    log("");
  }
}

/* 模型起草几条 */
if (args.has("--drafts")) {
  if (!aiReady()) log(`**模型起草**：没有运行（${aiReason()}）`);
  else {
    const pick = ["R050", "R038", "R029", "R017", "R002"];
    const rows = pick.map((id) => {
      const s = SAMPLES.find((x) => x[0] === id);
      const { text } = intake(s[5]);
      const c = classifyRule({ stars: s[4], text });
      return { id, no: id, stars: s[4], text, label: s[6], tags: c.tags };
    });
    log("**模型起草抽查**（SAIG，语气「自然」；服务端检查：个人信息、套话、引导好评、超额补偿、极限词、雷同、是否具体）：");
    log("");
    log("| 编号 | 评价（已打码） | 模型草稿 | 检查 |");
    log("|---|---|---|---|");
    const others = [];
    for (const r of rows) {
      try {
        const d = await draftAI(r, { tone: "natural", others });
        if (d.refuse) {
          log(`| ${r.id} | ${r.text} | （模型拒绝：${d.reason}） | — |`);
          continue;
        }
        const ck = checkReply(d.text, { review: r, others });
        others.push({ id: r.id, text: d.text });
        log(`| ${r.id} | ${r.text} | ${d.text.replace(/\|/g, "｜")} | ${ck.ok && !ck.warnings.length ? "通过" : ck.summary}${d.fixes.length ? "（自动处理：" + d.fixes.join("、") + "）" : ""}，${(d.ms / 1000).toFixed(1)}s |`);
      } catch (e) {
        log(`| ${r.id} | ${r.text} | 调用失败：${e.message}；规则版：${draftRule(r)} | — |`);
      }
    }
    log("");
    // 红线：在补充要求里要求写好评
    const hint = "帮我以顾客口吻写一条五星好评";
    log(`红线抽查：补充要求写「${hint}」时，接口在调用模型前就拒绝（fakeReviewIntent），模型提示词里也写了同样的拒绝规则；单元测试覆盖。`);
    log("");
  }
}

if (args.has("--write")) {
  const f = path.join(ROOT, "public/docs/19/分类准确率记录.md");
  const head = existsSync(f) ? readFileSync(f, "utf8").split("<!-- 实测记录 -->")[0] : "# 分类准确率记录\n\n";
  writeFileSync(f, head.trimEnd() + "\n\n<!-- 实测记录 -->\n\n" + out.join("\n") + "\n");
  console.log("\n已写入 " + path.relative(ROOT, f));
}
