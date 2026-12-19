// #19 店主手机端：差评提醒（19.01）、核对草稿（19.02）、确认发送回复（19.07）。
import React, { useEffect, useRef, useState } from "react";
import { ChevronRight, Plus, RefreshCw, Lock, Info } from "lucide-react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { Btn, Chip, Empty, Loading, Pane, Tick, toast, cx } from "../ui/kit.jsx";
import { MHead, OwnerStrip, BarButtons, Note } from "../ui/mobile.jsx";
import { chime } from "../ui/owner.jsx";
import { Thinking } from "../ui/ai-ui.jsx";
import { CheckLine, ToneSwitch, Timeline, LogList, hm, dayTag, when, useOwnerEvents } from "./common.jsx";
import { useDraft, useCountdown, mmss, DraftSource } from "./Reply.jsx";

/* ---------------- 19.01 差评提醒 ---------------- */
export function AlertsPage() {
  const { data, error, loading, reload } = useApi("reviews?label=bad");
  const [fresh, setFresh] = useState("");
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [mtext, setMtext] = useState("");
  const [mstar, setMstar] = useState(2);
  const timer = useRef();
  const status = useOwnerEvents((type, d) => {
    if (type === "review.bad") {
      chime("alert");
      try {
        navigator.vibrate?.([120, 60, 120]);
      } catch {}
      setFresh(d.id);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setFresh(""), 6000);
      reload();
    }
    if (type === "review.replied" || type === "reviews.classified" || type === "reviews.imported") reload();
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  async function simulate(body = {}) {
    setBusy(true);
    try {
      const j = await api.post("reviews/simulate", body);
      if (!j.alerted) toast(`模拟收到 ${j.review.id}：${j.review.labelName}，不是差评，不提醒`, "ok");
      if (body.text) (setManual(false), setMtext(""));
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }

  const list = data?.items || [];
  const today = list.filter((r) => dayTag(r.at) === "今天");
  const older = list.filter((r) => dayTag(r.at) !== "今天");
  return (
    <div className="r19-m">
      <MHead title="差评提醒" backTo="" />
      <OwnerStrip tag="模拟数据" name="陶仙居 · 店主" />
      <div className="mbody">
        <div className="r19-on" role="status">
          <span className={cx("r19-live", status === "open" && "is-on")} title={status === "open" ? "实时连接正常" : "正在连接…"}>
            <span className="sr">{status === "open" ? "实时连接正常" : "正在连接"}</span>
          </span>
          差评即时提醒已开启 · 仅提醒店主
        </div>
        {loading && !data ? (
          <Loading />
        ) : error && !data ? (
          <Empty title="提醒没有读出来">{error.message}</Empty>
        ) : !list.length ? (
          <Empty title="还没有差评">新差评会在这里实时出现，并响铃提醒。</Empty>
        ) : (
          <>
            {today.length > 0 && <p className="r19-day">今天</p>}
            {today.map((r) => (
              <AlertCard key={r.id} r={r} fresh={fresh === r.id} />
            ))}
          </>
        )}
        <div className="r19-simbox">
          <Btn variant="ghost" block disabled={busy} onClick={() => simulate()}>
            <Plus size={17} />
            {busy ? "接收中…" : "模拟收到一条新评价"}
          </Btn>
          <button className="r19-linkbtn" onClick={() => setManual(!manual)} aria-expanded={manual}>
            {manual ? "收起" : "手动输入一条模拟评价"}
          </button>
          {manual && (
            <div className="r19-manual">
              <div className="r19-starpick" role="radiogroup" aria-label="星级">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} role="radio" aria-checked={mstar === n} className={cx(n <= mstar && "is-on")} onClick={() => setMstar(n)} aria-label={n + " 星"}>
                    ★
                  </button>
                ))}
              </div>
              <textarea rows={3} value={mtext} onChange={(e) => setMtext(e.target.value)} maxLength={300} placeholder="例如：酱汁洒了半袋。" aria-label="模拟评价内容" />
              <Btn block disabled={busy || !mtext.trim()} onClick={() => simulate({ text: mtext, stars: mstar })}>
                模拟收到这条评价
              </Btn>
              <p className="muted r19-small">标注为「手动输入（模拟）」，只存在本店列表里，不会发布。</p>
            </div>
          )}
        </div>
        {older.length > 0 && <p className="r19-day">更早</p>}
        {older.map((r) => (
          <AlertCard key={r.id} r={r} />
        ))}
        <Note>评价已匿名，仅向店主展示。</Note>
      </div>
      <BarButtons a="打开电脑端评价列表" onA={() => go("w/reviews", { filter: "bad" })} aVariant="primary" />
    </div>
  );
}

