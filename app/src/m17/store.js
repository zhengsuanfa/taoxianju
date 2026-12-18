// #17 前端状态：餐篮（localStorage「txj.cart.txj」，#21 也会读这个键，格式不要改）、实时菜单、时间格式。
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useEvents } from "../lib/api.js";
import { markScan, scanAt } from "../lib/device.js";

export const SHOP = "txj";
const CART_KEY = (shop) => "txj.cart." + shop;
const EMPTY = { mode: "dine", table: "", lines: [], remark: "" };

/* ---------- 餐篮 ---------- */
export function readCart(shop = SHOP) {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY(shop)));
    if (v && Array.isArray(v.lines)) return { ...EMPTY, ...v, lines: v.lines.filter((l) => l && l.id && l.qty > 0) };
  } catch {}
  return { ...EMPTY };
}
export function writeCart(cart, shop = SHOP) {
  const c = { mode: cart.mode === "pack" ? "pack" : "dine", table: cart.table || "", lines: cart.lines || [], remark: cart.remark || "" };
  try {
    localStorage.setItem(CART_KEY(shop), JSON.stringify(c));
  } catch {}
  dispatchEvent(new CustomEvent("txj:cart", { detail: shop }));
  return c;
}

export function useCart(shop = SHOP) {
  const [cart, set] = useState(() => readCart(shop));
  useEffect(() => {
    const f = () => set(readCart(shop));
    addEventListener("txj:cart", f);
    addEventListener("storage", f);
    return () => {
      removeEventListener("txj:cart", f);
      removeEventListener("storage", f);
    };
  }, [shop]);
  const update = useCallback((fn) => set(writeCart(typeof fn === "function" ? fn(readCart(shop)) : { ...readCart(shop), ...fn }, shop)), [shop]);
  return [cart, update];
}

const optKey = (o = []) => [...o].sort().join(",");
const same = (l, id, options) => l.id === id && optKey(l.options) === optKey(options);

/** 加一份：同一菜品、同样口味合并为一行；价格记成顾客此刻看到的当前价 */
export function addLine(cart, item, qty = 1, options = []) {
  const opts = options.filter((o) => item.options?.includes(o));
  const has = cart.lines.find((l) => same(l, item.id, opts));
  const lines = has
    ? cart.lines.map((l) => (l === has ? { ...l, qty: Math.min(20, l.qty + qty), price: item.price } : l))
    : [...cart.lines, { id: item.id, qty: Math.min(20, qty), price: item.price, options: opts }];
  return { ...cart, lines };
}
/** 减一份：从这个菜品最后加的一行减 */
export function decLine(cart, id) {
  const idx = cart.lines.map((l) => l.id).lastIndexOf(id);
  if (idx < 0) return cart;
  const lines = cart.lines.map((l, i) => (i === idx ? { ...l, qty: l.qty - 1 } : l)).filter((l) => l.qty > 0);
  return { ...cart, lines };
}
export const qtyOf = (cart, id) => cart.lines.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0);

/** 给餐篮里的菜加口味选项（「不要葱」） */
export function applyOption(cart, id, option, menuItem) {
  if (!menuItem?.options?.includes(option)) return cart;
  const merged = [];
  for (const l of cart.lines) {
    const next = l.id === id && !l.options?.includes(option) ? { ...l, options: [...(l.options || []), option] } : l;
    const dup = merged.find((m) => same(m, next.id, next.options || []));
    if (dup) dup.qty += next.qty;
    else merged.push({ ...next });
  }
  return { ...cart, lines: merged };
}

/** 餐篮与实时菜单比对：售罄、下架、改价 */
export function cartIssues(cart, items) {
  if (!items) return [];
  const byId = new Map(items.map((m) => [m.id, m]));
  const out = [];
  const seen = new Set();
  for (const l of cart.lines) {
    const m = byId.get(l.id);
    const k = l.id + (m?.soldOut ? "s" : "p");
    if (seen.has(k)) continue;
    if (!m) out.push({ id: l.id, code: "missing", name: "一个菜品", message: "有菜品已下架" });
    else if (m.soldOut) out.push({ id: m.id, code: "sold_out", name: m.name, message: `${m.name}已售罄` });
    else if (Number(l.price) !== m.price) out.push({ id: m.id, code: "price_changed", name: m.name, was: l.price, now: m.price, message: `${m.name} ¥${l.price} → ¥${m.price}` });
    else continue;
    seen.add(k);
  }
  return out;
}

/** 按新价格确认：价格更新为当前价，移出售罄和下架的菜 */
export function confirmCart(cart, items) {
  const byId = new Map((items || []).map((m) => [m.id, m]));
  return { ...cart, lines: cart.lines.filter((l) => byId.has(l.id) && !byId.get(l.id).soldOut).map((l) => ({ ...l, price: byId.get(l.id).price })) };
}

/** 结算条的件数与金额：按当前菜单价（售罄的不计） */
export function cartSum(cart, items) {
  const byId = new Map((items || []).map((m) => [m.id, m]));
  let count = 0, total = 0;
  for (const l of cart.lines) {
    const m = byId.get(l.id);
    if (!m || m.soldOut) continue;
    count += l.qty;
    total += m.price * l.qty;
  }
  return { count, total: Math.round(total * 100) / 100 };
}

/* ---------- 实时菜单 ---------- */
/**
 * 读取菜单并订阅 menu:<店铺>：店主改价、售罄、恢复供应时立即替换对应菜品，不用刷新。
 * onChange(data) 收到推送时调用（data = { item, change, version }）。
 */
