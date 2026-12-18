// #17 模型任务：order.chat「问小陶」——顾客问菜单、听推荐、按预算配餐、说口味要求。
// 先请 SAIG 模型回答（系统提示词里给实时菜单 JSON：价格、售罄），再做确定性校验：
//   · 只保留菜单里存在且在售的菜品；数量 1–5；口味选项只能是菜单里已有的选项；
//   · 金额一律由代码计算；顾客给了预算时，代码检查「餐篮 + 建议」不超预算，超了就去掉建议；
//   · 回复里出现的金额必须是菜单价或代码算出的合计，否则整条改用规则版本；
//   · 回复和备注过 cleanRedline（极限词、功效说法）；
// 模型不可用（未配置、超时、格式不对）时用规则版本，返回 source: "rule" 和原因。
import { col } from "../store.mjs";
import { cleanRedline } from "../guard.mjs";
import { CATEGORIES } from "../seed/menu.mjs";

const money = (n) => Math.round(n * 100) / 100;
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name]));

/* ---------- 解析 ---------- */
const CN = { 零: 0, 〇: 0, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
/** 「二十」「二十五」「十八」「三十」→ 数字 */
export function cn2num(s) {
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  if (!s) return NaN;
  if (s === "十") return 10;
  const m = /^([一二两三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) return (m[1] ? CN[m[1]] : 1) * 10 + (m[2] ? CN[m[2]] : 0);
  if (s.length === 1 && s in CN) return CN[s];
  return NaN;
}

const NUM = "(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]{1,3})";
/** 预算：「一共不超 20 元」「预算 30 块」「20 元以内」「最多花二十块」 */
export function parseBudget(text) {
  const t = String(text);
  const rx = [
    new RegExp(`(?:预算|不超过?|不要超过?|别超过?|最多|顶多|以内|控制在|只有|就带了|带了|总共|一共|一起)\\D{0,6}?${NUM}\\s*(?:元|块|￥)`),
    new RegExp(`${NUM}\\s*(?:元|块)\\s*(?:以内|之内|以下|左右|够不够|能吃|吃什么|怎么点|内)`),
    new RegExp(`[¥￥]\\s*(\\d+(?:\\.\\d+)?)\\s*(?:以内|之内|以下)`),
  ];
  for (const r of rx) {
    const m = r.exec(t);
    if (m) {
      const n = cn2num(m[1]);
      if (Number.isFinite(n) && n > 0 && n < 1000) return n;
    }
  }
  return null;
}

/** 数量：「两碗」「3 份」「来二个」 */
function qtyNear(text, idx) {
  const before = text.slice(Math.max(0, idx - 6), idx);
  const m = /(\d+|[一两二三四五六七八九十])\s*(?:碗|份|个|杯|勺|盘)?\s*$/.exec(before);
  if (m) {
    const n = cn2num(m[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 5) return n;
  }
  return 1;
}

/** 菜名别名：先长后短，「加一勺鱼籽」不会被当成「鱼籽炸酱面」 */
function aliasTable(menu) {
  const extra = {
    yuzi: ["鱼籽炸酱面", "鱼籽面", "鱼子面", "鱼籽拌面", "招牌面", "鱼籽"],
    classic: ["经典炸酱面", "经典面", "经典的", "普通炸酱面", "经典"],
    scallion: ["葱油拌面", "葱油面", "葱油"],
    egg: ["卤蛋", "鸡蛋", "卤鸡蛋", "蛋"],
    cucumber: ["拍黄瓜", "凉拌黄瓜", "黄瓜"],
    plum: ["酸梅汤", "酸梅"],
    roe: ["加一勺鱼籽", "加鱼籽", "多加鱼籽", "多一勺鱼籽", "鱼籽加料"],
    sauce: ["加一勺肉酱", "加肉酱", "多加肉酱", "多一勺肉酱", "肉酱加料"],
  };
  const rows = [];
  for (const m of menu) {
    const names = new Set([m.name, ...(extra[m.key] || [])]);
    for (const n of names) rows.push([n, m]);
  }
  return rows.sort((a, b) => b[0].length - a[0].length);
}

function mentioned(text, menu) {
  const hits = [];
  let rest = text;
  for (const [alias, m] of aliasTable(menu)) {
    let i = rest.indexOf(alias);
    while (i >= 0) {
      if (!hits.some((h) => h.item.id === m.id)) hits.push({ item: m, at: i, qty: qtyNear(text, i) });
      rest = rest.slice(0, i) + "□".repeat(alias.length) + rest.slice(i + alias.length);
      i = rest.indexOf(alias);
    }
  }
  return hits.sort((a, b) => a.at - b.at);
}

/** 口味要求 → 菜单里已有的选项文字（或写进备注） */
const OPTION_WORDS = [
  [/(?:不要|不放|别放|去掉?|免)\s*葱/, "不要葱"],
  [/(?:不要|不放|别放|去掉?|免)\s*黄瓜/, "不要黄瓜"],
  [/(?:少放?|少一点|淡一点)\s*酱|酱\s*少/, "少酱"],
  [/面\s*(?:硬一?点|硬些|筋道|有嚼劲)/, "面硬一点"],
  [/(?:少放?)\s*油|油\s*少/, "少油"],
  [/(?:不要|不放|别放)\s*蒜/, "不要蒜"],
  [/(?:不要|不放|别放|不吃)\s*辣|不辣/, "不要辣"],
  [/少冰/, "少冰"],
  [/去冰|不要冰|常温/, "去冰"],
];
const SOFT = /软一?点|软些|煮烂|烂一点|老人|老年|牙口|牙不好|咬不动|嚼不动|小孩|孩子/;

/* ---------- 共用 ---------- */
function liveMenu(shopId) {
  return col("menu")
    .all((m) => m.shopId === shopId)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

function cartView(cart, menu) {
  const byId = new Map(menu.map((m) => [m.id, m]));
  const lines = [];
  for (const l of Array.isArray(cart) ? cart.slice(0, 30) : []) {
    const m = byId.get(String(l.id));
    const qty = Math.max(0, Math.min(20, Math.floor(Number(l.qty) || 0)));
    if (!m || !qty) continue;
    lines.push({ id: m.id, name: m.name, price: m.price, qty, options: (l.options || []).filter((o) => m.options?.includes(o)), soldOut: m.soldOut, amount: money(m.price * qty) });
  }
  return { lines, total: money(lines.reduce((s, l) => s + l.amount, 0)), count: lines.reduce((s, l) => s + l.qty, 0) };
}

function card(m, qty = 1) {
  return { id: m.id, key: m.key, name: m.name, price: m.price, qty, unit: m.unit, desc: m.desc, img: m.img, options: [], amount: money(m.price * qty) };
}

/** 在预算内挑选：先满足一碗面（餐篮里没有面时），再用剩下的钱挑小吃 / 饮品 / 加料 */
function fitBudget(budget, cartTotal, menu, hasNoodle) {
  let left = money(budget - cartTotal);
  const picks = [];
  const live = menu.filter((m) => !m.soldOut);
  if (!hasNoodle) {
    const noodles = live.filter((m) => m.cat === "noodle").sort((a, b) => (b.tag === "招牌") - (a.tag === "招牌") || b.price - a.price);
    const n = noodles.find((m) => m.price <= left);
    if (!n) return { picks, left };
    picks.push(n);
    left = money(left - n.price);
  }
  // 配菜：在剩余预算内价格最接近的一样（优先小吃，其次饮品、加料）
  const rank = { snack: 0, drink: 1, extra: 2 };
  const sides = live.filter((m) => m.cat !== "noodle" && m.price <= left).sort((a, b) => b.price - a.price || (rank[a.cat] ?? 9) - (rank[b.cat] ?? 9));
  if (sides[0]) {
    picks.push(sides[0]);
    left = money(left - sides[0].price);
  }
  return { picks, left };
}

/* ---------- 规则版本 ---------- */
/**
 * @param {{ text:string, cart?:{id,qty,options}[], mode?:string, table?:string, shopId?:string, menu?:object[] }} input
 */
export function ruleChat(input) {
  const menu = input.menu || liveMenu(input.shopId || "txj");
  const text = String(input.text || "").trim();
  const t = text.replace(/\s+/g, "");
  const cart = cartView(input.cart, menu);
  const live = menu.filter((m) => !m.soldOut);
  const say = [];
  const items = [];
  const options = [];
  let remark = "";
  let mode = null;
  const add = (m, qty = 1) => !items.some((x) => x.id === m.id) && items.push(card(m, qty));
  const hasNoodleInCart = cart.lines.some((l) => menu.find((m) => m.id === l.id)?.cat === "noodle");

  // 就餐方式
  if (/打包|带走|外带|带回|自取/.test(t)) {
    mode = "pack";
    say.push("好的，改成打包，到店自取。");
  } else if (/堂食|在店里吃|店里吃|坐着吃/.test(t)) {
    mode = "dine";
    say.push("好的，在店里吃。");
  }

  // 口味要求：加到餐篮里支持该选项的菜；没有可用的菜就写进备注
  const wanted = OPTION_WORDS.filter(([rx]) => rx.test(t)).map(([, o]) => o);
  for (const o of wanted) {
    const targets = cart.lines.filter((l) => menu.find((m) => m.id === l.id)?.options?.includes(o));
    if (targets.length) targets.forEach((l) => options.push({ id: l.id, option: o }));
    else remark = remark ? remark + "，" + o : o;
  }
  if (wanted.length) {
    const names = [...new Set(options.map((x) => menu.find((m) => m.id === x.id)?.name))].filter(Boolean);
    say.push(names.length ? `好的，${names.join("、")}${wanted.join("、")}，已记下。` : `好的，「${wanted.join("、")}」已写进备注。`);
  }
  if (SOFT.test(t)) {
    remark = remark ? remark + "，面煮软一点" : "面煮软一点";
    const soft = live.find((m) => m.key === "scallion") || live.find((m) => m.cat === "noodle");
    say.push(`已备注「面煮软一点」。${soft ? `${soft.name}是细面，${fmt(soft.price)} 元。` : ""}`);
    if (soft) add(soft);
  }

  const budget = parseBudget(text);
  const mentions = mentioned(t, menu);
  const askNoodles = /拌面|几种面|什么面|哪些面|哪几种|有面|面有/.test(t);
  const askRecommend = /推荐|吃什么|吃啥|招牌|特色|第一次来|头一回|好吃|常点|热销|随便/.test(t);
  const askCheap = /便宜|实惠|省钱|划算|价格低/.test(t);
  const askDrink = /喝|饮品|饮料|汤|渴/.test(t) && !mentions.some((h) => h.item.cat !== "drink");
  const askSide = /小吃|配点|配个|搭配|配菜|加点|还要点|再来点|配什么|加什么/.test(t);
  const askPrice = /多少钱|几块|几元|价格|价钱|贵不贵/.test(t);
  const askCart = /我点了|点了什么|餐篮|一共多少|总共多少|多少钱了|算一下/.test(t) && !budget;
  const askMenu = /菜单|有什么|有啥|都有|卖什么/.test(t) && !askNoodles;

  if (budget) {
    const { picks } = fitBudget(budget, cart.total, menu, hasNoodleInCart);
    const sum = money(cart.total + picks.reduce((s, m) => s + m.price, 0));
    if (cart.total > budget) say.push(`餐篮已经 ${fmt(cart.total)} 元，超过 ${fmt(budget)} 元了，可以先减一样。`);
    else if (!picks.length) say.push(cart.total ? `已选 ${fmt(cart.total)} 元，再加就超过 ${fmt(budget)} 元了，这样刚好。` : `${fmt(budget)} 元不够一碗面，拌面 ${fmt(Math.min(...live.filter((m) => m.cat === "noodle").map((m) => m.price)))} 元起。`);
    else {
      picks.forEach((m) => add(m));
      const names = picks.map((m) => (m.cat === "noodle" ? "一碗" : "一" + (m.unit || "份")) + m.name).join("，再加");
      say.push(`${cart.total ? "加" : "来"}${names}，${sum === budget ? "刚好" : "一共"} ${fmt(sum)} 元${sum === budget ? "" : `，没超 ${fmt(budget)} 元`}。`);
    }
  } else if (askCart) {
    if (!cart.lines.length) say.push("餐篮还是空的，想吃面可以先看看鱼籽炸酱面。");
    else say.push(`已选：${cart.lines.map((l) => `${l.name}×${l.qty}`).join("，")}，一共 ${fmt(cart.total)} 元。`);
  } else if (mentions.length) {
    for (const h of mentions.slice(0, 3)) {
      const m = h.item;
      if (m.soldOut) say.push(`${m.name}今天已售罄。`);
      else {
        add(m, h.qty);
        say.push(askPrice ? `${m.name} ${fmt(m.price)} 元一${m.unit || "份"}。` : `${m.name}${h.qty > 1 ? h.qty + m.unit : ""}，${fmt(money(m.price * h.qty))} 元，点「加一个」放进餐篮。`);
      }
    }
    if (mentions.every((h) => h.item.soldOut)) {
      const alt = live.find((m) => m.cat === mentions[0].item.cat) || live.find((m) => m.tag === "招牌");
      if (alt) {
        add(alt);
        say.push(`可以看看${alt.name}，${fmt(alt.price)} 元。`);
      }
    }
  } else if (askNoodles) {
    const noodles = live.filter((m) => m.cat === "noodle");
    noodles.forEach((m) => add(m));
    const lead = noodles.find((m) => m.tag === "招牌");
    say.push(`今天有${noodles.length === 3 ? "三" : noodles.length}种${lead ? `，想试试${lead.name.replace("炸酱面", "")}吗？` : "：" + noodles.map((m) => `${m.name}${fmt(m.price)}元`).join("、") + "。"}`);
  } else if (askCheap) {
    const n = live.filter((m) => m.cat === "noodle").sort((a, b) => a.price - b.price)[0];
    if (n) {
      add(n);
      say.push(`价格实惠的是${n.name}，${fmt(n.price)} 元一${n.unit}。`);
    }
  } else if (askDrink) {
    const drinks = menu.filter((m) => m.cat === "drink");
    const ok = drinks.filter((m) => !m.soldOut);
    ok.forEach((m) => add(m));
    if (ok.length) say.push(`饮品有${ok.map((m) => `${m.name} ${fmt(m.price)} 元`).join("、")}。`);
    else say.push(`${drinks.map((m) => m.name).join("、") || "饮品"}今天已售罄，暂时没有别的饮品。`);
  } else if (askSide) {
    const sides = live.filter((m) => m.cat === "snack");
    sides.forEach((m) => add(m));
    say.push(sides.length ? `可以配${sides.map((m) => `${m.name} ${fmt(m.price)} 元`).join("，或")}。` : "小吃今天都卖完了。");
  } else if (askRecommend) {
    const lead = live.find((m) => m.tag === "招牌") || live.find((m) => m.hot && m.cat === "noodle");
    const egg = live.find((m) => m.key === "egg") || live.find((m) => m.cat === "snack");
    if (lead) add(lead);
    if (egg) add(egg);
    if (lead && egg) say.push(`店里常点${lead.name} ${fmt(lead.price)} 元，配个${egg.name} ${fmt(egg.price)} 元，一共 ${fmt(lead.price + egg.price)} 元。`);
    else if (lead) say.push(`店里常点${lead.name}，${fmt(lead.price)} 元。`);
  } else if (askMenu) {
    const parts = CATEGORIES.filter((c) => c.id !== "hot")
      .map((c) => [c.name, live.filter((m) => m.cat === c.id)])
      .filter(([, l]) => l.length)
      .map(([n, l]) => `${n}${l.length}样`);
    say.push(`今天有${parts.join("、")}。想吃面可以问「有哪几种拌面」。`);
  }

  if (!say.length) say.push("我可以介绍菜单、推荐搭配、按预算配餐。可以问：有哪几种拌面？一共不超 20 元吃什么？");

  const reply = cleanRedline(say.join("")).text;
  return { reply, items: items.slice(0, 4), options, remark: cleanRedline(remark).text, mode, budget, cartTotal: cart.total };
}

/* ---------- 模型版本 ---------- */
function systemPrompt(menu, cart, input) {
  const m = menu.map((x) => ({ id: x.id, name: x.name, cat: CAT[x.cat] || x.cat, price: x.price, unit: x.unit, desc: x.desc, options: x.options, tag: x.tag || undefined, soldOut: x.soldOut }));
  return [
    "你是「陶仙居鱼籽炸酱面」店里的点餐助手「小陶」，在顾客手机上帮忙点菜。顾客可能是老人：用口语短句，每次回复不超过 40 个字，不用表情符号。",
    "只能介绍和推荐下面菜单里 soldOut 为 false 的菜品；价格、份量以菜单为准，不编造菜品、价格、优惠、用料、产地或做法。顾客问到售罄的菜，直接说今天已售罄。",
    "不得使用「最正宗」「第一」「最好吃」「最便宜」「唯一」等极限词，不说任何功效（如养胃、开胃、消暑、健康）。",
    "你不能替顾客下单或付款，只给建议：items 是建议卡片，顾客点「加一个」才会放进餐篮。",
    "顾客给了预算时：items 的金额加上餐篮里已有的金额不能超过预算，回复里说出合计。",
    "顾客说口味要求（如不要葱）时：如果餐篮里的菜有对应选项，就放进 options；没有就写进 remark（10 个字以内）。",
    "顾客说打包就把 mode 设为 \"pack\"，说堂食设为 \"dine\"，否则为 null。",
    '只输出 JSON：{"reply":"给顾客的话","items":[{"id":"菜单里的 id","qty":1}],"options":[{"id":"餐篮里的菜品 id","option":"菜单选项原文"}],"remark":"","mode":null}',
    "实时菜单：" + JSON.stringify(m),
    `餐篮：${cart.lines.length ? JSON.stringify(cart.lines.map((l) => ({ id: l.id, name: l.name, qty: l.qty, price: l.price, options: l.options }))) : "空"}；餐篮合计 ${fmt(cart.total)} 元。`,
    `就餐方式：${input.mode === "pack" ? "打包自取" : "堂食" + (input.table ? " " + input.table + " 桌" : "")}。`,
  ].join("\n");
}

/** 模型输出 → 校验后的结果；不合格返回 null（调用方改用规则版本） */
export function validateAi(data, { menu, cart, text }) {
  if (!data || typeof data !== "object" || typeof data.reply !== "string" || !data.reply.trim()) return { bad: "模型返回缺少回复" };
  const byId = new Map(menu.map((m) => [m.id, m]));
  const notes = [];
  let items = [];
  for (const it of Array.isArray(data.items) ? data.items.slice(0, 6) : []) {
    const m = byId.get(String(it?.id));
    if (!m) continue;
    if (m.soldOut) {
      notes.push(`${m.name}已售罄，未列出`);
      continue;
    }
    const qty = Math.max(1, Math.min(5, Math.floor(Number(it.qty) || 1)));
    if (!items.some((x) => x.id === m.id)) items.push(card(m, qty));
  }
  const budget = parseBudget(text);
  if (budget) {
    // 预算由代码检查：超出就从贵的开始去掉
    while (items.length && cart.total + items.reduce((s, x) => s + x.amount, 0) > budget) {
      const max = items.reduce((a, b) => (b.amount > a.amount ? b : a));
      items = items.filter((x) => x !== max);
      notes.push(`${max.name}会超出预算，已去掉`);
    }
  }
  const options = [];
  for (const o of Array.isArray(data.options) ? data.options.slice(0, 8) : []) {
    const m = byId.get(String(o?.id));
    const opt = String(o?.option || "");
    if (m && m.options?.includes(opt) && cart.lines.some((l) => l.id === m.id)) options.push({ id: m.id, option: opt });
  }
  // 回复里的金额只能是菜单价、餐篮合计、建议合计或顾客的预算
  const allowed = new Set([...menu.map((m) => m.price), cart.total, budget, items.reduce((s, x) => s + x.amount, 0), money(cart.total + items.reduce((s, x) => s + x.amount, 0)), ...items.map((x) => x.amount)].filter((x) => x != null).map(Number));
  const amounts = [...data.reply.matchAll(/[¥￥]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|块)/g)].map((m) => Number(m[1] || m[2]));
  const wrong = amounts.filter((a) => !allowed.has(a));
  if (wrong.length) return { bad: `模型回复里的金额 ${wrong.join("、")} 元与菜单或合计不一致` };
  const r = cleanRedline(data.reply.trim().slice(0, 120));
  const rm = cleanRedline(String(data.remark || "").slice(0, 20));
  return {
    reply: r.text,
    items: items.slice(0, 4),
    options,
    remark: rm.text,
    mode: data.mode === "pack" || data.mode === "dine" ? data.mode : null,
    budget,
    cartTotal: cart.total,
    redline: [...r.hits, ...rm.hits].map((h) => h.word),
    notes,
  };
}

export default {
  "order.chat": {
    async run(input, ctx) {
      const shopId = String(input.shopId || "txj");
      const text = String(input.text || "").trim().slice(0, 200);
      if (!text) ctx.fail("请说一句话或打字。");
      const menu = liveMenu(shopId);
      if (!menu.length) ctx.fail("这家店还没有菜单。");
      const cart = cartView(input.cart, menu);
      const history = (Array.isArray(input.history) ? input.history : [])
        .slice(-8)
        .filter((m) => m && typeof m.text === "string")
        .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text.slice(0, 300) }));
      const started = Date.now();
      let error = null;
      try {
        const r = await ctx.chat({ system: systemPrompt(menu, cart, input), messages: history, user: text, json: true, maxTokens: 1200, temperature: 0.3, timeoutMs: 25000 });
        const v = validateAi(r.data, { menu, cart, text });
        if (!v.bad) return { ...v, source: "ai", model: r.model, ms: r.ms };
        error = { code: "checked", message: v.bad + "，已改用规则版本" };
      } catch (e) {
        if (e?.code === "aborted") throw e;
        error = { code: e?.code || "upstream", message: e?.message || "模型暂不可用" };
      }
      const rule = ruleChat({ ...input, text, menu });
      return { ...rule, source: "rule", error, ms: Date.now() - started };
    },
  },
};
