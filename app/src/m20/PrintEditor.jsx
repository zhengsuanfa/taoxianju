// 印刷品编辑器：左边是带出血线 / 裁切线 / 安全区的大预览（点文字可跳到对应输入框），
// 右边是印前检查、文字图层（可让「小陶写文案」按版面字段改写，作为草稿放进编辑器，店主确认后才保存）、
// 价格（同步自当前菜单）、版面选项、版本记录，底部是导出。种子文字是「原稿 · 预置文案」。
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Save, Undo2, FileDown, Scissors, FileCode2, Braces, Image as ImageIcon, Package, RefreshCw, ExternalLink, History, ShieldCheck, Maximize2, Sparkles } from "lucide-react";
import { go } from "../lib/router.js";
import { Btn, Chip, Dialog, Empty, Loading, toast, cx } from "../ui/kit.jsx";
import { OwnerShell } from "../ui/owner.jsx";
import { AiBadge, Thinking } from "../ui/ai-ui.jsx";
import { runTask } from "../ai.js";
import { textIssues } from "./rules.js";
import { usePiece, usePreflight, issueText } from "./edit.js";
import { Preview, FontGate, ReadyChip, CheckList, fmtTime, fmtBytes } from "./parts.jsx";
import { LABELS, PRICE_LABEL, yuan, SPECS, viewIndex } from "./scene.js";
import { exportPdf, exportSvg, exportJson, exportPng, exportPrintZip, download } from "./exporter.js";
import { orderUrl } from "./data.js";
import "./studio.css";

const TABS = [
  ["check", "印前检查"],
  ["text", "文字"],
  ["price", "价格"],
  ["layout", "版面"],
  ["history", "版本"],
];
const CORNERS = [
  ["tl", "左上"],
  ["tr", "右上"],
  ["bl", "左下"],
  ["br", "右下"],
];

export function PrintEditorPage({ params, path }) {
  const id = params.id;
  const E = usePiece(id);
  const meta = E.s.catalog.find((p) => p.id === id);
  const valid = ["posterA", "posterB", "menu"].includes(id);
  return (
    <OwnerShell
      title={meta?.name || "印刷品"}
      sub={meta ? `${meta.no} · ${meta.spec} ${meta.size}` : undefined}
      path={path}
      actions={
        <>
          <Btn variant="ghost" size="sm" onClick={() => go("w/studio")}>
            <ArrowLeft size={15} /> 返回物料
          </Btn>
          {valid && (
            <Btn variant="ghost" size="sm" onClick={() => go("w/studio/view/" + viewIndex(id))}>
              <Maximize2 size={15} /> 看大图
            </Btn>
          )}
        </>
      }
    >
      {!valid ? (
        <Empty title="没有这件印刷品">
          <Btn onClick={() => go("w/studio")}>回到门店物料</Btn>
        </Empty>
      ) : E.s.error ? (
        <Empty title="没有读到这件印刷品">
          <span className="s20-emsg">{E.s.error.message}</span>
          <Btn variant="ghost" onClick={E.s.reload}>
            <RefreshCw size={16} /> 重试
          </Btn>
        </Empty>
      ) : !E.cur ? (
        E.s.pieces ? (
          <Empty title="没有这件成品">
            <span className="s20-emsg">它不存在，或者不属于当前店铺。</span>
            <Btn onClick={() => go("w/studio")}>返回</Btn>
          </Empty>
        ) : (
          <Loading />
        )
      ) : (
        <FontGate>
          <Editor key={id} E={E} />
        </FontGate>
      )}
    </OwnerShell>
  );
}

