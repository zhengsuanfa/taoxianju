// 18.02 拆分核对：语音原文（可朗读）、识别到 N 笔、逐笔修改 / 删除 / 重录、本次合计、确认入账。
// 整句和单笔重录都走 /ledger/parse mode "both"：SAIG 拆账为主，规则版本逐笔校验金额、类别、数量；
// 不一致的条目标黄，店主点「没问题」或修改后才能入账。模型出错、超时或未配置时显示规则结果，徽标标「规则识别」并写原因。
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Trash2, Plus, Calendar, Play, Check as CheckIcon, AlertTriangle } from "lucide-react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { speak, hush, canSpeak, useListen, canListen } from "../lib/speech.js";
import { MHead, BarButtons, Note } from "../ui/mobile.jsx";
import { Btn, Empty, cx, toast } from "../ui/kit.jsx";
import { AiBadge } from "../ui/ai-ui.jsx";
import { Strip, TYPE, TYPES, yuan, fmt, md, mdShort, entryImg, readDraft, writeDraft, writeLast, addDays, MicIcon } from "./shared.jsx";
import "./m18.css";

let seq = 0;
const blank = (date) => ({ key: "n" + Date.now() + ++seq, type: "purchase", item: "", menuId: null, qty: null, unit: "", price: null, amount: null, date, flags: [], needsConfirm: false, fresh: true });
const unresolved = (e) => e.needsConfirm && !e.ok;
const incomplete = (e) => !(Number(e.amount) > 0) || !String(e.item || "").trim();

/** 一笔的编辑表单 */
export function EntryForm({ entry, menu, onSave, onCancel, onDelete }) {
  const [f, setF] = useState(() => ({ ...entry, qty: entry.qty ?? "", amount: entry.amount ?? "", unit: entry.unit || "" }));
  const isSale = f.type === "sale" || f.type === "refund";
  const m = isSale ? menu.find((x) => x.id === f.menuId) : null;
  const computed = m && Number(f.qty) > 0 ? Math.round(Number(f.qty) * m.price * 100) / 100 : null;
  const [err, setErr] = useState("");
  function setType(t) {
    const sale = t === "sale" || t === "refund";
    setF((x) => ({ ...x, type: t, ...(sale ? { menuId: x.menuId || menu.find((y) => y.cat === "noodle")?.id || menu[0]?.id } : { menuId: null }) }));
  }
  function save() {
    const qty = f.qty === "" ? null : Number(f.qty);
    let amount = f.amount === "" ? null : Number(f.amount);
    if (isSale && m) {
      if (!(qty > 0)) return setErr("请填写数量");
      if (amount == null) amount = computed;
    }
    if (!isSale && !String(f.item).trim()) return setErr("请填写名称");
    if (!(amount > 0)) return setErr("请填写金额");
    if (qty != null && !(qty > 0)) return setErr("数量要大于 0");
    onSave({
      ...entry,
      ...f,
      item: isSale && m ? m.name : String(f.item).trim(),
      menuId: isSale && m ? m.id : null,
      unit: isSale && m ? m.unit : f.unit,
      price: isSale && m ? m.price : qty ? Math.round((amount / qty) * 100) / 100 : null,
      qty,
      amount,
      flags: [],
      needsConfirm: false,
      ok: true,
      fresh: false,
      edited: true,
    });
  }
  return (
    <div className="l18-form">
      <div className="l18-seg" role="radiogroup" aria-label="类型">
        {TYPES.map((t) => (
          <button key={t} role="radio" aria-checked={f.type === t} className={cx(f.type === t && "is-on")} onClick={() => setType(t)}>
            {TYPE[t].name}
          </button>
        ))}
      </div>
      {isSale ? (
        <label>
          菜品
          <select value={f.menuId || ""} onChange={(e) => setF({ ...f, menuId: e.target.value, amount: "" })}>
            {menu.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · ¥{fmt(x.price)}/{x.unit}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          名称
          <input value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} placeholder={f.type === "expense" ? "如 电费、燃气费" : "如 猪肉、面粉"} maxLength={30} />
        </label>
      )}
      <div className="l18-form__row">
        <label>
          数量{isSale ? `（${m?.unit || "份"}）` : ""}
          <input inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value.replace(/[^\d.]/g, ""), ...(isSale ? { amount: "" } : {}) })} placeholder={isSale ? "必填" : "可不填"} />
        </label>
        {!isSale && (
          <label className="l18-form__unit">
            单位
            <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value.slice(0, 4) })} placeholder="斤" />
          </label>
        )}
        <label>
          金额（元）
          <input inputMode="decimal" value={isSale && f.amount === "" && computed != null ? computed : f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") })} />
        </label>
      </div>
      {isSale && m && computed != null && <p className="l18-form__calc">按菜单价：{fmt(Number(f.qty))} {m.unit} × ¥{fmt(m.price)} = ¥{fmt(computed)}</p>}
      {err && <p className="bad">{err}</p>}
      <div className="l18-form__btns">
        {onDelete && (
          <Btn variant="danger" size="sm" className="l18-form__del" onClick={onDelete}>
            <Trash2 size={14} /> 删除这笔
          </Btn>
        )}
        <Btn variant="ghost" size="sm" onClick={onCancel}>
          取消
        </Btn>
        <Btn size="sm" onClick={save}>
          完成
        </Btn>
      </div>
    </div>
  );
}

