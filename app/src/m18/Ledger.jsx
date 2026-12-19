// 18.04–18.07 经营账本（店主电脑工作台）：日报 / 周报 / 备料建议。
// 数据全部来自 /api/app/ledger/*（只读当前店主的账目）；手机上语音入账后这里实时刷新。
import React, { useEffect, useRef, useState } from "react";
import { TrendingUp, Calendar, ChevronDown, Mic, Pencil, Trash2, Plus, Settings2, Minus, Download, ListChecks } from "lucide-react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { OwnerShell, SubTabs, Kpis, Card, Table, Tr } from "../ui/owner.jsx";
import { Btn, Chip, Dialog, Loading, Empty, cx, toast } from "../ui/kit.jsx";
import { AiBadge } from "../ui/ai-ui.jsx";
import { TYPE, yuan, fmt, signed, md, qtyText, entryImg, addDays, useLedgerEvents } from "./shared.jsx";
import { EntryForm } from "./Check.jsx";
import "./m18.css";

const TABS = [
  ["日报", "day"],
  ["周报", "week"],
  ["备料建议", "prep"],
];
const COLORS = ["#1354D6", "#25BAA6", "#FF9929", "#9B6BF2", "#E0528B"];
const BAR_COLORS = ["#1354D6", "#25BAA6", "#EB5E18", "#9B6BF2", "#E0528B"];
const dot = (d) => `${+d.slice(5, 7)}.${+d.slice(8, 10)}`;
/** 天气来源的标签：实时预报 / 店主设定 / 天气获取失败后按店主设定或平常客流 */
const weatherChip = (w) => (w.source === "live" ? "实时预报" : w.source === "owner" ? (w.fallback ? "按店主设定" : "店主设定") : "按平常客流");
/** 实时预报的细节：气温、降水（缺的项不写） */
const liveDetail = (w) =>
  ["Open-Meteo 实时预报", w.tmin != null && w.tmax != null ? `${fmt(w.tmin)}–${fmt(w.tmax)}℃` : "", w.precip != null ? `降水 ${fmt(w.precip)} 毫米` : ""].filter(Boolean).join(" · ");

/** 日期按钮：点开浏览器自带的日期选择 */
function DateBox({ value, label, min, max, onChange }) {
  const ref = useRef();
  return (
    <div className="l18-datebox">
      <button
        type="button"
        onClick={() => {
          try {
            ref.current?.showPicker();
          } catch {
            ref.current?.focus();
          }
        }}
        aria-label={"选择日期，当前 " + label}
      >
        <Calendar size={17} aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <input ref={ref} type="date" value={value} min={min} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} tabIndex={-1} aria-hidden="true" />
    </div>
  );
}

