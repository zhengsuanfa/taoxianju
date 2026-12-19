// #20 模型任务（提示词与后处理都在服务端，前端只调 /api/ai/task/<名称>）：
//   studio.copy  —— 小红书图文配文：按选题写 3 版（标题 ≤ 20 字、正文、话题）。模型不可用时给规则版本（标「规则」）。
//   studio.print —— 「小陶写文案」：按印刷品（海报 A / 海报 B / 门店菜单）的版面字段写标题、副标题、卖点等短文字。
//                   输出过确定性校验（字数上限、红线词、个人信息、价格与当前菜单一致）；不合规重试 1 次，仍不合规就拒绝；
//                   模型不可用时不给任何替代文字，界面提示「模型未连接，保留原稿」。
//   studio.image —— 「小陶生成配图」：给 1080×1440 小红书图文生成底图。只发文字提示词（选题 + 菜单用料 + 店主写的画面描述），
//                   不发照片和顾客数据；生成结果写入 AIGC 隐式标识（Label=1、生成方 = SAIG + 接口返回的模型名、ProduceID），
//                   并用服务端密钥签名，保存配图时（routes/r20.mjs）核对签名，保证「SAIG 现场生成」的来源说明是真的。
//                   生图失败或超时：继续用原稿底图（预置图），界面标「原稿」并写明原因。
import { createHash, createHmac } from "node:crypto";
import { col } from "../store.mjs";
import { cleanRedline, scanRedline, maskPII, scanPII } from "../guard.mjs";
import { COPY, PIECES, TEXTS } from "../seed/20-studio.mjs";
import { syncPriceText, sumMismatch } from "../../src/m20/rules.js";
import { pngWithMeta, jpegWithXmp, imageInfo, readImageAigc } from "../../src/m20/aigc.js";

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

const len = (s) => [...String(s ?? "")].length;

/** 文本里「菜名 … 数字 元 / ¥数字」与菜单价格比对，返回不一致的地方（配文用：没跟菜名的数字不管） */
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

/**
 * 印刷品文字里的价格问题（比配文更严）：版面上的价格由菜单同步排版，文字里出现的每个金额都必须紧跟在某个菜名后面、
 * 并且等于菜单价；找不到菜名的金额也算问题。返回给人看的说明列表。
 */
export function priceProblems(text, menu) {
  const t = String(text || "");
  const out = [];
  for (const m of t.matchAll(/¥\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元/g)) {
    const v = Number(m[1] ?? m[2]);
    const before = t.slice(Math.max(0, m.index - 12), m.index);
    let best = null;
    for (const it of menu) {
      const i = before.lastIndexOf(it.name);
      if (i < 0 || /[。！？；\n]/.test(before.slice(i + it.name.length))) continue;
      const end = i + it.name.length;
      if (!best || end > best.end || (end === best.end && it.name.length > best.it.name.length)) best = { it, end };
    }
    if (!best) out.push(`「${m[0].trim()}」没有对应的菜名（版面价格由菜单同步，文字里不要单独写价格）`);
    else if (best.it.price !== v) out.push(`${best.it.name} 写成 ${v} 元，菜单现价 ${best.it.price} 元`);
  }
  return out;
}

/* ===================== studio.copy：小红书配文 ===================== */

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
  return { value: { title: t, body, tags: [...new Set(tags)] }, ok: t.length > 0 && body.length > AI_LINE.length + 4 && tags.length > 0 && !bad.length && !left.length, bad };
}

