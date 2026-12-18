// #21 街坊会员 · 前端共用：本机会员号与改设置用的本机密钥、会员数据钩子、餐篮读写、日期格式。
import { useCallback, useEffect, useState } from "react";
import { api, useEvents } from "../lib/api.js";
import { getMemberId, setMemberId } from "../lib/device.js";

export const DEMO_ID = "M0618";
const KEYS = "txj.member.keys"; // { 会员号: 本机密钥 }：入会时由服务端发给这台手机，改提醒设置要带上
const MINE = "txj.member.mine"; // 这台手机自己入会的会员号（切到演示老顾客后可以切回来）
export const CART_KEY = "txj.cart.txj";

const read = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v == null ? d : JSON.parse(v);
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

export const memberKey = (id) => read(KEYS, {})[id] || "";
export function saveKey(id, key) {
  const all = read(KEYS, {});
  all[id] = key;
  write(KEYS, all);
}
export const mineId = () => read(MINE, null);
export const setMine = (id) => write(MINE, id);

/** 当前本机会员号（随 setMemberId 实时变化） */
export function useMemberId() {
  const [id, set] = useState(getMemberId);
  useEffect(() => {
    const f = () => set(getMemberId());
    addEventListener("txj:member", f);
    addEventListener("storage", f);
    return () => {
      removeEventListener("txj:member", f);
      removeEventListener("storage", f);
    };
  }, []);
  return id;
}

/**
 * 读取会员卡数据并订阅 member:<id> 实时更新。
 * 会员号失效（演示数据重置）时清掉本机会员号，页面回到入会页。
 */
export function useMember(path = "") {
  const id = useMemberId();
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(id) });
  const load = useCallback(async () => {
    if (!id) return setState({ data: null, error: null, loading: false });
    setState((s) => ({ ...s, loading: true }));
    try {
      const j = await api.get(`members/${encodeURIComponent(id)}${path}`);
      setState({ data: j, error: null, loading: false });
    } catch (e) {
      if (e.status === 404 && e.code === "no_member") {
        setMemberId(null);
        if (mineId() === id) setMine(null);
      }
      setState((s) => ({ ...s, error: e, loading: false }));
    }
  }, [id, path]);
  useEffect(() => {
    load();
  }, [load]);
  useEvents(id ? ["member:" + id] : [], () => load());
  return { id, ...state, reload: load, set: (data) => setState((s) => ({ ...s, data })) };
}

/** 改设置（同意、退订、生日月）：带上本机密钥 */
export function mutate(method, id, sub, body = {}) {
  return api[method](`members/${encodeURIComponent(id)}/${sub}`, { ...body, key: memberKey(id) });
}

/* ---------- 餐篮（与 #17 共用 localStorage["txj.cart.txj"]） ---------- */
export function readCart() {
  const c = read(CART_KEY, null);
  return c && Array.isArray(c.lines) ? c : { mode: "dine", table: "", lines: [], remark: "" };
}
export const cartTotal = (c) => (c?.lines || []).reduce((s, l) => s + (Number(l.price) || 0) * (Number(l.qty) || 0), 0);
/** 把上次点的菜加进餐篮（同一道菜、同样做法合并数量），价格用服务端给的当前价 */
export function addToCart(lines, table) {
  const c = readCart();
  const out = c.lines.map((l) => ({ ...l }));
  for (const l of lines) {
    const same = out.find((x) => x.id === l.id && JSON.stringify(x.options || []) === JSON.stringify(l.options || []));
    if (same) {
      same.qty += l.qty;
      same.price = l.price;
    } else out.push({ id: l.id, qty: l.qty, price: l.price, options: l.options || [] });
  }
  const next = { ...c, table: c.table || table || "", lines: out };
  write(CART_KEY, next);
  dispatchEvent(new CustomEvent("txj:cart", { detail: "txj" })); // #17 的餐篮钩子据此刷新
  return next;
}

/* ---------- 格式 ---------- */
export const md = (d) => (d ? `${+d.slice(5, 7)}月${String(+d.slice(8, 10)).padStart(2, "0")}日` : "");
export const mdShort = (d) => (d ? `${+d.slice(5, 7)}月${+d.slice(8, 10)}日` : "");
export const dot = (d) => (d ? `${d.slice(5, 7)}.${d.slice(8, 10)}` : "");
export function hm(ts) {
  if (!ts) return "";
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts));
}
export function when(ts) {
  if (!ts) return "";
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
  return `${mdShort(p)} ${hm(ts)}`;
}
export const signed = (n) => (n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0");

export const CONSENT_ACTIONS = {
  join: "入会（未订阅任何提醒）",
  subscribe: "同意接收提醒",
  update: "修改提醒设置",
  unsubscribe: "一键退订全部提醒",
  birthday: "修改生日月",
};
