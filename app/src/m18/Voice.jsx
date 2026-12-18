// 18.01 语音录入（店主手机）：今日摘要、今日流水、录音卡（实时声纹 + 实时转写），收工后一口气说多句。
// 语音识别由浏览器完成（SpeechRecognition）；不支持或没有麦克风权限时用文字输入，走同一套识别。
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, RotateCcw } from "lucide-react";
import { useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { useListen, canListen } from "../lib/speech.js";
import { MHead, BarButtons, Note } from "../ui/mobile.jsx";
import { Loading, cx } from "../ui/kit.jsx";
import { Strip, TYPE, signed, md, qtyText, entryImg, readDraft, writeDraft, useLedgerEvents, yuan, MicIcon } from "./shared.jsx";
import "./m18.css";

const EXAMPLES = ["今天进猪肉三百元，面粉一百八十元。", "鱼籽面卖了六十碗，经典的三十碗，葱油十碗。", "买了二十斤黄瓜花了六十，交电费两百五"];
const BARS = 55;
const mobileUA = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const join = (a, b) => {
  const x = String(a || "").trim(), y = String(b || "").trim();
  if (!x) return y;
  if (!y) return x;
  return /[，。,.；;！!？?]$/.test(x) ? x + y : x + "，" + y;
};
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/** 实时声纹：电脑上用 Web Audio AnalyserNode 读麦克风音量；手机或拿不到权限时用动画代替（避免和语音识别抢麦克风） */
function Wave({ active, speaking }) {
  const bars = useRef([]);
  const [real, setReal] = useState(false);
  const speak = useRef(0);
  speak.current = speaking;
  useEffect(() => {
    if (!active) {
      bars.current.forEach((b, i) => b && (b.style.height = 4 + Math.abs(Math.sin(i * 0.53) * Math.cos(i * 0.13)) * 10 + "px"));
      return;
    }
    let raf, stream, ac, an, data, alive = true;
    (async () => {
      if (mobileUA() || !navigator.mediaDevices?.getUserMedia) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (!alive) return stream.getTracks().forEach((t) => t.stop());
        ac = new (window.AudioContext || window.webkitAudioContext)();
        an = ac.createAnalyser();
        an.fftSize = 256;
        an.smoothingTimeConstant = 0.7;
        ac.createMediaStreamSource(stream).connect(an);
        data = new Uint8Array(an.frequencyBinCount);
        setReal(true);
      } catch {
        setReal(false);
      }
    })();
    const t0 = performance.now();
    const loop = (t) => {
      const k = (t - t0) / 1000;
      if (an) an.getByteFrequencyData(data);
      bars.current.forEach((b, i) => {
        if (!b) return;
        const mid = 1 - Math.abs(i - (BARS - 1) / 2) / ((BARS - 1) / 2); // 中间高、两边低
        let h;
        if (an) {
          const bin = 2 + Math.floor(Math.abs(i - (BARS - 1) / 2) * 1.1);
          h = 4 + (data[bin] / 255) * 54 * (0.45 + 0.55 * mid);
        } else {
          const amp = 0.55 + 0.45 * Math.min(1, speak.current);
          h = 5 + Math.abs(Math.sin(i * 0.53 + k * 5) * Math.cos(i * 0.13 - k * 2.2)) * 62 * amp * (0.45 + 0.55 * mid);
        }
        b.style.height = h.toFixed(1) + "px";
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      ac?.close?.().catch(() => {});
      setReal(false);
    };
  }, [active]);
  return (
    <div className={cx("l18-wave", active && "is-on")} aria-hidden="true" title={real ? "麦克风实时音量" : ""}>
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} ref={(el) => (bars.current[i] = el)} />
      ))}
    </div>
  );
}

