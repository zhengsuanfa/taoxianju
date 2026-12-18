// 印刷稿 PDF（pdf-lib，在浏览器里生成，离线可用）：
//   页面 = 成品 + 四边 3 mm 出血（带裁切标记版另加 12 mm 版边），设 MediaBox / BleedBox / TrimBox；
//   底图层（背景、AI 图像）按所选 dpi 栅格化为 JPEG 铺满出血区；
//   装饰、文字、价格、AI 标识用矢量路径叠在上面（文字已转曲）；
//   带裁切标记版：四角裁切线画在出血线以外的版边，底部版边印文件信息；
//   文档信息与 XMP 写入 AI 生成说明（隐式标识）。
import { toSVG, embedImages, rasterize, canvasBlob } from "./svg.js";
import { layoutText } from "./fonts.js";
import { aigcFields, xmpPacket, DESCRIPTION, TOOL, PRODUCER } from "./meta.js";

const MM = 72 / 25.4;
const SLUG = 12;

function hex(c) {
  const s = String(c || "#000").replace("#", "");
  const v = s.length === 3 ? s.split("").map((x) => x + x).join("") : s;
  return [parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255];
}

/** 矢量元素 → [{ d, fill, stroke, sw, op, cap }] */
function vectorOps(el) {
  const f = (v) => +Number(v).toFixed(3);
  const rectD = (x, y, w, h, r = 0) => {
    if (!r) return `M${f(x)},${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
    r = Math.min(r, w / 2, h / 2);
    return `M${f(x + r)},${f(y)}H${f(x + w - r)}A${f(r)},${f(r)} 0 0 1 ${f(x + w)},${f(y + r)}V${f(y + h - r)}A${f(r)},${f(r)} 0 0 1 ${f(x + w - r)},${f(y + h)}H${f(x + r)}A${f(r)},${f(r)} 0 0 1 ${f(x)},${f(y + h - r)}V${f(y + r)}A${f(r)},${f(r)} 0 0 1 ${f(x + r)},${f(y)}Z`;
  };
  const circleD = (cx, cy, r) => `M${f(cx - r)},${f(cy)}A${f(r)},${f(r)} 0 1 0 ${f(cx + r)},${f(cy)}A${f(r)},${f(r)} 0 1 0 ${f(cx - r)},${f(cy)}Z`;
  const base = { fill: el.fill, stroke: el.stroke, sw: el.sw, op: el.op, cap: el.cap };
  switch (el.type) {
    case "rect":
      return [{ ...base, d: rectD(el.x, el.y, el.w, el.h, el.rx) }];
    case "circle":
      return [{ ...base, d: circleD(el.cx, el.cy, el.r) }];
    case "line":
      return [{ stroke: el.stroke, sw: el.sw, op: el.op, cap: "round", d: `M${f(el.x1)},${f(el.y1)}L${f(el.x2)},${f(el.y2)}` }];
    case "path":
      return [{ ...base, d: el.d }];
    case "text": {
      const L = layoutText(el);
      return L.d ? [{ d: L.d, fill: el.fill || "#000", stroke: el.stroke, sw: el.sw, op: el.op }] : [];
    }
    case "aimark": {
      const t = layoutText({ type: "text", text: el.text, font: "sans", weight: 800, size: el.fs, x: el.x + el.w / 2, y: el.y + el.h / 2 + el.fs * 0.36, anchor: "middle", ls: 0.02 });
      return [
        { d: rectD(el.x, el.y, el.w, el.h, el.h / 2), fill: el.fill, stroke: "#FFFFFF", sw: el.fs * 0.06 },
        { d: t.d, fill: el.color },
      ];
    }
    default:
      return [];
  }
}

/**
 * @param {object} doc 图层文档（毫米）
 * @param {{ dpi:number, marks?:boolean, id:string, title:string, version:number, onStep?:(s:string)=>void }} o
 * @returns {Promise<Uint8Array>}
 */
export async function buildPrintPdf(doc, o) {
  const { PDFDocument, rgb, PDFName, PDFHexString, LineCapStyle } = await import("pdf-lib");
  const step = o.onStep || (() => {});
  const W = doc.trim.w, H = doc.trim.h, B = doc.bleed;
  const slug = o.marks ? SLUG : 0;
  const pageW = (W + 2 * B + 2 * slug) * MM, pageH = (H + 2 * B + 2 * slug) * MM;

  // 1 底图：背景 + AI 图像，按 dpi 栅格化（铺满出血区）
  step(`栅格化底图 ${o.dpi} dpi`);
  const images = await embedImages(doc);
  const pxW = Math.round(((W + 2 * B) / 25.4) * o.dpi), pxH = Math.round(((H + 2 * B) / 25.4) * o.dpi);
  const svg = toSVG(doc, { mode: "path", images, layers: ["bg", "image"], px: { w: pxW, h: pxH } });
  const canvas = await rasterize(svg, pxW, pxH);
  const jpg = new Uint8Array(await (await canvasBlob(canvas, "image/jpeg", 0.92)).arrayBuffer());
  canvas.width = canvas.height = 1; // 及早释放大画布

  step("排矢量文字与标识");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([pageW, pageH]);
  const img = await pdf.embedJpg(jpg);
  page.drawImage(img, { x: slug * MM, y: slug * MM, width: (W + 2 * B) * MM, height: (H + 2 * B) * MM });

  // 2 矢量层：装饰、文字、AI 标识（坐标原点在成品左上角，y 向下）
  const ox = (slug + B) * MM, oy = pageH - (slug + B) * MM;
  for (const el of doc.elements) {
    if (!["decor", "text", "mark"].includes(el.layer) || el.hidden) continue;
    for (const op of vectorOps(el)) {
      if (!op.d) continue;
      const opt = { x: ox, y: oy, scale: MM };
      if (op.fill && op.fill !== "none") {
        opt.color = rgb(...hex(op.fill));
        if (op.op != null) opt.opacity = op.op;
      }
      if (op.stroke) {
        opt.borderColor = rgb(...hex(op.stroke));
        opt.borderWidth = op.sw || 0.3;
        if (op.op != null) opt.borderOpacity = op.op;
        if (op.cap === "round" && LineCapStyle) opt.borderLineCap = LineCapStyle.Round;
      }
      if (!opt.color && !opt.borderColor) continue;
      page.drawSvgPath(op.d, opt);
    }
  }

  // 3 页面框
  page.setMediaBox(0, 0, pageW, pageH);
  page.setBleedBox(slug * MM, slug * MM, (W + 2 * B) * MM, (H + 2 * B) * MM);
  page.setTrimBox((slug + B) * MM, (slug + B) * MM, W * MM, H * MM);
  page.setArtBox((slug + B) * MM, (slug + B) * MM, W * MM, H * MM);

  // 4 裁切标记与版边信息（在出血线以外）
  if (o.marks) {
    const k = rgb(0, 0, 0);
    const t = 0.25;
    const x0 = (slug + B) * MM, x1 = (slug + B + W) * MM, y0 = (slug + B) * MM, y1 = (slug + B + H) * MM;
    const a = (B + 1) * MM, z = (slug - 1) * MM; // 从出血线外 1 mm 画到版边
    const L = (sx, sy, ex, ey) => page.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: t, color: k });
    for (const x of [x0, x1]) {
      L(x, y0 - a, x, y0 - z);
      L(x, y1 + a, x, y1 + z);
    }
    for (const y of [y0, y1]) {
      L(x0 - a, y, x0 - z, y);
      L(x1 + a, y, x1 + z, y);
    }
    // 中线对位标记
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = 2.2 * MM;
    for (const [px, py] of [
      [cx, (slug / 2) * MM],
      [cx, pageH - (slug / 2) * MM],
      [(slug / 2) * MM, cy],
      [pageW - (slug / 2) * MM, cy],
    ]) {
      page.drawCircle({ x: px, y: py, size: r, borderColor: k, borderWidth: t });
      L(px - r * 1.6, py, px + r * 1.6, py);
      L(px, py - r * 1.6, px, py + r * 1.6);
    }
    const info = `陶仙居 · ${o.title} ｜ 成品 ${W}×${H} mm ｜ 出血 ${B} mm ｜ 含出血 ${W + 2 * B}×${H + 2 * B} mm ｜ 底图 ${o.dpi} dpi，文字已转曲 ｜ RGB，请印厂转 CMYK 并出样 ｜ 第 ${o.version} 版 ｜ ${new Date().toLocaleDateString("zh-CN")} ｜ 含 AI 生成图像`;
    const tl = layoutText({ type: "text", text: info, font: "sans", weight: 400, size: 2.6, x: 0, y: 0 });
    if (tl.d) page.drawSvgPath(tl.d, { x: (slug + B + 6) * MM, y: (slug - 3.2) * MM, scale: MM, color: k });
    const id2 = layoutText({ type: "text", text: `ProduceID ${o.id}`, font: "sans", weight: 400, size: 2.4, x: 0, y: 0, anchor: "end" });
    if (id2.d) page.drawSvgPath(id2.d, { x: (slug + B + W - 6) * MM, y: pageH - (slug - 5.6) * MM, scale: MM, color: k });
  }

  // 5 隐式标识：文档信息 + XMP
  step("写入 AI 生成标识（文档信息与 XMP）");
  const fields = aigcFields({ piece: doc.id, version: o.version, id: o.id });
  const keywords = ["AIGC", "AI生成", "Label=1", `ProduceID=${o.id}`, `ContentProducer=${PRODUCER}`, "陶仙居", "印刷稿", `Trim=${W}x${H}mm`, `Bleed=${B}mm`];
  pdf.setTitle(`陶仙居 ${o.title} 印刷稿${o.marks ? "（带裁切标记）" : ""}`);
  pdf.setAuthor("陶仙居鱼籽炸酱面");
  pdf.setSubject(`AI 生成内容标识：AIGC Label=1。${DESCRIPTION} ProduceID=${o.id}`);
  pdf.setKeywords(keywords);
  pdf.setCreator(TOOL);
  pdf.setProducer(`${TOOL} · pdf-lib`);
  const now = new Date();
  pdf.setCreationDate(now);
  pdf.setModificationDate(now);
  try {
    pdf.getInfoDict().set(PDFName.of("AIGC"), PDFHexString.fromText(JSON.stringify(fields)));
  } catch {}
  const xmp = xmpPacket({ fields, title: `陶仙居 ${o.title} 印刷稿`, description: DESCRIPTION, keywords, created: now, pdf: true });
  const meta = pdf.context.stream(new TextEncoder().encode(xmp), { Type: "Metadata", Subtype: "XML" });
  pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(meta));
  step("保存 PDF");
  return await pdf.save({ useObjectStreams: false });
}
