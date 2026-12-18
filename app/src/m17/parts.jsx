// #17 本题共用的小控件：加减按钮、开关、已选菜品清单、扫码→提交→收单时间线、打印区。
import React from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";
import { cx, yuan } from "../ui/kit.jsx";
import { hms, elapsedOf, duration, tasteOf, placeText, dishImg } from "./store.js";

/** −  数量  + ；可点区域 44×44，图形按设计稿 23px 圆 */
export function Stepper({ qty, onAdd, onDec, name = "", disabled, big }) {
  return (
    <div className={cx("m17-step", big && "is-big")}>
      {qty > 0 && (
        <>
          <button className="m17-step__b m17-step__b--dec" onClick={onDec} aria-label={`减少一份${name}`}>
            <i>
              <Minus strokeWidth={2.6} />
            </i>
          </button>
          <b className="m17-step__n" aria-live="polite">
            {qty}
          </b>
        </>
      )}
      <button className="m17-step__b m17-step__b--add" onClick={onAdd} disabled={disabled} aria-label={`加一份${name}`}>
        <i>
          <Plus strokeWidth={2.6} />
        </i>
      </button>
    </div>
  );
}

export function Switch({ on, onChange, label, disabled }) {
  return (
    <button role="switch" aria-checked={!!on} aria-label={label} className={cx("m17-switch", on && "is-on")} onClick={() => onChange(!on)} disabled={disabled}>
      <i />
    </button>
  );
}

/** 已选菜品清单（核对订单、订单详情共用） */
export function DishLines({ lines, title, action, footNote = "图片为 AI 生成", total, totalLabel = "商品合计" }) {
  return (
    <section className="m17-lines pane">
      <header className="m17-lines__h">
        <h2>{title}</h2>
        {action}
      </header>
      {lines.map((l, i) => (
        <div className="m17-lines__r" key={l.id + i}>
          <img className="pic" src={dishImg(l)} alt={l.name} />
          <div className="grow">
            <b>{l.name}</b>
            <span>{["标准份", ...(l.options || [])].join(" · ")}</span>
          </div>
          <span className="m17-lines__q">×{l.qty}</span>
          <span className="money m17-lines__p">{yuan(l.amount ?? l.price * l.qty)}</span>
        </div>
      ))}
      <footer className="m17-lines__f">
        <span>{footNote}</span>
        {total != null && (
          <b>
            {totalLabel} {yuan(total)}
          </b>
        )}
      </footer>
    </section>
  );
}

/** 扫码 → 已提交 → 后厨收到 */
export function Timeline({ order, compact }) {
  const pts = [
    ["扫码", order.scanAt],
    ["已提交", order.submitAt],
    ["后厨收到", order.receivedAt],
  ];
  return (
    <ol className={cx("m17-tl", compact && "is-compact")} aria-label="下单时间">
      {pts.map(([t, at]) => (
        <li key={t} className={at ? "is-on" : ""}>
          <i aria-hidden="true" />
          <b>{t}</b>
          <span className="num">{at ? hms(at) : t === "后厨收到" ? "等待中" : "—"}</span>
        </li>
      ))}
    </ol>
  );
}

export const elapsedText = (o) => {
  const s = elapsedOf(o);
  return s == null ? "" : `用时 ${duration(s)}`;
};

/* ---------- 打印 ---------- */
/** 渲染到 body 下的打印区；打印时只显示它 */
export function PrintZone({ children }) {
  return createPortal(<div className="m17-printzone">{children}</div>, document.body);
}
export function printNow(kind = "ticket") {
  const h = document.documentElement;
  h.classList.add("m17-printing", "m17-print-" + kind);
  const done = () => {
    h.classList.remove("m17-printing", "m17-print-" + kind);
    removeEventListener("afterprint", done);
  };
  addEventListener("afterprint", done);
  setTimeout(() => {
    window.print();
    setTimeout(done, 500);
  }, 60);
}

/** 58mm 热敏小票 */
export function Ticket58({ order, shopName = "陶仙居鱼籽炸酱面" }) {
  if (!order) return null;
  const taste = tasteOf(order);
  const s = elapsedOf(order);
  return (
    <article className="m17-ticket">
      <p className="m17-ticket__shop">{shopName}</p>
      <p className="m17-ticket__k">后厨小票</p>
      <p className="m17-ticket__no">{order.no}</p>
      <p className="m17-ticket__mode">{placeText(order)}</p>
      <hr />
      <p className="m17-ticket__taste">口味备注：{taste || "无"}</p>
      <hr />
      {order.lines.map((l, i) => (
        <div className="m17-ticket__l" key={i}>
          <span>{l.name}</span>
          <span>×{l.qty}</span>
          <span>{l.amount}</span>
          {l.options?.length > 0 && <em>{l.options.join("、")}</em>}
        </div>
      ))}
      <hr />
      {order.discount && (
        <p className="m17-ticket__row">
          <span>小计 {order.subtotal}</span>
          <span>会员优惠 -{Math.round((order.subtotal - order.total) * 100) / 100}</span>
        </p>
      )}
      <p className="m17-ticket__total">
        合计 ¥{order.total} · {order.pay || "到店付款"}
      </p>
      {order.cutlery ? <p>餐具 {order.cutlery} 份</p> : null}
      <hr />
      <p>扫码 {hms(order.scanAt)}</p>
      <p>提交 {hms(order.submitAt)}</p>
      <p>
        收单 {hms(order.receivedAt)}
        {s != null ? ` · 用时 ${duration(s)}` : ""}
      </p>
      <p>打印 {hms(Date.now())}</p>
    </article>
  );
}