export function VoicePage() {
  const day = useApi("ledger/day");
  useLedgerEvents(() => day.reload());
  const d0 = readDraft();
  const [acc, setAcc] = useState(d0?.text || "");
  const accRef = useRef(acc);
  const [want, setWant] = useState(false);
  const [secs, setSecs] = useState(0);
  const [typing, setTyping] = useState(() => !canListen());
  const [showAll, setShowAll] = useState(false);
  const finishing = useRef(false);
  const restarts = useRef(0);
  const startedAt = useRef(0);
  const L = useListen({
    continuous: true,
    onFinal: (t) => {
      accRef.current = join(accRef.current, t);
      setAcc(accRef.current);
    },
  });
  const [speaking, setSpeaking] = useState(0);
  const live = (L.text + L.interim).trim();
  useEffect(() => {
    if (!live) return;
    setSpeaking(1);
    const t = setTimeout(() => setSpeaking(0.25), 600);
    return () => clearTimeout(t);
  }, [live]);

  // 计时
  useEffect(() => {
    if (!want) return;
    const t = setInterval(() => setSecs(Math.floor((Date.now() - startedAt.current) / 1000)), 250);
    return () => clearInterval(t);
  }, [want]);

  // 浏览器停顿后会自己结束识别：还在录音就接着听；点了「完成录音」就去核对
  useEffect(() => {
    if (L.listening) return;
    if (finishing.current) {
      finishing.current = false;
      toCheck(accRef.current);
      return;
    }
    if (!want) return;
    const silent = L.error && L.error.includes("没有听到");
    if ((!L.error || silent) && restarts.current < 30) {
      restarts.current++;
      L.start();
    } else setWant(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L.listening]);

  function start() {
    restarts.current = 0;
    startedAt.current = Date.now() - secs * 1000;
    setWant(true);
    setTyping(false);
    L.start();
  }
  function cancel() {
    setWant(false);
    finishing.current = false;
    L.stop();
    accRef.current = "";
    setAcc("");
    setSecs(0);
    writeDraft(null);
  }
  function toCheck(text) {
    const t = String(text || "").trim();
    setWant(false);
    if (!t) return;
    writeDraft({ text: t, seconds: secs, source: typing || !canListen() ? "text" : "voice", date: day.data?.date });
    go("o/voice/check");
  }
  function finish() {
    if (!L.listening) return toCheck(accRef.current); // 没在听时，已识别的内容都在 accRef 里
    finishing.current = true;
    setWant(false);
    L.stop();
    setTimeout(() => {
      if (finishing.current) {
        finishing.current = false;
        toCheck(join(accRef.current, (L.text + L.interim).trim()));
      }
    }, 1500);
  }

  const d = day.data;
  const list = d?.entries || [];
  const shown = showAll ? list : list.slice(-6);
  const shownText = want ? join(acc, live) : acc;

  return (
    <div className="l18 page-in">
      <MHead title="语音记账" backTo="" />
      <Strip />
      <div className="l18-body">
        <section className="pane l18-sum" aria-label="今日摘要">
          {day.loading && !d ? (
            <Loading />
          ) : day.error ? (
            <p className="bad">
              {day.error.message}{" "}
              <button className="btn btn--plain" onClick={day.reload}>
                重试
              </button>
            </p>
          ) : (
            <>
              <p className="l18-sum__d">
                {md(d.date)} <span>/</span> 已记 {d.kpi.count} 笔
              </p>
              <div className="l18-sum__row">
                <b className="l18-sum__in">收入 {yuan(d.kpi.income)}</b>
                <span className="l18-sum__out">支出 {yuan(d.kpi.out)}</span>
              </div>
            </>
          )}
        </section>

        <section className="pane l18-today" aria-label="今日流水">
          <header>
            <h2>今日流水</h2>
            <span className="chip chip--gray">模拟流水</span>
          </header>
          {d && !list.length && <p className="muted l18-none">今天还没有记账，说一句试试。</p>}
          {list.length > 6 && !showAll && (
            <button className="l18-more" onClick={() => setShowAll(true)}>
              展开前面 {list.length - 6} 笔
            </button>
          )}
          <ul>
            {shown.map((e) => {
              const img = entryImg(e, d.menu);
              return (
                <li key={e.id}>
                  <img className={cx(img.dish ? "is-dish" : "is-icon")} src={img.src} alt="" />
                  <span className="l18-today__n">
                    {e.item}
                    {e.type !== "sale" && <em className={"t-" + e.type}>{TYPE[e.type].name}</em>}
                  </span>
                  <span className="l18-today__q">{e.type === "sale" || e.type === "refund" ? qtyText(e) : ""}</span>
                  <b className={cx("l18-today__a", TYPE[e.type].sign > 0 ? "is-in" : "is-out")}>{signed(e)}</b>
                </li>
              );
            })}
          </ul>
          {d?.menu?.length > 0 && list.some((e) => e.menuId) && <p className="l18-ai">菜品图片为 AI 生成</p>}
        </section>

        <section className={cx("pane l18-rec", want && "is-on")} aria-label="录音">
          {want ? (
            <p className="l18-rec__state" role="status">
              <i aria-hidden="true" /> 正在听 <span className="num">{mmss(secs)}</span>
            </p>
          ) : (
            !typing && (
              <button className="l18-mic" onClick={start} aria-label={acc ? "继续说" : "开始录音"} disabled={!canListen()}>
                <MicIcon size={30} />
              </button>
            )
          )}
          {!typing && <Wave active={want} speaking={speaking} />}
          {typing ? (
            <div className="l18-type">
              <label htmlFor="l18-text">把今天的账打出来（和语音走同一套识别）</label>
              <textarea id="l18-text" rows={3} value={acc} onChange={(e) => ((accRef.current = e.target.value), setAcc(e.target.value))} placeholder="例如：今天进猪肉三百元，面粉一百八十元。" />
            </div>
          ) : shownText ? (
            <p className="l18-rec__text" aria-live="polite">
              {shownText}
              {want && L.interim && <span className="l18-caret" />}
            </p>
          ) : (
            <p className="l18-rec__hint">{want ? "请说：卖了多少碗、进了什么货、交了什么费……" : canListen() ? "点一下话筒开始说，可以一口气说好几笔" : "这个浏览器不支持语音识别，请用键盘输入"}</p>
          )}
          {L.error && !L.error.includes("没有听到") && <p className="l18-rec__err">{L.error}</p>}
          <p className="l18-rec__tip">{want ? "识别后可分别修改，再确认入账。" : acc ? "说完了可以接着补充，或去核对。" : "识别后可分别修改，再确认入账。"}</p>
          {!want && (
            <div className="l18-rec__tools">
              {canListen() && (
                <button className="btn btn--plain" onClick={() => setTyping(!typing)}>
                  <Keyboard size={16} /> {typing ? "改用语音" : "键盘输入"}
                </button>
              )}
              {acc && !typing && canListen() && (
                <button className="btn btn--plain" onClick={start}>
                  <MicIcon size={16} /> 接着说
                </button>
              )}
              {acc && (
                <button className="btn btn--plain" onClick={cancel}>
                  <RotateCcw size={15} /> 清空
                </button>
              )}
            </div>
          )}
        </section>

        {!want && !acc && d?.menu?.some((m) => m.id === "txj-yuzi") && (
          <section className="l18-eg" aria-label="示例句">
            <p>没带麦克风？点一句示例填进去：</p>
            {EXAMPLES.map((t) => (
              <button key={t} className="l18-eg__i" onClick={() => ((accRef.current = t), setAcc(t), setTyping(true))}>
                {t}
              </button>
            ))}
          </section>
        )}
        <Note>账目只存在当前店主账户 · 模拟流水</Note>
      </div>
      {want ? (
        <BarButtons a="取消" onA={cancel} b="完成录音" onB={finish} />
      ) : acc.trim() ? (
        <BarButtons a="清空" onA={cancel} b="识别并核对" onB={() => toCheck(acc)} />
      ) : (
        <BarButtons a="查看日报" onA={() => go("w/ledger")} b={canListen() ? "开始录音" : "识别并核对"} onB={canListen() ? start : () => toCheck(acc)} bDisabled={!canListen() && !acc.trim()} />
      )}
    </div>
  );
}
