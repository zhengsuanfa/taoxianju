// #19 评价管理（设计稿 19.03 评价分类 / 19.09 导入结果）：KPI、筛选、搜索、表格、导入、模拟收到新评价。
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, ChevronLeft, ChevronRight, Upload, BellRing, Plus, Download, Gauge, ShieldCheck } from "lucide-react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { Btn, Chip, Dialog, Empty, Loading, toast, cx } from "../ui/kit.jsx";
import { OwnerShell, Kpis, Card } from "../ui/owner.jsx";
import { AiBadge } from "../ui/ai-ui.jsx";
import { LabelChip, SourceTag, STATUS, when, shortPlatform, useOwnerEvents, REVIEW_EVENTS } from "./common.jsx";

const PER = 6;
const FILTERS = [
  ["all", "全部"],
  ["pending", "待回复"],
  ["bad", "差评"],
  ["mid", "中评"],
  ["good", "好评"],
  ["replied", "已回复"],
];
const pass = (f) => (r) => f === "all" || r.label === f || r.status === f;

export function openAlerts() {
  const w = window.open("#/o/alerts", "txj-alerts", "width=430,height=900");
  if (!w) go("o/alerts");
}

export function ReviewsPage({ query }) {
  const { data, error, loading, reload } = useApi("reviews");
  const [filter, setFilter] = useState(query.filter || "all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [flash, setFlash] = useState("");
  const [job, setJob] = useState(null);
  const [imported, setImported] = useState(null);
  const [dlg, setDlg] = useState("");
  const [simBusy, setSimBusy] = useState(false);
  const timer = useRef();

  useEffect(() => {
    setFilter(query.filter || "all");
    setPage(0);
  }, [query.filter]);
  useEffect(() => {
    if (data?.job?.running) setJob(data.job);
  }, [data?.job?.running]);

  useOwnerEvents((type, d) => {
    if (type === "reviews.progress") setJob((j) => ({ ...(j || {}), running: d.done < d.total, done: d.done, total: d.total }));
    if (type === "reviews.classified") setJob((j) => ({ ...(j || {}), running: false, finished: true, model: d.model, error: d.error, changed: d.changed, failed: d.failed }));
    if (REVIEW_EVENTS.has(type)) reload();
    if (type === "review.new" && d?.id) {
      setFlash(d.id);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setFlash(""), 4000);
    }
  });

  const all = data?.items || [];
  const scope = imported ? all.filter((r) => imported.ids.has(r.id)) : all;
  const list = useMemo(() => {
    const s = q.trim();
    return scope.filter(pass(filter)).filter((r) => !s || r.text.includes(s) || r.id === s.toUpperCase() || r.tags.some((t) => t.includes(s)));
  }, [scope, filter, q]);
  const pages = Math.max(1, Math.ceil(list.length / PER));
  const cur = Math.min(page, pages - 1);
  const rows = list.slice(cur * PER, cur * PER + PER);
  const c = imported ? countOf(scope) : data?.counts;

  async function simulate(body = {}) {
    setSimBusy(true);
    try {
      const j = await api.post("reviews/simulate", body);
      const r = j.review;
      setFilter("all");
      setPage(0);
      setQ("");
      toast(`已模拟收到 ${r.id}（${r.labelName}）` + (j.alerted ? `，差评提醒用时 ${j.latencyMs} 毫秒` : "，不是差评，不提醒"), j.alerted ? "warn" : "ok");
      reload();
      return true;
    } catch (e) {
      toast(e.message, "bad");
      return false;
    } finally {
      setSimBusy(false);
    }
  }

  const actions = imported ? (
    <Btn variant="ghost" onClick={() => (setImported(null), setPage(0))}>
      返回评价列表
    </Btn>
  ) : (
    <>
      <Btn variant="ghost" onClick={openAlerts} className="r19-act">
        <BellRing size={16} />
        差评提醒
      </Btn>
      <Btn onClick={() => setDlg("import")} className="r19-act r19-act--main">
        <Upload size={16} />
        导入模拟评价
      </Btn>
    </>
  );

  return (
    <OwnerShell path="w/reviews" title={imported ? "导入结果" : "评价管理"} sub="匿名模拟数据" actions={actions}>
      {loading && !data ? (
        <Loading label="正在读取评价…" />
      ) : error && !data ? (
        <Empty title="评价没有读出来">
          {error.message}
          <br />
          <Btn variant="soft" size="sm" onClick={reload}>
            重试
          </Btn>
        </Empty>
      ) : (
        <>
          <Kpis
            items={[
              [imported ? "本次导入" : "全部评价", `${c?.all ?? 0} 条`],
              ["好评", `${c?.good ?? 0} 条`, "xiaotao", "green"],
              ["中评", `${c?.mid ?? 0} 条`, "ledger", "orange"],
              ["差评", `${c?.bad ?? 0} 条`, "shop", "red"],
            ]}
          />
          <Card
            className="r19-listcard"
            title={
              imported ? (
                <span className="r19-ttl">{imported.note}</span>
              ) : (
                <span className="r19-ttl">
                  全部评价<i>/</i>
                  {filter === "all" && !q ? `最近 ${Math.min(PER, list.length)} 条` : `${FILTERS.find((x) => x[0] === filter)?.[1]} ${list.length} 条`}
                </span>
              )
            }
            action={
              <div className="r19-headact">
                {imported && <ImportStrip imported={imported} job={job} />}
                    {!imported && (
                  <>
                    <Btn variant="soft" size="sm" disabled={simBusy} onClick={() => simulate()} title="从预置的新评价里轮流取一条，模拟外卖平台推来新评价">
                      <Plus size={15} />
                      {simBusy ? "接收中…" : "模拟收到新评价"}
                    </Btn>
                    <Btn variant="plain" size="sm" onClick={() => setDlg("manual")}>
                      手动输入
                    </Btn>
                  </>
                )}
                {!imported && (c?.pendingBad ?? 0) > 0 && filter !== "bad" ? (
                  <Btn variant="soft" size="sm" onClick={() => (setFilter("bad"), setPage(0))}>
                    查看新差评 ›
                  </Btn>
                ) : null}
              </div>
            }
          >
            <div className="r19-bar">
              <div className="r19-filters" role="tablist" aria-label="筛选">
                {FILTERS.map(([k, t]) => {
                  const n = k === "all" ? scope.length : scope.filter(pass(k)).length;
                  return (
                    <button key={k} role="tab" aria-selected={filter === k} className={cx(filter === k && "is-on")} onClick={() => (setFilter(k), setPage(0))}>
                      {t}
                      <span>{n}</span>
                    </button>
                  );
                })}
              </div>
              <label className="r19-search">
                <Search size={16} aria-hidden="true" />
                <input value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} placeholder="搜索内容、编号或标签" aria-label="搜索评价" />
              </label>
              <Btn variant="plain" size="sm" onClick={() => go("w/reviews/accuracy")}>
                <Gauge size={15} />
                分类准确率
              </Btn>
              <a className="btn btn--plain btn--sm" href="./api/app/reviews/export.csv" download>
                <Download size={15} />
                导出登记表
              </a>
            </div>
            {!imported && job && (job.running || job.finished) && <JobStrip job={job} onClose={() => setJob(null)} />}
            <div className="r19-table" role="table" aria-label="评价列表">
              <div className="r19-tr r19-th" role="row">
                <span role="columnheader">编号</span>
                <span role="columnheader">评价内容</span>
                <span role="columnheader">分类</span>
                <span role="columnheader">状态</span>
                <span role="columnheader">操作</span>
              </div>
              {rows.length ? (
                rows.map((r) => <Row key={r.id} r={r} flash={flash === r.id} />)
              ) : (
                <Empty title={q ? "没有找到相关评价" : "这里还没有评价"}>{q ? "换个关键词试试。" : "可以点「导入模拟评价」或「模拟收到新评价」。"}</Empty>
              )}
            </div>
            <div className="r19-foot">
              <span className="muted">
                <ShieldCheck size={15} aria-hidden="true" />
                仅供演示 · 不连接外卖平台 · 评价已匿名，个人信息导入时已打码
              </span>
              <span className="r19-sp" />
              <span className="muted">共 {list.length} 条</span>
              <div className="r19-pager">
                <button aria-label="上一页" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
                  <ChevronLeft size={17} />
                </button>
                <span>
                  {cur + 1} / {pages}
                </span>
                <button aria-label="下一页" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          </Card>
        </>
      )}
      {dlg === "import" && (
        <ImportDialog
          onClose={() => setDlg("")}
          onDone={(j) => {
            setDlg("");
            setImported({ ids: new Set(j.ids), raw: j, note: j.kind === "samples" ? `已导入 ${j.imported} 条模拟数据，未连接外卖平台` : `已导入 ${j.imported} 条粘贴的评价（模拟），未连接外卖平台` });
            setJob(j.job);
            setFilter("all");
            setPage(0);
            reload();
          }}
        />
      )}
      {dlg === "manual" && <ManualDialog onClose={() => setDlg("")} onSubmit={async (b) => (await simulate(b)) && setDlg("")} busy={simBusy} />}
    </OwnerShell>
  );
}

