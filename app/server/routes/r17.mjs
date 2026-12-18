// #17 扫码点单：菜单、报价、下单、后厨收单、菜单管理、桌码。
// 原则：
//   · 金额只由服务端按「当前菜单」计算（server/lib/pricing.mjs），前端带上它看到的价格用于比对；
//     售罄或改价返回 409 quote_issues，顾客按新价格重新确认；订单保存价格快照，之后改价不影响已成单。
//   · 后厨看板收到新订单立即回执（ack），记录 receivedAt，顾客页面看到「后厨已收单 · 用时 N 秒」。
//   · 改价、售罄、恢复供应通过 menu:<店铺> 实时推送到所有正在点单的手机，无需刷新。
//   · 菜单名称、描述、口味选项必须过红线检查（极限词、功效说法），顾客备注也会清理。
import { randomBytes } from "node:crypto";
import { HttpError } from "../app.mjs";
import { col, nextSeq } from "../store.mjs";
import { publish, listeners } from "../bus.mjs";
import { today } from "../clock.mjs";
import { CATEGORIES } from "../seed/menu.mjs";
import { quote, settleMember, reverseMember } from "../lib/pricing.mjs";
import { scanRedline, cleanRedline } from "../guard.mjs";
import { shopOf } from "./core.mjs";

const PUBLIC_FIELDS = ["id", "key", "shopId", "name", "cat", "hot", "desc", "price", "unit", "tag", "options", "ingredients", "img", "aiImage", "soldOut", "order", "version", "updatedAt"];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
export const publicItem = (m) => pick(m, PUBLIC_FIELDS);

export function menuOf(shopId) {
  return col("menu")
    .all((m) => m.shopId === shopId)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}
const versionOf = (items) => items.reduce((v, m) => Math.max(v, m.updatedAt || 0), 0);

/** 订单号：每店每天从 A001 起；陶仙居今天的种子已经用到 A027 */
function orderNo(shopId) {
  return "A" + String(nextSeq(`orderNo:${shopId}:${today()}`)).padStart(3, "0");
}

/** 订单 id：随机 15 字节（20 个字符），顾客凭它查看自己的订单，别人猜不到 */
const orderId = () => "o" + randomBytes(15).toString("base64url");

/** 顾客备注：最多 60 字；清理极限词、功效说法（例如「最好不要葱」→「不要葱」） */
export function cleanRemark(text) {
  const raw = String(text || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 60);
  const r = cleanRedline(raw);
  return { text: r.text.replace(/^[，,、·\s]+|[，,、·\s]+$/g, ""), hits: r.hits.map((h) => h.word) };
}

export function kitchenStats(orders) {
  const live = orders.filter((o) => o.status !== "cancelled" && o.status !== "refunded");
  return {
    total: live.length,
    new: orders.filter((o) => o.status === "new").length,
    cooking: orders.filter((o) => o.status === "cooking").length,
    done: orders.filter((o) => o.status === "done").length,
    cancelled: orders.length - live.length,
  };
}

function todayOrders(shopId) {
  const d = today();
  return col("orders")
    .all((o) => o.shopId === shopId && o.date === d)
    .sort((a, b) => b.submitAt - a.submitAt);
}

function loadOrder(id) {
  const o = col("orders").get(String(id || ""));
  if (!o) throw new HttpError(404, "no_order", "没有找到这张订单。");
  return o;
}

function pushOrder(order, type = "order.update") {
  publish("order:" + order.id, "order.update", { order });
  publish("kitchen:" + order.shopId, type, { order });
}

