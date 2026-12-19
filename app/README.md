# 陶仙居 · 可运行版本（SAIG #17–#21）

按仓库里的 Figma 原型（页面 70:2「T03 陶仙居」）实现的完整网页应用：**顾客手机端**（扫码点单、街坊会员）、**店主手机端**（语音记账、差评提醒）、**店主电脑工作台**（后厨、菜单、账本、评价、图文、会员）和 **Node 后端**（接口、数据、实时推送、登录），外加给评委用的 **演示导航页**。智能部分经后端调用 **SAIG 大模型（默认 qwen4-max）**，模型不可用时自动换成规则版本并在页面上标明。

订单、账目、会员、评价都是**模拟数据**：不接真实支付、外卖平台或微信，消息与回复都是「模拟发送」。菜品图和门店视觉为 AI 生成，页面与成品上都有标识。

## 快速开始

需要 Node 22 以上。

```bash
cd app
npm ci
npm run dev        # http://127.0.0.1:5181/ ，评委导航页 http://127.0.0.1:5181/guide.html
```

- `npm run demo`：现场演示用，监听局域网（固定端口 5181）。同一 Wi-Fi 下手机扫桌码就能点单，扫码页、会员页的二维码自动换成局域网地址。
- `npm run serve`（= `npm run build && npm start`）：生产方式，一个 Node 进程同时提供页面和接口，`HOST=0.0.0.0 PORT=8080 npm start` 可改地址。
- 数据保存在 `app/data/*.json`（已忽略，不提交）；`npm run seed` 重建全部示例数据，`node scripts/seed.mjs 17` 只重建一题。营业日期变了会自动重建今天的示例数据；`TXJ_TODAY=2026-12-18` 可固定日期，`TXJ_FREEZE=1` 关闭自动重建。

### 演示账户

店主页面需要登录（本机测试账户，口令只用于演示）：

| 账户 | 口令 | 说明 |
| --- | --- | --- |
| `taoxianju` | `txj-demo-2026` | 陶仙居店主，所有演示数据都在这个账户下 |
| `xiaodian` | `xd-demo-2026` | 示例小店店主，用来证明看不到、改不了陶仙居的数据（#18 红线） |

登录页和导航页右上角都有「使用演示店主账户登录」。顾客端不需要登录；会员号保存在顾客这台手机的浏览器里。

### 配置模型

复制 `.env.example` 为 `.env`，填 `SAIG_API_KEY`（`.env` 已被忽略，不会提交）。密钥只在服务端读取，顺序为：环境变量 → `.env` → macOS 钥匙串（只有 `SAIG_KEYCHAIN_ACCOUNT`、`SAIG_KEYCHAIN_SERVICE` 都填了才读）。没有密钥时各题自动走规则版本。`SAIG_DISABLED=1` 可临时关闭模型。

## 评委演示导航

打开 http://127.0.0.1:5181/guide.html 。布局与 5180 的导航页一致：左边是任务单原文、验收标准、红线、交付物和逐步讲稿，右边是演示画面。

- 点步骤卡片，右侧自动打开对应页面，手机页显示为 390 × 844 手机框，工作台显示为 1440 × 900。
- **双屏**（快捷键 D）：手机页和工作台并排，例如顾客下单的同时看后厨收单、店主改价的同时看顾客页变化。
- 「重置本题数据」把这一题的服务端数据和本机状态恢复到初始示例。
- 顶栏可以点「SAIG · qwen4-max 已连接」现场测模型，点「店主已登录」用演示账户登录。
- 快捷键：←/→ 切步骤，1–5 切题，D 双屏，T 计时，R 刷新，F 专注画面。

演示步骤写在 `public/docs/<题号>/guide.json`，改完执行 `npm run guide` 同步到 `public/guide-data.js`。

## 五道题

