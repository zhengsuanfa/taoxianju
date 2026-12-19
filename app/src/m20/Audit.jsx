// AI 标识与素材来源：九件成品的显式 / 隐式标识状态、一键自检（导出 → 读回元数据）、
// 标识检查（读取任意 PNG / PDF / JPEG / SVG 文件里的标识，只读不改）、素材来源表（可导出 CSV / Markdown）。
import React, { useMemo, useRef, useState } from "react";
import { ShieldCheck, FileSearch, Download, PlayCircle, Pencil, Upload, CheckCircle2, XCircle, RefreshCw } from "lucide-react";
import { go } from "../lib/router.js";
import { useApi } from "../lib/api.js";
import { Btn, Chip, Empty, Loading, toast, cx } from "../ui/kit.jsx";
import { OwnerShell, Card, Kpis } from "../ui/owner.jsx";
import { useStudio } from "./data.js";
import { Preview, FontGate, StudioTabs, fmtTime } from "./parts.jsx";
import { useDocs, NoPieces } from "./Studio.jsx";
import { exportPdf, exportPng, download } from "./exporter.js";
import { AiBadge } from "../ui/ai-ui.jsx";
import { inspectFile } from "./meta.js";
import { VIS, photoUrl } from "./scene.js";
import "./studio.css";

const CORNER = { br: "右下角", bl: "左下角", tr: "右上角", tl: "左上角" };
const FIELD_NAMES = {
  Label: "Label（1 = AI 生成）",
  ContentProducer: "ContentProducer（生成方）",
  ProduceID: "ProduceID（制作编号）",
  ReservedCode1: "ReservedCode1",
  ContentPropagator: "ContentPropagator（传播方）",
  PropagateID: "PropagateID",
  ReservedCode2: "ReservedCode2",
};

export function AuditPage({ path }) {
  const s = useStudio();
  const src = useApi("studio/sources");
  const ex = useApi("studio/exports?limit=200");
  return (
    <OwnerShell title="门店图文" sub="海报、菜单与小红书图文" path={path} tabs={<StudioTabs path={path} />}>
      {!s.pieces || !src.data ? (
        s.error || src.error ? (
          <Empty title="没有读到标识与来源">
            <span className="s20-emsg">{(s.error || src.error).message}</span>
            <Btn variant="ghost" onClick={() => (s.reload(), src.reload())}>
              <RefreshCw size={16} /> 重试
            </Btn>
          </Empty>
        ) : (
          <Loading />
        )
      ) : !s.pieces.length ? (
        <NoPieces />
      ) : (
        <FontGate>
          <Audit s={s} sources={src.data} exports={ex.data?.exports || []} reloadExports={ex.reload} />
        </FontGate>
      )}
    </OwnerShell>
  );
}

