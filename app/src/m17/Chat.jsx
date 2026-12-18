// 17.02 问小陶：问菜单、听推荐、按预算配餐、说口味要求。按住说话（浏览器语音识别），每条回复可以「听」。
// 回复来自服务端任务 order.chat（SAIG 模型 + 确定性校验；不可用时规则版本），页面用 AiBadge 标明来源。
// 小陶只给建议卡片，顾客点「加一个」才放进餐篮；「不要葱」这类口味要求会直接记到餐篮里对应的面上。
import React, { useEffect, useRef, useState } from "react";
import { Volume2, Keyboard, Mic, Plus, SendHorizontal } from "lucide-react";
import { cx, Btn, Chip, toast, yuan } from "../ui/kit.jsx";
import { MHead, BottomBar } from "../ui/mobile.jsx";
import { AiBadge, Thinking } from "../ui/ai-ui.jsx";
import { runTask } from "../ai.js";
import { go } from "../lib/router.js";
import { isBig, setBig } from "../lib/device.js";
import { useListen, speak, canSpeak, hush } from "../lib/speech.js";
import { SHOP, useCart, useMenu, addLine, qtyOf, applyOption, cartSum, hm, dishImg } from "./store.js";

const KEY = "txj.m17.chat";
const QUICK = ["有哪几种拌面？", "推荐一下", "配点什么？一共不超 20 元", "不要葱", "老人吃，面煮软一点", "有什么喝的", "打包带走"];
const HELLO = { role: "bot", text: "您好，我是小陶。想吃什么、预算多少，直接问我。", intro: true };

const load = () => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY));
    if (Array.isArray(v) && v.length) return v;
  } catch {}
  return [{ ...HELLO, at: Date.now() }];
};

export function ChatPage() {
  const [cart, setCart] = useCart();
  const menu = useMenu(SHOP);
  const [msgs, setMsgs] = useState(load);
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [big, setBigState] = useState(isBig());
  const endRef = useRef();
  const ear = useListen({ onFinal: (t) => send(t) });

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30)));
    } catch {}
    endRef.current?.scrollIntoView({ block: "end", behavior: document.documentElement.classList.contains("calm") ? "auto" : "smooth" });
  }, [msgs, busy]);
  useEffect(() => () => hush(), []);
  useEffect(() => {
    if (ear.error) toast(ear.error, "warn");
  }, [ear.error]);

  const sum = cartSum(cart, menu.items);
  const items = menu.items || [];
  const byId = new Map(items.map((m) => [m.id, m]));

  async function send(text) {
    const t = String(text || "").trim();
    if (!t || busy) return;
    setDraft("");
    const history = msgs.filter((m) => !m.intro && !m.error).slice(-8).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
    setMsgs((l) => [...l, { role: "user", text: t, at: Date.now() }]);
    setBusy(true);
    try {
      const r = await runTask("order.chat", { shopId: SHOP, text: t, cart: cart.lines, mode: cart.mode, table: cart.table, history }, { timeoutMs: 45000 });
      // 口味要求、备注、就餐方式：顾客亲口说的，直接记到餐篮
      setCart((c) => {
        let n = c;
        for (const o of r.options || []) n = applyOption(n, o.id, o.option, byId.get(o.id));
        if (r.remark && !(n.remark || "").includes(r.remark)) n = { ...n, remark: [n.remark, r.remark].filter(Boolean).join("，").slice(0, 60) };
        if (r.mode) n = { ...n, mode: r.mode };
        return n;
      });
      const bot = { role: "bot", text: r.reply, items: r.items || [], source: r.source, model: r.model, ms: r.ms, error: r.error ? { message: r.error.message } : null, at: Date.now() };
      setMsgs((l) => [...l, bot]);
      if (isBig()) speak(r.reply);
    } catch (e) {
      setMsgs((l) => [...l, { role: "bot", text: "网络不太好，没连上门店。请稍后再问，或直接在菜单里点。", error: { message: e.friendly || e.message }, failed: true, at: Date.now() }]);
    } finally {
      setBusy(false);
    }
  }

  function addOne(it, qty = 1) {
    const m = byId.get(it.id);
    if (!m) return toast("这个菜品已下架", "warn");
    if (m.soldOut) return toast(`${m.name}刚刚售罄了`, "warn");
    setCart((c) => addLine(c, m, qty));
    toast(`已加入：${m.name}${qty > 1 ? " ×" + qty : ""} ${yuan(m.price * qty)}`, "ok");
  }

  function toggleBig() {
    setBig(!big);
    setBigState(!big);
  }

  const place = cart.mode === "pack" ? "打包自取" : cart.table ? `${cart.table} 桌` : "未选桌号";
  return (
    <div className="m17-chat page-in">
      <MHead title="问小陶" backTo="m/menu" />
      <div className="m17-ctx">
        <img src="art/icon/xiaotao.png" alt="" />
        <b>陶仙居 · {place}</b>
        <Chip tone={cart.mode === "pack" ? "orange" : "green"}>{cart.mode === "pack" ? "打包" : "堂食"}</Chip>
        <span className="grow" />
        <button className="m17-link" onClick={toggleBig} aria-pressed={big}>
          {big ? "标准版" : "大字版"} ›
        </button>
      </div>

      <div className="m17-msgs" aria-live="polite">
        <p className="m17-day">今天 {hm(msgs[0]?.at || Date.now())}</p>
        {msgs.map((m, i) =>
          m.role === "user" ? (
            <div className="m17-me" key={i}>
              <p>{m.text}</p>
            </div>
          ) : (
            <div className="m17-bot" key={i}>
              <img className="m17-bot__av" src="art/icon/xiaotao.png" alt="小陶" />
              <div className="m17-bot__b">
                <div className="m17-bot__bubble">
                  <p>{m.text}</p>
                  {canSpeak() && (
                    <button className="m17-bot__hear" onClick={() => speak(m.text)} aria-label="听这句">
                      <Volume2 size={16} />听
                    </button>
                  )}
                </div>
                {m.items?.length > 0 && <Cards list={m.items} cart={cart} byId={byId} onAdd={addOne} />}
                {!m.intro && (m.source || m.failed) && (
                  <div className="m17-bot__src">
                    {m.failed ? <AiBadge source="rule" label="未连接" error={m.error} /> : <AiBadge source={m.source} model={m.model} ms={m.ms} error={m.source === "rule" ? m.error : null} />}
                  </div>
                )}
                {m.items?.length > 0 && <p className="m17-bot__ai">菜品图片为 AI 生成</p>}
              </div>
            </div>
          ),
        )}
        {busy && (
          <div className="m17-bot">
            <img className="m17-bot__av" src="art/icon/xiaotao.png" alt="" />
            <div className="m17-bot__b">
              <Thinking compact label="小陶正在看菜单…" />
            </div>
          </div>
        )}
        <div ref={endRef} className="m17-end" />
      </div>

      <BottomBar className="m17-chatbar">
        <div className="m17-quick" role="group" aria-label="常用问题">
          {QUICK.map((q) => (
            <button key={q} onClick={() => send(q)} disabled={busy}>
              {q}
            </button>
          ))}
        </div>
        <div className="m17-compose">
          <button className="m17-compose__k" onClick={() => setTyping(!typing)} aria-label={typing ? "改用语音" : "改用打字"}>
            {typing ? <Mic size={22} /> : <Keyboard size={22} />}
          </button>
          {typing || !ear.supported ? (
            <form
              className="m17-compose__f"
              onSubmit={(e) => {
                e.preventDefault();
                send(draft);
              }}
            >
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="打字问小陶，例如：一共不超 20 元" aria-label="打字问小陶" maxLength={100} enterKeyHint="send" />
              <button type="submit" disabled={!draft.trim() || busy} aria-label="发送">
                <SendHorizontal size={20} />
              </button>
            </form>
          ) : (
            <button
              className={cx("m17-talk", ear.listening && "is-on")}
              onPointerDown={(e) => {
                e.preventDefault();
                hush();
                ear.start();
              }}
              onPointerUp={() => ear.stop()}
              onPointerLeave={() => ear.listening && ear.stop()}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !ear.listening && ear.start()}
              onKeyUp={(e) => (e.key === " " || e.key === "Enter") && ear.stop()}
              disabled={busy}
            >
              {ear.listening ? (ear.interim || ear.text || "正在听，松开发送…") : "按住说话"}
              <i className="m17-wave" aria-hidden="true">
                <b />
                <b />
                <b />
                <b />
                <b />
              </i>
            </button>
          )}
        </div>
        {!ear.supported && !typing && <p className="m17-hint">这个浏览器不支持语音识别，请直接打字。</p>}
        <div className="m17-chatbar__btns">
          <Btn variant="ghost" size="lg" className="mbar__a" onClick={() => go("m/menu", cart.mode === "dine" && cart.table ? { t: cart.table } : {})}>
            返回菜单
          </Btn>
          <Btn size="lg" className="mbar__b" onClick={() => go("m/checkout")}>
            去结算 {sum.count ? yuan(sum.total) : ""}
          </Btn>
        </div>
      </BottomBar>
    </div>
  );
}

