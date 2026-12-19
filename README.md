# 陶仙居 · 青花江城 · 鱼籽炸酱面小店的点单、记账、评价、图文和会员助手

陶仙居是一家鱼籽炸酱面小店。这个项目给它做了一套网页应用：顾客扫桌码点单、自愿加入街坊会员；店主用手机语音记账、接收差评提醒，在电脑工作台看后厨、账本和备料建议，回复外卖评价，做海报和小红书图文，查看老顾客复购。智能部分由后端调用 SAIG 大模型，模型不可用时自动换成规则版本，页面上会标明。

订单、账目、评价、会员都是模拟数据，不接真实支付、外卖平台或微信。SAIG 黑客松 · 赛题 #17–#21。

| 评审入口 | 地址 |
|---|---|
| 在线演示 | https://taoxianju.netlify.app |
| 代码仓库 | https://github.com/zhengsuanfa/taoxianju/tree/saig-t03-app |
| 演示视频 | 见下方「赛题对应」 |
| 评委页面 | https://taoxianju.netlify.app/guide.html （评委演示导航：任务单、验收标准、逐步讲稿，右侧打开对应页面） |

## 赛题对应

| 赛题 | 做了什么 | 演示入口 | 演示视频 |
|---|---|---|---|
| #17 扫码点单智能体 | 顾客扫桌码点单、问小陶推荐，订单实时进后厨；金额只由后端计算，改价和售罄即时推送到顾客手机 | 顾客 [`#/m/menu?t=06`](https://taoxianju.netlify.app/#/m/menu?t=06)，后厨 [`#/w/kitchen`](https://taoxianju.netlify.app/#/w/kitchen) | [观看](https://bcn0wztihsfk.feishu.cn/file/IyBbbCV5SoAyG5xbTWicFjbMnxc) |
| #18 店主语音记账和备料建议 | 一句话拆成多笔账，逐笔核对后入账；日报、周报和明日备料建议；账目只有店主本人看得到 | 店主手机 [`#/o/voice`](https://taoxianju.netlify.app/#/o/voice)，账本 [`#/w/ledger`](https://taoxianju.netlify.app/#/w/ledger) | [观看](https://bcn0wztihsfk.feishu.cn/file/XiaVbUr3go83KGxmC1tcK8nznCb) |
| #19 外卖评价回复助手 | 50 条模拟评价自动分类，差评实时提醒，按语气起草回复，店主确认后才模拟发送 | 评价 [`#/w/reviews`](https://taoxianju.netlify.app/#/w/reviews)，差评提醒 [`#/o/alerts`](https://taoxianju.netlify.app/#/o/alerts) | [观看](https://bcn0wztihsfk.feishu.cn/file/Q9wjbDYz9olPOKxyDYfcVRtLnm7) |
| #20 鱼籽炸酱面门店海报和图文 | 两张海报、一张门店菜单和 6 张小红书图文；印前检查通过才可交印，成品都带 AI 标识 | 图文 [`#/w/studio`](https://taoxianju.netlify.app/#/w/studio) | [观看](https://bcn0wztihsfk.feishu.cn/file/GpO0bwMF9oZhj6x0XG7cPxoQnag) |
| #21 老顾客复购助手 | 一键自愿入会、优惠核销、只给同意的人发提醒、一键退订，复购率口径可核对 | 顾客 [`#/m/club`](https://taoxianju.netlify.app/#/m/club)，复购看板 [`#/w/members`](https://taoxianju.netlify.app/#/w/members) | [观看](https://bcn0wztihsfk.feishu.cn/file/SztfbdLO3otdNXx5AXfchybTndg) |

店主页面（`#/o/*`、`#/w/*`）需要登录，登录页和评委导航页右上角都有「使用演示店主账户登录」。每道题的完整入口和交付文档见 [app/README.md](app/README.md) 的「五道题」一节。

## 功能亮点

### #17 扫码点单智能体