/** 规则版本：现有配文（价格按当前菜单改正）+ 两种固定句式（只用菜单里的名字与价格） */
export function ruleOptions(n, menu) {
  const piece = n ? "post" + n : "bundle";
  const base = COPY[piece] || COPY.bundle;
  const topic = TOPICS[n] || TOPICS[0];
  // 选题里提到的菜（没有就取菜单里第一道面），再配一道小吃；菜单里没有就不写那半句
  const main = menu.find((m) => topic.includes(m.name)) || menu.find((m) => m.cat === "noodle") || menu[0];
  const side = menu.find((m) => m !== main && m.cat === "snack" && topic.includes(m.name)) || menu.find((m) => m !== main && m.cat === "snack");
  const short = PIECES.find((p) => p.n === n)?.short || main?.name || "";
  const fixTitle = (s) => {
    let t = syncPriceText(s, menu);
    for (const x of sumMismatch(piece, { title: t }, menu)) t = x.fix;
    return t;
  };
  const opts = [
    { title: fixTitle(base.title), body: syncPriceText(base.body, menu), tags: base.tags },
    {
      title: [...`${short}｜陶仙居`].slice(0, 20).join(""),
      body:
        (main ? `今天想吃面，就来一碗${main.name}。青花碗里先看一眼，再从碗底拌开，每根面都裹上酱。一碗 ${main.price} 元` : "今天想吃面。从碗底拌开，每根面都裹上酱。") +
        (main && side ? `，想加个${side.name}再添 ${side.price} 元。` : main ? "。" : "") +
        "\n堂食慢慢拌，打包酱面分开装。",
      tags: ["陶仙居", ...(main ? [main.name] : []), "武汉美食", "今天吃什么"],
    },
    {
      title: [...`${short}，这样吃`].slice(0, 20).join(""),
      body: `${topic.split("：").pop()}。拌之前先拍一张，拌开以后再尝一口。你喜欢一上桌就拌匀，还是先尝一口酱？`,
      tags: ["陶仙居", ...(main ? [main.name] : []), "武汉美食"],
    },
  ];
  return opts.map((o) => sanitize(o, menu).value);
}

/* ===================== studio.print：印刷品版面文字 ===================== */

/**
 * 印刷品上可由模型改写的文字图层：键 → [最少字数, 最多字数, 用途]。字数上限按版面（scene.js）的字号和可用宽度定，
 * 超过会出安全区或挤到相邻元素。没列出的图层（店招、和价格对齐的菜名、营业信息、AI 说明等）保持原稿不交给模型。
 */
export const PRINT_FIELDS = {
  posterA: {
    name: "海报 A（A2 竖版 420 × 594 mm，主推一道面）",
    layout: "上方一行毛笔大标题和一行副标题；左边主图，右边价签卡（主推菜名、用料、价格、加料）；中间一排三道搭配小菜；下方一句标语；深蓝底栏写店名和营业信息。",
    fields: {
      title: [2, 5, "毛笔大标题，满版最大的字"],
      sub: [4, 16, "大标题下面的一句副标题，说怎么吃"],
      place: [2, 10, "右上角小字地点标语"],
      dishDesc: [2, 14, "价签卡里主推菜的用料，用「 · 」隔开"],
      sideTitle: [2, 8, "三道搭配小菜上方的栏目标题"],
      slogan: [4, 16, "搭配栏下面的一句标语"],
    },
  },
  posterB: {
    name: "海报 B（A2 竖版 420 × 594 mm，深蓝底，四步图讲怎么拌面）",
    layout: "上方毛笔大标题和一行副标题；中间 2 × 2 四张步骤图，每张图下一行步骤标题、一行步骤说明；底部一行价格（由菜单排版）和营业信息。",
    fields: {
      title: [2, 5, "毛笔大标题"],
      sub: [4, 14, "大标题下面的一句副标题"],
      s1t: [2, 8, "第 1 步标题（步骤图：上桌先看一眼整碗）"],
      s1d: [4, 16, "第 1 步说明"],
      s2t: [2, 8, "第 2 步标题（步骤图：浇上肉酱）"],
      s2d: [4, 16, "第 2 步说明"],
      s3t: [2, 8, "第 3 步标题（步骤图：从碗底拌开）"],
      s3d: [4, 16, "第 3 步说明"],
      s4t: [2, 8, "第 4 步标题（步骤图：一勺鱼籽）"],
      s4d: [4, 16, "第 4 步说明"],
    },
  },
  menu: {
    name: "门店菜单（A3 竖版 297 × 420 mm）",
    layout: "顶部店招和毛笔标题；六道有图的菜两列三行，每道菜图下是菜名、价格（由菜单排版）和一行小字说明；下面一行加料（标题 + 加料名和价格）；页脚一行。",
    fields: {
      title: [2, 5, "毛笔标题"],
      extraTitle: [2, 4, "加料那一行开头的栏目名"],
      footer: [2, 12, "页脚一行（如堂食 / 打包）"],
    },
    items: [2, 14, "菜品图下的一行小字说明：用料、口感或吃法"],
  },
};
export const PRINT_IDS = Object.keys(PRINT_FIELDS);