function Editor({ E }) {
  const { cur, doc, row } = E;
  const sp = SPECS[cur.piece];
  const [dpi, setDpi] = useState(sp.outDpi);
  const [tab, setTab] = useState("check");
  const [g, setG] = useState({ bleed: true, trim: true, safe: true, issues: true });
  const [focusKey, setFocusKey] = useState(null);
  const [job, setJob] = useState(null); // { label, step }
  const [last, setLast] = useState(null);
  const [ask, setAsk] = useState(null);
  const [ai, setAi] = useState(null); // 「小陶写文案」的结果：{ loading } | { source: "ai", texts, items, model, ms, prev, saved } | { source: "original", reason }
  const pf = usePreflight(doc, cur, E.menu, dpi);
  const aiPending = ai?.source === "ai" && !ai.saved && E.dirty;

  /** 小陶写文案：结果作为新版本的草稿放进编辑器（未保存）；不合规、模型未连接时不改任何文字 */
  async function writeCopy(hint) {
    if (textIssues(hint).length) return toast("补充要求里有违规用词或个人信息，换个说法", "bad");
    const prev = E.draft;
    setAi({ loading: true });
    try {
      const r = await runTask(
        "studio.print",
        { piece: cur.piece, shop: E.s.shopId, texts: cur.texts, items: cur.items?.map(({ id, name, desc }) => ({ id, name, desc })), hint },
        { timeoutMs: 120000 },
      );
      if (r.source !== "ai") return setAi({ source: "original", reason: r.reason, problems: r.problems || [], model: r.model });
      E.setDraft((d) => ({
        ...d,
        texts: { ...d.texts, ...r.texts },
        items: d.items && r.items ? d.items.map((it) => ({ ...it, desc: r.items.find((x) => x.id === it.id)?.desc ?? it.desc })) : d.items,
      }));
      setAi({ ...r, prev });
      setTab("text");
    } catch (e) {
      setAi({ source: "original", reason: `模型未连接，保留原稿（${e.friendly || e.message}）`, problems: [] });
    }
  }
  /** 店主确认：保存为新版本，然后看印前检查 */
  async function saveAi() {
    const r = await E.save(`小陶写文案（SAIG ${ai.model}），店主确认`);
    if (!r) return;
    setAi((a) => ({ ...a, saved: r.version }));
    setTab("check");
  }
  function undoAi() {
    if (ai?.prev) E.setDraft(ai.prev);
    setAi(null);
  }
  const guides = { bleed: g.bleed, trim: g.trim, safe: g.safe, marks: g.issues ? pf?.marks : [] };

  // 点预览里的文字 → 跳到对应输入框
  function pick(x) {
    if (x.key) {
      setTab("text");
      setFocusKey("texts." + x.key + "#" + Date.now());
    } else if (x.price || x.item) setTab("price");
    else if (x.mark) setTab("layout");
  }

  async function run(kind, force) {
    if (pf.block) {
      setTab("check");
      return toast("有违规用词、个人信息或 AI 标识问题，改好后才能导出", "bad");
    }
    if (!pf.ready && !force) return setAsk(kind);
    setAsk(null);
    let r = row;
    if (E.dirty) {
      r = await E.save("导出前保存");
      if (!r) return;
    }
    const labels = { pdf: "印刷稿 PDF", marks: "带裁切标记 PDF", svg: "SVG 源文件", json: "图层 JSON", png: "PNG 预览", zip: "交印包 ZIP" };
    setJob({ label: labels[kind], step: "准备中" });
    const onStep = (step) => setJob((j) => ({ ...j, step }));
    try {
      const t = performance.now();
      const f =
        kind === "pdf"
          ? await exportPdf(r, { dpi, onStep })
          : kind === "marks"
            ? await exportPdf(r, { dpi, marks: true, onStep })
            : kind === "svg"
              ? await exportSvg(r)
              : kind === "json"
                ? await exportJson(r)
                : kind === "png"
                  ? await exportPng(r, { maxPx: 2400 })
                  : await exportPrintZip(r, { dpi, onStep });
      download(f.name, f.bytes, f.mime);
      setLast({ ...f, kind, ms: Math.round(performance.now() - t), size: f.bytes.length });
      toast(`已导出 ${f.name}`, "ok");
    } catch (e) {
      toast("导出失败：" + e.message, "bad");
    } finally {
      setJob(null);
    }
  }

  const busy = Boolean(job);
  return (
    <div className="s20-ed">
      <section className="s20-stage" aria-label="版面预览">
        <div className="s20-stage__bar" role="group" aria-label="参考线">
          {[
            ["bleed", "出血区"],
            ["trim", "裁切线"],
            ["safe", "安全区"],
            ["issues", "问题标记"],
          ].map(([k, t]) => (
            <label key={k} className={cx("s20-tg", "s20-tg--" + k, g[k] && "is-on")}>
              <input type="checkbox" checked={g[k]} onChange={(e) => setG({ ...g, [k]: e.target.checked })} />
              <i aria-hidden="true" />
              {t}
            </label>
          ))}
          <span className="s20-stage__sp" />
          <span className="muted s20-stage__hint">
            含出血 {doc.trim.w + 2 * doc.bleed} × {doc.trim.h + 2 * doc.bleed} mm · 点文字可直接修改
          </span>
        </div>
        <div className="s20-stage__pv">
          <Preview doc={doc} guides={guides} label={`${cur.meta?.name} 版面预览，含出血区`} onPick={pick} />
        </div>
      </section>

      <section className="s20-side" aria-label="编辑与导出">
        <header className="s20-side__h">
          <ReadyChip pf={pf} />
          <span className="s20-side__v">
            第 {row.version} 版{E.dirty ? <b className="s20-dirty"> · 有未保存修改</b> : row.updatedAt ? ` · ${fmtTime(row.updatedAt)} ${row.updatedBy || ""}` : ""}
          </span>
          {E.dirty && (
            <Btn size="sm" variant="plain" onClick={E.discard}>
              <Undo2 size={15} /> 撤销
            </Btn>
          )}
          <Btn size="sm" onClick={() => (aiPending ? saveAi() : E.save())} disabled={!E.dirty || E.saving || E.blocked} title="保存（⌘S / Ctrl+S）">
            <Save size={15} /> {E.saving ? "保存中…" : "保存"}
          </Btn>
        </header>
        {E.conflict && (
          <div className="s20-alert" role="alert">
            {E.conflict}
            <Btn size="sm" variant="ghost" onClick={E.discard}>
              放弃修改，用最新版
            </Btn>
          </div>
        )}
        <div className="s20-tabs" role="tablist">
          {TABS.map(([k, t]) => {
            const bad = k === "check" ? pf?.fails + pf?.warns : k === "text" ? Object.keys(E.issues).length : k === "price" ? (pf?.items.find((i) => i.id === "price")?.status === "fail" ? 1 : 0) : 0;
            return (
              <button key={k} role="tab" aria-selected={tab === k} className={cx("s20-tab", tab === k && "is-on")} onClick={() => setTab(k)}>
                {t}
                {bad > 0 && <i>{bad}</i>}
              </button>
            );
          })}
        </div>
        <div className="s20-side__b">
          {tab === "check" && <CheckTab pf={pf} E={E} />}
          {tab === "text" && <TextTab E={E} focusKey={focusKey} ai={ai} aiPending={aiPending} onWrite={writeCopy} onSaveAi={saveAi} onUndoAi={undoAi} />}
          {tab === "price" && <PriceTab E={E} pf={pf} />}
          {tab === "layout" && <LayoutTab E={E} doc={doc} pf={pf} />}
          {tab === "history" && <HistoryTab E={E} />}
        </div>
        <footer className="s20-exp">
          <div className="s20-exp__row">
            <label className="s20-exp__dpi">
              底图
              <select value={dpi} onChange={(e) => setDpi(Number(e.target.value))} aria-label="底图分辨率">
                {sp.dpiChoices.map((d) => (
                  <option key={d} value={d}>
                    {d} dpi
                  </option>
                ))}
              </select>
            </label>
            <Btn size="sm" onClick={() => run("pdf")} disabled={busy}>
              <FileDown size={15} /> 印刷稿 PDF
            </Btn>
            <Btn size="sm" variant="ghost" onClick={() => run("marks")} disabled={busy}>
              <Scissors size={15} /> 带裁切标记
            </Btn>
          </div>
          <div className="s20-exp__row">
            <Btn size="sm" variant="soft" onClick={() => run("svg")} disabled={busy}>
              <FileCode2 size={15} /> SVG 源文件
            </Btn>
            <Btn size="sm" variant="soft" onClick={() => run("json")} disabled={busy}>
              <Braces size={15} /> 图层 JSON
            </Btn>
            <Btn size="sm" variant="soft" onClick={() => run("png")} disabled={busy}>
              <ImageIcon size={15} /> PNG
            </Btn>
            <Btn size="sm" variant="soft" onClick={() => run("zip")} disabled={busy}>
              <Package size={15} /> 交印包
            </Btn>
          </div>
          {job ? (
            <p className="s20-exp__msg" role="status">
              正在导出{job.label}：{job.step}…
            </p>
          ) : last ? (
            <p className={cx("s20-exp__msg", last.verified?.ok === false && "bad")} role="status">
              <ShieldCheck size={14} /> {last.name} · {fmtBytes(last.size)} · {(last.ms / 1000).toFixed(1)} 秒
              {last.produceId && last.verified?.ok ? " · 隐式标识已读回" : ""}
              {last.verified?.ok === false ? " · 隐式标识读回失败" : ""}
            </p>
          ) : (
            <p className="s20-exp__msg muted">PDF 含 3 mm 出血和 TrimBox / BleedBox，文字已转曲；导出后自动读回 AI 隐式标识。</p>
          )}
        </footer>
      </section>

      {ask && (
        <Dialog
          title="还没到「可交印」"
          onClose={() => setAsk(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => (setAsk(null), setTab("check"))}>
                先去处理
              </Btn>
              <Btn onClick={() => run(ask, true)}>仍然导出（作样稿）</Btn>
            </>
          }
        >
          <p>还有 {pf.warns + pf.fails} 项没有通过：</p>
          <CheckList pf={{ ...pf, items: pf.items.filter((i) => i.status !== "pass") }} compact />
          <p className="muted s20-small">直接交给印厂前，建议先处理这些项目。</p>
        </Dialog>
      )}
    </div>
  );
}