/** 这次识别用的是什么：SAIG 拆账（附模型名、耗时）或规则版本（附原因） */
const viaOf = (r) => ({ source: r.source === "ai" ? "ai" : "rule", model: r.model, ms: r.ms, error: r.error?.message || "" });

/** 一笔的来源徽标（单笔重录后显示在卡片上） */
function Via({ via }) {
  if (!via) return null;
  return via.source === "ai" ? (
    <span className="l18-card__via">
      <AiBadge source="ai" model={via.model} ms={via.ms} label="SAIG 重录" />
    </span>
  ) : (
    <span className="l18-card__via">
      <AiBadge source="rule" label="规则重录" />
      {via.error && <span className="l18-badge__why">模型未参与：{via.error}</span>}
    </span>
  );
}

/** 单笔重录：只说这一笔（「猪肉三百」），和整句一样 SAIG 拆账 + 规则校验，识别后替换 */
function Redo({ date, onDone, onCancel }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const L = useListen({ onFinal: (t) => setText(t) });
  async function run(t = text) {
    if (!t.trim() || busy) return;
    setBusy(true);
    try {
      const r = await api.post("ledger/parse", { text: t, mode: "both", date });
      if (!r.entries.length) toast("没有识别到账目，请换个说法", "warn");
      else onDone(r.entries, t, viaOf(r));
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!L.listening && text && !busy) run(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L.listening]);
  return (
    <div className="l18-redo">
      <p>重说这一笔，比如「猪肉三百」</p>
      <div className="l18-redo__row">
        {canListen() && (
          <button className={cx("l18-mic l18-mic--sm", L.listening && "is-on")} onClick={() => (L.listening ? L.stop() : L.start())} aria-label={L.listening ? "停止" : "按一下说"}>
            <MicIcon size={20} />
          </button>
        )}
        <input value={L.listening ? L.text + L.interim : text} onChange={(e) => setText(e.target.value)} placeholder="或直接打字" onKeyDown={(e) => e.key === "Enter" && run()} />
        <Btn size="sm" onClick={() => run()} disabled={busy || !text.trim()}>
          {busy ? "识别中…" : "识别"}
        </Btn>
      </div>
      {busy && (
        <p className="l18-redo__wait" role="status">
          正在识别这一笔…
        </p>
      )}
      {L.error && <p className="bad">{L.error}</p>}
      <button className="btn btn--plain" onClick={onCancel}>
        不重录了
      </button>
    </div>
  );
}

