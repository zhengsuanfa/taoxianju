// #19 回复助手（设计稿 19.04 回复草稿 / 19.05 店主确认 / 19.06 模拟回执 / 19.08 回复已模拟发送）。
// 发送只有一条路：预览（服务端检查 + 签发一次性确认码）→ 店主在弹窗里点「店主确认发送」→ 服务端核对确认码与内容 → 模拟回执。
import React, { useEffect, useRef, useState } from "react";
import { RefreshCw, ArrowLeft, Send, Lock, ChevronDown, ChevronUp, PenLine, Info } from "lucide-react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { Btn, Chip, Dialog, Empty, Loading, Tell, Tick, toast, cx } from "../ui/kit.jsx";
import { OwnerShell, Card } from "../ui/owner.jsx";
import { AiBadge, Thinking, useAiStatus } from "../ui/ai-ui.jsx";
import { LabelChip, SourceTag, CheckLine, ToneSwitch, Timeline, LogList, STATUS, hms, when, dayTag, stars, useOwnerEvents } from "./common.jsx";
import { openAlerts } from "./Reviews.jsx";

/** 「小陶建议」统一成 { text, source, model?, error? }（兼容旧数据里的纯文字） */
const asAdvice = (a) => (!a ? null : typeof a === "string" ? { text: a, source: "rule" } : a);

