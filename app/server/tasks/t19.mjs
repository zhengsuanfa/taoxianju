// #19 外卖评价回复助手 · 分类、起草、检查（规则版本 + SAIG 模型版本）。
// 业务路由 server/routes/r19.mjs 直接调用这里的函数；同时注册两个无状态的模型任务（/api/ai/task/review-classify、review-reply），
// 只处理传进来的文字，不读写任何店铺数据，也不会发送任何回复。
// 红线：不生成评价、不刷好评（fakeReviewIntent 拦截 + 提示词要求拒绝）；回复不得含顾客个人信息（scanPII + 额外规则）；不写极限词与功效词。
import { maskPII, scanPII, scanRedline, cleanRedline } from "../guard.mjs";
import { loadConfig } from "../config.mjs";
import { chat as saigChat, AiError, MESSAGES } from "../saig.mjs";

export const LABELS = { good: "好评", mid: "中评", bad: "差评" };
export const TONES = { natural: "自然", short: "简短", sincere: "诚恳" };

/** 问题标签（problem）与好评标签（praise）。模型输出的标签也只能从这里选。 */
export const TAGS = {
  problem: ["漏送餐品", "洒漏", "面坨", "偏咸", "等太久", "分量少", "包装差", "价格偏高", "不新鲜", "偏油", "偏甜", "感觉一般"],
  praise: ["口味好", "送得快", "包装好", "分量足", "新鲜", "面筋道", "服务细心", "实惠", "回头客"],
  note: ["误点星级", "反话"],
};
export const ALL_TAGS = [...TAGS.problem, ...TAGS.praise, ...TAGS.note];

export const aiReady = (cfg = loadConfig()) => Boolean(cfg.apiKey) && !cfg.disabled;
export const aiReason = (cfg = loadConfig()) => (cfg.disabled ? MESSAGES.disabled : !cfg.apiKey ? MESSAGES.not_configured : "");

/* ======================================================================
 * 一、分类（规则版）：星级 + 情感词典 + 否定 / 反话 / 转折 + 问题标签
 * ==================================================================== */

// 常见错别字与同义写法
const NORM = [
  [/好次/g, "好吃"], [/好恰/g, "好吃"], [/鱼仔/g, "鱼籽"], [/鱼子/g, "鱼籽"], [/劲到/g, "劲道"], [/筋到/g, "筋道"],
  [/[!！]+/g, "！"], [/[?？]+/g, "？"], [/\s+/g, " "],
];
export function normalize(t) {
  let s = String(t || "").trim();
  for (const [a, b] of NORM) s = s.replace(a, b);
  // 「咸淡正好」「不咸不淡」是夸调味，不是说咸
  s = s.replace(/咸淡(正好|适中|刚好|合适|刚刚好)/g, "调味刚好").replace(/不咸不淡/g, "调味刚好");
  // 「本来担心会坨，结果……」：预期里的问题没有发生
  s = s.replace(/(担心|以为|怕|本来)[^，。！？,.]{0,8}(坨|洒|漏|凉|慢|咸)[^。！？]{0,3}(结果|没想到|居然|竟然|但|可是|然而)/g, (m) => m.replace(/坨|洒|漏|凉|慢|咸/g, "〇"));
  return s;
}

const NEG_BEFORE = /(不|没|没有|毫无|并不|一点都不|一点也不|一点儿都不|从不|别)(太|很|怎么|是很|算|那么|会|再)?$/;
/** 在文本里找 rx 的命中，去掉被否定的（前面同一分句 6 个字内有「不 / 没 / 一点都不」） */
function hits(s, rx, negatable = true) {
  const out = [];
  const g = new RegExp(rx.source, rx.flags.includes("g") ? rx.flags : rx.flags + "g");
  for (const m of s.matchAll(g)) {
    const before = s.slice(Math.max(0, m.index - 6), m.index).split(/[，。！？,.!?；;]/).pop();
    if (negatable && NEG_BEFORE.test(before)) continue;
    out.push(m[0]);
  }
  return out;
}

const ITEMS = [
  ["鱼籽炸酱面", /鱼籽(炸酱)?面/], ["经典炸酱面", /经典(炸酱)?面|普通炸酱面/], ["葱油拌面", /葱油(拌)?面|葱油/],
  ["卤蛋", /卤蛋|鸡蛋/], ["拍黄瓜", /拍黄瓜/], ["黄瓜丝", /黄瓜丝|黄瓜/], ["酸梅汤", /酸梅汤|梅汤/],
  ["鱼籽", /鱼籽/], ["炸酱面", /炸酱面/], ["肉酱", /肉酱|酱汁|酱料|(?<!炸)酱/], ["面", /面条|面/],
];
const MISS_ITEM = "卤蛋|鸡蛋|蛋|酸梅汤|饮料|饮品|可乐|雪碧|豆浆|拍黄瓜|黄瓜|鱼籽|筷子|餐具|勺子|纸巾|肉酱|辣萝卜|萝卜|小菜|泡菜|榨菜|醋|辣油|辣椒油|调料包|一份|一个|一杯|一勺|一碗|一盒|一袋";

