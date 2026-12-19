// #18 店主语音记账和备料建议 · 业务接口（全部需要店主登录）。
// 红线「账目数据只存在店主自己的账户」：每个接口先 c.need()，所有读写都只按 c.owner.id 过滤；
// 别人的条目一律当作不存在（404），导出 CSV 也一样。每次写入后推送 owner:<店主> 的 ledger.update，手机记账、电脑日报实时同步。
//
//   POST   /ledger/parse              口述 → 待确认条目（不入账）{ text, mode: both（默认：模型为主、规则校验）|ai|rule, date }
//   POST   /ledger/entries            确认入账（批量）
//   PUT    /ledger/entries/:id        修改一条
//   DELETE /ledger/entries/:id        删除一条
//   DELETE /ledger/batch/:id          撤销一次入账
//   GET    /ledger/day?date=          日报：KPI、流水、面食销量占比
//   GET    /ledger/week?end=          周报：7 天逐日碗数、分品销量、收入 / 支出 / 差额
//   GET    /ledger/range?from&to      区间逐日汇总（30 天模拟流水）
//   GET    /ledger/export.csv         流水导出（默认近 30 天）
//   GET    /ledger/prep?date=&bowls=  明日备料：依据、天气、系数、逐项用量与理由
//   GET    /ledger/prep/reason        备料的通俗理由（模型写，规则兜底）
//   POST   /ledger/prep/save          保存备料清单
//   GET    /ledger/plans              已保存的清单
//   GET/PUT /ledger/settings          天气系数、每碗用料、天气来源（默认实时预报）
//   GET    /ledger/selftest?mode=     10 句语音记账测试
//   GET    /weather/tomorrow          门店所在城市明日天气（Open-Meteo，5 秒超时，失败用店主设定）
import { HttpError, json } from "../app.mjs";
import { col, seeder, uid } from "../store.mjs";
import { today, addDays, diffDays, dateOf, timeOf } from "../clock.mjs";
import { publish } from "../bus.mjs";
import { registerReset } from "../lib/reset.mjs";
import { loadConfig } from "../config.mjs";
import { ledgerSeed, settingsSeed, defaultSettings, DEFAULT_FACTORS } from "../seed/18-ledger.mjs";
import { VOICE_TESTS } from "../seed/18-voice-tests.mjs";
import { parseRule, parseModel, checkByRule, judge, explainPrep, ruleReason, fmtNum } from "../tasks/t18.mjs";

/* ---------- 种子与重置 ---------- */
const G = (globalThis.__txj18 ||= { weather: null, reasons: new Map(), selftest: {} });
G.reasons ||= new Map();
G.selftest ||= {};
seeder("ledger", () => ledgerSeed().entries);
seeder("ledger_days", () => ledgerSeed().days);
seeder("ledger_settings", () => settingsSeed());
seeder("ledger_plans", () => []);
registerReset("18", () => {
  const s = ledgerSeed();
  col("ledger").replace(() => true, s.entries);
  col("ledger_days").replace(() => true, s.days);
  col("ledger_settings").replace(() => true, settingsSeed());
  col("ledger_plans").replace(() => true, []);
  G.reasons.clear();
  G.selftest = {};
});


/* ---------- 小工具 ---------- */
const TYPES = ["sale", "refund", "purchase", "expense"];
const TYPE_NAME = { sale: "销售", refund: "退单", purchase: "采购", expense: "其他支出" };
const r2 = (x) => Math.round(x * 100) / 100;
const r1 = (x) => Math.round(x * 10) / 10;
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const slash = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const dot = (d) => `${+d.slice(5, 7)}.${+d.slice(8, 10)}`;
const WET = new Set(["小雨", "阵雨", "中雨", "雷阵雨", "大雨"]);

function dateParam(v, fallback) {
  if (!isDate(v)) return fallback;
  const d = diffDays(today(), v);
  if (d < -400 || d > 14) throw new HttpError(400, "bad_date", "日期超出范围。");
  return v;
}

function menuOf(owner) {
  return col("menu")
    .all((m) => m.shopId === owner.shopId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
const noodleIds = (menu) => new Set(menu.filter((m) => m.cat === "noodle").map((m) => m.id));
const menuBrief = (menu) => menu.map((m) => ({ id: m.id, key: m.key, name: m.name, price: m.price, unit: m.unit, cat: m.cat, img: m.img }));

/** 只取当前店主的条目 */
function entriesOf(owner, from, to) {
  return col("ledger").all((e) => e.ownerId === owner.id && e.date >= from && e.date <= to);
}

/** 按最大余数法把占比凑成 100% */
function percents(values) {
  const total = sum(values, (v) => v);
  if (!total) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - sum(out, (v) => v);
  raw
    .map((v, i) => [v - Math.floor(v), i])
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (left > 0 && values[i] > 0) out[i]++, left--;
    });
  return out;
}

