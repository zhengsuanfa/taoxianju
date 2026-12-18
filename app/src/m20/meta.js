// 隐式标识（文件元数据）：按 GB 45438-2025《网络安全技术 人工智能生成合成内容标识方法》的元数据字段
//   AIGC = { Label, ContentProducer, ProduceID, ReservedCode1, ContentPropagator, PropagateID, ReservedCode2 }
// 写入：PNG → iTXt 块（AIGC、XML:com.adobe.xmp、Description）；PDF → 文档信息 Subject / Keywords / AIGC 与 XMP；
//       SVG → <metadata>（RDF / XMP）。读取：PNG（tEXt / iTXt / zTXt）、PDF、JPEG（APP1 XMP / COM）、SVG。
// 只读、只写本工具自己导出的文件；不提供删除或改写他人标识的功能。

export const PRODUCER = "陶仙居门店图文工具（图像：ImageGen 生成；排版：本工具）";
export const TOOL = "陶仙居门店图文工具";
export const XMP_NS = "http://www.tc260.org.cn/ns/AIGC/1.0/";

/** 生成内容制作编号：TXJ20-<成品>-v<版本>-<时间>-<随机> */
export function produceId(piece, version, at = new Date()) {
  const p = (n, l = 2) => String(n).padStart(l, "0");
  const t = `${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`;
  const r = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TXJ20-${piece}-v${version}-${t}-${r}`;
}

export function aigcFields({ piece, version, id }) {
  return {
    Label: "1",
    ContentProducer: PRODUCER,
    ProduceID: id,
    ReservedCode1: `piece=${piece};v=${version}`,
    ContentPropagator: "",
    PropagateID: "",
    ReservedCode2: "",
  };
}

const xesc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** RDF 主体（SVG 的 <metadata> 和 XMP 包共用） */
export function rdf({ fields, title, description, keywords = [], created = new Date(), pdf = false }) {
  return (
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"` +
    ` xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:TC260="${XMP_NS}" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">` +
    `<TC260:AIGC>${xesc(JSON.stringify(fields))}</TC260:AIGC>` +
    `<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>` +
    `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xesc(title)}</rdf:li></rdf:Alt></dc:title>` +
    `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xesc(description)}</rdf:li></rdf:Alt></dc:description>` +
    `<dc:creator><rdf:Seq><rdf:li>陶仙居鱼籽炸酱面</rdf:li></rdf:Seq></dc:creator>` +
    `<xmp:CreatorTool>${xesc(TOOL)}</xmp:CreatorTool>` +
    `<xmp:CreateDate>${created.toISOString()}</xmp:CreateDate>` +
    (pdf ? `<pdf:Keywords>${xesc(keywords.join(" "))}</pdf:Keywords><pdf:Producer>${xesc(TOOL)} · pdf-lib</pdf:Producer>` : "") +
    `</rdf:Description></rdf:RDF>`
  );
}

export function xmpPacket(o) {
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">${rdf(o)}</x:xmpmeta><?xpacket end="w"?>`;
}

export const DESCRIPTION = "本图含人工智能生成内容（AI 生成）：图像由 ImageGen 生成，文字与版式由陶仙居门店图文工具排版。江景、餐具与菜品外观为示意。";

