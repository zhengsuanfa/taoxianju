// 图层文档 → SVG。三种用途：
//   预览（文字转曲、图片用相对地址、可叠加出血线 / 裁切线 / 安全区）
//   光栅化（文字转曲、图片内嵌 data URL，画到 canvas 出 PNG 和 PDF 底图）
//   源文件（文字保留为可编辑的 <text>，按图层分组，写入 AI 生成元数据）
import { layoutText, FONT_FAMILY, FONT_FILES } from "./fonts.js";
import { LAYERS } from "./scene.js";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v) => +Number(v).toFixed(3);
let SEQ = 0;

function paint(el) {
  const a = [];
  a.push(`fill="${el.fill && !el.noFill ? el.fill : "none"}"`);
  if (el.stroke) {
    a.push(`stroke="${el.stroke}"`, `stroke-width="${n(el.sw || 1)}"`);
    if (el.cap) a.push(`stroke-linecap="${el.cap}"`);
    a.push(`stroke-linejoin="round"`);
  }
  if (el.op != null && el.op !== 1) a.push(`opacity="${el.op}"`);
  return a.join(" ");
}

/** 图像在文档坐标里的放置：裁切框按比例铺满目标框（多出来的居中裁掉） */
export function imagePlacement(el) {
  const k = Math.max(el.w / el.crop.w, el.h / el.crop.h);
  const vw = el.w / k, vh = el.h / k; // 实际可见的原图像素
  const cx = el.crop.x + (el.crop.w - vw) / 2, cy = el.crop.y + (el.crop.h - vh) / 2;
  return { k, vw, vh, x: el.x - cx * k, y: el.y - cy * k, w: el.srcW * k, h: el.srcH * k };
}

/** 元素的外框（文档坐标）：文字取墨迹框 */
export function elementBox(el) {
  switch (el.type) {
    case "rect":
    case "image":
    case "aimark":
      return [el.x, el.y, el.x + el.w, el.y + el.h];
    case "circle":
      return [el.cx - el.r, el.cy - el.r, el.cx + el.r, el.cy + el.r];
    case "line":
      return [Math.min(el.x1, el.x2), Math.min(el.y1, el.y2), Math.max(el.x1, el.x2), Math.max(el.y1, el.y2)];
    case "text": {
      const L = layoutText(el);
      return L.ink || L.box;
    }
    default:
      return null;
  }
}

function textAsText(el) {
  const fam = el.font === "brush" ? `'${FONT_FAMILY.brush}', '${FONT_FAMILY.sans}', serif` : `'${FONT_FAMILY.sans}', 'PingFang SC', sans-serif`;
  const base = `font-family="${fam}" font-size="${n(el.size)}" font-weight="${el.font === "brush" ? 400 : el.weight || 400}" fill="${el.fill || "#000"}"${el.ls ? ` letter-spacing="${n(el.ls * el.size)}"` : ""}`;
  const key = el.key ? ` data-key="${esc(el.key)}"` : "";
  if (el.vertical) {
    const chars = [...String(el.text).replace(/\s+/g, "")];
    const step = el.size * (1 + (el.ls || 0));
    return `<text${key} ${base} text-anchor="middle">${chars.map((ch, i) => `<tspan x="${n(el.x)}" y="${n(el.y + i * step + el.size * 0.88)}">${esc(ch)}</tspan>`).join("")}</text>`;
  }
  const L = layoutText(el);
  const lines = L.lines.length ? L.lines : String(el.text).split("\n");
  const anchor = el.anchor === "middle" ? "middle" : el.anchor === "end" ? "end" : "start";
  const lh = el.size * (el.lh || 1.3);
  return `<text${key} ${base} text-anchor="${anchor}" xml:space="preserve">${lines
    .map((l, i) => `<tspan x="${n(el.x)}" y="${n(el.y + i * lh)}">${esc(l)}</tspan>`)
    .join("")}</text>`;
}

function textAsPath(el) {
  const L = layoutText(el);
  if (!L.d) return "";
  const key = el.key ? ` data-key="${esc(el.key)}"` : el.priceKey ? ` data-price="${esc(el.priceKey)}"` : el.itemId ? ` data-item="${esc(el.itemId)}"` : "";
  const stroke = el.stroke ? ` stroke="${el.stroke}" stroke-width="${n(el.sw || 1)}" stroke-linejoin="round" paint-order="stroke"` : "";
  return `<path${key} d="${L.d}" fill="${el.fill || "#000"}"${stroke}${el.op != null && el.op !== 1 ? ` opacity="${el.op}"` : ""}><title>${esc(el.label || "文字")}：${esc(el.text)}</title></path>`;
}

/**
 * @param {object} doc 图层文档（scene.buildDoc）
 * @param {object} o
 * @param {"path"|"text"} [o.mode] 文字转曲还是保留真文字
 * @param {Map<string,string>} [o.images] 图片地址 → data URL（光栅化和源文件用）
 * @param {string[]} [o.layers] 只输出这些图层
 * @param {{w:number,h:number}} [o.px] 输出像素尺寸（光栅化用）
 * @param {{bleed?:boolean,trim?:boolean,safe?:boolean,marks?:Array}} [o.guides] 预览参考线
 * @param {boolean} [o.withBleed=true] 画布是否包含出血区
 * @param {string} [o.metadata] 写进 <metadata> 的 XML 片段
 * @param {boolean} [o.source] 源文件模式：图层分组、字体声明
 */