- 扫码即点：桌码带桌号，顾客打开就能点；订单经实时推送进后厨看板，响铃、可自动打印小票，记录扫码、提交、收单三个时间，录制实测扫码到收单 29 秒。
- 金额只认后端：确认页和下单都由后端计价，前端须带上看到的价格，价格变了返回 409、必须按新价确认；订单存价格快照，改价前的单仍按原价。
- 店主改价、标售罄后即时推送到正在点单的手机：确认页锁住「确认下单」并提示改价，售罄菜不刷新即灰显。
- 问小陶：SAIG qwen4-max 只在服务端调用，按实时菜单和预算推荐（如 20 元内配鱼籽炸酱面＋卤蛋），回复过滤极限词，模型不可用时规则兜底。
- 老人也会用：一键大字版（加号按钮 52 像素）、可朗读菜单；单元测试 19 项、端到端检查 25 项全部通过。

### #18 店主语音记账和备料建议

- 一句话记多笔账：店主说「今天进猪肉三百元，面粉一百八十元」，拆成 2 笔采购共 ¥480，核对页逐笔确认后才入账，规则识别与 SAIG 交叉核对。
- 10 句语音记账测试（含阿拉伯数字、无标点等说法）：规则版与模型版均 10/10，页面与服务端记录一致。
- 日报、周报可核算：日收入 ¥1,620 = 60×18 + 30×14 + 10×12；7 天收入 ¥10,160、支出 ¥2,980、630 碗，并注明「收支差额不等于利润」。
- 备料建议说得出理由：近 7 天日均 90 碗 × 小雨系数 0.9 = 81 碗，折算鲜面 12.15 千克、鱼籽 384 克，参考近 30 天雨天日均 83 碗；店主确认后才保存。30 天流水为模拟数据。
- 账只有店主本人看得到：另一家店只看到自己的 2 笔，改、删陶仙居的账均返回 404；单元测试 14 项、端到端检查 43 项全部通过。

### #19 外卖评价回复助手

- 50 条模拟外卖评价导入即分类（好评 36、中评 9、差评 5），能识别五星抱怨和反话；规则版与 SAIG 复核均 50/50，留出 20 条也是 20/20，准确率记录可复现。
- 差评实时提醒：导入或新到差评即推送到店主手机（新差评实测 11 毫秒），导入时就隐去手机号、门牌等个人信息，原文不保存。
- 回复得体不套话：SAIG 按语气起草，针对具体问题（如少送卤蛋）给出处理办法；内置 25 条套话黑名单，与既有回复相似度 ≥ 60% 标「很像」。
- 必须店主确认才发出：预览先过发送前检查（含个人信息时返回 422），通过后签发 5 分钟一次性确认码，店主确认后才模拟发送并生成回执，全程留痕。
- 红线：要求「帮我写条好评」被拒绝并记录；单元测试 17 项、端到端检查 43 项全部通过。

### #20 鱼籽炸酱面门店海报和图文

- 海报两张（A2 420×594 mm）和门店菜单（A3 297×420 mm），四边 3 mm 出血，印前检查 15 项全部通过才显示「可交印」。
- 印刷 PDF 含出血 426×600 mm，文字转曲，AI 底图 150 dpi 不放大；菜单 8 个价格与店内菜单逐个一致。
- 6 张小红书图文 1080×1440，一键打包 ZIP，配文都写明「配图为 AI 生成」，复制即可发布。
- AI 标识齐全：9 件成品都有显式「AI 生成」角标（字高为最短边 5.3%），PDF、PNG 写入 AIGC 隐式标识（Label=1、ProduceID）并读回校验，一键自检 18/18。
- 红线与模型：输入「最正宗」等极限词即标红、禁止保存和导出；SAIG qwen4-max 写 3 个版本文案，模型不可用时规则兜底；单元测试 11 项、端到端检查 53 项全部通过。

### #21 老顾客复购助手

- 自愿入会：点 1 次即入会，不填个人信息；入会不等于订阅，所有提醒默认关闭，店主端记录每一次同意。
- 优惠核销算得清：¥20 的单用满 18 减 5 生日券、100 积分抵 1 元，实付 ¥14；积分 120 − 100 + 14 = 34；同一张券再用被后端拒绝。
- 只给同意的人发提醒：SAIG 起草文案，发送前逐个读同意记录，238 位会员中 54 位发送、184 位拦截；不在顾客选定时段的排队到 11:00。
- 一键退订立即生效：排队中的提醒作废，积分不受影响，店主发送记录实时显示「退订作废」。
- 复购率口径透明：近 30 天 76 ÷ 200 = 38%，剔除取消 6 笔、全额退款 6 笔，与逐笔复算一致；新会员首单后实时变为 76 ÷ 201 = 37.8%。单元测试 16 项、端到端检查 18 项全部通过。