function CheckTab({ pf, E }) {
  if (!pf) return null;
  return (
    <>
      <div className={cx("s20-verdict", pf.ready ? "is-ok" : pf.fails ? "is-bad" : "is-warn")}>
        <b>{pf.ready ? "可交印" : pf.fails ? `${pf.fails} 项需修改` : `${pf.warns} 项提示`}</b>
        <span>{pf.ready ? "尺寸、出血、安全区、分辨率、价格、红线词、AI 标识全部通过，可以交给印厂打样。" : "处理完标红、标黄的项目就能交印。"}</span>
      </div>
      <CheckList
        pf={pf}
        onAction={(a) => {
          if (a === "syncPrices") {
            const n = E.syncPrices();
            toast(n ? "已按当前菜单更新价格，记得保存" : "价格已经和菜单一致", "ok");
          }
        }}
      />
    </>
  );
}

export function Field({ id, label, value, onChange, issues, max = 60, multiline, rows = 2, focus, hint }) {
  const ref = useRef();
  useEffect(() => {
    if (focus) {
      ref.current?.focus();
      ref.current?.select?.();
      ref.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    }
  }, [focus]);
  const bad = issues?.length > 0;
  const len = [...String(value || "")].length;
  const Tag = multiline ? "textarea" : "input";
  return (
    <label className={cx("s20-f", bad && "is-bad")}>
      <span className="s20-f__l">
        {label}
        <em className={len > max ? "bad" : ""}>
          {len}/{max}
        </em>
      </span>
      <Tag ref={ref} id={"f-" + id} value={value ?? ""} rows={multiline ? rows : undefined} onChange={(e) => onChange(e.target.value)} aria-invalid={bad || len > max || undefined} aria-describedby={bad ? "e-" + id : undefined} />
      {hint && !bad && <span className="s20-f__h">{hint}</span>}
      {bad && (
        <span className="s20-f__e" id={"e-" + id} role="alert">
          {issueText(issues)}
        </span>
      )}
    </label>
  );
}

