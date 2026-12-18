// #20 门店图文：每件成品（2 张 A2 海报、1 张 A3 菜单、6 张小红书图文）的文字图层、价格快照、配文与版本记录。
// 只有本店店主能读写（c.need + 按 c.owner.shopId 过滤）；文字保存前过红线词与个人信息检查。
// 印刷稿、SVG 源文件、PNG 与 ZIP 都在浏览器里生成（离线也能用），这里只记导出记录（ProduceID）方便核对隐式标识。
import { HttpError } from "../app.mjs";
import { col, seeder, uid } from "../store.mjs";
import { registerReset } from "../lib/reset.mjs";
import { scanRedline, scanPII } from "../guard.mjs";
import { publish } from "../bus.mjs";
import { menuSeed } from "../seed/menu.mjs";
import { PIECES, PIECE_IDS, TEXTS, PRICE_KEYS, studioSeed } from "../seed/20-studio.mjs";
import { GEN, VISUALS, OTHERS, RULES } from "../seed/20-sources.mjs";

const SHOP = "txj";
const HISTORY_MAX = 30;

const liveMenu = (shopId) => col("menu").all((m) => m.shopId === shopId);
const seedMenu = () => {
  const m = liveMenu(SHOP);
  return m.length ? m : menuSeed();
};

seeder("studio", () => studioSeed(seedMenu(), SHOP));
seeder("studio_exports", () => []);

// 重置：只恢复陶仙居的图文（文字、价格快照、版本、导出记录）
registerReset("20", () => {
  col("studio").replace((r) => r.shopId === SHOP, studioSeed(seedMenu(), SHOP));
  col("studio_exports").remove((r) => r.shopId === SHOP);
});

/** 当前店主的一件成品；别家店铺的成品一律当作不存在 */
function pieceOf(c, piece) {
  const owner = c.need();
  const row = col("studio").get(`${owner.shopId}:${piece}`);
  if (!row) throw new HttpError(404, "no_piece", "没有这件成品，或不属于当前店铺。");
  return { owner, row };
}

const metaOf = (id) => PIECES.find((p) => p.id === id) || null;
const publicRow = (r) => ({ ...r, meta: metaOf(r.piece) });

/** 收集一件成品里所有会印出来 / 发出去的文字：[[字段, 文字]] */
export function textsOf(body) {
  const out = [];
  for (const [k, v] of Object.entries(body.texts || {})) out.push(["texts." + k, String(v ?? "")]);
  for (const it of body.items || []) {
    out.push([`items.${it.id}.name`, String(it.name ?? "")]);
    out.push([`items.${it.id}.desc`, String(it.desc ?? "")]);
  }
  if (body.copy) {
    out.push(["copy.title", String(body.copy.title ?? "")]);
    out.push(["copy.body", String(body.copy.body ?? "")]);
    for (const t of body.copy.tags || []) out.push(["copy.tags", String(t)]);
  }
  return out;
}

/** 红线 + 个人信息检查：[{ field, type, kind, word, index }] */
export function checkTexts(pairs) {
  const hits = [];
  for (const [field, text] of pairs) {
    for (const h of scanRedline(text)) hits.push({ field, type: "redline", kind: h.kind, word: h.word, index: h.index });
    for (const h of scanPII(text)) hits.push({ field, type: "pii", kind: h.kind, word: h.text, index: h.index });
  }
  return hits;
}

const LIMIT = { text: 60, title: 20, body: 1000, tag: 16, tags: 10 };

function cleanTexts(piece, texts) {
  if (!texts) return undefined;
  const allowed = TEXTS[piece] || {};
  const out = {};
  for (const [k, v] of Object.entries(texts)) {
    if (!(k in allowed)) throw new HttpError(400, "bad_key", `「${k}」不是这件成品的文字图层。`);
    const s = String(v ?? "").replace(/\r/g, "");
    if (s.length > LIMIT.text) throw new HttpError(400, "too_long", `「${k}」超过 ${LIMIT.text} 个字。`);
    out[k] = s;
  }
  return out;
}

function cleanPrices(piece, prices) {
  if (!prices) return undefined;
  const allowed = PRICE_KEYS[piece] || [];
  const out = {};
  for (const [k, v] of Object.entries(prices)) {
    if (!allowed.includes(k)) throw new HttpError(400, "bad_price_key", `「${k}」不是这件成品上的价格。`);
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 9999) throw new HttpError(400, "bad_price", "价格要是 0–9999 之间的数字。");
    out[k] = Math.round(n * 100) / 100;
  }
  return out;
}

