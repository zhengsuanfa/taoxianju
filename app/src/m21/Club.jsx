// m/club 街坊会员：没有会员号 → 自愿入会（21.01）；刚入会 → 入会成功（21.09）；已入会 → 街坊卡（21.02 / 21.05 / 21.10）。
import React, { useState } from "react";
import { cx, Btn, Pane, KV, Loading, toast } from "../ui/kit.jsx";
import { BarButtons, Note } from "../ui/mobile.jsx";
import { api } from "../lib/api.js";
import { go } from "../lib/router.js";
import { setMemberId } from "../lib/device.js";
import { ClubHead, VipCard, Ticket, MonthSheet, LoadError, tableQuery } from "./parts.jsx";
import { useCouponFlow } from "./use.jsx";
import { DEMO_ID, md, mineId, mutate, saveKey, setMine, signed, useMember } from "./lib.js";

const PERKS = [
  ["xiaotao", "消费积分", "实付 1 元积 1 分"],
  ["gift", "生日券", "满 18 元减 5 元"],
  ["ledger", "积分抵扣", "每 100 分抵 1 元"],
];

export function ClubPage({ query }) {
  const m = useMember();
  if (!m.id) return <JoinView query={query} />;
  if (!m.data && m.loading)
    return (
      <>
        <ClubHead query={query} />
        <Loading label="正在打开街坊卡…" />
      </>
    );
  if (!m.data)
    return (
      <>
        <ClubHead query={query} />
        <LoadError error={m.error} onRetry={m.reload} />
      </>
    );
  if (query.welcome) return <NewbieView m={m} query={query} />;
  return <CardView m={m} query={query} />;
}