/* ---------- 草稿编辑（电脑端与手机端共用） ---------- */
// 打开一条还没有草稿的待回复评价时自动起草一次（auto:true）：服务端已有草稿就直接返回、同一条正在起草就合并，不会重复调用模型。
export function useDraft(id, review, initialCheck) {
  const [text, setText] = useState(review?.draft?.text || "");
  const [tone, setTone] = useState(review?.draft?.tone || "natural");
  const [meta, setMeta] = useState(review?.draft || null);
  const [advice, setAdvice] = useState(asAdvice(review?.suggestion));
  const [check, setCheck] = useState(initialCheck || null);
  const [busy, setBusy] = useState(review?.status === "pending" && !review?.draft?.text ? "draft" : "");
  const [refused, setRefused] = useState("");
  const [saving, setSaving] = useState(false);
  const saved = useRef(review?.draft?.text || "");
  const timer = useRef();
  const started = useRef(false);

  async function generate(opts = {}) {
    setBusy("draft");
    setRefused("");
    try {
      const j = await api.post(`reviews/${id}/draft`, { tone, ...opts, current: opts.again ? text : "" });
      setText(j.draft.text);
      saved.current = j.draft.text;
      setTone(j.draft.tone);
      setMeta(j.draft);
      setCheck(j.check);
      if (j.suggestion) setAdvice(asAdvice(j.suggestion));
      return true;
    } catch (e) {
      if (e.code === "refuse_fake_review") setRefused(e.message);
      else toast(e.message, "bad");
      return false;
    } finally {
      setBusy("");
    }
  }
  async function save(t) {
    if (t === saved.current) return;
    setSaving(true);
    try {
      const j = await api.put(`reviews/${id}/draft`, { text: t, tone });
      saved.current = t;
      setMeta((m) => ({ ...(m || {}), ...j.draft }));
      setCheck(j.check);
    } finally {
      setSaving(false);
    }
  }
  function edit(t) {
    setText(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(t).catch((e) => toast(e.message, "bad")), 700);
  }
  async function flush() {
    clearTimeout(timer.current);
    await save(text);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (started.current || !review) return;
    started.current = true;
    if (review.status === "pending" && !review.draft?.text) generate({ tone: review.draft?.tone || "natural", auto: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review?.id]);
  return { text, edit, tone, setTone, meta, advice, check, busy, refused, setRefused, saving, generate, flush, dirty: text !== saved.current };
}

/** 确认码倒计时（秒） */
export function useCountdown(expiresAt) {
  const [left, setLeft] = useState(() => (expiresAt ? Math.max(0, Math.round((expiresAt - Date.now()) / 1000)) : 0));
  useEffect(() => {
    if (!expiresAt) return;
    const f = () => setLeft(Math.max(0, Math.round((expiresAt - Date.now()) / 1000)));
    f();
    const t = setInterval(f, 1000);
    return () => clearInterval(t);
  }, [expiresAt]);
  return left;
}
export const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** 草稿来源徽标：SAIG 模型（模型名取接口返回）/ 规则版本（写明原因）/ 店主修改；起草中只显示中性占位，不挂 SAIG 徽标 */
export function DraftSource({ meta, busy }) {
  if (busy === "draft")
    return (
      <span className="r19-dsrc" role="status">
        <Chip tone="gray">正在起草…</Chip>
      </span>
    );
  if (!meta) return null;
  return (
    <span className="r19-dsrc">
      {meta.source === "ai" ? (
        <AiBadge source="ai" model={meta.model} ms={meta.ms} />
      ) : meta.source === "owner" ? (
        <Chip tone="gray">店主手写</Chip>
      ) : (
        <AiBadge source="rule" error={meta.error ? { message: meta.error } : null} />
      )}
      {meta.edited && <Chip tone="soft">店主已修改</Chip>}
    </span>
  );
}

/* ---------- 页面 ---------- */
export function ReplyPage({ params, query }) {
  const id = String(params.id || "").toUpperCase();
  const { data, error, loading, reload } = useApi("reviews/" + id);
  useOwnerEvents((type, d) => {
    if ((type === "review.replied" || type === "reviews.classified") && (!d?.id || d.id === id)) reload();
  });
  const r = data?.review;
  const done = r?.status === "replied";
  const back = (
    <Btn variant="ghost" onClick={() => (query.from === "alerts" ? openAlerts() : go("w/reviews"))} className="r19-act">
      <ArrowLeft size={16} />
      {query.from === "alerts" ? "返回手机提醒" : "返回列表"}
    </Btn>
  );
  return (
    <OwnerShell path="w/reviews" title={done ? "回复记录" : "回复助手"} sub="模拟数据" actions={back}>
      {loading && !data ? (
        <Loading label="正在读取评价…" />
      ) : error && !data ? (
        <Empty title={error.status === 404 ? "没有这条评价" : "评价没有读出来"}>
          {error.message}
          <br />
          <Btn variant="soft" size="sm" onClick={() => go("w/reviews")}>
            回评价列表
          </Btn>
        </Empty>
      ) : done ? (
        <Record r={r} from={query.from} />
      ) : (
        <Draft key={r.id} r={r} initialCheck={data.check} ai={data.ai} onSent={reload} />
      )}
    </OwnerShell>
  );
}

/** 小陶建议：起草时模型一并给出的店内处理办法（标 SAIG + 模型名）；模型没给出时用规则查表，标「规则提示」并写原因 */
function Advice({ advice, busy }) {
  if (busy)
    return (
      <Tell className="r19-adv">
        <span className="r19-adv__h">
          小陶建议 <Chip tone="gray">生成中</Chip>
        </span>
        <span className="muted">起草回复时一并给出处理建议…</span>
      </Tell>
    );
  if (!advice?.text) return null;
  return (
    <Tell className="r19-adv">
      <span className="r19-adv__h">
        小陶建议
        {advice.source === "ai" ? <AiBadge source="ai" model={advice.model} /> : <AiBadge source="rule" label="规则提示" error={advice.error ? { message: advice.error } : null} />}
      </span>
      {advice.text}
    </Tell>
  );
}

function ReviewCard({ r, advice, busy }) {
  return (
    <Card title="评价详情" className="r19-detail">
      <div className="r19-meta">
        <LabelChip label={r.label} />
        <span className="muted">
          {r.id} · {when(r.at)}
        </span>
        <span className="r19-meta__sp" />
        <span className="r19-stars" aria-label={r.stars ? r.stars + " 星" : "无星级"}>
          {stars(r.stars)}
        </span>
      </div>
      <blockquote className="r19-quote">“{r.text}”</blockquote>
      <div className="r19-kv">
        <div>
          <span>问题标签</span>
          <span className="r19-tags">{r.tags.length ? r.tags.map((t) => <Chip key={t} tone="soft">{t}</Chip>) : <span className="muted">无</span>}</span>
        </div>
        <div>
          <span>状态</span>
          <span className={cx("r19-st", "is-" + STATUS[r.status][1])}>{STATUS[r.status][0]}</span>
        </div>
        <div>
          <span>分类依据</span>
          <span className="r19-why">
            <SourceTag source={r.labelSource} model={r.labelModel} />
            {r.reason}
          </span>
        </div>
        <div>
          <span>来源</span>
          <span className="muted">{r.platform}</span>
        </div>
      </div>
      <Advice advice={advice} busy={busy} />
      <p className="r19-anon muted">
        本页评价为匿名模拟场景。
        <br />
        不读取真实用户身份{r.pii.length ? `；原评价里的${r.pii.join("、")}已在导入时打码，原文不保存。` : "。"}
      </p>
    </Card>
  );
}

function Draft({ r, initialCheck, ai, onSent }) {
  const d = useDraft(r.id, r, initialCheck);
  const ai2 = useAiStatus();
  const [hint, setHint] = useState("");
  const [pv, setPv] = useState(null); // 预览：{ token, expiresAt, text, check }
  const [pvBusy, setPvBusy] = useState(false);
  const [issues, setIssues] = useState(null);
  const [sending, setSending] = useState(false);
  const left = useCountdown(pv?.expiresAt);
  // 预览没通过时显示的是那次的检查结果；店主改了文字（或重新生成）就作废，改回显示当前草稿的检查
  useEffect(() => setIssues(null), [d.text]);

  async function preview() {
    setPvBusy(true);
    setIssues(null);
    try {
      await d.flush();
      const j = await api.post(`reviews/${r.id}/preview`, { text: d.text });
      setPv(j);
    } catch (e) {
      if (e.check) setIssues(e.check);
      toast(e.message, "bad");
    } finally {
      setPvBusy(false);
    }
  }
  async function confirm() {
    setSending(true);
    try {
      const j = await api.post(`reviews/${r.id}/confirm`, { token: pv.token, text: pv.text });
      toast(`已模拟发送 · 回执 ${j.receipt.receiptNo}`, "ok");
      setPv(null);
      onSent();
    } catch (e) {
      toast(e.message, "bad");
      if (["token_expired", "stale", "token_used", "need_preview"].includes(e.code)) setPv(null);
    } finally {
      setSending(false);
    }
  }
  async function later() {
    try {
      await d.flush();
      toast("草稿已保存，未发送", "ok");
      go("w/reviews");
    } catch (e) {
      toast(e.message, "bad");
    }
  }
  const busy = d.busy === "draft";
  const aiOn = ai ? ai.ready : !!ai2?.configured;
  return (
    <div className="r19-two">
      <ReviewCard r={r} advice={d.advice} busy={d.busy === "draft"} />
      <Card
        title={
          <span className="r19-ttl">
            回复草稿
            <DraftSource meta={d.meta} busy={d.busy} />
          </span>
        }
        action={<Chip tone="orange" className="r19-unsent">未发送</Chip>}
        className="r19-draft"
      >
        <div className="r19-toneline">
          <span className="muted">回复语气</span>
          <ToneSwitch value={d.tone} disabled={busy} onChange={(t) => (d.setTone(t), d.generate({ tone: t }))} />
          <span className="r19-sp" />
          <span className="muted r19-small">{aiOn ? "由 SAIG 模型起草，规则版本兜底" : "模型未连接，使用规则版本起草"}</span>
        </div>
        <div className={cx("r19-editor", busy && "is-busy")}>
          {busy ? (
            <Thinking label={aiOn ? "小陶正在针对这条评价起草…" : "规则版本起草中…"} lines={3} />
          ) : (
            <textarea value={d.text} onChange={(e) => d.edit(e.target.value)} aria-label="回复草稿（可修改）" maxLength={500} />
          )}
          <div className="r19-editor__foot">
            <span>
              <PenLine size={14} aria-hidden="true" /> 草稿 · 可修改
            </span>
            <span>{d.saving ? "保存中…" : d.dirty ? "未保存" : "已保存"}</span>
            <span className="r19-sp" />
            <span>{d.text.length} 字</span>
          </div>
        </div>
        <div className="r19-genline">
          <Btn variant="ghost" size="sm" disabled={busy} onClick={() => d.generate({ tone: d.tone, hint, again: true })}>
            <RefreshCw size={15} />
            重新生成
          </Btn>
          <input className="r19-hint" value={hint} onChange={(e) => (setHint(e.target.value), d.setRefused(""))} placeholder="补充要求（可选），如：提一下酱盒换了带卡扣的" aria-label="对草稿的补充要求" maxLength={200} />
          <CheckLine check={issues || d.check} align="right" />
        </div>
        {d.refused && (
          <p className="r19-refuse" role="alert">
            <Info size={16} aria-hidden="true" />
            {d.refused}
          </p>
        )}
        <Tell>只生成回复草稿，必须由店主确认后才会发送。</Tell>
        <div className="r19-btns">
          <Btn variant="ghost" size="lg" onClick={later} disabled={busy}>
            暂不回复
          </Btn>
          <Btn size="lg" onClick={preview} disabled={busy || pvBusy || !d.text.trim()}>
            {pvBusy ? "检查中…" : "预览回复"}
          </Btn>
        </div>
      </Card>
      {pv && (
        <Dialog
          title="确认发送回复？"
          onClose={() => setPv(null)}
          width={624}
          footer={
            <>
              <span className="r19-ttlx muted">{left > 0 ? `确认码 ${mmss(left)} 内有效` : "确认码已过期，请返回重新预览"}</span>
              <Btn variant="ghost" onClick={() => setPv(null)}>
                返回修改
              </Btn>
              <Btn onClick={confirm} disabled={sending || left <= 0}>
                <Send size={15} />
                {sending ? "发送中…" : "店主确认发送"}
              </Btn>
            </>
          }
        >
          <div className="r19-cf">
            <div className="r19-cf__rv">
              <Chip tone="gray">模拟评价 {r.id}</Chip>
              <span>{r.text}</span>
            </div>
            <p className="r19-cf__h">将公开的回复</p>
            <div className="r19-cf__box">{pv.text}</div>
            <p className="r19-cf__ok">
              ✓ 已检查个人信息<i>·</i>仅模拟发送，不连接真实平台
            </p>
            {pv.check?.warnings?.length ? <CheckLine check={{ ...pv.check, piiOk: false }} /> : null}
            <p className="r19-cf__lock muted">
              <Lock size={13} aria-hidden="true" />
              确认码只对这段文字有效；回去修改后需要重新预览。
            </p>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** 回复记录里的「草稿来源」（模型名取当时接口返回、存在回复记录里的值） */
export function replySourceText(rp) {
  if (rp.seeded || rp.source === "template") return "规则模板（示例回复）";
  if (rp.source === "ai") return "SAIG 模型" + (rp.model ? " · " + rp.model : "");
  if (rp.source === "owner") return "店主手写";
  return "规则版本";
}

function Record({ r, from }) {
  const rp = r.reply;
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="r19-sent">
        <Tick size={40} />
        <b>已模拟发送</b>
        <span>未向真实平台发送消息</span>
        <span className="r19-sp" />
        <span className="r19-sent__no">模拟回执 {rp.receiptNo}</span>
      </div>
      <div className="r19-rec">
        <Card title="回复详情">
          <div className="r19-meta">
            <Chip tone="gray">模拟评价 {r.id}</Chip>
            <LabelChip label={r.label} />
            <span className="muted">
              {r.platform} · {when(r.at)}
            </span>
          </div>
          <p className="r19-rec__rv">{r.text}</p>
          <hr className="r19-hr" />
          <p className="r19-rec__h">
            店主回复
            {rp.seeded && <Chip tone="gray">示例回复（规则模板）</Chip>}
          </p>
          <div className="r19-rec__box">{rp.text}</div>
          <p className="r19-rec__ok">✓ 个人信息检查通过</p>
          <dl className="r19-rec__dl">
            <div>
              <dt>确认人</dt>
              <dd>{rp.confirmedByName || (rp.confirmedBy === "u1" ? "陶仙居店主" : rp.confirmedBy)}</dd>
            </div>
            <div>
              <dt>确认时间</dt>
              <dd>
                {dayTag(rp.confirmedAt)} {hms(rp.confirmedAt)}
              </dd>
            </div>
            <div>
              <dt>草稿来源</dt>
              <dd>
                {replySourceText(rp)}
                {rp.edited ? " · 店主修改过" : ""}
              </dd>
            </div>
            <div>
              <dt>发送方式</dt>
              <dd>仅模拟发送（{r.platform}）</dd>
            </div>
          </dl>
          {rp.seeded && <p className="r19-rec__seed muted">示例回复：模拟样本自带，由规则模板生成，不是 SAIG 模型现场起草的。</p>}
        </Card>
        <Card title="处理记录" className="r19-recside">
          <Timeline review={r} />
          <button className="r19-more" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            {open ? "收起详细记录" : "查看详细记录"}
          </button>
          {open && <LogList review={r} />}
          <div className="r19-arch muted">
            <Lock size={14} aria-hidden="true" /> 已归档 · 每一步时间由系统记录
          </div>
          <Btn size="lg" block onClick={() => (from === "alerts" ? openAlerts() : go("w/reviews"))}>
            {from === "alerts" ? "返回手机提醒" : "返回评价列表"}
          </Btn>
        </Card>
      </div>
    </>
  );
}
