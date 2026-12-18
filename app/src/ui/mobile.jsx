// 手机端外壳（顾客点单、街坊会员、店主手机工具共用）。
// 手机上铺满屏幕；电脑上居中显示 430 宽的手机画面，右侧给出「用手机扫码打开本页」的二维码。
import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { ChevronLeft } from "lucide-react";
import { cx, Btn, Chip } from "./kit.jsx";
import { back, go } from "../lib/router.js";
import { isBig, setBig } from "../lib/device.js";
import "./mobile.css";

export const LAN = () => window.__LAN_ORIGIN__ || "";

/** 本页在手机上能打开的地址（npm run demo 时用局域网地址） */
export function phoneUrl(hash = location.hash) {
  const origin = LAN() || location.origin;
  return origin + location.pathname + hash;
}

export function useQr(text, size = 240) {
  const [src, set] = useState("");
  useEffect(() => {
    if (!text) return;
    QRCode.toDataURL(text, { width: size, margin: 1, color: { dark: "#10264B", light: "#FFFFFF" } }).then(set, () => set(""));
  }, [text, size]);
  return src;
}

export function MobileShell({ children, className, side = true, bottomPad = true }) {
  const [wide, setWide] = useState(() => innerWidth >= 900);
  useEffect(() => {
    const f = () => setWide(innerWidth >= 900);
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  return (
    <div className={cx("mshell", wide && "mshell--wide")}>
      <div className={cx("mphone", bottomPad && "mphone--pad", className)}>{children}</div>
      {wide && side && <PhoneSide />}
    </div>
  );
}

function PhoneSide() {
  const [url, setUrl] = useState(phoneUrl());
  useEffect(() => {
    const f = () => setUrl(phoneUrl());
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const qr = useQr(url, 220);
  const local = /\/\/(127\.|localhost)/.test(url);
  return (
    <aside className="mside" aria-label="用手机打开">
      <img className="mside__logo" src="art/logo-ink.png" alt="陶仙居" />
      <p className="mside__t">手机页面 · 用微信扫一扫打开</p>
      {qr && <img className="mside__qr" src={qr} alt="本页二维码" />}
      <code className="mside__url">{url.replace(/^https?:\/\//, "")}</code>
      {local && <p className="mside__warn">当前是本机地址，手机扫不开。现场演示请用 npm run demo 启动（同一 Wi-Fi 下可扫码）。</p>}
      <a className="mside__back" href="#/">← 演示目录</a>
    </aside>
  );
}

/** 店招头部：江城插画 + 陶仙居字标 + 店印 + 营业状态 + 大字版开关 */
export function Mast({ sub = "鱼 籽 炸 酱 面", right, status = "营业中" }) {
  const [big, set] = useState(isBig());
  return (
    <header className="mast">
      <div className="mast__art" aria-hidden="true" />
      <a className="mast__brand" href="#/" aria-label="陶仙居 · 返回演示目录">
        <img src="art/logo-ink.png" alt="陶仙居" />
        <span className="seal">陶</span>
      </a>
      <p className="mast__sub">{sub}</p>
      <div className="mast__chips">
        {status && <Chip tone="green">{status}</Chip>}
        <button
          className="mast__big"
          aria-pressed={big}
          onClick={() => {
            setBig(!big);
            set(!big);
          }}
        >
          {big ? "恢复标准版" : "Aa 大字版"}
        </button>
      </div>
      {right && <div className="mast__right">{right}</div>}
    </header>
  );
}

/** 页头：返回 + 居中标题 */
export function MHead({ title, backTo = "", onBack, right, art = true }) {
  return (
    <header className={cx("mhead", art && "mhead--art")}>
      <button className="mhead__back" onClick={onBack || (() => back(backTo))} aria-label="返回">
        <ChevronLeft size={26} />
      </button>
      <h1>{title}</h1>
      <div className="mhead__r">{right}</div>
    </header>
  );
}

/** 顾客端底部三栏导航：点菜 · 订单 · 会员 */
export function CustomerTabs({ active, query }) {
  const items = [
    ["点菜", "m/menu"],
    ["订单", "m/orders"],
    ["会员", "m/club"],
  ];
  return (
    <nav className="ctabs" aria-label="点单导航">
      {items.map(([t, p], i) => (
        <button key={p} className={cx("ctabs__i", i === active && "is-on")} aria-current={i === active ? "page" : undefined} onClick={() => i !== active && go(p, query)}>
          {t}
        </button>
      ))}
    </nav>
  );
}

/** 固定在底部的按钮栏：a 次按钮，b 主按钮 */
export function BottomBar({ children, className }) {
  return <div className={cx("mbar", className)}>{children}</div>;
}
export function BarButtons({ a, onA, b, onB, bDisabled, aVariant = "ghost", bVariant = "primary" }) {
  return (
    <BottomBar>
      {a && (
        <Btn variant={aVariant} size="lg" onClick={onA} className={b ? "mbar__a" : "mbar__full"}>
          {a}
        </Btn>
      )}
      {b && (
        <Btn variant={bVariant} size="lg" onClick={onB} disabled={bDisabled} className={a ? "mbar__b" : "mbar__full"}>
          {b}
        </Btn>
      )}
    </BottomBar>
  );
}

/** 店主手机工具顶部的身份条 */
export function OwnerStrip({ tag = "仅店主本人可见", name }) {
  return (
    <div className="ostrip">
      <img src="art/icon/shop.png" alt="" />
      <b>{name || "陶仙居 · 店主"}</b>
      <Chip tone="green">{tag}</Chip>
    </div>
  );
}

/** 灰色小字说明 */
export const Note = ({ children, className }) => <p className={cx("mnote", className)}>{children}</p>;

/** 区块标题：左大字右小字 */
export const Deck = ({ title, right }) => (
  <div className="deck">
    <h2>{title}</h2>
    {right && <span>{right}</span>}
  </div>
);