export function toSVG(doc, o = {}) {
  const mode = o.mode || "path";
  const P = "s" + (++SEQ).toString(36) + "-";
  const b = o.withBleed === false ? 0 : doc.bleed;
  const W = doc.trim.w, H = doc.trim.h;
  const vb = [-b, -b, W + 2 * b, H + 2 * b];
  const defs = [];
  const groups = [];
  const want = o.layers ? new Set(o.layers) : null;
  const href = (src) => (o.images && o.images.get(src)) || src;
  const unit = doc.unit === "mm" ? 1 : 4; // 参考线线宽基准

  for (const [layer, label] of LAYERS) {
    if (want && !want.has(layer)) continue;
    const out = [];
    for (const el of doc.elements) {
      if (el.layer !== layer) continue;
      if (el.hidden) continue;
      switch (el.type) {
        case "rect":
          out.push(`<rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.w)}" height="${n(el.h)}"${el.rx ? ` rx="${n(el.rx)}"` : ""} ${paint(el)}/>`);
          break;
        case "circle":
          out.push(`<circle cx="${n(el.cx)}" cy="${n(el.cy)}" r="${n(el.r)}" ${paint(el)}/>`);
          break;
        case "line":
          out.push(`<line x1="${n(el.x1)}" y1="${n(el.y1)}" x2="${n(el.x2)}" y2="${n(el.y2)}" stroke="${el.stroke}" stroke-width="${n(el.sw || 1)}"${el.op != null ? ` opacity="${el.op}"` : ""} stroke-linecap="round"/>`);
          break;
        case "path":
          out.push(`<path d="${el.d}" ${paint(el)}${el.qr ? ` data-qr="${esc(el.qr)}"` : ""}/>`);
          break;
        case "text":
          out.push(mode === "text" ? textAsText(el) : textAsPath(el));
          break;
        case "image": {
          const pl = imagePlacement(el);
          const cid = P + "c" + el.id;
          defs.push(`<clipPath id="${cid}"><rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.w)}" height="${n(el.h)}"${el.rx ? ` rx="${n(el.rx)}"` : ""}/></clipPath>`);
          let node = `<g clip-path="url(#${cid})"><image href="${esc(href(el.src))}" xlink:href="${esc(href(el.src))}" x="${n(pl.x)}" y="${n(pl.y)}" width="${n(pl.w)}" height="${n(pl.h)}" preserveAspectRatio="none"/></g>`;
          const fade = el.fade || {};
          for (const side of ["l", "r", "t", "b"]) {
            const f = fade[side];
            if (!f) continue;
            const gid = P + "g" + el.id + side, mid = P + "m" + el.id + side;
            const [x1, y1, x2, y2] =
              side === "l" ? [el.x, 0, el.x + f, 0] : side === "r" ? [el.x + el.w, 0, el.x + el.w - f, 0] : side === "t" ? [0, el.y, 0, el.y + f] : [0, el.y + el.h, 0, el.y + el.h - f];
            defs.push(
              `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient>` +
                `<mask id="${mid}" maskUnits="userSpaceOnUse" x="${n(vb[0])}" y="${n(vb[1])}" width="${n(vb[2])}" height="${n(vb[3])}"><rect x="${n(vb[0])}" y="${n(vb[1])}" width="${n(vb[2])}" height="${n(vb[3])}" fill="url(#${gid})"/></mask>`,
            );
            node = `<g mask="url(#${mid})">${node}</g>`;
          }
          if (fade.radial) {
            const gid = P + "g" + el.id + "r", mid = P + "m" + el.id + "r";
            defs.push(
              `<radialGradient id="${gid}" cx="0.5" cy="0.5" r="0.5"><stop offset="${fade.radial}" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>` +
                `<mask id="${mid}" maskUnits="userSpaceOnUse" x="${n(vb[0])}" y="${n(vb[1])}" width="${n(vb[2])}" height="${n(vb[3])}"><rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.w)}" height="${n(el.h)}" fill="url(#${gid})"/></mask>`,
            );
            node = `<g mask="url(#${mid})">${node}</g>`;
          }
          out.push(`<g data-image="${esc(el.id)}" data-source="${esc(el.source)}" data-ai="true"><title>${esc(el.label || "AI 图像")}（AI 生成 · ${esc(el.source)}）</title>${node}</g>`);
          break;
        }
        case "aimark": {
          const t = { type: "text", text: el.text, font: "sans", weight: 800, size: el.fs, x: el.x + el.w / 2, y: el.y + el.h / 2 + el.fs * 0.36, anchor: "middle", fill: el.color, ls: 0.02 };
          out.push(
            `<g id="ai-mark" data-aigc="explicit" data-corner="${el.corner}"><title>AI 生成标识（显式标识）</title>` +
              `<rect x="${n(el.x)}" y="${n(el.y)}" width="${n(el.w)}" height="${n(el.h)}" rx="${n(el.h / 2)}" fill="${el.fill}" stroke="#FFFFFF" stroke-width="${n(el.fs * 0.06)}"/>` +
              (mode === "text" ? textAsText(t) : textAsPath(t)) +
              `</g>`,
          );
          break;
        }
      }
    }
    if (!out.length) continue;
    groups.push(o.source ? `<g id="layer-${layer}" inkscape:groupmode="layer" inkscape:label="${label}">${out.join("")}</g>` : `<g data-layer="${layer}">${out.join("")}</g>`);
  }

  // 预览参考线：出血区（浅红）、裁切线、安全区、问题元素
  const g = o.guides;
  if (g) {
    const sw = 0.5 * unit;
    const parts = [];
    if (g.bleed && b > 0) {
      parts.push(
        `<path fill-rule="evenodd" fill="#E5483B" opacity="0.18" d="M${-b},${-b}h${W + 2 * b}v${H + 2 * b}h${-(W + 2 * b)}Z M0,0v${H}h${W}v${-H}Z"/>`,
        `<rect x="${-b}" y="${-b}" width="${W + 2 * b}" height="${H + 2 * b}" fill="none" stroke="#E5483B" stroke-width="${sw}" stroke-dasharray="${2 * unit} ${1.2 * unit}"/>`,
      );
    }
    if (g.trim) parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#111" stroke-width="${sw}"/>`);
    if (g.safe) parts.push(`<rect x="${doc.safe}" y="${doc.safe}" width="${W - 2 * doc.safe}" height="${H - 2 * doc.safe}" fill="none" stroke="#1354D6" stroke-width="${sw}" stroke-dasharray="${3 * unit} ${2 * unit}"/>`);
    for (const m of g.marks || []) {
      const [x0, y0, x1, y1] = m.box;
      parts.push(`<rect x="${n(x0)}" y="${n(y0)}" width="${n(x1 - x0)}" height="${n(y1 - y0)}" fill="${m.fill || "none"}" fill-opacity="0.12" stroke="${m.color || "#E5483B"}" stroke-width="${sw * 1.6}"/>`);
    }
    if (parts.length) groups.push(o.source ? `<g id="layer-guides" inkscape:groupmode="layer" inkscape:label="参考线（不印刷）" style="display:none">${parts.join("")}</g>` : `<g data-layer="guides" pointer-events="none">${parts.join("")}</g>`);
  }

  const unitLabel = doc.unit === "mm" ? "mm" : "px";
  const size = o.px ? `width="${o.px.w}" height="${o.px.h}"` : o.source ? `width="${n(vb[2])}${unitLabel}" height="${n(vb[3])}${unitLabel}"` : `width="100%" height="100%"`;
  const style = o.source
    ? `<style>@font-face{font-family:'${FONT_FAMILY.brush}';src:local('${FONT_FAMILY.brush}'),local('MaShanZheng-Regular'),url('fonts/${FONT_FILES.brush}')}@font-face{font-family:'${FONT_FAMILY.sans}';src:local('${FONT_FAMILY.sans}'),url('fonts/${FONT_FILES.sans}');font-weight:100 900}</style>`
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" ` +
    `viewBox="${vb.map(n).join(" ")}" ${size} preserveAspectRatio="xMidYMid meet">` +
    (o.title ? `<title>${esc(o.title)}</title>` : "") +
    (o.desc ? `<desc>${esc(o.desc)}</desc>` : "") +
    (o.metadata ? `<metadata>${o.metadata}</metadata>` : "") +
    style +
    (defs.length ? `<defs>${defs.join("")}</defs>` : "") +
    groups.join("") +
    `</svg>`
  );
}

