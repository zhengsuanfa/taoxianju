// 九件成品的矢量版式（图层 JSON 的生成器）。每件成品 = 尺寸 + 出血 + 安全区 + 元素列表，元素分 5 个图层：
//   bg 背景（色块、纹样）· image AI 图像 · decor 装饰（边框、价签、印章、二维码）· text 文字 · mark AI 标识
// 店主能改的只有文字、价格快照和少数选项（AI 标识位置、二维码、主图缩放），版式坐标都在这里。
// 印刷品单位毫米（成品尺寸，出血向外 3 mm）；小红书图文单位像素（1080 × 1440）。
import QRCode from "qrcode";
import { inkRatio, measure } from "./fonts.js";

export const C = {
  paper: "#F8E9D7",
  paperMenu: "#F9F1E8",
  cobalt: "#173A8C",
  navy: "#10264B",
  deep: "#0B2363",
  band: "#132E6B",
  orange: "#E95A16",
  red: "#C8321E",
  aiRed: "#D7261E",
  cream: "#FFF6E6",
  gold: "#F7C982",
  mist: "#CBD8F2",
  muted: "#5E6E88",
  line: "#E2D1BA",
};

/** 预置图：设计阶段用 ImageGen 生成、随仓库收录的 AI 视觉原稿（public/art/visual）。运行时不调用生图。 */
export const VIS = {
  v01: { src: "art/visual/v01.jpg", w: 1055, h: 1491 },
  v02: { src: "art/visual/v02.jpg", w: 1055, h: 1491 },
  v03: { src: "art/visual/v03.jpg", w: 1024, h: 1536 },
  v04: { src: "art/visual/v04.jpg", w: 1086, h: 1448 },
  v05: { src: "art/visual/v05.jpg", w: 1086, h: 1448 },
  v06: { src: "art/visual/v06.jpg", w: 1086, h: 1448 },
  v07: { src: "art/visual/v07.jpg", w: 1086, h: 1448 },
  v08: { src: "art/visual/v08.jpg", w: 1086, h: 1448 },
  v09: { src: "art/visual/v09.jpg", w: 1086, h: 1448 },
};

/** 门店菜单原稿里六道菜的裁切框（像素，440 × 318，避开原图里的菜名与价格） */
export const DISH_CROPS = {
  yuzi: { x: 45, y: 256, w: 440, h: 318 },
  classic: { x: 530, y: 256, w: 440, h: 318 },
  scallion: { x: 45, y: 632, w: 440, h: 318 },
  egg: { x: 525, y: 632, w: 440, h: 318 },
  cucumber: { x: 45, y: 1030, w: 440, h: 318 },
  plum: { x: 525, y: 1025, w: 440, h: 318 },
};

/** 规格 */
export const SPECS = {
  posterA: { unit: "mm", trim: { w: 420, h: 594 }, bleed: 3, safe: 10, spec: "A2 竖版", minDpi: 150, outDpi: 150, dpiChoices: [150, 200, 300] },
  posterB: { unit: "mm", trim: { w: 420, h: 594 }, bleed: 3, safe: 10, spec: "A2 竖版", minDpi: 150, outDpi: 150, dpiChoices: [150, 200, 300] },
  menu: { unit: "mm", trim: { w: 297, h: 420 }, bleed: 3, safe: 10, spec: "A3 竖版", minDpi: 150, outDpi: 200, dpiChoices: [200, 300] },
  post: { unit: "px", trim: { w: 1080, h: 1440 }, bleed: 0, safe: 48, spec: "小红书 3:4", minDpi: 0, outDpi: 0, dpiChoices: [] },
};

/** 文字图层的中文名（编辑面板显示） */
export const LABELS = {
  brand: "店招",
  place: "地点标语",
  title: "标题",
  sub: "副标题",
  line: "补充短句",
  dishName: "主推菜名",
  dishDesc: "主推用料",
  unit: "单位",
  addon: "加料说明",
  sideTitle: "搭配栏标题",
  side1: "搭配 1",
  side2: "搭配 2",
  side3: "搭配 3",
  slogan: "标语",
  shopName: "店名（底栏）",
  info: "营业信息",
  qrLabel: "二维码说明",
  s1t: "第 1 步",
  s1d: "第 1 步说明",
  s2t: "第 2 步",
  s2d: "第 2 步说明",
  s3t: "第 3 步",
  s3d: "第 3 步说明",
  s4t: "第 4 步",
  s4d: "第 4 步说明",
  p1: "价格行 · 菜 1",
  p2: "价格行 · 菜 2",
  p3: "价格行 · 菜 3",
  extraTitle: "加料栏标题",
  footer: "页脚",
  note: "说明小字",
  tag1: "价签 1 菜名",
  tag2: "价签 2 菜名",
};

export const PRICE_LABEL = {
  "txj-yuzi": "鱼籽炸酱面",
  "txj-classic": "经典炸酱面",
  "txj-scallion": "葱油拌面",
  "txj-egg": "卤蛋",
  "txj-cucumber": "拍黄瓜",
  "txj-plum": "酸梅汤",
  "txj-roe": "加一勺鱼籽",
  "txj-sauce": "加一勺肉酱",
};