const unquote = (s) =>
  String(s ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[「『“"'《]+|[」』”"'》]+$/g, "")
    .trim();

/** 菜单印刷品上有图的菜（加料类不带图、不写说明），按菜单顺序 */
const photoItems = (menu) => menu.filter((m) => m.cat !== "extra").slice(0, 6);

/**
 * 校验模型给的印刷品文字：每个字段都要有、字数在范围内、没有红线词和个人信息、价格与菜单一致。
 * 返回 { texts, items, problems }；problems 为空才算合规（不做静默删改，问题交给重试或拒绝）。
 */
export function checkPrint(piece, out, menu) {
  const spec = PRINT_FIELDS[piece];
  const problems = [];
  const texts = {};
  const src = out?.texts && typeof out.texts === "object" ? out.texts : out || {};
  const look = (label, v, [min, max]) => {
    if (!v) return problems.push(`缺少「${label}」`);
    const n = len(v);
    if (n > max) problems.push(`「${label}」${n} 个字，超过上限 ${max} 个字`);
    else if (n < min) problems.push(`「${label}」只有 ${n} 个字，至少 ${min} 个字`);
    for (const h of scanRedline(v)) problems.push(`「${label}」用了「${h.word}」（${h.kind}）`);
    for (const h of scanPII(v)) problems.push(`「${label}」疑似包含${h.kind}`);
    for (const p of priceProblems(v, menu)) problems.push(`「${label}」${p}`);
  };
  for (const [k, rule] of Object.entries(spec.fields)) {
    const v = unquote(src[k]);
    look(`${k}（${rule[2].split(/[，（]/)[0]}）`, v, rule);
    texts[k] = v;
  }
  let items;
  if (spec.items) {
    const got = Array.isArray(out?.items) ? out.items : [];
    items = photoItems(menu).map((m) => {
      const v = unquote(got.find((x) => x && (x.id === m.id || x.name === m.name))?.desc);
      look(`${m.name} · 说明`, v, spec.items);
      return { id: m.id, desc: v };
    });
  }
  return { texts, items, problems };
}

function printPrompt(piece, input, menu) {
  const spec = PRINT_FIELDS[piece];
  const cur = input?.texts && typeof input.texts === "object" ? input.texts : {};
  const now = (k) => String(cur[k] ?? TEXTS[piece]?.[k] ?? "").replace(/\s+/g, " ").slice(0, 60);
  const fieldLines = Object.entries(spec.fields).map(([k, [min, max, role]]) => `- ${k}：${role}；${min}–${max} 个字；现在是「${now(k)}」`);
  const locked = Object.keys(TEXTS[piece] || {})
    .filter((k) => !(k in spec.fields) && k !== "qrLabel")
    .map((k) => `${k}「${now(k)}」`);
  const dishes = menu.map((m) => `${m.name}（${m.desc || ""}${m.ingredients ? "；用料：" + m.ingredients : ""}）`).join("；");
  const curItems = Array.isArray(input?.items) ? input.items : [];
  const itemLines = spec.items
    ? photoItems(menu).map((m) => `- id=${m.id}，${m.name}：现在的说明「${String(curItems.find((x) => x?.id === m.id)?.desc ?? m.desc ?? "").slice(0, 24)}」`)
    : [];
  const hint = String(input?.hint || "").replace(/\s+/g, " ").slice(0, 80);
  return (
    `印刷品：${spec.name}\n版面：${spec.layout}\n` +
    `需要你写的字段（键：用途；字数范围；现在的文字）：\n${fieldLines.join("\n")}\n` +
    (spec.items ? `还要给这几道有图的菜各写一行说明（${spec.items[0]}–${spec.items[1]} 个字，${spec.items[2]}）：\n${itemLines.join("\n")}\n` : "") +
    `这些图层保持原样、不用写：${locked.join("、") || "无"}\n` +
    `菜单（菜名、份量、用料；只能用这些菜名，价格由系统按菜单排版）：${dishes}\n` +
    (hint ? `店主的补充要求：${hint}\n` : "") +
    `只输出 JSON：{"texts":{${Object.keys(spec.fields).map((k) => `"${k}":"…"`).join(",")}}${spec.items ? ',"items":[{"id":"…","desc":"…"}]' : ""}}`
  );
}

const PRINT_SYSTEM =
  "你是武汉一家街坊面馆「陶仙居」的店主，给门店印刷品（A2 海报、A3 菜单）写版面上的短文字。要求：" +
  "1) 每个字段的字数必须在给定范围内（汉字、字母、数字、标点都算 1 个字），宁短勿长；" +
  "2) 不写「最」「第一」「正宗」「唯一」「首选」「顶级」「全网」等极限词，不写养胃、开胃、暖胃等任何功效或健康说法，不编造销量、排队、获奖、历史、产地和做法；" +
  "3) 菜名只能用给定菜单里的名字，不写别的菜、不写优惠活动；写用料只用菜单里列出的，不添配料；文字里不要写价格和金额（价格由系统按菜单排版）；" +
  "4) 不写电话、地址门牌、人名和顾客称呼；" +
  "5) 像街坊小店说话：口语、具体、有画面，不要套话；每次换一种说法，不要照抄现在的文字。只输出 JSON。";

/* ===================== studio.image：小红书图文配图 ===================== */

/**
 * 请求的生图尺寸：SAIG 的 qwen-image 系列按固定档位出图，竖版 3:4 档是 1140×1472（没有 1080×1440 这一档）。
 * 生成后由前端版面（src/m20/scene.js）按这张图的图片框宽高比裁切、缩放到 1080 宽，导出 1080×1440 PNG。
 */
export const GEN_SIZE = "1140x1472";
/** 生成图宽度至少要能铺满 1080 px 宽而不放大（预览检查的阈值是 0.98） */
export const MIN_GEN_W = Math.ceil(1080 * 0.98);
const IMAGE_TIMEOUT_MS = 150000;

/** 配图签名：生成方、ProduceID、图片字节一起签，保存时核对，防止把别处来的图标成「SAIG 现场生成」 */
export function photoSig(cfg, { produceId, sha256, model }) {
  const key = createHash("sha256").update("txj20-photo|" + String(cfg?.apiKey || "")).digest();
  return createHmac("sha256", key).update([produceId, sha256, model].join("|")).digest("hex");
}

const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

/** 生图提示词：只用选题、菜单用料、版面构图和店主写的画面描述（已查过个人信息与红线词） */
export function imagePrompt(n, { scene = "", anchor = "bottom" } = {}, menu = []) {
  const topic = TOPICS[n] || TOPICS[1];
  const said = topic + " " + scene;
  const dishes = menu.filter((m) => said.includes(m.name));
  const food = dishes.length ? "菜品：" + dishes.map((m) => `${m.name}（${m.ingredients || m.desc || ""}）`).join("、") + "。" : "";
  // 版面文字由本工具另外排在留白处，提示词里不提「文字」，免得模型在留白里画字
  const where = anchor === "top" ? "菜品完整地放在画面上方约六成的区域，下方四成是干净、空无一物的深色木桌面" : "菜品完整地放在画面下方约六成的区域，上方四成是干净、空无一物的浅米色背景";
  return [
    `写实美食摄影，竖版 3:4，小红书图文配图。主题：${topic.split("：").pop()}。`,
    food,
    scene ? `画面补充：${scene}。` : "",
    `构图：${where}。`,
    "风格：原创中式街坊面馆，青花瓷碗、暖米色与钴蓝色调，自然光，木桌，干净不杂乱。",
    "画面中不要出现任何文字、数字、价格、招牌、商标、水印、二维码，不要人物和人脸。",
  ]
    .filter(Boolean)
    .join("");
}

function decodeDataUrl(u) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(u || ""));
  if (!m) return null;
  return m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "utf8");
}

