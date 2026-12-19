// 小红书图文编辑（w/studio/post/1–6）与六图合发文案（w/studio/post/0）：
// 左边是 1080 × 1440 成品预览，右边改配文（可让 SAIG 写 3 个版本，模型不可用时用规则版本）、改画面文字、
// 换配图（「小陶生成配图」：SAIG 现场生图，店主确认后保存为新版本；生图失败继续用原稿底图）、看发布检查；
// 底部复制配文、下载这张 PNG（含 AIGC 隐式标识）、打包 6 张。
import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Save, Undo2, Copy, Download, Sparkles, Package, RefreshCw, History, ShieldCheck, ImagePlus, Image as ImageIcon } from "lucide-react";
import { go } from "../lib/router.js";
import { api } from "../lib/api.js";
import { runTask } from "../ai.js";
import { Btn, Chip, Empty, Loading, toast, cx } from "../ui/kit.jsx";
import { OwnerShell } from "../ui/owner.jsx";
import { AiBadge, Thinking } from "../ui/ai-ui.jsx";
import { usePiece, usePreflight } from "./edit.js";
import { Preview, FontGate, ReadyChip, CheckList, fmtTime, fmtBytes } from "./parts.jsx";
import { LABELS, buildDoc, photoBox } from "./scene.js";
import { renderCtx } from "./data.js";
import { exportPng, exportPostsZip, download, copyText, withAiLine } from "./exporter.js";
import { textIssues, AI_LINE } from "./rules.js";
import { inspectFile } from "./meta.js";
import { Field } from "./PrintEditor.jsx";
import "./studio.css";

export function PostEditorPage({ params, path }) {
  const n = Number(params.n);
  const valid = Number.isInteger(n) && n >= 0 && n <= 6;
  const piece = n === 0 ? "bundle" : "post" + n;
  const E = usePiece(valid ? piece : "none");
  const title = n === 0 ? "六图合发文案" : `图文 0${n} · ${E.cur?.meta?.short || ""}`;
  return (
    <OwnerShell
      title={valid ? title : "图文"}
      sub={valid ? (n === 0 ? "一篇笔记带 6 张图" : `${E.cur?.meta?.no || ""} · 1080 × 1440 px`) : undefined}
      path={path}
      actions={
        <>
          <Btn variant="ghost" size="sm" onClick={() => go("w/studio/posts")}>
            <ArrowLeft size={15} /> 返回图文
          </Btn>
          {valid && (
            <div className="s20-pager" role="group" aria-label="切换图文">
              <Btn variant="ghost" size="sm" disabled={n <= 0} onClick={() => go("w/studio/post/" + (n - 1))} aria-label="上一张">
                <ChevronLeft size={16} />
              </Btn>
              <span>{n === 0 ? "合发" : `0${n} / 06`}</span>
              <Btn variant="ghost" size="sm" disabled={n >= 6} onClick={() => go("w/studio/post/" + (n + 1))} aria-label="下一张">
                <ChevronRight size={16} />
              </Btn>
            </div>
          )}
        </>
      }
    >
      {!valid ? (
        <Empty title="没有这张图文">
          <Btn onClick={() => go("w/studio/posts")}>回到小红书图文</Btn>
        </Empty>
      ) : E.s.error ? (
        <Empty title="没有读到图文">
          <span className="s20-emsg">{E.s.error.message}</span>
          <Btn variant="ghost" onClick={E.s.reload}>
            <RefreshCw size={16} /> 重试
          </Btn>
        </Empty>
      ) : !E.cur ? (
        E.s.pieces ? (
          <Empty title="没有这件成品">
            <span className="s20-emsg">它不存在，或者不属于当前店铺。</span>
            <Btn onClick={() => go("w/studio/posts")}>返回</Btn>
          </Empty>
        ) : (
          <Loading />
        )
      ) : (
        <FontGate>
          <Editor key={piece} E={E} n={n} />
        </FontGate>
      )}
    </OwnerShell>
  );
}

