// #20 交付文件一键导出：用真实浏览器打开工作台，调用页面里同一套导出代码（window.__txj20），把
//   印刷稿 PDF（含出血、TrimBox / BleedBox）、带裁切标记 PDF、SVG 源文件、图层 JSON、PNG 预览、
//   6 张小红书图文 PNG、文案.txt、素材来源与AI标识.md、标识读回记录.json
// 写到 交付/20-鱼籽炸酱面门店海报和图文/（与 npm run shots 的截图目录同一处），并在 Node 里逐个读回文件核对隐式标识（不依赖页面自己的读回结果）。
//   BASE=http://127.0.0.1:5181/ node scripts/20-export.mjs        （OUT=目录 可改输出位置）
import { chromium } from "playwright";
import { PDFDocument, PDFName } from "pdf-lib";
import { mkdirSync, writeFileSync, readFileSync, copyFileSync, existsSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const BASE = (process.env.BASE || "http://127.0.0.1:5181/").replace(/\/?$/, "/");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(process.env.OUT || path.join(ROOT, "..", "交付", "20-鱼籽炸酱面门店海报和图文"));
const DIRS = { print: "印刷稿", src: "源文件", preview: "预览", posts: "小红书图文" };
const PRINTS = ["posterA", "posterB", "menu"];
const POSTS = ["post1", "post2", "post3", "post4", "post5", "post6"];
const MM = 25.4 / 72;

const sha = (b) => createHash("sha256").update(b).digest("hex");
const unxml = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Node 端独立读回：PDF / PNG / SVG / JSON 里的 AIGC */
async function readBack(name, buf) {
  if (name.endsWith(".pdf")) {
    const pdf = await PDFDocument.load(buf, { updateMetadata: false });
    const pg = pdf.getPages()[0];
    const box = (b) => `${+(b.width * MM).toFixed(1)}×${+(b.height * MM).toFixed(1)} mm`;
    const ref = pdf.catalog.get(PDFName.of("Metadata"));
    const xmp = ref ? Buffer.from(pdf.context.lookup(ref).contents).toString("utf8") : "";
    const m = /<TC260:AIGC>([\s\S]*?)<\/TC260:AIGC>/.exec(xmp);
    return { aigc: m ? JSON.parse(unxml(m[1])) : null, subject: pdf.getSubject(), keywords: pdf.getKeywords(), media: box(pg.getMediaBox()), bleed: box(pg.getBleedBox()), trim: box(pg.getTrimBox()) };
  }
  if (name.endsWith(".png")) {
    const out = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), aigc: null, explicit: "" };
    let p = 8;
    while (p < buf.length) {
      const len = buf.readUInt32BE(p), type = buf.toString("latin1", p + 4, p + 8);
      if (type === "iTXt") {
        const d = buf.subarray(p + 8, p + 8 + len);
        const z = d.indexOf(0);
        const k = d.toString("latin1", 0, z);
        let q = d.indexOf(0, z + 3) + 1;
        q = d.indexOf(0, q) + 1;
        const text = d.subarray(q).toString("utf8");
        if (k === "AIGC") out.aigc = JSON.parse(text);
        if (k === "AIGC-Explicit") out.explicit = text;
      }
      if (type === "IEND") break;
      p += 12 + len;
    }
    return out;
  }
  const t = buf.toString("utf8");
  if (name.endsWith(".svg")) {
    const m = /<TC260:AIGC>([\s\S]*?)<\/TC260:AIGC>/.exec(t);
    return { aigc: m ? JSON.parse(unxml(m[1])) : null, explicit: /id="ai-mark"/.test(t) ? "SVG 图层「AI 标识」id=ai-mark" : "", layers: [...t.matchAll(/inkscape:label="([^"]+)"/g)].map((x) => x[1]) };
  }
  if (name.endsWith(".json")) {
    const j = JSON.parse(t);
    return { aigc: j.aigc || null, explicit: j.explicitMark || "" };
  }
  return {};
}