| 题 | 入口 | 说明与交付文档 |
| --- | --- | --- |
| #17 扫码点单智能体（A · 80） | 顾客 `#/m/menu?t=06`，问小陶 `#/m/chat`；后厨 `#/w/kitchen`，菜单 `#/w/menu`，桌码 `#/w/tables` | [说明](public/docs/17/说明.md)、[示例菜单](public/docs/17/示例菜单.md) |
| #18 店主语音记账和备料建议（B · 60） | 店主手机 `#/o/voice`；账本 `#/w/ledger`（日报 / 周报 / 备料建议），10 句测试 `#/w/ledger/test` | [说明](public/docs/18/说明.md)、[10 句语音记账测试](public/docs/18/10句语音记账测试.md)、[30 天模拟流水说明](public/docs/18/30天模拟流水说明.md) |
| #19 外卖评价回复助手（C · 40） | 评价 `#/w/reviews`，准确率 `#/w/reviews/accuracy`；差评提醒 `#/o/alerts` | [说明](public/docs/19/说明.md)、[分类准确率记录](public/docs/19/分类准确率记录.md)、[50 条模拟评价](public/docs/19/50条模拟评价.csv) |
| #20 鱼籽炸酱面门店海报和图文（C · 40） | 图文 `#/w/studio`，印刷品编辑 `#/w/studio/print/posterA`，六张图文 `#/w/studio/posts`，AI 标识 `#/w/studio/audit` | [说明](public/docs/20/说明.md)、[印刷说明](public/docs/20/印刷说明.md)、[素材来源与 AI 标识](public/docs/20/素材来源与AI标识.md)；印刷稿与源文件在 `../交付/20-鱼籽炸酱面门店海报和图文/`（`node scripts/20-export.mjs` 重新导出） |
| #21 老顾客复购助手（B · 60） | 顾客 `#/m/club`；复购看板 `#/w/members` | [说明](public/docs/21/说明.md)、[会员规则](public/docs/21/会员规则.md)、[复购率口径与核对](public/docs/21/复购率口径与核对.md) |

每题 5 张关键截图在 `../交付/<题号>-<题名>/截图/`（高清）和 `public/shots/<题号>/`（导航页用）。

## 结构

```
浏览器 ──hash 路由──▶ src/main.jsx ── m/* 顾客手机端 · o/* 店主手机端 · w/* 店主工作台
   │                     src/m17 … src/m21  各题页面；src/ui 共用界面（色板来自设计稿）
   ├─ fetch /api/app/*  ─▶ server/app.mjs 路由 ─▶ server/routes/r17 … r21.mjs
   │                           ├─ server/store.mjs  JSON 文件存储（原子写入）
   │                           ├─ server/auth.mjs   店主登录（scrypt 口令、HttpOnly 会话）
   │                           ├─ server/lib/pricing.mjs  服务端按当前菜单重算金额、会员券与积分
   │                           └─ server/guard.mjs  极限词 / 功效词、个人信息打码
   ├─ EventSource /api/app/events ─▶ server/bus.mjs  实时推送（后厨新单、菜单改价售罄、差评提醒）
   └─ fetch /api/ai/*   ─▶ server/tasks/t17 … t21.mjs ─▶ server/saig.mjs ─▶ SAIG（qwen4-max）
```

- 开发时后端以 Vite 中间件运行（改 `server/` 不用重启）；生产时 `server/index.mjs` 同时提供 `dist/` 和接口。
- 金额一律由服务端按当前菜单计算，下单时价格变了或售罄会返回 409，让顾客重新确认；订单保存价格快照。
- 模型只负责「说话」和「理解」：推荐、拆分语音、分类评价、起草回复和文案。金额、是否发送、是否入账都由代码和店主决定；模型输出要过菜单校验、红线词过滤和个人信息打码。
- 店主数据（后厨、账本、评价、会员统计）全部要求登录，并且只按当前店主读写。

## 检查

- `npm test`：单元测试（规则版本，不调用模型）。
- `npm run check`：单元测试 + 各题端到端检查（`scripts/check-17.mjs` … `check-21.mjs`，需要服务在运行，用 Chrome）。
- `npm run shots`：按各题 guide.json 导出关键截图，`ONLY=17,21` 只导出部分题。