export const yuan = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "¥—";
  return "¥" + (Number.isInteger(v) ? v : v.toFixed(2));
};
export const num = (n) => (Number.isInteger(Number(n)) ? String(Number(n)) : Number(n).toFixed(2));

/* ---------- 矢量小部件 ---------- */

/** 微笑青花碗标志（矢量重绘，非 AI 图），w 为宽度 */
function bowlIcon(x, y, w, color, accent = C.orange) {
  const k = w / 100;
  const P = (s) =>
    s.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, a, b) => `${+(x + a * k).toFixed(2)},${+(y + b * k).toFixed(2)}`);
  const sw = 4.2 * k;
  return [
    { type: "path", layer: "decor", d: P("M4,24 C10,66 30,74 50,74 C70,74 90,66 96,24 Z"), stroke: color, sw, label: "标志" },
    { type: "path", layer: "decor", d: P("M2,24 L98,24"), stroke: color, sw, cap: "round" },
    { type: "path", layer: "decor", d: P("M38,76 L40,84 L60,84 L62,76"), stroke: color, sw: sw * 0.9, cap: "round" },
    { type: "path", layer: "decor", d: P("M34,40 Q38,34 42,40 M58,40 Q62,34 66,40"), stroke: color, sw: sw * 0.8, cap: "round" },
    { type: "path", layer: "decor", d: P("M40,50 Q50,60 60,50"), stroke: color, sw: sw * 0.8, cap: "round" },
    { type: "path", layer: "decor", d: P("M18,58 Q26,52 32,60 M68,60 Q74,52 82,58"), stroke: color, sw: sw * 0.55, cap: "round", op: 0.7 },
    { type: "circle", layer: "decor", cx: x + 36 * k, cy: y + 16 * k, r: 5 * k, fill: accent },
    { type: "circle", layer: "decor", cx: x + 48 * k, cy: y + 12 * k, r: 5.4 * k, fill: accent },
    { type: "circle", layer: "decor", cx: x + 60 * k, cy: y + 16 * k, r: 5 * k, fill: accent },
    { type: "path", layer: "decor", d: P("M70,20 L100,-6 M76,22 L104,0"), stroke: color, sw: sw * 0.75, cap: "round" },
  ];
}

/** 店招宽度 */
export const logoWidth = (h, brand) => h * 1.25 + h * 0.42 + measure(brand, "brush", 400, h * 0.82);

/** 店招：碗形标志 + 竖线 + 店名（毛笔字） */
function logo(x, y, h, color, texts, accent) {
  const w = h * 1.25;
  return [
    ...bowlIcon(x, y + h * 0.12, w, color, accent),
    { type: "line", layer: "decor", x1: x + w + h * 0.22, y1: y, x2: x + w + h * 0.22, y2: y + h, stroke: color, sw: h * 0.05 },
    { type: "text", layer: "text", key: "brand", text: texts.brand, font: "brush", size: h * 0.82, x: x + w + h * 0.42, y: y + h * 0.8, fill: color },
  ];
}

/** 红色方印（「陶」） */
function seal(x, y, s) {
  return [
    { type: "rect", layer: "decor", x, y, w: s, h: s, rx: s * 0.12, fill: C.red, label: "印章" },
    { type: "rect", layer: "decor", x: x + s * 0.08, y: y + s * 0.08, w: s * 0.84, h: s * 0.84, rx: s * 0.08, stroke: "#FFE9DF", sw: s * 0.04 },
    { type: "text", layer: "decor", fixed: true, text: "陶", font: "brush", size: s * 0.72, x: x + s / 2, y: y + s * 0.78, anchor: "middle", fill: "#FFF4EC" },
  ];
}

/** 笔刷下划线：两端收细的弧形色带 */
function swoosh(x1, y1, x2, y2, t, color = C.orange, layer = "decor") {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - t * 0.9;
  const f = (n) => +n.toFixed(2);
  const d = `M${f(x1)},${f(y1)} Q${f(mx)},${f(my - t / 2)} ${f(x2)},${f(y2 - t * 0.25)} Q${f(mx)},${f(my + t / 2)} ${f(x1 + t * 0.6)},${f(y1 + t * 0.35)} Z`;
  return { type: "path", layer, d, fill: color, label: "笔刷线" };
}

/** 海水纹：一排排同心半圆 */
function waves(x0, x1, y, r, rows, color, op, sw) {
  const parts = [];
  const f = (n) => +n.toFixed(2);
  for (let row = 0; row < rows; row++) {
    const yy = y + row * r * 0.9;
    const off = row % 2 ? r : 0;
    for (let cx = x0 - r * 2 + off; cx < x1 + r * 2; cx += r * 2) {
      for (const k of [1, 0.68, 0.36]) parts.push(`M${f(cx - r * k)},${f(yy)} A${f(r * k)},${f(r * k)} 0 0 1 ${f(cx + r * k)},${f(yy)}`);
    }
  }
  return { type: "path", layer: "bg", d: parts.join(" "), stroke: color, sw, op, label: "海水纹" };
}

