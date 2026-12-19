// #18 店主语音记账和备料建议：解析器、模型为主规则校验、设计稿算例、日报周报、备料建议（实时天气 / 店主设定）、红线（账目只归店主本人）。
// 运行：SAIG_DISABLED=1 node --test test/18-ledger.test.mjs
// 不联网：模型关闭（SAIG_DISABLED=1），实时天气关闭（TXJ_WEATHER=off），需要预报的用例用 setWeatherFetch 注入假的 Open-Meteo 返回。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.TXJ_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "txj18-test-"));
process.env.SAIG_DISABLED = "1";
process.env.TXJ_TODAY = "2026-12-18";
process.env.SAIG_LOG = "off";
process.env.TXJ_WEATHER = "off";

const { handle } = await import("../server/api.mjs");
const { col } = await import("../server/store.mjs");
const { parseRule, cnToNum, judge, checkByRule, ruleReason } = await import("../server/tasks/t18.mjs");
const { setWeatherFetch, weatherLabel } = await import("../server/routes/r18.mjs");
const { VOICE_TESTS } = await import("../server/seed/18-voice-tests.mjs");

const B = "http://127.0.0.1/api/app/";
async function call(method, p, body, cookie) {
  const r = await handle(new Request(B + p, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }));
  const ct = r.headers.get("content-type") || "";
  return { status: r.status, body: ct.includes("json") ? await r.json() : await r.text(), headers: r.headers };
}
async function login(name, pass) {
  const r = await call("POST", "auth/login", { login: name, password: pass });
  assert.equal(r.status, 200);
  return r.headers.get("set-cookie").split(";")[0];
}
const reset = () => call("POST", "demo/reset", { scope: "18" }, owner);
const owner = await login("taoxianju", "txj-demo-2026");
const other = await login("xiaodian", "xd-demo-2026");
const menu = () => col("menu").all((m) => m.shopId === "txj");

/* ---------------- 解析器 ---------------- */
test("中文数字：口语省略、零、万、点、纯数字串", () => {
  const cases = { 三百: 300, 一百八: 180, 两百五: 250, 一千零八十: 1080, 一百零五: 105, 一万二: 12000, 三点五: 3.5, 二十: 20, 十二: 12, 一八零: 180 };
  for (const [k, v] of Object.entries(cases)) assert.equal(cnToNum(k), v, k);
});

test("10 句语音记账测试：规则版本 10/10", () => {
  const m = menu();
  const fails = [];
  for (const t of VOICE_TESTS) {
    const r = parseRule(t.text, m);
    const j = judge(t.expect, r.entries, m);
    if (!j.ok) fails.push({ n: t.n, text: t.text, miss: j.miss, extra: j.extra.map((e) => [e.type, e.item, e.amount]) });
  }
  assert.deepEqual(fails, []);
});

test("语音识别连写、合并金额、未知项目、补记昨天", () => {
  const m = menu();
  const a = parseRule("今天进猪肉300元面粉180元", m).entries;
  assert.deepEqual(a.map((e) => [e.type, e.item, e.amount]), [["purchase", "猪肉", 300], ["purchase", "面粉", 180]]);
  const b = parseRule("猪肉和面粉一共四百八", m).entries;
  assert.equal(b.length, 1);
  assert.equal(b[0].amount, 480);
  assert.ok(b[0].needsConfirm, "合在一起说的要标黄让店主确认");
  const c = parseRule("修冰箱花了一百五", m).entries;
  assert.equal(c[0].amount, 150);
  assert.ok(c[0].needsConfirm, "不认识的项目要标黄");
  const d = parseRule("昨天的电费交了两百", m).entries;
  assert.equal(d[0].dateOffset, -1);
  const e = parseRule("鱼籽面卖了10碗收了200", m).entries;
  assert.equal(e[0].amount, 200);
  assert.ok(e[0].needsConfirm, "说的金额和 数量×菜单价 对不上要标黄");
});