function Editor({ E, n }) {
  const { cur, row, doc } = E;
  const isBundle = n === 0;
  const [tab, setTab] = useState("copy");
  const [safe, setSafe] = useState(false);
  const [busy, setBusy] = useState("");
  const [last, setLast] = useState(null);
  // 「小陶生成配图」的候选图（还没保存）：预览和发布检查先按候选图排版，店主点「用这张图」才保存为新版本
  const [cand, setCand] = useState(null);
  useEffect(() => () => cand?.src && URL.revokeObjectURL(cand.src), [cand]);
  const shown = useMemo(() => (cand && doc && cur ? buildDoc({ ...cur, photo: cand.photo }, renderCtx()) : doc), [cand, doc, cur]);
  const pf = usePreflight(shown, cur, E.menu);
  const copyIssues = Object.keys(E.issues).filter((k) => k.startsWith("copy")).length;

  async function copyAll() {
    if (E.blocked) return toast("配文里有违规用词或个人信息，改掉后再复制", "bad");
    try {
      await navigator.clipboard.writeText(copyText(cur.copy));
      toast("已复制标题、正文和话题", "ok");
    } catch {
      toast("浏览器不允许写剪贴板，请手动选中复制", "bad");
    }
  }

  async function downloadOne() {
    if (cand) return toast("先决定要不要用小陶生成的配图（用这张图 / 保留原稿），再下载", "bad");
    if (pf?.block) {
      setTab("check");
      return toast("有违规用词或缺少 AI 标识，改好后再下载", "bad");
    }
    let r = row;
    if (E.dirty) {
      r = await E.save("下载前保存");
      if (!r) return;
    }
    setBusy("正在渲染 1080 × 1440 PNG…");
    try {
      const f = await exportPng(r);
      download(f.name, f.bytes, f.mime);
      setLast(f);
      toast(f.verified.ok ? `已下载 ${f.name}（隐式标识已读回）` : "已下载，但隐式标识读回失败", f.verified.ok ? "ok" : "bad");
    } catch (e) {
      toast("下载失败：" + e.message, "bad");
    } finally {
      setBusy("");
    }
  }

  async function zipAll() {
    let b = E.s.bundle;
    if (isBundle && E.dirty) {
      b = await E.save("打包前保存");
      if (!b) return;
    }
    setBusy("准备打包…");
    try {
      const posts = E.s.pieces.filter((p) => p.kind === "post");
      const sources = await api.get("studio/sources").catch(() => null);
      const f = await exportPostsZip(posts, b, sources, setBusy);
      download(f.name, f.bytes, f.mime);
      toast("已下载 6 张图 + 文案.txt + 素材与AI标识说明.txt", "ok");
    } catch (e) {
      toast("打包失败：" + e.message, "bad");
    } finally {
      setBusy("");
    }
  }

  const tabs = isBundle
    ? [
        ["copy", "合发文案"],
        ["history", "版本"],
      ]
    : [
        ["copy", "配文"],
        ["text", "画面文字"],
        ["photo", "配图"],
        ["check", "发布检查"],
        ["history", "版本"],
      ];

  return (
    <div className={cx("s20-ed", "s20-ed--post", isBundle && "is-bundle")}>
      <section className="s20-stage" aria-label="图文预览">
        {isBundle ? (
          <BundleStage pieces={E.s.pieces} />
        ) : (
          <>
            <div className="s20-stage__bar">
              <label className={cx("s20-tg", "s20-tg--safe", safe && "is-on")}>
                <input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} />
                <i aria-hidden="true" />
                安全边距
              </label>
              <span className="s20-stage__sp" />
              {cand ? (
                <span className="s20-cand-tag" role="status">
                  预览：小陶生成的配图（未保存）
                </span>
              ) : (
                <span className="muted s20-stage__hint">1080 × 1440 px（3:4）· 点画面文字可直接修改</span>
              )}
            </div>
            <div className="s20-stage__pv">
              <Preview
                doc={shown}
                guides={safe ? { safe: true, marks: pf?.marks } : { marks: pf?.marks }}
                label={`图文 0${n} 预览`}
                onPick={(x) => (x.key ? setTab("text") : x.mark ? setTab("check") : null)}
              />
            </div>
          </>
        )}
      </section>

      <section className="s20-side" aria-label="配文与发布">
        <header className="s20-side__h">
          {isBundle ? <Chip tone={E.blocked ? "red" : "green"}>{E.blocked ? "有违规用词" : "可发布"}</Chip> : <ReadyChip pf={pf} print={false} />}
          <span className="s20-side__v">
            第 {row.version} 版{E.dirty ? <b className="s20-dirty"> · 有未保存修改</b> : row.updatedAt ? ` · ${fmtTime(row.updatedAt)} ${row.updatedBy || ""}` : ""}
          </span>
          {E.dirty && (
            <Btn size="sm" variant="plain" onClick={E.discard}>
              <Undo2 size={15} /> 撤销
            </Btn>
          )}
          <Btn size="sm" onClick={() => E.save()} disabled={!E.dirty || E.saving || E.blocked} title="保存（⌘S / Ctrl+S）">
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
          {tabs.map(([k, t]) => {
            const bad = k === "copy" ? copyIssues : k === "check" ? (pf?.fails || 0) + (pf?.warns || 0) : k === "text" ? Object.keys(E.issues).filter((x) => x.startsWith("texts")).length : 0;
            return (
              <button key={k} role="tab" aria-selected={tab === k} className={cx("s20-tab", tab === k && "is-on")} onClick={() => setTab(k)}>
                {t}
                {bad > 0 && <i>{bad}</i>}
              </button>
            );
          })}
        </div>
        <div className="s20-side__b">
          {tab === "copy" && <CopyTab E={E} n={n} />}
          {tab === "text" && <TextTab E={E} />}
          {tab === "photo" && <PhotoTab E={E} n={n} cand={cand} setCand={setCand} onSaved={() => setTab("check")} />}
          {tab === "check" && pf && <CheckList pf={pf} onAction={(a) => a === "syncPrices" ? (E.syncPrices(), toast("已按当前菜单更新价格，记得保存", "ok")) : a === "appendAi" ? E.set("copy", null, { ...cur.copy, body: withAiLine(cur.copy.body) }) : null} />}
          {tab === "history" && <HistoryList E={E} />}
        </div>
        <footer className="s20-exp">
          <div className="s20-exp__row">
            <Btn size="sm" variant="ghost" onClick={copyAll}>
              <Copy size={15} /> 复制{isBundle ? "合发文案" : "配文"}
            </Btn>
            {!isBundle && (
              <Btn size="sm" onClick={downloadOne} disabled={Boolean(busy)}>
                <Download size={15} /> 下载这张 PNG
              </Btn>
            )}
            <Btn size="sm" variant={isBundle ? "primary" : "soft"} onClick={zipAll} disabled={Boolean(busy)}>
              <Package size={15} /> 6 张 + 文案 ZIP
            </Btn>
          </div>
          {busy ? (
            <p className="s20-exp__msg" role="status">
              {busy}
            </p>
          ) : last ? (
            <p className={cx("s20-exp__msg", !last.verified.ok && "bad")} role="status">
              <ShieldCheck size={14} /> {last.name} · {last.size.w} × {last.size.h} px · {fmtBytes(last.bytes.length)} · {last.verified.ok ? "AIGC 隐式标识已读回" : "隐式标识读回失败"}
            </p>
          ) : (
            <p className="s20-exp__msg muted">发布时保留图片右下角「AI 生成」；正文末尾保留「{AI_LINE}」。</p>
          )}
        </footer>
      </section>
    </div>
  );
}

