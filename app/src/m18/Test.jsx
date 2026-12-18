// 验收「10 句语音记账准确 ≥ 9 句」：一键跑规则版和模型版，逐句 ✓ / ✗；可朗读句子，或用麦克风读出来走真实语音识别。
import React, { useEffect, useRef, useState } from "react";
import { Volume2, ArrowLeft, FileText } from "lucide-react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { speak, canSpeak, useListen, canListen } from "../lib/speech.js";
import { OwnerShell } from "../ui/owner.jsx";
import { Btn, Loading, Empty, cx } from "../ui/kit.jsx";
import { AiBadge, useAiStatus } from "../ui/ai-ui.jsx";
import { TYPE, yuan, fmt, MicIcon } from "./shared.jsx";
import "./m18.css";

const MENU_NAME = { yuzi: "鱼籽炸酱面", classic: "经典炸酱面", scallion: "葱油拌面", egg: "卤蛋", cucumber: "拍黄瓜", plum: "酸梅汤" };

function Line({ e }) {
  const t = TYPE[e.type] || TYPE.purchase;
  return (
    <li className={cx("l18-tl", e.needsConfirm && "is-warn")}>
      <span className={"chip chip--" + t.tone}>{t.name}</span>
      <span>{e.item || MENU_NAME[e.menu] || "?"}</span>
      {e.qty != null && (
        <em>
          {fmt(e.qty)}
          {e.unit || ""}
        </em>
      )}
      <b>{e.amount != null ? yuan(e.amount) : "¥?"}</b>
    </li>
  );
}

function Result({ r, pending }) {
  if (pending) return <AiBadge source="pending" label="运行中" />;
  if (!r) return <span className="muted">—</span>;
  if (r.error) return <p className="bad l18-tr__err">✗ {r.error}</p>;
  return (
    <div className={cx("l18-tr", r.ok ? "is-ok" : "is-bad")}>
      <b>{r.ok ? "✓ 准确" : "✗ 不一致"}</b>
      <ul>
        {r.got.map((e, i) => (
          <Line key={i} e={e} />
        ))}
        {!r.got.length && <li className="muted">没有识别出账目</li>}
      </ul>
      {!r.ok && r.miss?.length > 0 && <small>缺少：{r.miss.map((x) => `${MENU_NAME[x.menu] || x.item} ¥${x.amount}`).join("、")}</small>}
    </div>
  );
}

