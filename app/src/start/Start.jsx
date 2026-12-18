// 演示目录（对应 Figma「00 陶仙居 · 青花江城 ｜ 交互演示目录」）：五个场景入口 + 店主快捷入口。
import React from "react";
import { ArrowRight } from "lucide-react";
import { go } from "../lib/router.js";
import { AiPill } from "../ui/ai-ui.jsx";
import "./start.css";

const SCENES = [
  ["17", "扫码点单", "从 06 桌到后厨", "xiaotao", "m/menu", { t: "06" }],
  ["18", "语音账本", "收支日报与明日备料", "ledger", "o/voice"],
  ["19", "评价回复", "由店主确认后再发出", "shop", "w/reviews"],
  ["20", "门店图文", "两张海报与六张图文", "scallion", "w/studio"],
  ["21", "街坊会员", "入会、核销与一键退订", "gift", "m/club"],
];
const QUICK = [
  ["后厨看板", "w/kitchen"],
  ["改价售罄", "w/menu"],
  ["桌码二维码", "w/tables"],
  ["经营日报", "w/ledger"],
  ["差评提醒", "o/alerts"],
  ["复购统计", "w/members"],
];

export function Start({ missing }) {
  return (
    <div className="start">
      <header className="start__hero">
        <div className="start__brand">
          <img src="art/logo-ink.png" alt="陶仙居" />
          <span className="seal">陶</span>
        </div>
        <p className="start__name">鱼 籽 炸 酱 面</p>
        <p className="start__sub">青花江城 / 顾客点单 · 店主工作台</p>
      </header>
      <section className="start__body">
        <div className="start__h">
          <h2>选择一个场景开始体验</h2>
          <span className="muted">
            <AiPill /> 模拟数据 · 图片由 AI 生成
          </span>
        </div>
        {missing && <p className="start__miss">没有找到页面「{missing}」，请从下面的入口进入。</p>}
        <div className="start__deck">
          {SCENES.map(([n, t, s, icon, p, q]) => (
            <button key={n} className="scene" onClick={() => go(p, q)}>
              <span className="scene__n"># {n}</span>
              <img src={`art/icon/${icon}.png`} alt="" />
              <b>{t}</b>
              <span className="scene__s">{s}</span>
              <span className="scene__go">
                进入体验 <ArrowRight size={16} />
              </span>
            </button>
          ))}
        </div>
        <div className="start__quick">
          <b>店主快捷入口</b>
          {QUICK.map(([t, p]) => (
            <button key={p} onClick={() => go(p)}>
              {t}
            </button>
          ))}
          <a className="start__guide" href="guide.html">
            评委演示导航 ↗
          </a>
        </div>
      </section>
    </div>
  );
}
