// #17 扫码点单智能体：下单金额 = 当前菜单价 × 数量（减会员优惠）、改价 / 售罄即时生效、已成单保留价格快照、
// 后厨收单、店主权限与跨店隔离、红线（极限词 / 功效说法）、小陶点单的规则版本。
// 运行：node --test test/17-order.test.mjs（不调用模型；数据写在临时目录）
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const DIR = mkdtempSync(path.join(tmpdir(), "txj-17-"));
process.env.TXJ_DATA_DIR = DIR;
process.env.SAIG_DISABLED = "1";
process.env.SAIG_LOG = "off";
process.env.TXJ_TODAY = "2026-12-18";

let handle, col, bus, t17, r17, guard;
const B = "http://127.0.0.1/api/";

before(async () => {
  rmSync(DIR, { recursive: true, force: true });
  ({ handle } = await import("../server/api.mjs"));
  ({ col } = await import("../server/store.mjs"));
  bus = await import("../server/bus.mjs");
  t17 = await import("../server/tasks/t17.mjs");
  r17 = await import("../server/routes/r17.mjs");
  guard = await import("../server/guard.mjs");
});

function client() {
  let cookie = "";
  return async function call(method, p, body) {
    const url = p.startsWith("ai/") ? B + p : B + "app/" + p;
    const r = await handle(
      new Request(url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }),
      { ip: "127.0.0.1" },
    );
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    const text = await r.text();
    let j;
    try {
      j = JSON.parse(text);
    } catch {
      j = { text };
    }
    return { status: r.status, ...j };
  };
}
async function login(name = "taoxianju", password = "txj-demo-2026") {
  const c = client();
  const r = await c("POST", "auth/login", { login: name, password });
  assert.equal(r.status, 200, "店主登录");
  return c;
}
const anon = client();
const reset = async () => assert.equal((await anon("POST", "demo/reset", { scope: "17" })).status, 200);
const menu = async () => (await anon("GET", "menu/txj")).items;
const price = (items, id) => items.find((x) => x.id === id).price;
const line = (id, qty, p, options = []) => ({ id, qty, price: p, options });
const order = (body) => anon("POST", "orders", { shopId: "txj", table: "06", mode: "dine", remark: "", scanAt: Date.now() - 20000, ...body });

/** 直接挂一个订阅者到推送总线上（和 SSE 连接收到的是同一份事件） */
function listen(topic) {
  const got = [];
  const sub = { topics: new Set([topic]), send: (ev) => got.push(ev) };
  globalThis.__txjBus.subs.add(sub);
  return { got, off: () => globalThis.__txjBus.subs.delete(sub) };
}

test("菜单：公开可读，按顺序，售罄标记，带分类与版本", async () => {
  await reset();
  const r = await anon("GET", "menu/txj");
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.items.map((x) => x.id),
    ["txj-yuzi", "txj-classic", "txj-scallion", "txj-egg", "txj-cucumber", "txj-plum", "txj-roe", "txj-sauce"],
  );
  assert.equal(price(r.items, "txj-yuzi"), 18);
  assert.equal(r.items.find((x) => x.id === "txj-plum").soldOut, true, "酸梅汤示例为已售罄");
  assert.ok(r.categories.length >= 4 && typeof r.version === "number");
  assert.equal((await anon("GET", "menu/nope")).status, 404);
  for (const it of r.items) assert.equal(guard.scanRedline([it.name, it.desc, it.ingredients].join(" ")).length, 0, `${it.name} 不含极限词 / 功效说法`);
});

