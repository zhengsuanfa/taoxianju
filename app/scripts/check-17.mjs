// #17 扫码点单 · 端到端自检（真实浏览器，两台“设备”同时在线：后厨看板 + 顾客手机）。
//   BASE=http://127.0.0.1:5181/ node scripts/check-17.mjs
// 检查：扫码 → 后厨收单 ≤ 60 秒、下单金额与菜单一致、改价 / 售罄不刷新即时生效（测延迟）、
//       购物车价格变化需重新确认、提交时改价 409 弹窗、大字版按钮 ≥ 52px、红线、跨店隔离。结束时恢复演示数据。
import { chromium } from "playwright";

const BASE = (process.env.BASE || "http://127.0.0.1:5181/").replace(/\/?$/, "/");
const SHOTS = process.env.SHOTS || "";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "✓" : "✗"} ${name}${detail ? " · " + detail : ""}`);
};

const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
try {
  /* 0. 恢复演示数据 */
  const api = await browser.newContext();
  const reset = await api.request.post(BASE + "api/app/demo/reset", { data: { scope: "17" } });
  ok("恢复 #17 演示数据", reset.ok(), `HTTP ${reset.status()}`);
  const menu0 = await (await api.request.get(BASE + "api/app/menu/txj")).json();
  const P = Object.fromEntries(menu0.items.map((x) => [x.id, x.price]));

  /* 1. 后厨看板（店主登录） */
  const kctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const login = await kctx.request.post(BASE + "api/app/auth/login", { data: { login: "taoxianju", password: "txj-demo-2026" } });
  ok("店主登录", login.ok());
  const kitchen = await kctx.newPage();
  await kitchen.goto(BASE + "#/w/kitchen");
  await kitchen.waitForSelector(".m17-conn.is-open", { timeout: 15000 });
  ok("后厨看板打开并连上消息推送", true);

  /* 2. 顾客扫 06 桌码 → 点鱼籽炸酱面 + 卤蛋 → 备注不要葱 → 下单 */
  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await cctx.newPage();
  const t0 = Date.now();
  await phone.goto(BASE + "#/m/menu?t=06");
  await phone.waitForSelector(".m17-dish");
  ok("扫码进入点单页，显示 06 桌", (await phone.locator(".m17-table").innerText()).includes("06"));
  await phone.click('[aria-label="加一份鱼籽炸酱面"] >> nth=0');
  await phone.click('[aria-label="加一份卤蛋"] >> nth=0');
  const barSum = await phone.locator(".m17-settle__sum").innerText();
  ok("结算条金额 = 菜单价之和", barSum.replace(/\s/g, "") === "¥" + (P["txj-yuzi"] + P["txj-egg"]), barSum);
  await phone.click(".m17-settle__go");
  await phone.waitForSelector(".m17-pay");
  await phone.click("button.m17-row:has-text('口味备注')");
  await phone.click("button.m17-tag:has-text('不要葱')");
  await phone.waitForTimeout(300);
  const payText = (await phone.locator(".m17-pay b").innerText()).replace(/\s/g, "");
  ok("确认页应付 = 20 元", payText === "¥20", payText);
  await phone.click("button:has-text('确认下单')");
  await phone.waitForFunction(() => location.hash.includes("m/order/"), null, { timeout: 15000 });
  await phone.waitForSelector(".m17-slip.is-got", { timeout: 60000 });
  const t1 = Date.now();
  ok("从扫码到后厨收单 ≤ 60 秒（浏览器实测）", t1 - t0 <= 60000, `${((t1 - t0) / 1000).toFixed(1)} 秒`);
  const id = await phone.evaluate(() => location.hash.split("m/order/")[1].split("?")[0]);
  const { order } = await (await api.request.get(BASE + "api/app/orders/" + id)).json();
  ok("服务端记录：收单时间 − 扫码时间 < 60 秒", order.receivedAt - order.scanAt < 60000, `${((order.receivedAt - order.scanAt) / 1000).toFixed(1)} 秒`);
  ok("订单金额与菜单价格完全一致", order.total === order.lines.reduce((s, l) => s + P[l.id] * l.qty, 0) && order.total === 20, `¥${order.total}`);
  ok("备注「不要葱」送达后厨", order.remark === "不要葱" || order.lines.some((l) => (l.options || []).includes("不要葱")));
  await kitchen.waitForSelector(`.m17-qi:has-text('${order.no}')`, { timeout: 10000 });
  ok(`后厨看板出现 ${order.no}，无需刷新`, true);
  if (SHOTS) await kitchen.screenshot({ path: SHOTS + "/check-kitchen.png" });

  /* 3. 后厨开始制作 → 顾客端状态即时变化 */
  await kitchen.click(".m17-tk__go:has-text('开始制作')");
  await phone.waitForSelector(".m17-prog li.is-cur:has-text('制作中')", { timeout: 5000 });
  ok("后厨「开始制作」→ 顾客端即时显示制作中", true);

  /* 4. 改价、售罄即时生效（顾客页不刷新） */
  const menuPage = await cctx.newPage();
  await menuPage.goto(BASE + "#/m/menu?t=03");
  await menuPage.waitForSelector(".m17-dish");
  await menuPage.click('[aria-label="加一份经典炸酱面"] >> nth=0');
  let s = Date.now();
  await kctx.request.put(BASE + "api/app/menu/txj-classic", { data: { price: 15 } });
  await menuPage.waitForSelector(".m17-dish:has-text('经典炸酱面') .m17-dish__p:has-text('¥15')", { timeout: 5000 });
  ok("改价 14 → 15：顾客页不刷新即更新", true, `${Date.now() - s} ms`);
  await menuPage.waitForSelector(".m17-issues", { timeout: 3000 });
  ok("餐篮里的旧价菜提示重新确认", (await menuPage.locator(".m17-issues").innerText()).includes("¥15"));
  s = Date.now();
  await kctx.request.put(BASE + "api/app/menu/txj-cucumber", { data: { soldOut: true } });
  await menuPage.waitForSelector(".m17-dish:has-text('拍黄瓜') .m17-out", { timeout: 5000 });
  ok("标记售罄：顾客页不刷新即灰显", true, `${Date.now() - s} ms`);
  s = Date.now();
  await kctx.request.put(BASE + "api/app/menu/txj-plum", { data: { soldOut: false } });
  await menuPage.waitForSelector('[aria-label="加一份酸梅汤"]', { timeout: 5000 });
  ok("恢复供应：顾客页即时可点", true, `${Date.now() - s} ms`);

  /* 5. 结算页打开时改价 → 提交被拒，弹窗列出变化，确认新价后成功 */
  await menuPage.click(".m17-issues button:has-text('按新价格确认')");
  await menuPage.click(".m17-settle__go");
  await menuPage.waitForSelector(".m17-pay");
  await kctx.request.put(BASE + "api/app/menu/txj-classic", { data: { price: 16 } });
  await menuPage.waitForTimeout(400);
  const blocked = await menuPage.locator("button:has-text('确认下单')").isDisabled();
  ok("结算页收到改价后先要求确认，不能直接提交", blocked);
  await menuPage.click(".m17-issues--card button:has-text('按新价格确认')");
  await menuPage.waitForTimeout(400);
  await menuPage.click("button:has-text('确认下单')");
  await menuPage.waitForFunction(() => location.hash.includes("m/order/"), null, { timeout: 10000 });
  const id2 = await menuPage.evaluate(() => location.hash.split("m/order/")[1].split("?")[0]);
  const o2 = (await (await api.request.get(BASE + "api/app/orders/" + id2)).json()).order;
  ok("按新价 16 元成交", o2.total === 16, `¥${o2.total}`);
  const o1 = (await (await api.request.get(BASE + "api/app/orders/" + id)).json()).order;
  ok("已成单保留价格快照（第一单仍是 ¥20）", o1.total === 20);
  const tamper = await api.request.post(BASE + "api/app/orders", { data: { shopId: "txj", table: "06", mode: "dine", lines: [{ id: "txj-classic", qty: 1, price: 1 }], scanAt: Date.now() } });
  ok("篡改价格提交 → 409", tamper.status() === 409);

  /* 6. 大字版：按钮 ≥ 52px */
  const big = await cctx.newPage();
  await big.addInitScript(() => localStorage.setItem("txj.big", "true"));
  await big.goto(BASE + "#/m/menu?t=06");
  await big.waitForSelector(".m17-menu.is-big");
  const box = await big.locator('[aria-label="加一份鱼籽炸酱面"]').first().boundingBox();
  const go = await big.locator(".m17-settle__go").boundingBox();
  ok("大字版加减按钮 ≥ 52px、结算按钮 ≥ 52px", box.width >= 52 && box.height >= 52 && go.height >= 52, `${box.width}×${box.height} / ${go.height}`);
  ok("大字版有「听菜单」", (await big.locator(".m17-listen").count()) > 0);
  await big.evaluate(() => localStorage.removeItem("txj.big"));

  /* 7. 红线与隔离 */
  const red = await kctx.request.put(BASE + "api/app/menu/txj-classic", { data: { desc: "江城最正宗的炸酱面" } });
  ok("菜单写「最正宗」→ 400 拦下", red.status() === 400);
  const xctx = await browser.newContext();
  await xctx.request.post(BASE + "api/app/auth/login", { data: { login: "xiaodian", password: "xd-demo-2026" } });
  const iso = await xctx.request.put(BASE + "api/app/menu/txj-classic", { data: { price: 1 } });
  const iso2 = await xctx.request.get(BASE + "api/app/kitchen/txj");
  ok("别的店主不能改陶仙居菜单、看后厨", iso.status() === 403 && iso2.status() === 403);
  const anonK = await api.request.get(BASE + "api/app/kitchen/txj");
  ok("未登录不能看后厨", anonK.status() === 401);
} catch (e) {
  ok("运行出错", false, e.message.split("\n")[0]);
} finally {
  const api = await browser.newContext();
  await api.request.post(BASE + "api/app/demo/reset", { data: { scope: "17" } });
  await browser.close();
}
const failed = results.filter((r) => !r.pass).length;
console.log(`\n#17 端到端：${results.length - failed}/${results.length} 通过`);
process.exit(failed ? 1 : 0);
