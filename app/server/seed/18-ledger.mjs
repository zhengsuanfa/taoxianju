// #18 语音记账 · 30 天模拟流水（全部相对「今天」生成，固定随机种子，可复现）。
// 设计算例（必须能复现，见 previews/设计说明.md）：
//   今天三款面 60×18 + 30×14 + 10×12 = 1620，今天还没有采购（演示时用语音录入「猪肉 300、面粉 180」）；
//   近 7 天每日碗数 80、90、100、80、90、90、100，鱼籽 370、经典 190、葱油 70 → 收入 10160；
//   前 6 天采购合计 2500，加上今天语音录入的 480 → 周支出 2980，差额 7180。
// 只有店主 u1（陶仙居）有完整流水；示例小店 u2 只有今天两笔，用来验证账目互相看不见。
// 每条都带 ownerId：账本接口只按当前登录店主的 ownerId 读写。
import { today, addDays, at } from "../clock.mjs";
import { rng } from "./rng.mjs";

/** 陶仙居三款面（菜单 id 与价格见 server/seed/menu.mjs） */
const NOODLES = [
  ["txj-yuzi", "鱼籽炸酱面", 18],
  ["txj-classic", "经典炸酱面", 14],
  ["txj-scallion", "葱油拌面", 12],
];

/** 近 7 天（第 6 天前 → 今天）每天三款面的碗数：每日合计 80、90、100、80、90、90、100 */
const WEEK = [
  [48, 24, 8],
  [52, 28, 10],
  [58, 30, 12],
  [46, 25, 9],
  [53, 27, 10],
  [53, 26, 11],
  [60, 30, 10], // 今天
];
/** 近 7 天的模拟天气（第 6 天前 → 今天） */
const WEEK_WEATHER = ["阴", "多云", "晴", "小雨", "多云", "阴", "小雨"];

/** 前 6 天的采购（合计 2500）：[距今天数, 品名, 数量, 单位, 金额] */
const WEEK_BUYS = [
  [6, "猪肉", 18, "斤", 320],
  [6, "黄瓜", 20, "斤", 60],
  [5, "鱼籽", 1.2, "公斤", 420],
  [5, "小葱", 10, "斤", 30],
  [4, "猪肉", 17, "斤", 300],
  [4, "面粉", 2, "袋", 180],
  [4, "鸡蛋", 1, "箱", 90],
  [3, "黄瓜", 18, "斤", 55],
  [3, "调料（酱油、香油）", null, "", 125],
  [2, "猪肉", 17, "斤", 310],
  [2, "鱼籽", 1.1, "公斤", 400],
  [1, "面粉", 2, "袋", 150],
  [1, "黄瓜", 20, "斤", 60],
];

/** 更早日子里可能出现的采购：[品名, 单位, 数量范围, 单价范围] */
const BUY_POOL = [
  ["猪肉", "斤", [15, 20], [17, 19]],
  ["面粉", "袋", [1, 2], [85, 92]],
  ["鱼籽", "公斤", [1, 1.4], [340, 360]],
  ["黄瓜", "斤", [15, 22], [2.8, 3.2]],
  ["小葱", "斤", [8, 12], [3, 3.5]],
  ["鸡蛋", "箱", [1, 1], [86, 95]],
  ["打包盒", "箱", [1, 1], [65, 72]],
];

const WEATHER_POOL = ["晴", "晴", "晴", "多云", "多云", "多云", "阴", "阴", "小雨", "小雨", "中雨"];
const WEATHER_K = { 晴: 1.04, 多云: 1.0, 阴: 0.98, 小雨: 0.9, 中雨: 0.82 };

const round1 = (x) => Math.round(x * 10) / 10;

/**
 * 生成某个店主的 30 天流水。
 * @returns {{ entries: object[], days: object[] }}
 */