function countOf(rows) {
  const c = { all: rows.length, good: 0, mid: 0, bad: 0, pendingBad: 0 };
  for (const r of rows) {
    c[r.label]++;
    if (r.label === "bad" && r.status === "pending") c.pendingBad++;
  }
  return c;
}

function Row({ r, flash }) {
  const hot = r.label === "bad" && r.status === "pending";
  const [st, tone] = STATUS[r.status] || [r.status, "gray"];
  return (
    <div className={cx("r19-tr", hot && "is-hot", flash && "is-flash")} role="row">
      <span className="r19-no" role="cell">
        <b>{r.id}</b>
        <small>{shortPlatform(r.platform)}</small>
      </span>
      <span className="r19-txt" role="cell">
        <b className={cx(hot && "is-strong")}>{r.text}</b>
        <small>
          {r.stars ? <i className="r19-stars" aria-label={r.stars + " 星"}>{"★".repeat(r.stars)}</i> : null}
          {when(r.at)}
          {r.tags.length ? " · " + r.tags.slice(0, 3).join("、") : ""}
          {r.sample ? " · 模拟样本" : r.source === "manual" ? " · 手动输入（模拟）" : r.source === "paste" ? " · 粘贴导入" : " · 模拟新评价"}
          {r.replySeeded ? " · 示例回复（规则模板）" : ""}
        </small>
      </span>
      <span className="r19-cls" role="cell">
        <LabelChip label={r.label} />
        <SourceTag source={r.labelSource} model={r.labelModel} />
      </span>
      <span role="cell" className={cx("r19-st", "is-" + tone)}>
        {st}
      </span>
      <span role="cell" className="r19-op">
        {hot ? (
          <Btn size="sm" onClick={() => go("w/reviews/" + r.id)}>
            查看详情 ›
          </Btn>
        ) : r.status === "pending" ? (
          <Btn variant="soft" size="sm" onClick={() => go("w/reviews/" + r.id)}>
            起草回复 ›
          </Btn>
        ) : (
          <Btn variant="plain" size="sm" onClick={() => go("w/reviews/" + r.id)}>
            回复记录 ›
          </Btn>
        )}
      </span>
    </div>
  );
}