function EntryCard({ e, i, menu, editing, redoing, onEdit, onRedo, onDel, onSave, onCancel, onOk, onReplace, date }) {
  const img = entryImg(e, menu);
  const t = TYPE[e.type] || TYPE.purchase;
  const warn = e.flags?.filter((f) => f.level === "warn") || [];
  const info = e.flags?.filter((f) => f.level !== "warn") || [];
  const bad = unresolved(e) || incomplete(e);
  return (
    <article className={cx("pane l18-card", bad && "is-warn", e.ok && e.needsConfirm && "is-ok", (editing || redoing) && "is-open")} aria-label={`第 ${i + 1} 笔`}>
      {editing ? (
        <EntryForm entry={e} menu={menu} onSave={onSave} onCancel={onCancel} onDelete={e.fresh ? null : onDel} />
      ) : redoing ? (
        <Redo date={date} onDone={onReplace} onCancel={onCancel} />
      ) : (
        <>
          <div className="l18-card__main">
            <button className="l18-card__tap" onClick={onEdit} aria-label={`修改第 ${i + 1} 笔：${t.long} ${e.item || ""} ${e.amount != null ? yuan(e.amount) : ""}`}>
              <img className={cx("l18-card__img", img.dish ? "is-dish" : "is-icon")} src={img.src} alt="" />
              <span className="l18-card__mid">
                <span className={"chip chip--" + t.tone}>{t.long}</span>
                <b className="l18-card__name">{e.item || "（未填名称）"}</b>
                {(e.qty != null || (e.date && e.date !== date)) && (
                  <span className="l18-card__qty">
                    {e.qty != null ? `${fmt(e.qty)} ${e.unit || ""}` : ""}
                    {e.price != null && e.qty != null ? ` × ¥${fmt(e.price)}` : ""}
                    {e.date && e.date !== date ? ` · ${mdShort(e.date)}` : ""}
                  </span>
                )}
              </span>
            </button>
            <div className="l18-card__right">
              <button className="l18-redo-btn" onClick={onRedo} aria-label={`重录第 ${i + 1} 笔`}>
                重录
              </button>
              <b className={cx("l18-card__amt", t.sign > 0 ? "is-in" : "is-out")}>{e.amount != null ? yuan(e.amount) : "¥ ?"}</b>
            </div>
          </div>
          <Via via={e.via} />
          {(warn.length > 0 || info.length > 0) && (
            <ul className="l18-flags">
              {warn.map((f, k) => (
                <li key={"w" + k} className={e.ok ? "is-done" : "is-warn"}>
                  {e.ok ? <CheckIcon size={14} /> : <AlertTriangle size={14} />} {f.text}
                </li>
              ))}
              {info.map((f, k) => (
                <li key={"i" + k}>{f.text}</li>
              ))}
            </ul>
          )}
          {bad && (
            <div className="l18-card__acts">
              {unresolved(e) && !incomplete(e) && (
                <button className="l18-act l18-act--ok" onClick={onOk}>
                  <CheckIcon size={15} /> 核对过，没问题
                </button>
              )}
              <button className="l18-act" onClick={onEdit}>
                <Pencil size={14} /> 修改
              </button>
              <button className="l18-act l18-act--del" onClick={onDel} aria-label={`删除第 ${i + 1} 笔`}>
                <Trash2 size={14} /> 删除
              </button>
            </div>
          )}
        </>
      )}
    </article>
  );
}

