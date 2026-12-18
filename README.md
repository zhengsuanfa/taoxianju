# 陶仙居 · 青花江城

陶仙居鱼籽炸酱面的顾客小程序与店主工作台设计，覆盖 SAIG #17–21。可以从 06 桌点一碗面开始，跟着同一笔订单切换到后厨，再看店主如何记账、备料和处理评价。

[查看 8 张原型截图](figma/screens) · [打开 Figma 演示](https://www.figma.com/proto/o9pyJblk2NvUkRUOFDsgUY/%E6%95%B0%E5%91%BD%E7%A7%91%E6%8A%80?page-id=70%3A2&node-id=93-81&starting-point-node-id=93%3A81&scaling=scale-down&content-scaling=fixed) · [分步演示路线](figma/原型演示路线.md) · [下载完整资料](https://github.com/zhengsuanfa/taoxianju/archive/refs/heads/main.zip)

![五个场景的交互演示目录](figma/screens/start.png)

## 顾客与店主视角

| 扫码点单 | 语音记账 | 街坊会员 |
| :---: | :---: | :---: |
| ![06 桌扫码点单](figma/screens/home.png) | ![店主语音记账](figma/screens/voice.png) | ![自愿加入会员](figma/screens/join.png) |

| 场景 | 体验路线 | 电脑端截图 |
| --- | --- | --- |
| [#17 扫码点单](previews/17-扫码点单智能体) | 问小陶 → 加卤蛋 → 核对 20 元订单 → 后厨接单与出餐 | [后厨工作台](figma/screens/kitchen.png) |
| [#18 记账与备料](previews/18-语音记账与备料) | 语音录入 → 分笔核对 → 日报、周报 → 明日备料 | [经营日报](figma/screens/day.png) |
| [#19 评价回复](previews/19-外卖评价回复助手) | 差评提醒 → 编辑草稿 → 店主确认 → 模拟回执 | [评价管理](figma/screens/inbox.png) |
| [#20 门店图文](previews/20-门店海报和图文) | 2 张海报、1 张菜单、6 张图文与[配文](previews/小红书图文文案.txt) | [图文管理](figma/screens/gallery.png) |
| [#21 熟客复购](previews/21-老顾客复购助手) | 自愿入会 → 生日券核销 → 单独授权提醒或退订 → 查看复购率 | [复购看板预览](previews/21-老顾客复购助手/05-复购看板.png) |

## 查看与交接

- **无需 Figma**：直接查看仓库截图，或下载 ZIP 并解压，保留目录结构。用浏览器打开 `previews/预览总览.html` 浏览 29 张方案图，打开 `refined/精修对比.html` 查看三组精修前后对比。
- **交互演示**：使用有权限的 Figma 账号打开[演示路线](figma/原型演示路线.md)中的入口。原型包括 73 个画面和 8 个入口。手机端点右上角胶囊、电脑端点左上角店招可返回目录。
- **设计交接**：参见[设计说明与算例](previews/设计说明.md)、[图层构建源码](figma/source/layout.mjs)、[原型索引](figma/原型索引.json)与[回读核对记录](figma/Figma回读核对.json)。早期预览与原型有差异时，以原型为准。

图层源码供 Figma 插件开发环境参考，并非可直接安装的插件或原生 .fig 文件。按 `assets` 顺序导入 10 张图片，向 `layout(figma, pageId, hashes)` 传入空白页面 ID 和图片哈希，可生成图层并返回画板及待绑定跳转。索引中的原始节点 ID 仅适用于原稿；重建时需使用新节点 ID 绑定交互。

本仓库是**设计与交互原型**，不是已上线的点单系统。订单、账目、会员和评价均为模拟数据，不会真实收款、录音或发消息。图片含 AI 生成素材，图文为视觉预览，不是印刷分层原稿。