test("模型为主、规则校验：一致不标黄；不一致仍用模型结果并写明哪里不一致", () => {
  const m = menu();
  const yuzi = m.find((x) => x.key === "yuzi");
  // 只差菜品：用模型的「鱼籽炸酱面」，标黄写出规则理解为经典
  const rule = parseRule("炸酱面卖了九十碗", m).entries;
  const ai = [{ key: "a1", type: "sale", item: yuzi.name, menuId: yuzi.id, qty: 90, unit: "碗", price: 18, amount: 1620, flags: [], needsConfirm: false }];
  const out = checkByRule(ai, rule);
  assert.equal(out.length, 1, "同一句话不能拆成两笔");
  assert.equal(out[0].menuId, yuzi.id, "账目用模型的拆分结果");
  assert.equal(out[0].check, "differ");
  assert.ok(out[0].needsConfirm);
  assert.match(out[0].flags.at(-1).text, /规则校验：菜品、金额不一致（规则理解为「销售 经典炸酱面 90碗 ¥1260」）/);
  // 一致：不标黄，写明「规则校验一致」
  const same = parseRule("交电费两百五", m).entries;
  const agree = checkByRule(same.map((e) => ({ ...e, flags: [] })), same);
  assert.equal(agree[0].check, "agree");
  assert.ok(!agree[0].needsConfirm);
  assert.ok(agree[0].flags.some((f) => f.text === "规则校验一致"));
  // 金额不一致
  const pork = parseRule("今天进猪肉三百元", m).entries;
  const diff = checkByRule([{ ...pork[0], key: "a2", amount: 320, stated: 320, flags: [] }], pork);
  assert.equal(diff[0].amount, 320, "金额用模型的（模型的金额已经过「原话里有这个数」的校验）");
  assert.deepEqual(diff[0].diff, ["金额"]);
  assert.ok(diff[0].needsConfirm);
  // 模型漏了一笔：规则听到的附在后面标黄；模型多出的一笔也标黄
  const two = parseRule("进猪肉三百，面粉一百八", m).entries;
  const more = checkByRule([{ ...two[0], key: "a3", flags: [] }, { key: "a4", type: "expense", item: "电费", menuId: null, qty: null, unit: "", amount: 200, flags: [], needsConfirm: false }], two);
  assert.deepEqual(more.map((e) => [e.item, e.check, e.needsConfirm]), [["猪肉", "agree", false], ["电费", "ai-only", true], ["面粉", "rule-only", true]]);
});

test("拆账接口：模型关闭时退回规则结果，source 如实为 rule 并写明原因", async () => {
  for (const mode of [undefined, "both", "ai"]) {
    const p = (await call("POST", "ledger/parse", { text: "进猪肉三百，面粉一百八", mode }, owner)).body;
    assert.equal(p.source, "rule", String(mode));
    assert.match(p.error.message, /SAIG_DISABLED|关闭|未配置/);
    assert.deepEqual(p.entries.map((e) => [e.type, e.item, e.amount]), [["purchase", "猪肉", 300], ["purchase", "面粉", 180]]);
    assert.ok(!p.entries.some((e) => e.check), "规则结果不冒充模型校验");
  }
  const r = (await call("POST", "ledger/parse", { text: "进猪肉三百", mode: "rule" }, owner)).body;
  assert.equal(r.source, "rule");
  assert.equal(r.error, undefined, "明确要规则版本时不算降级");
});

/* ---------------- 设计稿算例 ---------------- */
test("日报：今天 3 笔销售 1620；语音入账 480 后差额 1140", async () => {
  await reset();
  let d = (await call("GET", "ledger/day", null, owner)).body;
  assert.equal(d.date, "2026-12-18");
  assert.equal(d.kpi.income, 1620);
  assert.equal(d.kpi.out, 0);
  assert.equal(d.kpi.bowls, 100);
  assert.equal(d.kpi.count, 3);
  assert.deepEqual(d.mix.map((x) => x.pct), [60, 30, 10]);
  const p = (await call("POST", "ledger/parse", { text: "今天进猪肉三百元，面粉一百八十元。", mode: "both" }, owner)).body;
  assert.equal(p.source, "rule", "模型关闭时用规则版本");
  assert.ok(p.error, "并告诉页面模型为什么没参与");
  const s = await call("POST", "ledger/entries", { entries: p.entries, text: p.text, source: "voice" }, owner);
  assert.equal(s.status, 200);
  assert.equal(s.body.entries.length, 2);
  d = s.body.day;
  assert.equal(d.kpi.purchase, 480);
  assert.equal(d.kpi.diff, 1140);
});

test("周报：12.12—12.18 收入 10160、支出 2980、差额 7180、630 碗", async () => {
  const w = (await call("GET", "ledger/week", null, owner)).body;
  assert.equal(w.label, "12.12 — 12.18");
  assert.deepEqual(w.days.map((x) => x.bowls), [80, 90, 100, 80, 90, 90, 100]);
  assert.equal(w.kpi.income, 10160);
  assert.equal(w.kpi.out, 2980);
  assert.equal(w.kpi.diff, 7180);
  assert.equal(w.kpi.bowls, 630);
  assert.equal(w.kpi.avg, 90);
  assert.deepEqual(w.dishes.map((x) => [x.name, x.qty]), [["鱼籽炸酱面", 370], ["经典炸酱面", 190], ["葱油拌面", 70]]);
  // 每天收入 = 该天销售之和（逐日核对，不是写死的合计）
  const sum = w.days.reduce((s, x) => s + x.income, 0);
  assert.equal(sum, w.kpi.income);
});

