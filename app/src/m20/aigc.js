// AIGC 隐式标识的纯函数（浏览器和 Node 共用，不依赖 pdf-lib）：
//   字段（GB 45438-2025 元数据：Label / ContentProducer / ProduceID / ReservedCode1 / ContentPropagator / PropagateID / ReservedCode2）、
//   XMP 包、PNG iTXt 写入与读取、JPEG APP1 XMP 写入与读取、图片格式与像素尺寸。
// 前端导出（meta.js / exporter.js）和服务端生图任务（server/tasks/t20.mjs）、配图保存（server/routes/r20.mjs）都用这一份。
// 只写本工具自己产出的文件；不提供删除或改写他人标识的功能。

export const TOOL = "陶仙居门店图文工具";
export const XMP_NS = "http://www.tc260.org.cn/ns/AIGC/1.0/";
/** 预置图（设计阶段用 ImageGen 生成、随仓库收录）排版出来的成品 */
export const PRODUCER = "陶仙居门店图文工具（图像：ImageGen 生成；排版：本工具）";
export const DESCRIPTION = "本图含人工智能生成内容（AI 生成）：图像由 ImageGen 生成，文字与版式由陶仙居门店图文工具排版。江景、餐具与菜品外观为示意。";

/** 成品里用了运行时由 SAIG 现场生成的配图时，生成方写模型名（取接口返回值） */
export const producerFor = (gen) => (gen?.model ? `陶仙居门店图文工具（图像：SAIG ${gen.model} 现场生成；排版：本工具）` : PRODUCER);
export const descriptionFor = (gen) =>
  gen?.model
    ? `本图含人工智能生成内容（AI 生成）：图像由 SAIG ${gen.model} 按文字提示词现场生成（未使用照片或顾客信息），文字与版式由陶仙居门店图文工具排版。菜品外观为示意。`
    : DESCRIPTION;

/** 生成内容制作编号：TXJ20-<成品>-v<版本>-<时间>-<随机> */
export function produceId(piece, version, at = new Date()) {
  const p = (n, l = 2) => String(n).padStart(l, "0");
  const t = `${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`;
  const r = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "0");
  return `TXJ20-${piece}-v${version}-${t}-${r}`;
}

