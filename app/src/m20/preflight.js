// 印前检查 / 发布前检查。每一项给出 pass（通过）、warn（提示，需处理后才「可交印」）、fail（必须改，红线类会阻止导出）。
import { elementBox, imagePlacement } from "./svg.js";
import { layoutText } from "./fonts.js";
import { scanRedline, scanPII, priceMismatches, sumMismatch, AI_LINE } from "./rules.js";
import { PRICE_LABEL, yuan, DISH_CROPS } from "./scene.js";

const r1 = (v) => Math.round(v * 10) / 10;
const PT = 72 / 25.4;
// 素材来源表里的 9 张预置图（设计阶段生成）；另外允许本工具运行时由 SAIG 现场生成、带生成编号的配图
const ALLOWED = new Set(["v01", "v02", "v03", "v04", "v05", "v06", "v07", "v08", "v09"]);
const allowed = (e) => ALLOWED.has(e.source) || (e.source === "saig" && e.gen?.model && (e.gen.id || e.gen.pending));

/** 所有会印出来的文字：[[说明, 文字, 元素]] */
export function printedTexts(doc) {
  return doc.elements.filter((e) => e.type === "text").map((e) => [e.label || e.key || "文字", String(e.text || ""), e]);
}

function inside(box, lo, hiX, hiY) {
  return box[0] >= lo - 1e-6 && box[1] >= lo - 1e-6 && box[2] <= hiX + 1e-6 && box[3] <= hiY + 1e-6;
}

/**
 * @param {object} doc buildDoc 生成的图层文档
 * @param {object} row 成品记录（texts / prices / items / copy）
 * @param {Array} menu 当前菜单
 * @param {{ outDpi?: number }} opts
 */
