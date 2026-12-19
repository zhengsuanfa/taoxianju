// #20 门店图文的种子数据：3 件印刷品（海报 A、海报 B、门店菜单）+ 6 张小红书图文的文字图层、价格快照和配文。
// 版式（坐标、颜色、图像裁切）在前端 src/m20/scene.js；这里只保存店主能改的文字与价格，每次保存记一个版本。
// 文案依据仓库 previews/小红书图文文案.txt 整理，不写极限词与功效说法（server/guard.mjs 校验）。
// 这些文字是「原稿 / 预置文案」：运行时可以让模型改写（任务 studio.print / studio.copy，server/tasks/t20.mjs），店主确认后另存新版本。

export const PRINT_IDS = ["posterA", "posterB", "menu"];
export const POST_IDS = ["post1", "post2", "post3", "post4", "post5", "post6"];
export const PIECE_IDS = [...PRINT_IDS, ...POST_IDS];

/** 成品清单：编号、名称、规格、对应的 AI 视觉原稿 */
export const PIECES = [
  { id: "posterA", kind: "print", no: "20.03", name: "海报 A · 鱼籽炸酱面", short: "鱼籽炸酱面", spec: "A2 竖版", size: "420 × 594 mm", visual: "v01" },
  { id: "posterB", kind: "print", no: "20.04", name: "海报 B · 拌开这一碗", short: "拌开这一碗", spec: "A2 竖版", size: "420 × 594 mm", visual: "v02" },
  { id: "menu", kind: "print", no: "20.05", name: "门店菜单", short: "门店菜单", spec: "A3 竖版", size: "297 × 420 mm", visual: "v03" },
  { id: "post1", kind: "post", n: 1, no: "20.06", name: "图文 01 · 封面", short: "在武汉，吃碗鱼籽炸酱面", spec: "3:4", size: "1080 × 1440 px", visual: "v04" },
  { id: "post2", kind: "post", n: 2, no: "20.07", name: "图文 02 · 一勺鱼籽", short: "一勺鱼籽", spec: "3:4", size: "1080 × 1440 px", visual: "v05" },
  { id: "post3", kind: "post", n: 3, no: "20.08", name: "图文 03 · 热乎的肉酱", short: "浇上热乎的肉酱", spec: "3:4", size: "1080 × 1440 px", visual: "v06" },
  { id: "post4", kind: "post", n: 4, no: "20.09", name: "图文 04 · 拌面", short: "从碗底翻一翻", spec: "3:4", size: "1080 × 1440 px", visual: "v07" },
  { id: "post5", kind: "post", n: 5, no: "20.10", name: "图文 05 · 搭配", short: "配个卤蛋", spec: "3:4", size: "1080 × 1440 px", visual: "v08" },
  { id: "post6", kind: "post", n: 6, no: "20.11", name: "图文 06 · 打包", short: "打包，酱面分开", spec: "3:4", size: "1080 × 1440 px", visual: "v09" },
];

const HOURS = "营业 10:30 – 20:30";
const AI_LINE = "配图为 AI 生成，仅作示意。";
const TAGS = ["陶仙居", "鱼籽炸酱面", "武汉美食"];

/** 每件成品可编辑的文字（键 → 默认文字）。键名固定，服务端只接受这些键。 */
export const TEXTS = {
  posterA: {
    brand: "陶仙居",
    place: "武汉 · 街坊面馆",
    title: "鱼籽炸酱面",
    sub: "先看鱼籽，再拌一碗。",
    dishName: "鱼籽炸酱面",
    dishDesc: "鱼籽 · 肉酱 · 黄瓜丝",
    unit: "/ 碗",
    addon: "加一勺鱼籽",
    sideTitle: "配一碟，凑一顿",
    side1: "卤蛋",
    side2: "拍黄瓜",
    side3: "酸梅汤",
    slogan: "堂食慢慢拌，打包酱面分开。",
    shopName: "陶仙居鱼籽炸酱面",
    info: "堂食 · 打包　" + HOURS,
    qrLabel: "扫码点单",
  },
  posterB: {
    brand: "陶仙居",
    title: "拌开这一碗",
    sub: "鱼籽炸酱面 · 四步拌开",
    s1t: "先看一眼",
    s1d: "鱼籽、肉酱、黄瓜丝，各在各的位置",
    s2t: "浇上热乎的肉酱",
    s2d: "肉酱顺着勺边，落进面里",
    s3t: "从碗底翻一翻",
    s3d: "挑起再松开，让每根面都裹上酱",
    s4t: "留半勺鱼籽",
    s4d: "拌好再放回去，一口一个啵",
    p1: "鱼籽炸酱面",
    p2: "经典炸酱面",
    p3: "葱油拌面",
    info: "堂食 / 打包　" + HOURS,
    qrLabel: "扫码点单",
  },
  menu: {
    brand: "陶仙居",
    title: "门店菜单",
    extraTitle: "加料",
    footer: "堂食 / 打包",
    note: "价格单位：元 · 菜品图片为 AI 生成，仅作示意",
    qrLabel: "扫码点单",
  },
  post1: { title: "在武汉，吃碗\n鱼籽炸酱面", sub: "青花碗里，先看一眼鱼籽" },
  post2: { title: "一勺鱼籽", sub: "轻轻一咬，啵！", line: "留半勺鱼籽，拌完再放回碗里。" },
  post3: { title: "浇上热乎的肉酱", sub: "肉酱沿着勺边落下来，酱汁钻进面条的缝里" },
  post4: { title: "从碗底翻一翻", sub: "让每根面都裹上酱" },
  post5: { title: "20元，配个卤蛋", tag1: "鱼籽炸酱面", tag2: "卤蛋" },
  post6: { title: "打包，酱面分开", sub: "吃之前再拌匀" },
};