/** 现在这版文字是从哪来的：种子 = 原稿（预置文案），中性标注；之后的版本写版本说明 */
function TextSource({ row, dirty }) {
  const original = row.version === 1 && !(row.history || []).length;
  return (
    <p className="s20-src-line s20-small">
      {original ? (
        <>
          <Chip tone="soft">原稿</Chip> 现在是预置文案（设计阶段写好的初始稿）
        </>
      ) : (
        <>
          <Chip tone="soft">第 {row.version} 版</Chip> {row.note || "店主修改"} · {row.updatedBy || ""}
        </>
      )}
      {dirty ? " · 有未保存修改" : ""}
    </p>
  );
}

/** 小陶写文案：模型按版面字段写；结果放进编辑器当草稿，店主确认后保存为新版本，保存后照常走印前检查 */
function WriteCopy({ E, ai, aiPending, onWrite, onSaveAi, onUndoAi }) {
  const [hint, setHint] = useState("");
  const kind = E.cur.piece === "menu" ? "菜单" : "海报";
  return (
    <div className="s20-ai">
      <div className="s20-ai__h">
        <b>
          <Sparkles size={15} /> 小陶写文案
        </b>
        <span className="muted s20-small">
          SAIG 按这张{kind}的版面字段写标题、副标题、卖点{E.cur.piece === "menu" ? "和菜品说明" : ""}，字数按版面上限；自动查极限词、个人信息和价格，不合规重写 1 次，仍不合规就拒绝。店招、菜名、价格、营业信息不改。
        </span>
      </div>
      <div className="s20-row">
        <input className="s20-ai__hint" value={hint} onChange={(e) => setHint(e.target.value.slice(0, 80))} placeholder="补充要求（可不填），如：口气更轻松" aria-label="写文案的补充要求" />
        <Btn size="sm" onClick={() => onWrite(hint)} disabled={ai?.loading || E.saving}>
          {ai?.loading ? "写作中…" : "小陶写文案"}
        </Btn>
      </div>
      {ai?.loading && <Thinking label="SAIG 正在写这张印刷品的文字…" lines={3} compact />}
      {ai?.source === "ai" && (
        <div className="s20-ai__r s20-aiw">
          <div className="s20-ai__src">
            <AiBadge source="ai" model={ai.model} ms={ai.ms} />
            {ai.attempts > 1 && <span className="muted s20-small">第一次没通过检查（{ai.fixed.slice(0, 2).join("；")}），已重写一次</span>}
          </div>
          <p className="s20-small">
            {ai.saved
              ? `已由店主确认，保存为第 ${ai.saved} 版；交印前请看印前检查。`
              : aiPending
                ? `已作为新版本的草稿放进编辑器（还没保存）：改了 ${ai.changed.length} 处${ai.items ? "，另有菜品说明" : ""}。看一下左边预览，确认后再保存。`
                : "这次改写已撤回，文字保持原样。"}
          </p>
          {!ai.saved && aiPending && (
            <div className="s20-row">
              <Btn size="sm" onClick={onSaveAi} disabled={E.saving || E.blocked}>
                <Save size={15} /> {E.saving ? "保存中…" : "确认，保存为新版本"}
              </Btn>
              <Btn size="sm" variant="ghost" onClick={onUndoAi} disabled={E.saving}>
                <Undo2 size={15} /> 撤回这次改写
              </Btn>
            </div>
          )}
        </div>
      )}
      {ai?.source === "original" && (
        <div className="s20-ai__r" role="status">
          <div className="s20-ai__src">
            <AiBadge source="rule" label="原稿" error={{ friendly: ai.reason }} />
          </div>
          {ai.problems?.length > 0 && (
            <ul className="s20-small s20-probs">
              {ai.problems.slice(0, 5).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function TextTab({ E, focusKey, ai, aiPending, onWrite, onSaveAi, onUndoAi }) {
  const { cur } = E;
  const keys = Object.keys(cur.texts || {}).filter((k) => k !== "qrLabel" || cur.options?.qr);
  const fk = focusKey?.split("#")[0];
  // 小陶写的、还没保存的字段，在输入框下面注明
  const fromAi = (k, v) => (aiPending && ai.texts?.[k] !== undefined && ai.texts[k] === v ? "小陶写的（未保存）" : undefined);
  return (
    <div className="s20-fields">
      <TextSource row={E.row} dirty={E.dirty} />
      <WriteCopy E={E} ai={ai} aiPending={aiPending} onWrite={onWrite} onSaveAi={onSaveAi} onUndoAi={onUndoAi} />
      <p className="s20-tip">改文字后实时排版、实时查红线词（「最正宗」「第一」等极限词和功效说法不能用）。价格在「价格」页同步。</p>
      {keys.map((k) => (
        <Field key={k} id={k} label={LABELS[k] || k} value={cur.texts[k]} onChange={(v) => E.set("texts", k, v)} issues={E.issues["texts." + k]} multiline={/\n/.test(cur.texts[k])} focus={fk === "texts." + k ? focusKey : null} hint={fromAi(k, cur.texts[k])} />
      ))}
      {cur.items && (
        <>
          <h4 className="s20-h4">菜品说明（菜名、价格以菜单为准）</h4>
          {cur.items.map((it, i) => (
            <Field
              key={it.id}
              id={it.id}
              label={it.name + " · 说明"}
              value={it.desc}
              max={24}
              onChange={(v) => E.setDraft((d) => ({ ...d, items: d.items.map((x, j) => (j === i ? { ...x, desc: v } : x)) }))}
              issues={E.issues[`items.${it.id}.desc`]}
              hint={aiPending && ai.items?.find((x) => x.id === it.id)?.desc === it.desc ? "小陶写的（未保存）" : undefined}
            />
          ))}
        </>
      )}
    </div>
  );
}

function PriceTab({ E, pf }) {
  const { cur, menu } = E;
  const rows = [
    ...Object.entries(cur.prices || {}).map(([k, v]) => ({ id: k, name: PRICE_LABEL[k] || k, wrote: v })),
    ...(cur.items || []).map((it) => ({ id: it.id, name: it.name, wrote: it.price })),
  ];
  const item = pf?.items.find((i) => i.id === "price");
  return (
    <div className="s20-fields">
      <p className="s20-tip">版面上的价格是菜单的快照。在「点单 · 菜单管理」改价后，这里立刻提示不一致，点「同步菜单价」更新版面。</p>
      {!menu ? (
        <Loading label="读取当前菜单…" />
      ) : (
        <table className="s20-ptable">
          <thead>
            <tr>
              <th>菜品</th>
              <th>版面上</th>
              <th>菜单现价</th>
              <th>核对</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const m = menu.find((x) => x.id === r.id);
              const ok = m && m.price === r.wrote;
              return (
                <tr key={r.id} className={ok ? "" : "is-bad"}>
                  <td>
                    {r.name} {m?.soldOut && <Chip tone="gray">今日售罄</Chip>}
                  </td>
                  <td>{yuan(r.wrote)}</td>
                  <td>{m ? yuan(m.price) : "已下架"}</td>
                  <td>{ok ? <span className="ok">一致</span> : <b className="bad">不一致</b>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {item?.status === "fail" && <p className="s20-f__e">{item.detail}</p>}
      <div className="s20-row">
        <Btn
          size="sm"
          onClick={() => {
            const n = E.syncPrices();
            toast(n ? "已按当前菜单更新价格，记得保存" : "价格已经和菜单一致", "ok");
          }}
          disabled={!menu}
        >
          <RefreshCw size={15} /> 同步菜单价
        </Btn>
        <Btn size="sm" variant="ghost" onClick={() => window.open("#/w/menu", "_blank")}>
          <ExternalLink size={15} /> 去菜单管理改价
        </Btn>
      </div>
      <p className="muted s20-small">售罄只影响当天点单，不改印刷品；菜单里删掉的菜，同步后会从菜单图上去掉。</p>
    </div>
  );
}

function LayoutTab({ E, doc, pf }) {
  const { cur } = E;
  const o = cur.options || {};
  const mark = doc.elements.find((e) => e.type === "aimark");
  const url = orderUrl();
  const local = /\/\/(localhost|127\.|\[::1\])/.test(url);
  const hero = pf?.items.find((i) => i.id === "dpi")?.rows?.find((r) => r.id === "hero");
  return (
    <div className="s20-fields">
      <fieldset className="s20-fs">
        <legend>AI 生成标识位置</legend>
        <div className="s20-seg" role="radiogroup" aria-label="AI 生成标识位置">
          {CORNERS.map(([k, t]) => (
            <button key={k} role="radio" aria-checked={(o.markCorner || "br") === k} className={cx((o.markCorner || "br") === k && "is-on")} onClick={() => E.set("options", "markCorner", k)}>
              {t}
            </button>
          ))}
        </div>
        <p className="s20-small muted">
          标识不能关闭，只能换角。字高 {mark.inkH.toFixed(1)} mm，是成品最短边的 {((mark.inkH / Math.min(doc.trim.w, doc.trim.h)) * 100).toFixed(1)}%（要求 ≥ 5%）。
        </p>
      </fieldset>
      <fieldset className="s20-fs">
        <legend>点单二维码</legend>
        <label className="s20-check">
          <input type="checkbox" checked={Boolean(o.qr)} onChange={(e) => E.set("options", "qr", e.target.checked)} />
          在版面上加「扫码点单」二维码（打包自取）
        </label>
        <p className={cx("s20-small", local && o.qr ? "bad" : "muted")}>
          指向 {url}
          {local ? "。这是本机地址，手机扫不开；正式印刷前请用店铺的公网地址打开本页再导出。" : ""}
        </p>
      </fieldset>
      {cur.piece === "posterA" && (
        <fieldset className="s20-fs">
          <legend>主图大小</legend>
          <input type="range" min="0.8" max="1.3" step="0.05" value={o.heroScale || 1} onChange={(e) => E.set("options", "heroScale", Number(e.target.value))} aria-label="主图缩放" />
          <p className={cx("s20-small", hero && !hero.ok ? "bad" : "muted")}>
            {Math.round((o.heroScale || 1) * 100)}% · 等效 {hero ? Math.floor(hero.dpi) : "—"} dpi{hero && !hero.ok ? "（低于 150 dpi，印出来会发虚）" : ""}
          </p>
        </fieldset>
      )}
      <fieldset className="s20-fs">
        <legend>底图来源</legend>
        <p className="s20-small">
          <Chip tone="soft">原稿</Chip> 预置图（设计阶段生成）：{[...new Set(doc.elements.filter((e) => e.type === "image").map((e) => e.source))].join("、")}。画面上保留「AI 生成」标识，导出时写入隐式标识。
        </p>
        <p className="s20-small muted">
          印刷品不做现场生图：SAIG 一张竖版图约 1140 × 1472 px，铺满 {doc.spec}（含出血 {doc.trim.w + 2 * doc.bleed} mm 宽）只有约 {Math.round(1140 / ((doc.trim.w + 2 * doc.bleed) / 25.4))} dpi，低于印刷要求的 {doc.minDpi} dpi，所以继续用原稿底图。现场生图只用在 1080 × 1440 的小红书图文。
        </p>
      </fieldset>
      <fieldset className="s20-fs">
        <legend>规格</legend>
        <ul className="s20-spec">
          <li>
            成品 {doc.trim.w} × {doc.trim.h} mm（{doc.spec}）
          </li>
          <li>
            出血 {doc.bleed} mm，文件 {doc.trim.w + 2 * doc.bleed} × {doc.trim.h + 2 * doc.bleed} mm
          </li>
          <li>安全区 {doc.safe} mm：文字和标识都在蓝色虚线以内</li>
          <li>{cur.piece === "menu" ? "菜单用 A3：六道菜都带图、最小字 ≥ 6 pt，贴墙或压在台面玻璃下都看得清" : "A2 竖版：门口立牌、墙贴常用尺寸"}</li>
        </ul>
      </fieldset>
    </div>
  );
}

function HistoryTab({ E }) {
  const { row } = E;
  const list = [{ version: row.version, at: row.updatedAt, by: row.updatedBy, note: row.note, current: true }, ...(row.history || [])];
  return (
    <ul className="s20-hist">
      {list.map((h) => (
        <li key={h.version}>
          <History size={15} aria-hidden="true" />
          <div>
            <b>第 {h.version} 版</b>
            <span className="muted">
              {fmtTime(h.at)} · {h.by || "—"}
              {h.note ? " · " + h.note : ""}
            </span>
          </div>
          {h.current ? (
            <Chip tone="soft">当前</Chip>
          ) : (
            <Btn size="sm" variant="ghost" onClick={() => E.restore(h.version)} disabled={E.dirty} title={E.dirty ? "先保存或撤销当前修改" : ""}>
              恢复
            </Btn>
          )}
        </li>
      ))}
    </ul>
  );
}
