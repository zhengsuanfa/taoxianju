// #21 提醒正文的来源（纯函数，页面和单元测试共用）。
//   ai       = SAIG 模型当场起草，店主没改过
//   template = 模板原文（模型不可用、超时或草稿不合格时用；页面标「模板」并写明原因）
//   owner    = 店主自己写的，或改过模型 / 模板的文字（页面标「店主撰写」）

export const normText = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** 当前正文的来源：和最近一次起草 / 模板的原文逐字相同才沿用它的来源，否则就是店主改过 */
export function currentSource(base, text) {
  if (!base) return normText(text) ? "owner" : null;
  return normText(text) === normText(base.text) ? base.source : "owner";
}

/** 发送记录等处的中性文字标注（历史记录不挂 AI 徽标） */
export function sourceLabel(source, model) {
  if (source === "ai") return "SAIG 起草" + (model ? " · " + model : "");
  if (source === "template" || source === "rule") return "模板";
  return "店主撰写";
}

/** member.remind 的返回 → 草稿底稿 { text, source, model, ms, error } */
export function draftFrom(r, template) {
  if (r?.source === "ai" && normText(r.text)) return { text: r.text, source: "ai", model: r.model || "", ms: r.ms };
  return { text: normText(r?.text) || template, source: "template", error: r?.error || { friendly: "模型没有给出可用草稿" } };
}

/** 调用失败（离线、后端不可达等）→ 模板底稿，带上原因 */
export function templateFrom(template, e) {
  return { text: template, source: "template", error: { code: e?.code || "upstream", friendly: e?.friendly || e?.message || "模型暂不可用" } };
}
