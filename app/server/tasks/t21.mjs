// #21 模型任务：店主给已同意的街坊写「到店提醒」正文（/api/ai/task/member.remind）。
// 模型只负责起草文字，发不发、发给谁由 server/routes/r21.mjs 的 sendMessage() 按顾客同意决定。
// 发给模型的只有门店与活动信息：店名、营业时间、在售菜品与价格、积分与生日券规则、收件人群（「全部会员」或「近 14 天没来过的会员」这一类别）。
// 不发任何会员编号、昵称、手机号、生日、积分或消费记录。
// 输出经过确定性校验：删去极限词与功效词、打码个人信息、限制字数、不许出现规则以外的优惠或菜单上没有的价格；
// 不合格或模型不可用时退回模板（source: "template"），并写明原因。
import { cleanRedline, maskPII, scanPII, scanRedline } from "../guard.mjs";
import { today } from "../clock.mjs";
import { col } from "../store.mjs";
import { RULES } from "../lib/pricing.mjs";
import "../seed/index.mjs"; // 店铺、菜单的种子（与 r21 共用）

const MAX = 60;
export const AUDIENCES = { all: "全部已同意接收提醒的会员", lapsed: "近 14 天没来过店里、已同意接收提醒的会员" };
const audienceOf = (a) => (a === "lapsed" ? "lapsed" : "all");

/** 门店与活动信息（只读店铺资料、菜单和会员规则，不读任何会员数据） */
export function storeFacts(shopId = "txj") {
  const shop = col("shops").get(String(shopId)) || {};
  const menu = col("menu")
    .all((x) => x.shopId === shop.id && !x.soldOut && x.cat !== "extra")
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const signature = menu.find((x) => x.tag === "招牌") || menu.find((x) => x.hot) || menu[0] || null;
  return {
    shopId: shop.id || String(shopId),
    name: shop.name || "本店",
    short: shop.short || shop.name || "本店",
    hours: shop.hours || "",
    dishes: menu.slice(0, 6).map((x) => ({ name: x.name, price: x.price, unit: x.unit || "份", tag: x.tag || "" })),
    signature: signature?.name || "",
    rules: { ...RULES },
  };
}

/** 模板正文（模型不可用或草稿不合格时用；内容全部来自门店资料与会员规则） */
export function templateText(audience = "all", facts = storeFacts()) {
  const R = facts.rules;
  const points = `积分每 ${R.pointsPerYuan} 分可抵 1 元`;
  if (audienceOf(audience) === "lapsed")
    return `${facts.short}街坊：有阵子没见了，${facts.signature ? facts.signature + "还是老样子，" : ""}有空来坐坐。${points}。`;
  return `${facts.short}街坊：这个月有空来吃碗面吧。${points}，生日月到店还有满 ${R.couponMin} 减 ${R.couponValue} 的生日券。`;
}

/** 门店的全部模板（店主页面用来判断正文是不是模板原文） */
export function templates(shopId = "txj") {
  const f = storeFacts(shopId);
  return { all: templateText("all", f), lapsed: templateText("lapsed", f) };
}

const esc = (n) => String(n).replace(/\./g, "\\.");