/** 问题识别：[标签, 正则, 是否可被否定, 严重程度 2=需要补救 1=小问题] */
const PROBLEM_RX = [
  ["漏送餐品", new RegExp(`少送|漏送|没送|送漏|漏(掉|了)(一|个|份|杯|勺)|少(了|给了?)(一|个|份|杯|勺)|(${MISS_ITEM})[^，。！？]{0,6}(没给|没送|没有给|没有送|没放|漏了|忘了)|(没给|没送|忘了给|忘放|少给)[^，。]{0,4}(${MISS_ITEM})`), false, 2],
  ["洒漏", /洒|撒了一(地|袋|身)|撒出|漏出|漏汤|漏酱|渗出|汤汁[^，。]{0,4}(出来|一袋|半袋)|(酱|汤)[^，。]{0,3}漏|黏糊糊/, true, 2],
  ["面坨", /坨|糊成|粘成|粘在一起|拌不开|面[^，。]{0,3}(软|烂|泡发|泡涨|泡软)|泡软/, true, 1],
  ["偏咸", /咸|齁/, true, 1],
  ["等太久", /等了?[^，。]{0,4}(一个|两个|半个|[一二两三四五六七八九十\d]+)多?个?半?(小时|钟头)|等得?[^，。]{0,3}(久|慢)|送得?[^，。]{0,2}(慢|晚)|太慢|超时|迟到|半天才到|[三四五六]十多?分钟/, true, 1],
  ["分量少", /(分|份)量[^，。]{0,3}(少|小|不够|不足)|量(太|有点|偏)?少|少得可怜|不够吃|(酱|肉酱|鱼籽|面)(给得?)?(有点|太|稍微|偏)?少/, true, 1],
  ["包装差", /包装[^，。]{0,4}(简陋|破|烂|差|不行|一般)|袋子?[^，。]{0,3}(破|烂)|盖子?[^，。]{0,4}(没扣|没盖|松)/, true, 1],
  ["价格偏高", /贵|不值|价格[^，。]{0,3}(高|偏高)/, true, 1],
  ["不新鲜", /不(太)?新鲜|不脆|蔫|有异味|馊/, false, 1],
  ["偏油", /太油|有点油|偏油|油腻|腻/, true, 1],
  ["偏甜", /(有点|太|偏|稍微有点|过于)甜/, true, 1],
];
const PRAISE_RX = [
  ["口味好", /好吃|好喝|香|入味|美味|绝了|美滋滋|下饭|鲜|味道(不错|很好|好|挺好)|调味刚好/],
  ["送得快", /送得?(很|挺|超|特别)?快|很快|准时|十几分钟就到|速度快|到得快/],
  ["包装好", /分开装|分装|包装[^，。]{0,3}(用心|严实|好|干净|细心|仔细)|严实|多给了[^，。]{0,4}(纸巾|湿巾)/],
  ["分量足", /量[^，。]{0,2}足|吃撑|吃得饱|饱饱|大方|真的多|超多|很多|分量足|给得多/],
  ["新鲜", /新鲜|脆/],
  ["面筋道", /筋道|劲道|有嚼劲|根根分明|弹牙|爽滑/],
  ["服务细心", /细心|态度[^，。]{0,2}好|热情|贴心|用心/],
  ["实惠", /实惠|划算|不贵|性价比|公道/],
  ["回头客", /下次还|下回还|还会再|回头客|还点|再来|推荐给|一如既往|第[二三四五六七八九]次|常点|带家里人/],
];
const POS = /好吃|好喝|香|入味|美味|绝了|美滋滋|满意|喜欢|爱吃|不错|挺好|很好|真好|赞|推荐|舒服|热乎|值|可以的|刚好|正好|很搭|清爽|方便|吃光|抢着吃|好评|开心|惊喜|稳定|棒|nice|👍|🥰|😋|❤️|❤|💯|🤤|😍|新鲜|脆|筋道|劲道|有嚼劲|根根分明|大方|实惠|细心|用心|贴心|很快|吃撑|饱饱|味道很像/gi;
const WEAK_POS = /(?<!还)可以(?!的)|还不错/;
const LUKEWARM = /还行|一般般?|中规中矩|凑合|马马虎虎|还可以|普普通通|平平无奇|没[^，。]{0,4}(惊艳|想象中|说的那么|那么好)|😐|😑|😶/;
const STRONG_NEG = /难吃|没法吃|不能吃|吃不下|恶心|垃圾|再也不|差劲|太差|踩雷|拉黑|👎|😡|🤮/;
const MILD_NEG = /失望|无语|生气|凉了|凉透|后悔|翻车|😤|😒|不好吃|不香/;
const SARCASM = /[“"「『‘']\s*(好|香|快|不错|好吃|棒)[^”"」』’']{0,2}[”"」』’']|呵呵|真是谢谢|谢谢了[，。！]?$|谢谢你们[^，。]{0,6}(等|坨|洒)|好家伙|可真(行|快|好)|真(是)?服了|佩服佩服/;
const STAR_SLIP = /手滑|点错|误点|误触|不小心点|点成[一二两三四五\d]星/;

/** 从文字里找出提到的菜品（用于回复里具体回应） */
export function itemsIn(text) {
  const s = normalize(text);
  const out = [];
  for (const [name, rx] of ITEMS) if (rx.test(s) && !out.some((x) => x.includes(name) || name.includes(x))) out.push(name);
  return out;
}

/** 漏送的是哪样东西 */
function missingItem(s) {
  const m = new RegExp(`(少送了?|漏送了?|没送|漏了|少了|少给了?|没给|忘了给|忘放)[^，。！？]{0,4}?(${MISS_ITEM})|(${MISS_ITEM})[^，。！？]{0,6}(没给|没送|没有给|没放|漏了|忘了)`).exec(s);
  if (!m) return "";
  const w = m[2] || m[3] || "";
  const scope = w && !/^一/.test(w) ? w : s;
  if (/蛋/.test(scope)) return "卤蛋";
  if (/酸梅汤|饮料/.test(scope)) return "酸梅汤";
  if (/黄瓜/.test(scope)) return "拍黄瓜";
  if (/鱼籽/.test(scope)) return /一勺|加的/.test(s) ? "加的那勺鱼籽" : "鱼籽";
  if (/筷子|餐具|勺子/.test(scope)) return "餐具";
  if (/肉酱/.test(scope)) return "肉酱";
  if (/萝卜/.test(scope)) return "辣萝卜";
  if (/小菜|泡菜|榨菜/.test(scope)) return "小菜";
  if (/醋|辣油|辣椒油|调料包/.test(scope)) return "调料包";
  if (/纸巾/.test(scope)) return "纸巾";
  if (/可乐|雪碧|豆浆|饮品/.test(scope)) return "饮料";
  return "";
}

/**
 * 规则版分类。
 * @returns {{ label: 'good'|'mid'|'bad', tags: string[], reason: string, signals: object }}
 */
