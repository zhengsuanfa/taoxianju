// 导出：印刷稿 PDF、带裁切标记 PDF、SVG 源文件、图层 JSON、PNG（预览 / 小红书成品）、ZIP 整包。
// 全部在浏览器里完成；导出后立刻把文件读回来核对隐式标识，再把导出记录（ProduceID、SHA-256）登记到店主后台。
import { api } from "../lib/api.js";
import { buildDoc } from "./scene.js";
import { toSVG, embedImages, rasterize, canvasBlob } from "./svg.js";
import { buildPrintPdf } from "./pdf.js";
import { aigcFields, produceId, pngWithMeta, rdf, inspectFile, sha256, descriptionFor, producerFor } from "./meta.js";
import { fontBytes, FONT_FILES, loadFonts } from "./fonts.js";
import { renderCtx } from "./data.js";
import { AI_LINE } from "./rules.js";
import { preflight } from "./preflight.js";
import oflBrush from "./fonts/OFL-MaShanZheng.txt?raw";
import oflSans from "./fonts/OFL-NotoSansSC.txt?raw";

export const FILE_BASE = {
  posterA: "海报A-鱼籽炸酱面",
  posterB: "海报B-拌开这一碗",
  menu: "门店菜单-A3",
  post1: "图文01-封面",
  post2: "图文02-一勺鱼籽",
  post3: "图文03-热乎的肉酱",
  post4: "图文04-拌面",
  post5: "图文05-搭配",
  post6: "图文06-打包",
};

const CORNER = { br: "右下角", bl: "左下角", tr: "右上角", tl: "左上角" };
const enc = new TextEncoder();

export function explicitNote(doc) {
  const m = doc.elements.find((e) => e.type === "aimark");
  if (!m) return "无";
  const u = doc.unit;
  return `${CORNER[m.corner]}「AI 生成」红底白字，字高 ${m.inkH.toFixed(1)} ${u}（≥ 最短边 ${Math.min(doc.trim.w, doc.trim.h)} ${u} × 5% = ${m.minInk.toFixed(1)} ${u}）`;
}

