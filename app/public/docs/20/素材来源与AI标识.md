# #20 门店海报和图文 · 素材来源与 AI 标识

本表与工作台「标识与来源」页（`#/w/studio/audit`）、`GET /api/app/studio/sources` 同一份数据（预置图：`server/seed/20-sources.mjs`；现场生成的配图：服务端数据 `studio_photos`，见第三节之后的「现场生成的配图」）。`scripts/20-export.mjs` 导出交付文件时会另外生成一份带每个文件 ProduceID 与读回结果的版本。

## 一、素材规则

1. 只用本仓库里的预置图（public/art，设计阶段 AI 生成）、本工具现场让 SAIG 生成的配图（仅小红书图文）与本工具绘制的矢量图形；不接受上传明星肖像、他人作品或网上找的图。
2. 所有含 AI 生成图像的成品都带显式「AI 生成」标识（文字高度 ≥ 画面最短边的 5%，只能换角，不能关闭），导出文件写入隐式标识（PNG iTXt / PDF XMP 与文档信息 / SVG metadata）。
3. 江景、碗、鱼籽外观均为 AI 生成的示意，不是门店实拍；发布前由店主核对实际菜品、价格、包装与门店信息。
4. 页面标注：预置图标「预置图（设计阶段生成）」、种子文字标「原稿 · 预置文案」，不挂 AI 徽标；只有运行时调用模型产生的内容（「写 3 个版本」「小陶写文案」「小陶生成配图」）挂「SAIG · 模型名」徽标，模型名取接口返回值。显式「AI 生成」角标和隐式标识对两类图片都照常保留。

## 二、成品与所用素材

| 编号 | 成品 | 规格 | 图像 | 显式标识 | 隐式标识 |
|---|---|---|---|---|---|
| 20.03 | 海报 A · 鱼籽炸酱面 | 420 × 594 mm | v01、v03 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 22.3 mm（最短边 5.3%） | PDF：XMP TC260:AIGC + 文档信息 Subject / Keywords / AIGC；SVG：metadata；PNG 预览：iTXt |
| 20.04 | 海报 B · 拌开这一碗 | 420 × 594 mm | v04、v05、v06、v07 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 22.3 mm（最短边 5.3%） | PDF：XMP TC260:AIGC + 文档信息 Subject / Keywords / AIGC；SVG：metadata；PNG 预览：iTXt |
| 20.05 | 门店菜单 | 297 × 420 mm | v03 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 15.7 mm（最短边 5.3%） | PDF：XMP TC260:AIGC + 文档信息 Subject / Keywords / AIGC；SVG：metadata；PNG 预览：iTXt |
| 20.06 | 图文 01 · 封面 | 1080 × 1440 px | v04 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 57.2 px（最短边 5.3%） | PNG iTXt：AIGC、XML:com.adobe.xmp、Description、AIGC-Explicit |
| 20.07 | 图文 02 · 一勺鱼籽 | 1080 × 1440 px | v05 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 57.2 px（最短边 5.3%） | PNG iTXt：AIGC、XML:com.adobe.xmp、Description、AIGC-Explicit |
| 20.08 | 图文 03 · 热乎的肉酱 | 1080 × 1440 px | v06 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 57.2 px（最短边 5.3%） | PNG iTXt：AIGC、XML:com.adobe.xmp、Description、AIGC-Explicit |
| 20.09 | 图文 04 · 拌面 | 1080 × 1440 px | v07 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 57.2 px（最短边 5.3%） | PNG iTXt：AIGC、XML:com.adobe.xmp、Description、AIGC-Explicit |
| 20.10 | 图文 05 · 搭配 | 1080 × 1440 px | v08 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 57.2 px（最短边 5.3%） | PNG iTXt：AIGC、XML:com.adobe.xmp、Description、AIGC-Explicit |
| 20.11 | 图文 06 · 打包 | 1080 × 1440 px | v09 AI 生成 + 矢量图形 | 右下角「AI 生成」，字高 57.2 px（最短边 5.3%） | PNG iTXt：AIGC、XML:com.adobe.xmp、Description、AIGC-Explicit |

表中「图像」一栏是第 1 版原稿的预置图。图文 01–06 换上现场生成的配图后，该件的图像改为「SAIG 模型名 现场生成」，显式标识位置和字高不变，隐式标识的 ContentProducer 改写（见第五节）。