function totals(list, noodles) {
  const of = (t) => list.filter((e) => e.type === t);
  const income = r2(sum(of("sale"), (e) => e.amount) - sum(of("refund"), (e) => e.amount));
  const purchase = r2(sum(of("purchase"), (e) => e.amount));
  const expense = r2(sum(of("expense"), (e) => e.amount));
  const bowls = sum(of("sale"), (e) => (noodles.has(e.menuId) ? e.qty : 0)) - sum(of("refund"), (e) => (noodles.has(e.menuId) ? e.qty : 0));
  return { income, purchase, expense, out: r2(purchase + expense), diff: r2(income - purchase - expense), bowls, count: list.length };
}

function dishQty(list, menuId) {
  return sum(list, (e) => (e.menuId === menuId ? (e.type === "sale" ? e.qty : e.type === "refund" ? -e.qty : 0) : 0));
}

const publicEntry = (e) => ({ id: e.id, date: e.date, type: e.type, item: e.item, menuId: e.menuId, qty: e.qty, unit: e.unit, price: e.price, amount: e.amount, note: e.note || "", source: e.source, text: e.text || "", batchId: e.batchId, createdAt: e.createdAt, updatedAt: e.updatedAt });

function daySummary(owner, date, menu = menuOf(owner)) {
  const noodles = noodleIds(menu);
  const list = entriesOf(owner, date, date).sort((a, b) => a.createdAt - b.createdAt);
  const k = totals(list, noodles);
  const dishes = menu.filter((m) => noodles.has(m.id)).map((m) => ({ menuId: m.id, name: m.name, qty: dishQty(list, m.id) }));
  const pct = percents(dishes.map((d) => Math.max(0, d.qty)));
  dishes.forEach((d, i) => (d.pct = pct[i]));
  const day = col("ledger_days").get(owner.id + ":" + date);
  return { date, today: today(), kpi: k, entries: list.map(publicEntry), mix: dishes, weather: day?.weather || null };
}

function weekSummary(owner, end, menu = menuOf(owner)) {
  const noodles = noodleIds(menu);
  const from = addDays(end, -6);
  const list = entriesOf(owner, from, end);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    const dl = list.filter((e) => e.date === d);
    days.push({ date: d, label: slash(d), weather: col("ledger_days").get(owner.id + ":" + d)?.weather || null, ...totals(dl, noodles) });
  }
  const dishes = menu
    .filter((m) => noodles.has(m.id))
    .map((m) => ({ menuId: m.id, key: m.key, name: m.name, qty: dishQty(list, m.id), img: m.img }))
    .sort((a, b) => b.qty - a.qty);
  const k = totals(list, noodles);
  return { from, to: end, label: `${dot(from)} — ${dot(end)}`, today: today(), kpi: { ...k, avg: r1(k.bowls / 7) }, days, dishes };
}

/* ---------- 设置 ---------- */
function settingsOf(owner) {
  const s = col("ledger_settings").get(owner.id);
  if (s) return s;
  const d = defaultSettings(owner.id);
  col("ledger_settings").insert(d);
  return d;
}

/* ---------- 天气：Open-Meteo 实时预报（默认），失败时按店主设定 ---------- */
// 门店位置默认武汉（陶仙居所在城市），可用环境变量 TXJ_WEATHER_CITY / TXJ_WEATHER_LAT / TXJ_WEATHER_LON 改。
// 请求里只有经纬度和要哪些字段，不带任何店主、账目或顾客数据。
// TXJ_WEATHER=off：不联网（单元测试、需要固定数字的检查），按店主设定；测试也可以用 setWeatherFetch 注入假的预报。
const envNum = (v, d) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
export const weatherPlace = () => ({
  city: process.env.TXJ_WEATHER_CITY || "武汉",
  lat: envNum(process.env.TXJ_WEATHER_LAT, 30.59),
  lon: envNum(process.env.TXJ_WEATHER_LON, 114.3),
});
const weatherTimeout = () => Math.min(5000, Math.max(50, envNum(process.env.TXJ_WEATHER_TIMEOUT_MS, 5000)));
const weatherOff = () => process.env.TXJ_WEATHER === "off" || process.env.TXJ_OFFLINE === "1";

/**
 * WMO 天气代码 + 当天降水量（毫米）→ 系数表里的天气。
 * 雨按 24 小时降水量分级：< 10 毫米小雨（阵雨类仍叫阵雨）、10–25 中雨、≥ 25 大雨；没有降水量时按代码；雪和雷雨按代码。
 * 晴 / 多云 / 阴 / 雾的代码但预报降水 ≥ 1 毫米，按小雨算。
 */