test("设计算例：鱼籽炸酱面 18 + 卤蛋 2，备注不要葱 → A028，金额 20，后厨收单", async () => {
  await reset();
  const items = await menu();
  const lines = [line("txj-yuzi", 1, price(items, "txj-yuzi"), ["不要葱"]), line("txj-egg", 1, price(items, "txj-egg"))];
  const q = await anon("POST", "quote", { shopId: "txj", lines, mode: "dine" });
  assert.equal(q.status, 200);
  assert.equal(q.quote.subtotal, 20);
  assert.equal(q.quote.total, 20);

  const kitchen = listen("kitchen:txj");
  const r = await order({ lines, remark: "不要葱", cutlery: 1 });
  kitchen.off();
  assert.equal(r.status, 200, r.message);
  assert.equal(kitchen.got[0]?.type, "order.new", "新单推送到后厨");
  const o = r.order;
  assert.equal(o.no, "A028", "接着今天的 27 单编号");
  assert.equal(o.total, 20);
  assert.equal(o.subtotal, 20);
  assert.equal(o.lines.reduce((s, l) => s + l.price * l.qty, 0), o.total, "金额 = Σ 单价 × 数量");
  assert.deepEqual(o.lines[0].options, ["不要葱"]);
  assert.equal(o.remark, "不要葱");
  assert.equal(o.status, "new");
  assert.equal(o.receivedAt, null);
  assert.ok(o.id.length >= 18 && /^o[A-Za-z0-9_-]+$/.test(o.id), "订单号难以猜测（随机 120 位）");
  assert.ok(o.submitAt - o.scanAt >= 19000 && o.submitAt - o.scanAt < 60000, "记录扫码时间");

  const k = await login();
  const watch = listen("order:" + o.id);
  const ack = await k("POST", `orders/${o.id}/ack`);
  watch.off();
  assert.equal(watch.got[0]?.type, "order.update", "顾客订单页收到「后厨已收单」推送");
  assert.equal(watch.got[0].data.order.receivedAt, ack.order.receivedAt);
  assert.equal(ack.status, 200);
  assert.ok(ack.order.receivedAt >= o.submitAt);
  assert.ok(ack.order.receivedAt - o.scanAt < 60000, "从扫码到后厨收单 < 60 秒");
  const again = await k("POST", `orders/${o.id}/ack`);
  assert.equal(again.order.receivedAt, ack.order.receivedAt, "重复收单不改时间");

  const pub = await anon("GET", `orders/${o.id}`);
  assert.equal(pub.order.receivedAt, ack.order.receivedAt, "顾客端看得到后厨收单时间");
  const many = await anon("GET", `orders?ids=${o.id},nope`);
  assert.equal(many.orders.length, 1);

  const board = await k("GET", "kitchen/txj");
  assert.equal(board.status, 200);
  assert.equal(board.orders[0].no, "A028", "最新的单排在最前");
  const kp = board.kpis;
  assert.equal(kp.total, 28);
  assert.equal(kp.new, 1);
  assert.equal(kp.cooking, 1);
  assert.equal(kp.done, 26);
});

test("打包单有取餐号，堂食必须有桌号，空餐篮不能下单", async () => {
  await reset();
  const pack = await anon("POST", "orders", { shopId: "txj", mode: "pack", lines: [line("txj-classic", 2, 14)], scanAt: Date.now() });
  assert.equal(pack.status, 200);
  assert.equal(pack.order.pickup, pack.order.no);
  assert.ok(!pack.order.table, "打包不占桌");
  assert.equal(pack.order.total, 28);
  assert.equal((await order({ table: "", lines: [line("txj-classic", 1, 14)] })).status, 400);
  assert.equal((await order({ table: "99", lines: [line("txj-classic", 1, 14)] })).status, 400);
  assert.equal((await order({ lines: [] })).status, 400);
});

test("防篡改：提交的价格和菜单不一致 → 409 price_changed，不会按顾客传的价格收钱", async () => {
  await reset();
  const r = await order({ lines: [line("txj-yuzi", 1, 1)] });
  assert.equal(r.status, 409);
  assert.equal(r.code, "quote_issues");
  assert.equal(r.issues[0].code, "price_changed");
  assert.equal(r.issues[0].now, 18);
  const noPrice = await order({ lines: [{ id: "txj-yuzi", qty: 1 }] });
  assert.equal(noPrice.status, 409, "不带价格也不行，必须由顾客确认过价格");
  const n = col("orders").all().filter((o) => o.shopId === "txj" && o.date === "2026-12-18").length;
  assert.equal(n, 27, "被拒的单不会进入后厨");
});

test("售罄：酸梅汤售罄 → 409 sold_out；恢复供应后可下单", async () => {
  await reset();
  const r = await order({ lines: [line("txj-plum", 1, 5)] });
  assert.equal(r.status, 409);
  assert.equal(r.issues[0].code, "sold_out");
  const k = await login();
  const up = await k("PUT", "menu/txj-plum", { soldOut: false });
  assert.equal(up.status, 200);
  assert.equal((await order({ lines: [line("txj-plum", 1, 5)] })).status, 200);
});