/** 波纹线（海报 B 左下角） */
function ripples(x0, y0, w, n, color, op, sw) {
  const f = (n) => +n.toFixed(2);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const y = y0 + i * 5.2;
    const a = 6 + (i % 3) * 2;
    parts.push(`M${f(x0)},${f(y)} C${f(x0 + w * 0.25)},${f(y - a)} ${f(x0 + w * 0.45)},${f(y + a)} ${f(x0 + w * 0.7)},${f(y)} S${f(x0 + w * 0.95)},${f(y - a * 0.6)} ${f(x0 + w)},${f(y + 2)}`);
  }
  return { type: "path", layer: "bg", d: parts.join(" "), stroke: color, sw, op, label: "水波纹" };
}

/** 分隔花饰：两条线 + 中间小花 */
function ornament(cx, y, half, gap, color) {
  const f = (n) => +n.toFixed(2);
  const r = gap * 0.18;
  const petals = [0, 45, 90, 135]
    .map((deg) => {
      const a = (deg * Math.PI) / 180, dx = Math.cos(a) * r * 2.1, dy = Math.sin(a) * r * 2.1;
      return `M${f(cx - dx)},${f(y - dy)} Q${f(cx - dy * 0.5)},${f(y + dx * 0.5)} ${f(cx + dx)},${f(y + dy)} Q${f(cx + dy * 0.5)},${f(y - dx * 0.5)} ${f(cx - dx)},${f(y - dy)} Z`;
    })
    .join(" ");
  return [
    { type: "line", layer: "decor", x1: cx - half, y1: y, x2: cx - gap, y2: y, stroke: color, sw: gap * 0.05 },
    { type: "line", layer: "decor", x1: cx + gap, y1: y, x2: cx + half, y2: y, stroke: color, sw: gap * 0.05 },
    { type: "line", layer: "decor", x1: cx - half, y1: y + gap * 0.16, x2: cx - gap, y2: y + gap * 0.16, stroke: color, sw: gap * 0.02 },
    { type: "line", layer: "decor", x1: cx + gap, y1: y + gap * 0.16, x2: cx + half, y2: y + gap * 0.16, stroke: color, sw: gap * 0.02 },
    { type: "path", layer: "decor", d: petals, fill: color, op: 0.9, label: "花饰" },
    { type: "circle", layer: "decor", cx: cx - gap * 0.72, cy: y, r: r * 0.55, fill: C.orange },
    { type: "circle", layer: "decor", cx: cx + gap * 0.72, cy: y, r: r * 0.55, fill: C.orange },
  ];
}

/** 二维码：矢量方块 */
export function qrPath(value, x, y, size) {
  const q = QRCode.create(String(value || " "), { errorCorrectionLevel: "M" });
  const n = q.modules.size, data = q.modules.data, quiet = 2;
  const cell = size / (n + quiet * 2);
  const f = (v) => +v.toFixed(3);
  const parts = [];
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!data[r * n + c]) {
        c++;
        continue;
      }
      let e = c;
      while (e < n && data[r * n + e]) e++;
      const px = x + (c + quiet) * cell, py = y + (r + quiet) * cell;
      parts.push(`M${f(px)},${f(py)}h${f((e - c) * cell)}v${f(cell)}h${f(-(e - c) * cell)}Z`);
      c = e;
    }
  }
  return { d: parts.join(""), modules: n, cell };
}

/** AI 生成标识：红底白字胶囊，文字墨迹高度 ≥ 画面最短边 × 5%（按 GB 45438-2025 建议），只能换角 */
export function aiMark(trim, corner = "br", margin, minRatio = 0.05) {
  const short = Math.min(trim.w, trim.h);
  const ratio = inkRatio("AI生成", "sans", 800);
  const fs = ((short * minRatio) / ratio) * 1.06;
  const text = "AI 生成";
  const tw = measure(text, "sans", 800, fs, 0.02);
  const h = fs * 1.42, padX = fs * 0.5, w = tw + padX * 2;
  const x = corner.endsWith("l") ? margin : trim.w - margin - w;
  const y = corner.startsWith("t") ? margin : trim.h - margin - h;
  return {
    type: "aimark",
    layer: "mark",
    id: "ai-mark",
    label: "AI 生成标识",
    corner,
    x,
    y,
    w,
    h,
    fs,
    text,
    inkH: fs * ratio,
    minInk: short * minRatio,
    fill: C.aiRed,
    color: "#FFFFFF",
  };
}

/** 图像元素（预置图的一块裁切）。box 在文档单位里，crop 在原图像素里；scale 以中心缩放 */
function img(visual, crop, x, y, w, h, extra = {}) {
  const v = VIS[visual];
  const s = extra.scale || 1;
  const cx = x + w / 2, cy = y + h / 2;
  return {
    type: "image",
    layer: "image",
    ai: true,
    source: visual,
    src: v.src,
    srcW: v.w,
    srcH: v.h,
    crop,
    x: cx - (w * s) / 2,
    y: cy - (h * s) / 2,
    w: w * s,
    h: h * s,
    ...extra,
  };
}