export function preflight(doc, row, menu, opts = {}) {
  const items = [];
  const add = (id, label, status, detail, extra = {}) => items.push({ id, label, status, detail, ...extra });
  const W = doc.trim.w, H = doc.trim.h, b = doc.bleed, safe = doc.safe, u = doc.unit;
  const isPrint = doc.kind === "print";
  const texts = printedTexts(doc);
  const allText = texts.map(([, t]) => t);
  const copy = row.copy || null;

  // 1 尺寸
  if (isPrint) {
    add("size", "成品尺寸", "pass", `${doc.spec} ${W} × ${H} mm；文件含出血 ${W + 2 * b} × ${H + 2 * b} mm`);
  } else {
    const ok = W === 1080 && H === 1440;
    add("size", "图片尺寸", ok ? "pass" : "fail", `${W} × ${H} px（3:4 竖图，小红书推荐尺寸）`);
  }

  // 2 出血
  if (isPrint) {
    const bg = doc.elements.find((e) => e.layer === "bg" && e.type === "rect" && e.x <= -b + 1e-6 && e.y <= -b + 1e-6 && e.x + e.w >= W + b - 1e-6 && e.y + e.h >= H + b - 1e-6);
    const edgeBad = doc.elements.filter((e) => {
      if (e.layer === "mark" || e.layer === "text" || e.type === "line") return false;
      const box = elementBox(e);
      if (!box) return false;
      const touches = (v, edge) => Math.abs(v - edge) < 0.6;
      const out = (side) => (side === "l" ? box[0] <= -b + 1e-6 : side === "r" ? box[2] >= W + b - 1e-6 : side === "t" ? box[1] <= -b + 1e-6 : box[3] >= H + b - 1e-6);
      return (touches(box[0], 0) && !out("l")) || (touches(box[2], W) && !out("r")) || (touches(box[1], 0) && !out("t")) || (touches(box[3], H) && !out("b"));
    });
    add("bleed", "出血", bg && !edgeBad.length ? "pass" : "fail", bg ? (edgeBad.length ? `有 ${edgeBad.length} 个元素贴着裁切线却没延伸到出血线` : `四边各 ${b} mm，底色与底栏铺到出血线外`) : "背景没有铺满出血区", { marks: edgeBad.map(elementBox) });
  }

  // 3 安全区：文字与 AI 标识都在安全线以内
  const bad = [];
  for (const e of doc.elements) {
    if (e.layer !== "text" && e.layer !== "mark") continue;
    const box = elementBox(e);
    if (box && !inside(box, safe, W - safe, H - safe)) bad.push({ e, box });
  }
  add(
    "safe",
    "安全区",
    bad.length ? "fail" : "pass",
    bad.length ? `${bad.map((x) => x.e.label || x.e.text).slice(0, 3).join("、")} 超出安全线（距裁切线 ${safe} ${u}）` : `全部文字与标识距裁切线 ≥ ${safe} ${u}`,
    { marks: bad.map((x) => x.box) },
  );

  // 4 图像分辨率
  const imgs = doc.elements.filter((e) => e.type === "image");
  if (isPrint) {
    const rows = imgs.map((e) => {
      const pl = imagePlacement(e);
      const dpi = 25.4 / pl.k;
      return { id: e.id, label: e.label, dpi, px: `${Math.round(pl.vw)} × ${Math.round(pl.vh)} px`, mm: `${r1(e.w)} × ${r1(e.h)} mm`, ok: dpi >= doc.minDpi - 0.05, box: [e.x, e.y, e.x + e.w, e.y + e.h] };
    });
    const low = rows.filter((r) => !r.ok);
    const minDpi = rows.length ? Math.min(...rows.map((r) => r.dpi)) : 0;
    add(
      "dpi",
      "AI 图像等效分辨率",
      low.length ? "warn" : "pass",
      low.length
        ? `${low.map((r) => `${r.label} ${Math.floor(r.dpi)} dpi`).join("、")}，低于 ${doc.minDpi} dpi：缩小图像或换更高分辨率原图`
        : `${rows.length} 张图最低 ${Math.floor(minDpi)} dpi（≥ ${doc.minDpi} dpi，按原图像素 ÷ 印刷尺寸计算，未插值放大）`,
      { rows, marks: low.map((r) => r.box) },
    );
    const want = doc.id === "menu" ? 200 : 150;
    const out = opts.outDpi || doc.outDpi;
    add("out", "输出分辨率", out >= want ? "pass" : "warn", `印刷稿按 ${out} dpi 渲染底图（要求 ≥ ${want} dpi）；文字、价格、标识为矢量，任意放大都清晰`);
  } else {
    const rows = imgs.map((e) => {
      const pl = imagePlacement(e);
      return { id: e.id, label: e.label, ratio: 1 / pl.k, px: `${Math.round(pl.vw)} × ${Math.round(pl.vh)} px → ${Math.round(e.w)} × ${Math.round(e.h)} px` };
    });
    const up = rows.filter((r) => r.ratio < 0.98);
    add("dpi", "图像清晰度", up.length ? "warn" : "pass", up.length ? `${up.map((r) => r.label).join("、")} 被放大，可能发虚` : rows.map((r) => `原图 ${r.px}（没有放大）`).join("；"));
  }

  // 5 最小字号
  const tx = doc.elements.filter((e) => e.type === "text");
  if (tx.length) {
    const min = tx.reduce((m, e) => (e.size < m.size ? e : m), tx[0]);
    if (isPrint) {
      const pt = min.size * PT;
      add("font", "最小字号", pt >= 6 ? "pass" : "warn", `${r1(pt)} pt（${r1(min.size)} mm，${min.label || min.text}），印刷建议 ≥ 6 pt`);
    } else {
      add("font", "最小字号", min.size >= 24 ? "pass" : "warn", `${Math.round(min.size)} px（${min.label || min.text}），手机上看建议 ≥ 24 px`);
    }
  }

  // 6 价格与当前菜单一致
  if (menu?.length) {
    const issues = [];
    for (const [k, v] of Object.entries(row.prices || {})) {
      const m = menu.find((x) => x.id === k);
      if (!m) issues.push(`${PRICE_LABEL[k] || k} 已不在菜单里`);
      else if (Number(v) !== m.price) issues.push(`${m.name} 写 ${yuan(v)}，菜单现价 ${yuan(m.price)}`);
    }
    if (row.items) {
      const ids = new Set(row.items.map((x) => x.id));
      for (const it of row.items) {
        const m = menu.find((x) => x.id === it.id);
        if (!m) issues.push(`${it.name} 已从菜单删除`);
        else {
          if (m.price !== it.price) issues.push(`${it.name} 写 ${yuan(it.price)}，菜单现价 ${yuan(m.price)}`);
          if (m.name !== it.name) issues.push(`菜名「${it.name}」菜单里现在叫「${m.name}」`);
        }
      }
      for (const m of menu) if (!ids.has(m.id)) issues.push(`菜单新增了 ${m.name}，菜单图里还没有`);
      const photo = row.items.filter((it) => DISH_CROPS[it.key] && it.cat !== "extra");
      if (photo.length > 6) issues.push(`有图菜品超过 6 道，只排得下前 6 道`);
    }
    const free = [...Object.values(row.texts || {}), ...(copy ? [copy.title, copy.body] : [])].join("\n");
    for (const x of priceMismatches(free, menu)) issues.push(`文字里「${x.name} ${x.wrote} 元」，菜单现价 ${x.price} 元`);
    for (const x of sumMismatch(row.piece, row.texts, menu)) issues.push(`标题写 ${x.wrote} 元，按菜单应为 ${x.price} 元`);
    const nPrices = Object.keys(row.prices || {}).length + (row.items?.length || 0);
    add("price", "价格与当前菜单一致", issues.length ? "fail" : "pass", issues.length ? issues.slice(0, 4).join("；") + (issues.length > 4 ? ` 等 ${issues.length} 处` : "") : nPrices ? `${nPrices} 个价格与菜单一致` : "这张没有写价格", { issues });
  } else {
    add("price", "价格与当前菜单一致", "warn", "还没读到当前菜单（离线时无法核对价格）");
  }

  // 7 红线词
  const red = [];
  const all = [...texts.map(([label, t]) => [label, t]), ...(copy ? [["配文标题", copy.title], ["配文正文", copy.body], ...((copy.tags || []).map((t) => ["话题", t]))] : [])];
  for (const [label, t] of all) for (const h of scanRedline(t)) red.push(`${label}「${h.word}」（${h.kind}）`);
  add("redline", "红线词（极限词、功效说法）", red.length ? "fail" : "pass", red.length ? red.slice(0, 4).join("；") : `已检查 ${all.length} 段文字，没有极限词和功效说法`, { block: red.length > 0 });

  // 8 个人信息
  const pii = [];
  for (const [label, t] of all) for (const h of scanPII(t)) pii.push(`${label}：${h.kind}`);
  add("pii", "个人信息", pii.length ? "fail" : "pass", pii.length ? pii.slice(0, 3).join("；") + "（门店物料不写顾客信息）" : "没有手机号、门牌、顾客称呼等", { block: pii.length > 0 });

  // 9 AI 标识
  const mark = doc.elements.find((e) => e.type === "aimark");
  const hasAi = imgs.some((e) => e.ai);
  if (!mark) add("ai", "AI 生成标识", hasAi ? "fail" : "pass", hasAi ? "缺少「AI 生成」标识" : "没有 AI 图像", { block: hasAi });
  else {
    const L = layoutText({ type: "text", text: mark.text, font: "sans", weight: 800, size: mark.fs, x: mark.x + mark.w / 2, y: mark.y + mark.h / 2 + mark.fs * 0.36, anchor: "middle" });
    const ink = L.ink ? L.ink[3] - L.ink[1] : mark.inkH;
    const okSize = ink >= mark.minInk - 1e-6;
    const okPos = inside([mark.x, mark.y, mark.x + mark.w, mark.y + mark.h], Math.min(safe, isPrint ? safe : 24), W - Math.min(safe, isPrint ? safe : 24), H - Math.min(safe, isPrint ? safe : 24));
    const where = { br: "右下角", bl: "左下角", tr: "右上角", tl: "左上角" }[mark.corner];
    add(
      "ai",
      "AI 生成标识（显式）",
      okSize && okPos ? "pass" : "fail",
      `${where}「AI 生成」，字高 ${r1(ink)} ${u}（最短边 ${Math.min(W, H)} ${u} 的 ${r1((ink / Math.min(W, H)) * 100)}%，要求 ≥ 5%）`,
      { block: !okSize, marks: okPos ? [] : [[mark.x, mark.y, mark.x + mark.w, mark.y + mark.h]] },
    );
  }
  if (mark) {
    const mb = [mark.x, mark.y, mark.x + mark.w, mark.y + mark.h];
    const hit = (a) => a && a[0] < mb[2] && a[2] > mb[0] && a[1] < mb[3] && a[3] > mb[1];
    const under = doc.elements.filter((e) => (e.type === "text" || e.qr) && hit(elementBox(e)));
    add("aiclear", "标识不遮挡内容", under.length ? "warn" : "pass", under.length ? `「AI 生成」压住了 ${under.map((e) => e.label || e.text).slice(0, 2).join("、")}，换一个角` : "标识四周没有文字和二维码", { marks: under.map(elementBox) });
  }
  add("aimeta", "AI 生成标识（隐式）", "pass", isPrint ? "导出 PDF 时写入文档信息 Subject / Keywords 与 XMP（TC260:AIGC）" : "导出 PNG 时写入 iTXt 元数据（AIGC：Label=1、ContentProducer、ProduceID）");

  // 10 素材来源
  const foreign = imgs.filter((e) => !allowed(e));
  const preset = [...new Set(imgs.filter((e) => ALLOWED.has(e.source)).map((e) => e.source))];
  const gen = imgs.filter((e) => e.source === "saig" && allowed(e));
  const parts = [
    preset.length ? `预置图（设计阶段生成）${preset.join("、")}` : "",
    ...gen.map((e) => `SAIG ${e.gen.model} 现场生成的配图${e.gen.pending ? "（候选，未保存）" : ""}（${e.gen.w}×${e.gen.h} px，只发文字提示词）`),
  ].filter(Boolean);
  add("source", "素材来源", foreign.length ? "fail" : "pass", foreign.length ? "有不在素材来源表里的图片" : `${imgs.length} 张图：${parts.join("；")}；都是 AI 生成，无明星肖像与他人作品`, { block: foreign.length > 0 });

  // 11 字体
  const fb = tx.filter((e) => e.font === "brush" && layoutText(e).fallback);
  if (fb.length) add("glyph", "字体缺字", "warn", `${fb.map((e) => e.label).join("、")} 里有毛笔字体没有的字，已用黑体代替`);

  if (isPrint) {
    add("color", "色彩", "pass", "屏幕 RGB（sRGB）；交印前由印厂转 CMYK，并先出数码样 / 打样确认颜色");
    add("outline", "文字转曲", "pass", "印刷稿里文字、价格、标识都是矢量路径，印厂不需要安装字体");
  } else if (copy) {
    // 12 配文
    const tl = [...String(copy.title || "")].length;
    const tags = copy.tags || [];
    const okCopy = tl > 0 && tl <= 20 && String(copy.body || "").trim().length > 0 && tags.length >= 1 && tags.length <= 10;
    add("copy", "配文", okCopy ? "pass" : "fail", `标题 ${tl} 字（≤ 20）· 正文 ${String(copy.body || "").length} 字 · 话题 ${tags.length} 个`);
    const disclosed = /AI\s*生成/.test(copy.body || "");
    add("copyai", "配文 AI 说明", disclosed ? "pass" : "fail", disclosed ? "正文写明「配图为 AI 生成」" : `正文里缺少「${AI_LINE}」`, { fix: disclosed ? null : "appendAi" });
  }

  const fails = items.filter((i) => i.status === "fail");
  const warns = items.filter((i) => i.status === "warn");
  return {
    items,
    ready: !fails.length && !warns.length,
    block: items.some((i) => i.block),
    fails: fails.length,
    warns: warns.length,
    marks: items.flatMap((i) => (i.marks || []).filter(Boolean).map((box) => ({ box, color: i.status === "fail" ? "#E5483B" : "#EB8A18" }))),
  };
}