test("改价即时生效：经典炸酱面 14 → 15，旧价 409，新价成功，已成单保留快照", async () => {
  await reset();
  const before = await order({ lines: [line("txj-classic", 1, 14)] });
  assert.equal(before.order.total, 14);

  const { got: events, off } = listen("menu:txj");
  const k = await login();
  const t0 = Date.now();
  const up = await k("PUT", "menu/txj-classic", { price: 15 });
  assert.equal(up.status, 200);
  assert.equal(up.item.price, 15);
  assert.deepEqual(up.change.price, { from: 14, to: 15 });
  assert.equal(events.length, 1, "推送到顾客端（menu:txj）");
  assert.equal(events[0].data.item.price, 15);
  assert.ok(Date.now() - t0 < 1000);
  off();

  assert.equal(price(await menu(), "txj-classic"), 15, "菜单接口立刻是新价");
  const stale = await order({ lines: [line("txj-classic", 1, 14)] });
  assert.equal(stale.status, 409);
  assert.equal(stale.issues[0].code, "price_changed");
  assert.equal(stale.issues[0].was, 14);
  assert.equal(stale.issues[0].now, 15);
  const fresh = await order({ lines: [line("txj-classic", 1, 15)] });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.order.total, 15);

  const old = await anon("GET", `orders/${before.order.id}`);
  assert.equal(old.order.total, 14, "已下单金额不变");
  assert.equal(old.order.lines[0].price, 14);

  const log = await k("GET", "menu/txj/log");
  assert.equal(log.log[0].field, "price");
  assert.equal(log.log[0].from, "¥14");
  assert.equal(log.log[0].to, "¥15");
});

test("改价参数校验：0 元、负数、三位小数、超范围都拒绝", async () => {
  await reset();
  const k = await login();
  for (const p of [0, -1, 12.345, 1000, "abc"]) assert.equal((await k("PUT", "menu/txj-classic", { price: p })).status, 400, `price=${p}`);
  assert.equal((await k("PUT", "menu/txj-classic", { price: 14.5 })).status, 200);
});

test("会员：生日券 + 100 积分，20 元 → 14 元；取消订单退回券和积分", async () => {
  await reset();
  const m = col("members").get("M0618");
  assert.ok(m, "演示会员 M0618");
  const coupon = m.coupons.find((c) => !c.usedAt);
  const perks = await anon("GET", "checkout/perks/M0618");
  assert.equal(perks.member.points, 120);
  assert.equal(perks.coupons[0].id, coupon.id);

  const lines = [line("txj-yuzi", 1, 18), line("txj-egg", 1, 2)];
  const r = await order({ lines, memberId: "M0618", couponId: coupon.id, usePoints: 100 });
  assert.equal(r.status, 200, r.message);
  assert.equal(r.order.subtotal, 20);
  assert.equal(r.order.discount.coupon, 5);
  assert.equal(r.order.discount.pointsValue, 1);
  assert.equal(r.order.total, 14);
  assert.equal(r.order.pointsAfter, 120 - 100 + 14, "用 100 分、按实付 14 元再积 14 分");
  assert.equal(col("members").get("M0618").coupons.find((c) => c.id === coupon.id).usedAt > 0, true);

  const reuse = await order({ lines, memberId: "M0618", couponId: coupon.id });
  assert.equal(reuse.status, 409);
  assert.equal(reuse.issues[0].code, "coupon_used", "券不能核销两次");

  const k = await login();
  const c = await k("POST", `orders/${r.order.id}/status`, { status: "cancelled", reason: "顾客临时有事" });
  assert.equal(c.status, 200);
  const back = col("members").get("M0618");
  assert.equal(back.points, 120, "积分退回");
  assert.equal(back.coupons.find((x) => x.id === coupon.id).usedAt, null, "券退回");
});

