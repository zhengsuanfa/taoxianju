// m/club/rules 会员规则与隐私（21.13）；m/club/points 全部积分流水。
import React from "react";
import { cx, Pane, Loading } from "../ui/kit.jsx";
import { MHead, BarButtons, Deck, Note } from "../ui/mobile.jsx";
import { useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { setMemberId } from "../lib/device.js";
import { NoMember, LoadError } from "./parts.jsx";
import { DEMO_ID, md, signed, useMemberId } from "./lib.js";

const RULES = [
  ["自愿参加", "无需入会也可以点单，生日月可不填。"],
  ["消费积分", "每实付 1 元积 1 分，100 分抵 1 元。"],
  ["生日券", "生日月满 18 元减 5 元，可与积分叠加。"],
  ["消息提醒", "默认不订阅，只按同意的方式和时段发送。"],
  ["随时退订", "在「到店提醒」一键退订，不影响会员权益。"],
];

const PRIVACY = [
  ["我们只保存", "会员编号、入会日期、生日月（选填，只记月份）、积分与优惠券、会员订单，以及到店提醒的同意与退订记录（渠道、频率、时段、时间）。"],
  ["不收集", "姓名、手机号、微信号、地址、生日具体日期。所以短信和电话提醒不开通。"],
  ["店主能看到", "复购率等汇总统计和会员编号，看不到任何身份信息。"],
  ["积分怎么用", "抵扣按整百使用；抵扣后每单至少实付 1 元。订单取消或全额退款时，用掉的积分和券原样退回。"],
  ["会员号存在哪", "保存在这台手机的浏览器里。换手机或清除浏览器数据后需要重新入会（演示版本没有找回功能）。"],
  ["演示说明", "会员、积分、订单都是模拟数据；「微信服务通知」为模拟发送，没有接通真实微信。插画与菜品图为 AI 生成。"],
];

export function RulesPage() {
  const id = useMemberId();
  return (
    <div className="c21 page-in">
      <MHead title="会员规则与隐私" backTo="m/club" art={false} />
      <div className="mbody">
        <Pane className="c21-rules">
          {RULES.map(([t, b]) => (
            <div key={t}>
              <h2>{t}</h2>
              <p>{b}</p>
            </div>
          ))}
        </Pane>
        <Deck title="隐私说明" />
        <Pane className="c21-rules c21-rules--sm">
          {PRIVACY.map(([t, b]) => (
            <div key={t}>
              <h2>{t}</h2>
              <p>{b}</p>
            </div>
          ))}
        </Pane>
      </div>
      {id ? (
        <BarButtons a="返回会员页" onA={() => go("m/club")} />
      ) : (
        <BarButtons
          a="返回入会"
          onA={() => go("m/club")}
          b="查看街坊卡示例"
          onB={() => {
            setMemberId(DEMO_ID);
            go("m/club");
          }}
        />
      )}
    </div>
  );
}

export function PointsPage() {
  const id = useMemberId();
  const head = <MHead title="积分明细" backTo="m/club" art={false} />;
  const r = useApi(id ? `members/${encodeURIComponent(id)}/points` : null, [id]);
  if (!id) return <>{head}<NoMember /></>;
  if (!r.data) return <>{head}{r.loading ? <Loading /> : <LoadError error={r.error} onRetry={r.reload} />}</>;
  const { points, log } = r.data;
  return (
    <div className="c21 page-in">
      {head}
      <div className="mbody">
        <Pane className="c21-ptotal">
          <span>可用积分</span>
          <b className="num">{points}</b>
          <small>每 100 积分可抵 1 元 · 现在最多可抵 {Math.floor(points / 100)} 元</small>
        </Pane>
        <Deck title="全部流水" right={`${log.length} 笔`} />
        <Pane className="c21-plog">
          {log.map((p) => {
            const Tag = p.redeem ? "button" : "div";
            return (
              <Tag key={p.id} className={cx("c21-plog__i", p.redeem && "is-link")} onClick={p.redeem ? () => go("m/club/redeem/" + encodeURIComponent(p.orderId)) : undefined}>
                <div>
                  <b>{p.reason}</b>
                  <span>
                    {md(p.date)}
                    {p.orderNo ? ` · 订单 ${p.orderNo}` : ""}
                  </span>
                </div>
                <em className={cx(p.delta < 0 && "is-minus")}>{signed(p.delta)}</em>
                <small>余额 {p.balance}</small>
              </Tag>
            );
          })}
          {!log.length && <p className="c21-empty">还没有积分流水。</p>}
        </Pane>
        {log.some((p) => p.redeem) && <Note>带「›」的记录可以查看那一单的核销详情</Note>}
      </div>
    </div>
  );
}
