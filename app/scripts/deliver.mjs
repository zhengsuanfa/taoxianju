// 整理交付目录 ../交付/：每题一个文件夹，放说明文档（来自 public/docs/<题号>/）和关键截图（npm run shots 生成），
// 再写一份总览 交付/README.md。#20 的印刷稿、源文件和图文由 scripts/20-export.mjs 导出到同一个文件夹。
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT = path.resolve(process.env.DELIVER || "../交付");
const TASKS = [
  ["17", "17-扫码点单智能体", "A · 80", "#/m/menu?t=06 · #/w/kitchen · #/w/menu"],
  ["18", "18-店主语音记账和备料建议", "B · 60", "#/o/voice · #/w/ledger"],
  ["19", "19-外卖评价回复助手", "C · 40", "#/w/reviews · #/o/alerts"],
  ["20", "20-鱼籽炸酱面门店海报和图文", "C · 40", "#/w/studio"],
  ["21", "21-老顾客复购助手", "B · 60", "#/m/club · #/w/members"],
];

const size = (p) => {
  if (!existsSync(p)) return 0;
  const st = statSync(p);
  if (!st.isDirectory()) return st.size;
  return readdirSync(p).reduce((n, f) => n + size(path.join(p, f)), 0);
};
const list = (p) => (existsSync(p) ? readdirSync(p).filter((f) => !f.startsWith(".")) : []);

const rows = [];
for (const [id, dir, level, entry] of TASKS) {
  const to = path.join(OUT, dir);
  mkdirSync(to, { recursive: true });
  for (const f of list(`public/docs/${id}`)) {
    if (f === "guide.json") continue;
    copyFileSync(`public/docs/${id}/${f}`, path.join(to, f));
  }
  const shots = list(path.join(to, "截图")).filter((f) => f.endsWith(".png"));
  const files = list(to).filter((f) => f !== "截图");
  rows.push({ id, dir, level, entry, shots, files, mb: (size(to) / 1048576).toFixed(1) });
  if (shots.length < 5) console.warn(`#${id} 只有 ${shots.length} 张截图，先运行 npm run shots`);
}

const md = [
  "# 陶仙居鱼籽炸酱面 · SAIG #17–#21 交付",
  "",
  "验收导师席：T03 小店与本地生活。可运行的网页应用在 `app/`（启动方法见 app/README.md），评委演示导航页为 `http://127.0.0.1:5181/guide.html`。",
  "",
  "订单、账目、会员、评价均为模拟数据，不接真实支付、外卖平台或微信；菜品图与门店视觉为 AI 生成，页面与成品上均有标识。",
  "",
  "| 题 | 难度 | 主要页面 | 本文件夹 |",
  "| --- | --- | --- | --- |",
  ...rows.map((r) => `| [#${r.id}](${encodeURI(r.dir)}/) | ${r.level} | \`${r.entry}\` | ${r.files.join("、")}；截图 ${r.shots.length} 张（${r.mb} MB） |`),
  "",
  "## 关键截图",
  "",
  ...rows.flatMap((r) => [`### ${r.dir}`, "", ...r.shots.map((s) => `- ${s.replace(/\.png$/, "")}`), ""]),
  "截图由 `app/` 下的 `npm run shots` 按各题 guide.json 自动生成（手机 1170 × 2532，电脑 2880 × 1800）。",
  "",
];
writeFileSync(path.join(OUT, "README.md"), md.join("\n"));
console.log("交付目录已整理：" + OUT);
for (const r of rows) console.log(`  #${r.id} ${r.dir} · 文档 ${r.files.length} · 截图 ${r.shots.length} · ${r.mb} MB`);