test("出餐状态：待制作 → 制作中 → 已出餐，不能倒退", async () => {
  await reset();
  const r = await order({ lines: [line("txj-egg", 1, 2)] });
  const k = await login();
  const id = r.order.id;
  const cook = await k("POST", `orders/${id}/status`, { status: "cooking" });
  assert.equal(cook.order.status, "cooking");
  assert.ok(cook.order.receivedAt, "直接开做也记作已收单");
  const done = await k("POST", `orders/${id}/status`, { status: "done" });
  assert.equal(done.order.status, "done");
  assert.ok(done.order.doneAt >= done.order.cookAt);
  assert.equal((await k("POST", `orders/${id}/status`, { status: "cooking" })).status, 409);
  assert.equal((await k("POST", `orders/${id}/status`, { status: "whatever" })).status, 400);
});

test("权限：未登录不能看后厨、改菜单；别的店主不能动陶仙居的单和菜", async () => {
  await reset();
  const r = await order({ lines: [line("txj-egg", 1, 2)] });
  assert.equal((await anon("GET", "kitchen/txj")).status, 401);
  assert.equal((await anon("PUT", "menu/txj-classic", { price: 1 })).status, 401);
  assert.equal((await anon("POST", `orders/${r.order.id}/ack`)).status, 401);
  assert.equal((await anon("GET", "tables/txj")).status, 401);
  const other = await login("xiaodian", "xd-demo-2026");
  assert.equal((await other("GET", "kitchen/txj")).status, 403);
  assert.equal((await other("PUT", "menu/txj-classic", { price: 1 })).status, 403);
  assert.equal((await other("POST", `orders/${r.order.id}/ack`)).status, 403);
  assert.equal((await other("POST", `orders/${r.order.id}/status`, { status: "cancelled" })).status, 403);
  assert.equal(price(await menu(), "txj-classic"), 14, "价格没被改");
});

test("红线：菜单描述含「最正宗」「第一」或功效说法 → 400 并指出用词", async () => {
  await reset();
  const k = await login();
  const a = await k("PUT", "menu/txj-classic", { desc: "江城最正宗的炸酱面" });
  assert.equal(a.status, 400);
  assert.equal(a.code, "redline");
  assert.match(a.message, /最正宗/);
  const b = await k("PUT", "menu/txj-egg", { desc: "全市第一卤蛋" });
  assert.equal(b.status, 400);
  const c = await k("PUT", "menu/txj-cucumber", { desc: "清热降火" });
  assert.equal(c.status, 400, "功效说法");
  const d = await k("POST", "menu", { name: "养胃面", cat: "noodle", price: 10, desc: "" });
  assert.equal(d.status, 400, "菜名也检查");
  const chk = await k("POST", "menu-check", { text: "最正宗的面，包治百病" });
  assert.ok(chk.hits.length >= 1);
  const ok = await k("PUT", "menu/txj-classic", { desc: "肉酱 · 黄瓜丝 · 手工面" });
  assert.equal(ok.status, 200);
});

test("红线：顾客备注里的极限词在下单时被去掉，后厨看到干净的备注", async () => {
  await reset();
  const r = await order({ lines: [line("txj-yuzi", 1, 18)], remark: "最好不要葱" });
  assert.equal(r.status, 200);
  assert.equal(r.order.remark, "不要葱");
  const { text } = r17.cleanRemark("面要软一点，越软越好，".repeat(10));
  assert.ok(text.length <= 60, "备注最长 60 字");
});

test("新增菜品：店主可加，顾客端立刻能看到；重名拒绝", async () => {
  await reset();
  const k = await login();
  const r = await k("POST", "menu", { name: "番茄拌面", cat: "noodle", price: 13, desc: "番茄 · 鸡蛋", options: ["不要葱"] });
  assert.equal(r.status, 200, r.message);
  const items = await menu();
  assert.equal(items.at(-1).name, "番茄拌面");
  assert.equal((await k("POST", "menu", { name: "番茄拌面", cat: "noodle", price: 13 })).status, 409);
  assert.equal((await order({ lines: [line(r.item.id, 1, 13)] })).order.total, 13);
});

test("桌码：01–12 桌，进行中的单显示在对应桌", async () => {
  await reset();
  await order({ lines: [line("txj-egg", 1, 2)] });
  const k = await login();
  const t = await k("GET", "tables/txj");
  assert.equal(t.tables.length, 12);
  assert.deepEqual(t.tables.find((x) => x.id === "06").active, ["A028"]);
});