const T = (texts, key, props) => ({ type: "text", layer: "text", key, text: texts[key] ?? "", label: LABELS[key] || key, ...props });
const P = (key, prices, props) => ({ type: "text", layer: "text", priceKey: key, text: yuan(prices[key]), label: (PRICE_LABEL[key] || key) + " 价格", ...props });

/* ---------- 海报 A · 鱼籽炸酱面（A2 竖版，米色纸） ---------- */
function posterA(row, ctx) {
  const t = row.texts, pr = row.prices || {}, o = row.options || {};
  const S = SPECS.posterA, W = S.trim.w, H = S.trim.h, B = S.bleed;
  const els = [];
  els.push({ type: "rect", layer: "bg", id: "bg", x: -B, y: -B, w: W + 2 * B, h: H + 2 * B, fill: C.paper, label: "纸色背景（含出血）" });
  els.push({ type: "circle", layer: "bg", cx: 110, cy: 236, r: 104, stroke: C.cobalt, sw: 0.6, op: 0.16, label: "青花盘圈" });
  els.push({ type: "circle", layer: "bg", cx: 110, cy: 236, r: 98, stroke: C.cobalt, sw: 0.3, op: 0.12 });
  // 底栏（深蓝，含出血）与浪花边
  const bandY = 478;
  els.push({ type: "rect", layer: "bg", id: "band", x: -B, y: bandY, w: W + 2 * B, h: H - bandY + B, fill: C.band, label: "底栏" });
  const sc = [];
  for (let x = -B; x < W + B; x += 12) sc.push(`M${x},${bandY + 0.2} A6,6 0 0 1 ${x + 12},${bandY + 0.2} Z`);
  els.push({ type: "path", layer: "bg", d: sc.join(" "), fill: C.band, label: "浪花边" });
  els.push(waves(-B, W + B, 562, 8, 5, "#3B5CA8", 0.55, 0.5));
  // 细边框（只在纸色区域）
  els.push({ type: "path", layer: "decor", d: `M12,${bandY - 10} L12,12 L408,12 L408,${bandY - 10}`, stroke: C.cobalt, sw: 0.6, op: 0.55, label: "边框" });
  els.push({ type: "path", layer: "decor", d: `M15,${bandY - 10} L15,15 L405,15 L405,${bandY - 10}`, stroke: C.cobalt, sw: 0.25, op: 0.45 });
  // 店招与地点
  els.push(...logo(24, 24, 18, C.cobalt, t));
  els.push(T(t, "place", { font: "sans", weight: 500, size: 6, x: 396, y: 38, anchor: "end", fill: C.muted, ls: 0.2 }));
  // 标题、印章、副标题
  els.push(T(t, "title", { font: "brush", size: 74, x: 210, y: 118, anchor: "middle", fill: C.cobalt }));
  els.push(...seal(386, 118, 13));
  els.push(T(t, "sub", { font: "sans", weight: 600, size: 9.5, x: 210, y: 147, anchor: "middle", fill: C.navy, ls: 0.18 }));
  // 主图（v01 裁切，四边羽化进纸色）
  const hs = o.heroScale || 1;
  els.push(img("v01", { x: 0, y: 440, w: 1055, h: 950 }, 22, 158, 176, 158.48, { id: "hero", label: "主图 · 鱼籽炸酱面", fade: { l: 9, r: 11, t: 12, b: 14 }, scale: hs }));
  // 价签卡
  els.push({ type: "rect", layer: "decor", x: 212, y: 170, w: 186, h: 132, rx: 4, fill: "#FFF9F0", stroke: C.cobalt, sw: 0.5, label: "价签卡" });
  els.push({ type: "rect", layer: "decor", x: 215, y: 173, w: 180, h: 126, rx: 3, stroke: C.cobalt, sw: 0.2, op: 0.5 });
  els.push(T(t, "dishName", { font: "sans", weight: 700, size: 11, x: 226, y: 194, fill: C.navy }));
  els.push(T(t, "dishDesc", { font: "sans", weight: 400, size: 6.5, x: 226, y: 206, fill: C.muted, ls: 0.05 }));
  els.push({ type: "line", layer: "decor", x1: 226, y1: 214, x2: 384, y2: 214, stroke: C.line, sw: 0.5 });
  els.push(P("txj-yuzi", pr, { font: "sans", weight: 800, size: 44, x: 224, y: 262, fill: C.orange }));
  els.push(T(t, "unit", { font: "sans", weight: 500, size: 10, x: 224 + measure(yuan(pr["txj-yuzi"]), "sans", 800, 44) + 4, y: 261, fill: C.muted }));
  els.push({ type: "line", layer: "decor", x1: 226, y1: 274, x2: 384, y2: 274, stroke: C.line, sw: 0.5 });
  els.push(T(t, "addon", { font: "sans", weight: 500, size: 7.5, x: 226, y: 289, fill: C.navy }));
  els.push(P("txj-roe", pr, { font: "sans", weight: 800, size: 9, x: 384, y: 289.5, anchor: "end", fill: C.orange }));
  // 搭配栏
  els.push(T(t, "sideTitle", { font: "sans", weight: 700, size: 9, x: 210, y: 342, anchor: "middle", fill: C.navy, ls: 0.15 }));
  els.push({ type: "line", layer: "decor", x1: 92, y1: 339, x2: 160, y2: 339, stroke: C.cobalt, sw: 0.4, op: 0.6 });
  els.push({ type: "line", layer: "decor", x1: 260, y1: 339, x2: 328, y2: 339, stroke: C.cobalt, sw: 0.4, op: 0.6 });
  const sides = [
    ["egg", "side1", "txj-egg"],
    ["cucumber", "side2", "txj-cucumber"],
    ["plum", "side3", "txj-plum"],
  ];
  sides.forEach(([dish, key, pk], i) => {
    const cx = 84.7 + i * 125.3;
    els.push(img("v03", DISH_CROPS[dish], cx - 37, 351, 74, 53.48, { id: "side-" + dish, label: "搭配图 · " + (t[key] || dish), fade: { radial: 0.6 } }));
    els.push(T(t, key, { font: "sans", weight: 700, size: 8.5, x: cx, y: 418, anchor: "middle", fill: C.navy }));
    els.push(P(pk, pr, { font: "sans", weight: 800, size: 10, x: cx, y: 431, anchor: "middle", fill: C.orange }));
  });
  els.push(T(t, "slogan", { font: "sans", weight: 500, size: 8.5, x: 210, y: 459, anchor: "middle", fill: C.cobalt, ls: 0.16 }));
  // 底栏文字
  els.push(T(t, "shopName", { font: "brush", size: 16, x: 24, y: 514, fill: C.cream }));
  els.push(T(t, "info", { font: "sans", weight: 400, size: 7.5, x: 24, y: 532, fill: C.mist, ls: 0.05 }));
  if (o.qr) qrBlock(els, ctx, t, 298, 490, 38, C.cream, C.band);
  els.push(aiMark(S.trim, o.markCorner || "br", 12));
  return els;
}