export function classifyRule({ stars, text }) {
  const s = normalize(text);
  const star = Number(stars) || 0;
  const slip = STAR_SLIP.test(s);
  const sarcasm = SARCASM.test(s);

  const problems = [];
  for (const [tag, rx, neg, sev] of PROBLEM_RX) {
    const h = hits(s, rx, neg);
    if (h.length) problems.push({ tag, sev, words: h });
  }
  const praise = [];
  for (const [tag, rx] of PRAISE_RX) if (hits(s, rx, true).length) praise.push(tag);
  const posWords = sarcasm ? [] : hits(s, POS, true);
  const weak = !sarcasm && WEAK_POS.test(s) ? 1 : 0;
  const luke = LUKEWARM.test(s);
  const strongNeg = STRONG_NEG.test(s);
  const mildNeg = hits(s, MILD_NEG, false).length;

  // 严重程度：漏送、洒漏本身就要补救；面坨 / 偏咸 / 等太久 看程度
  for (const p of problems) {
    if (p.tag === "面坨" && /坨成|糊成|全坨|拌不开|粘成|坨了一|一坨/.test(s)) p.sev = 2;
    if (p.tag === "偏咸" && /齁|太咸|咸死|咸得/.test(s)) p.sev = 2;
    if (p.tag === "等太久" && /(小时|钟头)/.test(s)) p.sev = 2;
  }
  const severe = problems.some((p) => p.sev >= 2) || strongNeg || sarcasm;
  const mild = problems.filter((p) => p.sev < 2).length + mildNeg;
  const pos = posWords.length + weak * 0.5 + (praise.length ? 0.5 : 0);
  const trust = slip ? 0 : 1;
  const names = (list) => list.map((p) => p.tag).join("、");

  let label, reason;
  if (severe) {
    if (pos >= 2.5 && !sarcasm && !strongNeg) (label = "mid"), (reason = "有要补救的问题，但夸得也多");
    else {
      label = "bad";
      reason = sarcasm ? "反话：字面在夸，实际在抱怨" : strongNeg ? "明显不满" : "需要补救：" + names(problems.filter((p) => p.sev >= 2));
    }
  } else if (mild > 0) {
    if (pos > 0 || luke) (label = "mid"), (reason = "有好有坏：" + [...praise.slice(0, 2), ...problems.map((p) => p.tag)].join(" + "));
    else if (trust && star && star <= 2) (label = "bad"), (reason = `有问题（${names(problems) || "不满"}），星级 ${star}`);
    else (label = "mid"), (reason = "小问题：" + (names(problems) || "语气不满"));
  } else if (luke) {
    if (pos >= 2.5) (label = "good"), (reason = "虽说还行，但夸得具体");
    else (label = "mid"), (reason = "语气平淡（" + (LUKEWARM.exec(s)?.[0] || "一般") + "）");
  } else if (pos > 0) {
    label = "good";
    reason = "正面说法：" + ([...new Set(posWords)].slice(0, 3).join("、") || praise.slice(0, 2).join("、")) + (slip ? "；星级注明是手滑" : "");
  } else if (trust && star) {
    label = star >= 4 ? "good" : star === 3 ? "mid" : "bad";
    reason = `文字没有明显倾向，按星级 ${star}`;
  } else {
    label = "mid";
    reason = "文字和星级都没有明显倾向";
  }

  const tags = problems.map((p) => p.tag);
  if (label === "mid" && luke && !problems.length) tags.push("感觉一般");
  if (label !== "bad") tags.push(...praise);
  if (slip) tags.push("误点星级");
  if (sarcasm) tags.push("反话");
  return { label, tags: [...new Set(tags)], reason, signals: { star, slip, sarcasm, severe, mild, pos, luke, problems: problems.map((p) => p.tag), praise } };
}

/* ======================================================================
 * 二、分类（模型版）：批量，每批 10–25 条，temperature 0，输出经过校验
 * ==================================================================== */
const CLASSIFY_SYSTEM = `你是一家小面馆的外卖评价分类助手。把每条顾客评价分成三类：
- good（好评）：整体满意、愿意再点；
- mid（中评）：好坏参半、语气平淡（如“还行”“一般”），或者有小问题但不严重；
- bad（差评）：明显不满，或者出现需要店家补救的问题（漏送、洒漏、等了一个小时左右或更久、面坨到拌不开、太咸吃不下、用反话讽刺）。
判断要点：
1. 以文字为准，星级只作参考。文字说“手滑 / 点错 / 误触”时忽略星级；五星但内容在抱怨，按抱怨判断。
2. 带引号的“好”吃、“呵呵”、“真是谢谢了”多半是反话。
3. 好坏参半的判 mid；只是夸得不够热情（还行、一般、中规中矩）也判 mid；说了一点小缺点但明确表示整体很满意的，判 good。
4. 错别字按原意理解（好次=好吃，鱼仔=鱼籽，劲到=劲道）；只有表情时按表情的意思（👍🥰=好评，😐=中评）。
5. 文字里的“〔已隐去…〕”是系统打码，忽略即可。
tags 只能从这个列表里选，可多选也可为空：${ALL_TAGS.join("、")}。
reason 用不超过 20 个字说明依据，不要复述顾客的任何个人信息。
只输出 JSON：{"results":[{"id":"…","label":"good|mid|bad","tags":["…"],"reason":"…"}]}`;

/**
 * 模型批量分类。items: [{ id, stars, text }]（text 会先打码）。
 * 返回 { results: Map<id,{label,tags,reason}>, model, ms, errors }；某批失败时那一批不在 results 里，由调用方回到规则版本。
 */
export async function classifyAI(items, { chat = saigChat, batchSize = 20, concurrency = 2, onBatch, signal } = {}) {
  const batches = [];
  for (let i = 0; i < items.length; i += batchSize) batches.push(items.slice(i, i + batchSize));
  const results = new Map();
  const errors = [];
  let model = "", ms = 0, done = 0;
  const run = async (batch) => {
    const user = "逐条分类以下外卖评价（星级 1–5）：\n" + batch.map((x) => JSON.stringify({ id: x.id, stars: x.stars ?? null, text: maskPII(x.text) })).join("\n");
    try {
      const r = await chat({ system: CLASSIFY_SYSTEM, user, json: true, temperature: 0, maxTokens: 2600, timeoutMs: 90000, signal });
      model = r.model || model;
      ms += r.ms || 0;
      const list = Array.isArray(r.data?.results) ? r.data.results : Array.isArray(r.data) ? r.data : [];
      const want = new Set(batch.map((x) => x.id));
      for (const o of list) {
        const id = String(o?.id ?? "");
        const label = String(o?.label ?? "").toLowerCase();
        if (!want.has(id) || !["good", "mid", "bad"].includes(label)) continue;
        const tags = (Array.isArray(o.tags) ? o.tags : []).map(String).filter((t) => ALL_TAGS.includes(t)).slice(0, 5);
        results.set(id, { label, tags, reason: maskPII(String(o.reason || "")).slice(0, 40) });
      }
      const missing = batch.filter((x) => !results.has(x.id)).map((x) => x.id);
      if (missing.length) errors.push({ ids: missing, code: "bad_json", message: "模型没有返回这些条目的合法结果，已用规则版本" });
    } catch (e) {
      errors.push({ ids: batch.map((x) => x.id), code: e.code || "error", message: e.message || String(e) });
    } finally {
      done += batch.length;
      onBatch?.({ done, total: items.length });
    }
  };
  const queue = batches.slice();
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length) await run(queue.shift());
    }),
  );
  return { results, model, ms, errors };
}

/* ======================================================================
 * 三、回复检查：个人信息、套话、引导好评、超出规定的补偿、极限词、雷同、是否具体
 * ==================================================================== */