/** 成品导出用的 AIGC 字段；gen = 现场生成配图的记录 { id, model }（没有就是预置图） */
export function aigcFields({ piece, version, id, gen }) {
  return {
    Label: "1",
    ContentProducer: producerFor(gen),
    ProduceID: id,
    ReservedCode1: `piece=${piece};v=${version}` + (gen?.id ? `;image=${gen.id}` : ""),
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
const dec = new TextDecoder();
const latin1 = (s) => Uint8Array.from(String(s), (ch) => ch.charCodeAt(0) & 0xff);
const dlatin = (b) => Array.from(b, (c) => String.fromCharCode(c)).join("");
const u8of = (bytes) => (bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));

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

const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
const isPng = (u8) => PNG_SIG.every((v, i) => u8[i] === v);
const isJpeg = (u8) => u8[0] === 0xff && u8[1] === 0xd8;

/** 在 PNG 的 IHDR 之后插入元数据块 */
export function pngWithMeta(bytes, { fields, title, explicit, description = DESCRIPTION }) {
  const u8 = u8of(bytes);
  if (!isPng(u8)) throw new Error("不是 PNG 文件");
  const ihdrEnd = 8 + 12 + new DataView(u8.buffer, u8.byteOffset).getUint32(8);
  const add = [
    iTXt("AIGC", JSON.stringify(fields)),
    iTXt("XML:com.adobe.xmp", xmpPacket({ fields, title, description })),
    iTXt("Title", title, "zh-CN"),
    iTXt("Description", description, "zh-CN"),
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

/** 在 JPEG 的 SOI（及 APP0）之后插入 APP1 XMP 段与一段注释（COM：AIGC 字段 JSON） */
export function jpegWithXmp(bytes, { fields, title, description = DESCRIPTION }) {
  const u8 = u8of(bytes);
  if (!isJpeg(u8)) throw new Error("不是 JPEG 文件");
  const head = latin1("http://ns.adobe.com/xap/1.0/\0");
  const xmp = enc.encode(xmpPacket({ fields, title, description }));
  const seg = (marker, body) => {
    if (body.length + 2 > 0xffff) throw new Error("元数据太长");
    const out = new Uint8Array(4 + body.length);
    out[0] = 0xff;
    out[1] = marker;
    out[2] = (body.length + 2) >> 8;
    out[3] = (body.length + 2) & 0xff;
    out.set(body, 4);
    return out;
  };
  const body = new Uint8Array(head.length + xmp.length);
  body.set(head, 0);
  body.set(xmp, head.length);
  const add = [seg(0xe1, body), seg(0xfe, enc.encode(JSON.stringify(fields)))];
  // 有 APP0（JFIF）时放在它后面，保持 JFIF 在最前
  let at = 2;
  if (u8[2] === 0xff && u8[3] === 0xe0) at = 4 + ((u8[4] << 8) | u8[5]);
  const size = add.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(u8.length + size);
  out.set(u8.subarray(0, at), 0);
  let p = at;
  for (const c of add) {
    out.set(c, p);
    p += c.length;
  }
  out.set(u8.subarray(at), p);
  return out;
}

// 浏览器和 Node 22 都有 DecompressionStream
async function inflate(data) {
  const s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** 读取 PNG 文本块：[{ type, keyword, text }] */
export async function readPngText(bytes) {
  const u8 = u8of(bytes);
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
      const z = data.indexOf(0);
      const keyword = dlatin(data.subarray(0, z));
      const comp = data[z + 1];
      const q = z + 3;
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

/** 读取 JPEG 的 XMP（APP1）与注释（COM） */
export function readJpegMeta(bytes) {
  const u8 = u8of(bytes);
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

/** 图片格式与像素尺寸：{ kind: "png"|"jpeg"|"webp"|"gif", mime, w, h }；认不出返回 null */
export function imageInfo(bytes) {
  const u8 = u8of(bytes);
  if (u8.length < 24) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (isPng(u8) && dlatin(u8.subarray(12, 16)) === "IHDR") return { kind: "png", mime: "image/png", w: dv.getUint32(16), h: dv.getUint32(20) };
  if (isJpeg(u8)) {
    let p = 2;
    while (p + 9 < u8.length) {
      if (u8[p] !== 0xff) return null;
      const m = u8[p + 1];
      if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) {
        p += 2;
        continue;
      }
      const len = (u8[p + 2] << 8) | u8[p + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { kind: "jpeg", mime: "image/jpeg", h: (u8[p + 5] << 8) | u8[p + 6], w: (u8[p + 7] << 8) | u8[p + 8] };
      if (m === 0xda || m === 0xd9) return null;
      p += 2 + len;
    }
    return null;
  }
  if (dlatin(u8.subarray(0, 4)) === "RIFF" && dlatin(u8.subarray(8, 12)) === "WEBP") return { kind: "webp", mime: "image/webp", w: 0, h: 0 };
  if (dlatin(u8.subarray(0, 4)) === "GIF8") return { kind: "gif", mime: "image/gif", w: dv.getUint16(6, true), h: dv.getUint16(8, true) };
  return null;
}

/** 读回一张图片里的 AIGC 隐式标识（PNG iTXt / JPEG XMP），没有返回 null */
export async function readImageAigc(bytes) {
  const u8 = u8of(bytes);
  if (isPng(u8)) {
    const { chunks } = await readPngText(u8);
    return chunks.map((c) => (c.keyword === "AIGC" || c.keyword.startsWith("XML:com.adobe.xmp") ? findAigc(c.text) : null)).find(Boolean) || null;
  }
  if (isJpeg(u8)) return readJpegMeta(u8).aigc;
  return null;
}
