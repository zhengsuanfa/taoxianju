// #19 共用小部件：分类标签、检查结果、语气切换、处理记录时间线、时间格式、店主事件订阅。
import React from "react";
import { ShieldCheck, ShieldAlert, TriangleAlert, Check } from "lucide-react";
import { Chip, cx } from "../ui/kit.jsx";
import { useEvents } from "../lib/api.js";
import { useOwner } from "../ui/owner.jsx";
import "./m19.css";

export const LABEL = { good: ["好评", "green"], mid: ["中评", "orange"], bad: ["差评", "red"] };
export const STATUS = { pending: ["待回复", "orange"], replied: ["已回复", "green"] };
export const TONES = [
  ["natural", "自然"],
  ["short", "简短"],
  ["sincere", "诚恳"],
];

export function LabelChip({ label, prefix = "", className }) {
  const [t, tone] = LABEL[label] || ["未分类", "gray"];
  return (
    <Chip tone={tone} className={cx("r19-lab", className)}>
      {t}
      {prefix && <span className="r19-lab__no">{prefix}</span>}
    </Chip>
  );
}

/** 分类来源：规则 / 模型 */
export function SourceTag({ source, model }) {
  return (
    <span className={cx("r19-src", source === "ai" && "is-ai")} title={source === "ai" ? "SAIG 模型分类" + (model ? "（" + model + "）" : "") : "规则版本分类"}>
      {source === "ai" ? "模型" : "规则"}
    </span>
  );
}

/* ---------- 时间（北京时间） ---------- */
const F = (o) => new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour12: false, ...o });
const fHM = F({ hour: "2-digit", minute: "2-digit" });
const fHMS = F({ hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" });
export const hm = (ts) => (ts ? fHM.format(ts) : "");
export const hms = (ts) => (ts ? fHMS.format(ts) : "");
export function dayTag(ts) {
  if (!ts) return "";
  const d = fDay.format(ts), t = fDay.format(Date.now()), y = fDay.format(Date.now() - 86400000);
  if (d === t) return "今天";
  if (d === y) return "昨天";
  return `${+d.slice(5, 7)}月${+d.slice(8, 10)}日`;
}
export const when = (ts) => (dayTag(ts) === "今天" ? hm(ts) : dayTag(ts) + " " + hm(ts));
export const stars = (n) => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");
export const shortPlatform = (p = "") => p.replace(/（模拟）/, "");

/** 发送前检查的结果 */
export function CheckLine({ check, align = "left", className }) {
  if (!check) return null;
  const warn = check.warnings || [];
  const block = check.blocking || [];
  return (
    <div className={cx("r19-check", "is-" + align, className)} role="status" aria-live="polite">
      {check.piiOk ? (
        <p className="ok">
          <ShieldCheck size={16} aria-hidden="true" />
          未发现个人信息
        </p>
      ) : null}
      {block.map((b) => (
        <p key={b.kind} className="bad">
          <ShieldAlert size={16} aria-hidden="true" />
          {b.label}
          {b.words?.length ? "：" + b.words.slice(0, 3).join("、") : ""}
        </p>
      ))}
      {warn.map((w) => (
        <p key={w.kind} className="warn">
          <TriangleAlert size={15} aria-hidden="true" />
          {w.label}
          {w.kind === "cliche" && w.words?.length ? "：" + w.words.slice(0, 3).join("、") : ""}
          {w.kind === "generic" && w.words?.length ? "，可以提一下" + w.words.slice(0, 2).join("、") : ""}
        </p>
      ))}
    </div>
  );
}

/** 回复语气切换 */
export function ToneSwitch({ value, onChange, disabled }) {
  return (
    <div className="r19-tone" role="radiogroup" aria-label="回复语气">
      {TONES.map(([k, t]) => (
        <button key={k} role="radio" aria-checked={value === k} className={cx(value === k && "is-on")} disabled={disabled} onClick={() => value !== k && onChange(k)}>
          {t}
        </button>
      ))}
    </div>
  );
}

/* ---------- 处理记录 ---------- */
const LOG_NAME = {
  received: "收到评价",
  masked: "个人信息打码",
  classified: "分类",
  alerted: "提醒店主",
  drafted: "生成草稿",
  edited: "店主修改",
  previewed: "发送前检查",
  refused: "拒绝生成评价",
  confirmed: "店主确认",
  sent: "模拟发送",
};
export function logText(l) {
  const name = LOG_NAME[l.t] || l.t;
  if (l.t === "classified") return `${name}（${l.source === "ai" ? "模型" : "规则"}）：${LABEL[l.label]?.[0] || ""}`;
  if (l.t === "alerted") return `${name}${l.via === "import" ? "（导入时）" : ""}${Number.isFinite(l.ms) ? `，用时 ${l.ms} 毫秒` : ""}`;
  if (l.t === "drafted") {
    const src = l.source === "ai" ? "模型" + (l.model ? " " + l.model : "") : l.source === "template" ? "规则模板 · 示例回复" : "规则";
    return `${name}（${src}${l.tone ? " · " + (TONES.find((x) => x[0] === l.tone)?.[1] || "") : ""}${l.auto ? " · 打开时自动起草" : ""}）`;
  }
  if (l.t === "previewed") return `${name}：${l.ok ? "通过" : "未通过"}`;
  if (l.t === "sent") return `${name}${l.receiptNo ? " · " + l.receiptNo : ""}`;
  if (l.note && (l.t === "masked" || l.t === "refused")) return `${name}：${l.note}`;
  return name;
}

/** 四个关键节点：收到差评 → 提醒店主 → 店主确认 → 模拟发送（时间都是系统里真实记录的） */
export function keySteps(review) {
  const L = review?.log || [];
  const first = (t) => L.find((x) => x.t === t);
  const bad = review?.label === "bad" || first("alerted");
  return [
    [bad ? "收到差评" : "收到评价", first("received")?.at],
    bad ? ["提醒店主", first("alerted")?.at] : null,
    ["店主确认", first("confirmed")?.at],
    ["模拟发送", first("sent")?.at],
  ].filter(Boolean);
}

export function Timeline({ review, compact }) {
  const steps = keySteps(review);
  return (
    <ol className={cx("r19-tl", compact && "is-compact")}>
      {steps.map(([t, at], i) => (
        <li key={t} className={cx(at ? "is-done" : "is-wait")}>
          <span className="r19-tl__dot" aria-hidden="true">
            {at ? <Check size={compact ? 14 : 16} strokeWidth={3} /> : i + 1}
          </span>
          <b>{t}</b>
          <time>{at ? hms(at) : "—"}</time>
        </li>
      ))}
    </ol>
  );
}

export function LogList({ review }) {
  return (
    <ul className="r19-log">
      {(review?.log || []).map((l, i) => (
        <li key={i}>
          <time>
            {dayTag(l.at) !== "今天" ? dayTag(l.at) + " " : ""}
            {hms(l.at)}
          </time>
          <span>
            {logText(l)}
            {l.seed ? <em>示例记录</em> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 订阅当前店主的实时事件（差评提醒、分类进度、发送结果） */
export function useOwnerEvents(fn) {
  const { owner } = useOwner();
  return useEvents(owner ? ["owner:" + owner.id] : [], fn);
}

export const REVIEW_EVENTS = new Set(["review.new", "review.bad", "review.replied", "reviews.classified", "reviews.imported"]);
