// 17.01 扫码点菜 · 17.03 加卤蛋 · 17.06 大字点餐 · 17.15 已同步的菜单 · 17.22 恢复供应（顾客端）
// 桌码 #/m/menu?t=06（打包自取码 ?mode=pack）。菜单实时订阅：店主改价、售罄、恢复供应立刻反映到本页；
// 餐篮里的菜被改价或售罄时顶部出现提示条，顾客按新价格确认后才能结算。
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Volume2, X, AlertTriangle, ShoppingBag } from "lucide-react";
import { cx, Btn, Chip, Loading, Empty, toast, yuan, AiMark } from "../ui/kit.jsx";
import { Mast, CustomerTabs } from "../ui/mobile.jsx";
import { go } from "../lib/router.js";
import { isBig } from "../lib/device.js";
import { speak, canSpeak } from "../lib/speech.js";
import { SHOP, useCart, useMenu, addLine, decLine, qtyOf, cartIssues, confirmCart, cartSum, describeChange, enterMenu, dishImg } from "./store.js";
import { Stepper } from "./parts.jsx";

const say = (m) => `${m.name}，${m.price}元${m.soldOut ? "，今天售罄" : ""}`;

export function MenuPage({ query }) {
  const [cart, setCart] = useCart();
  const [flash, setFlash] = useState(null);
  const [lit, setLit] = useState({});
  const [big, setBigState] = useState(isBig());
  const [sheet, setSheet] = useState(null);
  const menu = useMenu(SHOP, (d) => {
    setFlash({ text: "菜单已更新 · " + describeChange(d), at: Date.now() });
    const id = d.item.id;
    setLit((x) => ({ ...x, [id]: true }));
    setTimeout(() => setLit((x) => ({ ...x, [id]: false })), 2600);
  });
  const items = menu.items;

  // 扫码进店：带桌号打开时记桌号与扫码时间；打包自取码 ?mode=pack
  useEffect(() => {
    const t = String(query.t || "").padStart(2, "0");
    const tables = menu.shop?.tables;
    if (query.mode === "pack") setCart((c) => ({ ...c, mode: "pack" }));
    else if (query.t && (!tables || tables.includes(t))) setCart((c) => ({ ...c, table: t, mode: "dine" }));
    enterMenu(Boolean(query.t || query.mode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.t, query.mode, menu.shop]);

  // 大字版开关（Mast 里的按钮）：监听 html.big 变化
  useEffect(() => {
    const ob = new MutationObserver(() => setBigState(document.documentElement.classList.contains("big")));
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => ob.disconnect();
  }, []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 12000);
    return () => clearTimeout(t);
  }, [flash]);

  const issues = useMemo(() => cartIssues(cart, items), [cart, items]);
  const sum = useMemo(() => cartSum(cart, items), [cart, items]);
  const sections = useMemo(() => {
    if (!items) return [];
    return (menu.categories || [])
      .map((c) => ({ ...c, title: c.id === "hot" ? (big ? "大字菜单 · 热销" : "店里热销") : c.name, items: c.id === "hot" ? items.filter((m) => m.hot) : items.filter((m) => m.cat === c.id) }))
      .filter((s) => s.items.length);
  }, [items, menu.categories, big]);

  const listRef = useRef();
  const [active, setActive] = useState("hot");
  function onScroll() {
    const el = listRef.current;
    if (!el) return;
    const secs = [...el.querySelectorAll("[data-sec]")];
    let cur = secs[0]?.dataset.sec;
    for (const s of secs) if (s.offsetTop - el.offsetTop <= el.scrollTop + 8) cur = s.dataset.sec;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) cur = secs[secs.length - 1]?.dataset.sec;
    if (cur && cur !== active) setActive(cur);
  }
  function jump(id) {
    const el = listRef.current;
    const s = el?.querySelector(`[data-sec="${id}"]`);
    if (!s) return;
    setActive(id);
    el.scrollTo({ top: s.offsetTop - el.offsetTop, behavior: document.documentElement.classList.contains("calm") ? "auto" : "smooth" });
  }

  const add = (m, qty = 1, options = []) => {
    if (m.soldOut) return toast(`${m.name}今天已售罄`, "warn");
    setCart((c) => addLine(c, m, qty, options));
  };
  const dec = (m) => setCart((c) => decLine(c, m.id));
  const setMode = (mode) => setCart((c) => ({ ...c, mode }));
  const tableQuery = cart.mode === "dine" && cart.table ? { t: cart.table } : {};

  function readAloud() {
    const sec = sections.find((s) => s.id === active) || sections[0];
    if (!sec) return;
    if (!speak(`${sec.title}。` + sec.items.map(say).join("。"))) toast("这个浏览器不支持朗读", "warn");
  }

  return (
    <div className={cx("m17-menu page-in", big && "is-big")}>
      <Mast />
      <section className="m17-panel">
        <div className="m17-panel__top">
          {cart.mode === "pack" ? (
            <b className="m17-table">打包自取</b>
          ) : cart.table ? (
            <b className="m17-table">{cart.table} 桌</b>
          ) : (
            <label className="m17-table m17-table--pick">
              <span className="sr-only">选择桌号</span>
              <select value="" onChange={(e) => setCart((c) => ({ ...c, table: e.target.value, mode: "dine" }))}>
                <option value="">选桌号</option>
                {(menu.shop?.tables || []).map((t) => (
                  <option key={t} value={t}>
                    {t} 桌
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="m17-seg" role="radiogroup" aria-label="就餐方式">
            {[
              ["dine", "堂食"],
              ["pack", "打包"],
            ].map(([k, t]) => (
              <button key={k} role="radio" aria-checked={cart.mode === k} className={cx(cart.mode === k && "is-on")} onClick={() => setMode(k)}>
                {t}
              </button>
            ))}
          </div>
          <button className="m17-link" onClick={() => go("m/orders", tableQuery)}>
            查订单
          </button>
        </div>
        <button className={cx("m17-ask", flash && "is-flash")} onClick={() => go("m/chat", tableQuery)} aria-label="问小陶：语音或打字问菜单、听推荐">
          <img src="art/icon/xiaotao.png" alt="" />
          <span aria-live="polite">{flash ? flash.text : big ? "按住说话，问小陶点菜" : "问小陶，今天吃什么？"}</span>
          <i className="m17-wave" aria-hidden="true">
            <b />
            <b />
            <b />
            <b />
            <b />
          </i>
        </button>
        <CustomerTabs active={0} query={tableQuery} />
      </section>

      {issues.length > 0 && (
        <div className="m17-issues" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <p>
            <b>菜单有变化，请确认：</b>
            {issues.map((i) => i.message).join("；")}
          </p>
          <Btn size="sm" variant="primary" onClick={() => setCart((c) => confirmCart(c, items))}>
            {issues.some((i) => i.code === "price_changed") ? "按新价格确认" : "移出餐篮"}
          </Btn>
        </div>
      )}

      {menu.error && !items ? (
        <Empty title="菜单没有加载出来">
          {menu.error.message}
          <br />
          <Btn variant="soft" onClick={menu.reload} style={{ marginTop: 10 }}>
            重试
          </Btn>
        </Empty>
      ) : !items ? (
        <Loading label="正在打开菜单…" />
      ) : (
        <div className="m17-area">
          <nav className="m17-rail" aria-label="菜品分类">
            {sections.map((s) => (
              <button key={s.id} className={cx(active === s.id && "is-on")} aria-current={active === s.id ? "true" : undefined} onClick={() => jump(s.id)}>
                <img src={`art/icon/${s.icon}.png`} alt="" />
                <span>{s.name}</span>
              </button>
            ))}
          </nav>
          <div className="m17-list" ref={listRef} onScroll={onScroll}>
            {sections.map((s, si) => (
              <section key={s.id} data-sec={s.id} aria-label={s.title}>
                <header className="m17-sec">
                  <h2>{s.title}</h2>
                  {si === 0 && big && canSpeak() ? (
                    <button className="m17-listen" onClick={readAloud}>
                      <Volume2 size={16} /> 听菜单
                    </button>
                  ) : (
                    si === 0 && <span>图片为 AI 生成</span>
                  )}
                </header>
                {s.items.map((m) => (
                  <DishRow key={m.id} m={m} qty={qtyOf(cart, m.id)} lit={lit[m.id]} onAdd={() => add(m)} onDec={() => dec(m)} onOpen={() => setSheet(m.id)} big={big} />
                ))}
              </section>
            ))}
            {big && <p className="m17-bignote">图片为 AI 生成 · 点菜名可以听介绍</p>}
            <p className="m17-listend">到底了 · 价格以本页为准，到店付款</p>
          </div>
        </div>
      )}

      <SettleBar count={sum.count} total={sum.total} onGo={() => go("m/checkout", tableQuery)} />

      {sheet && items && <DishSheet m={items.find((x) => x.id === sheet)} qty={qtyOf(cart, sheet)} onClose={() => setSheet(null)} onAdd={(qty, opts) => (add(items.find((x) => x.id === sheet), qty, opts), setSheet(null))} />}
    </div>
  );
}

function DishRow({ m, qty, onAdd, onDec, onOpen, lit, big }) {
  return (
    <div className={cx("m17-dish", m.soldOut && "is-out", lit && "is-lit")}>
      <button className="m17-dish__pic" onClick={onOpen} aria-label={`查看${m.name}详情`}>
        <img className={cx("pic", m.soldOut && "pic--dim", !m.img && "pic--icon")} src={dishImg(m)} alt={m.name} loading="lazy" />
      </button>
      <div className="m17-dish__t">
        <button className="m17-dish__name" onClick={onOpen}>
          {m.name}
          {m.tag && !big && <Chip tone="orange">{m.tag}</Chip>}
        </button>
        <span className="m17-dish__d">{m.desc}</span>
        <span className="m17-dish__p money">{yuan(m.price)}</span>
      </div>
      <div className="m17-dish__op">{m.soldOut ? <span className="m17-out">已售罄</span> : <Stepper qty={qty} onAdd={onAdd} onDec={onDec} name={m.name} big={big} />}</div>
    </div>
  );
}

export function SettleBar({ count, total, onGo, label = "去结算" }) {
  return (
    <div className="m17-settle" role="region" aria-label="结算">
      <span className="m17-settle__bag" aria-hidden="true">
        <ShoppingBag size={20} strokeWidth={2} />
        {count > 0 && <i>{count}</i>}
      </span>
      <b className="m17-settle__sum">{count ? yuan(total) : "¥0"}</b>
      <span className="m17-settle__n">{count ? `已选 ${count} 件` : "未选菜品"}</span>
      <button className="m17-settle__go" onClick={onGo}>
        {label} <ChevronRight size={18} />
      </button>
    </div>
  );
}

/** 菜品详情：大图、用料、口味选项、数量 */
function DishSheet({ m, qty, onClose, onAdd }) {
  const [n, setN] = useState(1);
  const [opts, setOpts] = useState([]);
  const ref = useRef();
  useEffect(() => {
    ref.current?.focus();
    const k = (e) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  if (!m) return null;
  const toggle = (o) => setOpts((x) => (x.includes(o) ? x.filter((y) => y !== o) : [...x, o]));
  return (
    <div className="m17-sheet" role="dialog" aria-modal="true" aria-label={m.name} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="m17-sheet__in" ref={ref} tabIndex={-1}>
        <button className="m17-sheet__x" onClick={onClose} aria-label="关闭">
          <X size={20} />
        </button>
        <div className="m17-sheet__pic">
          <img className={cx(m.soldOut && "pic--dim", !m.img && "pic--icon")} src={dishImg(m)} alt={m.name} />
          {m.aiImage && <AiMark>图片为 AI 生成</AiMark>}
        </div>
        <div className="m17-sheet__b">
          <div className="row">
            <h2 className="grow">{m.name}</h2>
            {m.tag && <Chip tone="orange">{m.tag}</Chip>}
            {canSpeak() && (
              <button className="m17-listen" onClick={() => speak(`${m.name}，${m.price}元。${m.desc}。${m.ingredients ? "用料：" + m.ingredients : ""}`)}>
                <Volume2 size={16} /> 听介绍
              </button>
            )}
          </div>
          <p className="muted">{m.desc}</p>
          {m.ingredients && <p className="m17-sheet__ing">用料：{m.ingredients}</p>}
          {m.options?.length > 0 && (
            <div className="m17-sheet__opts" role="group" aria-label="口味">
              <b>口味</b>
              {m.options.map((o) => (
                <button key={o} className={cx("m17-tag", opts.includes(o) && "is-on")} aria-pressed={opts.includes(o)} onClick={() => toggle(o)}>
                  {o}
                </button>
              ))}
            </div>
          )}
          <div className="m17-sheet__foot">
            <span className="money m17-sheet__price">{yuan(m.price)}</span>
            {qty > 0 && <span className="muted">餐篮里已有 {qty} 份</span>}
            <span className="grow" />
            {!m.soldOut && <Stepper qty={n} onAdd={() => setN(Math.min(20, n + 1))} onDec={() => setN(Math.max(1, n - 1))} name={m.name} />}
          </div>
          <Btn size="lg" block disabled={m.soldOut} onClick={() => onAdd(n, opts)}>
            {m.soldOut ? "今日已售罄" : `加入餐篮 ${yuan(m.price * n)}`}
          </Btn>
        </div>
      </div>
    </div>
  );
}