test("备料默认用实时预报；取不到时页面写明「天气获取失败」，店主没设定就按平常客流", async () => {
  await reset();
  const st = (await call("GET", "ledger/settings", null, owner)).body.settings;
  assert.equal(st.weatherSource, "live", "默认用实时预报");
  assert.equal(st.manualWeather, null, "默认没有店主设定的天气（不再预置「小雨」）");
  const p = (await call("GET", "ledger/prep", null, owner)).body;
  assert.equal(p.date, "2026-12-19");
  assert.equal(p.weather.source, "default");
  assert.ok(p.weather.fallback);
  assert.match(p.weather.error, /^天气获取失败（实时天气已关闭）/);
  assert.equal(p.weather.city, "武汉");
  assert.equal(p.factor, 1);
  assert.equal(p.plan, 90);
  assert.match(p.ruleReason, /^天气获取失败，按平常客流算，不调整。/);
  const t = (await call("GET", "weather/tomorrow", null, owner)).body;
  assert.notEqual(t.live.source, "live");
  assert.match(t.live.error, /天气获取失败/);
});

test("店主设定小雨 0.9 → 81 碗；鲜面条 12.15 千克、黄瓜 1.62 千克、鱼籽 48 碗 384 克", async () => {
  const st = (await call("GET", "ledger/settings", null, owner)).body.settings;
  assert.equal((await call("PUT", "ledger/settings", { weatherSource: "owner", manualWeather: "小雨" }, owner)).status, 200);
  try {
    const p = (await call("GET", "ledger/prep", null, owner)).body;
    assert.equal(p.weather.label, "小雨");
    assert.equal(p.weather.source, "owner");
    assert.ok(!p.weather.fallback);
    assert.equal(p.weather.sourceText, "店主设定");
    assert.equal(p.factor, 0.9);
    assert.equal(p.basis.total, 630);
    assert.equal(p.basis.avgShown, 90);
    assert.equal(p.plan, 81);
    assert.equal(p.dishes.find((d) => d.key === "yuzi").plan, 48);
    const item = (k) => p.items.find((i) => i.name === k);
    assert.equal(item("鲜面条").display, "12.15 千克");
    assert.equal(item("黄瓜").display, "1.62 千克");
    assert.equal(item("鱼籽").display, "384 克");
    assert.match(p.ruleReason, /按店主设定的小雨算/);
    assert.match(p.ruleReason, /370/);
    assert.match(p.ruleReason, /鱼籽只用在鱼籽炸酱面上，按 48 碗备 384 克/);
    const r = (await call("GET", "ledger/prep/reason", null, owner)).body;
    assert.equal(r.source, "rule", "模型关闭时理由走规则版本");
    assert.ok(r.reason, "并写明为什么没用模型");
    assert.equal(r.text, p.ruleReason);
  } finally {
    await call("PUT", "ledger/settings", st, owner);
  }
});

test("改天气系数、手动改碗数、保存清单都会重算", async () => {
  const st = (await call("GET", "ledger/settings", null, owner)).body.settings;
  const own = { ...st, weatherSource: "owner", manualWeather: "小雨" };
  const put = await call("PUT", "ledger/settings", { ...own, manualWeather: "晴" }, owner);
  assert.equal(put.status, 200);
  let p = (await call("GET", "ledger/prep", null, owner)).body;
  assert.equal(p.factor, 1);
  assert.equal(p.plan, 90);
  await call("PUT", "ledger/settings", { ...own, factors: { ...st.factors, 小雨: 0.8 } }, owner);
  p = (await call("GET", "ledger/prep", null, owner)).body;
  assert.equal(p.plan, 72);
  await call("PUT", "ledger/settings", own, owner);
  p = (await call("GET", "ledger/prep?bowls=85", null, owner)).body;
  assert.equal(p.plan, 85);
  assert.ok(p.adjusted);
  assert.equal(p.items.find((i) => i.name === "鲜面条").display, "12.75 千克");
  const saved = await call("POST", "ledger/prep/save", { date: "2026-12-19" }, owner);
  assert.equal(saved.status, 200);
  p = (await call("GET", "ledger/prep", null, owner)).body;
  assert.equal(p.saved.plan, 81);
  const bad = await call("PUT", "ledger/settings", { ...st, factors: { ...st.factors, 小雨: 9 } }, owner);
  assert.equal(bad.status, 400);
  assert.equal((await call("PUT", "ledger/settings", { manualWeather: "冰雹" }, owner)).status, 400);
  assert.equal((await call("PUT", "ledger/settings", { manualWeather: null }, owner)).body.settings.manualWeather, null, "可以清空店主设定");
  await call("PUT", "ledger/settings", st, owner);
});

