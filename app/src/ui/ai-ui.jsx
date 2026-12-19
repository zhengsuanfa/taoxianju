// 模型相关的共用界面：连接状态、来源徽标、思考中动画、流式文字、数字滚动。
import React, { useEffect, useRef, useState } from "react";
import { Sparkles, LoaderCircle, ListChecks } from "lucide-react";
import { aiStatus, onAiStatus, lastAiStatus, AI_MESSAGES } from "../ai.js";

/** 读取模型连接状态（全站共享缓存） */
export function useAiStatus() {
  const [s, set] = useState(lastAiStatus());
  useEffect(() => {
    let live = true;
    aiStatus().then((x) => live && set(x));
    const off = onAiStatus((x) => live && set(x));
    return () => {
      live = false;
      off();
    };
  }, []);
  return s;
}

/** 顶栏的全局状态小药丸 */
export function AiPill() {
  const s = useAiStatus();
  const on = s?.configured;
  const label = !s ? "模型连接中…" : on ? `SAIG · ${s.model}` : "规则版本";
  const title = !s ? "" : on ? `已连接 ${s.baseHost} 的 ${s.model}，页面通过本机后端调用` : `模型未连接：${AI_MESSAGES[s.reason] || s.reason}，各功能使用本机规则版本`;
  return (
    <span className={"ai-pill" + (on ? " on" : s ? " off" : "")} title={title} role="status" aria-label={title || label}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * 每条结果旁的来源徽标。
 * @param {{ source?: "ai"|"rule"|"pending", model?: string, ms?: number, error?: {friendly?:string,message?:string}, label?: string }} p
 */
export function AiBadge({ source = "ai", model, ms, error, label }) {
  if (source === "pending")
    return (
      <span className="ai-badge pending" role="status">
        <LoaderCircle aria-hidden="true" />
        {label || "SAIG 模型生成中"}
      </span>
    );
  if (source === "rule")
    return (
      <span className="ai-badge rule" title={error ? "模型暂不可用：" + (error.friendly || error.message) : "本机规则版本"}>
        <ListChecks aria-hidden="true" />
        {label || "规则版本"}
        {error && <em>· {error.friendly || error.message}</em>}
      </span>
    );
  return (
    <span className="ai-badge ai" title={model ? "由 SAIG 大模型 " + model + " 生成" : "由 SAIG 大模型生成"}>
      <Sparkles aria-hidden="true" />
      {label || "SAIG"}
      {model ? " · " + model : ""}
      {Number.isFinite(ms) && <em>{(ms / 1000).toFixed(1)}s</em>}
    </span>
  );
}

/** 等待模型时的动画：发光圆点 + 骨架行 */
export function Thinking({ label = "SAIG 正在思考…", lines = 3, compact = false }) {
  return (
    <div className={"ai-thinking" + (compact ? " compact" : "")} role="status" aria-live="polite">
      <div className="orb" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="txt">
        <b>{label}</b>
        {!compact &&
          Array.from({ length: lines }, (_, i) => <span key={i} className="skeleton" style={{ width: 92 - i * 17 + "%" }} />)}
      </div>
    </div>
  );
}

/** 流式文字：结尾带闪烁光标 */
export function StreamText({ text, streaming, as: Tag = "div", className = "" }) {
  return (
    <Tag className={"stream-text " + className + (streaming ? " streaming" : "")} aria-busy={streaming || undefined}>
      {text}
    </Tag>
  );
}

/** 数字从 0（或上一个值）滚动到目标值 */
export function useCountUp(value, ms = 700) {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !Number.isFinite(value)) {
      setV(value);
      from.current = value;
      return;
    }
    const a = from.current ?? 0, t0 = performance.now();
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      setV(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return v;
}
export function CountUp({ value, digits = 0, prefix = "", suffix = "", ms }) {
  const v = useCountUp(value, ms);
  return (
    <span className="count-up">
      {prefix}
      {Number(v).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}
      {suffix}
    </span>
  );
}
