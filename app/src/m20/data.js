// #20 数据：成品列表、当前菜单（实时订阅 menu:<店铺>，#17 改价 / 售罄后这里立刻知道）、字体加载状态。
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useEvents } from "../lib/api.js";
import { loadFonts, fontsReady } from "./fonts.js";
import { useOwner } from "../ui/owner.jsx";

/** 成品 + 菜单；menuChanged 记录最近一次菜单变动（用于提示「价格同步自当前菜单」） */
export function useStudio() {
  const [state, set] = useState({ pieces: null, bundle: null, catalog: [], shopId: "", error: null, loading: true });
  const [menu, setMenu] = useState({ items: null, error: null, changedAt: 0, change: null });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    set((s) => ({ ...s, loading: true, error: null }));
    try {
      const [j, m] = await Promise.all([api.get("studio"), api.get("studio/menu")]);
      if (n !== seq.current) return;
      set({ pieces: j.pieces, bundle: j.bundle, catalog: j.catalog, shopId: j.shopId, error: null, loading: false });
      setMenu((x) => ({ ...x, items: m.items, error: null }));
    } catch (e) {
      if (n === seq.current) set((s) => ({ ...s, loading: false, error: e }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const reloadMenu = useCallback(async () => {
    try {
      const m = await api.get("studio/menu");
      setMenu((x) => ({ ...x, items: m.items, error: null }));
    } catch (e) {
      setMenu((x) => ({ ...x, error: e }));
    }
  }, []);
  // 实时：菜单改价 / 售罄 / 改名（#17 菜单管理）→ 重新核对价格；别的窗口保存了成品 → 重新读取
  const { owner } = useOwner();
  const live = useEvents(state.shopId ? ["menu:" + state.shopId, owner ? "owner:" + owner.id : ""] : [], (type, data) => {
    if (type === "studio.saved") return load();
    if (type !== "menu") return;
    setMenu((x) => ({ ...x, changedAt: Date.now(), change: data?.change || data || null }));
    reloadMenu();
  });
  const replace = useCallback((row) => set((s) => ({ ...s, pieces: s.pieces?.map((p) => (p.piece === row.piece ? row : p)), bundle: row.piece === "bundle" ? row : s.bundle })), []);
  return { ...state, menu, reload: load, reloadMenu, replace, live };
}

/** 字体加载（约 23 MB，只加载一次，浏览器会缓存） */
export function useFonts() {
  const [s, set] = useState({ ready: fontsReady(), error: null });
  const tick = useRef(0);
  const retry = useCallback(() => {
    const n = ++tick.current;
    set({ ready: fontsReady(), error: null });
    loadFonts()
      .then(() => n === tick.current && set({ ready: true, error: null }))
      .catch((e) => n === tick.current && set({ ready: false, error: e }));
  }, []);
  useEffect(() => {
    if (!fontsReady()) retry();
  }, [retry]);
  return { ...s, retry };
}

/** 海报上的点单二维码指向打包自取页（演示时用局域网地址，手机能扫开） */
export function orderUrl() {
  const origin = window.__LAN_ORIGIN__ || location.origin;
  return origin + location.pathname.replace(/[^/]*$/, "") + "#/m/menu?mode=pack";
}

/** 合成渲染上下文 */
export const renderCtx = () => ({ orderUrl: orderUrl() });