export function LedgerPage({ query, path }) {
  const tab = TABS.some(([, k]) => k === query.tab) ? query.tab : "day";
  const me = useApi("ledger/day"); // 取「今天」
  const today = me.data?.today;
  const date = query.date || today;
  const [month, setMonth] = useState(false);
  const [settings, setSettings] = useState(false);
  const setQ = (q) => go("w/ledger", { tab, date: query.date, ...q }, { replace: true });
  const plan = date ? addDays(date, 1) : null;
  const actions = (
    <>
      <Btn variant="soft" onClick={() => setMonth(true)}>
        <TrendingUp size={17} /> 30 天模拟流水
      </Btn>
      {date && (
        <DateBox
          value={tab === "prep" ? plan : date}
          label={tab === "day" ? date : tab === "week" ? `${dot(addDays(date, -6))}  —  ${dot(date)}` : md(plan)}
          min={today && addDays(today, tab === "prep" ? -28 : -29)}
          max={today && (tab === "prep" ? addDays(today, 1) : today)}
          onChange={(v) => setQ({ date: tab === "prep" ? addDays(v, -1) : v })}
        />
      )}
      <Btn variant="ghost" onClick={() => go("w/ledger/test")} title="验收：10 句语音记账测试">
        <ListChecks size={17} /> 10 句测试
      </Btn>
      <Btn className="l18-voicebtn" onClick={() => go("o/voice")}>
        <Mic size={17} /> 语音记账
      </Btn>
    </>
  );
  return (
    <OwnerShell path={path} title="经营账本" sub="仅店主本人可见" actions={actions} tabs={<SubTabs items={TABS} active={TABS.findIndex(([, k]) => k === tab)} onChange={(k) => go("w/ledger", { tab: k, date: query.date })} />}>
      {!date ? (
        me.error ? (
          <Empty title="账本打不开">{me.error.message}</Empty>
        ) : (
          <Loading />
        )
      ) : tab === "day" ? (
        <DayView date={date} today={today} />
      ) : tab === "week" ? (
        <WeekView end={date} today={today} onDay={(d) => go("w/ledger", { tab: "day", date: d })} />
      ) : (
        <PrepView date={plan} onSettings={() => setSettings(true)} />
      )}
      {month && <MonthDialog onClose={() => setMonth(false)} onDay={(d) => (setMonth(false), go("w/ledger", { tab: "day", date: d }))} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </OwnerShell>
  );
}

/* ------------------------------------------------------------------ */
/* 日报                                                                */
/* ------------------------------------------------------------------ */
function Donut({ items, total }) {
  const R = 80, C = 2 * Math.PI * R;
  let acc = 0;
  const parts = items.filter((x) => x.qty > 0);
  return (
    <svg viewBox="0 0 220 220" className="l18-donut" role="img" aria-label={"面食销量占比：" + items.map((x) => `${x.name} ${x.pct}%`).join("，")}>
      <circle cx="110" cy="110" r={R} fill="none" stroke="#EEF3FB" strokeWidth="30" />
      {parts.map((x, i) => {
        const frac = x.qty / total;
        const gap = parts.length > 1 ? 2 : 0;
        const len = Math.max(0, frac * C - gap);
        const el = <circle key={x.menuId} cx="110" cy="110" r={R} fill="none" stroke={COLORS[items.indexOf(x)]} strokeWidth="30" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc + C / 4} />;
        acc += frac * C;
        return el;
      })}
      <text x="110" y="108" textAnchor="middle" className="l18-donut__v">
        {fmt(total)} 碗
      </text>
      <text x="110" y="132" textAnchor="middle" className="l18-donut__l">
        总销量
      </text>
    </svg>
  );
}

