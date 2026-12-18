// 语音：浏览器自带的语音识别（SpeechRecognition）与朗读（speechSynthesis）。
// 识别依赖浏览器支持与麦克风授权（Chrome / Edge / 安卓微信内置浏览器多数可用，iOS Safari 部分可用）；
// 不支持时页面提供文字输入，功能不受影响。
import { useEffect, useRef, useState } from "react";

const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const canListen = () => Boolean(SR);
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/**
 * 按住说话 / 点按开始。返回 { listening, text, interim, start, stop, error, supported }
 * onFinal(text) 在一句话识别完成时调用。
 */
export function useListen({ lang = "zh-CN", continuous = false, onFinal } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const rec = useRef(null);
  const cb = useRef(onFinal);
  cb.current = onFinal;
  useEffect(() => () => rec.current?.abort?.(), []);
  function start() {
    if (!SR) {
      setError("这个浏览器不支持语音识别，请直接打字。");
      return;
    }
    try {
      rec.current?.abort?.();
      const r = new SR();
      r.lang = lang;
      r.interimResults = true;
      r.continuous = continuous;
      r.maxAlternatives = 1;
      let finalText = "";
      r.onresult = (e) => {
        let inter = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) finalText += t;
          else inter += t;
        }
        setInterim(inter);
        setText(finalText);
      };
      r.onerror = (e) => {
        setError(e.error === "not-allowed" ? "没有麦克风权限，请在浏览器设置里允许，或直接打字。" : e.error === "no-speech" ? "没有听到声音，请再说一次。" : "语音识别出错：" + e.error);
        setListening(false);
      };
      r.onend = () => {
        setListening(false);
        setInterim("");
        if (finalText.trim()) cb.current?.(finalText.trim());
      };
      rec.current = r;
      setError("");
      setText("");
      setListening(true);
      r.start();
    } catch (e) {
      setError("语音识别启动失败：" + e.message);
      setListening(false);
    }
  }
  function stop() {
    rec.current?.stop?.();
  }
  return { listening, text, interim, start, stop, error, supported: Boolean(SR) };
}

/** 朗读一段文字（「听推荐」、大字版读菜名） */
export function speak(text, { rate = 0.95, lang = "zh-CN" } = {}) {
  if (!canSpeak() || !text) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(String(text).replace(/[¥]/g, "").replace(/(\d+)\s*元/g, "$1元"));
  u.lang = lang;
  u.rate = rate;
  const v = window.speechSynthesis.getVoices().find((x) => x.lang?.startsWith("zh"));
  if (v) u.voice = v;
  window.speechSynthesis.speak(u);
  return true;
}
export const hush = () => canSpeak() && window.speechSynthesis.cancel();