function qrBlock(els, ctx, t, x, y, size, light, dark) {
  const url = ctx.orderUrl || "";
  const q = qrPath(url, x, y, size);
  els.push({ type: "rect", layer: "decor", x, y, w: size, h: size, rx: size * 0.06, fill: "#FFFFFF", label: "二维码底" });
  els.push({ type: "path", layer: "decor", d: q.d, fill: "#0B1630", label: "点单二维码", qr: url, qrModules: q.modules, qrCell: q.cell });
  els.push(T(t, "qrLabel", { font: "sans", weight: 600, size: size * 0.16, x: x + size / 2, y: y + size + size * 0.22, anchor: "middle", fill: light }));
}

/* ---------- 海报 B · 拌开这一碗（A2 竖版，深蓝，四步图） ---------- */
function posterB(row, ctx) {
  const t = row.texts, pr = row.prices || {}, o = row.options || {};
  const S = SPECS.posterB, W = S.trim.w, H = S.trim.h, B = S.bleed;
  const els = [];
  els.push({ type: "rect", layer: "bg", id: "bg", x: -B, y: -B, w: W + 2 * B, h: H + 2 * B, fill: C.deep, label: "深蓝背景（含出血）" });
  els.push(ripples(-B, 520, 230, 9, C.cream, 0.18, 0.45));
  els.push(waves(-B, W + B, 590, 7, 1, "#2D4D9C", 0.6, 0.45));
  els.push(...logo(24, 24, 18, C.cream, t, C.gold));
  els.push(T(t, "title", { font: "brush", size: 70, x: 210, y: 110, anchor: "middle", fill: C.cream }));
  els.push(...seal(387, 112, 12));
  els.push(T(t, "sub", { font: "sans", weight: 600, size: 10, x: 210, y: 137, anchor: "middle", fill: C.gold, ls: 0.3 }));
  const steps = [
    ["v04", { x: 0, y: 520, w: 1086, h: 820 }, "s1t", "s1d"],
    ["v06", { x: 0, y: 390, w: 1086, h: 820 }, "s2t", "s2d"],
    ["v07", { x: 0, y: 430, w: 1086, h: 820 }, "s3t", "s3d"],
    ["v05", { x: 0, y: 110, w: 1086, h: 820 }, "s4t", "s4d"],
  ];
  const iw = 180, ih = 135.91;
  steps.forEach(([v, crop, tk, dk], i) => {
    const x = i % 2 ? 218 : 22, y = i < 2 ? 152 : 330;
    els.push(img(v, crop, x, y, iw, ih, { id: "step" + (i + 1), label: `步骤图 ${i + 1}`, rx: 3 }));
    els.push({ type: "rect", layer: "decor", x, y, w: iw, h: ih, rx: 3, stroke: C.cream, sw: 0.5, op: 0.55 });
    els.push({ type: "circle", layer: "decor", cx: x + 12, cy: y + 12, r: 8, fill: C.orange, stroke: C.cream, sw: 0.6 });
    els.push({ type: "text", layer: "decor", fixed: true, text: String(i + 1), font: "sans", weight: 800, size: 10, x: x + 12, y: y + 15.6, anchor: "middle", fill: "#FFFFFF" });
    els.push(T(t, tk, { font: "sans", weight: 700, size: 10, x, y: y + ih + 13, fill: C.cream }));
    els.push(T(t, dk, { font: "sans", weight: 400, size: 6.8, x, y: y + ih + 24, fill: C.mist, maxW: iw }));
  });
  els.push({ type: "line", layer: "decor", x1: 22, y1: 506, x2: 398, y2: 506, stroke: C.cream, sw: 0.35, op: 0.45 });
  const line = [
    [t.p1, "txj-yuzi"],
    [t.p2, "txj-classic"],
    [t.p3, "txj-scallion"],
  ]
    .map(([n, k]) => `${n} ${yuan(pr[k])}`)
    .join("　");
  els.push({ type: "text", layer: "text", key: "p1", composite: ["p1", "p2", "p3"], priceKeys: ["txj-yuzi", "txj-classic", "txj-scallion"], text: line, label: "价格行", font: "sans", weight: 700, size: 8.5, x: 24, y: 527, fill: C.cream });
  els.push(T(t, "info", { font: "sans", weight: 400, size: 7, x: 24, y: 545, fill: C.mist, ls: 0.05 }));
  if (o.qr) qrBlock(els, ctx, t, 262, 512, 36, C.cream, C.deep);
  els.push(aiMark(S.trim, o.markCorner || "br", 12));
  return els;
}