## 快速开始

可运行的应用都在 `app/` 目录。除了 `git clone`，下面的命令都在 `app/` 下执行。

### 环境要求

- Node.js 22 或更高（见 `app/package.json` 的 `engines`）和 npm。
- 端到端检查和截图脚本要用本机安装的 Google Chrome（Playwright 的 `chrome` 通道）。
- 模型密钥可选。没有密钥时各题走规则版本，功能照常可用。
- 语音录入和朗读用的是浏览器自带能力，需要浏览器支持并允许麦克风；不支持时页面换成打字输入。

### 安装与启动

```bash
git clone -b saig-t03-app https://github.com/zhengsuanfa/taoxianju.git
cd taoxianju/app
npm ci
npm run dev
```

启动后打开：

- http://127.0.0.1:5181/ ：演示目录，从这里进入顾客端、店主手机端和店主工作台。
- http://127.0.0.1:5181/guide.html ：评委演示导航页。点步骤卡片，右侧打开对应页面；按 D 可以把手机页和工作台并排显示。

其他命令：

| 命令 | 作用 |
|---|---|
| `npm run demo` | 现场演示用，监听局域网，固定端口 5181。同一 Wi-Fi 下手机扫桌码就能点单，二维码自动换成局域网地址 |
| `npm run build` | 生成评委导航数据，构建页面到 `dist/` |
| `npm start` | 生产方式：一个 Node 进程同时提供 `dist/` 页面和接口，默认 127.0.0.1:5181，可用 `HOST`、`PORT` 修改 |
| `npm run serve` | 等于先 `npm run build` 再 `npm start` |
| `npm run guide` | 改完 `public/docs/<题号>/guide.json` 后，同步到 `public/guide-data.js` |
| `npm run seed` | 重建全部示例数据 |
| `npm run shots` | 按各题 guide.json 导出关键截图，`ONLY=17,21` 只导出部分题 |
| `npm run deliver` | 整理交付文件夹（写到仓库根目录的 `交付/`，该目录不在 Git 里） |

店主登录：仓库内置两个本机演示账户，一个是陶仙居店主，一个是用来验证数据隔离的示例小店店主。账户名和口令见 [app/README.md](app/README.md) 的「演示账户」，只用于演示。

### 配置

密钥只放在本地 `app/.env`（已被 `app/.gitignore` 忽略，不进 Git），或者放在服务器、Netlify 的环境变量里。服务端读取顺序：进程环境变量 → `app/.env` → macOS 钥匙串（`SAIG_KEYCHAIN=off` 可关闭）。前端拿不到密钥，`/api/ai/status` 只返回模型名和接口域名。

`app/README.md` 里提到的 `.env.example` 模板被根目录 `.gitignore` 的 `.env.*` 规则忽略了，GitHub 上没有这个文件。需要时按下表在 `app/` 下新建 `.env`。

| 变量 | 用途 |
|---|---|
| `SAIG_API_KEY` | SAIG 模型密钥。不填时各题走规则版本 |
| `SAIG_BASE_URL` | OpenAI 兼容接口地址，不填用代码里的默认地址 |
| `SAIG_MODEL` | 默认模型，不填为 qwen4-max |
| `SAIG_FAST_MODEL`、`SAIG_VISION_MODEL`、`SAIG_IMAGE_MODEL` | 可选，分场景换模型，前两个不填时同 `SAIG_MODEL` |
| `LLM_BASE_URL`、`LLM_MODEL`、`LLM_API_KEY` | 可选，换成其他 OpenAI 兼容服务时用，`SAIG_*` 优先 |
| `SAIG_TIMEOUT_MS`、`SAIG_STREAM_TIMEOUT_MS`、`SAIG_VISION_TIMEOUT_MS`、`SAIG_IMAGE_TIMEOUT_MS` | 可选，各类调用的超时 |
| `SAIG_MAX_CONCURRENCY`、`SAIG_MAX_QUEUE`、`SAIG_RATE_LIMIT_PER_MIN` | 可选，并发数、排队数、每个 IP 每分钟请求上限 |
| `SAIG_DISABLED` | 设为 `1` 时临时关闭模型，全部走规则版本 |
| `SAIG_KEYCHAIN` | 设为 `off` 时不读 macOS 钥匙串 |
| `SAIG_ALLOW_REMOTE_CHAT` | 设为 `1` 时允许非本机访问通用对话接口（默认只对本机开放） |
| `SAIG_LOG` | 设为 `off` 时关闭模型调用日志 |
| `HOST`、`PORT` | `npm start` 的监听地址和端口 |
| `TXJ_DATA_DIR` | 数据目录，默认 `app/data/` |
| `TXJ_TODAY` | 固定营业日期，例如 `2026-12-18` |
| `TXJ_FREEZE` | 设为 `1` 时营业日期变化也不自动重建示例数据 |