/** 价格快照（菜单 id → 价格）。印前检查会拿它和当前菜单比对，不一致时提示「价格同步自当前菜单」。 */
export const PRICE_KEYS = {
  posterA: ["txj-yuzi", "txj-roe", "txj-egg", "txj-cucumber", "txj-plum"],
  posterB: ["txj-yuzi", "txj-classic", "txj-scallion"],
  menu: [],
  post1: [],
  post2: [],
  post3: [],
  post4: [],
  post5: ["txj-yuzi", "txj-egg"],
  post6: [],
};

/** 小红书配文（标题 ≤ 20 字、正文、话题标签） */
export const COPY = {
  post1: { title: "在武汉，吃碗鱼籽炸酱面", body: "筷子先别急着动。青花碗里，黄瓜丝靠着肉酱，橙亮的鱼籽压在中间。拌开以后，你会先夹面，还是先尝一口鱼籽？\n" + AI_LINE, tags: TAGS },
  post2: { title: "一勺鱼籽，轻轻一咬，啵！", body: "给自己留半勺鱼籽，拌完再放回碗里。这样一筷子下去，面条裹着酱，咬到鱼籽时还有一点小小的惊喜。\n" + AI_LINE, tags: TAGS },
  post3: { title: "浇上热乎的肉酱", body: "喜欢看肉酱顺着勺沿落下来的那一刻。肉丁先落在面上，酱汁钻进缝里。黄瓜丝先别拌，留到后面夹着吃。\n" + AI_LINE, tags: TAGS },
  post4: { title: "从碗底翻一翻", body: "筷子伸到碗底，挑起一小束面，翻过来，再松开。转半圈继续拌，等面条都染上酱色，夹几根黄瓜丝一起入口。\n" + AI_LINE, tags: TAGS },
  post5: { title: "20元，配个卤蛋", body: "一碗鱼籽炸酱面 18 元，添个卤蛋 2 元。蛋黄那一面朝下，轻轻蘸一蘸碗底的酱。你吃面时喜欢配什么？\n" + AI_LINE, tags: TAGS },
  post6: { title: "打包，酱面分开", body: "带回去吃，也可以把拌面这一步留给自己。先把面挑松，倒入肉酱翻匀，再加黄瓜丝和鱼籽。开吃前，记得把角落里的酱也拌进去。\n" + AI_LINE, tags: TAGS },
  bundle: {
    title: "在武汉，吃碗鱼籽炸酱面",
    body:
      "给一碗炸酱面留点小惊喜：热乎的肉酱从碗底翻起来，夹几根黄瓜丝，最后再加一勺鱼籽。喜欢卤蛋的话，留半颗蘸碗底的酱。\n\n堂食慢慢拌，打包就把酱和面分开。你喜欢一上桌就拌匀，还是先尝一口酱？\n\n" +
      AI_LINE,
    tags: ["武汉美食", "鱼籽炸酱面", "陶仙居", "今天吃什么"],
  },
};

/** 默认选项：AI 标识位置（不能关闭，只能换角）、点单二维码（默认不印）、主图缩放 */
export const OPTIONS = {
  posterA: { markCorner: "br", qr: false, heroScale: 1 },
  posterB: { markCorner: "br", qr: false, heroScale: 1 },
  menu: { markCorner: "br", qr: false },
  post: { markCorner: "br" },
};

/** 从菜单生成价格快照 */
export function priceSnapshot(menu, ids) {
  const out = {};
  for (const id of ids) {
    const m = menu.find((x) => x.id === id);
    if (m) out[id] = m.price;
  }
  return out;
}

/** 菜单印刷品的菜品快照（按菜单顺序） */
export function menuSnapshot(menu) {
  return menu
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((m) => ({ id: m.id, key: m.key, name: m.name, desc: m.desc, price: m.price, cat: m.cat }));
}

/** 种子文字是设计阶段写好的初始稿（不是运行时模型生成的），界面用中性标注「原稿 · 预置文案」 */
export const ORIGINAL_BY = "预置文案";
export const ORIGINAL_NOTE = "原稿";

/** 生成某个店铺的图文种子行（只给陶仙居生成；其他店铺没有图文数据） */
export function studioSeed(menu, shopId = "txj", now = Date.now()) {
  const rows = [];
  for (const p of PIECES) {
    const row = {
      id: `${shopId}:${p.id}`,
      shopId,
      piece: p.id,
      kind: p.kind,
      texts: { ...TEXTS[p.id] },
      prices: priceSnapshot(menu, PRICE_KEYS[p.id]),
      options: { ...(p.kind === "post" ? OPTIONS.post : OPTIONS[p.id]) },
      version: 1,
      history: [],
      updatedAt: now,
      updatedBy: ORIGINAL_BY,
      note: ORIGINAL_NOTE,
    };
    if (p.id === "menu") row.items = menuSnapshot(menu);
    if (p.kind === "post") row.copy = structuredClone(COPY[p.id]);
    rows.push(row);
  }
  rows.push({ id: `${shopId}:bundle`, shopId, piece: "bundle", kind: "copy", copy: structuredClone(COPY.bundle), version: 1, history: [], updatedAt: now, updatedBy: ORIGINAL_BY, note: ORIGINAL_NOTE });
  return rows;
}
