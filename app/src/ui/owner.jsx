// 店主工作台外壳（电脑端 1440 设计稿）：顶部全局导航 + 标题行 + 子页签 + 经营摘要卡 + 底部江城色带。
// 所有店主页面都包在 <OwnerGate> 里：未登录先登录，账本等数据只按当前店主账户读取。
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Bell, LogOut } from "lucide-react";
import { api, useEvents } from "../lib/api.js";
import { go } from "../lib/router.js";
import { cx, Btn, Chip, toast } from "./kit.jsx";
import { AiPill } from "./ai-ui.jsx";
import "./owner.css";

/* ---------- 登录状态 ---------- */
const Ctx = createContext({ owner: null, ready: false, refresh() {}, logout() {} });
export const useOwner = () => useContext(Ctx);

export function OwnerProvider({ children }) {
  const [state, set] = useState({ owner: null, ready: false });
  async function refresh() {
    try {
      const j = await api.get("auth/me");
      set({ owner: j.owner, ready: true });
    } catch {
      set({ owner: null, ready: true });
    }
  }
  async function logout() {
    await api.post("auth/logout").catch(() => {});
    set({ owner: null, ready: true });
  }
  useEffect(() => {
    refresh();
    const f = () => refresh();
    addEventListener("txj:login-needed", f);
    return () => removeEventListener("txj:login-needed", f);
  }, []);
  return <Ctx.Provider value={{ ...state, refresh, logout }}>{children}</Ctx.Provider>;
}

/** 未登录时显示登录卡片；compact = 手机端样式 */
export function OwnerGate({ children, compact }) {
  const { owner, ready } = useOwner();
  if (!ready) return <div className="ogate"><span className="spin" /></div>;
  if (!owner) return <LoginCard compact={compact} />;
  return children;
}

// 演示账户（测试口令，见 README「演示账户」）
const DEMO = { login: "taoxianju", password: "txj-demo-2026" };

export function LoginCard({ compact }) {
  const { refresh } = useOwner();
  const [f, setF] = useState({ login: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e, creds = f) {
    e?.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api.post("auth/login", creds);
      await refresh();
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={cx("ogate", compact && "ogate--m")}>
      <form className="login" onSubmit={submit}>
        <img src="art/logo-ink.png" alt="陶仙居" className="login__logo" />
        <h1>店主工作台</h1>
        <p className="muted">后厨、账本、评价、会员数据只对本店店主账户开放。</p>
        <label>
          账号
          <input autoComplete="username" value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} placeholder="店主账号" />
        </label>
        <label>
          口令
          <input type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="口令" />
        </label>
        {err && <p className="bad">{err}</p>}
        <Btn type="submit" size="lg" block disabled={busy || !f.login || !f.password}>
          登录
        </Btn>
        <Btn variant="soft" block disabled={busy} onClick={(e) => submit(e, DEMO)}>
          使用演示店主账户登录
        </Btn>
        <a className="login__back" href="#/">
          ← 返回演示目录
        </a>
      </form>
    </div>
  );
}

/* ---------- 顶部导航 ---------- */
export const MODULES = [
  ["点单", "w/kitchen", ["w/kitchen", "w/menu", "w/tables", "w/orders"]],
  ["账本", "w/ledger", ["w/ledger"]],
  ["评价", "w/reviews", ["w/reviews"]],
  ["图文", "w/studio", ["w/studio"]],
  ["会员", "w/members", ["w/members"]],
];

/** 提示音（新订单、差评提醒） */
export function chime(kind = "order") {
  try {
    const ac = (chime.ac ||= new (window.AudioContext || window.webkitAudioContext)());
    const notes = kind === "alert" ? [880, 660, 880] : [660, 880];
    notes.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = f;
      o.type = "sine";
      g.gain.setValueAtTime(0.0001, ac.currentTime + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + i * 0.16 + 0.15);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + i * 0.16);
      o.stop(ac.currentTime + i * 0.16 + 0.16);
    });
  } catch {}
}

/** 系统通知（店主允许后，切到别的窗口也能看到差评提醒） */
export function notify(title, body) {
  try {
    if (!("Notification" in window)) return;
    if (Notification.permission === "granted") new Notification(title, { body, icon: "art/icon/xiaotao.png" });
  } catch {}
}