export function TestPage({ path }) {
  const rule = useApi("ledger/selftest?mode=rule");
  const cached = useApi("ledger/selftest?mode=ai&cached=1");
  const ai = useAiStatus();
  const [aiRes, setAiRes] = useState({});
  const [running, setRunning] = useState(0);
  const [live, setLive] = useState({}); // n → { heard, rule, ai }
  const [mic, setMic] = useState(null);
  const stop = useRef(false);
  useEffect(() => {
    const c = cached.data?.cached?.results;
    if (c && !Object.keys(aiRes).length) setAiRes(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cached.data]);
  const L = useListen({
    onFinal: async (t) => {
      const n = mic;
      if (!n) return;
      setLive((x) => ({ ...x, [n]: { heard: t, pending: true } }));
      try {
        const r = await api.post("ledger/selftest/live", { n, text: t, ai: Boolean(ai?.configured) });
        setLive((x) => ({ ...x, [n]: r }));
      } catch (e) {
        setLive((x) => ({ ...x, [n]: { heard: t, error: e.message } }));
      }
    },
  });
  useEffect(() => {
    if (!L.listening) setMic(null);
  }, [L.listening]);

  async function runAi() {
    stop.current = false;
    setAiRes({});
    for (const t of rule.data.tests) {
      if (stop.current) break;
      setRunning(t.n);
      try {
        const r = await api.get(`ledger/selftest?mode=ai&i=${t.n}`);
        setAiRes((x) => ({ ...x, [t.n]: r.result }));
      } catch (e) {
        setAiRes((x) => ({ ...x, [t.n]: { n: t.n, ok: false, error: e.message, got: [] } }));
      }
    }
    setRunning(0);
  }
  const tests = rule.data?.tests || [];
  const ruleScore = rule.data?.score;
  const aiDone = Object.values(aiRes).filter(Boolean);
  const aiScore = aiDone.filter((r) => r.ok).length;
  const actions = (
    <>
      <Btn variant="ghost" onClick={() => go("w/ledger")}>
        <ArrowLeft size={16} /> 返回账本
      </Btn>
      <Btn variant="soft" onClick={() => rule.reload()} disabled={rule.loading}>
        运行规则版
      </Btn>
      {running ? (
        <Btn variant="danger" onClick={() => (stop.current = true)}>
          停止（第 {running} 句）
        </Btn>
      ) : (
        <Btn onClick={runAi} disabled={!tests.length || !ai?.configured} title={ai?.configured ? "" : "服务端没有配置模型密钥"}>
          运行模型版（SAIG）
        </Btn>
      )}
    </>
  );
  return (
    <OwnerShell path={path} title="10 句语音记账测试" sub="验收：≥ 9 句准确" actions={actions}>
      {!rule.data ? (
        rule.error ? (
          <Empty title="测试打不开">{rule.error.message}</Empty>
        ) : (
          <Loading />
        )
      ) : (
        <>
          <div className="l18-tscore">
            <div className={cx("l18-tscore__c", ruleScore >= 9 && "is-ok")}>
              <span>规则版本</span>
              <b>
                {ruleScore} / {rule.data.total}
              </b>
              <AiBadge source="rule" label="本机规则 · 确定性" />
            </div>
            <div className={cx("l18-tscore__c", aiDone.length === 10 && aiScore >= 9 && "is-ok")}>
              <span>模型版本</span>
              <b>{aiDone.length ? `${aiScore} / ${aiDone.length}` : "未运行"}</b>
              {ai?.configured ? <AiBadge source="ai" model={ai.model} label="SAIG" /> : <AiBadge source="rule" label="模型未连接" />}
            </div>
            <div className="l18-tscore__c l18-tscore__how">
              <span>怎么判对</span>
              <p>每句拆出的笔数一致，且每笔的类型、菜品（或原料）、金额都和期望相同；期望写了数量的数量也要相同。销售金额按当前菜单价计算。</p>
              <a href="docs/18/10句语音记账测试.md" target="_blank" rel="noreferrer">
                <FileText size={14} /> 测试说明与实测记录
              </a>
            </div>
          </div>
          <div className="ocard l18-tt">
            <div className="l18-tt__h">
              <span>#</span>
              <span>店主口述（可朗读，或用麦克风读出来）</span>
              <span>期望</span>
              <span>规则版</span>
              <span>模型版</span>
            </div>
            {tests.map((t) => {
              const lv = live[t.n];
              return (
                <div className="l18-tt__r" key={t.n}>
                  <span className="l18-tt__n">{t.n}</span>
                  <div className="l18-tt__s">
                    <p>「{t.text}」</p>
                    <small>{t.covers}</small>
                    <div className="row">
                      <button className="l18-act" onClick={() => speak(t.text)} disabled={!canSpeak()}>
                        <Volume2 size={14} /> 朗读
                      </button>
                      {canListen() && (
                        <button
                          className={cx("l18-act", mic === t.n && "is-rec")}
                          onClick={() => {
                            if (L.listening) return L.stop();
                            setMic(t.n);
                            L.start();
                          }}
                        >
                          <MicIcon size={14} /> {mic === t.n ? "正在听…点我结束" : "用麦克风读"}
                        </button>
                      )}
                    </div>
                    {mic === t.n && (L.text || L.interim) && <p className="l18-tt__heard">听到：{L.text + L.interim}</p>}
                    {lv && (
                      <div className="l18-tt__live">
                        <p>
                          实测识别：「{lv.heard}」
                        </p>
                        {lv.pending ? (
                          <AiBadge source="pending" label="比对中" />
                        ) : lv.error ? (
                          <p className="bad">{lv.error}</p>
                        ) : (
                          <p>
                            规则版 {lv.rule?.ok ? "✓" : "✗"}
                            {lv.ai && <> · 模型版 {lv.ai.ok ? "✓" : lv.ai.error ? "（" + lv.ai.error + "）" : "✗"}</>}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <ul className="l18-tt__e">
                    {t.expect.map((e, i) => (
                      <Line key={i} e={e} />
                    ))}
                  </ul>
                  <Result r={rule.data.results.find((r) => r.n === t.n)} />
                  <Result r={aiRes[t.n]} pending={running === t.n} />
                </div>
              );
            })}
          </div>
          {L.error && <p className="bad">{L.error}</p>}
          <p className="l18-foot">语音识别由浏览器完成；这里比对的是识别出的文字拆成的账目。模型版本每句约 3 秒，结果经过服务端校验（菜品存在、金额是原话里的数、数量 × 菜单价）。</p>
        </>
      )}
    </OwnerShell>
  );
}
