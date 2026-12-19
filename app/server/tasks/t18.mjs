// #18 语音记账：把店主的口述拆成账目。
//   模型版本 parseModel(text, menu)：SAIG 输出 JSON，服务端逐条校验（菜品存在、金额是原话里的数字、数量 × 菜单价）；
//   规则版本 parseRule(text, menu)：中文数字、单位、句式、菜名别名，确定性，可单测；
//   checkByRule(ai, rule)：模型为主、规则校验——账目用模型拆出的结果，规则逐笔核对金额、类别、数量，不一致的标黄让店主确认；
//     模型出错、超时或未配置时，接口退回规则结果并标「规则」（见 server/routes/r18.mjs）。
//   explainPrep(facts)：备料建议的通俗理由（模型写，数字必须都来自 facts，否则回到规则版本）。
// 销售金额一律由代码按当前菜单价计算；模型只负责「听懂」，不决定金额。
// 账本数据接口在 server/routes/r18.mjs（需要店主登录），这里不读写任何账目。
import { chat } from "../saig.mjs";
import { scanRedline } from "../guard.mjs";

/* ------------------------------------------------------------------ */
/* 词表                                                                */
/* ------------------------------------------------------------------ */

/** 菜品别名（按菜单 key）。菜单全名总是可用。 */
const MENU_ALIAS = {
  yuzi: ["鱼籽炸酱面", "鱼子炸酱面", "鱼籽酱面", "鱼籽面", "鱼子面", "鱼籽的", "鱼子的", "鱼籽拌面"],
  classic: ["经典炸酱面", "经典款", "经典的", "经典面", "经典"],
  scallion: ["葱油拌面", "葱油面", "葱油的", "葱油"],
  egg: ["卤蛋", "卤鸡蛋"],
  cucumber: ["拍黄瓜"],
  plum: ["酸梅汤", "酸梅"],
  roe: ["加一勺鱼籽", "加鱼籽", "加的鱼籽"],
  sauce: ["加一勺肉酱", "加肉酱", "加的肉酱"],
  hot: ["热干面"],
};
/** 说得不够清楚的别名：照记，但提示核对 */
const MENU_FUZZY = { classic: ["炸酱面"] };

/** 既可能是菜品、也可能是原料的词：按动作和单位判断 */
const AMBIGUOUS = {
  鱼籽: { menu: "yuzi", raw: "鱼籽", addon: "roe" }, // addon：按勺 / 份说时是加料
  鱼子: { menu: "yuzi", raw: "鱼籽", addon: "roe" },
  黄瓜: { menu: "cucumber", raw: "黄瓜" },
  鸡蛋: { menu: "egg", raw: "鸡蛋" },
  蛋: { menu: "egg", raw: "鸡蛋" },
  肉酱: { menu: "sauce", raw: "肉酱" },
};

/** 原料、包装、杂货（采购） */
const RAW = [
  "猪肉", "五花肉", "前腿肉", "后腿肉", "猪肉末", "肉末", "瘦肉", "肉", "面粉", "鲜面条", "面条", "碱面", "细面", "挂面",
  "小葱", "香葱", "大葱", "葱", "大蒜", "蒜头", "蒜", "生姜", "姜", "香菜", "青菜", "白菜", "豆芽", "辣椒", "花椒",
  "酱油", "生抽", "老抽", "香油", "芝麻油", "芝麻酱", "黄豆酱", "甜面酱", "豆瓣酱", "食用油", "菜籽油", "花生油", "猪油",
  "盐", "白糖", "冰糖", "乌梅", "山楂", "米醋", "陈醋", "醋", "辣椒油", "料酒", "味精", "鸡精", "卤料", "调料",
  "打包盒", "餐盒", "包装盒", "外卖盒", "打包袋", "塑料袋", "一次性筷子", "筷子", "纸巾", "抽纸", "洗洁精", "冰块",
  "矿泉水", "可乐", "饮料", "煤气罐", "液化气",
];
/** 其他支出 */
const EXPENSE = [
  "电费", "水费", "燃气费", "煤气费", "天然气费", "燃气", "煤气", "天然气", "房租", "租金", "店租", "工资", "人工费", "人工",
  "小时工", "物业费", "卫生费", "垃圾费", "清运费", "网费", "话费", "维修费", "修理费", "平台佣金", "外卖佣金", "佣金", "抽成",
  "配送费", "推广费", "广告费", "管理费", "停车费", "税费",
];

/** 显示名：口语里的简称换成完整说法 */
const DISPLAY = { 肉: "猪肉", 蛋: "鸡蛋", 葱: "小葱", 鱼子: "鱼籽", 煤气: "燃气费", 燃气: "燃气费", 天然气: "燃气费", 煤气费: "燃气费", 天然气费: "燃气费", 人工: "人工费" };
/** 比对用的规范名 */
const CANON = {
  五花肉: "猪肉", 前腿肉: "猪肉", 后腿肉: "猪肉", 猪肉末: "猪肉", 肉末: "猪肉", 瘦肉: "猪肉", 肉: "猪肉",
  鱼子: "鱼籽", 香葱: "小葱", 葱: "小葱", 蛋: "鸡蛋", 生抽: "酱油", 老抽: "酱油", 芝麻油: "香油", 蒜头: "大蒜", 蒜: "大蒜", 姜: "生姜",
  煤气: "燃气费", 燃气: "燃气费", 天然气: "燃气费", 煤气费: "燃气费", 天然气费: "燃气费", 租金: "房租", 店租: "房租",
  餐盒: "打包盒", 包装盒: "打包盒", 外卖盒: "打包盒", 面条: "鲜面条", 人工: "人工费", 抽纸: "纸巾",
};
export const canon = (s = "") => {
  const t = String(s).replace(/[（(].*?[)）]/g, "").trim();
  if (CANON[t]) return CANON[t];
  if (DISPLAY[t]) return DISPLAY[t];
  // 「猪肉（五花）」「买的猪肉」之类：找其中最长的已知词
  let best = "";
  for (const w of [...RAW, ...EXPENSE, ...Object.keys(AMBIGUOUS)]) if (t.includes(w) && w.length > best.length) best = w;
  return best ? CANON[best] || DISPLAY[best] || best : t;
};