export function ledgerSeed(base = today()) {
  const entries = [];
  const days = [];
  let n = 0;
  const id = () => "L" + String(++n).padStart(4, "0");
  const push = (date, hhmm, e) =>
    entries.push({
      id: id(),
      ownerId: "u1",
      shopId: "txj",
      date,
      note: "",
      source: "seed",
      text: "",
      batchId: "seed-" + date,
      createdAt: at(date, hhmm + ":00"),
      updatedAt: at(date, hhmm + ":00"),
      ...e,
    });
  const sale = (date, hhmm, [menuId, item, price], qty) => push(date, hhmm, { type: "sale", item, menuId, qty, unit: "碗", price, amount: qty * price });
  const buy = (date, hhmm, item, qty, unit, amount) =>
    push(date, hhmm, { type: "purchase", item, menuId: null, qty: qty ?? null, unit: qty != null ? unit : "", price: qty ? round1(amount / qty) : null, amount });
  const pay = (date, hhmm, item, amount) => push(date, hhmm, { type: "expense", item, menuId: null, qty: null, unit: "", price: null, amount });

  // 更早的 23 天（距今 29 → 7 天）：固定种子随机，雨天销量偏低
  const r = rng(20261218 + 18);
  for (let back = 29; back >= 7; back--) {
    const date = addDays(base, -back);
    const weather = r.pick(WEATHER_POOL);
    days.push({ id: "u1:" + date, ownerId: "u1", date, weather, simulated: true });
    const total = Math.round(r.int(84, 98) * WEATHER_K[weather]);
    const yuzi = Math.round(total * (0.56 + r() * 0.05));
    const classic = Math.round(total * (0.28 + r() * 0.04));
    const scallion = total - yuzi - classic;
    sale(date, "20:02", NOODLES[0], yuzi);
    sale(date, "20:03", NOODLES[1], classic);
    sale(date, "20:03", NOODLES[2], scallion);
    // 采购：每天 1–3 笔
    const k = r.int(1, 3);
    const picked = r.shuffle(BUY_POOL).slice(0, k);
    picked.forEach(([item, unit, [q0, q1], [p0, p1]], i) => {
      const qty = unit === "公斤" ? round1(q0 + r() * (q1 - q0)) : r.int(q0, q1);
      const amount = Math.round((qty * (p0 + r() * (p1 - p0))) / 5) * 5;
      buy(date, "20:1" + i, item, qty, unit, amount);
    });
    // 其他支出：燃气每 10 天左右一次，水电各一次
    if (back === 27 || back === 17 || back === 8) pay(date, "20:20", "燃气费", r.int(30, 37) * 10);
    if (back === 24) pay(date, "20:21", "电费", 420);
    if (back === 20) pay(date, "20:21", "水费", 85);
  }

  // 近 7 天：按设计算例固定
  WEEK.forEach((qs, i) => {
    const back = 6 - i;
    const date = addDays(base, -back);
    days.push({ id: "u1:" + date, ownerId: "u1", date, weather: WEEK_WEATHER[i], simulated: true });
    qs.forEach((q, j) => sale(date, back ? "20:05" : "20:0" + (5 + j), NOODLES[j], q));
    WEEK_BUYS.filter((b) => b[0] === back).forEach(([, item, qty, unit, amount], j) => buy(date, "20:1" + j, item, qty, unit, amount));
  });

  // 示例小店 u2：今天只有两笔（验证不同账户互相看不见）
  const t = base;
  entries.push(
    { id: "X0001", ownerId: "u2", shopId: "demo", date: t, type: "sale", item: "热干面", menuId: "demo-hot", qty: 40, unit: "碗", price: 8, amount: 320, note: "", source: "seed", text: "", batchId: "seed-x", createdAt: at(t, "19:30:00"), updatedAt: at(t, "19:30:00") },
    { id: "X0002", ownerId: "u2", shopId: "demo", date: t, type: "purchase", item: "芝麻酱", menuId: null, qty: 2, unit: "桶", price: 30, amount: 60, note: "", source: "seed", text: "", batchId: "seed-x", createdAt: at(t, "19:31:00"), updatedAt: at(t, "19:31:00") },
  );
  days.push({ id: "u2:" + t, ownerId: "u2", date: t, weather: "多云", simulated: true });
  return { entries, days };
}

/** 天气系数（店主可改）：明天的建议备面 = 近 7 天日均 × 系数 */
export const DEFAULT_FACTORS = { 晴: 1, 多云: 1, 阴: 1, 雾: 0.95, 小雨: 0.9, 阵雨: 0.9, 中雨: 0.85, 雷阵雨: 0.8, 大雨: 0.75, 小雪: 0.85, 中雪: 0.75, 大雪: 0.7 };

/** 每碗用料（店主可改）。scope = "all" 表示全部面食，或若干菜单 id */
export function defaultSettings(ownerId) {
  const recipe =
    ownerId === "u1"
      ? [
          { key: "noodle", name: "鲜面条", per: 150, unit: "克", scope: "all", note: "每碗面 150 克" },
          { key: "cucumber", name: "黄瓜", per: 20, unit: "克", scope: "all", note: "炸酱面配黄瓜丝，葱油拌面配小菜，按每碗 20 克" },
          { key: "roe", name: "鱼籽", per: 8, unit: "克", scope: ["txj-yuzi"], note: "只有鱼籽炸酱面用，每碗约 8 克" },
          { key: "sauce", name: "猪肉酱", per: 40, unit: "克", scope: ["txj-yuzi", "txj-classic"], note: "两款炸酱面用，每碗约 40 克" },
        ]
      : [
          { key: "noodle", name: "碱面", per: 150, unit: "克", scope: "all", note: "每碗面 150 克" },
          { key: "sesame", name: "芝麻酱", per: 30, unit: "克", scope: "all", note: "每碗约 30 克" },
        ];
  return {
    id: ownerId,
    ownerId,
    weatherSource: "live", // live = Open-Meteo 实时预报（默认）；owner = 店主设定
    manualWeather: null, // 店主设定的天气：选「店主设定」时用，实时预报取不到时也按它；不设定就按平常客流（系数 1）
    factors: { ...DEFAULT_FACTORS },
    recipe,
    updatedAt: Date.now(),
  };
}

export const settingsSeed = () => [defaultSettings("u1"), defaultSettings("u2")];