const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
const records = [];
let failed = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const login = await ctx.request.post(BASE + "api/app/auth/login", { data: { login: "taoxianju", password: "txj-demo-2026" } });
  if (!login.ok()) throw new Error("演示店主登录失败 " + login.status());
  const page = await ctx.newPage();
  await page.goto(BASE + "#/w/studio");
  await page.waitForFunction(() => window.__txj20, null, { timeout: 30000 });
  await page.waitForSelector(".s20-pcard .s20-pv svg", { timeout: 60000 });

  for (const d of Object.values(DIRS)) {
    rmSync(path.join(OUT, d), { recursive: true, force: true });
    mkdirSync(path.join(OUT, d), { recursive: true });
  }
  const run = (kind, piece, opts = {}) => page.evaluate(([k, p, o]) => window.__txj20.run(k, p, o), [kind, piece, opts]);
  async function save(dir, r, piece, kind) {
    const buf = Buffer.from(r.base64, "base64");
    const file = path.join(OUT, dir, r.name);
    writeFileSync(file, buf);
    const back = await readBack(r.name, buf);
    const ok = back.aigc?.Label === "1" && (!r.produceId || back.aigc.ProduceID === r.produceId);
    if (!ok) failed++;
    records.push({ piece, kind, file: path.relative(OUT, file), bytes: buf.length, sha256: sha(buf), produceId: r.produceId || back.aigc?.ProduceID || "", readBack: back, ok });
    console.log(`${ok ? "✓" : "✗"} ${path.join(dir, r.name)} · ${(buf.length / 1048576).toFixed(2)} MB${back.trim ? ` · Trim ${back.trim} · Media ${back.media}` : back.w ? ` · ${back.w}×${back.h}` : ""} · AIGC Label=${back.aigc?.Label ?? "无"}`);
  }

  // 先跑一遍印前 / 发布检查：有一件不是「可交印 / 可发布」就不导出
  const notReady = [];
  for (const id of [...PRINTS, ...POSTS]) {
    const c = await page.evaluate((p) => window.__txj20.check(p), id);
    console.log(`${c.ready ? "✓" : "✗"} ${id} 第 ${c.version} 版 ${c.ready ? (PRINTS.includes(id) ? "可交印" : "可发布") : "未通过：" + c.open.join("；")}`);
    if (!c.ready) notReady.push(id);
  }
  if (notReady.length) throw new Error(`${notReady.join("、")} 未通过检查，先在工作台修改（或重置本题）后再导出`);

  for (const id of PRINTS) {
    await save(DIRS.print, await run("pdf", id), id, "pdf");
    await save(DIRS.print, await run("pdf-marks", id), id, "pdf-marks");
    await save(DIRS.src, await run("svg", id), id, "svg");
    await save(DIRS.src, await run("json", id), id, "json");
    await save(DIRS.preview, await run("png", id, { maxPx: 2000 }), id, "png");
  }
  for (const id of POSTS) await save(DIRS.posts, await run("png", id), id, "png");
  const copies = await run("copies", "post1");
  writeFileSync(path.join(OUT, DIRS.posts, "文案.txt"), Buffer.from(copies.base64, "base64"));
  console.log("✓ 小红书图文/文案.txt");

  const sources = JSON.parse(Buffer.from((await run("sources", "post1")).base64, "base64").toString("utf8"));
  writeFileSync(path.join(OUT, "素材来源与AI标识.md"), sourcesMd(sources, records));
  writeFileSync(path.join(OUT, "标识读回记录.json"), JSON.stringify({ exportedAt: new Date().toISOString(), base: BASE, files: records }, null, 2));
  console.log("✓ 素材来源与AI标识.md · 标识读回记录.json");

  // 说明文档一并放进交付目录
  for (const f of ["说明.md", "印刷说明.md"]) {
    const src = path.join(ROOT, "public/docs/20", f);
    if (existsSync(src)) copyFileSync(src, path.join(OUT, f));
  }
  // SVG 源文件里的文字是可编辑的 <text>，附上所用的两款开源字体与许可（印刷稿 PDF 已转曲，不需要字体）
  mkdirSync(path.join(OUT, DIRS.src, "fonts"), { recursive: true });
  for (const f of ["MaShanZheng.ttf", "NotoSansSC-VF.ttf", "OFL-MaShanZheng.txt", "OFL-NotoSansSC.txt"]) copyFileSync(path.join(ROOT, "src/m20/fonts", f), path.join(OUT, DIRS.src, "fonts", f));
  console.log("✓ 源文件/fonts（Ma Shan Zheng、Noto Sans SC，SIL OFL 1.1）");

} catch (e) {
  failed++;
  console.error("✗ 导出出错：", e.message.split("\n")[0]);
} finally {
  await browser.close();
}
console.log(`\n#20 交付导出：${records.length} 个文件，${records.length - records.filter((r) => !r.ok).length} 个隐式标识读回通过 → ${OUT}`);
process.exit(failed ? 1 : 0);