const QTY_UNITS = ["公斤", "千克", "碗", "份", "个", "杯", "勺", "斤", "克", "箱", "袋", "桶", "瓶", "包", "把", "捆", "盒", "只", "条", "根", "件", "提", "罐", "壶", "升", "筐", "板", "扎", "笼"];
const SALE_UNITS = new Set(["碗", "份", "个", "杯", "勺"]);
const WEIGHT_UNITS = new Set(["公斤", "千克", "斤", "克", "升"]);
const BULK_UNITS = new Set(["公斤", "千克", "斤", "克", "箱", "袋", "桶", "瓶", "包", "把", "捆", "盒", "件", "提", "罐", "壶", "升", "筐", "板", "扎", "笼"]);
const NOT_QTY = ["点钟", "点半", "分钟", "小时", "点", "月", "日", "号", "天", "次", "桌", "岁", "楼", "回", "遍", "年", "%", "度"];

const VERBS = [
  ["退款", "refund"], ["退单", "refund"], ["退掉", "refund"], ["退了", "refund"], ["退", "refund"],
  ["卖出去", "sale"], ["卖出", "sale"], ["卖掉", "sale"], ["卖了", "sale"], ["卖", "sale"], ["售出", "sale"], ["出了", "sale"],
  ["进货", "buy"], ["进了", "buy"], ["进", "buy"], ["买了", "buy"], ["买", "buy"], ["采购", "buy"], ["购买", "buy"], ["拿了", "buy"], ["补了", "buy"], ["订了", "buy"],
  ["交了", "pay"], ["交", "pay"], ["缴了", "pay"], ["缴", "pay"], ["付了", "pay"], ["付", "pay"], ["结了", "pay"],
];
const MARKERS = [
  ["花了", "spend"], ["花费", "spend"], ["花", "spend"], ["一共是", "total"], ["一共", "total"], ["总共", "total"], ["共计", "total"], ["合计", "total"], ["总计", "total"], ["共", "total"],
  ["收了", "income"], ["收入", "income"], ["营业额", "income"], ["收", "income"], ["是", "is"], ["算", "is"],
];
const DATES = [["今天", 0], ["今儿", 0], ["今日", 0], ["昨天", -1], ["昨儿", -1], ["昨日", -1], ["前天", -2]];
const SOFT_SEP = ["还有", "另外", "然后", "接着", "以及", "再就是"];
const APPROX = /大概|差不多|左右|估计|大约|好像|应该是/;
const FILLER = /嗯|呃|啊|哦|那个|就是|这个|下午|上午|中午|晚上|早上|刚才|刚刚|了|的|呢|吧|又|再|也|都|一下|给|把|我们|我|店里|一批|一些|些|大概|差不多|左右|估计/g;

/* ------------------------------------------------------------------ */
/* 中文数字                                                            */
/* ------------------------------------------------------------------ */
const DIG = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const UNIT = { 十: 10, 百: 100, 千: 1000 };

function section(s) {
  if (/^[零〇一二两三四五六七八九]{2,}$/.test(s)) return Number([...s].map((c) => DIG[c]).join("")); // 「一八零」逐位读
  let total = 0, num = null, lastUnit = 0, zero = false, afterUnit = false, digits = 0;
  for (const ch of s) {
    if (ch in DIG) {
      if (DIG[ch] === 0) {
        zero = true;
        num = null;
        afterUnit = false;
        continue;
      }
      num = num !== null && !afterUnit && digits ? num * 10 + DIG[ch] : DIG[ch]; // 「一八零」逐位读
      digits++;
      afterUnit = false;
    } else if (ch in UNIT) {
      total += (num ?? 1) * UNIT[ch];
      lastUnit = UNIT[ch];
      num = null;
      zero = false;
      afterUnit = true;
      digits = 0;
    } else return NaN;
  }
  if (num !== null) {
    // 口语省略：一百八 = 180，两千五 = 2500（「一百零五」有零，不省略）
    if (lastUnit >= 100 && !zero && digits === 1) total += (num * lastUnit) / 10;
    else total += num;
  }
  return total;
}

/** 中文数字 → 数字：一百八十 → 180，两百五 → 250，一千零八十 → 1080，三点五 → 3.5，一万二 → 12000 */
export function cnToNum(s) {
  if (!s) return NaN;
  const [intPart, dec] = s.split("点");
  let n;
  const w = intPart.split("万");
  if (w.length > 2) return NaN;
  if (w.length === 2) {
    const hi = w[0] ? section(w[0]) : 1;
    const lo = w[1] ? (/^[一二两三四五六七八九]$/.test(w[1]) ? DIG[w[1]] * 1000 : section(w[1])) : 0;
    n = hi * 10000 + lo;
  } else n = section(intPart);
  if (dec !== undefined) {
    if (!dec) return n;
    const d = [...dec].map((c) => DIG[c]);
    if (d.some((x) => x === undefined)) return NaN;
    n = Number(n + "." + d.join(""));
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* 规范化                                                              */
/* ------------------------------------------------------------------ */
const UNIT_RX = QTY_UNITS.join("|");
// 含数字字的词先保护起来，避免「五花肉」变成「5花肉」、「一共」变成「1共」
const PROTECT = ["一次性筷子", "一次性", "五花肉", "加一勺鱼籽", "加一勺肉酱", "一共是", "一共", "一起", "一下", "一些", "一样", "一直", "一会", "一定", "一般", "一律", "一边", "一并", "一口气", "统一", "万一", "十分", "千万", "百货", "一点儿", "差一点"];
const SEP_CHARS = /[，。,;；!！?？、\n]/;

/** 把口述整理成便于解析的形式：数字统一成阿拉伯数字，「块」统一成「元」，「三块五」→ 3.5元，「¥1,260」→ 1260元 */
export function normalize(raw = "") {
  let s = String(raw).normalize("NFKC").replace(/\u3000/g, " ").trim();
  s = s.replace(/[“”"「」『』《》]/g, "");
  s = s.replace(/(?<=[¥\d])\s+(?=\d)/g, "").replace(/\s+/g, "，");
  s = s.replace(/(\d),(?=\d{3}(?!\d))/g, "$1"); // 1,620 → 1620
  s = s.replace(/[¥￥]\s*(\d+(?:\.\d+)?)/g, "$1元");
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:RMB|rmb|CNY)/g, "$1元");
  // 「三块五一斤」「一斤三块五」：单价里的「一斤」改成「每斤」
  s = s.replace(new RegExp(`((?:块|元|毛|角)[零一二两三四五六七八九\\d]?)(?:一|每)(${UNIT_RX})`, "g"), "$1每$2");
  s = s.replace(new RegExp(`(?<![了买进拿要])(?:一|每)(${UNIT_RX})(?=[零一二两三四五六七八九十百\\d.]+(?:块|元))`, "g"), "每$1");
  // 「一百八一袋」「180一袋」：口语省略的数后面紧跟「一袋」是单价（「二十一斤」仍是 21 斤）
  s = s.replace(new RegExp(`([一二两三四五六七八九][百千][一二两三四五六七八九]|\\d)一(${UNIT_RX})`, "g"), "$1每$2");
  const kept = [];
  for (const w of PROTECT) s = s.split(w).join(String.fromCharCode(0xe000 + kept.push(w) - 1));
  // 中文数字 → 阿拉伯数字（「万」「百」「千」不能打头；「一点」= 一些）
  s = s.replace(/[零〇一二两三四五六七八九十百千万]+(?:点[零〇一二三四五六七八九]+)?/g, (m, i, str) => {
    if (/^[百千万]/.test(m)) return m;
    if (m === "一" && /^点(?![零〇一二三四五六七八九])/.test(str.slice(i + 1))) return m;
    const n = cnToNum(m);
    return Number.isFinite(n) ? String(n) : m;
  });
  s = s.replace(/[\ue000-\ue0ff]/g, (c) => kept[c.charCodeAt(0) - 0xe000]);
  // 块 → 元；三块五 → 3.5元；五毛 → 0.5元
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:块钱|块|元钱|圆)/g, "$1元");
  s = s.replace(new RegExp(`(\\d+)元(\\d)(?:毛|角)?(?![\\d.]|${UNIT_RX})`, "g"), "$1.$2元");
  s = s.replace(/(\d)(?:毛|角)(?:钱)?/g, (m, d) => `0.${d}元`);
  // 半：一斤半 → 1.5斤；半斤 → 0.5斤
  s = s.replace(new RegExp(`(\\d+)(${UNIT_RX})半`, "g"), (m, a, u) => `${Number(a) + 0.5}${u}`);
  s = s.replace(new RegExp(`(?<![\\d.])半(${UNIT_RX})`, "g"), "0.5$1");
  return s;
}

