// 17.05 后厨确认 · 17.08 取餐号 · 17.10 单碗收单 · 17.00 订单列表
// 订单页订阅 order:<id>：后厨看板收到订单（ack）后立即显示「后厨已收单」，扫码 / 提交 / 收单都是真实时间。
import React, { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { cx, Btn, Chip, Empty, Loading, Tick, yuan, toast } from "../ui/kit.jsx";
import { MHead, BottomBar, CustomerTabs, Note, Deck } from "../ui/mobile.jsx";
import { api, useEvents } from "../lib/api.js";
import { go } from "../lib/router.js";
import { myOrders } from "../lib/device.js";
import { STATUS, elapsedOf, duration, hms, hm, tasteOf, dishImg, secs, readCart } from "./store.js";
import { DishLines, Timeline } from "./parts.jsx";

function useNow(on, ms = 1000) {
  const [now, set] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return now;
}

export function OrderPage({ params, query }) {
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let live = true;
    api.get("orders/" + encodeURIComponent(params.id)).then(
      (j) => live && setOrder(j.order),
      (e) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [params.id]);
  const conn = useEvents(["order:" + params.id], (type, data) => {
    if (type === "order.update" && data?.order) setOrder(data.order);
  });
  // 重连时补读一次
  useEffect(() => {
    if (conn === "open" && order) api.get("orders/" + encodeURIComponent(params.id)).then((j) => setOrder(j.order), () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn]);
  useEffect(() => {
    if (query.new && order && !order.receivedAt) toast("订单已提交，正在送达后厨…", "ok");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.new, !!order]);
  const now = useNow(order && !order.receivedAt && order.status === "new");

  if (error) return (
    <div className="m17-order">
      <MHead title="订单详情" backTo="m/orders" />
      {error.status === 404 ? (
        <Empty title="没有找到这张订单">订单号可能不完整，请从「我的订单」里打开。</Empty>
      ) : (
        <Empty title="订单没有加载出来">{error.message || "网络不太好，请稍后再试。"}</Empty>
      )}
      <BottomBar>
        <Btn variant="ghost" size="lg" className="mbar__a" onClick={() => go("m/orders")}>
          我的订单
        </Btn>
        <Btn size="lg" className="mbar__b" onClick={() => go("m/menu", { t: readCart().table || undefined })}>
          去点单
        </Btn>
      </BottomBar>
    </div>
  );
  if (!order) return <Loading label="正在读取订单…" />;

  const got = Boolean(order.receivedAt);
  const s = elapsedOf(order);
  const cancelled = order.status === "cancelled" || order.status === "refunded";
  const pack = order.mode === "pack";
  const steps = [
    ["new", "待制作"],
    ["cooking", "制作中"],
    ["done", "已出餐"],
  ];
  const at = steps.findIndex(([k]) => k === order.status);
  const d = order.discount;

  return (
    <div className="m17-order page-in">
      <MHead title="订单详情" backTo="m/orders" />
      <div className="mbody">
        <section className={cx("pane m17-slip", got && "is-got", cancelled && "is-cancel")} aria-live="polite">
          <div className="m17-slip__h">
            {cancelled ? <span className="m17-slip__x">×</span> : got ? <Tick size={38} /> : <span className="spin m17-slip__spin" aria-hidden="true" />}
            <div>
              <h2>{cancelled ? "订单已取消" : got ? "后厨已收单" : "已送达，等待后厨接单"}</h2>
              {!got && !cancelled && <p className="muted">已等待 {duration(secs(order.submitAt, now))}，后厨看板打开后会自动接单</p>}
              {got && !cancelled && s != null && <p className="m17-slip__time">从扫码到后厨收单，用时 {duration(s)}</p>}
            </div>
          </div>
          {pack ? (
            <div className="m17-pickup">
              <span>打包 · 取餐号</span>
              <b>{order.pickup || order.no}</b>
              <small>到店报取餐号自取 · {order.pay || "到店付款"}</small>
            </div>
          ) : (
            <p className="m17-slip__no">
              堂食 · {order.table} 桌 <b>{order.no}</b>
            </p>
          )}
          <Timeline order={order} />
          {!cancelled && (
            <ol className="m17-prog" aria-label="制作进度">
              {steps.map(([k, t], i) => (
                <li key={k} className={cx(i <= at && "is-on", i === at && "is-cur")}>
                  {t}
                  {k === "cooking" && order.cookAt ? <small>{hm(order.cookAt)}</small> : null}
                  {k === "done" && order.doneAt ? <small>{hm(order.doneAt)}</small> : null}
                </li>
              ))}
            </ol>
          )}
        </section>

        <DishLines title={`已选菜品（${order.lines.reduce((n, l) => n + l.qty, 0)}）`} lines={order.lines} total={order.subtotal} action={<span className="muted m17-snap">按下单时价格</span>} />

        <section className="pane m17-rows">
          <div className="m17-row">
            <span>口味备注</span>
            <span className="m17-row__v">{tasteOf(order) || "无"}</span>
          </div>
          {order.cutlery ? (
            <div className="m17-row">
              <span>餐具</span>
              <span className="m17-row__v">{order.cutlery} 人份</span>
            </div>
          ) : null}
          {d?.coupon > 0 && (
            <div className="m17-row">
              <span>生日券</span>
              <span className="m17-row__v">− {yuan(d.coupon)}</span>
            </div>
          )}
          {d?.pointsValue > 0 && (
            <div className="m17-row">
              <span>{d.points} 积分抵扣</span>
              <span className="m17-row__v">− {yuan(d.pointsValue)}</span>
            </div>
          )}
          <div className="m17-row">
            <span>{order.pay || "到店付款"}</span>
            <span className="m17-row__v">
              {d ? "实付" : "应付"} <b className="money m17-total">{yuan(order.total)}</b>
            </span>
          </div>
          {order.memberId && order.pointsAfter != null && (
            <div className="m17-row">
              <span>积分变化</span>
              <span className="m17-row__v">
                {order.pointsBefore}
                {d?.points ? ` − ${d.points}` : ""} + {order.pointsEarned} = <b>{cancelled ? "已退回" : order.pointsAfter}</b>
              </span>
            </div>
          )}
        </section>
        <Note>
          {order.no} · 提交于 {hms(order.submitAt)} · 订单金额按下单时价格保存，之后改价不影响
        </Note>
      </div>
      <BottomBar>
        <Btn variant="ghost" size="lg" className="mbar__a" onClick={() => go("m/orders")}>
          我的订单
        </Btn>
        <Btn size="lg" className="mbar__b" onClick={() => go("m/menu", order.mode === "dine" ? { t: order.table } : { mode: "pack" })}>
          {cancelled ? "重新点单" : "再来一单"}
        </Btn>
      </BottomBar>
    </div>
  );
}

export function OrdersPage({ query }) {
  const [ids] = useState(() => myOrders());
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!ids.length) return setOrders([]);
    api.get("orders?ids=" + encodeURIComponent(ids.join(","))).then(
      (j) => setOrders(j.orders),
      (e) => setError(e),
    );
  }, [ids]);
  useEvents(
    ids.slice(0, 10).map((id) => "order:" + id),
    (type, data) => {
      if (type === "order.update" && data?.order) setOrders((l) => (l || []).map((o) => (o.id === data.order.id ? data.order : o)));
    },
  );
  const q = query.t ? { t: query.t } : {};
  return (
    <div className="m17-orders page-in">
      <MHead title="我的订单" backTo="m/menu" />
      <CustomerTabs active={1} query={q} />
      <div className="mbody">
        <Deck title="今日订单" right="只保存在这台手机上" />
        {error ? (
          <Empty title="订单没有加载出来">{error.message}</Empty>
        ) : !orders ? (
          <Loading />
        ) : !orders.length ? (
          <Empty title="还没有订单">扫桌上的二维码点单，下单后会显示在这里。</Empty>
        ) : (
          orders.map((o) => {
            const [label, tone] = o.status === "new" && !o.receivedAt ? ["待接单", "orange"] : o.status === "new" ? ["已收单", "green"] : STATUS[o.status] || [o.status, "gray"];
            return (
              <button key={o.id} className="pane m17-ocard" onClick={() => go("m/order/" + o.id)}>
                <div className="m17-ocard__h">
                  <b>
                    {o.no}　{o.mode === "pack" ? "打包" : `堂食 · ${o.table}桌`}
                  </b>
                  <Chip tone={tone}>{label}</Chip>
                </div>
                <div className="m17-ocard__b">
                  <img className="pic" src={dishImg(o.lines[0])} alt={o.lines[0]?.name || ""} />
                  <div className="grow">
                    <span>{o.lines.map((l) => l.name + (l.qty > 1 ? "×" + l.qty : "")).join(" + ")}</span>
                    <span className="money">{yuan(o.total)}</span>
                  </div>
                  <span className="m17-ocard__go">
                    {o.receivedAt ? (
                      <>
                        <Clock3 size={13} /> {duration(elapsedOf(o))}
                      </>
                    ) : (
                      ""
                    )}
                    <br />
                    查看 ›
                  </span>
                </div>
              </button>
            );
          })
        )}
        <Note>图片为 AI 生成</Note>
      </div>
      <BottomBar>
        <Btn size="lg" className="mbar__full" onClick={() => go("m/menu", q)}>
          继续点餐
        </Btn>
      </BottomBar>
    </div>
  );
}