/* ---------- 门店菜单（A3 竖版） ---------- */
function menuSheet(row, ctx) {
  const t = row.texts, o = row.options || {};
  const S = SPECS.menu, W = S.trim.w, H = S.trim.h, B = S.bleed;
  const items = row.items || [];
  const els = [];
  els.push({ type: "rect", layer: "bg", id: "bg", x: -B, y: -B, w: W + 2 * B, h: H + 2 * B, fill: C.paperMenu, label: "纸色背景（含出血）" });
  els.push(waves(-B, W + B, 6, 6, 1, C.cobalt, 0.12, 0.35));
  els.push({ type: "path", layer: "decor", d: `M10,10 L287,10 L287,410 L10,410 Z`, stroke: C.cobalt, sw: 0.45, op: 0.45, label: "边框" });
  els.push(...logo(W / 2 - logoWidth(11, t.brand) / 2, 19, 11, C.cobalt, t));
  els.push(T(t, "title", { font: "brush", size: 40, x: W / 2, y: 72, anchor: "middle", fill: C.cobalt }));
  els.push(...seal(W / 2 + measure(t.title, "brush", 400, 40) / 2 + 3, 60, 9));
  els.push(...ornament(W / 2, 82, 126, 16, C.cobalt));
  els.push(T(t, "note", { font: "sans", weight: 400, size: 4.5, x: W / 2, y: 92, anchor: "middle", fill: C.muted, ls: 0.05 }));
  els.push({ type: "line", layer: "decor", x1: W / 2, y1: 106, x2: W / 2, y2: 352, stroke: C.cobalt, sw: 0.3, op: 0.35, label: "分隔线" });
  const photo = items.filter((it) => DISH_CROPS[it.key] && it.cat !== "extra").slice(0, 6);
  const rest = items.filter((it) => !photo.includes(it));
  photo.forEach((it, i) => {
    const c = i % 2, r = Math.floor(i / 2);
    const cx = c ? 214 : 83, y0 = 100 + r * 86;
    els.push(img("v03", DISH_CROPS[it.key], cx - 36, y0, 72, 52.04, { id: "dish-" + it.key, label: "菜品图 · " + it.name, fade: { radial: 0.66 } }));
    els.push({ type: "text", layer: "text", itemId: it.id, itemField: "name", text: it.name, label: it.name + " · 菜名", font: "sans", weight: 700, size: 8.5, x: cx, y: y0 + 64, anchor: "middle", fill: C.navy, ls: 0.08 });
    els.push({ type: "text", layer: "text", itemId: it.id, itemField: "price", text: yuan(it.price), label: it.name + " · 价格", font: "sans", weight: 800, size: 10.5, x: cx, y: y0 + 76.5, anchor: "middle", fill: C.orange });
    if (it.desc) els.push({ type: "text", layer: "text", itemId: it.id, itemField: "desc", text: it.desc, label: it.name + " · 说明", font: "sans", weight: 400, size: 4.8, x: cx, y: y0 + 84, anchor: "middle", fill: C.muted });
  });
  if (rest.length) {
    const line = `${t.extraTitle}：` + rest.map((it) => `${it.name} ${yuan(it.price)}`).join(" · ");
    els.push({ type: "text", layer: "text", key: "extraTitle", composite: ["extraTitle"], itemIds: rest.map((r) => r.id), text: line, label: "加料与其他", font: "sans", weight: 600, size: 6.8, x: W / 2, y: 371, anchor: "middle", fill: C.navy, maxW: 230 });
  }
  const fw = measure(t.footer, "sans", 600, 6.5, 0.25);
  els.push({ type: "line", layer: "decor", x1: W / 2 - fw / 2 - 34, y1: 393.6, x2: W / 2 - fw / 2 - 6, y2: 393.6, stroke: C.cobalt, sw: 0.4 });
  els.push({ type: "line", layer: "decor", x1: W / 2 + fw / 2 + 6, y1: 393.6, x2: W / 2 + fw / 2 + 34, y2: 393.6, stroke: C.cobalt, sw: 0.4 });
  els.push(T(t, "footer", { font: "sans", weight: 600, size: 6.5, x: W / 2, y: 396, anchor: "middle", fill: C.navy, ls: 0.25 }));
  if (o.qr) qrBlock(els, ctx, t, 20, 356, 30, C.navy, C.paperMenu);
  els.push(aiMark(S.trim, o.markCorner || "br", 14));
  return els;
}

