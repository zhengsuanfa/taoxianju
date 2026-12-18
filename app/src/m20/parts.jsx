// #20 共用小部件：成品预览（矢量 SVG）、字体加载闸门、印前状态、页签。
import React, { useMemo } from "react";
import { CheckCircle2, AlertTriangle, XCircle, RotateCw } from "lucide-react";
import { go } from "../lib/router.js";
import { Btn, Chip, Loading, cx } from "../ui/kit.jsx";
import { SubTabs } from "../ui/owner.jsx";
import { toSVG } from "./svg.js";
import { useFonts } from "./data.js";

export const TABS = [
  ["海报与菜单", "w/studio"],
  ["小红书图文", "w/studio/posts"],
  ["标识与来源", "w/studio/audit"],
];

export function StudioTabs({ path }) {
  const i = path.startsWith("w/studio/audit") ? 2 : path.startsWith("w/studio/post") ? 1 : 0;
  return <SubTabs items={TABS} active={i} onChange={(k) => go(k)} />;
}

/**
 * 成品预览：直接把图层文档画成 SVG（与导出的 PNG / PDF 同一份矢量）。
 * guides = { bleed, trim, safe, marks }；trimOnly 时只显示成品范围（不含出血）。
 */
export function Preview({ doc, guides, trimOnly, className, label, onPick, style }) {
  const svg = useMemo(() => (doc ? toSVG(doc, { mode: "path", guides, withBleed: !trimOnly }) : ""), [doc, guides, trimOnly]);
  if (!doc) return null;
  const b = trimOnly ? 0 : doc.bleed;
  const ratio = `${doc.trim.w + 2 * b} / ${doc.trim.h + 2 * b}`;
  return (
    <div
      className={cx("s20-pv", className)}
      style={{ aspectRatio: ratio, ...style }}
      role="img"
      aria-label={label || doc.name}
      onClick={
        onPick
          ? (e) => {
              const t = e.target.closest?.("[data-key],[data-price],[data-item],#ai-mark");
              if (t) onPick(t.getAttribute("data-key") ? { key: t.getAttribute("data-key") } : t.getAttribute("data-price") ? { price: t.getAttribute("data-price") } : t.getAttribute("data-item") ? { item: t.getAttribute("data-item") } : { mark: true });
            }
          : undefined
      }
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** 字体加载闸门：两款开源字体约 23 MB，首次打开需要几秒 */
export function FontGate({ children }) {
  const f = useFonts();
  if (f.ready) return children;
  if (f.error)
    return (
      <div className="s20-gate" role="alert">
        <XCircle size={28} />
        <b>字体没有加载成功</b>
        <p className="muted">版面里的文字要用两款开源字体排成矢量，字体读取失败：{f.error.message}</p>
        <Btn variant="ghost" onClick={f.retry}>
          <RotateCw size={16} /> 重新加载
        </Btn>
      </div>
    );
  return (
    <div className="s20-gate">
      <Loading label="正在加载排版字体（毛笔字与黑体，首次约 23 MB）…" />
    </div>
  );
}

export const STATUS_ICON = {
  pass: <CheckCircle2 size={17} aria-label="通过" />,
  warn: <AlertTriangle size={17} aria-label="提示" />,
  fail: <XCircle size={17} aria-label="需修改" />,
};

/** 印前状态小标签 */
export function ReadyChip({ pf, print = true }) {
  if (!pf) return <Chip tone="gray">检查中</Chip>;
  if (pf.ready)
    return (
      <Chip tone="green" className="s20-ready">
        <CheckCircle2 size={14} /> {print ? "可交印" : "可发布"}
      </Chip>
    );
  if (pf.fails)
    return (
      <Chip tone="red">
        <XCircle size={14} /> {pf.fails} 项需修改
      </Chip>
    );
  return (
    <Chip tone="orange">
      <AlertTriangle size={14} /> {pf.warns} 项提示
    </Chip>
  );
}

/** 检查清单 */
export function CheckList({ pf, onAction, compact }) {
  if (!pf) return null;
  return (
    <ul className={cx("s20-checks", compact && "is-compact")}>
      {pf.items.map((it) => (
        <li key={it.id} className={"is-" + it.status}>
          <span className="s20-checks__i">{STATUS_ICON[it.status]}</span>
          <div>
            <b>{it.label}</b>
            <span>{it.detail}</span>
            {it.rows && it.rows.length > 1 && !compact && (
              <span className="s20-checks__rows">
                {it.rows.map((r) => (
                  <em key={r.id} className={r.ok === false ? "bad" : ""}>
                    {r.label.replace(/^.*?·\s*/, "")} {r.dpi ? Math.floor(r.dpi) + " dpi" : ""}
                  </em>
                ))}
              </span>
            )}
          </div>
          {onAction && it.status === "fail" && it.id === "price" && (
            <Btn size="sm" variant="soft" onClick={() => onAction("syncPrices")}>
              同步菜单价
            </Btn>
          )}
          {onAction && it.fix === "appendAi" && (
            <Btn size="sm" variant="soft" onClick={() => onAction("appendAi")}>
              补上说明
            </Btn>
          )}
        </li>
      ))}
    </ul>
  );
}

export const fmtTime = (t) => {
  if (!t) return "";
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const fmtBytes = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