/* ---------- 21.01 自愿入会 ---------- */
function JoinView({ query }) {
  const [bm, setBm] = useState(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  async function join() {
    setBusy(true);
    try {
      const j = await api.post("members/join", { shopId: "txj", birthMonth: bm });
      saveKey(j.member.id, j.key);
      setMine(j.member.id);
      setMemberId(j.member.id);
      go("m/club", { ...(tableQuery(query) || {}), welcome: 1 }, { replace: true });
      toast(j.coupon ? "入会成功，本月生日券已放进卡包" : "入会成功", "ok");
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="c21 page-in">
      <ClubHead query={query} />
      <div className="mbody">
        <VipCard join />
        <Pane className="c21-perks">
          <h2>街坊权益</h2>
          {PERKS.map(([icon, t, v]) => (
            <div key={t} className="c21-perk">
              <img src={`art/icon/${icon}.png`} alt="" />
              <b>{t}</b>
              <span>{v}</span>
            </div>
          ))}
        </Pane>
        <Pane className="c21-rows">
          <KV k="生日月（选填）" v={bm ? `${bm} 月` : "暂不填写"} onClick={() => setPick(true)} />
          <KV k="到店提醒" v="默认关闭" />
        </Pane>
        <Note>加入会员不代表同意接收消息</Note>
        <button className="c21-link" onClick={() => go("m/club/rules")}>
          会员规则 · 隐私说明
        </button>
      </div>
      <BarButtons a="暂不加入" onA={() => go("m/menu", tableQuery(query))} b={busy ? "正在入会…" : "一键入会"} bDisabled={busy} onB={join} />
      {pick && (
        <MonthSheet
          value={bm}
          onClose={() => setPick(false)}
          onPick={(v) => {
            setBm(v);
            setPick(false);
          }}
        />
      )}
    </div>
  );
}

/* ---------- 21.09 入会成功 ---------- */
function NewbieView({ m, query }) {
  const v = m.data.member;
  const birthday = v.coupons.find((c) => c.type === "birthday" && c.status === "usable");
  return (
    <div className="c21 page-in">
      <ClubHead query={query} />
      <div className="mbody">
        <VipCard points={v.points} coupons={v.couponCount} id={v.id} />
        <Pane className="c21-welcome">
          <span className="c21-bigtick" aria-hidden="true">
            ✓
          </span>
          <div>
            <h2>入会成功</h2>
            <p>尚未订阅消息，点单不受影响。</p>
          </div>
        </Pane>
        <Pane className="c21-rows">
          <KV k="消费积分" v="每实付 1 元积 1 分" />
          <KV k="生日月" v={v.birthMonth ? `${v.birthMonth} 月${birthday ? " · 生日券已发" : ""}` : "未填写"} />
          <KV k="到店提醒" v="未订阅" />
        </Pane>
        <button className="c21-link" onClick={() => go("m/club", tableQuery(query), { replace: true })}>
          查看我的街坊卡 ›
        </button>
        <Note>演示可切换至有消费记录的模拟老顾客</Note>
      </div>
      <BarButtons
        a="去点菜"
        onA={() => go("m/menu", tableQuery(query))}
        b="查看老顾客示例"
        onB={() => {
          setMemberId(DEMO_ID);
          go("m/club", tableQuery(query), { replace: true });
        }}
      />
    </div>
  );
}

/* ---------- 21.02 街坊卡 ---------- */
const ROW_ICONS = ["xiaotao", "egg", "scallion"];

function CardView({ m, query }) {
  const { member: v, recentPoints, reorder, inbox } = m.data;
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const flow = useCouponFlow({ member: v, reorder, query });
  const mine = mineId();
  const remindText = v.consent.subscribed ? "微信已订阅" : v.consent.unsubscribedAt ? "已退订" : "未订阅";
  const birthday = v.coupons.filter((c) => c.type === "birthday");
  const show = birthday.filter((c) => c.status === "usable").concat(birthday.filter((c) => c.status === "used").slice(-1)).slice(0, 2);

  async function saveMonth(bm) {
    setBusy(true);
    try {
      const j = await mutate("put", v.id, "birthday", { birthMonth: bm });
      m.reload();
      setPick(false);
      toast(j.issued ? "生日月已保存，本月生日券已放进卡包" : j.yearly ? "生日月已保存（今年的生日券已经领过）" : "生日月已保存", "ok");
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="c21 page-in">
      <ClubHead query={query} />
      <div className="mbody">
        {v.demo && (
          <div className="c21-demo" role="note">
            <span>正在查看模拟老顾客「{v.nick}」</span>
            <button
              onClick={() => {
                setMemberId(mine && mine !== DEMO_ID ? mine : null);
                go("m/club", tableQuery(query), { replace: true });
              }}
            >
              {mine && mine !== DEMO_ID ? `切回我的会员 ${mine}` : "退出示例"}
            </button>
          </div>
        )}
        <VipCard points={v.points} coupons={v.couponCount} id={v.id} />

        {show.map((c) => (
          <Ticket
            key={c.id}
            coupon={c}
            onOpen={() => go("m/club/coupon/" + encodeURIComponent(c.id))}
            onUse={() => flow.start(c)}
            onUsed={() => c.orderId && go("m/club/redeem/" + encodeURIComponent(c.orderId))}
          />
        ))}
        {!show.length && (
          <button className="c21-hint" onClick={() => (v.birthMonth ? go("m/club/rules") : setPick(true))}>
            <img src="art/icon/gift.png" alt="" />
            <span>
              <b>生日券</b>
              <small>{v.birthMonth ? `${v.birthMonth} 月生日当月发放 · 满 18 减 5` : "填写生日月，生日当月得一张满 18 减 5 的券"}</small>
            </span>
            <i aria-hidden="true">›</i>
          </button>
        )}

        <Pane className="c21-points">
          <div className="c21-pane-h">
            <h2>积分明细</h2>
            <button className="c21-more" onClick={() => go("m/club/points")}>
              {recentPoints.length ? "最近 3 笔 · 全部 ›" : "全部 ›"}
            </button>
          </div>
          {recentPoints.length ? (
            recentPoints.map((p, i) => {
              const Tag = p.redeem ? "button" : "div";
              return (
                <Tag key={p.id} className={cx("c21-prow", p.redeem && "is-link")} onClick={p.redeem ? () => go("m/club/redeem/" + encodeURIComponent(p.orderId)) : undefined}>
                  <img src={`art/icon/${ROW_ICONS[i % 3]}.png`} alt="" />
                  <b>{p.reason}</b>
                  <span>{md(p.date)}</span>
                  <em className={cx(p.delta < 0 && "is-minus")}>{signed(p.delta)}</em>
                </Tag>
              );
            })
          ) : (
            <p className="c21-empty">还没有积分。到店消费后，每实付 1 元积 1 分。</p>
          )}
          <p className="c21-rule">每 100 积分可抵 1 元</p>
        </Pane>

        <Pane className="c21-rows">
          <KV k="生日月" v={v.birthMonth ? `${v.birthMonth} 月` : "未填写"} onClick={() => setPick(true)} />
          <KV k="到店提醒" v={remindText} onClick={() => go("m/club/remind")} strong={v.consent.subscribed} />
          <KV k="我收到的提醒" v={inbox.total ? `${inbox.total} 条` : "暂无"} onClick={() => go("m/club/inbox")} />
          <KV k="会员规则" v="查看" onClick={() => go("m/club/rules")} />
        </Pane>
        <p className="c21-foot">
          <span className="aimark">插画为 AI 生成</span>
        </p>
      </div>
      {flow.ui}
      {pick && (
        <MonthSheet
          value={v.birthMonth}
          busy={busy}
          onClose={() => setPick(false)}
          onPick={saveMonth}
          note="只记月份。生日当月到店满 18 元可用一张 5 元生日券，每人每年一张，改生日月不会重复发券。"
        />
      )}
    </div>
  );
}

