// 字体与文字转曲：用 fontkit 读取两款开源字体（SIL OFL 1.1），把每段文字排成矢量路径。
//   brush：马善政毛笔楷书 Ma Shan Zheng（标题、店名）
//   sans ：思源黑体 Noto Sans SC 可变字重（正文、价格、AI 标识），按需要的字重插值出轮廓
// 预览、PNG、PDF 印刷稿都用同一份路径（所见即所得，印刷稿里文字已转曲，印厂不缺字体）；
// SVG 源文件里另外保留真文字 <text>，方便设计师在 Illustrator / Inkscape 里继续改。
import fontkit from "@pdf-lib/fontkit";
import brushUrl from "./fonts/MaShanZheng.ttf?url";
import sansUrl from "./fonts/NotoSansSC-VF.ttf?url";

export const FONT_FAMILY = { brush: "Ma Shan Zheng", sans: "Noto Sans SC" };
export const FONT_FILES = { brush: "MaShanZheng.ttf", sans: "NotoSansSC-VF.ttf" };
export const FONT_URLS = { brush: brushUrl, sans: sansUrl };

const G = (globalThis.__txj20fonts ||= { brush: null, sans: null, inst: new Map(), loading: null, cache: new Map() });

async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("字体文件读取失败（" + r.status + "）");
  return new Uint8Array(await r.arrayBuffer());
}

/** 加载字体（只加载一次）；失败后可以重试 */
export function loadFonts() {
  if (G.sans && G.brush) return Promise.resolve(G);
  if (!G.loading)
    G.loading = Promise.all([fetchBytes(brushUrl), fetchBytes(sansUrl)])
      .then(([a, b]) => {
        G.brush = fontkit.create(a);
        G.sans = fontkit.create(b);
        return G;
      })
      .catch((e) => {
        G.loading = null;
        throw e;
      });
  return G.loading;
}
export const fontsReady = () => Boolean(G.sans && G.brush);

/** 字体原始字节（打包源文件时附带字体用） */
export async function fontBytes(which) {
  return fetchBytes(FONT_URLS[which]);
}

function sansAt(weight = 400) {
  const w = Math.max(100, Math.min(900, Math.round(weight / 50) * 50));
  if (!G.inst.has(w)) G.inst.set(w, G.sans.getVariation({ wght: w }));
  return G.inst.get(w);
}

/** 取一个字的字形；毛笔字体缺字时退回黑体粗体 */
// 毛笔字体的逗号、句号等画在字框正中，标题里显得空；按半角宽度排，墨迹靠左
const HALF = new Set([..."，。、：；"]);
function glyphOf(ch, family, weight) {
  const cp = ch.codePointAt(0);
  if (family === "brush" && G.brush.hasGlyphForCodePoint(cp)) {
    const g = G.brush.glyphForCodePoint(cp), upm = G.brush.unitsPerEm;
    if (HALF.has(ch)) {
      const cb = g.path.cbox;
      return { g, upm, fb: false, adv: upm * 0.5, dx: upm * 0.06 - cb.minX };
    }
    return { g, upm, fb: false, adv: g.advanceWidth, dx: 0 };
  }
  const f = sansAt(family === "brush" ? 700 : weight);
  const g = f.glyphForCodePoint(cp);
  return { g, upm: f.unitsPerEm, fb: family === "brush", adv: g.advanceWidth, dx: 0 };
}

const NO_START = new Set([..."，。、；：！？）」』》〉,.;:!?)%…·"]);
const fmt = (n) => {
  const v = Math.round(n * 100) / 100;
  return Object.is(v, -0) ? "0" : String(v);
};

/** 每个字的宽度（文档单位） */
function advances(chars, family, weight, size) {
  return chars.map((ch) => {
    const { adv, upm } = glyphOf(ch, family, weight);
    return (adv / upm) * size;
  });
}

/** 按最大宽度折行（逐字折行，标点不放行首） */
function wrap(line, family, weight, size, ls, maxW) {
  if (!maxW) return [line];
  const chars = [...line];
  const adv = advances(chars, family, weight, size);
  const out = [];
  let cur = [], w = 0;
  chars.forEach((ch, i) => {
    const add = adv[i] + (cur.length ? ls * size : 0);
    if (cur.length && w + add > maxW && !NO_START.has(ch)) {
      out.push(cur.join(""));
      cur = [ch];
      w = adv[i];
    } else {
      cur.push(ch);
      w += add;
    }
  });
  if (cur.length) out.push(cur.join(""));
  return out;
}

