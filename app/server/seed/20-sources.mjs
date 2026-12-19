// #20 素材来源表：每张图从哪里来、怎么生成、提示词、日期、用在哪件成品上。
// 原始提示词完整保存在仓库 previews/ImageGen提示词.txt（20-门店海报和图文 一节）与 figma/插画提示词.txt；
// 这里摘录每张图专属的那一段，并统一记录共用的美术约束。所有图片都是 AI 生成或本工具用矢量重新绘制，
// 没有实拍图、没有明星肖像、没有他人作品。

export const GEN = {
  tool: "ImageGen（文本生成图像，含参考图编辑）",
  date: "2026-12-18",
  dateNote: "随设计包收录（taoxianju 仓库提交 a41b1d8，2026-12-18）",
  promptFile: "previews/ImageGen提示词.txt · 20-门店海报和图文",
  shared:
    "共用约束：原创中式面馆编辑风印刷视觉，青花瓷蓝与暖米色纸张，鱼籽炸酱面写实美食摄影；全部原创，不用名人、他人品牌或知名角色，不写促销极限词或功效说法；右下角必须有清晰可读的「AI 生成」胶囊标识。",
};

/** 9 张预置图：设计阶段 AI 生成的视觉原稿（public/art/visual/v01–v09.jpg），随仓库收录，运行时不再生成 */
export const VISUALS = [
  {
    id: "v01",
    file: "art/visual/v01.jpg",
    px: "1055 × 1491",
    name: "海报A·鱼籽炸酱面",
    ref: "无（新生成）",
    prompt:
      "A2 portrait ratio 420:594. Main campaign poster A. Pale creamy rice-paper all over, small illustrated cobalt “陶仙居” restaurant signature top-left. Huge dark ultramarine hand-drawn Chinese brush title “鱼籽炸酱面” across the upper third; small vermilion square seal. Smaller line beneath “先看鱼籽，再拌一碗。” A pair of dark wooden chopsticks lifting a cascade of glossy wheat noodles studded with sauce and orange roe, leading to a realistic bowl of fish roe zhajiang noodles in lower half, cobalt peony bowl. Thin hand-drawn cobalt outline of Wuhan Yangtze bridge dissolving into steam behind. No prices or other text except mandatory “AI 生成” badge.",
    usedIn: ["posterA"],
    crop: "主图：裁切 (0, 440)–(1055, 1390) px，去掉原图标题字与原图右下角标识",
  },
  {
    id: "v02",
    file: "art/visual/v02.jpg",
    px: "1055 × 1491",
    name: "海报B·拌开这一碗",
    ref: "v01",
    prompt:
      "Poster B. Portrait A2 ratio 420:594. Deep ultramarine blue full bleed ink field with thin ivory contour lines of river ripples at lower left. A HUGE overhead circular realistic bowl of fish roe noodles enters from the right center, bowl partly cut off the right edge; two chopsticks rest diagonally on the bowl. Left column one single vertical line of very large hand-lettered ivory Chinese brush characters “拌开这一碗” with a tiny red 陶 seal. Lower left “鱼籽炸酱面” and smaller “堂食 / 打包”. Keep the bottom-right small red “AI 生成” badge clearly readable.",
    usedIn: ["view"],
    crop: "原稿只在原图查看页展示；印刷版海报 B 改用 v04–v07 的四张步骤图重新排版（单张图像等效分辨率才够 150 dpi）",
  },
  {
    id: "v03",
    file: "art/visual/v03.jpg",
    px: "1024 × 1536",
    name: "门店菜单",
    ref: "v01",
    prompt:
      "A new vertical printed MENU BOARD layout. Title “门店菜单” in big cobalt brush lettering top center, small signature “陶仙居” top left, line illustration of Wuhan river bridge toward upper right. Exactly SIX photoreal dishes in a 2 columns × 3 rows gallery: 鱼籽炸酱面 ¥18, 经典炸酱面 ¥14, 葱油拌面 ¥12, 卤蛋 ¥2, 拍黄瓜 ¥6, 酸梅汤 ¥5. Ivory and cobalt porcelainware. Footer “堂食 / 打包” and bottom right red “AI 生成”. No marketing claims.",
    usedIn: ["menu", "posterA"],
    crop: "六张菜品图各自裁切（440 × 318 px），原图里的菜名与价格不用，改由印刷稿按当前菜单排矢量字",
  },
  {
    id: "v04",
    file: "art/visual/v04.jpg",
    px: "1086 × 1448",
    name: "图文01·封面",
    ref: "v01",
    prompt:
      "Upbeat portrait 3:4 Xiaohongshu food magazine cover. Sunny neighborhood shop table by an open window, honey-colored wood, distant softly blurred river and faded bridge. Whole blue-and-white peony bowl of zhajiang noodles in the lower 65 percent, orange roe above glossy diced sauce, cucumber, chopsticks, cobalt checked napkin. Two lines “在武汉，吃碗” / “鱼籽炸酱面” with an orange swoosh. Small 陶仙居 signature and small “AI 生成” badge bottom right.",
    usedIn: ["post1", "posterB"],
    crop: "图文 01：裁切 (0, 520)–(1086, 1345) px；海报 B 第 1 步：(0, 520)–(1086, 1340) px",
  },
  {
    id: "v05",
    file: "art/visual/v05.jpg",
    px: "1086 × 1448",
    name: "图文02·鱼籽",
    ref: "v04",
    prompt:
      "Page 2: extreme macro of glistening translucent amber fish roe. A white Chinese soup spoon with cobalt decoration, handle from the right upper edge, holding a spoonful of orange roe over a blurred bowl of noodles. Lower left one large hand-lettered line “一勺鱼籽”, smaller “轻轻一咬，啵！” with a tiny sparkle. Keep 陶仙居 signature top left and “AI 生成” badge bottom right.",
    usedIn: ["post2", "posterB"],
    crop: "图文 02：裁切 (0, 105)–(1086, 965) px；海报 B 第 4 步：(0, 110)–(1086, 930) px",
  },
  {
    id: "v06",
    file: "art/visual/v06.jpg",
    px: "1086 × 1448",
    name: "图文03·肉酱",
    ref: "v04",
    prompt:
      "Page 3: overhead candid preparation shot. A small stainless ladle of glossy diced pork and dark fried bean sauce, sauce ribbon cascading onto plain wheat noodles in the blue and white peony bowl; cucumber julienne at one edge, a curl of steam. NO ROE IN THIS SHOT. Top headline in white brush lettering “浇上热乎的肉酱” with tiny downward arrow.",
    usedIn: ["post3", "posterB"],
    crop: "图文 03：裁切 (0, 385)–(1086, 1345) px；海报 B 第 2 步：(0, 390)–(1086, 1210) px",
  },
  {
    id: "v07",
    file: "art/visual/v07.jpg",
    px: "1086 × 1448",
    name: "图文04·拌面",
    ref: "v04",
    prompt:
      "Page 4: action close-up looking down into blue-white peony bowl. Dark wooden chopsticks lift and toss a loop of noodles, sauce evenly clinging; roe and cucumber scattered after mixing; hand-drawn white spiral arrow. Headline “从碗底翻一翻”, secondary “让每根面都裹上酱” with orange underline.",
    usedIn: ["post4", "posterB"],
    crop: "图文 04：裁切 (0, 425)–(1086, 1345) px；海报 B 第 3 步：(0, 430)–(1086, 1250) px",
  },
  {
    id: "v08",
    file: "art/visual/v08.jpg",
    px: "1086 × 1448",
    name: "图文05·搭配",
    ref: "v04",
    prompt:
      "Page 5: overhead meal set flat lay over honey wood with gingham napkin. TWO dishes: blue peony bowl of fish roe zhajiang noodles upper right and a small side plate with ONE soy-braised egg cut in two. Hand-drawn arrows with white text “鱼籽炸酱面 18元” and “卤蛋 2元”. Main brush lettering “20元，配个卤蛋”. Accurate 18 + 2 = 20.",
    usedIn: ["post5"],
    crop: "图文 05：裁切 (0, 345)–(1086, 1345) px；原图手写价格被矢量价签覆盖，价签按当前菜单排字",
  },
  {
    id: "v09",
    file: "art/visual/v09.jpg",
    px: "1086 × 1448",
    name: "图文06·打包",
    ref: "v04",
    prompt:
      "Page 6: takeaway still life at a sunlit counter. Kraft paper takeout container with wheat noodles; three clear portion cups with meat sauce, orange fish roe and cucumber slivers; checked napkin; kraft bag with the blue smiling bowl icon. Headline “打包，酱面分开”, smaller “吃之前再拌匀” on an orange stripe.",
    usedIn: ["post6"],
    crop: "图文 06：裁切 (0, 440)–(1086, 1345) px",
  },
];