/* ---------- 小陶点单（规则版本，模型不可用时也能用） ---------- */
const chat = (text, cart = [], mode = "dine") => anon("POST", "ai/task/order.chat", { input: { shopId: "txj", text, cart, mode, table: "06", history: [] } });

test("小陶：有哪几种拌面 → 三种拌面，都是在售菜", async () => {
  await reset();
  const r = await chat("有哪几种拌面？");
  assert.equal(r.status, 200);
  const d = r.data || r;
  assert.equal(d.source, "rule");
  assert.deepEqual(d.items.map((x) => x.id).sort(), ["txj-classic", "txj-scallion", "txj-yuzi"]);
});

test("小陶：预算 20 元 → 鱼籽炸酱面 + 卤蛋，金额按菜单算、不超预算", async () => {
  await reset();
  const d = await chat("预算二十块，推荐一下").then((r) => r.data || r);
  const sum = d.items.reduce((s, x) => s + x.price * x.qty, 0);
  assert.ok(sum <= 20, `合计 ${sum}`);
  assert.deepEqual(d.items.map((x) => x.id), ["txj-yuzi", "txj-egg"]);
  assert.match(d.reply, /20 元/);
  const with18 = await chat("配点什么？一共不超 20 元", [line("txj-yuzi", 1, 18)]).then((r) => r.data || r);
  assert.deepEqual(with18.items.map((x) => x.id), ["txj-egg"]);
});

test("小陶：售罄的不推荐；不要葱写进口味；打包切换；老人软一点", async () => {
  await reset();
  const drink = await chat("有什么喝的？").then((r) => r.data || r);
  assert.match(drink.reply, /售罄/);
  assert.ok(!drink.items.some((x) => x.id === "txj-plum"), "不推荐售罄的酸梅汤");
  const noScallion = await chat("不要葱", [line("txj-yuzi", 1, 18)]).then((r) => r.data || r);
  assert.deepEqual(noScallion.options, [{ id: "txj-yuzi", option: "不要葱" }]);
  const pack = await chat("我要打包带走").then((r) => r.data || r);
  assert.equal(pack.mode, "pack");
  const soft = await chat("给老人吃，面要软一点").then((r) => r.data || r);
  assert.match(soft.remark, /软/);
});

test("小陶：回复不出现极限词和功效说法；价格只按菜单", async () => {
  await reset();
  const qs = ["推荐一下", "哪个最好吃", "哪个便宜", "有什么小吃", "鱼籽面多少钱", "来两碗经典炸酱面", "我点了什么"];
  const items = await menu();
  for (const q of qs) {
    const d = await chat(q, [line("txj-yuzi", 1, 18)]).then((r) => r.data || r);
    assert.equal(guard.scanRedline(d.reply).length, 0, `${q} → ${d.reply}`);
    for (const it of d.items) assert.equal(it.price, price(items, it.id), `${q} 的价格来自菜单`);
  }
});

test("小陶：模型返回的结果被代码校验——售罄、不存在的菜、编造的金额都会被拦下", () => {
  const { validateAi } = t17;
  const items = [
    { id: "txj-yuzi", name: "鱼籽炸酱面", price: 18, soldOut: false, options: ["不要葱"], cat: "noodle" },
    { id: "txj-egg", name: "卤蛋", price: 2, soldOut: false, options: [], cat: "snack" },
    { id: "txj-plum", name: "酸梅汤", price: 5, soldOut: true, options: [], cat: "drink" },
  ];
  const ok = validateAi({ reply: "来碗鱼籽炸酱面，18 元。", items: [{ id: "txj-yuzi", qty: 1 }, { id: "txj-plum", qty: 1 }, { id: "ghost", qty: 1 }] }, { menu: items, cart: [], text: "推荐" });
  assert.deepEqual(ok.items.map((x) => x.id), ["txj-yuzi"]);
  const fake = validateAi({ reply: "鱼籽炸酱面只要 9 元。", items: [{ id: "txj-yuzi", qty: 1 }] }, { menu: items, cart: [], text: "推荐" });
  assert.ok(fake.bad, "编造的价格 → 改用规则版本");
  const red = validateAi({ reply: "这是全城最正宗的面，18 元。", items: [] }, { menu: items, cart: [], text: "推荐" });
  assert.ok(!red.bad);
  assert.equal(guard.scanRedline(red.reply).length, 0, "极限词被清掉");
});
