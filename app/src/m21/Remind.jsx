// m/club/remind 到店提醒：单独授权（21.06）→ 已订阅（21.07）→ 一键退订（21.08）；m/club/inbox 我收到的提醒与订阅记录。
import React, { useEffect, useState } from "react";
import { cx, Btn, Pane, KV, Loading, Chip, Empty, toast } from "../ui/kit.jsx";
import { MHead, BarButtons, BottomBar, Deck } from "../ui/mobile.jsx";
import { useApi, useEvents } from "../lib/api.js";
import { go } from "../lib/router.js";
import { NoMember, LoadError, Sheet } from "./parts.jsx";
import { CONSENT_ACTIONS, mutate, useMember, useMemberId, when } from "./lib.js";

const WAYS = [
  ["wechat", "微信服务通知"],
  ["sms", "短信"],
  ["phone", "电话"],
];

export function RemindPage() {
  const m = useMember();
  const head = <MHead title="到店提醒" backTo="m/club" art={false} />;
  if (!m.id) return <>{head}<NoMember /></>;
  if (!m.data) return <>{head}{m.loading ? <Loading /> : <LoadError error={m.error} onRetry={m.reload} />}</>;
  return <RemindBody m={m} head={head} />;
}

function RemindBody({ m, head }) {
  const v = m.data.member;
  const c = v.consent;
  const opts = m.data.options;
  const [reopen, setReopen] = useState(false);
  const [freq, setFreq] = useState(c.freq);
  const [win, setWin] = useState(c.window);
  const [pick, setPick] = useState(null); // "freq" | "window"
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setFreq(c.freq);
    setWin(c.window);
  }, [c.freq, c.window]);
  const view = c.subscribed ? "on" : c.unsubscribedAt && !reopen ? "off" : "opt";

  async function consent(next = {}) {
    setBusy(true);
    try {
      await mutate("post", v.id, "consent", { channel: "wechat", freq: next.freq || freq, window: next.window || win });
      await m.reload();
      setReopen(false);
      toast(c.subscribed ? "提醒设置已更新" : "已同意接收微信提醒", "ok");
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }
  async function unsubscribe() {
    setBusy(true);
    try {
      const j = await mutate("post", v.id, "unsubscribe");
      await m.reload();
      setReopen(false);
      toast(`已退订全部提醒${j.cancelled ? `，${j.cancelled} 条排队中的提醒已作废` : ""}`, "ok");
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }
  function choose(kind, value) {
    setPick(null);
    if (kind === "freq") setFreq(value);
    else setWin(value);
    if (view === "on") consent(kind === "freq" ? { freq: value } : { window: value });
  }

  const title = { on: "已主动订阅", off: "已退订全部提醒", opt: "选择提醒方式" }[view];
  const sub = { on: "仅按你选择的方式发送。", off: "退订立即生效，积分和券不变。", opt: "需要你单独同意，默认不发送。" }[view];
  const chip = { on: ["已订阅", "green"], off: ["已关闭", "gray"], opt: ["待授权", "gray"] }[view];
  const editable = view !== "off";

  return (
    <div className="c21 page-in">
      {head}
      <div className="mbody">
        <Pane className="c21-intent">
          <img src="art/icon/plum.png" alt="" />
          <div>
            <h2 className={cx(view === "on" && "ok")}>{title}</h2>
            <p>{sub}</p>
          </div>
        </Pane>

        <Pane className="c21-ways">
          <h2>接收方式</h2>
          {WAYS.map(([k, t]) => (
            <div key={k} className="c21-way">
              <b>{t}</b>
              {k === "wechat" ? <Chip tone={chip[1]}>{chip[0]}</Chip> : <span>关闭</span>}
            </div>
          ))}
          <p className="c21-muted">本店不收集手机号，短信和电话提醒不开通。微信服务通知为模拟发送。</p>
        </Pane>

        <Pane className="c21-rows">
          <KV k="订阅内容" v={c.topic} />
          <KV k="提醒频率" v={freq} onClick={editable ? () => setPick("freq") : undefined} />
          <KV k="接收时段" v={win} onClick={editable ? () => setPick("window") : undefined} />
        </Pane>
        <p className="c21-center">未经同意不发送消息，可随时一键退订。</p>
        {view === "on" && c.wechat?.at && <p className="c21-consent">你在 {when(c.wechat.at)} 同意：{c.wechat.text}</p>}
        {view === "off" && c.unsubscribedAt && <p className="c21-consent">退订时间 {when(c.unsubscribedAt)}。之后不会再收到任何提醒，排队中的提醒也已作废。</p>}
        <button className="c21-link" onClick={() => go("m/club/inbox")}>
          我收到的提醒与订阅记录 ›
        </button>
      </div>

      {view === "on" ? (
        <BottomBar>
          <Btn variant="danger" size="lg" block disabled={busy} onClick={unsubscribe}>
            {busy ? "处理中…" : "一键退订全部提醒"}
          </Btn>
        </BottomBar>
      ) : view === "off" ? (
        <BarButtons a="返回会员页" onA={() => go("m/club")} b="重新选择方式" onB={() => setReopen(true)} />
      ) : (
        <BarButtons a="暂不开启" onA={() => go("m/club")} b={busy ? "处理中…" : "同意接收微信提醒"} bDisabled={busy} onB={() => consent()} />
      )}

      {pick && (
        <Sheet title={pick === "freq" ? "提醒频率" : "接收时段"} onClose={() => setPick(null)}>
          <div className="c21-options" role="radiogroup">
            {(pick === "freq" ? opts.freqs.map((f) => [f, f === "每月 1 次" ? "默认" : "按自然月计算"]) : Object.entries(opts.windows)).map(([val, note]) => {
              const on = (pick === "freq" ? freq : win) === val;
              return (
                <button key={val} role="radio" aria-checked={on} className={cx(on && "is-on")} disabled={busy} onClick={() => choose(pick, val)}>
                  <b>{val}</b>
                  <span>{note}</span>
                </button>
              );
            })}
          </div>
          <p className="c21-sheet__note">{view === "on" ? "选好后立即按新的设置生效，并记入订阅记录。" : "选好后，点底部「同意接收微信提醒」才会开启。"}</p>
        </Sheet>
      )}
    </div>
  );
}

/* ---------- 我收到的提醒 ---------- */
const MSG_STATUS = {
  sent: ["已送达", "green"],
  scheduled: ["排队中", "orange"],
  cancelled: ["已作废", "gray"],
};

export function InboxPage() {
  const id = useMemberId();
  const head = <MHead title="我收到的提醒" backTo="m/club/remind" art={false} />;
  const r = useApi(id ? `members/${encodeURIComponent(id)}/messages` : null, [id]);
  useEvents(id ? ["member:" + id] : [], () => r.reload());
  if (!id) return <>{head}<NoMember /></>;
  if (!r.data) return <>{head}{r.loading ? <Loading /> : <LoadError error={r.error} onRetry={r.reload} />}</>;
  const { messages, consentLog, consent } = r.data;
  return (
    <div className="c21 page-in">
      {head}
      <div className="mbody">
        <p className="c21-banner">只有你同意后才会收到。下面是模拟的微信服务通知，没有接通真实微信。</p>
        {messages.length ? (
          messages.map((x) => (
            <Pane key={x.id} className={cx("c21-msg", x.status === "cancelled" && "is-void")}>
              <div className="c21-msg__h">
                <Chip tone="soft">{x.channelName}（模拟）</Chip>
                <Chip tone={MSG_STATUS[x.status]?.[1]}>{MSG_STATUS[x.status]?.[0]}</Chip>
              </div>
              <b>{x.title}</b>
              <p>{x.text}</p>
              <small>
                {x.status === "sent" && `送达 ${when(x.sentAt)}`}
                {x.status === "scheduled" && `将在你选的时段内送达：${when(x.sendAt)}`}
                {x.status === "cancelled" && `${x.cancelReason} · ${when(x.cancelledAt)}`}
              </small>
            </Pane>
          ))
        ) : (
          <Pane>
            <Empty icon="plum" title="还没有收到提醒">
              {consent.subscribed ? `店主发送到店提醒时，会按你选的「${consent.freq}、${consent.window}」送达。` : "你没有订阅到店提醒，店主的提醒发不到你这里。"}
            </Empty>
          </Pane>
        )}
        <Deck title="订阅记录" right={`${consentLog.length} 条`} />
        <Pane className="c21-log">
          {consentLog.map((x) => (
            <div key={x.id} className="c21-log__i">
              <b>{CONSENT_ACTIONS[x.action] || x.action}</b>
              <span>{x.seed ? `${x.date}（模拟数据）` : when(x.at)}</span>
              {x.detail?.text && <p>{x.detail.text}</p>}
              {!x.detail?.text && x.action === "subscribe" && <p>微信服务通知 · {x.detail?.freq} · {x.detail?.window}</p>}
              {x.action === "unsubscribe" && <p>关闭全部渠道{x.detail?.cancelled ? `，作废排队中的提醒 ${x.detail.cancelled} 条` : ""}；积分和券不变。</p>}
              {x.action === "birthday" && <p>{x.detail?.birthMonth ? `生日月改为 ${x.detail.birthMonth} 月` : "清空生日月"}{x.detail?.coupon ? "，发放本月生日券" : ""}</p>}
              {x.action === "join" && <p>{x.detail?.birthMonth ? `生日月 ${x.detail.birthMonth} 月` : "未填生日月"}；所有提醒默认关闭。</p>}
            </div>
          ))}
          {!consentLog.length && <p className="c21-empty">还没有记录。</p>}
        </Pane>
        <Btn variant="ghost" block size="lg" onClick={() => go("m/club/remind")}>
          {consent.subscribed ? "管理到店提醒" : "去设置到店提醒"}
        </Btn>
      </div>
    </div>
  );
}