function DayView({ date, today }) {
  const { data, error, loading, reload } = useApi("ledger/day?date=" + date);
  useLedgerEvents(() => reload());
  const [filter, setFilter] = useState("all");
  const [edit, setEdit] = useState(null); // 条目或 "new"
  const [del, setDel] = useState(null);
  const [flash, setFlash] = useState(0);
  const prev = useRef(null);
  useEffect(() => {
    if (data && prev.current != null && data.kpi.count > prev.current) setFlash(Date.now());
    if (data) prev.current = data.kpi.count;
  }, [data]);
  if (!data) return loading ? <Loading /> : <Empty title="日报加载失败">{error?.message}</Empty>;
  const k = data.kpi;
  const isToday = date === today;
  const list = data.entries.filter((e) => filter === "all" || e.type === filter);
  const cols = [
    ["项目", "1.7fr"],
    ["类型", "0.7fr"],
    ["数量", "0.7fr"],
    ["金额", "0.9fr", "right"],
    ["", "70px"],
  ];
  async function save(next) {
    try {
      const body = { type: next.type, item: next.item, menuId: next.menuId, qty: next.qty, unit: next.unit, price: next.price, amount: next.amount };
      if (edit === "new") await api.post("ledger/entries", { entries: [body], date, source: "manual" });
      else await api.put("ledger/entries/" + edit.id, body);
      toast(edit === "new" ? "已补记一笔" : "已修改", "ok");
      setEdit(null);
      reload();
    } catch (e) {
      toast(e.message, "bad");
    }
  }
  async function remove() {
    try {
      await api.del("ledger/entries/" + del.id);
      toast("已删除", "ok");
      setDel(null);
      reload();
    } catch (e) {
      toast(e.message, "bad");
    }
  }
  return (
    <>
      <Kpis
        items={[
          [isToday ? "今日收入" : "当日收入", yuan(k.income)],
          [k.expense ? "采购及其他支出" : "采购支出", yuan(k.out), "basket", "orange"],
          ["收支差额", yuan(k.diff), "ledger"],
          ["售出面食", `${fmt(k.bowls)} 碗`, "scallion"],
        ]}
      />
      <div className="l18-grid">
        <Card
          className={cx("l18-day", flash && Date.now() - flash < 3000 && "is-flash")}
          title={
            <>
              当日流水 <span className="l18-dotsep">·</span> 共 {k.count} 笔
            </>
          }
          action={
            <div className="row">
              <Btn variant="plain" onClick={() => setEdit("new")}>
                <Plus size={16} /> 补记
              </Btn>
              <select className="l18-filter" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="按类型筛选">
                <option value="all">全部类型</option>
                <option value="sale">销售</option>
                <option value="purchase">采购</option>
                <option value="expense">其他支出</option>
                <option value="refund">退单</option>
              </select>
            </div>
          }
        >
          {!data.entries.length ? (
            <Empty icon="ledger" title="这一天还没有账">
              用手机「语音记账」说一句，这里会实时出现。
            </Empty>
          ) : (
            <Table cols={cols} className="l18-table">
              <div className="l18-table__body">
                {list.map((e) => {
                  const img = entryImg(e, data.menu);
                  const t = TYPE[e.type];
                  return (
                    <Tr key={e.id} cols={cols}>
                      <span className="l18-cell">
                        <img className={img.dish ? "is-dish" : "is-icon"} src={img.src} alt="" />
                        <b>{e.item}</b>
                        {e.source !== "seed" && <em className="l18-src-tag">{e.source === "voice" ? "语音" : e.source === "text" ? "文字" : "补记"}</em>}
                      </span>
                      <span>
                        <Chip tone={t.tone}>{t.name}</Chip>
                      </span>
                      <span>{e.type === "sale" || e.type === "refund" ? qtyText(e) : e.qty != null ? qtyText(e) : "—"}</span>
                      <b className={cx("l18-amt", t.sign > 0 ? "is-in" : "is-out")}>{signed(e)}</b>
                      <span className="l18-ops">
                        <button onClick={() => setEdit(e)} aria-label={"修改 " + e.item} title="修改">
                          <Pencil size={15} />
                        </button>
                        <button onClick={() => setDel(e)} aria-label={"删除 " + e.item} title="删除">
                          <Trash2 size={15} />
                        </button>
                      </span>
                    </Tr>
                  );
                })}
              </div>
            </Table>
          )}
        </Card>
        <Card title="面食销量占比">
          {k.bowls > 0 ? (
            <div className="l18-mix">
              <Donut items={data.mix} total={data.mix.reduce((s, x) => s + Math.max(0, x.qty), 0)} />
              <ul>
                {data.mix.map((x, i) => (
                  <li key={x.menuId}>
                    <i style={{ background: COLORS[i] }} />
                    <span>{x.name}</span>
                    <em>{fmt(x.qty)} 碗</em>
                    <b>{x.pct}%</b>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Empty icon="scallion" title="这一天没有面食销量" />
          )}
        </Card>
      </div>
      <p className="l18-foot">收支差额不等于利润。{data.entries.some((e) => e.menuId) ? "菜品图片为 AI 生成。" : ""}数据为模拟流水与店主本人录入。</p>
      {edit && (
        <Dialog title={edit === "new" ? `补记一笔 · ${md(date)}` : "修改账目"} onClose={() => setEdit(null)} width={460}>
          <EntryForm entry={edit === "new" ? { type: "purchase", item: "", qty: null, unit: "", amount: null, menuId: null } : edit} menu={data.menu} onSave={save} onCancel={() => setEdit(null)} />
        </Dialog>
      )}
      {del && (
        <Dialog
          title="删除这条账目？"
          onClose={() => setDel(null)}
          width={420}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setDel(null)}>
                取消
              </Btn>
              <Btn variant="danger" onClick={remove}>
                删除
              </Btn>
            </>
          }
        >
          <p>
            {md(del.date)} · {TYPE[del.type].name} · {del.item} {yuan(del.amount)}
          </p>
          <p className="muted">删除后日报、周报和备料建议会马上重算。</p>
        </Dialog>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 周报                                                                */
/* ------------------------------------------------------------------ */
function Bars({ days, today, onDay }) {
  const W = 790, H = 330, L = 56, B = 290, T = 40;
  const max = Math.max(...days.map((d) => d.bowls), 1);
  const step = max <= 40 ? 10 : max <= 100 ? 25 : max <= 200 ? 50 : 100;
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const y = (v) => B - ((B - T) * v) / top;
  const slot = (W - L - 10) / days.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="l18-bars" role="img" aria-label={"近 7 天面食销量：" + days.map((d) => `${d.label} ${d.bowls} 碗`).join("，")}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - 6} y1={y(v)} y2={y(v)} stroke="#E1E9F4" />
          <text x={L - 14} y={y(v) + 4} textAnchor="end" className="l18-bars__ax">
            {v}
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        const x = L + slot * i + (slot - 49) / 2;
        const on = d.date === today;
        return (
          <g key={d.date} className="l18-bars__g" onClick={() => onDay(d.date)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onDay(d.date)} aria-label={`${d.label} ${d.bowls} 碗，查看日报`}>
            <title>{`${d.label}${d.weather ? " · " + d.weather : ""}：${d.bowls} 碗，收入 ${yuan(d.income)}，支出 ${yuan(d.out)}`}</title>
            <rect x={x - 8} y={T - 30} width={65} height={B - T + 60} fill="transparent" />
            <rect x={x} y={y(d.bowls)} width={49} height={Math.max(0, B - y(d.bowls))} rx={6} fill={on ? "#1354D6" : "#9BBDFB"} />
            <text x={x + 24.5} y={y(d.bowls) - 10} textAnchor="middle" className="l18-bars__v">
              {d.bowls}
            </text>
            <text x={x + 24.5} y={B + 26} textAnchor="middle" className={cx("l18-bars__ax", on && "is-on")}>
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function WeekView({ end, today, onDay }) {
  const { data, error, loading, reload } = useApi("ledger/week?end=" + end);
  useLedgerEvents(() => reload());
  if (!data) return loading ? <Loading /> : <Empty title="周报加载失败">{error?.message}</Empty>;
  const k = data.kpi;
  const top = Math.max(...data.dishes.map((d) => d.qty), 1);
  return (
    <>
      <Kpis
        items={[
          ["7 天收入", yuan(k.income)],
          [k.expense ? "采购及其他支出" : "采购支出", yuan(k.out), "basket", "orange"],
          ["收支差额", yuan(k.diff), "ledger"],
          ["7 天售面", `${fmt(k.bowls)} 碗`, "scallion"],
        ]}
      />
      <div className="l18-grid">
        <Card title="近 7 天面食销量" action={<Chip tone="soft" className="l18-chip-lg">日均 {fmt(k.avg)} 碗</Chip>}>
          <Bars days={data.days} today={today} onDay={onDay} />
        </Card>
        <Card title="本周销量" bodyClass="l18-dish">
          <ul>
            {data.dishes.map((d, i) => (
              <li key={d.menuId}>
                <img src={d.img} alt="" />
                <div>
                  <p>
                    <span>{d.name}</span>
                    <b>{fmt(d.qty)} 碗</b>
                  </p>
                  <span className="l18-track">
                    <i style={{ width: `${(100 * Math.max(0, d.qty)) / top}%`, background: BAR_COLORS[i % BAR_COLORS.length] }} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <Btn block size="lg" onClick={() => go("w/ledger", { tab: "prep", date: end })}>
            查看明日备料 ›
          </Btn>
        </Card>
      </div>
      <p className="l18-foot">收支差额不等于利润。点柱子可以看那天的日报。菜品图片为 AI 生成。</p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 备料建议                                                            */
/* ------------------------------------------------------------------ */
function PrepView({ date, onSettings }) {
  const [bowls, setBowls] = useState(null);
  const [draft, setDraft] = useState("");
  useEffect(() => setBowls(null), [date]);
  const q = `date=${date}${bowls != null ? "&bowls=" + bowls : ""}`;
  const { data, error, loading, reload } = useApi("ledger/prep?" + q);
  const reason = useApi(data ? "ledger/prep/reason?" + q : null, [data?.plan, data?.factor, data?.weather?.label, data?.weather?.source, data?.basis?.total]);
  useLedgerEvents(() => reload());
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (data) setDraft(String(data.plan));
  }, [data?.plan]);
  if (!data) return loading ? <Loading /> : <Empty title="备料建议加载失败">{error?.message}</Empty>;
  const w = data.weather;
  const saved = data.saved && data.saved.plan === data.plan && data.saved.weather === w.label && data.saved.factor === data.factor;
  const pct = Math.round((1 - data.factor) * 100);
  async function save() {
    setSaving(true);
    try {
      await api.post("ledger/prep/save", { date, bowls: data.adjusted ? data.plan : undefined });
      toast("备料清单已保存", "ok");
      reload();
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setSaving(false);
    }
  }
  const setPlan = (n) => setBowls(Math.max(0, Math.min(2000, Math.round(n))));
  return (
    <>
      <section className="l18-banner" aria-label="天气与计划">
        <div className="l18-banner__w">
          <Chip tone={w.fallback ? "orange" : "soft"}>{weatherChip(w)}</Chip>
          <b>
            {w.city} <span>·</span> {w.label}
          </b>
          <small className={w.fallback ? "is-warn" : ""}>{w.source === "live" ? liveDetail(w) : w.error || "店主设定的天气"}</small>
          <button className="btn btn--plain l18-banner__set" onClick={onSettings}>
            <Settings2 size={14} /> 改天气、系数和每碗用料
          </button>
        </div>
        <span className="l18-banner__sep" />
        <div className="l18-banner__p">
          <span>建议备面</span>
          <div className="l18-banner__n">
            <b>{data.plan} 碗</b>
            <div className="l18-step" role="group" aria-label="手动调整碗数">
              <button onClick={() => setPlan(data.plan - 1)} aria-label="少一碗">
                <Minus size={15} />
              </button>
              <input value={draft} inputMode="numeric" onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))} onBlur={() => draft !== "" && +draft !== data.plan && setPlan(+draft)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label="计划碗数" />
              <button onClick={() => setPlan(data.plan + 1)} aria-label="多一碗">
                <Plus size={15} />
              </button>
            </div>
          </div>
          {data.adjusted && (
            <button className="btn btn--plain l18-reset" onClick={() => setBowls(null)}>
              恢复推算的 {data.computedPlan} 碗
            </button>
          )}
        </div>
        <div className="l18-banner__s">{saved ? <Chip tone="green">✓ 已保存</Chip> : <Chip tone="orange">待店主确认</Chip>}</div>
        <div className="l18-banner__art" aria-hidden="true" />
      </section>
      <div className="l18-grid l18-grid--prep">
        <Card title="明日备料单" action={<Chip tone={saved ? "green" : "soft"} className="l18-chip-lg">{saved ? "已保存" : md(date)}</Chip>} bodyClass="l18-prep">
          <div className="l18-ptable" role="table">
            <div className="l18-ptable__h" role="row">
              <span role="columnheader">原料</span>
              <span role="columnheader">用量依据</span>
              <span role="columnheader">备料量</span>
            </div>
            {data.items.map((i) => (
              <div className="l18-ptable__r" role="row" key={i.key} title={i.reason}>
                <span role="cell">
                  <b>{i.name}</b>
                  <small>{Array.isArray(i.scope) ? data.dishes.filter((d) => i.scope.includes(d.menuId)).map((d) => d.name).join("、") : "全部面食"}</small>
                </span>
                <span role="cell">{i.basisText.replace(/×/g, " × ")}</span>
                <span role="cell" className="num">
                  {i.display}
                </span>
              </div>
            ))}
            {!data.items.length && <p className="muted">还没有设置每碗用料，点「天气与用料设置」添加。</p>}
          </div>
          <div className="l18-prep__btns">
            <Btn variant="ghost" size="lg" onClick={() => go("w/ledger", { tab: "week", date: addDays(date, -1) })}>
              回到周报
            </Btn>
            {saved ? (
              <Btn size="lg" onClick={() => go("w/ledger", { tab: "day", date: addDays(date, -1) })}>
                返回经营日报
              </Btn>
            ) : (
              <Btn size="lg" onClick={save} disabled={saving}>
                {saving ? "正在保存…" : "保存清单"}
              </Btn>
            )}
          </div>
        </Card>
        <Card title={`为什么是 ${data.plan} 碗？`} bodyClass="l18-why">
          <div className="kv">
            <span className="kv__k">近 7 天销量</span>
            <span className="kv__v kv__v--strong">{fmt(data.basis.total)} 碗</span>
          </div>
          <div className="kv">
            <span className="kv__k">日均销量</span>
            <span className="kv__v kv__v--strong">{fmt(data.basis.avgShown)} 碗</span>
          </div>
          <div className="kv">
            <span className="kv__k">{pct > 0 ? `${w.label}预估下调` : pct < 0 ? `${w.label}预估上调` : `${w.label}不调整`}</span>
            <span className="kv__v kv__v--strong">{pct ? Math.abs(pct) + "%" : "系数 1"}</span>
          </div>
          <div className="l18-formula">
            {fmt(data.basis.avgShown)} × {fmt(data.factor)} {Math.abs(data.basis.avgShown * data.factor - data.computedPlan) < 1e-9 ? "＝" : "≈"} {data.computedPlan} 碗
            {data.adjusted && <small>店主调整为 {data.plan} 碗</small>}
          </div>
          <div className="l18-reason">
            {reason.loading || (!reason.data && !reason.error) ? (
              // 生成中只放占位：不挂 SAIG 徽标，也不先显示规则理由
              <div className="l18-reason__wait" role="status" aria-live="polite">
                <small>正在生成理由…</small>
                <span className="skeleton" />
                <span className="skeleton" />
                <span className="skeleton" />
              </div>
            ) : reason.error ? (
              <>
                <AiBadge source="rule" label="规则理由" />
                <span className="l18-reason__why">理由接口出错（{reason.error.message}），下面是规则版本</span>
                <p>{data.ruleReason}</p>
              </>
            ) : reason.data.source === "ai" ? (
              <>
                <AiBadge source="ai" model={reason.data.model} ms={reason.data.ms} label="SAIG 理由" />
                <p>{reason.data.text}</p>
              </>
            ) : (
              <>
                <AiBadge source="rule" label="规则理由" />
                {reason.data.reason && <span className="l18-reason__why">{reason.data.reason}</span>}
                <p>{reason.data.text}</p>
              </>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 30 天模拟流水                                                        */
/* ------------------------------------------------------------------ */
function MonthDialog({ onClose, onDay }) {
  const { data, error } = useApi("ledger/range");
  return (
    <Dialog
      title="30 天模拟流水"
      onClose={onClose}
      width={820}
      footer={
        <>
          <span className="muted l18-month__note">模拟流水由固定随机种子生成，近 7 天按设计算例固定；你录入的账会一起算进来。</span>
          <a className="btn btn--primary btn--md" href="api/app/ledger/export.csv" download>
            <Download size={16} /> 导出 CSV
          </a>
        </>
      }
    >
      {!data ? (
        error ? (
          <p className="bad">{error.message}</p>
        ) : (
          <Loading />
        )
      ) : (
        <div className="l18-month">
          <div className="l18-month__k">
            <span>
              30 天收入 <b>{yuan(data.kpi.income)}</b>
            </span>
            <span>
              支出 <b className="money">{yuan(data.kpi.out)}</b>
            </span>
            <span>
              收支差额 <b>{yuan(data.kpi.diff)}</b>
            </span>
            <span>
              售出面食 <b>{fmt(data.kpi.bowls)} 碗</b>
            </span>
          </div>
          <div className="l18-month__t" role="table">
            <div className="l18-month__h" role="row">
              <span>日期</span>
              <span>模拟天气</span>
              <span>面食</span>
              <span>收入</span>
              <span>支出</span>
              <span>差额</span>
              <span>笔数</span>
            </div>
            {[...data.days].reverse().map((d) => (
              <button key={d.date} className="l18-month__r" role="row" onClick={() => onDay(d.date)}>
                <span>{d.date}</span>
                <span>{d.weather || "—"}</span>
                <span>{d.bowls} 碗</span>
                <span>{yuan(d.income)}</span>
                <span className="money">{yuan(d.out)}</span>
                <span>{yuan(d.diff)}</span>
                <span className="muted">{d.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 天气与用料设置                                                       */
/* ------------------------------------------------------------------ */
function SettingsDialog({ onClose }) {
  const { data, error } = useApi("ledger/settings");
  const [s, setS] = useState(null);
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data && !s) setS(structuredClone(data.settings));
  }, [data]);
  useEffect(() => {
    api
      .get("weather/tomorrow")
      .then(setLive)
      .catch((e) => setLive({ live: { error: e.message } }));
  }, []);
  async function save() {
    setBusy(true);
    try {
      await api.put("ledger/settings", { weatherSource: s.weatherSource, manualWeather: s.manualWeather, factors: s.factors, recipe: s.recipe });
      toast("已保存，备料建议已重算", "ok");
      onClose();
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }
  const noodles = data?.menu || [];
  const setR = (i, patch) => setS({ ...s, recipe: s.recipe.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  return (
    <Dialog
      title="天气与用料设置"
      onClose={onClose}
      width={760}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            取消
          </Btn>
          <Btn onClick={save} disabled={!s || busy}>
            {busy ? "正在保存…" : "保存并重算"}
          </Btn>
        </>
      }
    >
      {!s ? (
        error ? (
          <p className="bad">{error.message}</p>
        ) : (
          <Loading />
        )
      ) : (
        <div className="l18-set">
          <h4>明天的天气用哪个</h4>
          <div className="l18-set__src">
            <label className={cx(s.weatherSource === "live" && "is-on")}>
              <input type="radio" name="src" checked={s.weatherSource === "live"} onChange={() => setS({ ...s, weatherSource: "live" })} />
              <span>
                <b>实时预报（Open-Meteo · {live?.place || live?.live?.city || "门店所在城市"}，默认）</b>
                <small>
                  {!live
                    ? "正在查询明天的预报…"
                    : live.live?.source === "live"
                      ? `明天 ${live.live.label} · ${liveDetail(live.live).replace("Open-Meteo 实时预报 · ", "")}`
                      : live.live?.error || "暂时查不到"}
                </small>
              </span>
            </label>
            <label className={cx(s.weatherSource === "owner" && "is-on")}>
              <input type="radio" name="src" checked={s.weatherSource === "owner"} onChange={() => setS({ ...s, weatherSource: "owner", manualWeather: s.manualWeather || "多云" })} />
              <span>
                <b>店主设定</b>
                <select value={s.manualWeather || ""} onChange={(e) => setS({ ...s, manualWeather: e.target.value || null })} aria-label="店主设定的天气">
                  <option value="">不设定</option>
                  {data.weathers.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <small>选实时预报时，预报 5 秒内取不到也按这里的天气算；不设定就按平常客流（系数 1）。</small>
              </span>
            </label>
          </div>
          <h4>天气系数（建议备面 = 近 7 天日均 × 系数）</h4>
          <div className="l18-set__f">
            {Object.entries(s.factors).map(([k, v]) => (
              <label key={k}>
                {k}
                <input type="number" step="0.05" min="0.3" max="1.5" value={v} onChange={(e) => setS({ ...s, factors: { ...s.factors, [k]: e.target.value } })} />
              </label>
            ))}
          </div>
          <h4>每碗用料</h4>
          <div className="l18-set__r">
            {s.recipe.map((r, i) => (
              <div key={i} className="l18-set__ri">
                <input value={r.name} onChange={(e) => setR(i, { name: e.target.value })} aria-label="原料名称" maxLength={12} />
                <input type="number" min="0" value={r.per} onChange={(e) => setR(i, { per: e.target.value })} aria-label="每碗用量" />
                <select value={r.unit} onChange={(e) => setR(i, { unit: e.target.value })} aria-label="单位">
                  {["克", "毫升", "个", "份", "片"].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
                <div className="l18-set__scope" role="group" aria-label="用在哪些面">
                  {noodles.map((m) => {
                    const on = r.scope === "all" || (Array.isArray(r.scope) && r.scope.includes(m.id));
                    return (
                      <button
                        key={m.id}
                        className={cx(on && "is-on")}
                        aria-pressed={on}
                        onClick={() => {
                          const cur = r.scope === "all" ? noodles.map((x) => x.id) : r.scope || [];
                          const next = on ? cur.filter((x) => x !== m.id) : [...cur, m.id];
                          setR(i, { scope: next.length === noodles.length ? "all" : next });
                        }}
                      >
                        {m.name.replace("炸酱面", "").replace("拌面", "")}
                      </button>
                    );
                  })}
                </div>
                <button className="l18-set__del" onClick={() => setS({ ...s, recipe: s.recipe.filter((_, k) => k !== i) })} aria-label={"删除 " + r.name}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {s.recipe.length < 12 && (
              <Btn variant="plain" onClick={() => setS({ ...s, recipe: [...s.recipe, { key: "r" + Date.now(), name: "", per: 10, unit: "克", scope: "all", note: "" }] })}>
                <Plus size={15} /> 加一种原料
              </Btn>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