function pushGlyph(out, g, ox, oy, s) {
  for (const c of g.path.commands) {
    const a = c.args;
    switch (c.command) {
      case "moveTo":
        out.push("M" + fmt(ox + a[0] * s) + " " + fmt(oy - a[1] * s));
        break;
      case "lineTo":
        out.push("L" + fmt(ox + a[0] * s) + " " + fmt(oy - a[1] * s));
        break;
      case "quadraticCurveTo":
        out.push("Q" + fmt(ox + a[0] * s) + " " + fmt(oy - a[1] * s) + " " + fmt(ox + a[2] * s) + " " + fmt(oy - a[3] * s));
        break;
      case "bezierCurveTo":
        out.push("C" + fmt(ox + a[0] * s) + " " + fmt(oy - a[1] * s) + " " + fmt(ox + a[2] * s) + " " + fmt(oy - a[3] * s) + " " + fmt(ox + a[4] * s) + " " + fmt(oy - a[5] * s));
        break;
      case "closePath":
        out.push("Z");
        break;
    }
  }
}

/**
 * 排一段文字。el: { text, font: "brush"|"sans", weight, size, x, y, anchor, ls, lh, vertical, maxW }
 * 坐标是文档单位（印刷品毫米、图文像素），y 是第一行的基线（竖排时是第一个字的顶）。
 * 返回 { d, ink: [x0,y0,x1,y1], box: [x0,y0,x1,y1], lines: [文字], fallback }
 */
export function layoutText(el) {
  if (!fontsReady()) return { d: "", ink: null, box: null, lines: [], fallback: false };
  const family = el.font || "sans";
  const weight = el.weight || (family === "brush" ? 400 : 400);
  const size = el.size;
  const ls = el.ls || 0;
  const lh = el.lh || 1.3;
  const key = JSON.stringify([el.text, family, weight, size, ls, lh, el.x, el.y, el.anchor, el.vertical, el.maxW]);
  const hit = G.cache.get(key);
  if (hit) return hit;
  const parts = [];
  let ink = null, box = null, fallback = false;
  const grow = (b, x0, y0, x1, y1) => (b ? [Math.min(b[0], x0), Math.min(b[1], y0), Math.max(b[2], x1), Math.max(b[3], y1)] : [x0, y0, x1, y1]);
  const text = String(el.text ?? "");
  let lines = [];
  if (el.vertical) {
    const chars = [...text.replace(/\s+/g, "")];
    lines = [chars.join("")];
    const step = size * (1 + ls);
    chars.forEach((ch, i) => {
      const { g, upm, fb, adv: a } = glyphOf(ch, family, weight);
      fallback ||= fb;
      const s = size / upm;
      const adv = a * s;
      const ox = el.x - adv / 2;
      const oy = el.y + i * step + size * 0.88;
      pushGlyph(parts, g, ox, oy, s);
      const cb = g.path.cbox;
      if (cb && isFinite(cb.minX)) ink = grow(ink, ox + cb.minX * s, oy - cb.maxY * s, ox + cb.maxX * s, oy - cb.minY * s);
      box = grow(box, ox, el.y + i * step, ox + adv, el.y + i * step + size);
    });
  } else {
    lines = String(text)
      .split("\n")
      .flatMap((l) => wrap(l, family, weight, size, ls, el.maxW));
    lines.forEach((line, li) => {
      const chars = [...line];
      const adv = advances(chars, family, weight, size);
      const width = adv.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * ls * size;
      let x = el.anchor === "middle" ? el.x - width / 2 : el.anchor === "end" ? el.x - width : el.x;
      const base = el.y + li * size * lh;
      box = grow(box, x, base - size * 0.88, x + width, base + size * 0.12);
      chars.forEach((ch, i) => {
        const { g, upm, fb, dx } = glyphOf(ch, family, weight);
        fallback ||= fb;
        const s = size / upm;
        const gx = x + dx * s;
        pushGlyph(parts, g, gx, base, s);
        const cb = g.path.cbox;
        if (cb && isFinite(cb.minX) && cb.maxX > cb.minX) ink = grow(ink, gx + cb.minX * s, base - cb.maxY * s, gx + cb.maxX * s, base - cb.minY * s);
        x += adv[i] + ls * size;
      });
    });
  }
  const out = { d: parts.join(""), ink, box, lines, fallback };
  if (G.cache.size > 3000) G.cache.clear();
  G.cache.set(key, out);
  return out;
}

/** 一段文字的排版宽度（不含末尾字距） */
export function measure(text, family = "sans", weight = 400, size = 1, ls = 0) {
  if (!fontsReady()) return [...String(text)].length * size;
  const chars = [...String(text)];
  return advances(chars, family, weight, size).reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * ls * size;
}

/** 文字实际墨迹高度与字号之比（AI 标识「字高 ≥ 最短边 5%」用） */
export function inkRatio(text, family = "sans", weight = 700) {
  if (!fontsReady()) return 0.88;
  let top = -Infinity, bottom = Infinity;
  for (const ch of String(text).replace(/\s/g, "")) {
    const { g, upm } = glyphOf(ch, family, weight);
    const cb = g.path.cbox;
    if (!cb || !isFinite(cb.maxY)) continue;
    top = Math.max(top, cb.maxY / upm);
    bottom = Math.min(bottom, cb.minY / upm);
  }
  return isFinite(top) ? top - bottom : 0.88;
}