/** 规范化后文字里出现的全部数字（校验模型输出用） */
export function numbersIn(text) {
  return [...normalize(text).matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

/* ------------------------------------------------------------------ */
/* 词法：把规范化后的文字切成记号                                       */
/* ------------------------------------------------------------------ */
const menuKey = (m) => m.key || String(m.id).replace(/^[a-z]+-/, "");

function lexicon(menu) {
  const items = []; // [词, { kind: menu|raw|expense|amb, menuId?, fuzzy? }]
  for (const m of menu) {
    const words = new Set([m.name, ...(MENU_ALIAS[menuKey(m)] || [])]);
    for (const w of words) items.push([w, { kind: "menu", menuId: m.id }]);
    for (const w of MENU_FUZZY[menuKey(m)] || []) items.push([w, { kind: "menu", menuId: m.id, fuzzy: true }]);
  }
  for (const w of Object.keys(AMBIGUOUS)) items.push([w, { kind: "amb" }]);
  for (const w of RAW) items.push([w, { kind: "raw" }]);
  for (const w of EXPENSE) items.push([w, { kind: "expense" }]);
  const seen = new Set(); // 同一个词只保留第一种含义（菜单别名优先）
  return items.filter(([w]) => (seen.has(w) ? false : seen.add(w))).sort((a, b) => b[0].length - a[0].length);
}

function startsWithAny(s, i, list) {
  for (const x of list) if (s.startsWith(Array.isArray(x) ? x[0] : x, i)) return x;
  return null;
}

const NUM_RX = new RegExp(`^(\\d+(?:\\.\\d+)?)((?:元)?每(${UNIT_RX})|元|${NOT_QTY.join("|")}|${UNIT_RX})?`);
const PER_RX = new RegExp(`^每(${UNIT_RX})(\\d+(?:\\.\\d+)?)元`);

function tokenize(s, lex) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    const rest = s.slice(i);
    if (SEP_CHARS.test(ch)) {
      out.push({ t: "sep", i });
      i++;
      continue;
    }
    const dm = /^\d{1,2}月\d{1,2}(?:日|号)/.exec(rest); // 12月18号：日期，不是数量
    if (dm) {
      out.push({ t: "skip", i, text: dm[0] });
      i += dm[0].length;
      continue;
    }
    if (/\d/.test(ch)) {
      const m = NUM_RX.exec(rest);
      const v = Number(m[1]);
      const u = m[2] || "";
      if (u.includes("每")) out.push({ t: "num", i, v, kind: "per", unit: m[3] });
      else if (u === "元") out.push({ t: "num", i, v, kind: "money" });
      else if (NOT_QTY.includes(u)) out.push({ t: "skip", i, text: m[0] });
      else if (u) out.push({ t: "num", i, v, kind: "qty", unit: u });
      else out.push({ t: "num", i, v, kind: "bare" });
      i += m[0].length;
      continue;
    }
    const per = PER_RX.exec(rest);
    if (per) {
      out.push({ t: "num", i, v: Number(per[2]), kind: "per", unit: per[1] });
      i += per[0].length;
      continue;
    }
    const d = startsWithAny(s, i, DATES);
    if (d) {
      out.push({ t: "date", i, v: d[1] });
      i += d[0].length;
      continue;
    }
    const sep = startsWithAny(s, i, SOFT_SEP);
    if (sep) {
      out.push({ t: "sep", i, soft: true });
      i += sep.length;
      continue;
    }
    const it = lex.find(([w]) => s.startsWith(w, i));
    const mk = startsWithAny(s, i, MARKERS);
    const vb = startsWithAny(s, i, VERBS);
    if (it && (!vb || it[0].length >= vb[0].length) && (!mk || it[0].length >= mk[0].length)) {
      out.push({ t: "item", i, word: it[0], ...it[1] });
      i += it[0].length;
      continue;
    }
    if (vb && (!mk || vb[0].length >= mk[0].length)) {
      out.push({ t: "verb", i, v: vb[1], word: vb[0] });
      i += vb[0].length;
      continue;
    }
    if (mk) {
      out.push({ t: "mark", i, v: mk[1], word: mk[0] });
      i += mk[0].length;
      continue;
    }
    out.push({ t: "ch", i, c: ch });
    i++;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 分段：标点 + 一段里多个物品之间的边界                                 */
/* ------------------------------------------------------------------ */
function segments(tokens) {
  const parts = [];
  let cur = [];
  for (const t of tokens) {
    if (t.t === "sep") {
      if (cur.length) parts.push(cur);
      cur = [];
    } else cur.push(t);
  }
  if (cur.length) parts.push(cur);
  const out = [];
  for (const p of parts) {
    const itemIdx = p.map((t, k) => (t.t === "item" ? k : -1)).filter((k) => k >= 0);
    if (itemIdx.length <= 1) {
      out.push(p);
      continue;
    }
    // 数量在物品前面的说法（「退了一碗鱼籽面」「买了二十斤黄瓜」）
    const qtyFirst = p.slice(0, itemIdx[0]).some((t) => t.t === "num" && t.kind === "qty");
    let start = 0;
    for (let n = 1; n < itemIdx.length; n++) {
      const prev = itemIdx[n - 1], at = itemIdx[n];
      let cut = at;
      let k = at - 1;
      let tookQty = false;
      // 往回带上紧挨着的动作、日期、连接字和（视情况）数量
      while (k > prev) {
        const t = p[k];
        if (t.t === "verb" || t.t === "date" || (t.t === "ch" && /[又再还也和跟及与]/.test(t.c))) {
          cut = k--;
          continue;
        }
        if (!tookQty && t.t === "num" && t.kind === "qty" && (qtyFirst || p.slice(prev + 1, k).some((x) => x.t === "num"))) {
          cut = k--;
          tookQty = true;
          continue;
        }
        break;
      }
      out.push(p.slice(start, cut));
      start = cut;
    }
    out.push(p.slice(start));
  }
  return out.filter((p) => p.length);
}

/* ------------------------------------------------------------------ */
/* 解释每一段                                                           */
/* ------------------------------------------------------------------ */
const r2 = (x) => Math.round(x * 100) / 100;
export const fmtNum = (x) => (Number.isInteger(x) ? String(x) : String(r2(x)));
const fmt = fmtNum;
let seq = 0;
const newKey = () => "e" + Date.now().toString(36) + (++seq).toString(36);

function menuIndex(menu) {
  return { byId: new Map(menu.map((m) => [m.id, m])), byKey: new Map(menu.map((m) => [menuKey(m), m])) };
}

function segText(seg) {
  return seg
    .map((t) => {
      if (t.t === "ch") return t.c;
      if (t.t === "num") return fmt(t.v) + (t.kind === "money" ? "元" : t.kind === "per" ? "元/" + t.unit : t.unit || "");
      if (t.t === "date") return ["前天", "昨天", "今天"][t.v + 2];
      return t.word || t.text || "";
    })
    .join("");
}

/**
 * 规则版本：口述 → 待确认条目（不入账）
 * @param {string} text
 * @param {object[]} menu 当前店铺菜单（col("menu") 里本店的条目）
 */
export function parseRule(text, menu) {
  const started = Date.now();
  const norm = normalize(text);
  const lex = lexicon(menu);
  const { byId, byKey } = menuIndex(menu);
  const segs = segments(tokenize(norm, lex));
  const entries = [];
  let ctxVerb = null; // 沿用前面的动作：「今天进猪肉三百，面粉一百八」
  let ctxDate = 0;
  let pending = []; // 只说了物品、没有数字的段（「猪肉和面粉一共四百八」）

  for (const seg of segs) {
    const span = segText(seg);
    const verb = seg.find((t) => t.t === "verb")?.v || null;
    const date = seg.find((t) => t.t === "date");
    if (date) ctxDate = date.v;
    const items = seg.filter((t) => t.t === "item");
    const nums = seg.filter((t) => t.t === "num");
    if (!nums.length) {
      if (items.length) pending.push(...items);
      if (verb) ctxVerb = verb;
      continue;
    }
    let item = items[0] || null;
    const flags = [];
    let together = null;
    if (pending.length) {
      if (item) {
        together = [...pending, item];
        flags.push({ level: "warn", text: `「${together.map((x) => x.word).join("、")}」合在一起说了一个数，已记成一笔，需要分开请修改` });
      } else item = pending[pending.length - 1];
    }
    pending = [];
    if (items.length > 1) flags.push({ level: "warn", text: `这一段提到了 ${items.map((x) => x.word).join("、")}，只记了第一个` });

    // 数字归类
    const qtyTok = nums.find((t) => t.kind === "qty") || null;
    const perTok = nums.find((t) => t.kind === "per") || null;
    const moneyToks = nums.filter((t) => t.kind === "money");
    const bare = nums.filter((t) => t.kind === "bare");
    const marked = new Set(); // 「花了」「一共」「收了」后面的裸数字是金额
    seg.forEach((t, k) => {
      if (t.t === "mark") {
        const nx = seg.slice(k + 1).find((x) => x.t === "num");
        if (nx && nx.kind === "bare") marked.add(nx);
      }
    });
    const markKinds = seg.filter((t) => t.t === "mark").map((t) => t.v);
    const unitOf = qtyTok?.unit || perTok?.unit || "";

    // 类型
    let type = verb === "refund" ? "refund" : null;
    let menuItem = null;
    let rawName = null;
    if (item?.kind === "menu") {
      menuItem = byId.get(item.menuId);
      if (!type) type = verb === "buy" ? "purchase" : "sale";
      if (type === "purchase") {
        rawName = item.word;
        menuItem = null;
        flags.push({ level: "warn", text: `「${item.word}」是菜单上的菜品，确认是采购吗？` });
      }
      if (item.fuzzy && menuItem) flags.push({ level: "warn", text: `「${item.word}」按${menuItem.name}记，如果是别的面请修改` });
    } else if (item?.kind === "amb") {
      const a = AMBIGUOUS[item.word];
      const saleLike = verb === "sale" || verb === "refund" || (!verb && SALE_UNITS.has(unitOf)) || markKinds.includes("income") || (!verb && !BULK_UNITS.has(unitOf) && ctxVerb === "sale");
      const buyLike = verb === "buy" || verb === "pay" || BULK_UNITS.has(unitOf) || markKinds.includes("spend");
      if (saleLike && !buyLike) {
        const k = a.addon && (unitOf === "勺" || unitOf === "份") && byKey.get(a.addon) ? a.addon : a.menu; // 按勺 / 份说时是加料（词表里的 addon）
        menuItem = byKey.get(k) || null;
        type = type || "sale";
        if (!menuItem) rawName = a.raw;
      } else {
        type = type === "refund" ? "refund" : "purchase";
        rawName = a.raw;
      }
    } else if (item?.kind === "raw") {
      type = type === "refund" ? "refund" : verb === "sale" ? "sale" : "purchase";
      rawName = DISPLAY[item.word] || item.word;
    } else if (item?.kind === "expense") {
      type = "expense";
      rawName = DISPLAY[item.word] || item.word;
    } else {
      // 没有认识的物品：从口语里挑出名字
      const name = seg
        .filter((t) => t.t === "ch")
        .map((t) => t.c)
        .join("")
        .replace(FILLER, "")
        .replace(/[^\u4e00-\u9fa5A-Za-z]/g, "")
        .slice(0, 10);
      const v = verb || ctxVerb;
      type = v === "sale" || markKinds.includes("income") ? "sale" : v === "refund" ? "refund" : v === "buy" ? "purchase" : "expense";
      rawName = name || (type === "sale" ? "其他收入" : type === "purchase" ? "其他采购" : "其他支出");
      flags.push({ level: "warn", text: name ? `「${name}」不在菜单和常用原料里，请确认名称和类型` : type === "sale" ? "没说是哪款面，先按「其他收入」记，不计入碗数" : "没听清是什么，请补上名称" });
    }
    if (verb) ctxVerb = verb;
    else if (type === "sale") ctxVerb = "sale";
    else if (type === "purchase") ctxVerb = "buy";
    if (together) rawName = together.map((x) => (x.kind === "menu" ? byId.get(x.menuId)?.name : DISPLAY[x.word] || AMBIGUOUS[x.word]?.raw || x.word)).join("、");

    const e = {
      key: newKey(),
      type,
      item: rawName || menuItem?.name || "",
      menuId: rawName ? null : menuItem?.id || null,
      qty: null,
      unit: "",
      price: null,
      amount: null,
      stated: null,
      computed: null,
      dateOffset: ctxDate,
      span,
      flags,
    };
    if (rawName) menuItem = null;

    if (type === "sale" || type === "refund") {
      let qty = qtyTok ? qtyTok.v : null;
      let stated = moneyToks[0]?.v ?? null;
      const bareFree = bare.filter((t) => !marked.has(t));
      if (stated == null && marked.size) stated = [...marked][0].v;
      if (qty == null && bareFree.length) {
        const v = bareFree.shift().v;
        // 「鱼籽面卖了一千零八十」：大数且是单价的整数倍，按金额理解
        if (stated == null && menuItem && v >= 200 && Number.isInteger(v / menuItem.price)) stated = v;
        else {
          qty = v;
          flags.push({ level: "info", text: `没说单位，按 ${fmt(v)} ${menuItem?.unit || "份"} 记` });
        }
      }
      if (stated == null && bareFree.length) stated = bareFree[0].v;
      if (menuItem) {
        e.price = menuItem.price;
        e.unit = menuItem.unit || unitOf || "份";
        if (qty == null && stated != null) {
          const q = stated / menuItem.price;
          if (Number.isInteger(q)) {
            qty = q;
            flags.push({ level: "info", text: `没说数量，按 ¥${fmt(stated)} ÷ ¥${fmt(menuItem.price)} 推算 ${q} ${e.unit}` });
          } else flags.push({ level: "warn", text: `没说数量，¥${fmt(stated)} 不是 ¥${fmt(menuItem.price)} 的整数倍，请补上数量` });
        }
        e.qty = qty;
        e.computed = qty != null ? r2(qty * menuItem.price) : null;
        e.stated = stated;
        e.amount = stated ?? e.computed;
        if (stated != null && e.computed != null && Math.abs(stated - e.computed) > 0.001)
          flags.push({ level: "warn", text: `说的金额 ¥${fmt(stated)} 和 ${fmt(qty)} ${e.unit} × ¥${fmt(menuItem.price)} = ¥${fmt(e.computed)} 对不上，请核对` });
        if (qty == null && stated == null) flags.push({ level: "warn", text: "没听到数量，请补上" });
      } else {
        e.qty = qty;
        e.unit = unitOf;
        e.amount = stated;
        if (!flags.some((f) => f.level === "warn")) flags.push({ level: "warn", text: `菜单里没有「${e.item}」，请核对` });
        if (stated == null) flags.push({ level: "warn", text: "没听到金额，请补上" });
      }
    } else {
      // 采购 / 支出：金额必须是店主说出来的数
      const stated = moneyToks[0]?.v ?? [...marked][0]?.v ?? bare[0]?.v ?? null;
      if (qtyTok) {
        e.qty = qtyTok.v;
        e.unit = qtyTok.unit;
      }
      if (perTok) {
        e.price = perTok.v;
        if (!e.unit) e.unit = perTok.unit;
        if (e.qty == null && !WEIGHT_UNITS.has(perTok.unit) && stated == null) {
          e.qty = 1; // 「面粉一百八一袋」= 一袋 180
          flags.push({ level: "info", text: `没说几${perTok.unit}，按 1${perTok.unit} 记` });
        }
        if (e.qty != null) e.computed = r2(perTok.v * e.qty);
      }
      e.stated = stated;
      e.amount = stated ?? e.computed;
      if (e.amount == null) flags.push({ level: "warn", text: perTok ? `听到单价 ¥${fmt(perTok.v)}/${perTok.unit}，没听到数量，请补上` : "没听到金额，请补上" });
      if (stated != null && e.computed != null && Math.abs(stated - e.computed) > 0.001)
        flags.push({ level: "warn", text: `说的金额 ¥${fmt(stated)} 和 ${fmt(e.qty)}${e.unit} × ¥${fmt(e.price)} = ¥${fmt(e.computed)} 对不上，请核对` });
      if (e.price == null && e.qty && e.amount) e.price = r2(e.amount / e.qty);
      if (moneyToks.length + bare.length > 1) flags.push({ level: "info", text: "这一段说了不止一个数，已取第一个作金额" });
    }
    if (APPROX.test(span)) flags.push({ level: "info", text: "说的是约数，请确认" });
    if (e.amount != null && !(e.amount > 0)) flags.push({ level: "warn", text: "金额应大于 0" });
    if (e.dateOffset) flags.push({ level: "info", text: e.dateOffset === -1 ? "说的是昨天的账，会记到昨天" : "说的是前天的账，会记到前天" });
    e.canon = canon(e.item);
    entries.push(e);
  }
  // 最后还剩只说了物品、没说数的
  for (const it of pending) {
    const m = it.kind === "menu" ? byId.get(it.menuId) : null;
    const name = m ? m.name : DISPLAY[it.word] || AMBIGUOUS[it.word]?.raw || it.word;
    entries.push({ key: newKey(), type: m ? "sale" : it.kind === "expense" ? "expense" : "purchase", item: name, menuId: m?.id || null, canon: canon(name), qty: null, unit: m?.unit || "", price: m?.price ?? null, amount: null, stated: null, computed: null, dateOffset: ctxDate, span: it.word, flags: [{ level: "warn", text: "没听到数量和金额，请补上" }] });
  }
  for (const e of entries) e.needsConfirm = e.flags.some((f) => f.level === "warn");
  return { entries, normalized: norm, source: "rule", ms: Date.now() - started };
}

/* ------------------------------------------------------------------ */
/* 模型版本                                                            */
/* ------------------------------------------------------------------ */
function menuLines(menu) {
  return menu
    .map((m) => {
      const al = (MENU_ALIAS[menuKey(m)] || []).filter((w) => w !== m.name).slice(0, 8);
      return `${m.id} · ${m.name} · ${fmt(m.price)} 元/${m.unit || "份"}${al.length ? "（也叫：" + al.join("、") + "）" : ""}`;
    })
    .join("\n");
}

const SYSTEM = `你是小面馆的记账助手。店主收工后口述当天的账，你把口述拆成一笔一笔的账目，只输出 JSON。
账目类型 type：
- sale：卖出菜单上的菜品（收入）。必须填 menuId（只能从给出的菜单里选）和 qty（卖了几份）。
- refund：顾客退单（冲减收入）。同样填 menuId 和 qty。
- purchase：进货、买原料、买包装等采购支出。填 item（原料名，如 猪肉、面粉、黄瓜）和 amount（店主说的金额）；说了数量就填 qty 和 unit。
- expense：电费、水费、燃气费、房租、工资等其他支出。填 item 和 amount。
规则：
1. 一段话里有几笔就拆成几笔，顺序与原话一致；后一笔没说动作时沿用前一笔的动作（「进猪肉三百，面粉一百八」两笔都是 purchase）。
2. 中文数字换成阿拉伯数字：一百八=180，两百五=250，一千零八十=1080，三块五=3.5，「¥1,260」=1260。
3. sale / refund 的 amount：店主说了收了多少钱就填说的数，没说就填 null（程序按菜单价计算），不要自己乘。
4. 说单价的（「三块五一斤买了十斤」）：unitPrice=3.5，qty=10，unit="斤"，amount 填 null（程序计算）。
5. 不编造：原话里没有的数字和账目不要写；没说金额就填 null，并在 doubt 里写原因。
6. 区分菜品和原料：菜单里的菜名和它的别名（括号里「也叫」）是菜品；按斤、公斤、箱、袋等买进的东西（哪怕和某道菜同名的原料，如鱼籽、黄瓜、鸡蛋）是原料采购。
7. 说的是昨天的账 dayOffset=-1，前天 -2，其余 0。
8. 嗯、那个、然后之类的口头语忽略。
输出格式：{"entries":[{"type":"sale|refund|purchase|expense","menuId":"菜单 id 或 null","item":"名称","qty":数字或null,"unit":"单位或空字符串","unitPrice":数字或null,"amount":数字或null,"dayOffset":0,"doubt":"没把握时写原因，否则空字符串"}]}
示例：「早上进了五花肉二十斤花了三百六，经典的卖了四十碗」→ {"entries":[{"type":"purchase","menuId":null,"item":"五花肉","qty":20,"unit":"斤","unitPrice":null,"amount":360,"dayOffset":0,"doubt":""},{"type":"sale","menuId":"txj-classic","item":"经典炸酱面","qty":40,"unit":"碗","unitPrice":null,"amount":null,"dayOffset":0,"doubt":""}]}`;

const TYPES = new Set(["sale", "refund", "purchase", "expense"]);
const asNum = (x) => (x === null || x === undefined || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : NaN);

/** 校验模型给出的一条账目，返回和规则版本同样形状的条目 */
function validateAi(raw, menu, spoken) {
  const { byId } = menuIndex(menu);
  const flags = [];
  const type = String(raw?.type || "").toLowerCase();
  if (!TYPES.has(type)) return null;
  const qty = asNum(raw.qty), amount = asNum(raw.amount), unitPrice = asNum(raw.unitPrice);
  if ([qty, amount, unitPrice].some((x) => Number.isNaN(x))) flags.push({ level: "warn", text: "模型给出的数量或金额不是数字，请核对" });
  const e = { key: newKey(), type, item: String(raw.item || "").slice(0, 20), menuId: null, qty: qty > 0 ? qty : null, unit: String(raw.unit || "").slice(0, 4), price: null, amount: null, stated: null, computed: null, dateOffset: [0, -1, -2].includes(Number(raw.dayOffset)) ? Number(raw.dayOffset) : 0, span: "", flags };
  const said = (v) => spoken.some((n) => Math.abs(n - v) < 0.001);
  if (type === "sale" || type === "refund") {
    let m = byId.get(String(raw.menuId || ""));
    if (!m && e.item) {
      const hit = lexicon(menu).find(([w, x]) => x.kind === "menu" && (e.item === w || e.item.includes(w)));
      if (hit) m = byId.get(hit[1].menuId);
    }
    if (!m) {
      flags.push({ level: "warn", text: `菜单里没有「${e.item || raw.menuId || "这道菜"}」，请核对` });
      e.amount = amount > 0 && said(amount) ? amount : null;
      e.stated = e.amount;
    } else {
      e.menuId = m.id;
      e.item = m.name;
      e.unit = m.unit || e.unit || "份";
      e.price = m.price;
      if (e.qty == null && amount > 0) {
        const q = amount / m.price;
        if (Number.isInteger(q)) {
          e.qty = q;
          flags.push({ level: "info", text: `按 ¥${fmt(amount)} ÷ ¥${fmt(m.price)} 推算 ${q} ${e.unit}` });
        }
      }
      if (!(e.qty > 0)) flags.push({ level: "warn", text: "没有数量，请补上" });
      e.computed = e.qty > 0 ? r2(e.qty * m.price) : null;
      // 原话里说过的金额才算「店主说的金额」；其余一律按菜单价计算
      if (amount > 0 && said(amount)) e.stated = amount;
      else if (amount > 0 && e.computed != null && Math.abs(amount - e.computed) > 0.001)
        flags.push({ level: "info", text: `模型算的 ¥${fmt(amount)} 不对，已按菜单价改为 ¥${fmt(e.computed)}` });
      e.amount = e.stated ?? e.computed;
      if (e.stated != null && e.computed != null && Math.abs(e.stated - e.computed) > 0.001)
        flags.push({ level: "warn", text: `说的金额 ¥${fmt(e.stated)} 和 ${fmt(e.qty)} ${e.unit} × ¥${fmt(m.price)} = ¥${fmt(e.computed)} 对不上，请核对` });
    }
  } else {
    if (!e.item) flags.push({ level: "warn", text: "没有名称，请补上" });
    if (DISPLAY[e.item]) e.item = DISPLAY[e.item];
    if (unitPrice > 0) e.price = unitPrice;
    if (e.price != null && e.qty > 0) e.computed = r2(e.price * e.qty);
    if (amount > 0) {
      if (said(amount)) e.stated = amount;
      else if (!(e.computed != null && Math.abs(amount - e.computed) < 0.001)) flags.push({ level: "warn", text: `原话里没有 ¥${fmt(amount)} 这个数，请核对` });
    }
    if (e.price != null && !said(e.price) && unitPrice > 0) flags.push({ level: "warn", text: `原话里没有单价 ¥${fmt(e.price)}，请核对` });
    e.amount = e.stated ?? e.computed ?? (amount > 0 ? amount : null);
    if (e.amount == null) flags.push({ level: "warn", text: "没有金额，请补上" });
    if (e.price == null && e.qty > 0 && e.amount) e.price = r2(e.amount / e.qty);
  }
  if (raw.doubt) flags.push({ level: "warn", text: "模型没把握：" + String(raw.doubt).slice(0, 40) });
  if (e.dateOffset) flags.push({ level: "info", text: e.dateOffset === -1 ? "说的是昨天的账，会记到昨天" : "说的是前天的账，会记到前天" });
  e.canon = canon(e.item);
  e.needsConfirm = flags.some((f) => f.level === "warn");
  return e;
}

/**
 * 模型版本。失败抛出 AiError（调用方回到规则版本）。
 * @returns {Promise<{entries, source:"ai", model, ms}>}
 */
export async function parseModel(text, menu, { signal, shopName = "", timeoutMs = 25000 } = {}) {
  const r = await chat({
    system: SYSTEM,
    user: `${shopName ? "店铺：" + shopName + "\n" : ""}菜单（id · 名称 · 价格/单位）：\n${menuLines(menu)}\n\n店主口述：「${String(text).slice(0, 600)}」`,
    json: true,
    temperature: 0,
    maxTokens: 1600,
    timeoutMs,
    signal,
  });
  const list = Array.isArray(r.data?.entries) ? r.data.entries : Array.isArray(r.data) ? r.data : [];
  const spoken = numbersIn(text);
  const entries = list.slice(0, 20).map((x) => validateAi(x, menu, spoken)).filter(Boolean);
  return { entries, source: "ai", model: r.model, ms: r.ms };
}

/* ------------------------------------------------------------------ */
/* 模型为主、规则校验                                                   */
/* ------------------------------------------------------------------ */
const what = (e) => e.menuId || e.canon || canon(e.item);
const ekey = (e) => e.type + "|" + what(e);
const same = (a, b) => a != null && b != null && Math.abs(a - b) < 0.001;
const TYPE_NAME = { sale: "销售", refund: "退单", purchase: "采购", expense: "其他支出" };
const brief = (e) => `${TYPE_NAME[e.type] || ""} ${e.item || "?"} ${e.qty != null ? fmt(e.qty) + (e.unit || "") + " " : ""}¥${e.amount != null ? fmt(e.amount) : "?"}`;
const isSale = (e) => e.type === "sale" || e.type === "refund";

/** 模型的一笔和规则的一笔：哪些地方不一致（类别、项目、金额、数量） */
export function ruleDiff(a, r) {
  const out = [];
  if (a.type !== r.type) out.push("类别");
  if (what(a) !== what(r)) out.push(isSale(a) && isSale(r) ? "菜品" : "项目");
  if ((a.amount != null || r.amount != null) && !same(a.amount, r.amount)) out.push("金额");
  if (a.qty != null && r.qty != null && !same(a.qty, r.qty)) out.push("数量");
  return out;
}

/**
 * 模型为主、规则校验：账目用模型拆出的结果（已经过 validateAi 的服务端校验），规则版本逐笔核对。
 *  - 规则找到对应的一笔且类别、项目、金额、数量都一致 → check: "agree"
 *  - 有不一致 → 仍用模型的这一笔，标黄写出哪里不一致、规则怎么理解（check: "differ"）
 *  - 规则没有对应的一笔 → 仍用模型的这一笔，标黄（check: "ai-only"）
 *  - 规则听到了、模型没拆出来 → 附在后面、标黄，店主确认或删除（check: "rule-only"）
 * @param {object[]} ai 模型条目（主）
 * @param {object[]} rule 规则条目（校验）
 */
export function checkByRule(ai, rule) {
  const used = new Set();
  const out = [];
  for (const a of ai) {
    // 配对：同一笔同金额 → 同一笔 → 同类型同金额 → 同为销售且数量相同（菜品理解不同）→ 金额相同（类型理解不同）→ 名称相同
    const tries = [
      (r) => ekey(r) === ekey(a) && same(r.amount, a.amount),
      (r) => ekey(r) === ekey(a),
      (r) => r.type === a.type && same(r.amount, a.amount),
      (r) => isSale(r) && isSale(a) && r.qty != null && same(r.qty, a.qty),
      (r) => r.amount != null && same(r.amount, a.amount),
      (r) => canon(r.item) === canon(a.item),
    ];
    let j = -1;
    for (const ok of tries) if (j < 0) j = rule.findIndex((r, k) => !used.has(k) && ok(r));
    if (j < 0) {
      out.push({ ...a, check: "ai-only", flags: [...a.flags, { level: "warn", text: "规则校验没找到对应的一笔，请核对" }], needsConfirm: true });
      continue;
    }
    used.add(j);
    const r = rule[j];
    const diff = ruleDiff(a, r);
    const span = a.span || r.span;
    if (!diff.length) out.push({ ...a, span, check: "agree", flags: [...a.flags, { level: "info", text: "规则校验一致" }] });
    else out.push({ ...a, span, check: "differ", diff, flags: [...a.flags, { level: "warn", text: `规则校验：${diff.join("、")}不一致（规则理解为「${brief(r)}」），请核对` }], needsConfirm: true });
  }
  rule.forEach((r, k) => {
    if (!used.has(k)) out.push({ ...r, check: "rule-only", flags: [...r.flags, { level: "warn", text: "模型没有拆出这一笔，规则校验听到了，请核对；不需要就删除" }], needsConfirm: true });
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* 10 句测试的比对                                                      */
/* ------------------------------------------------------------------ */
/** 期望条目 vs 实际条目：类型、菜品（或规范名）、金额一致；期望里写了数量的，数量也要一致 */
export function judge(expected, actual, menu) {
  const { byKey } = menuIndex(menu);
  const left = [...actual];
  const miss = [];
  for (const x of expected) {
    const menuId = x.menu ? byKey.get(x.menu)?.id : null;
    const k = left.findIndex(
      (a) =>
        a.type === x.type &&
        (menuId ? a.menuId === menuId : canon(a.item) === canon(x.item) || String(a.item).includes(x.item)) &&
        same(a.amount, x.amount) &&
        (x.qty == null || same(a.qty, x.qty)),
    );
    if (k < 0) miss.push(x);
    else left.splice(k, 1);
  }
  return { ok: !miss.length && !left.length, miss, extra: left };
}

/* ------------------------------------------------------------------ */
/* 备料理由                                                            */
/* ------------------------------------------------------------------ */
const md = (d) => `${+d.slice(5, 7)}月${+d.slice(8, 10)}日`;

/** 天气这一句：说清天气从哪来（实时预报 / 店主设定 / 没取到） */
function weatherLine(f) {
  const w = f.weather;
  const wet = /雨|雪/.test(w.label);
  if (w.source === "default") return `${w.sourceText || "天气没取到，按平常客流"}算，不调整。`;
  const where = w.source === "live" ? `明天实时预报${w.label}` : `${w.fallback ? "天气获取失败，" : ""}按店主设定的${w.label}算`;
  return f.factor === 1 ? `${where}，按平常客流算，不调整。` : `${where}，${wet ? "雨雪天" : "天气"}系数 ${fmt(f.factor)}（店主预设，可改）。`;
}

/** 规则版本的通俗理由 */
export function ruleReason(f) {
  const top = f.dishes[0];
  const wet = /雨|雪/.test(f.weather.label);
  const parts = [weatherLine(f)];
  if (f.adjusted) parts.push(`店主把计划改成 ${f.plan} 碗，备料按 ${f.plan} 碗算。`);
  if (top) parts.push(`${top.name}近 7 天卖出 ${top.week} 碗，按相同比例折算，明天约 ${top.plan} 碗。`);
  // 只用在部分面上的原料：按那几款面的碗数折算
  const part = f.items.find((i) => Array.isArray(i.scope) && i.scope.length);
  if (part) {
    const names = f.dishes.filter((d) => part.scope.includes(d.menuId)).map((d) => d.name).join("、");
    if (names) parts.push(`${part.name}只用在${names}上，按 ${part.bowls} 碗备 ${part.display}。`);
  }
  if (wet && f.factor < 1 && f.history?.wetDays && f.history?.dryDays && f.history.wetAvg < f.history.dryAvg)
    parts.push(`近 30 天里 ${f.history.wetDays} 个雨雪天平均卖 ${f.history.wetAvg} 碗，比其他日子的 ${f.history.dryAvg} 碗少。`);
  return parts.join("");
}

/** 理由里出现的数字必须都来自 facts（防止模型编数字） */
function allowedNumbers(f) {
  const set = new Set();
  const add = (v) => {
    const n = Number(v);
    if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return;
    set.add(r2(n));
    set.add(Math.round(n));
    set.add(Math.round(n * 10) / 10);
  };
  const walk = (o) => {
    if (o == null) return;
    if (typeof o === "number") return add(o);
    if (typeof o === "string") {
      for (const m of o.matchAll(/\d+(?:\.\d+)?/g)) add(m[0]);
      return;
    }
    if (typeof o === "object") for (const v of Object.values(o)) walk(v);
  };
  walk(f);
  add(Math.abs(Math.round((1 - f.factor) * 100)));
  [1, 2, 3, 7, 30].forEach(add);
  return set;
}

/** 模型写的通俗理由；不可用或数字对不上时回到规则版本 */
export async function explainPrep(f, { signal } = {}) {
  const rule = ruleReason(f);
  try {
    const r = await chat({
      system:
        "你是面馆的备料助手。根据给出的数据，用 2 到 3 句大白话告诉店主：明天为什么建议备这么多碗（近 7 天的量、天气怎么影响、雨天参考的历史数据），以及只用在部分面上的原料怎么按那几款面的碗数折算。备料单表格店主已经看到，不要逐项复述每种原料。只能使用数据里出现的数字，用阿拉伯数字书写，不要编新数字，不要承诺销量，不要写广告用语，不要用列表和 Markdown，总字数 90 字以内。",
      user:
        "数据（JSON）：" +
        JSON.stringify({
          日期: f.date,
          天气: f.weather.label,
          天气来源: f.weather.sourceText,
          系数: f.factor,
          近7天: { 起: f.basis.from, 止: f.basis.to, 每日碗数: f.basis.days.map((d) => d.bowls), 合计: f.basis.total, 日均: f.basis.avgShown },
          按系数算出: f.computedPlan,
          建议碗数: f.plan,
          店主手动调整: Boolean(f.adjusted),
          分品: f.dishes.map((d) => ({ 名称: d.name, 近7天: d.week, 明天: d.plan })),
          备料: f.items.map((i) => ({ 原料: i.name, 依据: i.basisText, 备料量: i.display })),
          近30天雨雪天参考: f.history ? { 雨雪天天数: f.history.wetDays, 雨雪天日均碗数: f.history.wetAvg, 其他日子天数: f.history.dryDays, 其他日子日均碗数: f.history.dryAvg } : null,
        }),
      temperature: 0.2,
      maxTokens: 1000,
      timeoutMs: 20000,
      signal,
    });
    const text = String(r.text || "").replace(/[*#>`]/g, "").replace(/\s+/g, " ").trim().slice(0, 260);
    if (!text) throw new Error("模型没有返回内容");
    const ok = allowedNumbers(f);
    const bad = [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter((n) => !ok.has(r2(n)) && !ok.has(Math.round(n * 10) / 10));
    if (bad.length) return { text: rule, source: "rule", reason: `模型写了数据里没有的数字（${bad.slice(0, 3).join("、")}），已改用规则版本` };
    if (!text.includes(String(f.plan))) return { text: rule, source: "rule", reason: "模型的理由没有提到建议碗数，已改用规则版本" };
    if (scanRedline(text).length) return { text: rule, source: "rule", reason: "模型的理由里有不合适的用词，已改用规则版本" };
    return { text, source: "ai", model: r.model, ms: r.ms };
  } catch (e) {
    return { text: rule, source: "rule", reason: e?.message || "模型不可用" };
  }
}

// 不注册公开的 /api/ai/task 任务：解析与备料理由都经过登录后的 /api/app/ledger/* 调用（见 server/routes/r18.mjs），
// 这样账本相关的模型调用也只对已登录的店主开放。
export default {};
