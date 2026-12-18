// #18 共用：金额格式、条目类型、草稿（手机录音 → 核对页）、实时刷新、条目图片。
import React from "react";
import { useEvents } from "../lib/api.js";
import { useOwner } from "../ui/owner.jsx";

export const TYPE = {
  sale: { name: "销售", long: "销售收入", tone: "green", sign: 1 },
  refund: { name: "退单", long: "退单冲减", tone: "red", sign: -1 },
  purchase: { name: "采购", long: "采购支出", tone: "orange", sign: -1 },
  expense: { name: "其他支出", long: "其他支出", tone: "gray", sign: -1 },
};
export const TYPES = ["sale", "purchase", "expense", "refund"];

const num = (n) => {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? v.toLocaleString("zh-CN") : (Math.round(v * 100) / 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
};
export const fmt = num;
export const yuan = (n) => "¥" + num(n);
/** 带正负号的金额：销售 +1,080，采购 −300 */
export const signed = (e) => (TYPE[e.type]?.sign > 0 ? "+" : "−") + num(e.amount);
export const md = (d) => (d ? `${+d.slice(5, 7)} 月 ${+d.slice(8, 10)} 日` : "");
export const mdShort = (d) => (d ? `${+d.slice(5, 7)}月${+d.slice(8, 10)}日` : "");
export const cnCount = (n) => (n === 2 ? "两" : String(n));
export function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const qtyText = (e) => (e.qty != null && e.qty !== "" ? `${num(e.qty)} ${e.unit || ""}`.trim() : "—");

/** 条目配图：销售用菜品图（AI 生成），采购用菜篮，其他支出用账本 */
export function entryImg(e, menu = []) {
  if ((e.type === "sale" || e.type === "refund") && e.menuId) {
    const m = menu.find((x) => x.id === e.menuId);
    if (m?.img) return { src: m.img, dish: true };
  }
  if (e.type === "expense") return { src: "art/icon/ledger.png" };
  if (e.type === "sale" || e.type === "refund") return { src: "art/icon/xiaotao.png" };
  return { src: "art/icon/basket.png" };
}

/* ---------- 手机录音 → 核对页之间的草稿（只存在这台手机的会话里） ---------- */
const DRAFT = "txj.ledger.draft";
export const readDraft = () => {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT) || "null");
  } catch {
    return null;
  }
};
export const writeDraft = (d) => {
  try {
    if (d) sessionStorage.setItem(DRAFT, JSON.stringify(d));
    else sessionStorage.removeItem(DRAFT);
  } catch {}
};
const LAST = "txj.ledger.last";
export const readLast = () => {
  try {
    return JSON.parse(sessionStorage.getItem(LAST) || "null");
  } catch {
    return null;
  }
};
export const writeLast = (d) => {
  try {
    sessionStorage.setItem(LAST, JSON.stringify(d));
  } catch {}
};

/** 账本有变化（手机记账、电脑改账）时回调 */
export function useLedgerEvents(fn) {
  const { owner } = useOwner();
  return useEvents(owner ? ["owner:" + owner.id] : [], (type, data) => {
    if (type === "ledger.update") fn?.(data);
  });
}

/** 店主手机工具顶部的身份条（设计稿：门店插画 + 陶仙居 · 店主 + 仅店主本人可见） */
export function Strip({ right }) {
  const { owner } = useOwner();
  const who = !owner || owner.shopId === "txj" ? "陶仙居 · 店主" : String(owner.name || "店主").replace(/店主$/, " · 店主");
  return (
    <div className="l18-strip">
      <img src="art/icon/shop.png" alt="" />
      <b>{who}</b>
      {right || <span className="l18-own">仅店主本人可见</span>}
    </div>
  );
}

/** 小图标：麦克风 */
export const MicIcon = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