### 停止与重置

- 在运行 `npm run dev` 或 `npm start` 的终端按 Ctrl+C 停止。
- 评委导航页每道题都有「重置本题数据」，把这道题的服务端数据和本机状态恢复到初始示例。
- `npm run seed` 重建全部示例数据；`node scripts/seed.mjs 17` 只重建一道题（参数可写 `all`、`17`–`21`）。
- 数据保存在 `app/data/*.json`（已忽略，不提交）。示例数据按「今天」生成，营业日期变了会自动重建当天的数据。
- 顾客端的会员号和「我的订单」保存在顾客手机的浏览器里，清除浏览器数据后就没有了。

## 测试

在 `app/` 目录下：

| 命令 | 内容 | 最近结果 |
|---|---|---|
| `npm test` | 5 个单元测试文件（`test/*.test.mjs`），规则版本，不调用模型，数据写在临时目录 | 2026-12-19 本地运行：77 项全部通过 |
| `npm run check` | 单元测试 + 各题端到端检查（`scripts/check-17.mjs` … `check-21.mjs`）。要先启动服务（默认 http://127.0.0.1:5181/ ，可用 `BASE` 指定），用真实 Chrome 点击页面 | 见下表 |

| 赛题 | 单元测试 | 端到端检查 | 说明文档 |
|---|---|---|---|
| #17 | 19 项 | 25 项 | [17/说明.md](app/public/docs/17/说明.md) |
| #18 | 14 项 | 43 项 | [18/说明.md](app/public/docs/18/说明.md) |
| #19 | 17 项 | 43 项 | [19/说明.md](app/public/docs/19/说明.md) |
| #20 | 11 项 | 53 项 | [20/说明.md](app/public/docs/20/说明.md) |
| #21 | 16 项 | 18 项 | [21/说明.md](app/public/docs/21/说明.md) |

- 端到端检查这次没有重跑。上表数字取自 2026-12-19 的提交材料，和「功能亮点」一致，当时全部通过。#19 说明文档里写的是 44 项，#20 说明文档没有写数量。
- 第 18 题加 `AI=1` 运行 `scripts/check-18.mjs`，会再逐句跑一遍模型版的 10 句测试；第 20 题加 `MENU_LIVE=1` 会真改一次菜单价再改回。
- 准确率记录：[10 句语音记账测试](app/public/docs/18/10句语音记账测试.md)（2026-12-18 实测，规则版、模型版都是 10/10）；[评价分类准确率记录](app/public/docs/19/分类准确率记录.md)。

## 架构与目录

一个 Vite + React 前端，一个 Node 后端。开发时后端作为 Vite 中间件跑在同一个进程里，改 `server/` 不用重启；生产时 `server/index.mjs` 同时提供 `dist/` 页面和接口；线上由一个 Netlify Function 承载全部接口。页面用 hash 路由：`#/m/*` 是顾客手机端，`#/o/*` 是店主手机端，`#/w/*` 是店主电脑工作台。前端不直接读写数据，只调自己的后端接口。

```
浏览器 ──hash 路由──▶ src/main.jsx ── m/* 顾客手机端 · o/* 店主手机端 · w/* 店主工作台
   ├─ fetch /api/app/*  ─▶ server/routes/r17 … r21.mjs（业务接口）
   │                        ├─ server/store.mjs         JSON 文件存储（原子写入）
   │                        ├─ server/auth.mjs          店主登录
   │                        ├─ server/lib/pricing.mjs   服务端计价、会员券与积分
   │                        └─ server/guard.mjs         极限词、功效词过滤，个人信息打码
   ├─ EventSource /api/app/events ─▶ server/bus.mjs    实时推送（后厨新单、改价售罄、差评提醒）
   └─ fetch /api/ai/*   ─▶ server/tasks/t17 … t21.mjs ─▶ server/saig.mjs ─▶ SAIG 模型
```