export function CheckPage() {
  const draft = useMemo(() => readDraft(), []);
  const [text, setText] = useState(draft?.text || "");
  const [editText, setEditText] = useState(null);
  const [date, setDate] = useState(draft?.date || "");
  const [entries, setEntries] = useState(draft?.entries || null);
  const [status, setStatus] = useState(draft?.status || null);
  const [editing, setEditing] = useState(null);
  const [redoing, setRedoing] = useState(null);
  const [busy, setBusy] = useState(false);
  const touched = useRef(Boolean(draft?.touched));
  const day = useApi(date ? "ledger/day?date=" + date : "ledger/day");
  const menu = day.data?.menu || [];
  const today = day.data?.today;
  useEffect(() => {
    if (!date && day.data?.date) setDate(day.data.date);
  }, [day.data, date]);

  // 草稿随改随存：刷新页面不丢
  useEffect(() => {
    if (draft) writeDraft({ ...draft, text, date, entries, status, touched: touched.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, date, entries, status]);

  // SAIG 拆账为主、规则校验（一次请求）；模型不可用时服务端返回规则结果并写明原因
  async function parse(t = text, d = date) {
    touched.current = false;
    setEntries(null);
    setStatus({ phase: "parse" });
    try {
      const r = await api.post("ledger/parse", { text: t, mode: "both", date: d || undefined });
      setEntries(r.entries);
      setStatus(r.source === "ai" ? { source: "ai", model: r.model, ms: r.ms, agree: r.agree, differ: r.differ } : { source: "rule", error: r.error || null });
    } catch (e) {
      setEntries([]);
      setStatus({ source: "fail", error: { message: e.message } });
    }
  }
  useEffect(() => {
    if (!draft?.text) return;
    if (!draft.entries) parse(draft.text, draft.date);
    else if (draft.status?.phase) {
      // 上次识别到一半页面就刷新了：没改过就重新识别，改过就保留店主的修改
      if (!draft.touched) parse(draft.text, draft.date);
      else setStatus({ source: "kept", error: { message: "页面刷新，识别中断，保留了你的修改" } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!draft?.text) {
    return (
      <div className="l18 page-in">
        <MHead title="核对账目" backTo="o/voice" />
        <Strip />
        <Empty icon="ledger" title="还没有要核对的账">
          先在语音记账页说一句，或打字输入。
        </Empty>
        <BarButtons a="返回" onA={() => go("o/voice")} b="去语音记账" onB={() => go("o/voice")} />
      </div>
    );
  }

  const list = entries || [];
  const touch = () => (touched.current = true);
  const update = (key, fn) => {
    touch();
    setEntries((l) => l.map((e) => (e.key === key ? fn(e) : e)));
  };
  const inc = list.filter((e) => e.type === "sale").reduce((s, e) => s + (Number(e.amount) || 0), 0) - list.filter((e) => e.type === "refund").reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const out = list.filter((e) => e.type === "purchase" || e.type === "expense").reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const pendingN = list.filter((e) => unresolved(e) || incomplete(e)).length;
  const working = editing || redoing;

  async function confirm() {
    if (!list.length || pendingN || working) return;
    setBusy(true);
    try {
      const r = await api.post("ledger/entries", { entries: list.map(({ type, item, menuId, qty, unit, price, amount, date: d }) => ({ type, item, menuId, qty, unit, price, amount, date: d && d !== draft.date ? d : date })), date, text, source: draft.source || "voice" });
      writeLast({ batchId: r.batchId, entries: r.entries, date });
      writeDraft(null);
      hush();
      go("o/voice/saved", { b: r.batchId });
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }

  const secs = Math.max(1, draft.seconds || Math.round(text.length / 4));

  return (
    <div className="l18 page-in">
      <MHead title="核对账目" backTo="o/voice" />
      <Strip />
      <div className="l18-body">
        <section className="pane l18-src" aria-label="语音原文">
          <div className="l18-src__h">
            <button className="l18-play" onClick={() => speak(text)} disabled={!canSpeak()} aria-label="朗读原文">
              <Play size={14} fill="currentColor" /> {secs}″
            </button>
            <span className="l18-src__k">
              {draft.source === "text" ? "文字原文" : "语音原文"}
              <i aria-hidden="true">·</i>
              <label className="l18-src__date" title="改记账日期（可补记前几天的账）">
                {md(date)}
                {today && date !== today ? "（补记）" : ""}
                <Calendar size={14} aria-hidden="true" />
                <input
                  type="date"
                  value={date}
                  max={today}
                  min={today ? addDays(today, -60) : undefined}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setDate(e.target.value);
                    setEntries((l) => l?.map((x) => ({ ...x, date: e.target.value })));
                  }}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker();
                    } catch {}
                  }}
                  aria-label="记账日期"
                />
              </label>
            </span>
            {editText == null && (
              <button className="l18-edit" onClick={() => setEditText(text)}>
                <Pencil size={14} /> 编辑
              </button>
            )}
          </div>
          {editText == null ? (
            <p className="l18-src__t">{text}</p>
          ) : (
            <div className="l18-src__e">
              <textarea rows={3} value={editText} onChange={(e) => setEditText(e.target.value)} aria-label="修改原文" />
              <div className="row">
                <Btn variant="ghost" size="sm" onClick={() => setEditText(null)}>
                  取消
                </Btn>
                <Btn
                  size="sm"
                  disabled={!editText.trim()}
                  onClick={() => {
                    setText(editText.trim());
                    setEditText(null);
                    parse(editText.trim(), date);
                  }}
                >
                  重新识别
                </Btn>
              </div>
            </div>
          )}
        </section>

        <div className="deck l18-deck">
          <h2>
            识别到 <em>{entries ? list.length : "…"}</em> 笔
          </h2>
          <span>{!entries ? "识别中" : pendingN ? `${pendingN} 笔待核对` : "待确认"}</span>
        </div>
        <div className="l18-badge" role="status">
          {status?.phase ? (
            <AiBadge source="pending" label="正在识别…" />
          ) : status?.source === "ai" ? (
            <>
              <AiBadge source="ai" model={status.model} ms={status.ms} label="SAIG 拆账" />
              <span className={cx("l18-badge__chk", !status.agree && "is-warn")}>{status.agree ? "规则校验一致" : `规则校验：${status.differ} 笔不一致`}</span>
            </>
          ) : status?.source === "rule" ? (
            <>
              <AiBadge source="rule" label="规则识别" />
              <span className="l18-badge__why">模型未参与：{status.error?.message || "模型不可用"}</span>
            </>
          ) : status?.error ? (
            <span className="l18-badge__why">{status.source === "fail" ? "识别失败：" : ""}{status.error.message}</span>
          ) : null}
        </div>
        {!entries && status?.phase && (
          <div className="pane l18-wait" aria-hidden="true">
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton" />
          </div>
        )}

        {entries && !list.length && (
          <div className="pane l18-none">
            没听出账目。可以说「鱼籽面卖了六十碗」「进猪肉三百」，或点上面的「编辑」改原文。
          </div>
        )}
        {list.map((e, i) => (
          <EntryCard
            key={e.key}
            e={e}
            i={i}
            menu={menu}
            date={date}
            editing={editing === e.key}
            redoing={redoing === e.key}
            onEdit={() => (setRedoing(null), setEditing(e.key))}
            onRedo={() => (setEditing(null), setRedoing(e.key))}
            onDel={() => (touch(), setEntries((l) => l.filter((x) => x.key !== e.key)))}
            onSave={(next) => (update(e.key, () => next), setEditing(null))}
            onCancel={() => {
              if (e.fresh) setEntries((l) => l.filter((x) => x.key !== e.key));
              setEditing(null);
              setRedoing(null);
            }}
            onOk={() => update(e.key, (x) => ({ ...x, ok: true }))}
            onReplace={(news, _t, via) => {
              touch();
              setEntries((l) => l.flatMap((x) => (x.key === e.key ? news.map((n) => ({ ...n, via, date: n.date || date })) : [x])));
              setRedoing(null);
            }}
          />
        ))}
        {entries && (
          <button
            className="pane l18-add"
            onClick={() => {
              const b = blank(date);
              touch();
              setEntries((l) => [...(l || []), b]);
              setRedoing(null);
              setEditing(b.key);
            }}
          >
            <Plus size={18} /> 补一笔
          </button>
        )}

        <section className="pane l18-total" aria-label="本次合计">
          {out > 0 && (
            <div>
              <b>本次支出</b>
              <span className="money">{yuan(out)}</span>
            </div>
          )}
          {inc !== 0 && (
            <div>
              <b>本次收入</b>
              <span className="l18-total__in">{yuan(inc)}</span>
            </div>
          )}
          {!out && !inc && (
            <div>
              <b>本次合计</b>
              <span className="muted">¥0</span>
            </div>
          )}
        </section>
        <Note>{pendingN ? "标黄的条目核对或修改后才能入账" : `点某一笔可修改或删除 · 确认后计入${today && date !== today ? " " + md(date) + " " : "今日"}流水`}</Note>
      </div>
      <BarButtons
        a="重新录音"
        onA={() => {
          writeDraft(null);
          hush();
          go("o/voice");
        }}
        b={busy ? "正在入账…" : pendingN ? `还有 ${pendingN} 笔待核对` : `确认入账（${list.length} 笔）`}
        onB={confirm}
        bDisabled={busy || !list.length || pendingN > 0 || Boolean(working)}
      />
    </div>
  );
}