/* ---------- 菜单编辑校验 ---------- */
const money = (n) => Math.round(n * 100) / 100;
export function cleanItemPatch(b, cur = {}) {
  const p = {};
  if (b.price !== undefined) {
    const v = Number(b.price);
    if (b.price === "" || !Number.isFinite(v) || v <= 0 || v > 999) throw new HttpError(400, "bad_price", "售价要在 0.01 到 999 元之间。");
    if (Math.abs(money(v) - v) > 1e-9) throw new HttpError(400, "bad_price", "售价最多保留两位小数。");
    p.price = money(v);
  }
  if (b.soldOut !== undefined) p.soldOut = Boolean(b.soldOut);
  if (b.hot !== undefined) p.hot = Boolean(b.hot);
  if (b.name !== undefined) {
    const v = String(b.name).trim();
    if (!v || v.length > 16) throw new HttpError(400, "bad_name", "菜名要 1 到 16 个字。");
    p.name = v;
  }
  if (b.desc !== undefined) {
    const v = String(b.desc).trim();
    if (v.length > 30) throw new HttpError(400, "bad_desc", "描述最多 30 个字，写用料和份量就好。");
    p.desc = v;
  }
  if (b.ingredients !== undefined) {
    const v = String(b.ingredients).trim();
    if (v.length > 60) throw new HttpError(400, "bad_ingredients", "用料最多 60 个字。");
    p.ingredients = v;
  }
  if (b.unit !== undefined) {
    const v = String(b.unit).trim();
    if (!v || v.length > 3) throw new HttpError(400, "bad_unit", "单位写 1 到 3 个字，例如「碗」「份」。");
    p.unit = v;
  }
  if (b.tag !== undefined) {
    const v = String(b.tag).trim();
    if (v.length > 4) throw new HttpError(400, "bad_tag", "标签最多 4 个字。");
    p.tag = v;
  }
  if (b.cat !== undefined) {
    const v = String(b.cat);
    if (!CATEGORIES.some((c) => c.id === v && c.id !== "hot")) throw new HttpError(400, "bad_cat", "请选择拌面、小吃、饮品或加料。");
    p.cat = v;
  }
  if (b.options !== undefined) {
    const list = (Array.isArray(b.options) ? b.options : String(b.options).split(/[,，、\s]+/))
      .map((s) => String(s).trim())
      .filter(Boolean);
    const uniq = [...new Set(list)];
    if (uniq.length > 8) throw new HttpError(400, "bad_options", "口味选项最多 8 个。");
    if (uniq.some((s) => s.length > 8)) throw new HttpError(400, "bad_options", "每个口味选项最多 8 个字。");
    p.options = uniq;
  }
  // 红线：菜名、描述、用料、标签、口味选项都不能有极限词或功效说法
  const next = { ...cur, ...p };
  const text = [next.name, next.desc, next.ingredients, next.tag, ...(next.options || [])].filter(Boolean).join(" / ");
  const hits = scanRedline(text);
  if (hits.length) {
    const words = [...new Set(hits.map((h) => `「${h.word}」（${h.kind}）`))].join("、");
    throw new HttpError(400, "redline", `菜单文字里有不能使用的说法：${words}。请改成用料、份量等客观描述。`, { hits: hits.map((h) => ({ word: h.word, kind: h.kind })) });
  }
  return p;
}

const FIELD_NAMES = { price: "售价", soldOut: "供应", name: "名称", desc: "描述", ingredients: "用料", options: "口味选项", hot: "热销", tag: "标签", cat: "分类", unit: "单位" };
function describe(field, v) {
  if (field === "price") return "¥" + v;
  if (field === "soldOut") return v ? "已售罄" : "在售";
  if (field === "hot") return v ? "热销" : "非热销";
  if (field === "cat") return CATEGORIES.find((c) => c.id === v)?.name || v;
  if (Array.isArray(v)) return v.join("、") || "无";
  return v === "" || v == null ? "无" : String(v);
}