function Audit({ s, sources, exports, reloadExports }) {
  const docs = useDocs(s.pieces, s.menu.items);
  const [self, setSelf] = useState({}); // piece → { ok, kind, id, error }
  const [running, setRunning] = useState("");
  const latest = useMemo(() => {
    const m = {};
    for (const e of exports) if (["pdf", "pdf-marks", "png"].includes(e.kind) && !m[e.piece]) m[e.piece] = e;
    return m;
  }, [exports]);
  const explicitOk = docs.filter((d) => d.pf.items.find((i) => i.id === "ai")?.status === "pass").length;
  const implicitOk = docs.filter((d) => (self[d.row.piece] ? self[d.row.piece].ok : latest[d.row.piece]?.verified)).length;

  async function selfCheck() {
    const blocked = docs.filter((d) => d.pf.block);
    if (blocked.length) return toast(`${blocked.map((d) => d.row.meta.short).join("、")} 有红线问题，先去修改`, "bad");
    const out = {};
    try {
      for (const { row } of docs) {
        setRunning(`正在导出并读回：${row.meta.name}`);
        const f = row.kind === "print" ? await exportPdf(row, { dpi: 150 }) : await exportPng(row);
        out[row.piece] = { ok: f.verified.ok, kind: row.kind === "print" ? "PDF" : "PNG", id: f.produceId, name: f.name, aigc: f.verified.read?.aigc, pages: f.verified.read?.pages };
        setSelf({ ...out });
      }
      const bad = Object.values(out).filter((x) => !x.ok).length;
      toast(bad ? `${bad} 件读回失败` : "9 件成品的隐式标识全部写入并读回成功", bad ? "bad" : "ok");
    } catch (e) {
      toast("自检中断：" + e.message, "bad");
    } finally {
      setRunning("");
      reloadExports();
    }
  }

  return (
    <div className="s20-audit">
      <Kpis
        items={[
          ["成品", "9 件", null],
          ["显式标识「AI 生成」", `${explicitOk} / 9`, "shop", explicitOk === 9 ? "green" : "red"],
          ["隐式标识已读回", `${implicitOk} / 9`, "ledger", implicitOk === 9 ? "green" : "orange"],
          ["素材", `${sources.visuals.length} 张预置图${sources.photos?.length ? ` + ${sources.photos.length} 张现场生成` : ""}`, "gift"],
        ]}
      />
      <div className="s20-audit__g">
        <Card
          title="九件成品的 AI 标识"
          action={
            <Btn size="sm" onClick={selfCheck} disabled={Boolean(running)}>
              <PlayCircle size={15} /> {running ? "自检中…" : "一键自检"}
            </Btn>
          }
        >
          {running && (
            <p className="s20-small s20-run" role="status">
              {running}
            </p>
          )}
          <table className="s20-atable">
            <thead>
              <tr>
                <th>成品</th>
                <th>显式标识</th>
                <th>隐式标识（导出文件读回）</th>
                <th>图像来源</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {docs.map(({ row, doc, pf }) => {
                const ai = pf.items.find((i) => i.id === "ai");
                const sc = self[row.piece];
                const le = latest[row.piece];
                const imgs = doc.elements.filter((e) => e.type === "image");
                const preset = [...new Set(imgs.filter((e) => e.source !== "saig").map((e) => e.source))];
                const gen = imgs.find((e) => e.source === "saig")?.gen;
                const mk = doc.elements.find((e) => e.type === "aimark");
                return (
                  <tr key={row.piece}>
                    <td>
                      <div className="s20-atable__p">
                        <span className="s20-atable__t">
                          <Preview doc={doc} trimOnly label={row.meta.name} />
                        </span>
                        <div>
                          <b>{row.meta.name}</b>
                          <span className="muted s20-small s20-nowrap">
                            {row.meta.spec} · {row.meta.size}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={cx("s20-st", ai.status === "pass" ? "ok" : "bad")}>
                        {ai.status === "pass" ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                        {mk ? `${CORNER[mk.corner]} · 字高 ${((mk.inkH / Math.min(doc.trim.w, doc.trim.h)) * 100).toFixed(1)}%` : "缺少标识"}
                      </span>
                      {mk && (
                        <span className="muted s20-small">
                          {mk.inkH.toFixed(1)} {doc.unit} ≥ {mk.minInk.toFixed(1)} {doc.unit}（最短边 × 5%）
                        </span>
                      )}
                    </td>
                    <td>
                      {sc ? (
                        <span className={cx("s20-st", sc.ok ? "ok" : "bad")}>
                          {sc.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                          {sc.kind} · Label={sc.aigc?.Label ?? "—"}
                        </span>
                      ) : le ? (
                        <span className={cx("s20-st", le.verified ? "ok" : "bad")}>
                          {le.verified ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                          {le.kind.startsWith("pdf") ? "PDF" : "PNG"} · {fmtTime(le.at)}
                        </span>
                      ) : (
                        <span className="muted">还没导出过，点「一键自检」</span>
                      )}
                      {(sc?.id || le?.produceId) && (
                        <span className="muted s20-mono" title={sc?.id || le.produceId}>
                          {(sc?.id || le.produceId).split("-").slice(-2).join("-")}
                        </span>
                      )}
                    </td>
                    <td className="s20-small">
                      {gen ? (
                        <span className="s20-ai__src">
                          <AiBadge source="ai" model={gen.model} />
                          <span>现场生成</span>
                        </span>
                      ) : null}
                      {preset.length ? <span>预置图（设计阶段生成）{preset.join("、")}</span> : null}
                    </td>
                    <td>
                      <Btn size="sm" variant="plain" onClick={() => go(row.kind === "print" ? "w/studio/print/" + row.piece : "w/studio/post/" + row.meta.n)} aria-label={"编辑 " + row.meta.name}>
                        <Pencil size={14} />
                      </Btn>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Inspector />
      </div>
      <SourceTable sources={sources} />
    </div>
  );
}

/** 标识检查：读取文件里的显式 / 隐式标识（只读） */
function Inspector() {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef();
  async function read(file) {
    if (!file) return;
    if (file.size > 80 * 1048576) return toast("文件超过 80 MB，换一个小一点的", "bad");
    setBusy(true);
    try {
      const r = await inspectFile(new Uint8Array(await file.arrayBuffer()), file.name);
      setRes({ ...r, size: file.size });
    } catch (e) {
      setRes({ kind: "读取失败", name: file.name, error: e.message, entries: [] });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="标识检查" action={<FileSearch size={18} className="muted" aria-hidden="true" />}>
      <div
        className={cx("s20-drop", over && "is-over")}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          read(e.dataTransfer.files?.[0]);
        }}
      >
        <Upload size={22} aria-hidden="true" />
        <p>把 PNG、PDF、SVG 或 JPEG 文件拖到这里</p>
        <Btn size="sm" variant="ghost" onClick={() => input.current?.click()}>
          选择文件
        </Btn>
        <input ref={input} type="file" hidden accept=".png,.pdf,.jpg,.jpeg,.svg,.json,image/*,application/pdf" onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ""))} />
      </div>
      <p className="muted s20-small">只读取，不修改、不删除文件里的任何标识；本工具不提供去除标识的功能。</p>
      {busy && <Loading label="正在读取元数据…" />}
      {res && !busy && (
        <div className="s20-insp">
          <div className={cx("s20-verdict", res.aigc?.Label === "1" ? "is-ok" : "is-warn")}>
            <b>{res.aigc?.Label === "1" ? "有 AI 生成隐式标识" : res.error ? "读取失败" : "没有找到 AIGC 隐式标识"}</b>
            <span>
              {res.name} · {res.kind}
              {res.size?.w ? ` · ${res.size.w} × ${res.size.h} px` : ""}
              {res.error ? " · " + res.error : ""}
            </span>
          </div>
          {res.aigc && (
            <dl className="s20-dl">
              {Object.entries(res.aigc).map(([k, v]) => (
                <React.Fragment key={k}>
                  <dt>{FIELD_NAMES[k] || k}</dt>
                  <dd>{v === "" ? "（空）" : String(v)}</dd>
                </React.Fragment>
              ))}
            </dl>
          )}
          {res.explicit && <p className="s20-small">显式标识记录：{res.explicit}</p>}
          {res.pages?.map((p, i) => (
            <p key={i} className="s20-small">
              PDF 第 {i + 1} 页：MediaBox {p.media.w}×{p.media.h} mm · BleedBox {p.bleed.w}×{p.bleed.h} mm · TrimBox {p.trim.w}×{p.trim.h} mm
            </p>
          ))}
          {!res.aigc && !res.error && <p className="s20-small muted">没有隐式标识不代表不是 AI 生成；发布前仍要看画面上有没有「AI 生成」字样。</p>}
        </div>
      )}
    </Card>
  );
}

/** 素材来源表 */
function SourceTable({ sources }) {
  const usedName = (ids) => (Array.isArray(ids) ? ids.map((id) => sources.pieces.find((p) => p.id === id)?.name || (id === "view" ? "原图查看页" : id)).join("、") : ids);
  function rows() {
    return [
      ...(sources.photos || []).map((p) => [p.id, "现场生成配图 · " + usedName([p.piece]), "（服务端 studio-photos）", `${p.w} × ${p.h}`, "AI 生成（运行时 SAIG 现场生成）", "SAIG " + p.model, new Date(p.at).toISOString().slice(0, 10), "无", usedName([p.piece]) + (p.inUse ? "（在用）" : "（历史版本）"), `请求 ${p.size}，按图片框裁切、缩放到 1080 宽`, p.prompt]),
      ...sources.visuals.map((v) => [v.id, v.name, v.file, v.px, "AI 生成（预置图，设计阶段生成）", sources.gen.tool, sources.gen.date, v.ref, usedName(v.usedIn), v.crop, v.prompt]),
      ...sources.others.map((o) => [o.id, o.name, o.file, "", o.origin, o.tool, o.origin.startsWith("AI") ? sources.gen.date : "", "", o.usedIn, "", o.prompt]),
    ];
  }
  const head = ["编号", "名称", "文件", "像素", "来源", "生成工具 / 作者", "日期", "参考图", "用于", "裁切与处理", "提示词（摘录）"];
  function csv() {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = "\uFEFF" + [head, ...rows()].map((r) => r.map(q).join(",")).join("\r\n");
    download("陶仙居-素材来源表.csv", new TextEncoder().encode(text), "text/csv");
  }
  function md() {
    const esc = (v) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
    const lines = [
      "# 陶仙居 · 门店图文素材来源表",
      "",
      `预置图生成工具：${sources.gen.tool}；日期：${sources.gen.date}（${sources.gen.dateNote}）${sources.photos?.length ? `；另有 ${sources.photos.length} 张由 SAIG 现场生成的配图（表中前几行）` : ""}`,
      `完整提示词：${sources.gen.promptFile}`,
      "",
      sources.gen.shared,
      "",
      "| " + head.join(" | ") + " |",
      "|" + head.map(() => "---").join("|") + "|",
      ...rows().map((r) => "| " + r.map(esc).join(" | ") + " |"),
      "",
      "## 规则",
      ...sources.rules.map((r, i) => `${i + 1}. ${r}`),
    ];
    download("陶仙居-素材来源表.md", new TextEncoder().encode(lines.join("\n")), "text/markdown");
  }
  return (
    <Card
      title="素材来源表"
      action={
        <div className="s20-row">
          <Btn size="sm" variant="ghost" onClick={csv}>
            <Download size={15} /> CSV
          </Btn>
          <Btn size="sm" variant="ghost" onClick={md}>
            <Download size={15} /> Markdown
          </Btn>
        </div>
      }
    >
      <p className="s20-small muted">
        预置图：{sources.gen.tool} · {sources.gen.dateNote} · 完整提示词见 {sources.gen.promptFile}。{sources.gen.shared}
      </p>
      {sources.photos?.length > 0 && (
        <div className="s20-src s20-src--gen">
          {sources.photos.map((p) => (
            <article key={p.id} className="s20-gen__i">
              <span className="s20-cand__img">
                <img src={photoUrl(p)} alt={`${p.id}（SAIG ${p.model} 现场生成，AI 生成）`} loading="lazy" />
                <i aria-hidden="true">AI 生成</i>
              </span>
              <div>
                <div className="s20-src__h">
                  <b>{sources.pieces.find((x) => x.id === p.piece)?.name || p.piece}</b>
                  <AiBadge source="ai" model={p.model} />
                </div>
                <span className="muted s20-small">
                  现场生成 · {fmtTime(p.at)} · 请求 {p.size}，实得 {p.w} × {p.h} px · {p.inUse ? "在用" : "历史版本"}
                </span>
                <span className="s20-small s20-mono">{p.id}</span>
                <details>
                  <summary className="s20-small">提示词（只发了这段文字）</summary>
                  <p className="s20-small s20-mono">{p.prompt}</p>
                </details>
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="s20-src">
        {sources.visuals.map((v) => (
          <article key={v.id} className="s20-src__i">
            <img src={VIS[v.id]?.src || v.file} alt={`${v.id} ${v.name}（预置图，设计阶段 AI 生成）`} loading="lazy" />
            <div>
              <div className="s20-src__h">
                <b>
                  {v.id} · {v.name}
                </b>
                <Chip tone="soft">预置图（设计阶段生成）</Chip>
              </div>
              <span className="muted s20-small">
                {v.px} px · {sources.gen.date} · 参考图 {v.ref} · 用于 {usedName(v.usedIn)}
              </span>
              <span className="s20-small">{v.crop}</span>
              <details>
                <summary className="s20-small">提示词</summary>
                <p className="s20-small s20-mono">{v.prompt}</p>
              </details>
            </div>
          </article>
        ))}
      </div>
      <table className="s20-atable s20-atable--o">
        <thead>
          <tr>
            <th>其他素材</th>
            <th>来源</th>
            <th>文件</th>
            <th>用于</th>
          </tr>
        </thead>
        <tbody>
          {sources.others.map((o) => (
            <tr key={o.id}>
              <td>{o.name}</td>
              <td>
                {o.origin}
                {o.tool ? ` · ${o.tool}` : ""}
              </td>
              <td className="s20-mono s20-small">{o.file}</td>
              <td>{o.usedIn}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="s20-rules">
        {sources.rules.map((r) => (
          <li key={r}>
            <ShieldCheck size={15} aria-hidden="true" /> {r}
          </li>
        ))}
      </ul>
    </Card>
  );
}
