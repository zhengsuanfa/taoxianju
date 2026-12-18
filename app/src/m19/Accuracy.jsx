// #19 分类准确率：50 条模拟样本（开发集）+ 20 条留出集；规则版、模型版、当前列表（最终）三列对比，混淆矩阵与逐条明细，可一键重跑。
import React, { useMemo, useState } from "react";
import { ArrowLeft, RefreshCw, Sparkles } from "lucide-react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { Btn, Chip, Empty, Loading, toast, cx } from "../ui/kit.jsx";
import { OwnerShell, Card } from "../ui/owner.jsx";
import { AiBadge } from "../ui/ai-ui.jsx";
import { LABEL, LabelChip, dayTag, hm, useOwnerEvents } from "./common.jsx";

const pct = (m) => (m ? (m.acc * 100).toFixed(m.acc === 1 ? 0 : 1) + "%" : "—");
const L = ["good", "mid", "bad"];

export function AccuracyPage() {
  const { data, error, loading, reload } = useApi("reviews/accuracy");
  const [set, setSet] = useState("dev");
  const [only, setOnly] = useState("all");
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState("");
  useOwnerEvents((type, d) => {
    if (type === "reviews.progress") setJob({ running: d.done < d.total, done: d.done, total: d.total });
    if (type === "reviews.classified") {
      setJob(null);
      reload();
      if (d.error) toast("模型分类没完成：" + d.error, "bad");
      else toast(`模型分类完成，列表里改动 ${d.changed ?? 0} 条`, "ok");
    }
  });
  const running = job?.running || data?.job?.running;

  async function rerun(engine) {
    setBusy(engine);
    try {
      const j = await api.post("reviews/classify", { engine });
      if (engine === "rule") {
        toast(`规则版重新分类完成，改动 ${j.changed} 条`, "ok");
        reload();
      } else setJob({ running: true, done: 0, total: j.job?.total || 0 });
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy("");
    }
  }

  const items = useMemo(() => {
    const list = (data?.items || []).filter((x) => x.set === set);
    if (only === "wrong") return list.filter((x) => x.rule !== x.truth || (x.ai && x.ai !== x.truth) || (x.final && x.final !== x.truth));
    return list;
  }, [data, set, only]);

  const pack = data?.[set];
  return (
    <OwnerShell
      path="w/reviews"
      title="分类准确率"
      sub="50 条样本 + 20 条留出集"
      actions={
        <>
          <Btn variant="ghost" onClick={() => rerun("rule")} disabled={!!busy} className="r19-act">
            <RefreshCw size={16} />
            重跑规则版
          </Btn>
          <Btn onClick={() => rerun("ai")} disabled={!!busy || running || data?.ai?.ready === false} className="r19-act r19-act--main" title={data?.ai?.ready === false ? data.ai.reason : "用 SAIG 模型把列表里的评价和留出集重新分类"}>
            <Sparkles size={16} />
            {running ? `模型分类中 ${job?.done ?? data?.job?.done ?? 0}/${job?.total ?? data?.job?.total ?? ""}` : "用模型重跑"}
          </Btn>
          <Btn variant="ghost" onClick={() => go("w/reviews")} className="r19-act">
            <ArrowLeft size={16} />
            评价列表
          </Btn>
        </>
      }
    >
      {loading && !data ? (
        <Loading label="正在计算准确率…" />
      ) : error && !data ? (
        <Empty title="准确率没有算出来">{error.message}</Empty>
      ) : (
        <>
          <div className="r19-accs">
            <Stat t="规则版 · 50 条样本" m={data.dev.rule} />
            <Stat t="规则版 · 留出 20 条" m={data.holdout.rule} />
            <Stat t="模型版 · 50 条样本" m={data.dev.ai} empty={data.ai.ready ? "还没跑过模型" : "模型未连接"} />
            <Stat t="模型版 · 留出 20 条" m={data.holdout.ai} empty={data.ai.ready ? "还没跑过模型" : "模型未连接"} />
            <Stat t="评价列表当前分类" m={data.dev.final} note="50 条样本" />
          </div>
          <div className="r19-evline">
            {data.eval ? (
              <AiBadge source="ai" model={data.eval.model} ms={data.eval.ms} label={`模型最近一次分类 ${dayTag(data.eval.at)} ${hm(data.eval.at)}`} />
            ) : (
              <AiBadge source="rule" label="还没有模型分类记录" error={data.ai.ready ? null : { message: data.ai.reason }} />
            )}
            {data.eval?.failed ? <span className="bad">{data.eval.failed} 条模型没给出合法结果，按规则版本计</span> : null}
            <span className="muted">规则版每次打开页面都按当前代码重新计算；留出集 20 条不参与调规则，只用来检验有没有过拟合。真值为人工标注。</span>
          </div>
          <div className="r19-accgrid">
            <Card
              title="混淆矩阵"
              action={
                <div className="r19-seg" role="tablist" aria-label="数据集">
                  {[
                    ["dev", "50 条样本"],
                    ["holdout", "留出 20 条"],
                  ].map(([k, t]) => (
                    <button key={k} role="tab" aria-selected={set === k} className={cx(set === k && "is-on")} onClick={() => setSet(k)}>
                      {t}
                    </button>
                  ))}
                </div>
              }
            >
              <div className="r19-mxs">
                <Matrix title="规则版" m={pack.rule} />
                <Matrix title="模型版" m={pack.ai} empty="还没有模型分类结果" />
              </div>
              <p className="muted r19-small">行是真值，列是判成的类别；对角线是判对的条数。</p>
            </Card>
            <Card
              title={`逐条对比 · ${set === "dev" ? "50 条样本" : "留出 20 条"}`}
              action={
                <div className="r19-seg" role="tablist" aria-label="筛选">
                  {[
                    ["all", "全部"],
                    ["wrong", "只看判错"],
                  ].map(([k, t]) => (
                    <button key={k} role="tab" aria-selected={only === k} className={cx(only === k && "is-on")} onClick={() => setOnly(k)}>
                      {t}
                    </button>
                  ))}
                </div>
              }
              className="r19-acclist"
            >
              <div className="r19-at" role="table">
                <div className="r19-at__r r19-at__h" role="row">
                  <span>编号</span>
                  <span>评价（已打码）</span>
                  <span>真值</span>
                  <span>规则</span>
                  <span>模型</span>
                  <span>{set === "dev" ? "列表当前" : "最终"}</span>
                </div>
                <div className="r19-at__body">
                  {items.length ? (
                    items.map((x) => (
                      <div key={x.id} className="r19-at__r" role="row">
                        <span className="num">{x.id}</span>
                        <span className="r19-at__t" title={x.ruleReason}>
                          <i className="r19-stars">{"★".repeat(x.stars || 0)}</i> {x.text}
                        </span>
                        <span>
                          <LabelChip label={x.truth} />
                        </span>
                        <Cell v={x.rule} truth={x.truth} />
                        <Cell v={x.ai} truth={x.truth} title={x.aiReason} />
                        <Cell v={x.final} truth={x.truth} />
                      </div>
                    ))
                  ) : (
                    <Empty title="没有判错的条目" />
                  )}
                </div>
              </div>
            </Card>
          </div>
        </>
      )}
    </OwnerShell>
  );
}