export function download(name, bytes, mime) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** 读回刚导出的文件，确认隐式标识写进去了 */
async function verify(bytes, name, id) {
  try {
    const r = await inspectFile(bytes, name);
    return { ok: Boolean(r.aigc && r.aigc.Label === "1" && (!id || r.aigc.ProduceID === id)), read: r };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function log(piece, kind, file, bytes, version, id, verified) {
  try {
    await api.post("studio/exports", { piece, kind, file, bytes: bytes.length, sha256: await sha256(bytes), version, produceId: id, verified });
  } catch {
    /* 离线时只在本机导出，不登记 */
  }
}

const docOf = (row) => buildDoc(row, renderCtx());
/** 成品里用到的现场生成配图（SAIG 生图）记录；用的是预置图时为 null */
export const genOf = (doc) => doc.elements.find((e) => e.type === "image" && e.source === "saig")?.gen || null;

/** 一张图的来源说明（预置图用中性说法；现场生成的写明 SAIG 与接口返回的模型名） */
export function imageSourceText(e) {
  if (e.source === "saig" && e.gen)
    return `SAIG ${e.gen.model} 现场生成（生成编号 ${e.gen.id || "未保存"}；请求 ${e.gen.size || "竖版"}，实得 ${e.gen.w}×${e.gen.h} px，按图片框裁切、缩放到 1080 宽，成品 1080×1440）`;
  return `${e.source}（预置图，设计阶段 ImageGen 生成）`;
}

/** 印刷稿 PDF；marks = 带裁切标记版 */
export async function exportPdf(row, { dpi, marks = false, onStep } = {}) {
  await loadFonts();
  const doc = docOf(row);
  const id = produceId(row.piece, row.version);
  const title = row.meta?.name || row.piece;
  const bytes = await buildPrintPdf(doc, { dpi: dpi || doc.outDpi, marks, id, title, version: row.version, onStep });
  const name = `${FILE_BASE[row.piece]}-${marks ? "带裁切标记" : `印刷稿-${doc.trim.w}x${doc.trim.h}mm-出血${doc.bleed}mm`}-${dpi || doc.outDpi}dpi.pdf`;
  const v = await verify(bytes, name, id);
  log(row.piece, marks ? "pdf-marks" : "pdf", name, bytes, row.version, id, v.ok);
  return { name, bytes, mime: "application/pdf", produceId: id, verified: v };
}

/** SVG 源文件：按图层分组、文字为可编辑 <text>、图片内嵌、metadata 写 AI 生成说明 */
export async function exportSvg(row) {
  await loadFonts();
  const doc = docOf(row);
  const id = produceId(row.piece, row.version);
  const gen = genOf(doc);
  const fields = aigcFields({ piece: row.piece, version: row.version, id, gen });
  const description = descriptionFor(gen);
  const images = await embedImages(doc);
  const title = `陶仙居 ${row.meta?.name || row.piece} · 源文件`;
  const svg = toSVG(doc, {
    mode: "text",
    images,
    source: true,
    guides: doc.unit === "mm" ? { bleed: true, trim: true, safe: true } : { safe: true },
    title,
    desc: `${doc.spec}；${doc.unit === "mm" ? `成品 ${doc.trim.w}×${doc.trim.h} mm，出血 ${doc.bleed} mm，安全区 ${doc.safe} mm；坐标单位 mm，原点在成品左上角` : `${doc.trim.w}×${doc.trim.h} px`}。图层：背景 / AI 图像 / 装饰 / 文字 / AI 标识 / 参考线（隐藏）。字体：Ma Shan Zheng、Noto Sans SC（SIL OFL，见 fonts/）。${description}`,
    metadata: rdf({ fields, title, description }),
  });
  const bytes = enc.encode(`<?xml version="1.0" encoding="UTF-8"?>\n` + svg);
  const name = `${FILE_BASE[row.piece]}-源文件.svg`;
  const v = await verify(bytes, name, id);
  log(row.piece, "svg", name, bytes, row.version, id, v.ok);
  return { name, bytes, mime: "image/svg+xml", produceId: id, verified: v };
}

/** 图层 JSON（完整版式数据，可再导入编辑器或交给开发） */
export async function exportJson(row) {
  await loadFonts();
  const doc = docOf(row);
  const id = produceId(row.piece, row.version);
  const out = {
    ...doc,
    piece: row.piece,
    texts: row.texts,
    prices: row.prices,
    items: row.items,
    copy: row.copy,
    options: row.options,
    exportedAt: new Date().toISOString(),
    aigc: aigcFields({ piece: row.piece, version: row.version, id, gen: genOf(doc) }),
    explicitMark: explicitNote(doc),
    note: "坐标单位见 unit；印刷品原点在成品左上角，出血向外延伸 bleed；image.crop 是原图像素裁切框。",
  };
  const bytes = enc.encode(JSON.stringify(out, null, 2));
  const name = `${FILE_BASE[row.piece]}-图层.json`;
  log(row.piece, "json", name, bytes, row.version, id, true);
  return { name, bytes, mime: "application/json", produceId: id, verified: { ok: true } };
}

/** PNG：小红书图文为 1080×1440 成品；印刷品为预览图（长边 maxPx） */
export async function exportPng(row, { maxPx = 2000 } = {}) {
  await loadFonts();
  const doc = docOf(row);
  const id = produceId(row.piece, row.version);
  const images = await embedImages(doc);
  let w, h, withBleed;
  if (doc.unit === "px") {
    w = doc.trim.w;
    h = doc.trim.h;
    withBleed = false;
  } else {
    const k = maxPx / Math.max(doc.trim.w, doc.trim.h);
    w = Math.round(doc.trim.w * k);
    h = Math.round(doc.trim.h * k);
    withBleed = false;
  }
  const svg = toSVG(doc, { mode: "path", images, px: { w, h }, withBleed });
  const canvas = await rasterize(svg, w, h);
  const raw = new Uint8Array(await (await canvasBlob(canvas, "image/png")).arrayBuffer());
  const title = `陶仙居 ${row.meta?.name || row.piece}`;
  const gen = genOf(doc);
  const bytes = pngWithMeta(raw, { fields: aigcFields({ piece: row.piece, version: row.version, id, gen }), title, explicit: explicitNote(doc), description: descriptionFor(gen) });
  const name = doc.unit === "px" ? `${FILE_BASE[row.piece]}.png` : `${FILE_BASE[row.piece]}-预览.png`;
  const v = await verify(bytes, name, id);
  log(row.piece, "png", name, bytes, row.version, id, v.ok);
  return { name, bytes, mime: "image/png", produceId: id, verified: v, size: { w, h } };
}

/* ---------- 文案 ---------- */
export function copyText(copy) {
  if (!copy) return "";
  const tags = (copy.tags || []).map((t) => "#" + t).join(" ");
  return `${copy.title}\n\n${copy.body}\n\n${tags}`.trim();
}

export function copiesTxt(posts, bundle) {
  const lines = ["陶仙居 · 小红书图文配文", `生成时间：${new Date().toLocaleString("zh-CN")}`, "说明：门店口吻，不是食客评价；图片为 AI 生成，发布时保留图片右下角「AI 生成」标识；价格以门店菜单为准。", ""];
  if (bundle?.copy) lines.push("【六图合发】", "标题：" + bundle.copy.title, "正文：", bundle.copy.body, (bundle.copy.tags || []).map((t) => "#" + t).join(" "), "");
  lines.push("【分图配文｜01 作封面，02–06 作正文图；单发时保留 AI 标识】", "");
  for (const p of posts) {
    const n = String(p.meta?.n || "").padStart(2, "0");
    lines.push(`${n} ｜ ${p.copy?.title || ""}`, p.copy?.body || "", (p.copy?.tags || []).map((t) => "#" + t).join(" "), `图片：${FILE_BASE[p.piece]}.png`, "");
  }
  return lines.join("\n");
}

function sourcesTxt(rows, sources, exported) {
  const L = ["陶仙居 · 素材来源与 AI 标识说明", `导出时间：${new Date().toLocaleString("zh-CN")}`, ""];
  L.push("一、素材规则", ...(sources?.rules || ["只用本仓库 AI 生成图与本工具绘制的矢量图形；不用明星肖像和他人作品。"]).map((r, i) => `${i + 1}. ${r}`), "");
  L.push("二、每张成品的标识", "");
  for (const r of rows) {
    const doc = docOf(r);
    const ex = exported?.[r.piece];
    const srcs = [...new Set(doc.elements.filter((e) => e.type === "image").map(imageSourceText))];
    const gen = genOf(doc);
    L.push(
      `■ ${r.meta?.name || r.piece}（${doc.unit === "px" ? `${doc.trim.w}×${doc.trim.h} px` : `${doc.trim.w}×${doc.trim.h} mm + 出血 ${doc.bleed} mm`}）`,
      `  显式标识：${explicitNote(doc)}`,
      `  隐式标识：${ex ? `${ex.kind} 元数据 AIGC Label=1，ContentProducer=${producerFor(gen)}，ProduceID=${ex.produceId}，读回核对${ex.ok ? "通过" : "未通过"}` : "导出时写入 AIGC 元数据"}`,
      `  图像来源（都是 AI 生成）：${srcs.join("、")}`,
      "",
    );
  }
  if (sources?.visuals) {
    if (sources.photos?.length) {
      L.push("三、现场生成的配图（SAIG，只发文字提示词，不发照片和顾客数据）");
      for (const p of sources.photos) L.push(`■ ${p.id}（${p.piece}${p.inUse ? "，在用" : ""}）：SAIG ${p.model}，请求 ${p.size}，实得 ${p.w}×${p.h} px，${new Date(p.at).toLocaleString("zh-CN")}`, `  提示词：${p.prompt}`);
      L.push("");
    }
    L.push(`${sources.photos?.length ? "四" : "三"}、预置图（设计阶段生成）与提示词`, `生成工具：${sources.gen?.tool}；日期：${sources.gen?.date}（${sources.gen?.dateNote}）`, `完整提示词：${sources.gen?.promptFile}`, sources.gen?.shared || "", "");
    for (const v of sources.visuals) L.push(`■ ${v.id} ${v.name}（${v.px}，${v.file}）`, `  参考图：${v.ref}`, `  用途：${v.crop}`, `  提示词摘录：${v.prompt}`, "");
    L.push(`${sources.photos?.length ? "五" : "四"}、其他素材`);
    for (const o of sources.others || []) L.push(`■ ${o.name}：${o.origin}；${o.file}；用于 ${o.usedIn}`);
  }
  return L.join("\n");
}

/** 六张小红书图文整包：6 张 PNG + 文案.txt + 素材与AI标识说明.txt */
export async function exportPostsZip(posts, bundle, sources, onStep = () => {}) {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const exported = {};
  for (const p of posts) {
    onStep(`渲染 ${p.meta?.name || p.piece}`);
    const f = await exportPng(p);
    zip.file(f.name, f.bytes);
    exported[p.piece] = { kind: "PNG iTXt", produceId: f.produceId, ok: f.verified.ok };
  }
  zip.file("文案.txt", copiesTxt(posts, bundle));
  zip.file("素材与AI标识说明.txt", sourcesTxt(posts, sources, exported));
  onStep("打包 ZIP");
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
  const name = `陶仙居-小红书图文-6张-${new Date().toISOString().slice(0, 10)}.zip`;
  log("bundle", "zip", name, bytes, bundle?.version || 1, "", Object.values(exported).every((x) => x.ok));
  return { name, bytes, mime: "application/zip", exported };
}

export const PRINT_GUIDE = (doc, dpi) =>
  [
    `陶仙居 · ${doc.name} · 交印说明`,
    "",
    `成品尺寸：${doc.trim.w} × ${doc.trim.h} mm（${doc.spec}）`,
    `出血：四边各 ${doc.bleed} mm，文件尺寸 ${doc.trim.w + 2 * doc.bleed} × ${doc.trim.h + 2 * doc.bleed} mm（PDF 的 TrimBox / BleedBox 已设置）`,
    `安全区：文字与标识距裁切线 ≥ ${doc.safe} mm`,
    `分辨率：底图 ${dpi} dpi；AI 图像按原图像素计算等效分辨率 ≥ 150 dpi，未插值放大；文字、价格、标识为矢量（已转曲）`,
    "色彩：文件为屏幕 RGB（sRGB），请印厂按常用胶印 / 数码印刷条件转 CMYK，先出数码样或打样，确认后再批量印刷。",
    "裁切：「印刷稿」为含出血的成品文件；「带裁切标记」版在版边画了四角裁切线与中线对位标记，便于手工裁切核对。",
    "AI 标识：画面带「AI 生成」显式标识（不可去掉）；PDF 文档信息与 XMP 写有 AIGC 隐式标识。",
    "源文件：SVG（按图层分组，文字可编辑，需安装 fonts/ 里的两款开源字体）与图层 JSON。",
    "",
    "交给印厂时请说明：成品尺寸、是否覆膜（建议哑膜）、纸张（海报建议 157–200 g 铜版纸，菜单建议 250 g 铜版纸覆膜）、数量，并要求先打样。",
  ].join("\n");

/** 一件印刷品的整套交印包 */
export async function exportPrintZip(row, { dpi, onStep = () => {} } = {}) {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const doc = docOf(row);
  const d = dpi || doc.outDpi;
  onStep("生成印刷稿 PDF");
  const a = await exportPdf(row, { dpi: d, onStep });
  zip.file(a.name, a.bytes);
  onStep("生成带裁切标记 PDF");
  const b = await exportPdf(row, { dpi: d, marks: true, onStep });
  zip.file(b.name, b.bytes);
  onStep("生成 SVG 源文件");
  const c = await exportSvg(row);
  zip.file(c.name, c.bytes);
  const j = await exportJson(row);
  zip.file(j.name, j.bytes);
  onStep("生成 PNG 预览");
  const p = await exportPng(row, { maxPx: 1600 });
  zip.file(p.name, p.bytes);
  zip.file("交印说明.txt", PRINT_GUIDE(doc, d));
  zip.file("fonts/" + FONT_FILES.brush, await fontBytes("brush"));
  zip.file("fonts/" + FONT_FILES.sans, await fontBytes("sans"));
  zip.file("fonts/OFL-MaShanZheng.txt", oflBrush);
  zip.file("fonts/OFL-NotoSansSC.txt", oflSans);
  onStep("打包 ZIP");
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
  const name = `${FILE_BASE[row.piece]}-交印包.zip`;
  return { name, bytes, mime: "application/zip", files: [a, b, c, j, p].map((f) => ({ name: f.name, produceId: f.produceId, ok: f.verified?.ok })) };
}

/** 文案里缺 AI 说明时补上 */
export const withAiLine = (body) => (/AI\s*生成/.test(body || "") ? body : `${String(body || "").trim()}\n${AI_LINE}`);

/* ---------- 交付脚本钩子（scripts/20-export.mjs 用 Playwright 调用） ---------- */
const b64 = (u8) => {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
export function installHook() {
  window.__txj20 = {
    async run(kind, piece, opts = {}) {
      const j = await api.get("studio");
      const rows = j.pieces;
      const row = rows.find((r) => r.piece === piece);
      let f;
      if (kind === "pdf") f = await exportPdf(row, opts);
      else if (kind === "pdf-marks") f = await exportPdf(row, { ...opts, marks: true });
      else if (kind === "svg") f = await exportSvg(row);
      else if (kind === "json") f = await exportJson(row);
      else if (kind === "png") f = await exportPng(row, opts);
      else if (kind === "copies") return { name: "文案.txt", base64: b64(enc.encode(copiesTxt(rows.filter((r) => r.kind === "post"), j.bundle))) };
      else if (kind === "sources") {
        const s = await api.get("studio/sources");
        return { name: "sources.json", base64: b64(enc.encode(JSON.stringify(s))) };
      } else throw new Error("未知导出类型 " + kind);
      return { name: f.name, base64: b64(f.bytes), produceId: f.produceId, verified: f.verified?.ok ?? null };
    },
    // 印前 / 发布检查（与编辑器同一套规则），给交付导出脚本先确认 9 件都可交印 / 可发布
    async check(piece) {
      await loadFonts();
      const [j, m] = await Promise.all([api.get("studio"), api.get("studio/menu")]);
      const row = j.pieces.find((r) => r.piece === piece);
      const doc = docOf(row);
      const pf = preflight(doc, row, m.items, { outDpi: doc.outDpi });
      return { ready: pf.ready, block: pf.block, version: row.version, open: pf.items.filter((i) => i.status !== "pass").map((i) => `${i.label}：${i.detail}`) };
    },
    async inspect(base64, name) {
      const bin = atob(base64);
      const u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return inspectFile(u8, name);
    },
  };
}