export function weatherLabel(code, precip) {
  const c = Number(code);
  if (code === null || code === undefined || !Number.isFinite(c)) return null;
  const p = precip === null || precip === undefined || !Number.isFinite(Number(precip)) ? null : Number(precip);
  // light：降水 < 10 毫米时的叫法；byCode：没有降水量时按代码的叫法
  const rain = (light, byCode) => (p === null ? byCode : p >= 25 ? "大雨" : p >= 10 ? "中雨" : light);
  if (c >= 95) return "雷阵雨";
  if (c === 71 || c === 77 || c === 85) return "小雪";
  if (c === 73) return "中雪";
  if (c === 75 || c === 86) return "大雪";
  if (c >= 80 && c <= 82) return rain("阵雨", c === 82 ? "大雨" : "阵雨");
  if (c >= 51 && c <= 67) return rain("小雨", c === 63 || c === 67 ? "中雨" : c === 65 ? "大雨" : "小雨");
  const dry = c <= 1 ? "晴" : c === 2 ? "多云" : c === 45 || c === 48 ? "雾" : "阴";
  return p !== null && p >= 1 ? "小雨" : dry;
}

let injectedFetch = null;
/** 测试用：注入天气获取函数 (url) => Open-Meteo 格式的 JSON；传 null 恢复真实请求 */
export function setWeatherFetch(fn) {
  injectedFetch = typeof fn === "function" ? fn : null;
  G.weather = null;
}

async function getForecastJson(url) {
  if (injectedFetch) return injectedFetch(url);
  if (weatherOff()) throw Object.assign(new Error("实时天气已关闭（TXJ_WEATHER=off）"), { code: "off" });
  const r = await fetch(url, { signal: AbortSignal.timeout(weatherTimeout()), headers: { accept: "application/json" } });
  if (!r.ok) throw new Error("天气服务返回 " + r.status);
  return r.json();
}