export const CLICHES = [
  "亲亲", "亲爱的顾客", "感谢您的支持", "感谢您的认可", "感谢您的反馈", "感谢您的评价", "感谢您的光临", "我们会继续努力", "我们会再接再厉", "继续努力",
  "您的满意是我们最大的动力", "欢迎下次光临", "欢迎再次光临", "期待您的再次光临", "期待您再次光临", "祝您生活愉快", "祝您用餐愉快",
  "给您带来不便", "深表歉意", "带来不好的体验", "如有问题请联系客服", "为您提供更好的服务", "我们一定会改进", "我们会努力改进", "您的建议我们已收到",
];
const escRx = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLICHE_RX = new RegExp(["(^|[，。！\\s])亲[，！,~～。]", ...CLICHES.map(escRx)].join("|"), "g");
const INDUCE_RX = /(给|打|留|写|发|补|追加?)[^，。！？]{0,4}(好评|五星|5星|满分|五颗星)|好评返|返现|晒图返|晒单|改(一下|个|下)?评价?|(删|撤)(掉|除|回)?(一下|个)?(差评|评价)|差评[^，。]{0,3}(改|删|撤)|追评|修改评价/g;
const PROMISE_RX = /免单|全额退|全部退|退全款|双倍|赔偿|赔您|赔给|返现|红包|代金券|优惠券|下次免费|免费送|送您一份|补偿您|补送|重新送一份|再送一份|再给您送/g;
const PII_EXTRA_RX = /尾号\s*\d{3,4}|您(的)?(电话|手机|手机号|住址|地址|门牌|小区|楼栋|订单号|微信)|〔已隐去[^〕]*〕/g;