显式标识可在四角之间换位置，不能关闭（服务端只接受 br / bl / tr / tl）；标识压到文字或二维码时印前检查会提示。

## 三、预置图（设计阶段生成，9 张）

- 生成工具：ImageGen（文本生成图像，含参考图编辑）
- 日期：2026-12-18，随设计包收录（taoxianju 仓库提交 a41b1d8）
- 完整提示词：previews/ImageGen提示词.txt · 20-门店海报和图文
- 共用约束：原创中式面馆编辑风印刷视觉，青花瓷蓝与暖米色纸张，鱼籽炸酱面写实美食摄影；全部原创，不用名人、他人品牌或知名角色，不写促销极限词或功效说法；右下角必须有清晰可读的「AI 生成」胶囊标识。

| 编号 | 名称 | 文件 | 原图像素 | 参考图 | 用在 | 裁切与处理 |
|---|---|---|---|---|---|---|
| v01 | 海报A·鱼籽炸酱面 | `public/art/visual/v01.jpg` | 1055 × 1491 | 无（新生成） | 海报 A · 鱼籽炸酱面 | 主图：裁切 (0, 440)–(1055, 1390) px，去掉原图标题字与原图右下角标识 |
| v02 | 海报B·拌开这一碗 | `public/art/visual/v02.jpg` | 1055 × 1491 | v01 | 大图浏览页（原稿对照） | 原稿只在原图查看页展示；印刷版海报 B 改用 v04–v07 的四张步骤图重新排版（单张图像等效分辨率才够 150 dpi） |
| v03 | 门店菜单 | `public/art/visual/v03.jpg` | 1024 × 1536 | v01 | 门店菜单、海报 A · 鱼籽炸酱面 | 六张菜品图各自裁切（440 × 318 px），原图里的菜名与价格不用，改由印刷稿按当前菜单排矢量字 |
| v04 | 图文01·封面 | `public/art/visual/v04.jpg` | 1086 × 1448 | v01 | 图文 01 · 封面、海报 B · 拌开这一碗 | 图文 01：裁切 (0, 520)–(1086, 1345) px；海报 B 第 1 步：(0, 520)–(1086, 1340) px |
| v05 | 图文02·鱼籽 | `public/art/visual/v05.jpg` | 1086 × 1448 | v04 | 图文 02 · 一勺鱼籽、海报 B · 拌开这一碗 | 图文 02：裁切 (0, 105)–(1086, 965) px；海报 B 第 4 步：(0, 110)–(1086, 930) px |
| v06 | 图文03·肉酱 | `public/art/visual/v06.jpg` | 1086 × 1448 | v04 | 图文 03 · 热乎的肉酱、海报 B · 拌开这一碗 | 图文 03：裁切 (0, 385)–(1086, 1345) px；海报 B 第 2 步：(0, 390)–(1086, 1210) px |
| v07 | 图文04·拌面 | `public/art/visual/v07.jpg` | 1086 × 1448 | v04 | 图文 04 · 拌面、海报 B · 拌开这一碗 | 图文 04：裁切 (0, 425)–(1086, 1345) px；海报 B 第 3 步：(0, 430)–(1086, 1250) px |
| v08 | 图文05·搭配 | `public/art/visual/v08.jpg` | 1086 × 1448 | v04 | 图文 05 · 搭配 | 图文 05：裁切 (0, 345)–(1086, 1345) px；原图手写价格被矢量价签覆盖，价签按当前菜单排字 |
| v09 | 图文06·打包 | `public/art/visual/v09.jpg` | 1086 × 1448 | v04 | 图文 06 · 打包 | 图文 06：裁切 (0, 440)–(1086, 1345) px |

### 每张的提示词

**v01 海报A·鱼籽炸酱面**

> A2 portrait ratio 420:594. Main campaign poster A. Pale creamy rice-paper all over, small illustrated cobalt “陶仙居” restaurant signature top-left. Huge dark ultramarine hand-drawn Chinese brush title “鱼籽炸酱面” across the upper third; small vermilion square seal. Smaller line beneath “先看鱼籽，再拌一碗。” A pair of dark wooden chopsticks lifting a cascade of glossy wheat noodles studded with sauce and orange roe, leading to a realistic bowl of fish roe zhajiang noodles in lower half, cobalt peony bowl. Thin hand-drawn cobalt outline of Wuhan Yangtze bridge dissolving into steam behind. No prices or other text except mandatory “AI 生成” badge.