/** 门店所在城市 7 天预报：成功缓存 30 分钟；失败记 1 分钟，期间不再重复等待 */
async function forecast() {
  const place = weatherPlace();
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&daily=weather_code,precipitation_sum,temperature_2m_max,temperature_2m_min&timezone=Asia%2FShanghai`;
  const hit = G.weather;
  if (hit?.url === url && hit.ok && Date.now() - hit.at < 30 * 60000) return hit;
  if (hit?.url === url && hit.failed && Date.now() - hit.at < 60000) throw hit.failed;
  const ms = weatherTimeout();
  let timer;
  try {
    const j = await Promise.race([
      getForecastJson(url),
      new Promise((_, rej) => (timer = setTimeout(() => rej(Object.assign(new Error("timeout"), { name: "TimeoutError" })), ms))),
    ]);
    const d = j?.daily;
    const codes = d?.weather_code || d?.weathercode;
    if (!Array.isArray(d?.time) || !Array.isArray(codes)) throw new Error("天气服务返回格式不对");
    const at = (k, i) => (Array.isArray(d[k]) ? d[k][i] : null);
    const days = d.time.map((t, i) => ({ date: t, code: codes[i], precip: at("precipitation_sum", i), tmax: at("temperature_2m_max", i), tmin: at("temperature_2m_min", i), label: weatherLabel(codes[i], at("precipitation_sum", i)) }));
    G.weather = { url, ok: true, at: Date.now(), place, days };
    return G.weather;
  } catch (e) {
    const err = e?.name === "TimeoutError" || e?.name === "AbortError" ? Object.assign(new Error(`${Math.round(ms / 100) / 10} 秒没有响应`), { code: "timeout" }) : e instanceof Error ? e : new Error(String(e));
    G.weather = { url, failed: err, at: Date.now() };
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 某天用什么天气。默认用实时预报；取不到（关闭、超时、网络错误、预报里没有这一天）时按店主设定的天气，
 * 店主也没设定就按平常客流（系数 1）。返回里 source 是 live / owner / default，fallback 和 error 写明为什么没用实时预报。
 */
async function weatherFor(settings, date) {
  const place = weatherPlace();
  const owner = settings.manualWeather && settings.manualWeather in DEFAULT_FACTORS ? settings.manualWeather : null;
  const fallback = (why) =>
    owner
      ? { label: owner, source: "owner", sourceText: why ? "天气获取失败，按店主设定" : "店主设定", city: place.city, ...(why ? { fallback: true, error: `天气获取失败（${why}），按店主设定的「${owner}」算` } : {}) }
      : { label: "天气未知", source: "default", sourceText: why ? "天气获取失败，按平常客流" : "店主没设定天气，按平常客流", city: place.city, fallback: true, error: why ? `天气获取失败（${why}），店主也没设定天气，按平常客流算（系数 1）` : "店主没设定天气，按平常客流算（系数 1）" };
  if (settings.weatherSource === "owner") return fallback(null);
  try {
    const f = await forecast();
    const d = f.days.find((x) => x.date === date);
    if (!d) return fallback("实时预报里没有这一天");
    if (!d.label) return fallback("天气代码不认识");
    return { label: d.label, source: "live", sourceText: "Open-Meteo 实时预报", city: place.city, code: d.code, precip: d.precip, tmax: d.tmax, tmin: d.tmin, fetchedAt: f.at };
  } catch (e) {
    return fallback(e?.code === "off" ? "实时天气已关闭" : e?.message || "网络错误");
  }
}

/* ---------- 备料 ---------- */
function unitAmount(qty, unit) {
  if (unit === "克") return qty >= 1000 ? `${fmtNum(r2(qty / 1000))} 千克` : `${fmtNum(r2(qty))} 克`;
  if (unit === "毫升") return qty >= 1000 ? `${fmtNum(r2(qty / 1000))} 升` : `${fmtNum(r2(qty))} 毫升`;
  return `${fmtNum(r2(qty))} ${unit}`;
}

async function prepFacts(owner, date, { bowls } = {}) {
  const menu = menuOf(owner);
  const noodles = noodleIds(menu);
  const settings = settingsOf(owner);
  const to = addDays(date, -1), from = addDays(date, -7);
  const list = entriesOf(owner, from, to);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    days.push({ date: d, label: slash(d), bowls: totals(list.filter((e) => e.date === d), noodles).bowls });
  }
  const total = sum(days, (d) => d.bowls);
  const avg = total / 7;
  const weather = await weatherFor(settings, date);
  const factor = Number(settings.factors?.[weather.label] ?? DEFAULT_FACTORS[weather.label] ?? 1);
  const computedPlan = Math.round(avg * factor);
  const want = bowls === undefined || bowls === null || bowls === "" ? null : Math.round(Number(bowls));
  if (want !== null && !(want >= 0 && want <= 2000)) throw new HttpError(400, "bad_bowls", "计划碗数要在 0–2000 之间。");
  const plan = want ?? computedPlan;
  const adjusted = plan !== computedPlan;
  const dishes = menu
    .filter((m) => noodles.has(m.id))
    .map((m) => {
      const week = dishQty(list, m.id);
      const base = Math.round((week / 7) * factor);
      return { menuId: m.id, key: m.key, name: m.name, img: m.img, week, perDay: r2(week / 7), base, plan: adjusted && computedPlan ? Math.round((base * plan) / computedPlan) : base };
    })
    .sort((a, b) => b.week - a.week);
  const items = (settings.recipe || []).map((r) => {
    const all = r.scope === "all" || !Array.isArray(r.scope);
    const n = all ? plan : sum(dishes.filter((d) => r.scope.includes(d.menuId)), (d) => d.plan);
    const names = all ? "全部面食" : dishes.filter((d) => r.scope.includes(d.menuId)).map((d) => d.name).join("、");
    const qty = n * r.per;
    return { key: r.key, name: r.name, per: r.per, unit: r.unit, scope: r.scope, bowls: n, qty, basisText: `${n} 碗 × ${fmtNum(r.per)} ${r.unit}`, display: unitAmount(qty, r.unit), reason: `${names} ${n} 碗；${r.note || "每碗 " + fmtNum(r.per) + " " + r.unit}` };
  });
  // 参考：近 30 天模拟流水里雨天和其他日子的平均碗数
  const hFrom = addDays(date, -30);
  const hist = entriesOf(owner, hFrom, to);
  const wet = [], dry = [];
  for (let i = 0; i < 30; i++) {
    const d = addDays(hFrom, i);
    const w = col("ledger_days").get(owner.id + ":" + d)?.weather;
    const b = totals(hist.filter((e) => e.date === d), noodles).bowls;
    if (!w || !b) continue;
    (WET.has(w) ? wet : dry).push(b);
  }
  const history = wet.length && dry.length ? { wetDays: wet.length, wetAvg: Math.round(sum(wet, (x) => x) / wet.length), dryDays: dry.length, dryAvg: Math.round(sum(dry, (x) => x) / dry.length) } : null;
  return {
    date,
    today: today(),
    weather,
    factor,
    factors: settings.factors,
    basis: { from, to, fromText: slash(from), toText: slash(to), days, total, avg: r2(avg), avgShown: r1(avg) },
    computedPlan,
    plan,
    adjusted,
    dishes,
    items,
    history,
  };
}

/* ---------- 条目校验 ---------- */
function cleanEntry(raw, menu, fallbackDate) {
  const type = String(raw?.type || "");
  if (!TYPES.includes(type)) throw new HttpError(400, "bad_type", "账目类型只能是销售、退单、采购或其他支出。");
  const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
  const qty = num(raw.qty), amount = num(raw.amount), price = num(raw.price);
  if (qty !== null && !(Number.isFinite(qty) && qty > 0 && qty <= 100000)) throw new HttpError(400, "bad_qty", "数量要大于 0。");
  if (amount !== null && !(Number.isFinite(amount) && amount > 0 && amount <= 1000000)) throw new HttpError(400, "bad_amount", "金额要大于 0。");
  let menuId = raw.menuId ? String(raw.menuId) : null;
  let item = String(raw.item || "").replace(/[<>]/g, "").trim().slice(0, 30);
  let unit = String(raw.unit || "").replace(/[<>]/g, "").trim().slice(0, 4);
  let p = price !== null && Number.isFinite(price) && price > 0 ? price : null;
  let amt = amount;
  if (menuId) {
    const m = menu.find((x) => x.id === menuId);
    if (!m) throw new HttpError(400, "no_dish", "菜单里没有这道菜。");
    if (type === "purchase" || type === "expense") menuId = null;
    else {
      item = m.name;
      unit = m.unit || unit;
      p = m.price; // 价格快照：入账时的菜单价
      if (amt === null && qty !== null) amt = r2(qty * m.price);
    }
  }
  if (!item) throw new HttpError(400, "no_item", "请填写名称。");
  if (amt === null && p !== null && qty !== null) amt = r2(p * qty);
  if (amt === null) throw new HttpError(400, "no_amount", `「${item}」还没有金额。`);
  if (p === null && qty) p = r2(amt / qty);
  const date = isDate(raw.date) ? raw.date : fallbackDate;
  const back = diffDays(date, today());
  if (back < 0) throw new HttpError(400, "future", "不能记未来日期的账。");
  if (back > 60) throw new HttpError(400, "too_old", "只能补记 60 天以内的账。");
  return { type, item, menuId, qty, unit, price: p, amount: r2(amt), note: String(raw.note || "").replace(/[<>]/g, "").slice(0, 60), date };
}

/** 取当前店主的一条；别人的条目当作不存在 */
function ownEntry(c) {
  const owner = c.need();
  const e = col("ledger").get(String(c.params.id));
  if (!e || e.ownerId !== owner.id) throw new HttpError(404, "no_entry", "没有这条账目。");
  return { owner, e };
}

const changed = (owner, data) => publish("owner:" + owner.id, "ledger.update", { at: Date.now(), ...data });

/* ---------- 10 句测试 ---------- */
const brief = (e) => ({ type: e.type, item: e.item, menuId: e.menuId, qty: e.qty, unit: e.unit, amount: e.amount, needsConfirm: e.needsConfirm, flags: e.flags });
async function runTest(t, mode, menu, signal) {
  const started = Date.now();
  try {
    const r = mode === "ai" ? await parseModel(t.text, menu, { signal, timeoutMs: 30000 }) : parseRule(t.text, menu);
    const j = judge(t.expect, r.entries, menu);
    return { n: t.n, ok: j.ok, got: r.entries.map(brief), miss: j.miss, extra: j.extra.map(brief), model: r.model, ms: r.ms ?? Date.now() - started };
  } catch (e) {
    return { n: t.n, ok: false, got: [], error: e?.message || String(e), code: e?.code, ms: Date.now() - started };
  }
}

/* ---------- 路由 ---------- */
export default [
  [
    "POST",
    "/ledger/parse",
    async (c) => {
      const owner = c.need();
      const b = await c.body();
      const text = String(b.text || "").trim();
      if (!text) throw new HttpError(400, "empty", "还没有听到内容，请再说一次或直接打字。");
      if (text.length > 600) throw new HttpError(400, "too_long", "一次最多 600 字，请分几次说。");
      const mode = ["rule", "ai", "both"].includes(b.mode) ? b.mode : "both";
      const base = dateParam(b.date, today());
      const menu = menuOf(owner);
      const shop = col("shops").get(owner.shopId);
      const rule = parseRule(text, menu);
      const withDate = (list) => list.map((e) => ({ ...e, date: addDays(base, e.dateOffset || 0) }));
      const byRule = (extra) => ({ text, date: base, normalized: rule.normalized, source: "rule", entries: withDate(rule.entries), rule: withDate(rule.entries), ms: rule.ms, ...extra });
      if (mode === "rule") return byRule();
      try {
        const ai = await parseModel(text, menu, { signal: c.signal, shopName: shop?.name });
        if (mode === "ai") return { text, date: base, normalized: rule.normalized, source: "ai", model: ai.model, ms: ai.ms, entries: withDate(ai.entries), rule: withDate(rule.entries) };
        // 模型一笔都没拆出来、规则却听到了：这时页面上的账全是规则结果，如实标「规则」
        if (!ai.entries.length && rule.entries.length) return byRule({ error: { code: "empty", message: "模型没有拆出账目，已改用规则版本" } });
        // 模型为主、规则校验：账目用模型拆出的结果，规则逐笔核对金额、类别、数量
        const merged = checkByRule(ai.entries, rule.entries);
        return { text, date: base, normalized: rule.normalized, source: "ai", model: ai.model, ms: ai.ms, check: "rule", agree: merged.every((e) => e.check === "agree"), differ: merged.filter((e) => e.check !== "agree").length, entries: withDate(merged), rule: withDate(rule.entries), ai: withDate(ai.entries) };
      } catch (e) {
        return byRule({ error: { code: e?.code || "error", message: e?.message || "模型不可用" } });
      }
    },
  ],

  [
    "POST",
    "/ledger/entries",
    async (c) => {
      const owner = c.need();
      const b = await c.body();
      const list = Array.isArray(b.entries) ? b.entries : [];
      if (!list.length) throw new HttpError(400, "empty", "没有要入账的条目。");
      if (list.length > 30) throw new HttpError(400, "too_many", "一次最多入账 30 笔。");
      const menu = menuOf(owner);
      const base = dateParam(b.date, today());
      const clean = list.map((e) => cleanEntry(e, menu, base));
      const source = ["voice", "text", "manual"].includes(b.source) ? b.source : "manual";
      const batchId = uid("B");
      const now = Date.now();
      const docs = clean.map((e, i) => ({ id: uid("L"), ownerId: owner.id, shopId: owner.shopId, ...e, source, text: String(b.text || "").slice(0, 600), batchId, createdAt: now + i, updatedAt: now + i }));
      col("ledger").insertMany(docs);
      const dates = [...new Set(docs.map((d) => d.date))];
      changed(owner, { kind: "add", batchId, n: docs.length, dates });
      return { batchId, entries: docs.map(publicEntry), day: daySummary(owner, base, menu) };
    },
  ],

  [
    "PUT",
    "/ledger/entries/:id",
    async (c) => {
      const { owner, e } = ownEntry(c);
      const b = await c.body();
      const merged = { ...e, ...b, date: b.date || e.date };
      // 改了销售的数量或菜品而没给金额：金额按菜单价重算（不沿用旧金额）
      if ((merged.type === "sale" || merged.type === "refund") && b.amount == null && (b.qty != null || b.menuId != null)) delete merged.amount;
      if (b.type && b.type !== e.type && b.type !== "sale" && b.type !== "refund") merged.menuId = b.menuId ?? null;
      const next = cleanEntry(merged, menuOf(owner), e.date);
      const doc = col("ledger").update(e.id, { ...next, updatedAt: Date.now() });
      changed(owner, { kind: "edit", id: e.id, dates: [...new Set([e.date, doc.date])] });
      return { entry: publicEntry(doc) };
    },
  ],
  [
    "DELETE",
    "/ledger/entries/:id",
    (c) => {
      const { owner, e } = ownEntry(c);
      col("ledger").remove((x) => x.id === e.id && x.ownerId === owner.id);
      changed(owner, { kind: "remove", id: e.id, dates: [e.date] });
      return { removed: 1 };
    },
  ],
  [
    "DELETE",
    "/ledger/batch/:id",
    (c) => {
      const owner = c.need();
      const id = String(c.params.id);
      const dates = [...new Set(col("ledger").all((x) => x.ownerId === owner.id && x.batchId === id).map((x) => x.date))];
      const n = col("ledger").remove((x) => x.ownerId === owner.id && x.batchId === id && x.source !== "seed");
      if (!n) throw new HttpError(404, "no_batch", "没有这次入账，或已经撤销。");
      changed(owner, { kind: "undo", batchId: id, n, dates });
      return { removed: n };
    },
  ],

  [
    "GET",
    "/ledger/day",
    (c) => {
      const owner = c.need();
      const menu = menuOf(owner);
      return { ...daySummary(owner, dateParam(c.query.date, today()), menu), menu: menuBrief(menu) };
    },
  ],
  [
    "GET",
    "/ledger/week",
    (c) => {
      const owner = c.need();
      return weekSummary(owner, dateParam(c.query.end, today()));
    },
  ],
  [
    "GET",
    "/ledger/range",
    (c) => {
      const owner = c.need();
      const to = dateParam(c.query.to, today());
      const from = dateParam(c.query.from, addDays(to, -29));
      const n = diffDays(from, to);
      if (n < 0 || n > 92) throw new HttpError(400, "bad_range", "区间要在 1–93 天之间。");
      const menu = menuOf(owner);
      const noodles = noodleIds(menu);
      const list = entriesOf(owner, from, to);
      const days = [];
      for (let i = 0; i <= n; i++) {
        const d = addDays(from, i);
        days.push({ date: d, label: slash(d), weather: col("ledger_days").get(owner.id + ":" + d)?.weather || null, ...totals(list.filter((e) => e.date === d), noodles) });
      }
      return { from, to, days, kpi: totals(list, noodles), simulated: list.every((e) => e.source === "seed") ? "all" : "mixed" };
    },
  ],
  [
    "GET",
    "/ledger/export.csv",
    (c) => {
      const owner = c.need();
      const to = dateParam(c.query.to, today());
      const from = dateParam(c.query.from, addDays(to, -29));
      if (diffDays(from, to) < 0 || diffDays(from, to) > 366) throw new HttpError(400, "bad_range", "导出区间不对。");
      const list = entriesOf(owner, from, to).sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
      const SRC = { seed: "模拟流水", voice: "语音记账", text: "文字记账", manual: "手动补记" };
      const q = (v) => {
        let s = v === null || v === undefined ? "" : String(v);
        if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // 防止 Excel 把原话当公式执行
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      };
      const rows = [["日期", "类型", "项目", "菜单编号", "数量", "单位", "单价(元)", "金额(元)", "收支", "来源", "原话", "记录时间"]];
      for (const e of list)
        rows.push([e.date, TYPE_NAME[e.type], e.item, e.menuId || "", e.qty ?? "", e.unit || "", e.price ?? "", e.amount, e.type === "sale" ? "收入" : e.type === "refund" ? "冲减收入" : "支出", SRC[e.source] || e.source, e.text || "", `${dateOf(e.createdAt)} ${timeOf(e.createdAt)}`]);
      const body = "\ufeff" + rows.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
      const shop = col("shops").get(owner.shopId);
      const name = `${shop?.short || "店铺"}-账本流水-${from}至${to}.csv`;
      return new Response(body, {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "cache-control": "no-store",
          "content-disposition": `attachment; filename="ledger-${from}-${to}.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
        },
      });
    },
  ],

  [
    "GET",
    "/ledger/prep",
    async (c) => {
      const owner = c.need();
      const date = dateParam(c.query.date, addDays(today(), 1));
      const f = await prepFacts(owner, date, { bowls: c.query.bowls });
      const saved = col("ledger_plans").get(owner.id + ":" + date);
      return { ...f, ruleReason: ruleReason(f), saved: saved ? { plan: saved.plan, savedAt: saved.savedAt, weather: saved.weather?.label, factor: saved.factor, adjusted: saved.adjusted, items: saved.items } : null };
    },
  ],
  [
    "GET",
    "/ledger/prep/reason",
    async (c) => {
      const owner = c.need();
      const date = dateParam(c.query.date, addDays(today(), 1));
      const f = await prepFacts(owner, date, { bowls: c.query.bowls });
      const k = JSON.stringify([owner.id, f.date, f.weather.label, f.weather.source, f.weather.fallback || false, f.factor, f.plan, f.basis.days.map((d) => d.bowls), f.items.map((i) => i.qty)]);
      const hit = G.reasons.get(k);
      if (hit && Date.now() - hit.at < 30 * 60000) return { ...hit.r, cached: true };
      const r = c.query.mode === "rule" ? { text: ruleReason(f), source: "rule", reason: "按要求使用规则版本" } : await explainPrep(f, { signal: c.signal });
      if (r.source === "ai") G.reasons.set(k, { at: Date.now(), r });
      return r;
    },
  ],
  [
    "POST",
    "/ledger/prep/save",
    async (c) => {
      const owner = c.need();
      const b = await c.body();
      const date = dateParam(b.date, addDays(today(), 1));
      const f = await prepFacts(owner, date, { bowls: b.bowls }); // 服务端重新计算，不采信页面上的数字
      const doc = { id: owner.id + ":" + date, ownerId: owner.id, date, plan: f.plan, computedPlan: f.computedPlan, adjusted: f.adjusted, factor: f.factor, weather: f.weather, basis: { from: f.basis.from, to: f.basis.to, total: f.basis.total, avg: f.basis.avg }, dishes: f.dishes.map(({ img, ...d }) => d), items: f.items, savedAt: Date.now() };
      const plans = col("ledger_plans");
      if (plans.get(doc.id)) plans.update(doc.id, doc);
      else plans.insert(doc);
      changed(owner, { kind: "plan", date });
      return { saved: { plan: doc.plan, savedAt: doc.savedAt, weather: doc.weather.label, factor: doc.factor, adjusted: doc.adjusted, items: doc.items } };
    },
  ],
  [
    "GET",
    "/ledger/plans",
    (c) => {
      const owner = c.need();
      return { plans: col("ledger_plans").all((p) => p.ownerId === owner.id).sort((a, b) => b.savedAt - a.savedAt) };
    },
  ],

  ["GET", "/ledger/settings", (c) => ({ settings: settingsOf(c.need()), weathers: Object.keys(DEFAULT_FACTORS), menu: menuBrief(menuOf(c.owner)).filter((m) => m.cat === "noodle") })],
  [
    "PUT",
    "/ledger/settings",
    async (c) => {
      const owner = c.need();
      const b = await c.body();
      const cur = settingsOf(owner);
      const next = { ...cur };
      if (b.weatherSource !== undefined) {
        if (!["owner", "live"].includes(b.weatherSource)) throw new HttpError(400, "bad_source", "天气来源只能是实时预报或店主设定。");
        next.weatherSource = b.weatherSource;
      }
      if (b.manualWeather !== undefined) {
        if (b.manualWeather === null || b.manualWeather === "") next.manualWeather = null; // 不设定：实时天气取不到时按平常客流
        else if (!(String(b.manualWeather) in DEFAULT_FACTORS)) throw new HttpError(400, "bad_weather", "没有这种天气。");
        else next.manualWeather = String(b.manualWeather);
      }
      if (b.factors !== undefined) {
        const f = { ...cur.factors };
        for (const [k, v] of Object.entries(b.factors || {})) {
          if (!(k in DEFAULT_FACTORS)) continue;
          const n = Number(v);
          if (!(n >= 0.3 && n <= 1.5)) throw new HttpError(400, "bad_factor", `「${k}」的系数要在 0.3–1.5 之间。`);
          f[k] = r2(n);
        }
        next.factors = f;
      }
      if (b.recipe !== undefined) {
        if (!Array.isArray(b.recipe) || b.recipe.length > 12) throw new HttpError(400, "bad_recipe", "用料最多 12 项。");
        const ids = new Set(menuOf(owner).map((m) => m.id));
        next.recipe = b.recipe.map((r, i) => {
          const name = String(r.name || "").replace(/[<>]/g, "").trim().slice(0, 12);
          const per = Number(r.per);
          if (!name) throw new HttpError(400, "bad_recipe", `第 ${i + 1} 项用料没有名称。`);
          if (!(per > 0 && per <= 2000)) throw new HttpError(400, "bad_recipe", `「${name}」每碗用量要在 0–2000 之间。`);
          const scope = r.scope === "all" ? "all" : Array.isArray(r.scope) ? r.scope.filter((x) => ids.has(x)) : "all";
          return { key: String(r.key || "r" + i).slice(0, 20), name, per: r2(per), unit: ["克", "毫升", "个", "份", "片"].includes(r.unit) ? r.unit : "克", scope: Array.isArray(scope) && !scope.length ? "all" : scope, note: String(r.note || "").replace(/[<>]/g, "").slice(0, 40) };
        });
      }
      next.updatedAt = Date.now();
      col("ledger_settings").update(owner.id, next);
      changed(owner, { kind: "settings" });
      return { settings: next };
    },
  ],

  [
    "GET",
    "/ledger/selftest",
    async (c) => {
      const owner = c.need();
      const menu = menuOf(owner);
      if (owner.shopId !== "txj") throw new HttpError(400, "other_shop", "10 句测试按陶仙居的菜单设计，请用陶仙居店主账户运行。");
      const mode = c.query.mode === "ai" ? "ai" : "rule";
      const tests = VOICE_TESTS.map(({ n, text, covers, expect }) => ({ n, text, covers, expect }));
      if (c.query.i) {
        const t = VOICE_TESTS.find((x) => x.n === Number(c.query.i));
        if (!t) throw new HttpError(404, "no_test", "没有这一句。");
        const r = await runTest(t, mode, menu, c.signal);
        if (!c.signal?.aborted) {
          (G.selftest[mode] ||= { results: {}, at: 0 }).results[t.n] = r;
          G.selftest[mode].at = Date.now();
        }
        return { mode, result: r };
      }
      // 只读上次结果（测试页打开时用），没有就返回空，不触发模型调用
      if (c.query.cached) return { mode, tests, cached: G.selftest[mode] || null };
      if (mode === "ai" && (!loadConfig().apiKey || loadConfig().disabled)) throw new HttpError(503, "not_configured", "服务端没有配置模型密钥或已关闭模型，模型版本无法运行。");
      const results = [];
      if (mode === "ai") {
        // 同一把密钥并发有限：两句一组
        for (let i = 0; i < VOICE_TESTS.length; i += 2) results.push(...(await Promise.all(VOICE_TESTS.slice(i, i + 2).map((t) => runTest(t, mode, menu, c.signal)))));
      } else for (const t of VOICE_TESTS) results.push(await runTest(t, mode, menu));
      const score = results.filter((r) => r.ok).length;
      if (!c.signal?.aborted) G.selftest[mode] = { results: Object.fromEntries(results.map((r) => [r.n, r])), at: Date.now(), score };
      return { mode, tests, results, score, total: VOICE_TESTS.length };
    },
  ],

  [
    "POST",
    "/ledger/selftest/live",
    async (c) => {
      // 测试页「用麦克风读出来」：拿真实识别出的文字跑规则版和模型版，和这一句的期望比对（不入账）
      const owner = c.need();
      if (owner.shopId !== "txj") throw new HttpError(400, "other_shop", "10 句测试按陶仙居的菜单设计，请用陶仙居店主账户运行。");
      const b = await c.body();
      const t = VOICE_TESTS.find((x) => x.n === Number(b.n));
      if (!t) throw new HttpError(404, "no_test", "没有这一句。");
      const text = String(b.text || "").trim().slice(0, 600);
      if (!text) throw new HttpError(400, "empty", "没有听到内容。");
      const menu = menuOf(owner);
      const one = { ...t, text };
      const [rule, ai] = await Promise.all([runTest(one, "rule", menu), b.ai === false ? null : runTest(one, "ai", menu, c.signal)]);
      return { n: t.n, heard: text, rule, ai };
    },
  ],

  [
    "GET",
    "/weather/tomorrow",
    async (c) => {
      const owner = c.need();
      const s = settingsOf(owner);
      const date = addDays(today(), 1);
      const live = await weatherFor({ ...s, weatherSource: "live" }, date);
      return { date, live, place: weatherPlace().city, manual: s.manualWeather || null, using: s.weatherSource, factor: s.factors?.[live.label] ?? DEFAULT_FACTORS[live.label] ?? 1 };
    },
  ],
];