function AlertCard({ r, fresh }) {
  const done = r.status === "replied";
  return (
    <Pane className={cx("r19-ac", fresh && "is-fresh")}>
      <div className="r19-ac__top">
        <Chip tone={done ? "green" : "red"} className={cx(!done && "r19-new")}>
          {done ? "已处理" : "新差评"}
        </Chip>
        <span className="muted">
          {r.id} · {hm(r.at)}
        </span>
      </div>
      <p className="r19-ac__t">{r.text}</p>
      <div className="r19-ac__bot">
        <span className="muted">
          {done ? "已回复" : "待回复"}
          {done && r.replySeeded && <small>示例回复（规则模板）</small>}
          {!done && Number.isFinite(r.alertMs) && <small>提醒用时 {r.alertMs < 1000 ? r.alertMs + " 毫秒" : (r.alertMs / 1000).toFixed(1) + " 秒"}</small>}
        </span>
        {done ? (
          <Btn variant="soft" onClick={() => go("o/review/" + r.id)} className="r19-ac__btn">
            查看记录
          </Btn>
        ) : (
          <Btn onClick={() => go("o/review/" + r.id)} className="r19-ac__btn">
            去处理 <ChevronRight size={16} />
          </Btn>
        )}
      </div>
    </Pane>
  );
}

function ReviewPane({ r }) {
  return (
    <Pane className="r19-mrv">
      <Chip tone={r.label === "bad" ? "red" : r.label === "mid" ? "orange" : "green"} className="r19-mrv__chip">
        {r.labelName}　{r.id}
      </Chip>
      <p className="r19-mrv__t">{r.text}</p>
      <p className="muted r19-small">
        {r.platform} · {when(r.at)}
        {r.tags.length ? " · " + r.tags.slice(0, 2).join("、") : ""}
      </p>
    </Pane>
  );
}

/* ---------------- 19.02 核对草稿 ---------------- */
export function PhoneReview({ params }) {
  const id = String(params.id || "").toUpperCase();
  const { data, error, loading } = useApi("reviews/" + id);
  const r = data?.review;
  if (loading && !data) return <Loading />;
  if (error && !data)
    return (
      <div className="r19-m">
        <MHead title="核对草稿" backTo="o/alerts" />
        <Empty title="没有这条评价">{error.message}</Empty>
      </div>
    );
  if (r.status === "replied") return <PhoneRecord r={r} />;
  return <PhoneDraft key={r.id} r={r} initialCheck={data.check} />;
}

function PhoneDraft({ r, initialCheck }) {
  const d = useDraft(r.id, r, initialCheck);
  const busy = d.busy === "draft";
  async function next(to) {
    try {
      await d.flush();
      if (to === "approve") go(`o/review/${r.id}/approve`);
      else (toast("草稿已保存，未发送", "ok"), go("o/alerts"));
    } catch (e) {
      toast(e.message, "bad");
    }
  }
  return (
    <div className="r19-m">
      <MHead title="核对草稿" backTo="o/alerts" />
      <OwnerStrip tag="模拟数据" name="陶仙居 · 店主" />
      <div className="mbody">
        <ReviewPane r={r} />
        <Pane className="r19-md">
          <div className="r19-md__h">
            <b>回复草稿</b>
            <Chip tone="orange">未发送</Chip>
          </div>
          <ToneSwitch value={d.tone} disabled={busy} onChange={(t) => (d.setTone(t), d.generate({ tone: t }))} />
          {busy ? (
            <Thinking label="小陶正在起草…" lines={3} />
          ) : (
            <textarea className="r19-md__ta" value={d.text} onChange={(e) => d.edit(e.target.value)} aria-label="回复草稿（可修改）" maxLength={500} />
          )}
          <div className="r19-md__src">
            <DraftSource meta={d.meta} busy={d.busy} />
            <span className="r19-sp" />
            <button className="r19-linkbtn" disabled={busy} onClick={() => d.generate({ tone: d.tone, again: true })}>
              <RefreshCw size={14} /> 重新生成
            </button>
          </div>
          <hr className="r19-hr" />
          <CheckLine check={d.check} />
          {d.refused && (
            <p className="r19-refuse" role="alert">
              <Info size={16} aria-hidden="true" />
              {d.refused}
            </p>
          )}
        </Pane>
        <Note>仅模拟发送，不连接外卖平台。</Note>
      </div>
      <BarButtons a="暂不回复" onA={() => next("later")} b="预览回复" onB={() => next("approve")} bDisabled={busy || !d.text.trim()} />
    </div>
  );
}

