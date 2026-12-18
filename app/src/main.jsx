// 入口：哈希路由 + 外壳选择。
//   #/            演示目录
//   #/m/...       顾客手机端（扫码点单 #17、街坊会员 #21）
//   #/o/...       店主手机端（语音记账 #18、差评提醒 #19），需登录
//   #/w/...       店主电脑工作台（后厨 / 菜单 #17、账本 #18、评价 #19、图文 #20、会员 #21），需登录
// ?reset=17 之类的参数：演示前把该题的服务端数据和本机状态恢复到初始示例（导航页「重置本题」使用）。
import React, { Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useRoute, match } from "./lib/router.js";
import { api } from "./lib/api.js";
import { applyBig, clearDevice } from "./lib/device.js";
import { aiStatus } from "./ai.js";
import { Toaster, Loading } from "./ui/kit.jsx";
import { MobileShell } from "./ui/mobile.jsx";
import { OwnerProvider, OwnerGate } from "./ui/owner.jsx";
import { Start } from "./start/Start.jsx";
import { routes as r17 } from "./m17/index.jsx";
import { routes as r18 } from "./m18/index.jsx";
import { routes as r19 } from "./m19/index.jsx";
import { routes as r20 } from "./m20/index.jsx";
import { routes as r21 } from "./m21/index.jsx";
import "./ui/tokens.css";
import "./app.css";

const ROUTES = [...r17, ...r18, ...r19, ...r20, ...r21];

function resolve(path) {
  for (const r of ROUTES) {
    const params = match(r.path, path);
    if (params) return { ...r, params };
  }
  return null;
}

// 截图模式（?capture）与系统「减少动态效果」：关闭动画
const qs = new URLSearchParams(location.search);
if (qs.has("capture") || matchMedia("(prefers-reduced-motion: reduce)").matches) document.documentElement.classList.add("calm");
applyBig();

function useReset() {
  const [ready, set] = useState(!qs.has("reset"));
  useEffect(() => {
    if (ready) return;
    const scope = qs.get("reset") || "all";
    clearDevice(scope);
    api
      .post("demo/reset", { scope })
      .catch(() => {})
      .finally(() => {
        qs.delete("reset");
        const rest = qs.toString();
        history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
        set(true);
      });
  }, [ready]);
  return ready;
}

function App() {
  const { path, query } = useRoute();
  const ready = useReset();
  const r = resolve(path);
  useEffect(() => {
    document.title = (r?.title ? r.title + " · " : "") + "陶仙居";
    window.scrollTo(0, 0);
  }, [path]);
  if (!ready) return <Loading label="正在恢复演示数据…" />;
  if (!path || !r) return <Start missing={path && !r ? path : ""} />;
  const Page = r.page;
  const node = (
    <Suspense fallback={<Loading label="正在打开…" />}>
      <Page params={r.params} query={query} path={path} />
    </Suspense>
  );
  const area = path.split("/")[0];
  if (area === "m") return <MobileShell bottomPad={r.pad !== false}>{node}</MobileShell>;
  if (area === "o")
    return (
      <MobileShell bottomPad={r.pad !== false}>
        <OwnerGate compact>{node}</OwnerGate>
      </MobileShell>
    );
  if (area === "w") return <OwnerGate>{node}</OwnerGate>;
  return node;
}

aiStatus();
const el = document.getElementById("root");
(window.__txjRoot ||= createRoot(el)).render(
  <OwnerProvider>
    <App key="app" />
    <Toaster />
  </OwnerProvider>,
);