export default [
  /* ---------- 顾客端（公开） ---------- */
  [
    "GET",
    "/menu/:shop",
    (c) => {
      const shop = shopOf(c.params.shop);
      const items = menuOf(shop.id).map(publicItem);
      return { items, categories: CATEGORIES, version: versionOf(items), shop: { id: shop.id, name: shop.name, short: shop.short, tables: shop.tables, pay: shop.pay } };
    },
  ],

  [
    "POST",
    "/quote",
    async (c) => {
      const b = await c.body();
      const shop = shopOf(b.shopId || "txj");
      const q = quote({ ...b, shopId: shop.id });
      const out = { quote: q };
      if (b.remark !== undefined) out.remark = cleanRemark(b.remark);
      return out;
    },
  ],

  [
    "POST",
    "/orders",
    async (c) => {
      const b = await c.body();
      const shop = shopOf(b.shopId || "txj");
      const mode = b.mode === "pack" ? "pack" : "dine";
      const table = mode === "dine" ? String(b.table || "").trim() : "";
      if (mode === "dine" && !shop.tables.includes(table)) throw new HttpError(400, "no_table", "请先选择桌号，或改为打包自取。");
      const lines = Array.isArray(b.lines) ? b.lines : [];
      if (!lines.some((l) => Number(l?.qty) > 0)) throw new HttpError(400, "empty", "餐篮是空的，先选好菜品再下单。");
      const q = quote({ ...b, shopId: shop.id, mode, lines });
      // 前端必须带上它看到的价格：没带价格的菜品视为「价格未确认」，不能悄悄按新价格扣款
      for (const l of lines) {
        if (Number(l?.qty) > 0 && (l.price === undefined || l.price === null || l.price === "")) {
          const m = q.lines.find((x) => x.id === l.id);
          if (m && !q.issues.some((i) => i.id === m.id && i.code === "price_changed"))
            q.issues.push({ id: m.id, name: m.name, code: "price_changed", message: `请确认${m.name}的价格 ¥${m.price}`, was: null, now: m.price });
        }
      }
      if (q.issues.length || !q.lines.length) {
        throw new HttpError(409, "quote_issues", q.issues.map((i) => i.message).join("；") || "订单内容有变化，请重新确认。", { issues: q.issues, quote: { ...q, ok: false } });
      }
      const now = Date.now();
      const scan = Number(b.scanAt);
      const scanAt = Number.isFinite(scan) && scan > 0 && scan <= now && now - scan < 6 * 3600 * 1000 ? scan : null;
      const remark = cleanRemark(b.remark);
      const cutlery = Math.max(0, Math.min(20, Math.floor(Number(b.cutlery) || 0)));
      const no = orderNo(shop.id);
      const order = {
        id: orderId(),
        shopId: shop.id,
        no,
        pickup: mode === "pack" ? no : null,
        date: today(),
        mode,
        table,
        lines: q.lines.map(({ id, key, name, price, qty, options, amount, img }) => ({ id, key, name, price, qty, options, amount, img })),
        remark: remark.text,
        remarkCleaned: remark.hits,
        cutlery: cutlery || null,
        subtotal: q.subtotal,
        packFee: q.packFee,
        discount: q.discount,
        total: q.total,
        pay: shop.pay || "到店付款",
        memberId: q.member ? q.member.id : null,
        pointsEarned: q.pointsEarned || 0,
        pointsBefore: q.member ? q.member.points : null,
        pointsAfter: q.member ? q.member.pointsAfter : null,
        status: "new", // new 待制作 · cooking 制作中 · done 已出餐 · cancelled 已取消
        scanAt,
        submitAt: now,
        receivedAt: null,
        cookAt: null,
        doneAt: null,
        cancelledAt: null,
        source: "web",
        createdAt: now,
      };
      col("orders").insert(order);
      if (order.memberId) settleMember(order);
      pushOrder(order, "order.new");
      return { order, kitchenOnline: listeners("kitchen:" + shop.id) };
    },
  ],

  // 核对订单页的会员优惠：只给结算需要的积分余额和可用券（会员号保存在顾客自己的手机上）
  [
    "GET",
    "/checkout/perks/:member",
    (c) => {
      const m = col("members").get(String(c.params.member));
      if (!m) throw new HttpError(404, "no_member", "没有这个会员。");
      const d = today();
      return {
        member: { id: m.id, nick: m.nick, points: m.points },
        coupons: (m.coupons || []).filter((x) => !x.usedAt && x.expires >= d).map(({ id, name, value, min, expires }) => ({ id, name, value, min, expires })),
      };
    },
  ],

  // 顾客凭订单 id 查看（本机记住的订单）
  [
    "GET",
    "/orders",
    (c) => {
      const ids = String(c.query.ids || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30);
      const set = new Set(ids);
      const orders = col("orders")
        .all((o) => set.has(o.id))
        .sort((a, b) => b.submitAt - a.submitAt);
      return { orders };
    },
  ],
  ["GET", "/orders/:id", (c) => ({ order: loadOrder(c.params.id) })],

  /* ---------- 后厨（店主登录） ---------- */
  [
    "GET",
    "/kitchen/:shop",
    (c) => {
      const owner = c.need(c.params.shop);
      const orders = todayOrders(owner.shopId);
      return { orders, kpis: kitchenStats(orders), date: today(), now: Date.now() };
    },
  ],

  [
    "POST",
    "/orders/:id/ack",
    (c) => {
      const o = loadOrder(c.params.id);
      const owner = c.need(o.shopId);
      if (o.receivedAt) return { order: o, already: true };
      const order = col("orders").update(o.id, (x) => ({ ...x, receivedAt: Date.now(), receivedBy: owner.id }));
      pushOrder(order);
      return { order };
    },
  ],

  [
    "POST",
    "/orders/:id/status",
    async (c) => {
      const o = loadOrder(c.params.id);
      c.need(o.shopId);
      const b = await c.body();
      const to = String(b.status || "");
      if (!["cooking", "done", "cancelled"].includes(to)) throw new HttpError(400, "bad_status", "状态只能是制作中、已出餐或已取消。");
      if (o.status === to) return { order: o };
      const allowed = { new: ["cooking", "done", "cancelled"], cooking: ["done", "cancelled"] }[o.status] || [];
      if (!allowed.includes(to)) {
        const name = { done: "已出餐", cancelled: "已取消", refunded: "已退款" }[o.status] || o.status;
        throw new HttpError(409, "bad_transition", `订单${name}，不能再改状态。`);
      }
      const now = Date.now();
      const order = col("orders").update(o.id, (x) => ({
        ...x,
        status: to,
        receivedAt: x.receivedAt || now,
        cookAt: to === "cooking" || to === "done" ? x.cookAt || now : x.cookAt,
        doneAt: to === "done" ? now : x.doneAt,
        cancelledAt: to === "cancelled" ? now : x.cancelledAt || null,
        cancelReason: to === "cancelled" ? String(b.reason || "").slice(0, 40) || null : x.cancelReason || null,
      }));
      if (to === "cancelled") reverseMember(order);
      pushOrder(order);
      return { order };
    },
  ],

  /* ---------- 菜单管理（店主登录） ---------- */
  [
    "PUT",
    "/menu/:id",
    async (c) => {
      const cur = col("menu").get(String(c.params.id));
      if (!cur) throw new HttpError(404, "no_item", "没有这个菜品。");
      const owner = c.need(cur.shopId);
      const b = await c.body();
      const patch = cleanItemPatch(b, cur);
      const changes = Object.keys(patch).filter((k) => JSON.stringify(patch[k]) !== JSON.stringify(cur[k]));
      if (!changes.length) return { item: publicItem(cur), change: null, listeners: listeners("menu:" + cur.shopId) };
      const now = Date.now();
      const log = changes.map((k) => ({ field: k, label: FIELD_NAMES[k] || k, from: describe(k, cur[k]), to: describe(k, patch[k]), at: now, by: owner.name }));
      const item = col("menu").update(cur.id, (x) => ({ ...x, ...patch, version: (x.version || 1) + 1, updatedAt: now, history: [...(x.history || []), ...log].slice(-40) }));
      const change = {
        id: item.id,
        name: item.name,
        fields: changes,
        price: changes.includes("price") ? { from: cur.price, to: item.price } : null,
        soldOut: changes.includes("soldOut") ? item.soldOut : null,
        at: now,
      };
      const all = menuOf(cur.shopId).map(publicItem);
      publish("menu:" + cur.shopId, "menu", { item: publicItem(item), change, version: versionOf(all) });
      return { item: publicItem(item), change, listeners: listeners("menu:" + cur.shopId) };
    },
  ],

  [
    "POST",
    "/menu",
    async (c) => {
      const owner = c.need();
      const b = await c.body();
      if (!String(b.name || "").trim() || b.price === undefined || !b.cat) throw new HttpError(400, "bad_item", "新菜品需要名称、分类和售价。");
      const patch = cleanItemPatch({ unit: "份", desc: "", ingredients: "", tag: "", options: [], hot: false, ...b });
      const items = menuOf(owner.shopId);
      if (items.some((m) => m.name === patch.name)) throw new HttpError(409, "dup_name", `菜单里已经有「${patch.name}」了。`);
      const now = Date.now();
      const item = {
        id: owner.shopId + "-" + randomBytes(4).toString("hex"),
        key: "custom",
        shopId: owner.shopId,
        img: "",
        aiImage: false,
        soldOut: false,
        order: items.reduce((m, x) => Math.max(m, x.order ?? 0), 0) + 1,
        version: 1,
        updatedAt: now,
        ...patch,
        history: [{ field: "create", label: "新增", from: "—", to: `${patch.name} ¥${patch.price}`, at: now, by: owner.name }],
      };
      col("menu").insert(item);
      const all = menuOf(owner.shopId).map(publicItem);
      publish("menu:" + owner.shopId, "menu", { item: publicItem(item), change: { id: item.id, name: item.name, fields: ["create"], at: now }, version: versionOf(all) });
      return { item: publicItem(item), listeners: listeners("menu:" + owner.shopId) };
    },
  ],

  // 编辑时的红线预检（与保存时同一套规则）
  [
    "POST",
    "/menu-check",
    async (c) => {
      c.need();
      const b = await c.body();
      return { hits: scanRedline(String(b.text || "").slice(0, 500)).map((h) => ({ word: h.word, kind: h.kind })) };
    },
  ],

  // 改价与售罄记录（每个菜品的修改历史合在一起，最新在前）
  [
    "GET",
    "/menu/:shop/log",
    (c) => {
      const owner = c.need(c.params.shop);
      const log = menuOf(owner.shopId)
        .flatMap((m) => (m.history || []).map((h) => ({ ...h, itemId: m.id, name: m.name, img: m.img })))
        .sort((a, b) => b.at - a.at)
        .slice(0, 60);
      return { log };
    },
  ],

  [
    "GET",
    "/tables/:shop",
    (c) => {
      const owner = c.need(c.params.shop);
      const shop = shopOf(owner.shopId);
      const active = todayOrders(shop.id).filter((o) => o.mode === "dine" && (o.status === "new" || o.status === "cooking"));
      return {
        shop: { id: shop.id, name: shop.name, short: shop.short, pay: shop.pay },
        tables: shop.tables.map((t) => ({ id: t, active: active.filter((o) => o.table === t).map((o) => o.no) })),
      };
    },
  ],
];
