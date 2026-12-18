// 订单种子：
//   1. 今天上午已收的 27 单（A001–A027，匿名顾客）：26 单已出餐，A027 打包单制作中——对应设计稿后厨看板；
//      下一单就是 A028。
//   2. 近 30 天街坊会员的历史消费（#21 复购率口径用）：由 members.mjs 生成，这里只负责今天的后厨数据。
import { at, today } from "../clock.mjs";
import { rng, pad } from "./rng.mjs";
import { menuSeed } from "./menu.mjs";

const PRICE = Object.fromEntries(menuSeed().map((m) => [m.key, m]));

export function line(key, qty = 1, options = []) {
  const m = PRICE[key];
  return { id: m.id, key, name: m.name, price: m.price, qty, options, amount: m.price * qty };
}

export function orderDoc({ id, no, date, time, mode = "dine", table = "", lines, memberId = null, status = "done", remark = "", discount = null, source = "seed" }) {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const coupon = discount?.coupon || 0;
  const pointsValue = discount?.pointsValue || 0;
  const total = subtotal - coupon - pointsValue;
  const submitAt = at(date, time);
  return {
    id,
    shopId: "txj",
    no,
    date,
    mode,
    table,
    lines,
    remark,
    subtotal,
    packFee: 0,
    discount: discount ? { couponId: discount.couponId || null, coupon, points: discount.points || 0, pointsValue } : null,
    total,
    pay: "到店付款",
    memberId,
    pointsEarned: memberId && status === "done" ? Math.floor(total) : 0,
    status, // new 待制作 · cooking 制作中 · done 已出餐 · cancelled 已取消 · refunded 全额退款
    scanAt: submitAt - 40000,
    submitAt,
    receivedAt: submitAt + 3000,
    cookAt: status === "new" ? null : submitAt + 60000,
    doneAt: status === "done" ? submitAt + 420000 : null,
    source,
    createdAt: submitAt,
  };
}

/** 今天上午的后厨历史：A001–A027 */
export function todayOrdersSeed() {
  const r = rng(1218);
  const d = today();
  const combos = [
    [["yuzi"], ["egg"]],
    [["yuzi"]],
    [["classic"]],
    [["classic"], ["egg"]],
    [["scallion"], ["cucumber"]],
    [["yuzi"], ["cucumber"]],
    [["yuzi", 2]],
    [["classic"], ["yuzi"]],
  ];
  const out = [];
  for (let i = 1; i <= 27; i++) {
    const last = i === 27;
    const c = last ? [["classic"]] : r.pick(combos);
    const mins = 10 * 60 + 30 + Math.round((i / 27) * 57); // 10:30 → 11:27
    const time = last ? "11:27:16" : `${pad(Math.floor(mins / 60), 2)}:${pad(mins % 60, 2)}:${pad(r.int(0, 59), 2)}`;
    const mode = last ? "pack" : r() < 0.3 ? "pack" : "dine";
    out.push(
      orderDoc({
        id: "seed-today-" + pad(i),
        no: "A" + pad(i),
        date: d,
        time,
        mode,
        table: mode === "dine" ? pad(r.int(1, 12), 2) : "",
        lines: c.map(([k, q]) => line(k, q || 1)),
        status: last ? "cooking" : "done",
      }),
    );
  }
  return out;
}
