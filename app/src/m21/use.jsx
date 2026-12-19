// 「去使用」生日券：餐篮满 18 元 → 直接去确认订单页（带上券和 100 积分）；
// 不满 18 元 → 弹层：一键「再来一份上次点的」补进餐篮后去确认订单，或者回菜单页继续点。
import React, { useState } from "react";
import { Btn, toast, yuan } from "../ui/kit.jsx";
import { go } from "../lib/router.js";
import { Sheet } from "./parts.jsx";
import { addToCart, cartTotal, readCart } from "./lib.js";

export function useCouponFlow({ member, reorder, query = {} }) {
  const [sheet, setSheet] = useState(null);
  const table = query.t || readCart().table || "";

  function checkout(coupon) {
    const q = { coupon: coupon.id };
    if (member.points >= 100) q.points = 100;
    go("m/checkout", q);
  }

  function start(coupon) {
    if (!coupon || coupon.status !== "usable") return;
    const cart = readCart();
    const total = cartTotal(cart);
    if (total >= coupon.min) return checkout(coupon);
    setSheet({ coupon, total, cart });
  }

  const ui = sheet && (
    <UseSheet
      {...sheet}
      reorder={reorder}
      onClose={() => setSheet(null)}
      onReorder={() => {
        const ok = (reorder?.lines || []).filter((l) => !l.soldOut);
        addToCart(ok, table);
        setSheet(null);
        checkout(sheet.coupon);
      }}
      onMenu={() => {
        setSheet(null);
        toast(`生日券满 ${sheet.coupon.min} 元可用，还差 ${yuan(sheet.coupon.min - sheet.total)}`, "warn");
        go("m/menu", table ? { t: table } : {});
      }}
    />
  );
  return { start, ui };
}

function UseSheet({ coupon, total, reorder, onClose, onReorder, onMenu }) {
  const ok = (reorder?.lines || []).filter((l) => !l.soldOut);
  const sold = (reorder?.lines || []).filter((l) => l.soldOut);
  const after = total + (reorder?.subtotal || 0);
  const canReorder = ok.length > 0 && after >= coupon.min;
  return (
    <Sheet title={`${coupon.name} · 满 ${coupon.min} 减 ${coupon.value}`} onClose={onClose}>
      <p className="c21-sheet__lead">
        生日券满 {coupon.min} 元可用。{total > 0 ? `现在餐篮 ${yuan(total)}，还差 ${yuan(coupon.min - total)}。` : "餐篮还是空的。"}
      </p>
      {ok.length > 0 && (
        <div className="c21-reorder">
          <b>上次点的（{reorder.date ? `${+reorder.date.slice(5, 7)}月${+reorder.date.slice(8, 10)}日` : ""}）</b>
          <ul>
            {ok.map((l) => (
              <li key={l.id}>
                <img src={l.img} alt={l.name} />
                <span>{l.name}</span>
                <em>×{l.qty}</em>
                <i>{yuan(l.price * l.qty)}</i>
              </li>
            ))}
          </ul>
          {sold.length > 0 && <p className="c21-muted">{sold.map((l) => l.name).join("、")}今日售罄，不放进餐篮。</p>}
          <p className="c21-muted">按今天的菜单价格计算，图片为 AI 生成。</p>
        </div>
      )}
      <div className="c21-sheet__btns">
        {canReorder && (
          <Btn size="lg" block onClick={onReorder}>
            再来一份上次点的（{yuan(reorder.subtotal)}），去用券
          </Btn>
        )}
        <Btn variant={canReorder ? "ghost" : "primary"} size="lg" block onClick={onMenu}>
          去点菜，凑满 {coupon.min} 元
        </Btn>
      </div>
    </Sheet>
  );
}