/* ---------- 小红书图文（1080 × 1440 px） ---------- */
const POST = {
  post1: { v: "v04", crop: { x: 0, y: 520, w: 1086, h: 825 }, band: [0, 660], bandFill: "#F6EEE2", fade: { t: 100 } },
  post2: { v: "v05", crop: { x: 0, y: 105, w: 1086, h: 860 }, band: [800, 1440], bandFill: C.navy, fade: { b: 120 }, top: true },
  post3: { v: "v06", crop: { x: 0, y: 385, w: 1086, h: 960 }, band: [0, 520], bandFill: C.navy, fade: { t: 90 } },
  post4: { v: "v07", crop: { x: 0, y: 425, w: 1086, h: 920 }, band: [0, 560], bandFill: C.navy, fade: { t: 90 } },
  post5: { v: "v08", crop: { x: 0, y: 345, w: 1086, h: 1000 }, band: [0, 480], bandFill: "#F6EEE2", fade: { t: 80 } },
  post6: { v: "v09", crop: { x: 0, y: 440, w: 1086, h: 905 }, band: [0, 580], bandFill: "#EEF3FA", fade: { t: 90 } },
};

/** 小红书图文里图片框的位置与宽高比（生图任务据此写构图提示、判断像素够不够） */
export function photoBox(piece) {
  const L = POST[piece];
  return L ? { anchor: L.top ? "top" : "bottom", aspect: L.crop.w / L.crop.h } : null;
}

/** 现场生成配图的地址：编辑器里还没保存的候选图用本地 blob 地址，保存后从店主后台读（只给本店） */
export const photoUrl = (p) => p.src || "api/app/studio/photo/" + encodeURIComponent(p.id);

/**
 * 现场生成的配图（SAIG 生图，竖版约 1140×1472）放进图片框：按图片框宽高比裁切（宽度占满，图片框在上方时取原图上部、
 * 在下方时取原图下部），再按 1080 宽缩放；导出时与预置图走同一条管线，成品仍是 1080 × 1440。
 */
function genImg(ph, L, y, w, h) {
  const aspect = w / h;
  let cw = ph.w, ch = ph.w / aspect;
  if (ch > ph.h) (ch = ph.h), (cw = ph.h * aspect);
  const crop = { x: (ph.w - cw) / 2, y: L.top ? 0 : ph.h - ch, w: cw, h: ch };
  return {
    type: "image",
    layer: "image",
    ai: true,
    source: "saig",
    gen: { id: ph.id, model: ph.model, w: ph.w, h: ph.h, size: ph.size, at: ph.at, pending: Boolean(ph.src) },
    src: photoUrl(ph),
    srcW: ph.w,
    srcH: ph.h,
    crop,
    x: 0,
    y,
    w,
    h,
    id: "photo",
    label: `AI 图像（SAIG ${ph.model} 现场生成）`,
    fade: L.fade,
  };
}