```
taoxianju/
├── app/                      可运行应用
│   ├── src/                  前端：main.jsx 入口；m17–m21 各题页面；ui/ 共用界面；lib/ 路由、接口、语音
│   ├── server/               后端：api.mjs 总入口；routes/ 业务接口；tasks/ 模型任务；seed/ 示例数据
│   ├── public/               art/ AI 生成图；docs/ 各题说明和导航步骤；shots/ 关键截图；guide.html 评委导航页
│   ├── test/                 单元测试（node --test）
│   ├── scripts/              种子、端到端检查、截图、#20 导出、video/ 演示视频录制
│   ├── netlify/functions/    线上版的接口 Function
│   └── netlify.toml          Netlify 构建配置
├── figma/                    Figma 原型截图、图层源码、原型索引、回读核对
├── previews/                 29 张设计预览图和设计说明
└── refined/                  三组精修前后对比
```

目录归属、路由写法、后端约定见 [app/开发约定.md](app/开发约定.md)。

## SAIG 大模型与外部服务

模型都在服务端调用，统一经过 `server/saig.mjs`（OpenAI 兼容接口），默认模型 qwen4-max。提示词写在 `server/tasks/`，前端只调 `/api/ai/task/<名称>`。

| 赛题 | 模型做什么 |
|---|---|
| #17 | 问小陶：按实时菜单和预算推荐菜品（任务 `order.chat`） |
| #18 | 把一句话拆成多笔账，和规则识别交叉核对；用大白话解释备料理由 |
| #19 | 复核评价分类（`review-classify`），按语气起草回复（`review-reply`） |
| #20 | 写 3 个版本的海报和图文文案（`studio.copy`） |
| #21 | 起草会员提醒文案（`member.remind`） |

- 降级：没配密钥、`SAIG_DISABLED=1`、超时、断网、返回格式不对时，自动换成规则版本。接口返回 `source: "ai"` 或 `"rule"`，页面用徽标标明来源，规则版本写明原因。
- 重试与限流：只对限流、上游 5xx、网络抖动、空回复、JSON 残缺重试 1 次；默认并发 4、排队 24、每个 IP 每分钟 90 次。
- 模型只负责「说话」和「理解」。金额、是否入账、是否发送由代码和店主决定；模型输出要过菜单校验、红线词过滤和个人信息打码。
- 默认关闭：通用对话接口 `/api/ai/chat` 只对本机开放。配置里有图像模型变量，但页面运行时不调用图像生成；菜品图和门店视觉是事先用 ImageGen 生成后放进仓库的。
- 其他外部服务：
  - 浏览器自带的语音识别和朗读（#17 小陶按住说话、听菜单；#18 语音记账）。没有接付费语音识别。
  - Open-Meteo 天气预报（#18 备料，可选）。默认用店主设定的模拟天气；选实时预报时 3 秒超时，失败回到店主设定并写明原因。
  - 没有接真实支付、外卖平台、微信或短信。
  - 演示视频录制工具（`app/scripts/video/`）另用豆包语音合成配音，只在录视频时使用，应用本身不调用。见 [录制说明](app/scripts/video/README.md)。

## 线上演示版

- 地址：https://taoxianju.netlify.app ，评委导航页 https://taoxianju.netlify.app/guide.html 。
- 形态：不是静态回放，和本地是同一份代码。`npm run build` 生成的静态页面加一个 Netlify Function（[app/netlify/functions/api.mjs](app/netlify/functions/api.mjs)）承载全部 `/api/*`，构建配置见 [app/netlify.toml](app/netlify.toml)。
- 模型：密钥只放在 Netlify 环境变量。2026-12-19 查看线上 `/api/ai/status`：已配置，模型 qwen4-max。
- 数据：放在函数实例的临时目录里，第一次请求时按示例数据生成，实例被回收后回到初始示例。
- 和本地完整版的区别：
  - 数据不持久，见上一条。
  - 数据和实时推送都在单个函数实例里。请求落到不同实例时，可能看不到刚写入的数据或收不到推送（根据代码推断，没有在线上逐项验证）。手机和电脑同时在线的联动演示，建议用本地 `npm run dev` 或 `npm run demo`。
  - 通用对话接口 `/api/ai/chat` 只对本机开放，线上不可用；各题功能走 `/api/ai/task/*`，不受影响。
  - 桌码和会员页的二维码直接指向线上地址，手机可以扫。
  - 代码里没有专门为线上版禁用的按钮。