/* ---------- 图片内嵌与光栅化 ---------- */
const dataCache = new Map();
/** 读取文档里所有图片为 data URL（离线也能用：图片来自本站静态文件） */
export async function embedImages(doc) {
  const map = new Map();
  for (const el of doc.elements) {
    if (el.type !== "image" || map.has(el.src)) continue;
    if (!dataCache.has(el.src))
      dataCache.set(
        el.src,
        fetch(el.src)
          .then((r) => {
            if (!r.ok) throw new Error("图片读取失败：" + el.src);
            return r.blob();
          })
          .then(
            (blob) =>
              new Promise((res, rej) => {
                const fr = new FileReader();
                fr.onload = () => res(fr.result);
                fr.onerror = () => rej(fr.error);
                fr.readAsDataURL(blob);
              }),
          )
          .catch((e) => {
            dataCache.delete(el.src);
            throw e;
          }),
      );
    map.set(el.src, await dataCache.get(el.src));
  }
  return map;
}

/** SVG 文本 → canvas（按目标像素尺寸重新栅格化，矢量保持锐利） */
export async function rasterize(svgText, w, h, bg = "#FFFFFF") {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    const im = new Image();
    im.decoding = "async";
    im.src = url;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (bg) {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
    }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(im, 0, 0, w, h);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const canvasBlob = (c, type = "image/png", q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("画布导出失败（图片太大或内存不足）"))), type, q));