function ImportStrip({ imported, job }) {
  const j = imported.raw;
  return (
    <div className="r19-imps">
      <span className="r19-strip__ok">✓ 已分类</span>
      {j.alerted.length ? (
        <span className="r19-strip__warn" title="待回复的差评导入时立即提醒店主">
          已提醒店主 {j.alerted.map((a) => `${a.id}（${a.ms} 毫秒）`).join("、")}
        </span>
      ) : (
        <span className="muted">没有待回复的差评</span>
      )}
      {job?.running ? (
        <AiBadge source="pending" label={`SAIG 模型复核中 ${job.done || 0}/${job.total || "…"}`} />
      ) : job?.finished ? (
        job.error ? <AiBadge source="rule" error={{ message: job.error }} label="模型复核部分失败" /> : <AiBadge source="ai" model={job.model} label={`模型复核完成，改动 ${job.changed ?? 0} 条`} />
      ) : (
        <AiBadge source="rule" label="规则版本" error={j.ai?.ready ? null : { message: j.ai?.reason || "模型不可用" }} />
      )}
    </div>
  );
}

function JobStrip({ job, onClose }) {
  return (
    <div className="r19-strip">
      {job.running ? (
        <AiBadge source="pending" label={`SAIG 模型重新分类中 ${job.done || 0}/${job.total || "…"}`} />
      ) : job.error ? (
        <AiBadge source="rule" error={{ message: job.error }} label="模型分类部分失败，已保留规则版本" />
      ) : (
        <AiBadge source="ai" model={job.model} label={`模型分类完成，改动 ${job.changed ?? 0} 条`} />
      )}
      <span className="r19-sp" />
      {!job.running && (
        <Btn variant="plain" size="sm" onClick={onClose}>
          知道了
        </Btn>
      )}
    </div>
  );
}