**v02 海报B·拌开这一碗**

> Poster B. Portrait A2 ratio 420:594. Deep ultramarine blue full bleed ink field with thin ivory contour lines of river ripples at lower left. A HUGE overhead circular realistic bowl of fish roe noodles enters from the right center, bowl partly cut off the right edge; two chopsticks rest diagonally on the bowl. Left column one single vertical line of very large hand-lettered ivory Chinese brush characters “拌开这一碗” with a tiny red 陶 seal. Lower left “鱼籽炸酱面” and smaller “堂食 / 打包”. Keep the bottom-right small red “AI 生成” badge clearly readable.

**v03 门店菜单**

> A new vertical printed MENU BOARD layout. Title “门店菜单” in big cobalt brush lettering top center, small signature “陶仙居” top left, line illustration of Wuhan river bridge toward upper right. Exactly SIX photoreal dishes in a 2 columns × 3 rows gallery: 鱼籽炸酱面 ¥18, 经典炸酱面 ¥14, 葱油拌面 ¥12, 卤蛋 ¥2, 拍黄瓜 ¥6, 酸梅汤 ¥5. Ivory and cobalt porcelainware. Footer “堂食 / 打包” and bottom right red “AI 生成”. No marketing claims.

**v04 图文01·封面**

> Upbeat portrait 3:4 Xiaohongshu food magazine cover. Sunny neighborhood shop table by an open window, honey-colored wood, distant softly blurred river and faded bridge. Whole blue-and-white peony bowl of zhajiang noodles in the lower 65 percent, orange roe above glossy diced sauce, cucumber, chopsticks, cobalt checked napkin. Two lines “在武汉，吃碗” / “鱼籽炸酱面” with an orange swoosh. Small 陶仙居 signature and small “AI 生成” badge bottom right.

**v05 图文02·鱼籽**

> Page 2: extreme macro of glistening translucent amber fish roe. A white Chinese soup spoon with cobalt decoration, handle from the right upper edge, holding a spoonful of orange roe over a blurred bowl of noodles. Lower left one large hand-lettered line “一勺鱼籽”, smaller “轻轻一咬，啵！” with a tiny sparkle. Keep 陶仙居 signature top left and “AI 生成” badge bottom right.

**v06 图文03·肉酱**

> Page 3: overhead candid preparation shot. A small stainless ladle of glossy diced pork and dark fried bean sauce, sauce ribbon cascading onto plain wheat noodles in the blue and white peony bowl; cucumber julienne at one edge, a curl of steam. NO ROE IN THIS SHOT. Top headline in white brush lettering “浇上热乎的肉酱” with tiny downward arrow.

**v07 图文04·拌面**

> Page 4: action close-up looking down into blue-white peony bowl. Dark wooden chopsticks lift and toss a loop of noodles, sauce evenly clinging; roe and cucumber scattered after mixing; hand-drawn white spiral arrow. Headline “从碗底翻一翻”, secondary “让每根面都裹上酱” with orange underline.

**v08 图文05·搭配**

> Page 5: overhead meal set flat lay over honey wood with gingham napkin. TWO dishes: blue peony bowl of fish roe zhajiang noodles upper right and a small side plate with ONE soy-braised egg cut in two. Hand-drawn arrows with white text “鱼籽炸酱面 18元” and “卤蛋 2元”. Main brush lettering “20元，配个卤蛋”. Accurate 18 + 2 = 20.

**v09 图文06·打包**

> Page 6: takeaway still life at a sunlit counter. Kraft paper takeout container with wheat noodles; three clear portion cups with meat sauce, orange fish roe and cucumber slivers; checked napkin; kraft bag with the blue smiling bowl icon. Headline “打包，酱面分开”, smaller “吃之前再拌匀” on an orange stripe.

## 三之二、现场生成的配图（「小陶生成配图」，仅小红书图文）

