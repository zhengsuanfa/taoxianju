// 业务接口客户端：/api/app/*。登录会话在 HttpOnly Cookie 里，页面脚本不接触口令和会话号。
import { useCallback, useEffect, useRef, useState } from "react";

const BASE = () => new URL("./api/app/", document.baseURI).href;

export class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message || code);
    this.status = status;
    this.code = code;
    Object.assign(this, extra);
  }
}

async function request(method, path, body, { signal } = {}) {
  let r;
  try {
    r = await fetch(BASE() + String(path).replace(/^\//, ""), {
      method,
      headers: body !== undefined ? { "content-type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw new ApiError(0, "aborted", "已取消");
    throw new ApiError(0, "offline", "连不上门店后台，请检查网络后重试。");
  }
  let j = {};
  try {
    j = await r.json();
  } catch {}
  if (!r.ok || j.ok === false) {
    const { ok, code, message, ...extra } = j || {};
    if (r.status === 401) dispatchEvent(new CustomEvent("txj:login-needed"));
    throw new ApiError(r.status, code || "http_" + r.status, message || `请求失败（${r.status}）`, extra);
  }
  return j;
}

export const api = {
  get: (p, o) => request("GET", p, undefined, o),
  post: (p, b = {}, o) => request("POST", p, b, o),
  put: (p, b = {}, o) => request("PUT", p, b, o),
  del: (p, o) => request("DELETE", p, undefined, o),
};

/**
 * 读取接口数据，返回 { data, error, loading, reload, set }。
 * path 为 null 时不请求。
 */
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: !!path });
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const j = await api.get(path);
      if (n === seq.current) setState({ data: j, error: null, loading: false });
    } catch (e) {
      if (n === seq.current) setState((s) => ({ ...s, error: e, loading: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, reload: load, set: (data) => setState((s) => ({ ...s, data: typeof data === "function" ? data(s.data) : data })) };
}

/**
 * 订阅服务端实时事件（SSE）。topics 例如 ["menu:txj"]、["kitchen:txj"]、["owner:u1"]、["order:<id>"]。
 * onEvent(type, data, ev) 每来一条调用一次（type 由服务端 publish(topic, type, data) 决定，可以任意命名）；
 * 返回连接状态 "connecting" | "open" | "closed"。断线后浏览器会自动重连。
 */
export function useEvents(topics, onEvent) {
  const key = (topics || []).filter(Boolean).join(",");
  const cb = useRef(onEvent);
  cb.current = onEvent;
  const [status, setStatus] = useState("connecting");
  useEffect(() => {
    if (!key) return;
    const es = new EventSource(BASE() + "events?topics=" + encodeURIComponent(key), { withCredentials: true });
    es.onopen = () => setStatus("open");
    es.onerror = () => setStatus(es.readyState === 2 ? "closed" : "connecting");
    es.onmessage = (e) => {
      try {
        const ev = JSON.parse(e.data);
        if (ev.type === "hello") return setStatus("open");
        cb.current?.(ev.type, ev.data, ev);
      } catch {}
    };
    return () => es.close();
  }, [key]);
  return status;
}
