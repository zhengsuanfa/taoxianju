// 共用控件（顾客手机端与店主工作台都用）。尺寸与配色对应 Figma 原型的组件：按钮、标签、卡片、行、提示、对勾。
import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import "./kit.css";

export const cx = (...a) => a.filter(Boolean).join(" ");

/** 按钮：variant = primary（蓝底）| ghost（白底蓝字描边）| danger（浅红）| soft（浅蓝）| plain */
export function Btn({ variant = "primary", size = "md", block, className, children, ...p }) {
  return (
    <button type="button" className={cx("btn", "btn--" + variant, "btn--" + size, block && "btn--block", className)} {...p}>
      {children}
    </button>
  );
}

/** 小标签：tone = blue | soft | orange | green | red | gray | gold */
export function Chip({ tone = "soft", className, children, ...p }) {
  return (
    <span className={cx("chip", "chip--" + tone, className)} {...p}>
      {children}
    </span>
  );
}

/** 白色卡片 */
export function Pane({ className, children, as: Tag = "section", ...p }) {
  return (
    <Tag className={cx("pane", className)} {...p}>
      {children}
    </Tag>
  );
}

/** 键值行：左标题、右数值，可点击 */
export function KV({ k, v, strong, onClick, arrow, className }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={cx("kv", onClick && "kv--btn", className)} onClick={onClick}>
      <span className="kv__k">{k}</span>
      <span className={cx("kv__v", strong && "kv__v--strong")}>{v}</span>
      {(arrow || onClick) && <span className="kv__a" aria-hidden="true">›</span>}
    </Tag>
  );
}

/** 小陶提示条（浅蓝底 + 小陶图标） */
export function Tell({ children, icon = "xiaotao", className }) {
  return (
    <div className={cx("tell", className)}>
      <img src={`art/icon/${icon}.png`} alt="" />
      <div>{children}</div>
    </div>
  );
}

/** 绿色对勾圆 */
export function Tick({ size = 38 }) {
  return (
    <span className="tick" style={{ width: size, height: size, fontSize: Math.round(size * 0.55) }} aria-hidden="true">
      ✓
    </span>
  );
}

/** 金额（橙色粗体） */
export function Money({ v, className, sign = "" }) {
  const n = Number(v) || 0;
  const s = Number.isInteger(n) ? n.toLocaleString("zh-CN") : n.toFixed(2);
  return <span className={cx("money", className)}>{sign}¥{s}</span>;
}
export const yuan = (v) => {
  const n = Number(v) || 0;
  return "¥" + (Number.isInteger(n) ? n.toLocaleString("zh-CN") : n.toFixed(2));
};

/** 图片：菜品配图都是 AI 生成，统一加 alt */
export function Pic({ src, alt = "", className, dim }) {
  return <img className={cx("pic", dim && "pic--dim", className)} src={src} alt={alt} loading="lazy" />;
}

/** 弹窗 */
export function Dialog({ title, onClose, children, width = 520, footer }) {
  const ref = useRef();
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose?.();
    addEventListener("keydown", k);
    ref.current?.focus();
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="dialog__in" style={{ width }} ref={ref} tabIndex={-1}>
        <header className="dialog__h">
          <h3>{title}</h3>
          {onClose && (
            <button className="dialog__x" onClick={onClose} aria-label="关闭">
              <X size={20} />
            </button>
          )}
        </header>
        <div className="dialog__b">{children}</div>
        {footer && <footer className="dialog__f">{footer}</footer>}
      </div>
    </div>
  );
}

/* ---------- 全局提示 ---------- */
let pushToast = () => {};
export function toast(msg, tone = "") {
  pushToast({ msg, tone, id: Math.random() });
}
export function Toaster() {
  const [list, set] = useState([]);
  useEffect(() => {
    pushToast = (t) => {
      set((l) => [...l.slice(-2), t]);
      setTimeout(() => set((l) => l.filter((x) => x.id !== t.id)), 3200);
    };
    return () => (pushToast = () => {});
  }, []);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={cx("toast", t.tone && "toast--" + t.tone)}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

/** 空状态 */
export function Empty({ icon = "xiaotao", title, children }) {
  return (
    <div className="empty">
      <img src={`art/icon/${icon}.png`} alt="" />
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  );
}

/** 加载中 */
export function Loading({ label = "加载中…" }) {
  return (
    <div className="loading" role="status">
      <span className="spin" aria-hidden="true" />
      {label}
    </div>
  );
}

/** 「AI 生成」披露角标（图片、海报、图文统一用） */
export function AiMark({ className, children = "AI 生成" }) {
  return <span className={cx("aimark", className)}>{children}</span>;
}