- 生成：店主在图文编辑器「配图」页点「小陶生成配图」，服务端调用 SAIG 生图接口（`studio.image`，模型名取接口返回值，当前配置为 qwen-image-2.0）。
- 发出的内容：只有文字提示词（这张图的选题、菜单里的菜名与用料、构图、店主写的画面描述，画面描述先查个人信息和红线词）。不发照片，不发顾客、会员或订单数据。
- 尺寸：请求竖版 3:4 档 1140 × 1472（生图接口没有 1080 × 1440 这一档），按图片框宽高比裁切、缩放到 1080 宽，成品仍是 1080 × 1440；宽度不足 1059 px 需要放大时不用，继续用原稿底图。
- 标识：服务端拿到图后立即写入隐式标识（PNG iTXt `AIGC` + XMP；JPEG APP1 XMP），ContentProducer =「SAIG <模型名>（陶仙居门店图文工具调用）」，ProduceID = `TXJ20-post<n>-gen-<生成时间>-<4 位随机>`，ReservedCode1 记请求与实得尺寸；读回核对后再用服务端密钥签名。店主点「用这张图」时服务端再核对签名、隐式标识、格式与尺寸才保存。成品画面上的显式「AI 生成」角标不变。
- 登记：素材来源表逐张列出生成编号、模型名、尺寸、生成时间、提示词、在用还是历史版本；每件图文最多保留最近 3 张，「重置本题」全部清除。
- 海报和菜单不做现场生图：SAIG 一张竖版图约 1140 × 1472 px，铺满 A2（含出血 426 × 600 mm）只有约 68 dpi，低于 150 dpi，所以印刷品继续用预置图。

## 四、其他素材

| 素材 | 来源 | 文件 | 用在 |
|---|---|---|---|
| 插画图标（小陶、礼盒、菜篮、账本、卤蛋、酸梅汤、葱油面、门店） | AI 生成（ImageGen） | art/icon/*.png | 工作台界面（不进印刷稿） |
| 江城横幅（日景 / 夜景） | AI 生成（ImageGen） | art/visual/river-day.jpg、river-night.jpg | 工作台界面（不进印刷稿） |
| 碗形标志、印章、海水纹、分隔花饰、笔刷下划线、二维码 | 本工具矢量绘制（非 AI 生成）（SVG 路径） | src/m20/scene.js（代码绘制的矢量图形） | 全部 9 件成品 |
| 字体：马善政毛笔楷书 Ma Shan Zheng | 公开字体（SIL Open Font License 1.1）（Google Fonts / The Ma Shan Zheng Project Authors） | src/m20/fonts/MaShanZheng.ttf | 标题、店名（印刷稿中已转曲） |
| 字体：思源黑体 Noto Sans SC（可变字重） | 公开字体（SIL Open Font License 1.1）（Google / Adobe） | src/m20/fonts/NotoSansSC-VF.ttf | 正文、价格、AI 标识（印刷稿中已转曲） |

## 五、隐式标识字段（GB 45438-2025 元数据）

| 字段 | 写入值 |
|---|---|
| Label | `1`（含 AI 生成内容） |
| ContentProducer | 用预置图的成品：陶仙居门店图文工具（图像：ImageGen 生成；排版：本工具）。换上现场生成配图的图文：陶仙居门店图文工具（图像：SAIG <模型名> 现场生成；排版：本工具）。现场生成的配图原图：SAIG <模型名>（陶仙居门店图文工具调用） |
| ProduceID | `TXJ20-<成品>-v<版本>-<导出时间>-<4 位随机>`，每次导出唯一，写进导出记录与 PDF 版边信息行 |
| ReservedCode1 | `piece=<成品>;v=<版本>`；用了现场生成配图时追加 `;image=<配图 ProduceID>` |
| ContentPropagator / PropagateID / ReservedCode2 | 留空（由发布平台填写） |

读回方法：工作台「标识与来源」页把文件拖进读取框；或运行 `node scripts/20-export.mjs`，脚本在 Node 里重新解析每个导出文件。读取框只读，不提供删除或修改标识的功能。

## 六、没有用到的东西

- 没有门店实拍图。碗、江景、鱼籽、包装都是 AI 示意，发布前由店主核对。
- 没有明星肖像、网红形象、他人作品、他人商标或品牌。
- 没有从网上下载的图片或图标。

