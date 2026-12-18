// #21 模型任务：店主给已同意的街坊写「到店提醒」正文（/api/ai/task/member.remind）。
// 模型只负责起草文字，发不发、发给谁由 server/routes/r21.mjs 的 sendMessage() 按顾客同意决定。
// 输出经过确定性校验：删去极限词与功效词、打码个人信息、限制字数、不许出现规则以外的优惠；不合格或模型不可用时用规则版本。
import { cleanRedline, maskPII, scanPII, scanRedline } from "../guard.mjs";
import { today } from "../clock.mjs";

const MAX = 60;
const RULE_TEXTS = {
  all: "陶仙居街坊：这个月有空来吃碗面吧。积分每 100 分可抵 1 元，生日月到店还有满 18 减 5 的生日券。",
  lapsed: "陶仙居街坊：有阵子没见了，鱼籽炸酱面还是老样子，有空来坐坐。积分每 100 分可抵 1 元。",
};

/** 规则版本：按人群选固定模板 */
export function ruleDraft(audience = "all") {
  return RULE_TEXTS[audience] || RULE_TEXTS.all;
}

/** 校验模型草稿：只允许店里现有的会员规则，不许编造折扣、不许极限词与功效词、不带个人信息 */
export function checkDraft(raw) {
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
  // 只允许店里真实存在的优惠：满 18 减 5 生日券、每 100 分抵 1 元。出现其他「折」「减」「送」「免费」一律不用
  const rest = t.replace(/满\s*18\s*(元)?\s*减\s*5\s*(元)?/g, "").replace(/(每\s*)?100\s*(积)?分\s*(可)?抵\s*1\s*元/g, "");
  const fake = /\d+(\.\d+)?\s*折|买一送一|免费|半价|立减|满\s*\d+\s*(元)?\s*减|减\s*\d+\s*元|送\s*\S{0,6}(券|菜|饮|蛋)|赠/;
  if (fake.test(rest)) return { ok: false, text: t, notes: [...notes, "出现了店里没有的优惠"] };
  if (t.length > MAX) t = t.slice(0, MAX).replace(/[，,、；;]?[^，。,；;！!]*$/, "") + "。";
  if (t.length < 8) return { ok: false, text: t, notes: [...notes, "太短"] };
  if (scanRedline(t).length) return { ok: false, text: t, notes: [...notes, "仍有违规词"] };
  return { ok: true, text: t, notes };
}

const SYSTEM = `你是武汉一家小面馆「陶仙居鱼籽炸酱面」的店主助手，帮店主写一条发给老顾客的「到店用餐提醒」，通过微信服务通知发送（只发给已经主动同意接收的会员）。
要求：
- 50 字以内，一两句话，像街坊之间说话，亲切、具体，不夸张、不套话。
- 只能提到店里真实存在的会员规则：积分每 100 分可抵 1 元；生日月到店满 18 元可用 5 元生日券。不要编造其他折扣、赠品、新品或活动。
- 不写「最」「第一」「正宗」「唯一」「顶级」等极限词，不写任何功效或健康说法（如开胃、养胃、滋补）。
- 不出现顾客姓名、称呼、手机号、地址。
- 不用表情符号，不加退订说明（系统会自动附上）。
只输出 JSON：{"text":"提醒正文"}`;

export default {
  "member.remind": {
    async run(input = {}, ctx) {
      const audience = input.audience === "lapsed" ? "lapsed" : "all";
      const started = Date.now();
      const who = audience === "lapsed" ? "近 14 天没来过店里的会员" : "全部已同意接收提醒的会员";
      const hint = String(input.hint || "").slice(0, 60);
      try {
        const r = await ctx.chat({
          system: SYSTEM,
          user: `收件人：${who}。${hint ? "店主想说的重点：" + hint + "。" : ""}今天是 ${today()}。请写一条。`,
          json: true,
          maxTokens: 1200,
          temperature: 0.8,
          timeoutMs: 30000,
        });
        const v = checkDraft(r.data?.text ?? r.text);
        if (!v.ok) return { text: ruleDraft(audience), source: "rule", error: { code: "bad_output", friendly: "模型草稿不合格（" + v.notes.join("；") + "），已改用规则版本" }, draft: v.text, ms: Date.now() - started };
        return { text: v.text, source: "ai", model: r.model, ms: r.ms, notes: v.notes };
      } catch (e) {
        return { text: ruleDraft(audience), source: "rule", error: { code: e.code || "upstream", friendly: e.message || "模型暂不可用" }, ms: Date.now() - started };
      }
    },
  },
};