function Cards({ list, cart, byId, onAdd }) {
  if (list.length === 1) {
    const it = list[0];
    const m = byId.get(it.id) || it;
    const n = qtyOf(cart, it.id);
    return (
      <div className="m17-card1 pane">
        <img className="pic" src={dishImg(m)} alt={m.name} />
        <div className="grow">
          <b>{m.name}</b>
          <span>{m.desc}</span>
          <span className="money">{yuan(m.price)}</span>
        </div>
        {m.soldOut ? (
          <span className="m17-out">已售罄</span>
        ) : (
          <div className="m17-card1__op">
            {n > 0 && <small>已选 {n} 份</small>}
            <Btn size="sm" onClick={() => onAdd(it, n > 0 ? 1 : it.qty || 1)}>
              {n > 0 ? "再加一个" : it.qty > 1 ? `加 ${it.qty} ${m.unit || "份"}` : "加一个"}
            </Btn>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="m17-cardn pane">
      {list.map((it) => {
        const m = byId.get(it.id) || it;
        const n = qtyOf(cart, it.id);
        return (
          <div className="m17-cardn__r" key={it.id}>
            <img className="pic" src={dishImg(m)} alt={m.name} />
            <b className="grow">
              {m.name}
              {it.qty > 1 && <small> ×{it.qty}</small>}
            </b>
            <span className="money">{yuan(m.price)}</span>
            {m.soldOut ? (
              <span className="m17-out">售罄</span>
            ) : n > 0 ? (
              <button className="m17-picked" onClick={() => onAdd(it)} aria-label={`已选 ${n} 份${m.name}，再加一份`}>
                已选 {n} 份
              </button>
            ) : (
              <button className="m17-plus" onClick={() => onAdd(it, it.qty || 1)} aria-label={`加${it.qty > 1 ? it.qty : "一"}份${m.name}`}>
                <i>
                  <Plus size={16} strokeWidth={2.8} />
                </i>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
