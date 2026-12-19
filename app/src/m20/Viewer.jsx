// 大图浏览（设计稿 20.03–20.11）：九件成品逐张看，← → 切换，Esc 返回。
// 默认看排好版的成品（与导出文件同一份矢量）；可切到「底图原图」：预置图（设计阶段生成，原图里的字是模型画的，不用于印刷），
// 或图文换上的 SAIG 现场生成配图（原图不含文字，这里叠一个「AI 生成」角标）。
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { go } from "../lib/router.js";
import { Btn, Loading, cx } from "../ui/kit.jsx";
import { useStudio, renderCtx } from "./data.js";
import { buildDoc, VIEW_ORDER, VIS, photoUrl } from "./scene.js";
import { Preview, FontGate } from "./parts.jsx";
import "./studio.css";

export function ViewerPage({ params, query }) {
  const n = Math.max(1, Math.min(9, Number(params.n) || 1));
  const s = useStudio();
  const [raw, setRaw] = useState(query.raw === "1");
  const piece = VIEW_ORDER[n - 1];
  const row = s.pieces?.find((p) => p.piece === piece);
  const back = row?.kind === "post" ? "w/studio/posts" : "w/studio";

  useEffect(() => {
    const k = (e) => {
      if (e.target.closest?.("input,textarea,select")) return;
      if (e.key === "ArrowLeft" && n > 1) go("w/studio/view/" + (n - 1), undefined, { replace: true });
      if (e.key === "ArrowRight" && n < 9) go("w/studio/view/" + (n + 1), undefined, { replace: true });
      if (e.key === "Escape") go(back);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [n, back]);

  return (
    <div className="s20-view">
      <button className="s20-view__back" onClick={() => go(back)}>
        ‹ 返回图文
      </button>
      <div className="s20-view__top">
        <div className="s20-view__mode" role="radiogroup" aria-label="显示内容">
          <button role="radio" aria-checked={!raw} className={cx(!raw && "is-on")} onClick={() => setRaw(false)}>
            成品
          </button>
          <button role="radio" aria-checked={raw} className={cx(raw && "is-on")} onClick={() => setRaw(true)}>
            底图原图
          </button>
        </div>
        <span className="s20-view__n">{String(n).padStart(2, "0")} / 09</span>
      </div>
      <div className="s20-view__stage">
        {!s.pieces ? (
          s.error ? (
            <p className="s20-view__err">没有读到成品：{s.error.message}</p>
          ) : (
            <Loading />
          )
        ) : raw && row?.photo ? (
          <span className="s20-view__raw">
            <img className="s20-view__img" src={photoUrl(row.photo)} alt={`${row.meta.name} 的配图：SAIG ${row.photo.model} 现场生成（AI 生成）`} />
            <i aria-hidden="true">AI 生成</i>
          </span>
        ) : raw ? (
          <img className="s20-view__img" src={VIS[row.meta.visual].src} alt={`${row.meta.name} 的预置图（设计阶段 AI 生成，原图里的文字为模型绘制，仅作参考）`} />
        ) : (
          <FontGate>
            <Piece row={row} />
          </FontGate>
        )}
      </div>
      <button className="s20-view__nav is-prev" disabled={n <= 1} onClick={() => go("w/studio/view/" + (n - 1), undefined, { replace: true })} aria-label="上一张">
        <ChevronLeft size={18} /> 上一张
      </button>
      <button className="s20-view__nav is-next" disabled={n >= 9} onClick={() => go("w/studio/view/" + (n + 1), undefined, { replace: true })} aria-label="下一张">
        下一张 <ChevronRight size={18} />
      </button>
      <footer className="s20-view__cap">
        <span>
          陶仙居 / {row?.meta?.name || "视觉预览"} ·{" "}
          {raw
            ? row?.photo
              ? `SAIG ${row.photo.model} 现场生成的配图 · ${row.photo.w} × ${row.photo.h} px（AI 生成）`
              : "预置图（设计阶段 AI 生成；原图文字由模型绘制，未用于印刷）"
            : row?.kind === "print"
              ? `${row.meta.spec} ${row.meta.size} · 图片由 AI 生成`
              : `1080 × 1440 px · 图片由 AI 生成${row?.photo ? `（SAIG ${row.photo.model} 现场生成）` : ""}`}
        </span>
        {row && (
          <Btn size="sm" variant="ghost" onClick={() => go(row.kind === "print" ? "w/studio/print/" + row.piece : "w/studio/post/" + row.meta.n)}>
            <Pencil size={14} /> 编辑
          </Btn>
        )}
      </footer>
    </div>
  );
}

function Piece({ row }) {
  const doc = useMemo(() => buildDoc(row, renderCtx()), [row]);
  return <Preview doc={doc} trimOnly className="s20-view__pv" label={row.meta.name + "（成品，含 AI 生成标识）"} />;
}