function ImportDialog({ onClose, onDone }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  async function run(body, kind) {
    setBusy(kind);
    setErr("");
    try {
      const j = await api.post("reviews/import", body);
      toast(j.note, "ok");
      onDone(j);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <Dialog title="导入模拟评价" onClose={onClose} width={640}>
      <div className="r19-imp">
        <section className="r19-imp__opt">
          <img src="art/icon/ledger.png" alt="" />
          <div>
            <b>50 条模拟样本</b>
            <p className="muted">自己编写的测试评价：36 好评、9 中评、5 差评，含五星抱怨、一星手滑、反话、只有表情、错别字，以及故意带手机号和门牌的样本（导入时打码）。重新导入会把这 50 条恢复到初始状态。</p>
          </div>
          <Btn disabled={!!busy} onClick={() => run({ source: "samples" }, "samples")}>
            {busy === "samples" ? "导入中…" : "导入 50 条"}
          </Btn>
        </section>
        <section className="r19-imp__paste">
          <label htmlFor="r19-paste">
            <b>粘贴评价</b>
            <span className="muted">每行一条，可写成「星级,评价」，例如：2,卤蛋没给</span>
          </label>
          <textarea id="r19-paste" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"5,鱼籽给得很足，下次还点\n2,酱汁洒了半袋\n还行，就是有点咸"} />
          <div className="row">
            <span className="muted r19-imp__n">{text.split(/\n/).filter((x) => x.trim()).length} 条</span>
            <span className="grow" />
            <Btn variant="ghost" disabled={!!busy || !text.trim()} onClick={() => run({ text }, "paste")}>
              {busy === "paste" ? "导入中…" : "导入粘贴的评价"}
            </Btn>
          </div>
        </section>
        {err && <p className="bad">{err}</p>}
        <p className="r19-imp__note muted">导入的评价只在本系统里分类和起草回复，不会发布到任何平台；手机号、门牌、称呼等个人信息在导入时就打码，原文不保存。</p>
      </div>
    </Dialog>
  );
}

function ManualDialog({ onClose, onSubmit, busy }) {
  const [text, setText] = useState("");
  const [star, setStar] = useState(2);
  return (
    <Dialog
      title="手动输入一条模拟评价"
      onClose={onClose}
      width={520}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            取消
          </Btn>
          <Btn disabled={busy || !text.trim()} onClick={() => onSubmit({ text, stars: star })}>
            {busy ? "接收中…" : "模拟收到这条评价"}
          </Btn>
        </>
      }
    >
      <div className="stack">
        <p className="muted">用来现场测试分类和差评提醒。这条评价会标注「手动输入（模拟）」，只存在本店的评价列表里，不会发布。</p>
        <div className="r19-starpick" role="radiogroup" aria-label="星级">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={star === n} className={cx(n <= star && "is-on")} onClick={() => setStar(n)} aria-label={n + " 星"}>
              ★
            </button>
          ))}
          <span className="muted">{star} 星</span>
        </div>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="例如：面送到坨成一团了，等了快一个小时。" maxLength={300} aria-label="评价内容" />
      </div>
    </Dialog>
  );
}