function Stat({ t, m, empty = "—", note }) {
  return (
    <div className={cx("r19-acc", m && m.acc >= 0.9 && "is-pass", m && m.acc < 0.9 && "is-fail")}>
      <span>{t}</span>
      <b>{m ? pct(m) : empty}</b>
      <small>{m ? `${m.correct} / ${m.n} 判对${m.acc >= 0.9 ? " · 达到 90%" : " · 未达 90%"}` : note || ""}</small>
    </div>
  );
}

function Cell({ v, truth, title }) {
  if (!v) return <span className="muted">—</span>;
  const ok = v === truth;
  return (
    <span className={cx("r19-cell", ok ? "is-ok" : "is-bad")} title={title}>
      {LABEL[v][0]}
      <i aria-label={ok ? "判对" : "判错"}>{ok ? "✓" : "✗"}</i>
    </span>
  );
}

function Matrix({ title, m, empty }) {
  return (
    <div className="r19-mx">
      <p>
        <b>{title}</b>
        {m && <span className="muted">准确率 {pct(m)}</span>}
      </p>
      {m ? (
        <table>
          <thead>
            <tr>
              <th>真值 \ 判成</th>
              {L.map((p) => (
                <th key={p}>{LABEL[p][0]}</th>
              ))}
              <th>召回</th>
            </tr>
          </thead>
          <tbody>
            {L.map((t) => (
              <tr key={t}>
                <th>{LABEL[t][0]}</th>
                {L.map((p) => (
                  <td key={p} className={cx(t === p ? "is-diag" : m.matrix[t][p] ? "is-err" : "")}>
                    {m.matrix[t][p]}
                  </td>
                ))}
                <td className="muted">{m.per[t].recall == null ? "—" : Math.round(m.per[t].recall * 100) + "%"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted r19-mx__empty">{empty}</p>
      )}
    </div>
  );
}