function sourcesMd(s, recs) {
  const pieceName = (id) => s.pieces.find((p) => p.id === id)?.name || (id === "view" ? "原图查看页" : id);
  const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const L = [
    "# 陶仙居 · 门店海报和图文 · 素材来源与 AI 标识",
    "",
    `导出时间：${new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}（由 scripts/20-export.mjs 生成）`,
    "",
    "## 一、素材规则",
    "",
    ...s.rules.map((r, i) => `${i + 1}. ${r}`),
    "",
    "## 二、AI 生成原稿（9 张）",
    "",
    `生成工具：${s.gen.tool}；日期：${s.gen.date}（${s.gen.dateNote}）。完整提示词：${s.gen.promptFile}。`,
    "",
    s.gen.shared,
    "",
    "| 编号 | 名称 | 文件 | 像素 | 参考图 | 用于 | 裁切与处理 |",
    "|---|---|---|---|---|---|---|",
    ...s.visuals.map((v) => `| ${v.id} | ${esc(v.name)} | ${v.file} | ${v.px} | ${esc(v.ref)} | ${esc(v.usedIn.map(pieceName).join("、"))} | ${esc(v.crop)} |`),
    "",
    "### 提示词摘录",
    "",
    ...s.visuals.flatMap((v) => [`**${v.id} ${v.name}**`, "", "> " + esc(v.prompt), ""]),
    "## 三、其他素材",
    "",
    "| 素材 | 来源 | 文件 | 用于 |",
    "|---|---|---|---|",
    ...s.others.map((o) => `| ${esc(o.name)} | ${esc(o.origin + (o.tool ? " · " + o.tool : ""))} | ${esc(o.file)} | ${esc(o.usedIn)} |`),
    "",
    "## 四、每个交付文件的标识（导出后在 Node 里读回）",
    "",
    "显式标识：每件成品画面一角都有红底白字「AI 生成」，文字墨迹高度 ≥ 画面最短边的 5%（A2 海报 ≥ 21 mm、A3 菜单 ≥ 14.9 mm、图文 ≥ 54 px），只能换角不能关闭。",
    "隐式标识：按 GB 45438-2025 的元数据字段写入 AIGC（Label、ContentProducer、ProduceID、ReservedCode1、ContentPropagator、PropagateID、ReservedCode2）。PDF 写在 XMP（TC260:AIGC）、文档信息 Subject / Keywords / AIGC；PNG 写在 iTXt（AIGC、XML:com.adobe.xmp、Description、AIGC-Explicit）；SVG 写在 <metadata>。",
    "",
    "| 文件 | 类型 | ProduceID | 读回 Label | 页面框 / 尺寸 | SHA-256（前 16 位） |",
    "|---|---|---|---|---|---|",
    ...recs.map((r) => `| ${esc(r.file)} | ${r.kind} | ${r.produceId} | ${r.readBack.aigc?.Label ?? "无"}${r.ok ? " ✓" : " ✗"} | ${r.readBack.trim ? `Trim ${r.readBack.trim} / Media ${r.readBack.media}` : r.readBack.w ? `${r.readBack.w}×${r.readBack.h} px` : ""} | ${r.sha256.slice(0, 16)} |`),
    "",
  ];
  return L.join("\n");
}