test("天气代码 + 降水量 → 系数表里的天气", () => {
  const cases = [
    [0, 0, "晴"], [1, 0, "晴"], [2, 0, "多云"], [3, 0, "阴"], [45, 0, "雾"], [3, 2.5, "小雨"],
    [51, 0.1, "小雨"], [61, 3, "小雨"], [63, null, "中雨"], [63, 5, "小雨"], [61, 15, "中雨"], [65, 40, "大雨"],
    [80, 4, "阵雨"], [81, 12, "中雨"], [95, 10, "雷阵雨"], [71, 2, "小雪"], [73, 5, "中雪"], [75, 9, "大雪"],
  ];
  for (const [code, precip, want] of cases) assert.equal(weatherLabel(code, precip), want, `${code} / ${precip}`);
  assert.equal(weatherLabel(null, 3), null);
});

test("实时天气：用明天的天气代码和降水算系数；请求只带经纬度；失败或超时按店主设定并写明", async () => {
  const st = (await call("GET", "ledger/settings", null, owner)).body.settings;
  const urls = [];
  const daily = (code, precip) => async (url) => {
    urls.push(url);
    return { daily: { time: ["2026-12-18", "2026-12-19"], weather_code: [3, code], precipitation_sum: [0, precip], temperature_2m_max: [9, 7], temperature_2m_min: [3, 2] } };
  };
  try {
    await call("PUT", "ledger/settings", { weatherSource: "live", manualWeather: "小雨" }, owner);
    setWeatherFetch(daily(63, 12.4));
    let p = (await call("GET", "ledger/prep", null, owner)).body;
    assert.equal(p.weather.source, "live");
    assert.equal(p.weather.sourceText, "Open-Meteo 实时预报");
    assert.equal(p.weather.label, "中雨");
    assert.equal(p.weather.precip, 12.4);
    assert.equal(p.factor, 0.85);
    assert.equal(p.plan, 77); // 90 × 0.85 = 76.5 → 77
    assert.match(p.ruleReason, /^明天实时预报中雨/);
    // 请求里只有经纬度、要哪些字段和时区，不带店主或账目数据
    const u = new URL(urls[0]);
    assert.equal(u.origin + u.pathname, "https://api.open-meteo.com/v1/forecast");
    assert.deepEqual([...u.searchParams.keys()].sort(), ["daily", "latitude", "longitude", "timezone"]);
    assert.equal(u.searchParams.get("latitude"), "30.59");
    assert.equal(u.searchParams.get("longitude"), "114.3");
    assert.ok(!/u1|taoxianju|txj|猪肉|1620/.test(urls[0]));
    // 系数随预报变：大雨 0.75 → 68 碗
    setWeatherFetch(daily(61, 30));
    p = (await call("GET", "ledger/prep", null, owner)).body;
    assert.equal(p.weather.label, "大雨");
    assert.equal(p.plan, Math.round(90 * 0.75));
    // 网络错误：按店主设定的小雨，页面写明「天气获取失败，按店主设定」
    setWeatherFetch(async () => {
      throw new Error("网络不通");
    });
    p = (await call("GET", "ledger/prep", null, owner)).body;
    assert.equal(p.weather.source, "owner");
    assert.ok(p.weather.fallback);
    assert.equal(p.weather.label, "小雨");
    assert.equal(p.weather.sourceText, "天气获取失败，按店主设定");
    assert.match(p.weather.error, /天气获取失败（网络不通），按店主设定的「小雨」算/);
    assert.equal(p.plan, 81);
    assert.match(p.ruleReason, /^天气获取失败，按店主设定的小雨算/);
    // 超时（测试里把 5 秒上限调短）
    process.env.TXJ_WEATHER_TIMEOUT_MS = "80";
    setWeatherFetch(() => new Promise(() => {}));
    p = (await call("GET", "ledger/prep", null, owner)).body;
    assert.equal(p.weather.source, "owner");
    assert.match(p.weather.error, /秒没有响应/);
    assert.equal(p.plan, 81);
    // 预报里没有这一天（比如看很久以前的备料）
    setWeatherFetch(daily(0, 0));
    p = (await call("GET", "ledger/prep?date=2026-12-10", null, owner)).body;
    assert.match(p.weather.error, /实时预报里没有这一天/);
  } finally {
    delete process.env.TXJ_WEATHER_TIMEOUT_MS;
    setWeatherFetch(null);
    await call("PUT", "ledger/settings", st, owner);
  }
});