function post(row, ctx) {
  const id = row.piece, t = row.texts, pr = row.prices || {}, o = row.options || {};
  const S = SPECS.post, W = S.trim.w, H = S.trim.h;
  const L = POST[id];
  const k = W / L.crop.w;
  const ih = L.crop.h * k;
  const iy = L.top ? 0 : H - ih;
  const els = [];
  els.push({ type: "rect", layer: "bg", id: "bg", x: 0, y: 0, w: W, h: H, fill: L.bandFill, label: "底色" });
  els.push({ type: "rect", layer: "bg", x: 0, y: L.band[0], w: W, h: L.band[1] - L.band[0], fill: L.bandFill, label: "文字底栏" });
  const ph = row.photo;
  if (ph && ph.w > 0 && ph.h > 0 && (ph.id || ph.src)) els.push(genImg(ph, L, iy, W, ih));
  else els.push(img(L.v, L.crop, 0, iy, W, ih, { id: "photo", label: "AI 图像（预置图）", fade: L.fade }));
  const dark = L.bandFill === C.navy;
  const ink = dark ? C.cream : C.cobalt;
  if (id === "post1") {
    els.push(...logo(56, 52, 46, C.cobalt, { brand: "陶仙居" }));
    els.push(T(t, "title", { font: "brush", size: 128, x: 540, y: 300, anchor: "middle", fill: C.cobalt, lh: 1.2 }));
    els.push(swoosh(250, 500, 860, 486, 22));
    els.push(T(t, "sub", { font: "sans", weight: 600, size: 40, x: 540, y: 590, anchor: "middle", fill: C.navy, ls: 0.15 }));
  } else if (id === "post2") {
    els.push({ type: "rect", layer: "decor", x: 40, y: 36, w: 270, h: 84, rx: 42, fill: "#FFF8EE", op: 0.9, label: "店招底" });
    els.push(...logo(62, 52, 50, C.cobalt, { brand: "陶仙居" }));
    els.push(T(t, "title", { font: "brush", size: 170, x: 72, y: 1060, fill: C.cream }));
    els.push(swoosh(80, 1188, 560, 1176, 18));
    els.push(T(t, "sub", { font: "sans", weight: 800, size: 60, x: 78, y: 1160, fill: C.gold }));
    els.push(T(t, "line", { font: "sans", weight: 400, size: 38, x: 78, y: 1262, fill: C.mist, maxW: 900 }));
  } else if (id === "post3") {
    els.push(...logo(56, 52, 46, C.cream, { brand: "陶仙居" }, C.gold));
    els.push(T(t, "title", { font: "brush", size: 124, x: 540, y: 290, anchor: "middle", fill: C.cream }));
    els.push(swoosh(180, 330, 900, 318, 18));
    els.push(T(t, "sub", { font: "sans", weight: 500, size: 40, x: 540, y: 430, anchor: "middle", fill: C.mist, maxW: 960 }));
  } else if (id === "post4") {
    els.push(...logo(56, 52, 46, C.cream, { brand: "陶仙居" }, C.gold));
    els.push(T(t, "title", { font: "brush", size: 136, x: 540, y: 300, anchor: "middle", fill: C.cream }));
    els.push(T(t, "sub", { font: "sans", weight: 700, size: 54, x: 540, y: 430, anchor: "middle", fill: C.gold, ls: 0.06 }));
    els.push(swoosh(300, 458, 780, 448, 14));
  } else if (id === "post5") {
    els.push(...logo(56, 52, 46, C.cobalt, { brand: "陶仙居" }));
    els.push(T(t, "title", { font: "brush", size: 120, x: 540, y: 290, anchor: "middle", fill: C.cobalt }));
    els.push(swoosh(200, 330, 880, 318, 20));
    // 价签盖住原图里手写的价格，价格按菜单排字
    els.push({ type: "rect", layer: "decor", x: 34, y: 470, w: 306, h: 154, rx: 22, fill: "#FFF9F0", stroke: C.cobalt, sw: 3, label: "价签 1" });
    els.push(T(t, "tag1", { font: "sans", weight: 700, size: 40, x: 60, y: 530, fill: C.navy }));
    els.push(P("txj-yuzi", pr, { font: "sans", weight: 800, size: 62, x: 60, y: 600, fill: C.orange }));
    els.push({ type: "rect", layer: "decor", x: 28, y: 898, w: 224, h: 136, rx: 22, fill: "#FFF9F0", stroke: C.cobalt, sw: 3, label: "价签 2" });
    els.push(T(t, "tag2", { font: "sans", weight: 700, size: 40, x: 54, y: 952, fill: C.navy }));
    els.push(P("txj-egg", pr, { font: "sans", weight: 800, size: 60, x: 54, y: 1014, fill: C.orange }));
  } else if (id === "post6") {
    els.push(...logo(56, 52, 46, C.cobalt, { brand: "陶仙居" }));
    els.push(T(t, "title", { font: "brush", size: 124, x: 540, y: 280, anchor: "middle", fill: C.cobalt }));
    els.push({ type: "path", layer: "decor", d: "M300,352 L790,338 L776,428 L286,440 Z", fill: C.orange, label: "橙色色带" });
    els.push(T(t, "sub", { font: "sans", weight: 800, size: 52, x: 540, y: 410, anchor: "middle", fill: "#FFFFFF", ls: 0.1 }));
  }
  els.push(aiMark(S.trim, o.markCorner || "br", 48));
  return els;
}

/** 生成一件成品的完整图层文档 */
export function buildDoc(row, ctx = {}) {
  const id = row.piece;
  const spec = SPECS[id] || SPECS.post;
  const builders = { posterA, posterB, menu: menuSheet };
  const elements = (builders[id] || post)(row, ctx);
  return {
    format: "txj-studio-layers/1",
    id,
    kind: row.kind,
    name: row.meta?.name || id,
    unit: spec.unit,
    trim: spec.trim,
    bleed: spec.bleed,
    safe: spec.safe,
    spec: spec.spec,
    minDpi: spec.minDpi,
    outDpi: spec.outDpi,
    dpiChoices: spec.dpiChoices,
    version: row.version,
    elements: elements.map((e, i) => ({ id: e.id || `${e.layer}-${i}`, ...e })),
  };
}

export const LAYERS = [
  ["bg", "背景"],
  ["image", "AI 图像"],
  ["decor", "装饰"],
  ["text", "文字"],
  ["mark", "AI 标识"],
];

/** 大图浏览的序号（1–9，对应设计稿 20.03–20.11） */
export const VIEW_ORDER = ["posterA", "posterB", "menu", "post1", "post2", "post3", "post4", "post5", "post6"];
export const viewIndex = (piece) => VIEW_ORDER.indexOf(piece) + 1;
