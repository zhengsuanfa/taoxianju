// 文字规则：红线词与个人信息用服务端同一份词表（server/guard.mjs，纯函数，前后端共用），
// 价格核对：文字里「菜名 … 18 元 / ¥18」要和当前菜单一致；不一致时可以一键改成菜单价。
export { scanRedline, scanPII, EXTREME, EFFICACY } from "../../server/guard.mjs";
import { scanRedline, scanPII } from "../../server/guard.mjs";

const PRICE_RX = /^[^。！？\n]*?(?:¥\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元)/;

/** 找出文字里与菜单不一致的价格：[{ name, wrote, price, index, length }] */
export function priceMismatches(text, menu) {
  const out = [];
  const t = String(text || "");
  const occ = [];
  for (const m of menu || []) {
    if (!m?.name) continue;
    for (let i = t.indexOf(m.name); i >= 0; i = t.indexOf(m.name, i + 1)) occ.push({ m, i, e: i + m.name.length });
  }
  // 一个菜名包含在另一个更长的菜名里时（同一位置），以长的为准
  const keep = occ.filter((a) => !occ.some((b) => b !== a && b.e - b.i > a.e - a.i && b.i <= a.i && b.e >= a.e));
  for (const { m, e } of keep) {
    const hit = PRICE_RX.exec(t.slice(e, e + 10));
    if (!hit) continue;
    const s = hit[1] ?? hit[2];
    const val = Number(s);
    if (val !== m.price) out.push({ name: m.name, wrote: val, price: m.price, index: e + hit[0].lastIndexOf(s), length: s.length });
  }
  return out;
}

/** 把文字里与菜单不一致的价格改成菜单价 */
export function syncPriceText(text, menu) {
  let t = String(text || "");
  const bad = priceMismatches(t, menu).sort((a, b) => b.index - a.index);
  for (const b of bad) t = t.slice(0, b.index) + String(b.price) + t.slice(b.index + b.length);
  return t;
}

/** 图文 05 标题「20元，配个卤蛋」= 鱼籽炸酱面 + 卤蛋 */
export const SUM_RULES = {
  post5: [{ field: "title", ids: ["txj-yuzi", "txj-egg"], rx: /^(\d+(?:\.\d+)?)\s*元/ }],
};

export function sumMismatch(piece, texts, menu) {
  const out = [];
  for (const r of SUM_RULES[piece] || []) {
    const m = r.rx.exec(String(texts?.[r.field] || ""));
    if (!m) continue;
    const want = r.ids.reduce((s, id) => s + (menu.find((x) => x.id === id)?.price ?? NaN), 0);
    if (Number.isFinite(want) && Number(m[1]) !== want) out.push({ field: r.field, wrote: Number(m[1]), price: want, fix: String(texts[r.field]).replace(r.rx, (all, v) => all.replace(v, String(want))) });
  }
  return out;
}

/** 一段文字的问题：[{ type, kind, word, index }] */
export function textIssues(text) {
  return [
    ...scanRedline(text).map((h) => ({ type: "redline", kind: h.kind, word: h.word, index: h.index })),
    ...scanPII(text).map((h) => ({ type: "pii", kind: h.kind, word: h.text, index: h.index })),
  ];
}

export const AI_LINE = "配图为 AI 生成，仅作示意。";