/** 模型错误 → 给人看的一句话 */
// 共用 SAIG 的报错文字是给「规则版本」场景写的（结尾「已改用规则版本」）；这里保留原稿，去掉那半句免得说法矛盾
const why = (e) => String(e?.message || e || "模型暂不可用").replace(/[，,]?\s*已改用规则版本/g, "").replace(/。$/, "");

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

  // 「小陶写文案」：印刷品版面文字。返回 source: "ai"（texts / items 放进编辑器当草稿，店主确认后才保存）
  // 或 source: "original"（模型未连接、或两次都不合规被拒绝：不给替代文字，界面保留原稿并写明原因）
  "studio.print": {
    async run(input, ctx) {
      const piece = String(input?.piece || "");
      if (!PRINT_FIELDS[piece]) ctx.fail("只有海报 A、海报 B 和门店菜单可以让小陶写文案。");
      const hint = String(input?.hint || "");
      if (scanRedline(hint).length || scanPII(hint).length) ctx.fail("补充要求里有违规用词或个人信息，换个说法。");
      const menu = menuOf(String(input?.shop || "txj"));
      const t0 = Date.now();
      const user = printPrompt(piece, input, menu);
      let model = "";
      let first = null;
      try {
        for (let attempt = 1; attempt <= 2; attempt++) {
          const r = await ctx.chat({
            system: PRINT_SYSTEM,
            user: attempt === 1 ? user : `${user}\n\n你上一次给的是：${JSON.stringify(first.raw)}\n没通过检查的地方：${first.problems.join("；")}\n请只改这些地方（其他字段可以不变），重新输出完整 JSON。`,
            json: true,
            maxTokens: 1500,
            temperature: attempt === 1 ? 0.8 : 0.4,
          });
          model = r.model;
          const c = checkPrint(piece, r.data, menu);
          if (!c.problems.length) {
            const cur = input?.texts && typeof input.texts === "object" ? input.texts : TEXTS[piece] || {};
            return {
              source: "ai",
              model: r.model,
              ms: Date.now() - t0,
              piece,
              texts: c.texts,
              items: c.items,
              changed: Object.keys(c.texts).filter((k) => c.texts[k] !== String(cur[k] ?? "")),
              attempts: attempt,
              fixed: attempt > 1 ? first.problems : [],
            };
          }
          first = { raw: r.data, problems: c.problems.slice(0, 8) };
        }
        return {
          source: "original",
          code: "rejected",
          model,
          ms: Date.now() - t0,
          problems: first.problems,
          reason: `小陶写了两次都没通过检查（${first.problems.slice(0, 3).join("；")}），已拒绝，保留原稿`,
        };
      } catch (e) {
        if (e?.code === "aborted") throw e;
        return { source: "original", code: e?.code || "upstream", model: model || undefined, ms: Date.now() - t0, reason: `模型未连接，保留原稿（${why(e)}）` };
      }
    },
  },

  // 「小陶生成配图」：1080×1440 小红书图文的底图。返回 source: "ai" + image（带 AIGC 隐式标识的图片、签名），
  // 或 source: "original"（继续用原稿底图，写明原因）
  "studio.image": {
    owner: true, // 生图按次计费：只给登录的店主用（server/api.mjs 检查）
    async run(input, ctx) {
      const n = Number(input?.n);
      if (!Number.isInteger(n) || n < 1 || n > 6) ctx.fail("只有 6 张小红书图文可以生成配图。");
      const piece = "post" + n;
      const scene = String(input?.scene || "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (scanPII(scene).length) ctx.fail("画面描述里不要写手机号、地址门牌、姓名等个人信息。");
      if (scanRedline(scene).length) ctx.fail("画面描述里有违规用词，换个说法。");
      // 版面里图片框的位置与宽高比（前端 scene.js 给出）：决定构图提示和最小像素
      const anchor = input?.anchor === "top" ? "top" : "bottom";
      const aspect = Math.max(0.5, Math.min(3, Number(input?.aspect) || 1080 / 1440));
      const menu = menuOf(String(input?.shop || "txj"));
      const prompt = imagePrompt(n, { scene, anchor }, menu);
      const t0 = Date.now();
      const keep = (reason, code, extra = {}) => ({ source: "original", code, reason, prompt, size: GEN_SIZE, ms: Date.now() - t0, ...extra });
      let r;
      try {
        r = await ctx.image({ prompt, size: GEN_SIZE, timeoutMs: IMAGE_TIMEOUT_MS });
      } catch (e) {
        if (e?.code === "aborted") throw e;
        return keep(`生图没有成功，继续用原稿底图（${why(e)}）`, e?.code || "upstream");
      }
      const raw = decodeDataUrl(r.dataUrl);
      const info = raw && imageInfo(raw);
      if (!info) return keep("生图接口返回的不是图片，继续用原稿底图", "bad_image", { model: r.model });
      if (info.kind !== "png" && info.kind !== "jpeg") return keep(`生成图是 ${info.kind.toUpperCase()} 格式，暂时没法写入隐式标识，继续用原稿底图`, "bad_image", { model: r.model });
      // 按图片框宽高比能裁出的宽度要 ≥ 1059 px，缩放到 1080 宽时才不需要放大
      if (Math.min(info.w, info.h * aspect) < MIN_GEN_W)
        return keep(`生成图只有 ${info.w}×${info.h} px，裁进 1080 宽的图片框需要放大（会发虚），继续用原稿底图`, "too_small", { model: r.model, got: { w: info.w, h: info.h } });
      const at = new Date();
      const produceId = `TXJ20-${piece}-gen-${stamp(at)}-${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "0")}`;
      const fields = {
        Label: "1",
        ContentProducer: `SAIG ${r.model}（陶仙居门店图文工具调用）`,
        ProduceID: produceId,
        ReservedCode1: `piece=${piece};request=${GEN_SIZE};got=${info.w}x${info.h}`,
        ContentPropagator: "",
        PropagateID: "",
        ReservedCode2: "",
      };
      const title = `陶仙居 图文 0${n} 配图（SAIG 现场生成）`;
      const description = `本图由人工智能生成（AI 生成）：SAIG ${r.model} 按文字提示词生成，未使用照片或顾客信息；菜品外观为示意。`;
      const marked = Buffer.from(
        info.kind === "png"
          ? pngWithMeta(raw, { fields, title, description, explicit: "原图不含文字；用在图文里时版面一角加「AI 生成」标识" })
          : jpegWithXmp(raw, { fields, title, description }),
      );
      const back = await readImageAigc(marked);
      if (back?.Label !== "1" || back.ProduceID !== produceId) return keep("隐式标识写入后没读回来，继续用原稿底图", "no_aigc", { model: r.model });
      const sha256 = createHash("sha256").update(marked).digest("hex");
      return {
        source: "ai",
        model: r.model,
        ms: Date.now() - t0,
        piece,
        image: {
          dataUrl: `data:${info.mime};base64,${marked.toString("base64")}`,
          mime: info.mime,
          w: info.w,
          h: info.h,
          bytes: marked.length,
          size: GEN_SIZE,
          produceId,
          sha256,
          sig: photoSig(ctx.cfg, { produceId, sha256, model: r.model }),
          model: r.model,
          prompt,
          at: at.getTime(),
          aigc: fields,
        },
      };
    },
  },
};