/** 其他素材：插画、江城横幅、标识与纹样、字体 */
export const OTHERS = [
  {
    id: "icons",
    name: "插画图标（小陶、礼盒、菜篮、账本、卤蛋、酸梅汤、葱油面、门店）",
    file: "art/icon/*.png",
    origin: "AI 生成",
    tool: "ImageGen",
    prompt: "figma/插画提示词.txt：青花瓷风格 8 个小插画图标，无文字",
    usedIn: "工作台界面（不进印刷稿）",
  },
  {
    id: "river",
    name: "江城横幅（日景 / 夜景）",
    file: "art/visual/river-day.jpg、river-night.jpg",
    origin: "AI 生成",
    tool: "ImageGen",
    prompt: "figma/插画提示词.txt：米色宣纸天空、钴蓝水墨武汉长江大桥全景，无文字",
    usedIn: "工作台界面（不进印刷稿）",
  },
  {
    id: "vector",
    name: "碗形标志、印章、海水纹、分隔花饰、笔刷下划线、二维码",
    file: "src/m20/scene.js（代码绘制的矢量图形）",
    origin: "本工具矢量绘制（非 AI 生成）",
    tool: "SVG 路径",
    prompt: "—",
    usedIn: "全部 9 件成品",
  },
  {
    id: "font-msz",
    name: "字体：马善政毛笔楷书 Ma Shan Zheng",
    file: "src/m20/fonts/MaShanZheng.ttf",
    origin: "公开字体（SIL Open Font License 1.1）",
    tool: "Google Fonts / The Ma Shan Zheng Project Authors",
    prompt: "—",
    usedIn: "标题、店名（印刷稿中已转曲）",
  },
  {
    id: "font-noto",
    name: "字体：思源黑体 Noto Sans SC（可变字重）",
    file: "src/m20/fonts/NotoSansSC-VF.ttf",
    origin: "公开字体（SIL Open Font License 1.1）",
    tool: "Google / Adobe",
    prompt: "—",
    usedIn: "正文、价格、AI 标识（印刷稿中已转曲）",
  },
];

export const RULES = [
  "只用本仓库里的预置图（public/art，设计阶段 AI 生成）、本工具现场让 SAIG 生成的配图（仅小红书图文，只发文字提示词）与本工具绘制的矢量图形；不接受上传明星肖像、他人作品或网上找的图。",
  "所有含 AI 生成图像的成品都带显式「AI 生成」标识（文字高度 ≥ 画面最短边的 5%，只能换角，不能关闭），导出文件写入隐式标识（PNG iTXt / PDF XMP 与文档信息 / SVG metadata）。",
  "江景、碗、鱼籽外观均为 AI 生成的示意，不是门店实拍；发布前由店主核对实际菜品、价格、包装与门店信息。",
];