## 安全、隐私与红线

- 密钥：只在服务端读取，不进 Git、不进前端、不打印。本地放 `app/.env`（已忽略），线上放 Netlify 环境变量。
- 店主登录：口令用 scrypt 加盐哈希保存，会话号放在 HttpOnly Cookie 里。后厨、账本、评价、会员统计等店主数据都要求登录，只按当前店主读写；另一家店的账户改、删陶仙居的账一律返回 404。演示账户只用于演示。
- 金额：一律由服务端按当前菜单计算，订单保存价格快照，模型不决定金额。
- 个人信息：评价导入时就隐去手机号、门牌等信息，原文不保存；回复里含个人信息时发送前检查会拦下。入会不填个人信息，会员号只存在顾客手机的浏览器里。
- 同意：入会不等于订阅，所有提醒默认关闭；只给同意的人发提醒，退订立即生效；店主端记录每一次同意。
- 发送：评价回复和会员提醒都是「模拟发送」。评价回复必须店主确认（一次性确认码）后才发出，全程留痕。
- 演示数据：订单、30 天账目流水、50 条评价、会员都是模拟数据，页面上如实标注。
- 内容红线：不写「最正宗」「第一」等极限词和功效说法（`server/guard.mjs`）；#19 拒绝「帮我写条好评」这类要求并记录；#20 成品都有显式「AI 生成」角标和隐式 AIGC 标识，标识不能关闭；菜品图和门店视觉是 AI 生成的示意，不是门店实拍；不用明星肖像和他人作品。

## 依赖与许可

运行环境 Node.js 22 及以上。具体版本见 `app/package.json` 和 `app/package-lock.json`。

| 依赖 | 用途 | 许可 |
|---|---|---|
| react、react-dom | 前端界面 | MIT |
| lucide-react | 图标 | ISC |
| pdf-lib、@pdf-lib/fontkit | #20 导出印刷 PDF | MIT |
| jszip | #20 图文打包 ZIP | MIT 或 GPL-3.0-or-later（二选一） |
| qrcode | 桌码、会员页、海报二维码 | MIT |
| vite、@vitejs/plugin-react（开发） | 开发服务器与构建 | MIT |
| playwright（开发） | 端到端检查、截图、录视频 | Apache-2.0 |

- 字体：马善政毛笔楷书（Ma Shan Zheng）、思源黑体（Noto Sans SC），都是 SIL Open Font License 1.1，许可文本见 [OFL-MaShanZheng.txt](app/src/m20/fonts/OFL-MaShanZheng.txt)、[OFL-NotoSansSC.txt](app/src/m20/fonts/OFL-NotoSansSC.txt)。
- 图片：菜品图和门店视觉为 AI 生成，来源和标识见 [素材来源与AI标识](app/public/docs/20/素材来源与AI标识.md)。
- 本仓库没有附 LICENSE 文件。

## 已知限制

- 线上版数据不持久，多实例时可能看不到刚写的数据或收不到推送，见「线上演示版」。
- 没有接真实支付，也不是微信小程序：扫码打开的是网页，结算方式是到店付款。
- 小票用浏览器打印。要无人值守自动出票，需要在店里电脑上设默认打印机并开启浏览器静默打印。
- 语音识别依赖浏览器：Chrome、Edge、安卓多数浏览器可用，iOS Safari 部分可用，微信内置浏览器视版本而定；不支持时换成打字。
- 桌码在 127.0.0.1 地址下手机扫不开，现场演示请用 `npm run demo`。
- 「我的订单」和会员号只存在顾客手机的浏览器里，换手机要重新入会，没有找回功能。
- #18：收支差额不等于利润；备料建议是估算，不承诺第二天的实际销量；没有接收银机、外卖平台或进货系统。
- #19：分类准确率是在自建样本上测的，真实评价会低一些；拒写好评的规则偶尔会误拦正常要求，换个说法即可；差评提醒需要手机页面保持打开，没有接短信或微信通知。
- #20：颜色是屏幕 RGB，没有做 CMYK 分色，交印前要由印厂转换并出数码样；AI 原图等效约 151–155 dpi；海报上的点单二维码默认关闭，正式印刷前要换成门店公网地址；隐式标识用别的软件另存或上传平台后可能被去掉。
- #21：「微信服务通知」是模拟发送，真实上线要接入微信订阅消息并让顾客再授权一次。
- 演示数据存在 JSON 文件里，没有做云端备份。

