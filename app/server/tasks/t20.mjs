// #20 模型任务：studio.copy —— 按选题给小红书图文写几版配文供店主挑选。
// 模型只负责措辞；价格从当前菜单读取写进提示词，输出再过确定性校验：红线词清理、个人信息打码、标题 ≤ 20 字、
// 价格数字必须与菜单一致（不一致的版本丢弃）、结尾必须带「配图为 AI 生成，仅作示意。」。模型不可用时回到规则版本。
import { col } from "../store.mjs";
import { cleanRedline, scanRedline, maskPII, scanPII } from "../guard.mjs";
import { COPY, PIECES } from "../seed/20-studio.mjs";

export const AI_LINE = "配图为 AI 生成，仅作示意。";
const TOPICS = {
  0: "六张图合发：一碗鱼籽炸酱面从上桌、浇酱、拌面、搭配卤蛋到打包的完整吃法",
  1: "封面：在武汉吃一碗鱼籽炸酱面，青花碗里鱼籽、肉酱、黄瓜丝",
  2: "一勺鱼籽：留半勺鱼籽拌完再放回去，咬到鱼籽的口感",
  3: "浇上热乎的肉酱：肉酱顺着勺沿落到面上",
  4: "从碗底翻一翻：怎么把面拌匀",
  5: "搭配：鱼籽炸酱面配一个卤蛋",
  6: "打包：酱和面分开装，到家再拌",
};

const menuOf = (shop = "txj") =>
  col("menu")
    .all((m) => m.shopId === shop)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** 文本里「菜名 … 数字 元 / ¥数字」与菜单价格比对，返回不一致的地方 */
export function priceMismatches(text, menu) {
  const out = [];
  const t = String(text || "");
  for (const m of menu) {
    let i = t.indexOf(m.name);
    while (i >= 0) {
      const tail = t.slice(i + m.name.length, i + m.name.length + 10);
      const hit = /^[^。！？\n]*?(?:¥\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元)/.exec(tail);
      if (hit) {
        const n = Number(hit[1] ?? hit[2]);
        if (n !== m.price) out.push({ name: m.name, wrote: n, price: m.price });
      }
      i = t.indexOf(m.name, i + 1);
    }
  }
  return out;
}