export function OwnerShell({ title, sub, actions, children, path = "", tabs }) {
  const { owner, logout } = useOwner();
  const [alerts, setAlerts] = useState(() => Number(sessionStorage.getItem("txj.alerts") || 0));
  useEvents(owner ? ["owner:" + owner.id] : [], (type, data) => {
    if (type === "review.bad") {
      const n = alerts + 1;
      setAlerts(n);
      sessionStorage.setItem("txj.alerts", n);
      chime("alert");
      notify("陶仙居 · 新差评", data?.text || "");
      toast("新差评 " + (data?.id || "") + "：" + (data?.text || "").slice(0, 24), "bad");
    }
  });
  const active = MODULES.findIndex(([, , ps]) => ps.some((p) => path === p || path.startsWith(p + "/")));
  return (
    <div className="owner">
      <header className="onav">
        <a className="onav__brand" href="#/" title="返回演示目录">
          <img src="art/logo-ink.png" alt="陶仙居" />
          <span className="seal">陶</span>
        </a>
        <span className="onav__sep" />
        <span className="onav__t">店主工作台</span>
        <nav className="onav__mods" aria-label="模块">
          {MODULES.map(([t, p], i) => (
            <button key={p} className={cx("onav__m", i === active && "is-on")} aria-current={i === active ? "page" : undefined} onClick={() => go(p)}>
              {t}
            </button>
          ))}
        </nav>
        <AiPill />
        <button
          className="onav__msg"
          onClick={() => {
            setAlerts(0);
            sessionStorage.setItem("txj.alerts", 0);
            go("w/reviews", { filter: "bad" });
          }}
          title="差评提醒"
        >
          <Bell size={16} />
          消息
          {alerts > 0 && <i>{alerts}</i>}
        </button>
        <div className="onav__me">
          <img src="art/icon/xiaotao.png" alt="" />
          <span>{owner?.name || "店主"}</span>
          <button onClick={logout} title="退出登录" aria-label="退出登录">
            <LogOut size={15} />
          </button>
        </div>
      </header>
      <main className="omain">
        <div className="otitle">
          <h1>{title}</h1>
          {sub && <Chip tone="soft">{sub}</Chip>}
          <div className="otitle__sp" />
          {actions}
        </div>
        {tabs}
        {children}
      </main>
      <footer className="ofoot">
        <span>陶仙居鱼籽炸酱面 / 青花江城</span>
        <span className="muted">模拟数据仅用于演示 · 图片为 AI 生成</span>
      </footer>
    </div>
  );
}

/** 子页签 */
export function SubTabs({ items, active, onChange }) {
  return (
    <div className="osub" role="tablist">
      {items.map(([t, k], i) => (
        <button key={k || t} role="tab" aria-selected={i === active} className={cx("osub__i", i === active && "is-on")} onClick={() => onChange?.(k, i)}>
          {t}
        </button>
      ))}
    </div>
  );
}

/** 经营摘要卡：第一张深蓝夜景，其余白卡 + 插画图标。items: [[标题, 数值, 图标, 颜色]] */
export function Kpis({ items }) {
  return (
    <div className="okpis">
      {items.map(([t, v, icon, tone], i) => (
        <div key={t} className={cx("okpi", !i && "okpi--hero")}>
          <span className="okpi__t">{t}</span>
          <b className={cx("okpi__v", tone && "is-" + tone)}>{v}</b>
          {i > 0 && icon && <img src={`art/icon/${icon}.png`} alt="" />}
        </div>
      ))}
    </div>
  );
}

/** 工作台卡片：标题 + 右上角操作 + 分隔线 */
export function Card({ title, action, children, className, bodyClass }) {
  return (
    <section className={cx("ocard", className)}>
      {(title || action) && (
        <div className="ocard__h">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      <div className={cx("ocard__b", bodyClass)}>{children}</div>
    </section>
  );
}

/** 表格：cols = [[标题, 宽度, 对齐]]，rows = 二维数组或 React 行 */
export function Table({ cols, children, className }) {
  return (
    <div className={cx("otable", className)} role="table">
      <div className="otable__h" role="row" style={{ gridTemplateColumns: cols.map((c) => c[1] || "1fr").join(" ") }}>
        {cols.map(([t, , align]) => (
          <span key={t} role="columnheader" style={{ textAlign: align || "left" }}>
            {t}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}
export function Tr({ cols, children, className, onClick, active }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={cx("otable__r", active && "is-on", className)} role="row" onClick={onClick} style={{ gridTemplateColumns: cols.map((c) => c[1] || "1fr").join(" ") }}>
      {children}
    </Tag>
  );
}
