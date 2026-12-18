// #21 街坊会员模拟数据（全部虚构，没有姓名、手机号等个人信息，只有会员编号）。
// 复购率口径（近 30 天）：期内有有效消费的会员去重为分母（200 人），其中有 ≥2 笔有效订单的为分子（76 人）→ 38%。
// 有效订单 = 状态 done；取消（cancelled）和全额退款（refunded）不计。另有会员只在 30 天以前消费过，不进分母。
// 演示会员 M0618「街坊 0618」：生日 12 月，120 积分，1 张未使用的生日券（满 18 减 5），未订阅提醒。
import { addDays, today } from "../clock.mjs";
import { rng, pad } from "./rng.mjs";
import { line, orderDoc } from "./orders.mjs";

export const DEMO_MEMBER = "M0618";
const COMBOS = [
  [["yuzi"], ["egg"]], // 20
  [["yuzi"]], // 18
  [["classic"]], // 14
  [["classic"], ["egg"]], // 16
  [["scallion"], ["cucumber"]], // 18
  [["yuzi"], ["cucumber"]], // 24
  [["scallion"]], // 12
];

function endOfMonth(date) {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function birthdayCoupon(memberId, date) {
  return { id: "CP-" + memberId + "-" + date.slice(0, 7), type: "birthday", name: "生日券", value: 5, min: 18, issuedAt: date, expires: endOfMonth(date), usedAt: null, orderId: null };
}

/** 返回 { members, orders, points } */
export function membersSeed() {
  const r = rng(76200);
  const d0 = today();
  const month = +d0.slice(5, 7);
  const members = [];
  const orders = [];
  const points = [];
  const ids = [];
  for (let i = 1; i <= 236; i++) ids.push("M" + pad(i, 4));
  ids.push(DEMO_MEMBER);
  // 分组：前 75 个 + 演示会员 = 76 位复购；接下来 124 位只消费一次；再 20 位只在 30 天前消费；其余 17 位入会后未消费
  const repeat = ids.slice(0, 75).concat([DEMO_MEMBER]);
  const once = ids.slice(75, 199);
  const old = ids.slice(199, 219);
  const idle = ids.slice(219, 236);
  let n = 0;
  const mk = (memberId, dayOffset, status = "done", combo) => {
    const date = addDays(d0, dayOffset);
    const c = combo || r.pick(COMBOS);
    const time = `${pad(r.int(10, 19), 2)}:${pad(r.int(0, 59), 2)}:${pad(r.int(0, 59), 2)}`;
    const mode = r() < 0.35 ? "pack" : "dine";
    const o = orderDoc({ id: "seed-m-" + pad(++n, 4), no: "H" + pad(n, 4), date, time, mode, table: mode === "dine" ? pad(r.int(1, 12), 2) : "", lines: c.map(([k, q]) => line(k, q || 1)), memberId, status, source: "seed-member" });
    orders.push(o);
    if (status === "done") points.push({ id: "pt-" + o.id, memberId, delta: Math.floor(o.total), reason: "到店消费", orderId: o.id, date, at: o.submitAt });
    return o;
  };
  for (const id of repeat) {
    if (id === DEMO_MEMBER) continue;
    const k = r.int(2, 5);
    const days = r.shuffle(Array.from({ length: 29 }, (_, j) => -(j + 1))).slice(0, k);
    for (const dd of days) mk(id, dd);
  }
  // 演示会员：12/09、12/12、12/15（相对今天 -9、-6、-3）各一单
  mk(DEMO_MEMBER, -9, "done", [["yuzi"], ["egg"]]);
  mk(DEMO_MEMBER, -6, "done", [["yuzi"]]);
  mk(DEMO_MEMBER, -3, "done", [["yuzi"], ["egg"]]);
  once.forEach((id, j) => {
    mk(id, -r.int(1, 29));
    // 其中 12 位另有一笔取消或全额退款的订单：不能算复购
    if (j < 12) mk(id, -r.int(1, 29), j % 2 ? "cancelled" : "refunded");
  });
  for (const id of old) mk(id, -r.int(31, 45));

  for (const id of ids) {
    const mine = points.filter((p) => p.memberId === id);
    const earned = mine.reduce((s, p) => s + p.delta, 0);
    const demo = id === DEMO_MEMBER;
    const joinedDay = demo ? -60 : idle.includes(id) ? -r.int(1, 20) : -r.int(46, 200);
    const bm = demo ? month : r() < 0.55 ? r.int(1, 12) : null;
    const wechat = !demo && r() < 0.22;
    const pts = demo ? 120 : earned;
    if (demo && pts > earned) points.unshift({ id: "pt-demo-open", memberId: id, delta: pts - earned, reason: "以往消费", orderId: null, date: addDays(d0, -40), at: 0 });
    members.push({
      id,
      shopId: "txj",
      nick: "街坊 " + id.slice(1),
      joinedAt: addDays(d0, joinedDay),
      birthMonth: bm,
      points: pts,
      coupons: bm === month ? [birthdayCoupon(id, d0)] : [],
      consent: {
        wechat: wechat ? { on: true, at: addDays(d0, joinedDay + 1) } : { on: false, at: null },
        sms: { on: false, at: null },
        phone: { on: false, at: null },
        topic: "到店用餐提醒",
        freq: "每月 1 次",
        window: "11:00 – 12:00",
      },
      demo,
      source: "seed",
    });
  }
  return { members, orders, points };
}