## 附录

### 设计与交互原型（figma/、previews/、refined/）

`app/` 是按这套原型实现的可运行版本。`figma/`、`previews/`、`refined/` 是设计与交互原型，只有图和说明，不能运行。早期预览与原型有差异时，以原型为准。

[查看 8 张原型截图](figma/screens/) · [打开 Figma 演示](https://www.figma.com/proto/o9pyJblk2NvUkRUOFDsgUY/%E6%95%B0%E5%91%BD%E7%A7%91%E6%8A%80?page-id=70%3A2&node-id=93-81&starting-point-node-id=93%3A81&scaling=scale-down&content-scaling=fixed) · [分步演示路线](figma/原型演示路线.md) · [下载本分支全部文件](https://github.com/zhengsuanfa/taoxianju/archive/refs/heads/saig-t03-app.zip)

![五个场景的交互演示目录](figma/screens/start.png)

| 扫码点单 | 语音记账 | 街坊会员 |
| :---: | :---: | :---: |
| ![06 桌扫码点单](figma/screens/home.png) | ![店主语音记账](figma/screens/voice.png) | ![自愿加入会员](figma/screens/join.png) |

| 场景 | 体验路线 | 电脑端截图 |
| --- | --- | --- |
| [#17 扫码点单](previews/17-扫码点单智能体/) | 问小陶 → 加卤蛋 → 核对 20 元订单 → 后厨接单与出餐 | [后厨工作台](figma/screens/kitchen.png) |
| [#18 记账与备料](previews/18-语音记账与备料/) | 语音录入 → 分笔核对 → 日报、周报 → 明日备料 | [经营日报](figma/screens/day.png) |
| [#19 评价回复](previews/19-外卖评价回复助手/) | 差评提醒 → 编辑草稿 → 店主确认 → 模拟回执 | [评价管理](figma/screens/inbox.png) |
| [#20 门店图文](previews/20-门店海报和图文/) | 2 张海报、1 张菜单、6 张图文与[配文](previews/小红书图文文案.txt) | [图文管理](figma/screens/gallery.png) |
| [#21 熟客复购](previews/21-老顾客复购助手/) | 自愿入会 → 生日券核销 → 单独授权提醒或退订 → 查看复购率 | [复购看板预览](previews/21-老顾客复购助手/05-复购看板.png) |

查看与交接：

- 不用 Figma：直接看仓库里的截图，或下载 ZIP 解压，保留目录结构。用浏览器打开 `previews/预览总览.html` 浏览 29 张方案图，打开 `refined/精修对比.html` 看三组精修前后对比。
- 交互演示：用有权限的 Figma 账号打开[演示路线](figma/原型演示路线.md)里的入口。原型有 73 个画面和 8 个入口。手机端点右上角胶囊、电脑端点左上角店招可以返回目录。
- 设计交接：见[设计说明与算例](previews/设计说明.md)、[图层构建源码](figma/source/layout.mjs)、[原型索引](figma/原型索引.json)和[回读核对记录](figma/Figma回读核对.json)。

图层源码供 Figma 插件开发环境参考，不是可以直接安装的插件，也不是原生 .fig 文件。按 `assets` 顺序导入 10 张图片，向 `layout(figma, pageId, hashes)` 传入空白页面 ID 和图片哈希，可以生成图层，并返回画板和待绑定的跳转。索引里的原始节点 ID 只适用于原稿，重建时要用新节点 ID 绑定交互。

原型里的订单、账目、会员和评价都是模拟数据，不会真实收款、录音或发消息。图片含 AI 生成素材；`previews/` 里的图文是视觉预览，不是印刷分层原稿。可交印的 PDF 由应用里的 #20 导出。

### 演示视频

每道题一支视频，录的是真实服务端、真实模型和真实 Chrome 点击，链接见「赛题对应」。录制脚本在 `app/scripts/video/`（`q17.mjs` … `q21.mjs`），方法见 [录制说明](app/scripts/video/README.md)。视频文件很大，不进仓库。