export function useMenu(shop = SHOP, onChange) {
  const [state, set] = useState({ items: null, categories: [], version: 0, shop: null, error: null });
  const cb = useRef(onChange);
  cb.current = onChange;
  const load = useCallback(async () => {
    try {
      const j = await api.get("menu/" + shop);
      set({ items: j.items, categories: j.categories, version: j.version, shop: j.shop, error: null });
    } catch (e) {
      set((s) => ({ ...s, error: e }));
    }
  }, [shop]);
  useEffect(() => {
    load();
  }, [load]);
  const status = useEvents(["menu:" + shop], (type, data, ev) => {
    if (type !== "menu" || !data?.item) return;
    set((s) => {
      if (!s.items) return s;
      const has = s.items.some((i) => i.id === data.item.id);
      const items = (has ? s.items.map((i) => (i.id === data.item.id ? data.item : i)) : [...s.items, data.item]).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
      return { ...s, items, version: data.version || s.version };
    });
    cb.current?.(data, ev);
  });
  // 断线重连后重新读一次，补上断线期间的改动
  const opened = useRef(false);
  useEffect(() => {
    if (status !== "open") return;
    if (opened.current) load();
    opened.current = true;
  }, [status, load]);
  return { ...state, status, reload: load };
}

/** 一次推送 → 给顾客看的一句话 */
export function describeChange(d) {
  const c = d?.change || {};
  const name = d?.item?.name || c.name || "菜单";
  if (c.fields?.includes("create")) return `新上 ${name} ${d.item.price} 元`;
  if (c.soldOut === true) return `${name}已售罄`;
  if (c.soldOut === false) return `${name}已恢复供应`;
  if (c.price) return `${name} ${c.price.to} 元`;
  return `${name}信息已更新`;
}

/* ---------- 扫码计时 ---------- */
const LAST = "txj.m17.lastSubmit";

// 导航页「重置本题」（?reset=17 / ?reset=all）：共用的 clearDevice 清掉订单、扫码时间、餐篮；
// 本题自己的本机状态（小陶对话、上次提交时间、餐具数）在这里一并清掉。后厨的提示音 / 自动打印开关属于设备设置，保留。
try {
  if (/[?&]reset=(17|all)(&|$)/.test(location.search)) {
    sessionStorage.removeItem("txj.m17.chat");
    localStorage.removeItem(LAST);
    localStorage.removeItem("txj.m17.cutlery");
  }
} catch {}
/** 进入点单页：带桌号新打开页面（扫码）或上一单之后重新点单时，记一次「扫码」时间 */
export function enterMenu(fromScan) {
  const last = Number(localStorage.getItem(LAST) || 0);
  const s = scanAt();
  if ((fromScan && !window.__m17Scanned) || !s || s < last) markScan();
  if (fromScan) window.__m17Scanned = true;
}
export const noteSubmitted = (at = Date.now()) => {
  try {
    localStorage.setItem(LAST, String(at));
  } catch {}
};

/* ---------- 本地开关 ---------- */
export function useLocal(key, initial) {
  const [v, set] = useState(() => {
    try {
      const s = localStorage.getItem(key);
      return s == null ? initial : JSON.parse(s);
    } catch {
      return initial;
    }
  });
  const put = useCallback(
    (x) =>
      set((old) => {
        const n = typeof x === "function" ? x(old) : x;
        try {
          localStorage.setItem(key, JSON.stringify(n));
        } catch {}
        return n;
      }),
    [key],
  );
  return [v, put];
}

/* ---------- 格式 ---------- */
const TZ = "Asia/Shanghai";
export const hms = (t) => (t ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(t)) : "—");
export const hm = (t) => (t ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t)) : "—");
export const secs = (a, b) => (a && b ? Math.max(0, Math.round((b - a) / 1000)) : null);
/** 从扫码（没有扫码时间就从提交）到后厨收单的秒数 */
export const elapsedOf = (o) => (o?.receivedAt ? secs(o.scanAt || o.submitAt, o.receivedAt) : null);
export const duration = (s) => (s == null ? "—" : s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`);

export const STATUS = {
  new: ["待制作", "orange"],
  cooking: ["制作中", "soft"],
  done: ["已出餐", "green"],
  cancelled: ["已取消", "red"],
  refunded: ["已退款", "red"],
};
export const modeText = (o) => (o.mode === "pack" ? "打包" : "堂食");
export const placeText = (o) => (o.mode === "pack" ? "打包 · 自取" : `堂食 · ${o.table} 桌`);
/** 口味备注汇总：各菜的口味选项 + 顾客备注 */
export function tasteOf(o) {
  const opts = [];
  for (const l of o.lines || []) for (const x of l.options || []) if (!opts.includes(x)) opts.push(x);
  return [...opts, o.remark].filter(Boolean).join(" · ");
}
const KEY_IMG = { yuzi: "yuzi", classic: "classic", scallion: "scallion", egg: "egg", cucumber: "cucumber", plum: "plum", roe: "yuzi", sauce: "classic" };
/** 菜品图：菜单图 → 按菜品 key 找示例图（历史订单没有存图）→ 分类图标 */
export const dishImg = (m) =>
  m?.img || (KEY_IMG[m?.key] ? `art/dish/${KEY_IMG[m.key]}.jpg` : "art/icon/" + ({ noodle: "scallion", snack: "egg", drink: "plum", extra: "basket" }[m?.cat] || "xiaotao") + ".png");
