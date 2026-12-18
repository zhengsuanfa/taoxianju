// 极简哈希路由：#/m/menu?t=06 → { path: "m/menu", query: { t: "06" } }
// 区域约定：m/* 顾客手机端 · o/* 店主手机端 · w/* 店主电脑工作台 · 空 = 演示目录
import { useEffect, useState } from "react";

export function parseHash(hash = location.hash) {
  const h = decodeURI(hash.replace(/^#\/?/, ""));
  const i = h.indexOf("?");
  const path = (i < 0 ? h : h.slice(0, i)).replace(/\/+$/, "");
  const query = Object.fromEntries(new URLSearchParams(i < 0 ? "" : h.slice(i + 1)));
  return { path, query };
}

export function href(path, query) {
  const q = query && Object.keys(query).length ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== "")) : "";
  return "#/" + String(path).replace(/^#?\/?/, "") + q;
}

export function go(path, query, { replace = false } = {}) {
  const h = href(path, query);
  if (replace) history.replaceState(null, "", location.pathname + location.search + h), dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = h;
}

/** 返回上一页；直接打开的页面没有上一页时回到 fallback */
export function back(fallback = "") {
  if (history.state?.idx > 0 || (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1)) history.back();
  else go(fallback);
}

export function useRoute() {
  const [r, set] = useState(parseHash);
  useEffect(() => {
    const f = () => set(parseHash());
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  return r;
}

/** 路由模式匹配："m/order/:id" 与 "m/order/abc" → { id: "abc" } */
export function match(pattern, path) {
  const a = pattern.split("/"), b = path.split("/");
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