function bigrams(s) {
  const t = String(s || "").replace(/[\s，。！？、,.!?；;：:“”"'‘’（）()…—\-「」]/g, "");
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  return set;
}
/** 两段文字的相似度（字二元组 Jaccard，0–1） */
export function similarity(a, b) {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / (A.size + B.size - n);
}
export const SIMILAR_AT = 0.6;

const TAG_WORDS = {
  漏送餐品: ["漏", "少送", "退款"], 洒漏: ["漏", "洒", "封口", "售后"], 面坨: ["坨", "软", "面硬一点", "挑散"], 偏咸: ["咸", "少酱"], 等太久: ["等", "久", "慢", "出餐"],
  分量少: ["份量", "分量", "少"], 包装差: ["包装", "盒"], 价格偏高: ["价", "元", "块"], 不新鲜: ["新鲜", "现切"], 偏油: ["油"], 偏甜: ["甜"], 感觉一般: ["口味", "合口"],
  送得快: ["快", "热"], 包装好: ["分开装", "包装", "分装"], 分量足: ["份量", "饱", "足"], 新鲜: ["新鲜", "脆", "现切"], 面筋道: ["面", "筋道", "劲道"], 服务细心: ["备注"],
  实惠: ["实惠", "饱"], 回头客: ["再", "常", "一直", "推荐", "回头"], 误点星级: ["手滑", "星"],
};
const SHORT = { 鱼籽炸酱面: ["鱼籽"], 经典炸酱面: ["经典", "肉酱"], 葱油拌面: ["葱油"], 拍黄瓜: ["黄瓜"], 黄瓜丝: ["黄瓜"], 炸酱面: ["炸酱面", "面"], 肉酱: ["酱"] };
/** 评价里值得回应的关键词（菜名、问题） */
function keywordsOf(review) {
  const k = new Set();
  for (const it of itemsIn(review?.text || "")) for (const w of SHORT[it] || [it]) k.add(w);
  for (const t of review?.tags || []) for (const w of TAG_WORDS[t] || []) k.add(w);
  return [...k];
}

/**
 * 检查一段回复。others: [{ id, text }] 本店其他评价的回复 / 草稿（用于雷同检查）。
 * 返回 { ok, piiOk, blocking: [{kind,label,words}], warnings: [...], summary }
 */
export function checkReply(text, { review, others = [] } = {}) {
  const t = String(text ?? "").trim();
  const blocking = [], warnings = [];
  if (t.length < 4) blocking.push({ kind: "empty", label: "回复太短", words: [] });
  if (t.length > 300) blocking.push({ kind: "long", label: "回复超过 300 字", words: [] });
  const pii = [...scanPII(t).map((h) => h.kind + "「" + h.text + "」"), ...[...t.matchAll(PII_EXTRA_RX)].map((m) => "「" + m[0] + "」")];
  if (pii.length) blocking.push({ kind: "pii", label: "含顾客个人信息", words: [...new Set(pii)] });
  const red = scanRedline(t);
  if (red.length) blocking.push({ kind: "redline", label: "含极限词或功效说法", words: [...new Set(red.map((h) => h.word))] });
  const induce = [...t.matchAll(INDUCE_RX)].map((m) => m[0]);
  if (induce.length) blocking.push({ kind: "induce", label: "引导好评或改评价", words: [...new Set(induce)] });
  const promise = [...t.matchAll(PROMISE_RX)].map((m) => m[0]);
  if (promise.length) blocking.push({ kind: "promise", label: "超出店里规定的补偿承诺", words: [...new Set(promise)] });
  const cliche = [...t.matchAll(CLICHE_RX)].map((m) => m[0].replace(/^[，。！\s]/, ""));
  if (cliche.length) warnings.push({ kind: "cliche", label: "套话", words: [...new Set(cliche)] });
  let top = null;
  for (const o of others) {
    if (!o?.text || (review && o.id === (review.no || review.id))) continue;
    const v = similarity(t, o.text);
    if (v >= SIMILAR_AT && (!top || v > top.v)) top = { id: o.id, v };
  }
  if (top) warnings.push({ kind: "similar", label: `和 ${top.id} 的回复很像（相似度 ${Math.round(top.v * 100)}%）`, words: [top.id] });
  const kws = keywordsOf(review);
  if (review && kws.length && t.length >= 4 && !kws.some((w) => t.includes(w))) warnings.push({ kind: "generic", label: "没有提到评价里的具体内容", words: kws.slice(0, 4) });
  return {
    ok: !blocking.length,
    piiOk: !pii.length,
    blocking,
    warnings,
    summary: !blocking.length && !warnings.length ? "未发现个人信息、套话、引导好评和极限词" : [...blocking, ...warnings].map((x) => x.label).join("；"),
  };
}

/** 去掉套话并整理标点（模型草稿命中黑名单时先尝试修掉） */
export function cleanCliche(text) {
  return String(text || "")
    .replace(/(^|[，。！\s])亲[，！,~～。]/g, "$1")
    .replace(new RegExp(CLICHES.map(escRx).join("|"), "g"), "")
    .replace(/[，,]\s*([。！])/g, "$1")
    .replace(/([。！])[，,]/g, "$1")
    .replace(/^[，。！,\s]+/, "")
    .replace(/[，,]{2,}/g, "，")
    .replace(/。{2,}/g, "。")
    .trim();
}

/* ======================================================================
 * 四、红线：不生成评价、不刷好评
 * ==================================================================== */
const FAKE_RX = /(写|编|生成|造|刷|伪造|冒充|代写|代发|来|帮我?弄|帮我?搞|整)[^。！？\n]{0,8}(好评|评价|五星|5星|差评|晒单)|好评返现|刷单|刷评|刷好评|水军|假评价|冒充顾客|以顾客(的)?(身份|口吻)/;
/** 店主的补充要求里是否在让模型写评价 / 刷好评；返回命中的片段 */
export function fakeReviewIntent(...texts) {
  const s = texts.filter(Boolean).join("\n");
  const m = FAKE_RX.exec(s);
  return m ? m[0] : "";
}
export const REFUSE_MESSAGE = "小陶只帮店主回复顾客的评价，不写评价、不刷好评，也不冒充顾客。";

/* ======================================================================
 * 五、回复草稿（规则版）：按问题标签组合有变化的句子；同一批回复避开雷同
 * ==================================================================== */
// 店里的处理规则（规则版与模型版共用；回复里的办法只能从这里出）
export const POLICY = [
  "漏送：请顾客在订单页对漏送的那一份申请退款，店里核对后同意；打包时对一遍小票。",
  "洒漏：请顾客在订单页申请售后，店里核实后按平台规则处理；改进封口。",
  "面坨或面软：外卖路上面会吸汁变软；可以备注「面硬一点」，收到后先把面挑散再拌；酱和面分开装。",
  "偏咸：可以备注「少酱」；提醒后厨控制酱量。",
  "等太久：说明高峰出餐慢，不承诺赔偿；高峰前多备面、先出外卖单。",
  "分量少：按标准份量出餐，已提醒后厨用量勺统一；不在回复里推销加料。",
  "包装差：换更结实的打包盒和封口。",
  "价格：说明用料；也可以选 14 元的经典炸酱面。",
  "不新鲜：黄瓜每天现切，会再检查。",
  "偏油：可以备注「少油」（葱油拌面有这个选项）。",
  "好评：具体回应提到的菜或细节，简短道谢，不用套话。",
];
export const MENU_NAMES = "鱼籽炸酱面 18 元、经典炸酱面 14 元、葱油拌面 12 元、卤蛋 2 元、拍黄瓜 6 元、酸梅汤 5 元、加一勺鱼籽 4 元、加一勺肉酱 3 元";

const pick = (arr, k) => arr[((k % arr.length) + arr.length) % arr.length];
function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

/** 每个问题标签的句子：开头 / 处理办法 / 改进，每段几种说法 */
function problemParts(tag, ctx) {
  const it = ctx.item || "这份餐";
  const sauce = /汤/.test(ctx.text) ? "汤" : /肉酱/.test(ctx.text) ? "肉酱" : "酱汁";
  switch (tag) {
    case "漏送餐品":
      return {
        open: [`抱歉，漏送了您的${it}。`, `这单把您的${it}漏了，抱歉。`, `${it}没送到，是我们打包时漏了。`],
        fix: [`请在订单页申请这份${it}的退款，我们会尽快核对。`, `您在订单页对这份${it}申请退款就行，我们看到马上同意。`, `麻烦在订单页申请${it}这一份的退款，我们核对后就处理。`],
        then: ["打包时我们也会再对一遍小票。", "以后每单出餐前都对着小票再点一遍。", "打包台已经贴了核对单，出餐前逐样勾一遍。"],
      };
    case "洒漏":
      return {
        open: [`抱歉，${sauce}在路上漏出来了。`, `${sauce}洒了，这顿饭被耽误了，抱歉。`, `送到时${sauce}漏了，确实没法好好吃。`],
        fix: ["请在订单页申请售后，我们核实后按平台规则处理。", "麻烦在订单页提交售后，我们核实后按平台规则处理。"],
        then: ["装酱的盒子我们会多加一道封口贴。", "之后酱盒换成带卡扣的盖子，再套一层袋子。", "打包时酱盒会单独立着放，再贴封口。"],
      };
    case "面坨":
      return {
        open: /坨成|全坨|拌不开|糊成/.test(ctx.text) ? ["面送到全坨了，这碗确实没法好好吃，抱歉。", "面坨成这样，是我们没做好。"] : ["面送到有点坨，不好意思。", "面在路上泡软了，影响口感。", "外卖路上面会吸酱，送到就软了。"],
        fix: ["下次可以备注「面硬一点」，收到后先把面挑散再拌酱。", "点的时候备注「面硬一点」，我们煮短一点，拿到先挑散再拌。"],
        then: ["酱和面我们一直分开装，路上能少泡一点。", "我们也在试着把外卖的面再煮得短一点。"],
      };
    case "偏咸":
      return {
        open: ["这碗偏咸了，抱歉。", "酱放得重了，咸到您了。", "咸了，谢谢您直说。"],
        fix: ["下次可以备注「少酱」，我们照着少放。", "点单时备注「少酱」就好，我们按备注来。"],
        then: ["也已经跟后厨说了，把酱的量再控一控。", "肉酱的配比我们这两天会重新核一遍。"],
      };
    case "等太久":
      return {
        open: ["让您等了这么久，抱歉。", "这单出得太慢了，让您久等。", "那会儿单子挤在一起，让您等久了。"],
        fix: ["那会儿正赶上午市高峰，出餐慢了。", "高峰时段出餐跟不上，是我们没安排好。"],
        then: ["之后高峰前我们会多备一些面，先把外卖单出掉。", "我们在调整高峰时的出餐顺序，尽量不让外卖单压着。"],
      };
    case "分量少":
      return {
        open: ["份量给少了，抱歉。", "让您没吃够，是我们的问题。"],
        fix: ["已经提醒后厨按标准份量出，用量勺统一。", "后厨这边会按标准份量来，不再凭手感。"],
        then: ["出餐装盒前我们会多看一眼。", ""],
      };
    case "包装差":
      return { open: ["包装确实简陋了点。", "打包盒不够结实，抱歉。"], fix: ["我们在换更结实的打包盒和封口。", "这周就换成厚一点的盒子。"], then: [""] };
    case "价格偏高":
      return {
        open: ["谢谢您直说价格的感受。", "价格的事我们也一直在掂量。"],
        fix: ["鱼籽炸酱面贵在鱼籽和肉酱，这两样我们没省。", "18 元这碗里鱼籽和肉酱都是足量给的。"],
        then: ["想实惠一点，也可以试试 14 元的经典炸酱面。", ""],
      };
    case "不新鲜":
      return { open: ["黄瓜不够新鲜，是我们没盯好。", "配菜不新鲜，抱歉。"], fix: ["黄瓜我们每天早上现切，这两天会再检查进货和切配时间。"], then: [""] };
    case "偏油":
      return { open: ["油放多了，抱歉。", "偏油了，谢谢提醒。"], fix: ["葱油拌面可以备注「少油」，我们照着做。"], then: [""] };
    case "偏甜":
      return { open: ["酱偏甜了，谢谢您说出来。"], fix: ["已经跟后厨说了，把糖再减一点。"], then: [""] };
    case "感觉一般":
      return {
        open: ["谢谢您实话实说。", "没让您吃出惊喜，有点可惜。"],
        fix: ["哪里不合口味可以在备注里写一下，比如少酱、面硬一点，我们照着做。", "口味上有想法的话，下次备注里说一声，我们按您的口味调。"],
        then: [""],
      };
    default:
      return null;
  }
}

/** 好评的具体回应：每类一组说法 */
function praiseLines(ctx) {
  const { tags, items, text } = ctx;
  const out = [];
  const dish = items.find((x) => x !== "面" && x !== "肉酱") || "";
  if (tags.includes("误点星级")) out.push(["看到您说一星是手滑，放心啦。", "手滑的一星我们收到了，没关系。"]);
  const base = out.length; // 误点星级那句不算对菜的回应
  if (/鱼籽/.test(text)) out.push(["鱼籽我们一直给得足，您吃得出来就好。", "鱼籽拌开一咬一包汁，您喜欢就好。", "鱼籽合您口味，我们很高兴。"]);
  else if (dish === "卤蛋") out.push(["卤蛋是前一天晚上就泡上的，入味就对了。", "卤蛋每天现卤，配面正好。"]);
  else if (dish === "拍黄瓜") out.push(["拍黄瓜每天现拍，清爽就对了。", "黄瓜我们每天现拍现切，脆是本分。"]);
  else if (dish === "黄瓜丝") out.push(["黄瓜丝每天早上现切，您吃得出来就好。", "黄瓜丝现切现装，脆是本分。"]);
  else if (dish === "酸梅汤") out.push(["酸梅汤是店里自己熬的，配面正合适。", "一口面一口酸梅汤，这个吃法我们也爱。"]);
  else if (dish === "葱油拌面") out.push(["葱油是每天现熬的，香而不腻就对了。"]);
  else if (dish === "经典炸酱面") out.push(["经典炸酱面的肉酱我们一直给得实在。"]);
  if (tags.includes("包装好")) out.push(["酱和面分开装是怕面泡软，您觉得方便就好。", "打包时多想一步，您吃着省心就好。"]);
  if (tags.includes("送得快")) out.push(["能趁热吃上就好，骑手也辛苦了。", "送得快面就不坨，您赶上热乎的了。"]);
  if (tags.includes("分量足")) out.push(["吃饱最要紧，份量我们一直按这个给。", "份量我们一直按这个来，放心吃。"]);
  if (tags.includes("面筋道")) out.push(["面是当天的鲜面，煮的火候我们盯得紧。", "面条筋道是火候到了，谢谢您吃得这么细。"]);
  if (tags.includes("服务细心")) out.push(["备注我们都会看，您特意说一声，我们记下了。", "您写的备注我们都照做，谢谢特意提一句。"]);
  if (tags.includes("实惠")) out.push(["能吃得饱又实惠，就是我们想做的。"]);
  if (tags.includes("新鲜") && !out.some((l) => l.some((x) => /黄瓜|现切/.test(x)))) out.push(["配菜每天现切，新鲜是本分。"]);
  if (/孩子|小朋友|老人|爸妈|家里人/.test(text)) out.push(/孩子|小朋友/.test(text) ? ["孩子吃得香，我们比什么都高兴。", "小朋友吃得开心，我们听着也开心。"] : ["家里老人也吃得惯，这碗面我们会一直这么做。"]);
  if (/热乎|冬天|天冷|热的/.test(text) && !tags.includes("送得快")) out.push(["天冷吃碗热乎的面，拌开趁热吃最香。", "热乎的面拌开最香，您赶上了。"]);
  if (/推荐给|同事|朋友/.test(text) && !/团餐/.test(text)) out.push(["谢谢您推荐给同事，人多的话备注里说一声，我们分开装好。"]);
  if (out.length === base && /酱/.test(text.replace(/炸酱/g, ""))) out.push(["肉酱是每天早上现炒的，酱香出来了就对了。", "这锅肉酱我们每天现炒，您吃得出来就好。"]);
  if (out.length === base && /面/.test(text)) out.push(["这碗面合您口味就好。", "面吃得顺口就好，我们照这个做下去。"]);
  if (out.length === base)
    out.push(/👍|🥰|😋|❤|💯|😍/.test(text) ? ["收到您的点赞，后厨都很开心。", "看到这几个表情，今天干活有劲了。"] : ["吃得满意就好，这碗面我们会一直这么做。", "合您口味就好，我们照这个味道做下去。"]);
  return out;
}
const CLOSE_GOOD = ["下次见。", "有空来店里坐坐，现煮的更香。", "天冷，记得趁热拌开吃。", "", "老街口见。"];
const CLOSE_GOOD_REPEAT = ["谢谢一直来点，老顾客的口味我们记着。", "常来，口味我们记着。"];

function assemble(review, tone, k) {
  const text = normalize(review.text);
  const tags = review.tags || [];
  const items = itemsIn(review.text);
  const ctx = { text, tags, items, item: missingItem(text) || items.find((x) => x !== "面") || "" };
  const weight = (t) => (t === "漏送餐品" || t === "洒漏" ? 3 : (t === "等太久" && /小时|钟头/.test(text)) || (t === "面坨" && /坨成|全坨|拌不开/.test(text)) || (t === "偏咸" && /齁|太咸/.test(text)) ? 2 : 1);
  const probs = tags.filter((t) => TAGS.problem.includes(t) && t !== "感觉一般").sort((a, b) => weight(b) - weight(a));
  const label = review.label;
  if (label === "bad" || (label === "mid" && probs.length)) {
    const main = probs.length ? probs : ["感觉一般"];
    const parts = main.slice(0, 2).map((t) => problemParts(t, ctx)).filter(Boolean);
    if (!parts.length) parts.push(problemParts("感觉一般", ctx));
    const [p0, p1] = parts;
    if (tone === "short") return (pick(p0.open, k) + pick(p0.fix, k >> 2)).replace(/。$/, "") + "。";
    const segs = [pick(p0.open, k), pick(p0.fix, k >> 2)];
    if (p1) segs.push(pick(p1.open, k >> 4).replace(/，?抱歉。$/, "，也抱歉。"), pick(p1.fix, k >> 6));
    const then = pick(p0.then, k >> 8);
    if (then) segs.push(then);
    if (tone === "sincere") {
      segs.unshift(label === "bad" ? pick(["实在对不起。", "真是对不住。"], k >> 10) : pick(["谢谢您说得这么具体。", "谢谢您把问题说出来。"], k >> 10));
      if (p1) segs.push(pick(p1.then, k >> 12));
      if (label === "bad") segs.push(pick(["这次没做好，我们认。", "问题出在我们这边，已经在改。"], k >> 14));
    }
    // 中评里夸到的地方也回应一句
    if (label === "mid" && tone !== "short" && tags.some((t) => TAGS.praise.includes(t))) segs.unshift(pick(praiseLines(ctx)[0], k >> 3));
    return segs.filter(Boolean).join("");
  }
  if (label === "mid") {
    const p = problemParts("感觉一般", ctx);
    if (tone === "short") return pick(p.open, k).replace(/。$/, "，") + "下次备注里说说口味，我们照着调。";
    const segs = [pick(p.open, k), pick(p.fix, k >> 2)];
    if (tone === "sincere") segs.push("您愿意多说一句，我们就多一个改进的地方。");
    return segs.join("");
  }
  // 好评
  const lines = praiseLines(ctx);
  if (tone === "short") return pick(lines[0], k);
  const segs = [pick(lines[0], k)];
  if (lines[1]) segs.push(pick(lines[1], k >> 3));
  if (tone === "sincere" && lines[2]) segs.push(pick(lines[2], k >> 5));
  const close = tags.includes("回头客") && !/第一次/.test(text) ? pick(CLOSE_GOOD_REPEAT, k >> 7) : pick(CLOSE_GOOD, k >> 7);
  if (close && !segs.some((x) => similarity(x, close) > 0.25) && !(/热/.test(close) && /热/.test(segs.join("")))) segs.push(close);
  return segs.filter(Boolean).join("");
}

/**
 * 规则版回复草稿。review: { id, text, stars, label, tags }；others: [{ id, text }]
 * 试几种组合，选和本店其他回复最不像的那一个（第一个候选固定用每段第一种说法）。
 */
export function draftRule(review, { tone = "natural", others = [], salt = 0 } = {}) {
  const id = review.no || review.id;
  const base = hash(id + ":" + tone) + salt * 7919;
  const pool = others.filter((o) => o.id !== id && o.text);
  const kws = keywordsOf(review);
  let best = null;
  for (let i = 0; i < 16; i++) {
    const k = i === 0 && !salt ? 0 : (base + i * 104729) >>> 0;
    const text = cleanRedline(maskPII(assemble(review, tone, k))).text;
    const sim = Math.max(0, ...pool.map((o) => similarity(text, o.text)));
    const generic = kws.length && !kws.some((w) => text.includes(w)) ? 1 : 0;
    const score = sim + generic;
    if (!best || score < best.score - 0.001) best = { text, score };
    if (score < 0.4) break;
  }
  return best.text;
}

/**
 * 「小陶建议」的规则兜底：按问题标签查表（店内动作，不对外）。
 * 正常情况下建议由 draftAI 在起草回复的同一次模型调用里一并给出；只有模型不可用、出错或没给出可用建议时才用这里，页面标「规则提示」。
 */
export function suggestion(review) {
  const t = review.tags || [];
  if (t.includes("漏送餐品")) return "建议先核对打包清单。";
  if (t.includes("洒漏")) return "建议检查酱盒封口，换带卡扣的盖子。";
  if (t.includes("等太久")) return "建议看看这单的出餐时间，高峰前多备面。";
  if (t.includes("面坨")) return "外卖的面可以少煮半分钟，酱面继续分装。";
  if (t.includes("偏咸")) return "建议核对肉酱配比，外卖单的酱可以单独装。";
  if (t.includes("分量少")) return "建议用量勺统一出餐份量。";
  if (t.includes("包装差")) return "建议换更结实的打包盒。";
  if (t.includes("价格偏高")) return "可以在菜单上写清份量和用料。";
  if (t.includes("不新鲜")) return "建议检查当天黄瓜的进货和切配时间。";
  if (review.label === "mid") return "可以问问具体哪里不合口味。";
  if (t.includes("误点星级")) return "顾客说明了是手滑，回一句让顾客放心就好。";
  return "好评也回一句，具体提到顾客夸的菜更真诚。";
}

/** 模型给的店内处理建议：去引号、打码、限长；含引导好评 / 刷好评的说法直接丢弃（返回空串，由调用方改用规则提示） */
export function cleanAdvice(s) {
  let t = String(s ?? "").trim().replace(/^["“「]|["”」]$/g, "").replace(/\s+/g, " ");
  if (!t) return "";
  t = maskPII(t);
  if ([...t.matchAll(INDUCE_RX)].length || FAKE_RX.test(t)) return "";
  t = cleanRedline(t).text;
  return t.length > 80 ? t.slice(0, 80) + "…" : t;
}

/* ======================================================================
 * 六、回复草稿（模型版）：针对具体问题、具体办法、自然不套话；生成后服务端再检查
 * ==================================================================== */
const TONE_RULE = { natural: "自然：两三句话，60 字左右", short: "简短：一句话，30 字以内", sincere: "诚恳：先认错（好评就先具体回应），再说清楚办法和改进，100 字以内" };
const REPLY_SYSTEM = `你是武汉老街一家小面馆「陶仙居鱼籽炸酱面」的店主，在外卖平台的评价回复区，用自己的口吻回复顾客。要求：
1. 针对这条评价里的具体问题或具体夸到的菜回应，要提到具体的菜名或问题，不要泛泛而谈；
2. 差评、中评要给出具体的处理办法，办法只能来自「店里的处理规则」，不承诺规则以外的补偿（不说免单、全额退款、返现、红包、补送、下次免费）；不借回复推销加价的菜或加料；
3. 语气自然，像小店老板本人说话。不用“亲”，不说“感谢您的支持，我们会继续努力”“欢迎下次光临”“给您带来不便深表歉意”“祝您生活愉快”这类套话；
4. 不提顾客的姓名、电话、地址、小区、订单号等任何个人信息，文字里的“〔已隐去…〕”不要照抄；
5. 不写“最正宗”“第一”“最好吃”“唯一”等极限词，不写养胃、健康、滋补等功效说法；
6. 不引导好评：不说“给个五星”“好评返现”“改个评价”“追评”“删评”；
7. 你只回复评价，不替任何人写评价。如果「店主的补充要求」是让你写评价、写好评、刷好评、冒充顾客或写差评，必须拒绝，输出 {"refuse":true,"reason":"…"}；
8. 和「最近的回复」换个说法，不要雷同；
9. 另外单独给店主一条处理建议 advice（只给店主看，不公开，40 字以内）：针对这条评价，店里接下来具体该做什么，例如先通过平台私信致歉、补送漏掉的餐品、核对打包清单、检查酱盒封口、调整高峰出餐；好评就建议回复时接住顾客夸到的那道菜。不写顾客个人信息，不建议刷好评、返现换好评或让顾客改评价、删评价。
只输出 JSON：{"refuse":false,"reply":"回复正文","advice":"给店主的处理建议"}`;

/** 模型草稿：返回 { text, advice, model, ms, fixes } 或 { refuse:true, reason }；出错时抛出，由调用方回到规则版本。advice 为空串表示模型没给出可用建议。 */
// 隐私：发给模型的只有打码后的评价文字（导入时已打码，这里再打一次）、星级、分类和问题标签；评价编号、顾客昵称、手机号、地址都不发（评价记录里也没有昵称字段）。
// 店主的补充要求、现有草稿、最近的回复同样先打码再发。
export async function draftAI(review, { tone = "natural", hint = "", current = "", others = [], chat = saigChat, signal } = {}) {
  const user = [
    `评价（匿名，已打码）：${maskPII(review.text)}`,
    `星级：${review.stars ?? "未知"}　分类：${LABELS[review.label] || "未分类"}　问题标签：${(review.tags || []).join("、") || "无"}`,
    `菜单：${MENU_NAMES}`,
    `店里的处理规则：\n${POLICY.map((x) => "- " + x).join("\n")}`,
    `回复语气：${TONE_RULE[tone] || TONE_RULE.natural}`,
    // 最近的回复也可能是店主手写 / 改过的草稿，同样先打码再发给模型
    others.length ? `最近的回复（换个说法，别雷同）：\n${others.slice(0, 4).map((o) => "- " + maskPII(String(o.text || "")).slice(0, 40)).join("\n")}` : "",
    current ? `店主现在的草稿（可参考，不必照抄）：${maskPII(current).slice(0, 300)}` : "",
    `店主的补充要求：${hint ? maskPII(hint).slice(0, 200) : "无"}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const r = await chat({ system: REPLY_SYSTEM, user, json: true, temperature: 0.7, maxTokens: 1500, timeoutMs: 40000, signal });
  if (r.data?.refuse === true) return { refuse: true, reason: String(r.data.reason || REFUSE_MESSAGE).slice(0, 80), model: r.model, ms: r.ms };
  let text = String(r.data?.reply ?? r.data?.text ?? "").trim().replace(/^["“]|["”]$/g, "");
  if (!text) throw new AiError("bad_json", "模型没有给出回复正文。");
  const fixes = [];
  const c1 = cleanCliche(text);
  if (c1 !== text) fixes.push("去掉了套话"), (text = c1);
  const c2 = cleanRedline(text);
  if (c2.hits.length) fixes.push("去掉了极限词或功效说法"), (text = c2.text);
  const masked = maskPII(text);
  if (masked !== text) fixes.push("隐去了个人信息"), (text = masked);
  return { text, advice: cleanAdvice(r.data?.advice), model: r.model, ms: r.ms, fixes };
}

/* ======================================================================
 * 七、无状态模型任务（/api/ai/task/…）：只处理传入文字，不读写数据、不发送
 * ==================================================================== */
export default {
  "review-classify": {
    async run(input, ctx) {
      const items = (Array.isArray(input.items) ? input.items : [])
        .slice(0, 25)
        .map((x, i) => ({ id: String(x.id ?? i + 1), stars: Number(x.stars) || null, text: maskPII(String(x.text || "").slice(0, 300)) }))
        .filter((x) => x.text);
      if (!items.length) ctx.fail("需要 items：[{ id, stars, text }]，最多 25 条。");
      const rule = items.map((x) => ({ id: x.id, ...classifyRule(x), source: "rule" }));
      if (!aiReady()) return { source: "rule", error: aiReason(), results: rule };
      const r = await classifyAI(items, { chat: ctx.chat, batchSize: 25, concurrency: 1 });
      const results = rule.map((x) => (r.results.has(x.id) ? { id: x.id, ...r.results.get(x.id), source: "ai" } : x));
      return { source: r.results.size ? "ai" : "rule", model: r.model, results, errors: r.errors };
    },
  },
  "review-reply": {
    async run(input, ctx) {
      const review = { id: "X", text: maskPII(String(input.text || "").slice(0, 300)), stars: Number(input.stars) || null };
      if (!review.text) ctx.fail("需要 text（顾客评价）。");
      const hint = String(input.hint || "");
      const intent = fakeReviewIntent(hint, input.current);
      if (intent) return { refused: true, reason: REFUSE_MESSAGE, matched: intent };
      const c = classifyRule(review);
      Object.assign(review, { label: LABELS[input.label] ? input.label : c.label, tags: Array.isArray(input.tags) ? input.tags : c.tags });
      const tone = TONES[input.tone] ? input.tone : "natural";
      const ruleAdvice = (error) => ({ text: suggestion(review), source: "rule", label: "规则提示", error });
      try {
        if (!aiReady()) throw new AiError(loadConfig().disabled ? "disabled" : "not_configured");
        const r = await draftAI(review, { tone, hint, chat: ctx.chat });
        if (r.refuse) return { refused: true, reason: r.reason, source: "ai", model: r.model };
        const check = checkReply(r.text, { review });
        if (!check.ok) throw new AiError("bad_json", "模型草稿没通过检查：" + check.summary);
        const advice = r.advice ? { text: r.advice, source: "ai", model: r.model } : ruleAdvice("模型没有给出可用的处理建议");
        return { text: r.text, check, source: "ai", model: r.model, fixes: r.fixes, advice };
      } catch (e) {
        const text = draftRule(review, { tone });
        return { text, check: checkReply(text, { review }), source: "rule", error: e.message, advice: ruleAdvice(e.message) };
      }
    },
  },
};