/** 确定性后处理：红线、个人信息、长度、标签、AI 说明 */
export function sanitize(opt, menu) {
  const title = maskPII(cleanRedline(String(opt?.title || "")).text).replace(/\s+/g, " ").trim();
  let body = maskPII(cleanRedline(String(opt?.body || "")).text).replace(/\r/g, "").trim();
  body = body.replace(/配图(?:均)?为\s*AI\s*生成[^。\n]*。?/g, "").trim();
  body = (body ? body + "\n" : "") + AI_LINE;
  const tags = (Array.isArray(opt?.tags) ? opt.tags : String(opt?.tags || "").split(/[\s,，#]+/))
    .map((x) => cleanRedline(String(x).replace(/^#+/, "").trim()).text)
    .filter((x) => x && x.length <= 16 && !scanPII(x).length)
    .slice(0, 6);
  const t = [...title].slice(0, 20).join("");
  const bad = priceMismatches(t + "\n" + body, menu);
  const left = scanRedline(t + body + tags.join(" "));
  return { value: { title: t, body, tags: tags.length ? [...new Set(tags)] : ["陶仙居", "鱼籽炸酱面", "武汉美食"] }, ok: t.length > 0 && body.length > AI_LINE.length + 4 && !bad.length && !left.length, bad };
}

/** 规则版本：现有配文 + 两种固定句式改写（只用菜单里的名字与价格） */
export function ruleOptions(n, menu) {
  const key = n ? "post" + n : "bundle";
  const base = COPY[key] || COPY.bundle;
  const yuzi = menu.find((m) => m.id === "txj-yuzi") || { name: "鱼籽炸酱面", price: 18 };
  const egg = menu.find((m) => m.id === "txj-egg") || { name: "卤蛋", price: 2 };
  const piece = PIECES.find((p) => p.n === n);
  const short = piece?.short || "鱼籽炸酱面";
  const fix = (s) => s.replace(/鱼籽炸酱面\s*\d+(?:\.\d+)?\s*元/g, `${yuzi.name} ${yuzi.price} 元`).replace(/卤蛋\s*\d+(?:\.\d+)?\s*元/g, `${egg.name} ${egg.price} 元`).replace(/^\d+元，配个卤蛋/, `${yuzi.price + egg.price}元，配个卤蛋`);
  const opts = [
    { title: fix(base.title), body: fix(base.body), tags: base.tags },
    {
      title: [...`${short}｜陶仙居`].slice(0, 20).join(""),
      body: `今天想吃面，就来一碗${yuzi.name}。青花碗里先看一眼鱼籽，再从碗底拌开，每根面都裹上肉酱。一碗 ${yuzi.price} 元，想加个${egg.name}再添 ${egg.price} 元。\n堂食慢慢拌，打包酱面分开装。`,
      tags: ["陶仙居", "鱼籽炸酱面", "武汉美食", "今天吃什么"],
    },
    {
      title: [...`${short}，这样吃`].slice(0, 20).join(""),
      body: `${TOPICS[n] ? TOPICS[n].split("：").pop() : "一碗鱼籽炸酱面"}。拌之前先拍一张，拌开以后再尝一口鱼籽。你喜欢一上桌就拌匀，还是先尝一口酱？`,
      tags: ["陶仙居", "鱼籽炸酱面", "武汉美食"],
    },
  ];
  return opts.map((o) => sanitize(o, menu).value);
}

export default {
  "studio.copy": {
    async run(input, ctx) {
      const n = Math.max(0, Math.min(6, Number(input?.n) || 0));
      const menu = menuOf(String(input?.shop || "txj"));
      const facts = menu.map((m) => `${m.name} ${m.price} 元/${m.unit}`).join("；");
      const current = input?.current || COPY[n ? "post" + n : "bundle"];
      const t0 = Date.now();
      try {
        const r = await ctx.chat({
          system:
            "你是武汉一家街坊面馆「陶仙居」的店主，用店主自己的口吻写小红书笔记配文。要求：" +
            "1) 不写「最」「第一」「正宗」「唯一」「首选」「顶级」等极限词，不写任何功效、健康、养生说法；" +
            "2) 不假装是顾客评价，不写「姐妹们」「探店」「绝绝子」之类套话，不编造销量、排队、获奖；" +
            "3) 只能用给定菜单里的菜名和价格，不写别的菜、不写优惠活动；" +
            "4) 标题不超过 20 个字；正文 60–140 字，口语、具体、有画面；话题标签 3–5 个，不带 # 号；" +
            "5) 不写任何手机号、地址门牌、顾客称呼。只输出 JSON。",
          user:
            `选题：${TOPICS[n]}\n菜单（价格以此为准）：${facts}\n现在的配文：标题「${current?.title || ""}」，正文「${String(current?.body || "").replace(/\n/g, " ")}」\n` +
            (input?.hint ? `店主的补充要求：${String(input.hint).slice(0, 80)}\n` : "") +
            '写 3 版不同角度的配文，格式：{"options":[{"title":"…","body":"…","tags":["…"]}]}',
          json: true,
          maxTokens: 1600,
          temperature: 0.8,
        });
        const raw = Array.isArray(r.data?.options) ? r.data.options : [];
        const checked = raw.slice(0, 5).map((o) => sanitize(o, menu));
        const good = checked.filter((x) => x.ok).map((x) => x.value);
        if (!good.length) throw Object.assign(new Error("模型给出的配文没有通过价格或红线校验"), { code: "bad_json" });
        return { options: good.slice(0, 3), dropped: checked.length - good.length, source: "ai", model: r.model, ms: Date.now() - t0 };
      } catch (e) {
        if (e?.code === "aborted") throw e;
        return { options: ruleOptions(n, menu), source: "rule", reason: e?.message || String(e), code: e?.code || "upstream", ms: Date.now() - t0 };
      }
    },
  },
};