/** 校验模型草稿：只允许门店现有的会员规则和菜单价格，不许编造优惠、不许极限词与功效词、不带个人信息 */
export function checkDraft(raw, facts = storeFacts()) {
  const R = facts.rules;
  let t = String(raw || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/^["“「]|["”」]$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const notes = [];
  const red = cleanRedline(t);
  if (red.hits.length) {
    t = red.text;
    notes.push("已删去：" + [...new Set(red.hits.map((h) => h.word))].join("、"));
  }
  if (scanPII(t).length) {
    t = maskPII(t);
    notes.push("已隐去个人信息");
  }
  // 只允许店里真实存在的优惠（生日券、积分抵扣），出现其他「折」「减」「送」「免费」一律不用
  const coupon = new RegExp(`满\\s*${esc(R.couponMin)}\\s*(元)?\\s*减\\s*${esc(R.couponValue)}\\s*(元)?`, "g");
  const points = new RegExp(`(每\\s*)?${esc(R.pointsPerYuan)}\\s*(积)?分\\s*(可)?抵\\s*1\\s*元`, "g");
  const rest = t.replace(coupon, "").replace(points, "");
  const fake = /\d+(\.\d+)?\s*折|买一送一|免费|半价|立减|满\s*\d+\s*(元)?\s*减|减\s*\d+\s*元|送\s*\S{0,6}(券|菜|饮|蛋)|赠/;
  if (fake.test(rest)) return { ok: false, text: t, notes: [...notes, "出现了店里没有的优惠"] };
  // 出现的金额只能是菜单价格或会员规则里的数字
  const allowed = new Set([1, R.couponMin, R.couponValue, ...facts.dishes.map((d) => d.price)].map(Number));
  const odd = [...t.matchAll(/(\d+(?:\.\d+)?)\s*元/g)].map((m) => Number(m[1])).filter((n) => !allowed.has(n));
  if (odd.length) return { ok: false, text: t, notes: [...notes, "出现了菜单上没有的价格：" + odd.join("、") + " 元"] };
  if (/\bM\d{3,}\b/i.test(t)) return { ok: false, text: t, notes: [...notes, "出现了会员编号"] };
  if (t.length > MAX) t = t.slice(0, MAX).replace(/[，,、；;]?[^，。,；;！!]*$/, "") + "。";
  if (t.length < 8) return { ok: false, text: t, notes: [...notes, "太短"] };
  if (scanRedline(t).length) return { ok: false, text: t, notes: [...notes, "仍有违规词"] };
  return { ok: true, text: t, notes };
}

/** 店主补充的重点：隐去手机号、姓名称呼和会员编号后才发给模型 */
export function cleanHint(raw) {
  return maskPII(String(raw || "").slice(0, 60))
    .replace(/\bM\d{3,}\b/gi, "〔已隐去会员编号〕")
    .trim();
}

/** 发给模型的用户消息：门店与活动信息 + 收件人群类别 + 日期 */
export function buildContext({ audience = "all", hint = "" } = {}, facts = storeFacts()) {
  const R = facts.rules;
  const dishes = facts.dishes.map((d) => `${d.name} ${d.price} 元/${d.unit}${d.tag ? "（" + d.tag + "）" : ""}`).join("、");
  const h = cleanHint(hint);
  const d = today();
  return [
    `门店：${facts.name}${facts.hours ? `（营业时间 ${facts.hours}）` : ""}`,
    dishes ? `今天在售的菜品：${dishes}` : "",
    `会员规则：每实付 1 元积 ${R.earnPerYuan} 分；积分每 ${R.pointsPerYuan} 分可抵 1 元；生日月到店满 ${R.couponMin} 元可用一张 ${R.couponValue} 元生日券（满 ${R.couponMin} 减 ${R.couponValue}）。`,
    `发送方式：微信服务通知，群发给${AUDIENCES[audienceOf(audience)]}，不针对某一位顾客。`,
    `今天是 ${d}（${+d.slice(5, 7)} 月）。`,
    h ? `店主想说的重点：${h}` : "",
    "请写一条。",
  ]
    .filter(Boolean)
    .join("\n");
}

const SYSTEM = `你是一家街边小面馆的店主助手，帮店主写一条发给老顾客的「到店用餐提醒」，通过微信服务通知群发（只发给已经主动同意接收的会员）。
要求：
- 50 字以内，一两句话，像街坊之间说话，亲切、具体，不夸张、不套话。开头可以用「<店铺简称>街坊：」。
- 只能用用户消息里给出的门店信息、菜品、价格和会员规则；不要编造其他折扣、赠品、新品、活动或价格，也不要自己加总或换算出新的金额。
- 不写「最」「第一」「正宗」「唯一」「顶级」等极限词，不写任何功效或健康说法（如开胃、养胃、滋补）。
- 不出现顾客姓名、称呼、手机号、地址、会员编号。
- 不用表情符号，不加退订说明（系统会自动附上）。
只输出 JSON：{"text":"提醒正文"}`;

/** 模型错误的原因（去掉通用提示里「已改用规则版本」这类尾巴，页面上统一写「模板」） */
const reasonOf = (e) => String(e?.message || "模型暂不可用").replace(/[，,]?\s*已改用规则版本。?$/, "");

export default {
  "member.remind": {
    async run(input = {}, ctx) {
      const audience = audienceOf(input.audience);
      const facts = storeFacts(input.shopId || "txj");
      const context = buildContext({ audience, hint: input.hint }, facts);
      const started = Date.now();
      const template = templateText(audience, facts);
      try {
        const r = await ctx.chat({ system: SYSTEM, user: context, json: true, maxTokens: 1200, temperature: 0.8, timeoutMs: 30000 });
        const v = checkDraft(r.data?.text ?? r.text, facts);
        if (!v.ok)
          return { text: template, source: "template", error: { code: "bad_output", friendly: "模型草稿不合格（" + v.notes.join("；") + "），已用模板" }, draft: v.text, model: r.model, context, ms: Date.now() - started };
        return { text: v.text, source: "ai", model: r.model, ms: r.ms, notes: v.notes, context };
      } catch (e) {
        return { text: template, source: "template", error: { code: e.code || "upstream", friendly: reasonOf(e) }, context, ms: Date.now() - started };
      }
    },
  },
};