/* ---------- CRC32 / PNG ---------- */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const enc = new TextEncoder();
const latin1 = (s) => Uint8Array.from(String(s), (ch) => ch.charCodeAt(0) & 0xff);

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(latin1(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** iTXt：关键字 \0 压缩标志 压缩方式 语言 \0 译名 \0 UTF-8 文字 */
function iTXt(keyword, text, lang = "") {
  const k = latin1(keyword), l = latin1(lang), v = enc.encode(text);
  const data = new Uint8Array(k.length + 3 + l.length + 2 + v.length);
  let p = 0;
  data.set(k, p);
  p += k.length;
  data[p++] = 0;
  data[p++] = 0; // 不压缩
  data[p++] = 0;
  data.set(l, p);
  p += l.length;
  data[p++] = 0;
  data[p++] = 0; // 译名为空
  data.set(v, p);
  return chunk("iTXt", data);
}
function tEXt(keyword, text) {
  const k = latin1(keyword), v = latin1(text);
  const data = new Uint8Array(k.length + 1 + v.length);
  data.set(k, 0);
  data.set(v, k.length + 1);
  return chunk("tEXt", data);
}

/** 在 PNG 的 IHDR 之后插入元数据块 */
export function pngWithMeta(bytes, { fields, title, explicit }) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((v, i) => u8[i] === v)) throw new Error("不是 PNG 文件");
  const ihdrEnd = 8 + 12 + new DataView(u8.buffer, u8.byteOffset).getUint32(8);
  const add = [
    iTXt("AIGC", JSON.stringify(fields)),
    iTXt("XML:com.adobe.xmp", xmpPacket({ fields, title, description: DESCRIPTION })),
    iTXt("Title", title, "zh-CN"),
    iTXt("Description", DESCRIPTION, "zh-CN"),
    iTXt("AIGC-Explicit", explicit || "画面右下角「AI 生成」", "zh-CN"),
    tEXt("Software", "TXJ studio (pdf-lib, canvas)"),
  ];
  const size = add.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(u8.length + size);
  out.set(u8.subarray(0, ihdrEnd), 0);
  let p = ihdrEnd;
  for (const c of add) {
    out.set(c, p);
    p += c.length;
  }
  out.set(u8.subarray(ihdrEnd), p);
  return out;
}

// 浏览器和 Node 22 都有 DecompressionStream
async function inflate(data) {
  const s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const dec = new TextDecoder();
const dlatin = (b) => Array.from(b, (c) => String.fromCharCode(c)).join("");

/** 读取 PNG 文本块：[{ type, keyword, text }] */
export async function readPngText(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = [];
  let p = 8;
  let size = null;
  while (p + 12 <= u8.length) {
    const len = dv.getUint32(p);
    const type = dlatin(u8.subarray(p + 4, p + 8));
    const data = u8.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") size = { w: dv.getUint32(p + 8), h: dv.getUint32(p + 12) };
    if (type === "tEXt") {
      const z = data.indexOf(0);
      out.push({ type, keyword: dlatin(data.subarray(0, z)), text: dlatin(data.subarray(z + 1)) });
    } else if (type === "zTXt") {
      const z = data.indexOf(0);
      out.push({ type, keyword: dlatin(data.subarray(0, z)), text: dlatin(await inflate(data.subarray(z + 2))) });
    } else if (type === "iTXt") {
      let z = data.indexOf(0);
      const keyword = dlatin(data.subarray(0, z));
      const comp = data[z + 1];
      let q = z + 3;
      const z2 = data.indexOf(0, q);
      const z3 = data.indexOf(0, z2 + 1);
      let body = data.subarray(z3 + 1);
      if (comp) body = await inflate(body);
      out.push({ type, keyword, lang: dlatin(data.subarray(q, z2)), text: dec.decode(body) });
    }
    if (type === "IEND") break;
    p += 12 + len;
  }
  return { chunks: out, size };
}

/** 从任意文本里找 AIGC 字段（JSON 或 XMP 里的 TC260:AIGC） */
export function findAigc(text) {
  const s = String(text || "");
  const m = /<TC260:AIGC>([\s\S]*?)<\/TC260:AIGC>/.exec(s);
  const raw = m ? m[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : s;
  try {
    const j = JSON.parse(raw.trim());
    if (j && typeof j === "object" && "Label" in j) return j;
  } catch {}
  const k = /\{[^{}]*"Label"[^{}]*\}/.exec(raw);
  if (k) {
    try {
      return JSON.parse(k[0]);
    } catch {}
  }
  return null;
}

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

/** 读取 JPEG 的 XMP（APP1）与注释（COM） */
export function readJpegMeta(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const out = { xmp: "", comments: [] };
  let p = 2;
  while (p + 4 < u8.length && u8[p] === 0xff) {
    const marker = u8[p + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const len = (u8[p + 2] << 8) | u8[p + 3];
    const data = u8.subarray(p + 4, p + 2 + len);
    if (marker === 0xe1) {
      const head = dlatin(data.subarray(0, 29));
      if (head.startsWith("http://ns.adobe.com/xap/1.0/")) out.xmp = dec.decode(data.subarray(29));
    } else if (marker === 0xfe) out.comments.push(dec.decode(data));
    p += 2 + len;
  }
  out.aigc = findAigc(out.xmp) || out.comments.map(findAigc).find(Boolean) || null;
  return out;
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
