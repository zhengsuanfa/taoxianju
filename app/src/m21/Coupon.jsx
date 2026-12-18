// m/club/coupon/:id 生日券详情（21.12）与 m/club/redeem/:orderId 核销详情（21.04）。
import React from "react";
import { cx, Pane, KV, Loading, Chip, Empty, Btn, yuan } from "../ui/kit.jsx";
import { MHead, BarButtons, Note } from "../ui/mobile.jsx";
import { useApi } from "../lib/api.js";
import { go, back } from "../lib/router.js";
import { Ticket, NoMember, LoadError } from "./parts.jsx";
import { useCouponFlow } from "./use.jsx";
import { useMember, useMemberId, mdShort, signed } from "./lib.js";

/* ---------- 21.12 生日券详情 ---------- */
export function CouponPage({ params, query }) {
  const m = useMember();
  const head = <MHead title="生日券详情" backTo="m/club" art={false} />;
  if (!m.id) return <>{head}<NoMember /></>;
  if (!m.data) return <>{head}{m.loading ? <Loading /> : <LoadError error={m.error} onRetry={m.reload} />}</>;
  const c = m.data.member.coupons.find((x) => x.id === params.id);
  if (!c)
    return (
      <>
        {head}
        <div className="mbody">
          <Empty icon="gift" title="没有找到这张券">券号 {params.id} 不在你的卡包里。</Empty>
          <Btn block size="lg" onClick={() => go("m/club")}>
            回到街坊卡
          </Btn>
        </div>
      </>
    );
  return <CouponBody m={m} c={c} head={head} query={query} />;
}

function CouponBody({ m, c, head, query }) {
  const flow = useCouponFlow({ member: m.data.member, reorder: m.data.reorder, query });
  const used = c.status === "used";
  const expired = c.status === "expired";
  const end = `${+c.expires.slice(5, 7)} 月 ${+c.expires.slice(8, 10)} 日`;
  return (
    <div className="c21 page-in">
      {head}
      <div className="mbody">
        <Ticket coupon={c} onOpen={() => {}} onUse={() => flow.start(c)} onUsed={() => c.orderId && go("m/club/redeem/" + encodeURIComponent(c.orderId))} />
        <Pane className="c21-rows">
          <KV k="适用范围" v="陶仙居 · 堂食或打包" />
          <KV k="使用条件" v={`满 ${c.min} 元减 ${c.value} 元`} />
          <KV k="有效期至" v={end} />
          <KV k="可叠加" v="每 100 积分抵 1 元" />
          <KV k="状态" v={used ? "已使用" : expired ? "已过期" : "未使用"} strong={!used && !expired} />
        </Pane>
        <Note>优惠券核销后不可重复使用</Note>
      </div>
      <BarButtons
        a="返回"
        onA={() => back("m/club")}
        b={used ? "查看核销详情" : expired ? "已过期" : "去使用"}
        bDisabled={expired || (used && !c.orderId)}
        onB={() => (used ? go("m/club/redeem/" + encodeURIComponent(c.orderId)) : flow.start(c))}
      />
      {flow.ui}
    </div>
  );
}

/* ---------- 21.04 核销详情 ---------- */
const STATUS = { new: "已下单", cooking: "制作中", done: "已出餐", cancelled: "已取消", refunded: "已全额退款" };

export function RedeemPage({ params }) {
  const id = useMemberId();
  const head = <MHead title="核销详情" backTo="m/club" art={false} />;
  const r = useApi(id ? `members/${encodeURIComponent(id)}/orders/${encodeURIComponent(params.orderId)}` : null, [id]);
  if (!id) return <>{head}<NoMember /></>;
  if (!r.data) return <>{head}{r.loading ? <Loading /> : <LoadError error={r.error} onRetry={r.reload} />}</>;
  const { order: o, points: p, coupon } = r.data;
  const voided = o.status === "cancelled" || o.status === "refunded";
  const d = o.discount || {};
  const mode = o.mode === "pack" ? "打包" : "堂食";
  const count = o.lines.reduce((s, l) => s + l.qty, 0);
  return (
    <div className="c21 page-in">
      {head}
      <div className="mbody">
        <Pane className="c21-status">
          {voided ? <span className="c21-voidmark" aria-hidden="true">↺</span> : <span className="c21-tick32" aria-hidden="true">✓</span>}
          <b>
            {voided ? STATUS[o.status] : d.coupon || d.points ? "已核销" : STATUS[o.status] || "已下单"}　·　{mode} {o.no}
          </b>
          <Chip tone="soft">模拟订单</Chip>
        </Pane>

        <Pane className="c21-lines">
          <div className="c21-pane-h">
            <h2>已选菜品（{count}）</h2>
            <button className="c21-more" onClick={() => go("m/menu", o.table ? { t: o.table } : undefined)}>
              继续点单 ›
            </button>
          </div>
          {o.lines.map((l) => (
            <div key={l.id + (l.options || []).join()} className="c21-line">
              <img src={l.img} alt={l.name} />
              <div>
                <b>{l.name}</b>
                <small>{l.options?.length ? "标准份 · " + l.options.join(" · ") : l.key === "egg" ? "1 个" : "标准份"}</small>
              </div>
              <span>×{l.qty}</span>
              <em>{yuan(l.price * l.qty)}</em>
            </div>
          ))}
          <div className="c21-lines__f">
            <span>图片为 AI 生成</span>
            <b>商品合计　{yuan(o.subtotal)}</b>
          </div>
        </Pane>

        <Pane className="c21-pay">
          {d.coupon ? <KV k={coupon?.name || "生日券"} v={"− " + yuan(d.coupon)} /> : null}
          {d.points ? <KV k={`${d.points} 积分抵扣`} v={"− " + yuan(d.pointsValue)} /> : null}
          {!d.coupon && !d.points && <KV k="会员优惠" v="本单未使用" />}
          <div className="c21-pay__t">
            <b>{voided ? "原实付金额" : "实付金额"}</b>
            <em>{yuan(o.total)}</em>
          </div>
        </Pane>

        {p.before !== null && (
          <Pane className="c21-pchg">
            <h2>积分变动</h2>
            <div className="c21-pchg__g">
              {[
                ["原有", p.before],
                ["抵扣", p.used ? signed(-p.used) : "0"],
                ["获得", p.earned ? signed(p.earned) : "0"],
                ["剩余", p.after],
              ].map(([k, v], i) => (
                <div key={k}>
                  <span>{k}</span>
                  <b className={cx(i === 3 && "is-blue")}>{v}</b>
                </div>
              ))}
            </div>
          </Pane>
        )}
        <Note>
          {voided
            ? `订单${STATUS[o.status]}，${d.coupon ? "生日券和" : ""}积分已退回（当前积分 ${p.current}）`
            : d.coupon
              ? "生日券已使用，不能重复核销"
              : `下单时间 ${mdShort(o.date)} · 当前积分 ${p.current}`}
        </Note>
      </div>
      <BarButtons a="返回会员页" onA={() => go("m/club")} b="继续点单" onB={() => go("m/menu", o.table ? { t: o.table } : undefined)} />
    </div>
  );
}