test("条目增改删：价格按菜单、金额校验、未来日期拒绝", async () => {
  const yuzi = menu().find((m) => m.key === "yuzi");
  const r = await call("POST", "ledger/entries", { entries: [{ type: "sale", menuId: yuzi.id, qty: 5 }], source: "manual" }, owner);
  assert.equal(r.status, 200);
  const e = r.body.entries[0];
  assert.equal(e.amount, 5 * yuzi.price, "销售金额 = 数量 × 菜单价");
  const u = await call("PUT", "ledger/entries/" + e.id, { qty: 6 }, owner);
  assert.equal(u.status, 200);
  assert.equal(u.body.entry.amount, 6 * yuzi.price);
  assert.equal((await call("POST", "ledger/entries", { entries: [{ type: "purchase", item: "猪肉", amount: -5 }] }, owner)).status, 400);
  assert.equal((await call("POST", "ledger/entries", { entries: [{ type: "purchase", item: "猪肉", amount: 5 }], date: "2026-12-25" }, owner)).status, 400);
  assert.equal((await call("POST", "ledger/entries", { entries: [{ type: "sale", menuId: "demo-hot", qty: 1 }] }, owner)).status, 400, "不能记别家店的菜");
  assert.equal((await call("DELETE", "ledger/entries/" + e.id, null, owner)).status, 200);
});

/* ---------------- 红线：账目只存在店主自己的账户 ---------------- */
test("红线：未登录一律 401", async () => {
  for (const [m, p] of [
    ["GET", "ledger/day"],
    ["GET", "ledger/week"],
    ["GET", "ledger/range"],
    ["GET", "ledger/prep"],
    ["GET", "ledger/export.csv"],
    ["GET", "ledger/settings"],
    ["GET", "ledger/selftest"],
    ["POST", "ledger/parse"],
    ["POST", "ledger/entries"],
  ])
    assert.equal((await call(m, p, m === "POST" ? { text: "进猪肉三百", entries: [] } : undefined)).status, 401, m + " " + p);
});

test("红线：另一位店主看不到、改不了、删不掉、导不出陶仙居的账", async () => {
  await reset();
  const mine = (await call("GET", "ledger/day", null, owner)).body.entries;
  const id = mine[0].id;
  const d2 = (await call("GET", "ledger/day", null, other)).body;
  assert.equal(d2.kpi.income, 320, "示例小店只看到自己的 320 元");
  assert.ok(d2.entries.every((e) => !e.id.startsWith("L")));
  assert.equal((await call("PUT", "ledger/entries/" + id, { amount: 1 }, other)).status, 404);
  assert.equal((await call("DELETE", "ledger/entries/" + id, null, other)).status, 404);
  const w2 = (await call("GET", "ledger/week", null, other)).body;
  assert.ok(w2.kpi.income < 1000);
  const csv = (await call("GET", "ledger/export.csv", null, other)).body;
  assert.ok(!csv.includes("鱼籽炸酱面"), "导出也只含自己的账");
  assert.ok(csv.includes("热干面"));
  // 店主本人的账没被动过
  const after = (await call("GET", "ledger/day", null, owner)).body;
  assert.equal(after.kpi.income, 1620);
  // 存储里每条账都带 ownerId
  assert.ok(col("ledger").all().every((e) => e.ownerId === "u1" || e.ownerId === "u2"));
});

test("CSV 导出：BOM、表头、30 天流水", async () => {
  const res = await handle(new Request(B + "ledger/export.csv", { headers: { cookie: owner } }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/csv/);
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], "带 BOM，Excel 打开中文不乱码");
  const lines = new TextDecoder().decode(bytes).trim().split(/\r?\n/);
  assert.match(lines[0], /^日期,类型,项目/);
  const dates = new Set(lines.slice(1).map((l) => l.slice(0, 10)));
  assert.equal(dates.size, 30);
});

test("10 句测试接口：规则版 10/10", async () => {
  const r = (await call("GET", "ledger/selftest?mode=rule", null, owner)).body;
  assert.equal(r.score, 10);
  assert.equal(r.total, 10);
  const ai = await call("GET", "ledger/selftest?mode=ai", null, owner);
  assert.equal(ai.status, 503, "没配置模型时明确告知，不假装运行");
  const cached = (await call("GET", "ledger/selftest?mode=ai&cached=1", null, owner)).body;
  assert.equal(cached.cached, null, "只读缓存不触发模型调用");
});