function BundleStage({ pieces }) {
  const posts = pieces.filter((p) => p.kind === "post");
  const docs = React.useMemo(() => posts.map((p) => ({ p, doc: buildDocSafe(p) })), [posts]);
  return (
    <div className="s20-bstage">
      <p className="muted s20-small">发布顺序：01 作封面，02–06 作正文图。点图片进入单张编辑。</p>
      <div className="s20-bstage__g">
        {docs.map(({ p, doc }) => (
          <button key={p.piece} className="s20-bstage__i" onClick={() => go("w/studio/post/" + p.meta.n)} aria-label={`编辑图文 0${p.meta.n}`}>
            <Preview doc={doc} trimOnly label={`图文 0${p.meta.n}`} />
            <span>{p.meta.n === 1 ? "01 封面" : `0${p.meta.n} ${p.meta.short}`}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const buildDocSafe = (row) => buildDoc(row, renderCtx());

function CopyTab({ E, n }) {
  const { cur } = E;
  const c = cur.copy || { title: "", body: "", tags: [] };
  const [ai, setAi] = useState(null); // { loading, options, source, model, ms, error, dropped }
  const [hint, setHint] = useState("");
  const setCopy = (patch) => E.set("copy", null, { ...c, ...patch });
  const tagsText = (c.tags || []).join(" ");

  async function generate() {
    const bad = textIssues(hint);
    if (bad.length) return toast("补充要求里有违规用词，换个说法", "bad");
    setAi({ loading: true });
    try {
      const r = await runTask("studio.copy", { n, shop: E.s.shopId, current: { title: c.title, body: c.body }, hint }, { timeoutMs: 90000 });
      setAi({ options: r.options, source: r.source, model: r.model, ms: r.ms, error: r.source === "rule" ? { message: r.reason, friendly: friendly(r.code) } : null, dropped: r.dropped || 0 });
    } catch (e) {
      // 接口本身不可用（离线、未登录、服务端出错）：页面上用当前配文兜底，不给假的「AI 结果」
      setAi({ options: [], source: "rule", error: { message: e.message, friendly: e.friendly || "模型暂不可用" }, failed: true });
    }
  }

  return (
    <div className="s20-fields">
      <Field id="copy-title" label="标题（≤ 20 字）" value={c.title} max={20} onChange={(v) => setCopy({ title: v })} issues={E.issues["copy.title"]} />
      <Field id="copy-body" label="正文" value={c.body} max={1000} multiline rows={n === 0 ? 9 : 6} onChange={(v) => setCopy({ body: v })} issues={E.issues["copy.body"]} hint={/AI\s*生成/.test(c.body) ? "末尾的 AI 说明请保留" : `缺少「${AI_LINE}」`} />
      <Field
        id="copy-tags"
        label="话题（空格分开，≤ 10 个）"
        value={tagsText}
        max={120}
        onChange={(v) => setCopy({ tags: v.split(/[\s,，#]+/).filter(Boolean).slice(0, 10) })}
        issues={E.issues["copy.tags"]}
      />
      {!/AI\s*生成/.test(c.body) && (
        <Btn size="sm" variant="soft" onClick={() => setCopy({ body: withAiLine(c.body) })}>
          补上「{AI_LINE}」
        </Btn>
      )}

      <div className="s20-ai">
        <div className="s20-ai__h">
          <b>
            <Sparkles size={15} /> 换个写法
          </b>
          <span className="muted s20-small">SAIG 写 3 版，自动去掉极限词、核对价格；模型不可用时给规则版本</span>
        </div>
        <div className="s20-row">
          <input className="s20-ai__hint" value={hint} onChange={(e) => setHint(e.target.value.slice(0, 80))} placeholder="补充要求（可不填），如：口气更轻松一点" aria-label="补充要求" />
          <Btn size="sm" onClick={generate} disabled={ai?.loading}>
            {ai?.loading ? "生成中…" : "写 3 个版本"}
          </Btn>
        </div>
        {ai?.loading && <Thinking label="SAIG 正在写配文…" lines={3} compact />}
        {ai && !ai.loading && (
          <div className="s20-ai__r">
            <div className="s20-ai__src">
              {ai.source === "ai" ? <AiBadge source="ai" model={ai.model} ms={ai.ms} /> : <AiBadge source="rule" error={ai.error} />}
              {ai.dropped > 0 && <span className="muted s20-small">另有 {ai.dropped} 版没通过价格或红线校验，已丢弃</span>}
            </div>
            {ai.failed && <p className="s20-small muted">没有拿到新版本，可以继续手动修改。</p>}
            {ai.options.map((o, i) => (
              <article key={i} className="s20-opt">
                <h5>{o.title}</h5>
                <p>{o.body}</p>
                <div className="s20-opt__f">
                  <span className="muted s20-small">{o.tags.map((t) => "#" + t).join(" ")}</span>
                  <Btn size="sm" variant="ghost" onClick={() => (setCopy({ title: o.title, body: o.body, tags: o.tags }), toast("已换上这一版，记得保存", "ok"))}>
                    用这一版
                  </Btn>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 配图：「小陶生成配图」。只把文字提示词（选题、菜单用料、店主写的画面描述）发给 SAIG 生图，不发照片和顾客数据；
 * 返回的图带 AIGC 隐式标识（页面再读回核对一次），先作为候选放进预览，店主点「用这张图」才保存为新版本。
 * 生图失败、超时或像素不够：继续用原稿底图（预置图），标「原稿」并写明原因。
 */
function PhotoTab({ E, n, cand, setCand, onSaved }) {
  const { row } = E;
  const ph = row.photo;
  const box = photoBox(row.piece);
  const preset = row.meta?.visual;
  const [scene, setScene] = useState("");
  const [st, setSt] = useState(null); // { loading } | { done } | { source: "original", reason, prompt }
  const [saving, setSaving] = useState(false);

  async function generate() {
    if (textIssues(scene).length) return toast("画面描述里有违规用词或个人信息，换个说法", "bad");
    setCand(null);
    setSt({ loading: true });
    try {
      const r = await runTask("studio.image", { n, shop: E.s.shopId, scene, anchor: box?.anchor, aspect: box?.aspect }, { timeoutMs: 200000 });
      if (r.source !== "ai" || !r.image) return setSt({ source: "original", reason: r.reason, code: r.code, prompt: r.prompt, model: r.model });
      const blob = await (await fetch(r.image.dataUrl)).blob();
      const read = await inspectFile(new Uint8Array(await blob.arrayBuffer()), "配图");
      const src = URL.createObjectURL(blob);
      const im = r.image;
      setCand({ ...im, src, ms: r.ms, read: read.aigc, photo: { src, id: im.produceId, w: im.w, h: im.h, model: im.model, size: im.size, at: im.at } });
      setSt({ done: true });
    } catch (e) {
      setSt({ source: "original", reason: `模型未连接，继续用原稿底图（${e.friendly || e.message}）` });
    }
  }

  async function use() {
    if (!cand) return;
    let base = row.version;
    if (E.dirty) {
      const r = await E.save("换配图前保存文字");
      if (!r) return;
      base = r.version;
    }
    setSaving(true);
    try {
      const j = await api.post(`studio/piece/${row.piece}/photo`, {
        baseVersion: base,
        image: { dataUrl: cand.dataUrl, produceId: cand.produceId, sig: cand.sig, model: cand.model, size: cand.size, prompt: cand.prompt, at: cand.at },
      });
      E.s.replace(j.piece);
      setCand(null);
      setSt(null);
      toast(`已换上 SAIG 生成的配图，存为第 ${j.piece.version} 版；发布前看一下发布检查`, "ok");
      onSaved?.();
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setSaving(false);
    }
  }

  async function revert() {
    try {
      const j = await api.del(`studio/piece/${row.piece}/photo`);
      E.s.replace(j.piece);
      toast(`已改回原稿底图（预置图），存为第 ${j.piece.version} 版`, "ok");
    } catch (e) {
      toast(e.message, "bad");
    }
  }

  return (
    <div className="s20-fields">
      <div className="s20-photo-now">
        <b>现在用的底图</b>
        {ph ? (
          <>
            <span className="s20-ai__src">
              <AiBadge source="ai" model={ph.model} />
              <span className="muted s20-small">现场生成 · {fmtTime(ph.at)}</span>
            </span>
            <span className="muted s20-small s20-mono" title={ph.id}>
              生成编号 {ph.id} · {ph.w} × {ph.h} px（请求 {ph.size}），按图片框裁切、缩放到 1080 宽，成品 1080 × 1440
            </span>
            <div className="s20-row">
              <Btn size="sm" variant="ghost" onClick={revert} disabled={Boolean(cand) || saving}>
                <ImageIcon size={15} /> 改回原稿底图
              </Btn>
            </div>
          </>
        ) : (
          <span className="s20-ai__src">
            <Chip tone="soft">原稿</Chip>
            <span className="muted s20-small">预置图（设计阶段生成）{preset ? ` · ${preset}` : ""}，画面右下角带「AI 生成」标识</span>
          </span>
        )}
      </div>

      <div className="s20-ai">
        <div className="s20-ai__h">
          <b>
            <ImagePlus size={15} /> 小陶生成配图
          </b>
          <span className="muted s20-small">
            只把文字提示词发给 SAIG 生图（选题、菜单用料、你写的画面描述），不发照片和顾客信息；生成竖版 3:4，再按这张图的图片框裁切、缩放成 1080 × 1440。
          </span>
        </div>
        <div className="s20-row">
          <input className="s20-ai__hint" value={scene} onChange={(e) => setScene(e.target.value.slice(0, 60))} placeholder="画面描述（可不填），如：窗边，午后阳光" aria-label="画面描述" />
          <Btn size="sm" onClick={generate} disabled={st?.loading || saving}>
            {st?.loading ? "生成中…" : cand ? "再生成一张" : "小陶生成配图"}
          </Btn>
        </div>
        {st?.loading && <Thinking label="SAIG 正在生成配图（通常 20–60 秒）…" lines={2} compact />}
        {st?.source === "original" && (
          <div className="s20-ai__r" role="status">
            <div className="s20-ai__src">
              <AiBadge source="rule" label="原稿" error={{ friendly: st.reason }} />
            </div>
            {st.prompt && (
              <details>
                <summary className="s20-small">这次发给 SAIG 的提示词</summary>
                <p className="s20-small s20-mono">{st.prompt}</p>
              </details>
            )}
          </div>
        )}
        {cand && (
          <div className="s20-ai__r s20-cand">
            <div className="s20-ai__src">
              <AiBadge source="ai" model={cand.model} ms={cand.ms} />
              <span className="muted s20-small">候选配图，还没保存</span>
            </div>
            <div className="s20-cand__g">
              <span className="s20-cand__img">
                <img src={cand.src} alt={`SAIG ${cand.model} 生成的候选配图（AI 生成）`} />
                <i aria-hidden="true">AI 生成</i>
              </span>
              <ul className="s20-small s20-cand__m">
                <li>
                  来源：SAIG · {cand.model}（现场生成）
                </li>
                <li>
                  尺寸：请求 {cand.size}，实得 {cand.w} × {cand.h} px；左边预览已按图片框裁切、缩放到 1080 宽
                </li>
                <li className={cand.read?.Label === "1" && cand.read?.ProduceID === cand.produceId ? "ok" : "bad"}>
                  隐式标识：{cand.read ? `AIGC Label=${cand.read.Label} · 生成方 ${cand.read.ContentProducer} · ProduceID ${cand.read.ProduceID}` : "没读到"}
                </li>
              </ul>
            </div>
            <details>
              <summary className="s20-small">这次发给 SAIG 的提示词</summary>
              <p className="s20-small s20-mono">{cand.prompt}</p>
            </details>
            <div className="s20-row">
              <Btn size="sm" onClick={use} disabled={saving}>
                {saving ? "保存中…" : "用这张图（保存为新版本）"}
              </Btn>
              <Btn size="sm" variant="ghost" onClick={() => (setCand(null), setSt(null))} disabled={saving}>
                不用，保留现在的底图
              </Btn>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const friendly = (code) => ({ disabled: "模型已关闭", no_key: "未配置模型", timeout: "模型超时", rate: "模型繁忙", bad_json: "模型结果没通过校验" })[code] || "模型暂不可用";

function TextTab({ E }) {
  const { cur } = E;
  return (
    <div className="s20-fields">
      <p className="s20-tip">画面上的大字（矢量排版，不是图片里的字）。改完实时预览；价格从菜单同步，不能手填。</p>
      {Object.keys(cur.texts || {}).map((k) => (
        <Field key={k} id={k} label={LABELS[k] || k} value={cur.texts[k]} max={60} multiline={/\n/.test(cur.texts[k])} onChange={(v) => E.set("texts", k, v)} issues={E.issues["texts." + k]} />
      ))}
    </div>
  );
}

function HistoryList({ E }) {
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
            <Btn size="sm" variant="ghost" onClick={() => E.restore(h.version)} disabled={E.dirty}>
              恢复
            </Btn>
          )}
        </li>
      ))}
    </ul>
  );
}
