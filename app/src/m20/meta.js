// 隐式标识（文件元数据）：按 GB 45438-2025《网络安全技术 人工智能生成合成内容标识方法》的元数据字段
//   AIGC = { Label, ContentProducer, ProduceID, ReservedCode1, ContentPropagator, PropagateID, ReservedCode2 }
// 写入：PNG → iTXt 块（AIGC、XML:com.adobe.xmp、Description）；PDF → 文档信息 Subject / Keywords / AIGC 与 XMP；
//       SVG → <metadata>（RDF / XMP）。读取：PNG（tEXt / iTXt / zTXt）、PDF、JPEG（APP1 XMP / COM）、SVG。
// 不依赖 pdf-lib 的部分（字段、XMP、PNG / JPEG 读写）在 aigc.js，服务端生图任务也用它；这里再加 PDF 读取与文件识别。
// 只读、只写本工具自己导出的文件；不提供删除或改写他人标识的功能。
import { readPngText, findAigc, readJpegMeta } from "./aigc.js";
export * from "./aigc.js";

const dec = new TextDecoder();
const dlatin = (b) => Array.from(b, (c) => String.fromCharCode(c)).join("");

/** 读取 PDF 的文档信息、XMP 与页面框 */
export async function readPdfMeta(bytes) {
  const { PDFDocument, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } = await import("pdf-lib");
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const info = { title: pdf.getTitle(), author: pdf.getAuthor(), subject: pdf.getSubject(), keywords: pdf.getKeywords(), producer: pdf.getProducer(), creator: pdf.getCreator() };
  let xmp = "";
  const ref = pdf.catalog.get(PDFName.of("Metadata"));
  const st = ref ? pdf.context.lookup(ref) : null;
  if (st instanceof PDFRawStream) xmp = dec.decode(decodePDFRawStream(st).decode());
  else if (st instanceof PDFStream) xmp = dec.decode(st.getContents());
  let aigcInfo = null;
  try {
    const d = pdf.getInfoDict().lookup(PDFName.of("AIGC"));
    if (d) aigcInfo = d.decodeText ? d.decodeText() : String(d);
  } catch {}
  const pt = 25.4 / 72;
  const pages = pdf.getPages().map((pg) => {
    const box = (b) => ({ w: Math.round(b.width * pt * 10) / 10, h: Math.round(b.height * pt * 10) / 10, x: Math.round(b.x * pt * 10) / 10, y: Math.round(b.y * pt * 10) / 10 });
    return { media: box(pg.getMediaBox()), bleed: box(pg.getBleedBox()), trim: box(pg.getTrimBox()) };
  });
  return { info, xmp, aigcInfo, pages, aigc: findAigc(xmp) || findAigc(aigcInfo) || findAigc(info.subject) };
}

/** 识别文件类型并读出隐式与显式标识 */
export async function inspectFile(bytes, name = "") {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const head = dlatin(u8.subarray(0, 8));
  if (u8[0] === 0x89 && head.slice(1, 4) === "PNG") {
    const { chunks, size } = await readPngText(u8);
    const aigc = chunks.map((c) => (c.keyword === "AIGC" || c.keyword.startsWith("XML:com.adobe.xmp") ? findAigc(c.text) : null)).find(Boolean) || null;
    const explicit = chunks.find((c) => c.keyword === "AIGC-Explicit")?.text || "";
    return { kind: "PNG", name, size, aigc, explicit, entries: chunks.map((c) => [c.type + " · " + c.keyword, c.text.length > 300 ? c.text.slice(0, 300) + "…" : c.text]) };
  }
  if (head.startsWith("%PDF")) {
    const m = await readPdfMeta(u8);
    return {
      kind: "PDF",
      name,
      aigc: m.aigc,
      pages: m.pages,
      explicit: "",
      entries: [
        ["Title", m.info.title || ""],
        ["Subject", m.info.subject || ""],
        ["Keywords", m.info.keywords || ""],
        ["Producer", m.info.producer || ""],
        ["XMP TC260:AIGC", m.aigc ? JSON.stringify(m.aigc) : "（无）"],
        ...m.pages.map((p, i) => [`第 ${i + 1} 页`, `MediaBox ${p.media.w}×${p.media.h} mm · BleedBox ${p.bleed.w}×${p.bleed.h} mm · TrimBox ${p.trim.w}×${p.trim.h} mm`]),
      ],
    };
  }
  if (u8[0] === 0xff && u8[1] === 0xd8) {
    const m = readJpegMeta(u8);
    return { kind: "JPEG", name, aigc: m.aigc, explicit: "", entries: [["XMP", m.xmp ? m.xmp.slice(0, 300) : "（无）"], ...m.comments.map((c) => ["COM", c])] };
  }
  const text = dec.decode(u8.subarray(0, Math.min(u8.length, 4_000_000)));
  if (/<svg[\s>]/.test(text)) {
    const aigc = findAigc(text);
    const explicit = /id="ai-mark"[^>]*data-aigc="explicit"/.test(text) ? "SVG 内有「AI 生成」标识图层（id=ai-mark）" : "";
    const meta = /<metadata>([\s\S]*?)<\/metadata>/.exec(text)?.[1] || "";
    return { kind: "SVG", name, aigc, explicit, entries: [["metadata", meta.slice(0, 300) + (meta.length > 300 ? "…" : "")]] };
  }
  if (/^\s*\{/.test(text)) {
    try {
      const j = JSON.parse(text);
      return { kind: "JSON", name, aigc: j.aigc || null, explicit: j.elements?.some((e) => e.type === "aimark") ? "图层 JSON 含 AI 标识元素" : "", entries: [["format", j.format || ""]] };
    } catch {}
  }
  return { kind: "未知", name, aigc: null, explicit: "", entries: [] };
}

export async function sha256(bytes) {
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}