function cleanItems(items) {
  if (!items) return undefined;
  if (!Array.isArray(items) || items.length > 24) throw new HttpError(400, "bad_items", "菜单条目格式不对。");
  return items.map((it) => {
    const price = Number(it.price);
    if (!it.id || !Number.isFinite(price) || price < 0 || price > 9999) throw new HttpError(400, "bad_items", "菜单条目缺少编号或价格不对。");
    return {
      id: String(it.id),
      key: String(it.key || ""),
      name: String(it.name || "").slice(0, 16),
      desc: String(it.desc || "").slice(0, 24),
      price: Math.round(price * 100) / 100,
      cat: String(it.cat || ""),
    };
  });
}

function cleanCopy(copy) {
  if (!copy) return undefined;
  const title = String(copy.title || "").trim();
  const body = String(copy.body || "").replace(/\r/g, "");
  const tags = (Array.isArray(copy.tags) ? copy.tags : String(copy.tags || "").split(/[\s,，#]+/))
    .map((t) => String(t).replace(/^#+/, "").trim())
    .filter(Boolean);
  if ([...title].length > LIMIT.title) throw new HttpError(400, "title_long", `小红书标题最多 ${LIMIT.title} 个字（现在 ${[...title].length} 个）。`);
  if (body.length > LIMIT.body) throw new HttpError(400, "body_long", `正文最多 ${LIMIT.body} 个字。`);
  if (tags.length > LIMIT.tags) throw new HttpError(400, "tags_many", `话题标签最多 ${LIMIT.tags} 个。`);
  if (tags.some((t) => t.length > LIMIT.tag)) throw new HttpError(400, "tag_long", `每个话题标签最多 ${LIMIT.tag} 个字。`);
  return { title, body, tags: [...new Set(tags)] };
}

function cleanOptions(options, prev = {}) {
  if (!options) return undefined;
  const out = { ...prev };
  if (options.markCorner !== undefined) {
    if (!["br", "bl", "tr", "tl"].includes(options.markCorner)) throw new HttpError(400, "bad_corner", "AI 标识只能放在四个角之一，不能关闭。");
    out.markCorner = options.markCorner;
  }
  if (options.qr !== undefined) out.qr = Boolean(options.qr);
  if (options.heroScale !== undefined) {
    const s = Number(options.heroScale);
    if (!Number.isFinite(s) || s < 0.8 || s > 1.6) throw new HttpError(400, "bad_scale", "主图缩放要在 80%–160% 之间。");
    out.heroScale = Math.round(s * 100) / 100;
  }
  return out;
}

const snapshot = (r) => ({ version: r.version, at: r.updatedAt, by: r.updatedBy, texts: r.texts, prices: r.prices, items: r.items, copy: r.copy, options: r.options, note: r.note || "" });

export default [
  // 全部成品（只返回当前店铺的）
  [
    "GET",
    "/studio",
    (c) => {
      const owner = c.need();
      const rows = col("studio").all((r) => r.shopId === owner.shopId);
      const order = [...PIECE_IDS, "bundle"];
      rows.sort((a, b) => order.indexOf(a.piece) - order.indexOf(b.piece));
      return {
        shopId: owner.shopId,
        pieces: rows.filter((r) => r.piece !== "bundle").map(publicRow),
        bundle: rows.find((r) => r.piece === "bundle") || null,
        catalog: PIECES,
      };
    },
  ],

  // 当前菜单（价格同步、印前检查用；只读本店菜单）
  [
    "GET",
    "/studio/menu",
    (c) => {
      const owner = c.need();
      const items = liveMenu(owner.shopId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((m) => ({ id: m.id, key: m.key, name: m.name, desc: m.desc, price: m.price, unit: m.unit, cat: m.cat, soldOut: !!m.soldOut, version: m.version, updatedAt: m.updatedAt }));
      return { items, at: Date.now() };
    },
  ],

  ["GET", "/studio/piece/:id", (c) => ({ piece: publicRow(pieceOf(c, c.params.id).row) })],

  // 保存文字图层 / 价格快照 / 配文 / 选项，生成新版本
  [
    "PUT",
    "/studio/piece/:id",
    async (c) => {
      const { owner, row } = pieceOf(c, c.params.id);
      const b = await c.body();
      if (b.baseVersion !== undefined && Number(b.baseVersion) !== row.version)
        throw new HttpError(409, "conflict", `这件成品已经保存到第 ${row.version} 版（你在第 ${b.baseVersion} 版上修改），请刷新后再改。`, { version: row.version });
      const next = {
        texts: cleanTexts(row.piece, b.texts),
        prices: cleanPrices(row.piece, b.prices),
        items: row.piece === "menu" ? cleanItems(b.items) : undefined,
        copy: row.kind === "post" || row.kind === "copy" ? cleanCopy(b.copy) : undefined,
        options: row.kind === "copy" ? undefined : cleanOptions(b.options, row.options),
      };
      const merged = {
        texts: next.texts ? { ...row.texts, ...next.texts } : row.texts,
        items: next.items || row.items,
        copy: next.copy || row.copy,
      };
      const hits = checkTexts(textsOf(merged));
      if (hits.length) {
        const red = hits.filter((h) => h.type === "redline");
        const msg = red.length
          ? `有 ${red.length} 处违规用词（${[...new Set(red.map((h) => h.word))].join("、")}），请改掉后再保存。`
          : `疑似包含个人信息（${[...new Set(hits.map((h) => h.kind))].join("、")}），门店物料不要写顾客信息。`;
        throw new HttpError(422, red.length ? "redline" : "pii", msg, { hits });
      }
      const saved = col("studio").update(row.id, (r) => ({
        ...r,
        texts: merged.texts,
        prices: next.prices ? { ...r.prices, ...next.prices } : r.prices,
        items: merged.items,
        copy: merged.copy,
        options: next.options || r.options,
        version: r.version + 1,
        note: String(b.note || "").slice(0, 40),
        history: [snapshot(r), ...(r.history || [])].slice(0, HISTORY_MAX),
        updatedAt: Date.now(),
        updatedBy: owner.name,
      }));
      publish("owner:" + owner.id, "studio.saved", { piece: saved.piece, version: saved.version });
      return { piece: publicRow(saved) };
    },
  ],

  // 回到某个历史版本（生成一个新版本，不删除记录）
  [
    "POST",
    "/studio/piece/:id/restore",
    async (c) => {
      const { owner, row } = pieceOf(c, c.params.id);
      const b = await c.body();
      const v = Number(b.version);
      const snap = (row.history || []).find((h) => h.version === v);
      if (!snap) throw new HttpError(404, "no_version", `没有第 ${v} 版。`);
      const saved = col("studio").update(row.id, (r) => ({
        ...r,
        texts: snap.texts,
        prices: snap.prices,
        items: snap.items,
        copy: snap.copy,
        options: snap.options,
        version: r.version + 1,
        note: `恢复到第 ${v} 版`,
        history: [snapshot(r), ...(r.history || [])].slice(0, HISTORY_MAX),
        updatedAt: Date.now(),
        updatedBy: owner.name,
      }));
      return { piece: publicRow(saved) };
    },
  ],

  // 红线 + 个人信息检查（页面实时检查用同一份词表，这里是服务端复核）
  [
    "POST",
    "/studio/check",
    async (c) => {
      c.need();
      const b = await c.body();
      const pairs = Array.isArray(b.texts)
        ? b.texts.map((t, i) => (Array.isArray(t) ? [String(t[0]), String(t[1] ?? "")] : [String(i), String(t ?? "")]))
        : typeof b.text === "string"
          ? [["text", b.text]]
          : textsOf(b);
      if (pairs.length > 300) throw new HttpError(400, "too_many", "一次最多检查 300 段文字。");
      const hits = checkTexts(pairs);
      return {
        pass: hits.length === 0,
        hits,
        redline: hits.filter((h) => h.type === "redline").length,
        pii: hits.filter((h) => h.type === "pii").length,
        checked: pairs.length,
      };
    },
  ],

  // 素材来源表
  [
    "GET",
    "/studio/sources",
    (c) => {
      c.need();
      return { gen: GEN, visuals: VISUALS, others: OTHERS, rules: RULES, pieces: PIECES };
    },
  ],

  // 导出记录：浏览器导出一份文件后登记（文件名、类型、版本、ProduceID、SHA-256、隐式标识读回结果）
  [
    "POST",
    "/studio/exports",
    async (c) => {
      const owner = c.need();
      const b = await c.body();
      if (!PIECE_IDS.includes(b.piece) && b.piece !== "bundle" && b.piece !== "all") throw new HttpError(400, "bad_piece", "未知的成品。");
      const doc = {
        id: uid("ex"),
        shopId: owner.shopId,
        piece: String(b.piece),
        kind: String(b.kind || "").slice(0, 20),
        file: String(b.file || "").slice(0, 120),
        bytes: Number(b.bytes) || 0,
        sha256: String(b.sha256 || "").slice(0, 64),
        version: Number(b.version) || 0,
        produceId: String(b.produceId || "").slice(0, 80),
        verified: b.verified === true,
        at: Date.now(),
        by: owner.name,
      };
      col("studio_exports").insert(doc);
      const mine = col("studio_exports").all((r) => r.shopId === owner.shopId);
      if (mine.length > 300) {
        const drop = new Set(mine.sort((x, y) => x.at - y.at).slice(0, mine.length - 300).map((r) => r.id));
        col("studio_exports").remove((r) => drop.has(r.id));
      }
      return { export: doc };
    },
  ],
  [
    "GET",
    "/studio/exports",
    (c) => {
      const owner = c.need();
      const rows = col("studio_exports")
        .all((r) => r.shopId === owner.shopId)
        .sort((a, b) => b.at - a.at)
        .slice(0, Math.min(200, Number(c.query.limit) || 100));
      return { exports: rows };
    },
  ],
];