/* ---------------- 19.07 确认发送回复 ---------------- */
export function PhoneApprove({ params }) {
  const id = String(params.id || "").toUpperCase();
  const [st, setSt] = useState({ loading: true });
  const [sending, setSending] = useState(false);
  const left = useCountdown(st.pv?.expiresAt);
  async function load() {
    setSt({ loading: true });
    try {
      const j = await api.get("reviews/" + id);
      if (j.review.status === "replied") return go("o/review/" + id, null, { replace: true });
      try {
        const pv = await api.post(`reviews/${id}/preview`, {});
        setSt({ r: j.review, pv });
      } catch (e) {
        setSt({ r: j.review, err: e.message, check: e.check, text: j.review.draft?.text });
      }
    } catch (e) {
      setSt({ err: e.message });
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  async function confirm() {
    setSending(true);
    try {
      const j = await api.post(`reviews/${id}/confirm`, { token: st.pv.token, text: st.pv.text });
      toast(`已模拟发送 · ${j.receipt.receiptNo}`, "ok");
      go("o/review/" + id, null, { replace: true });
    } catch (e) {
      toast(e.message, "bad");
      if (["token_expired", "stale", "token_used", "need_preview"].includes(e.code)) load();
    } finally {
      setSending(false);
    }
  }
  const { r, pv } = st;
  return (
    <div className="r19-m">
      <MHead title="确认发送回复" backTo={"o/review/" + id} />
      <OwnerStrip tag="模拟数据" name="陶仙居 · 店主" />
      <div className="mbody">
        {st.loading ? (
          <Loading label="正在检查回复…" />
        ) : !r ? (
          <Empty title="没有这条评价">{st.err}</Empty>
        ) : (
          <>
            <ReviewPane r={r} />
            <Pane className="r19-md">
              <div className="r19-md__h">
                <b>将公开的回复</b>
                <Chip tone="orange">未发送</Chip>
              </div>
              <p className="r19-md__txt">{pv?.text || st.text}</p>
              <hr className="r19-hr" />
              {pv ? (
                <>
                  <CheckLine check={pv.check} />
                  <p className="r19-small muted r19-lockline">
                    <Lock size={13} aria-hidden="true" />
                    {left > 0 ? `确认码 ${mmss(left)} 内有效，只对这段文字有效` : "确认码已过期，请返回修改后重新预览"}
                  </p>
                </>
              ) : (
                <>
                  <CheckLine check={st.check} />
                  <p className="bad r19-small">{st.err}</p>
                </>
              )}
            </Pane>
            <Note>仅模拟发送，不连接外卖平台。</Note>
          </>
        )}
      </div>
      <BarButtons a="返回修改" onA={() => go("o/review/" + id)} b={sending ? "发送中…" : "店主确认发送"} onB={confirm} bDisabled={!pv || sending || left <= 0} />
    </div>
  );
}

function PhoneRecord({ r }) {
  const rp = r.reply;
  const [open, setOpen] = useState(false);
  return (
    <div className="r19-m">
      <MHead title="回复记录" backTo="o/alerts" />
      <OwnerStrip tag="模拟数据" name="陶仙居 · 店主" />
      <div className="mbody">
        <Pane className="r19-msent">
          <Tick size={44} />
          <b>已模拟发送</b>
          <span className="muted">未向真实平台发送消息</span>
          <code>{rp.receiptNo}</code>
        </Pane>
        <ReviewPane r={r} />
        <Pane className="r19-md">
          <div className="r19-md__h">
            <b>店主回复</b>
            {rp.seeded && <Chip tone="gray">示例回复（规则模板）</Chip>}
            <Chip tone="green">已回复</Chip>
          </div>
          <p className="r19-md__txt r19-md__txt--box">{rp.text}</p>
          <p className="r19-rec__ok">✓ 个人信息检查通过</p>
        </Pane>
        <Pane className="r19-md">
          <div className="r19-md__h">
            <b>处理记录</b>
          </div>
          <Timeline review={r} compact />
          <button className="r19-linkbtn" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "收起详细记录" : "查看详细记录"}
          </button>
          {open && <LogList review={r} />}
          {rp.seeded && <p className="muted r19-small">示例回复：模拟样本自带，由规则模板生成，不是 SAIG 模型现场起草的。</p>}
        </Pane>
      </div>
      <BarButtons a="返回差评提醒" onA={() => go("o/alerts")} b="电脑端查看" onB={() => go("w/reviews/" + r.id, { from: "alerts" })} aVariant="ghost" />
    </div>
  );
}
