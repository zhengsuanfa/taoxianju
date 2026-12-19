// w/members 会员复购（21.11）：复购统计（口径可核对）、到店提醒（先预览再发送，只发给已同意的会员）、会员名单与同意 / 退订审计。
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, ShieldCheck, Sparkles } from "lucide-react";
import { cx, Btn, Chip, Loading, Empty, toast } from "../ui/kit.jsx";
import { OwnerShell, SubTabs, Kpis, Card, Table, Tr, useOwner } from "../ui/owner.jsx";
import { AiBadge, CountUp } from "../ui/ai-ui.jsx";
import { api, useApi, useEvents } from "../lib/api.js";
import { go } from "../lib/router.js";
import { runTask } from "../ai.js";
import { CONSENT_ACTIONS, dot, md, when } from "./lib.js";
import { currentSource, draftFrom, sourceLabel, templateFrom } from "./source.js";
import "./members.css";

const RANGES = [7, 30, 90];
const TABS = [
  ["复购统计", "stats"],
  ["到店提醒", "remind"],
  ["会员与授权", "list"],
];

/** 多个实时事件合并成一次刷新 */
function useDebounced(fn, ms = 500) {
  const t = useRef();
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => () => clearTimeout(t.current), []);
  return () => {
    clearTimeout(t.current);
    t.current = setTimeout(() => f.current(), ms);
  };
}

export function MembersPage({ query, path }) {
  const { owner } = useOwner();
  const days = RANGES.includes(+query.days) ? +query.days : 30;
  const tab = TABS.some(([, k]) => k === query.tab) ? query.tab : "stats";
  const stats = useApi(`members/stats?days=${days}`, [days]);
  const s = stats.data?.stats;
  const [tick, setTick] = useState(0);
  const refresh = useDebounced(() => {
    stats.reload();
    setTick((n) => n + 1);
  });
  // 新订单（后厨）、入会 / 订阅 / 退订（店主主题）都会让数字实时变化
  useEvents(owner ? ["owner:" + owner.id, "kitchen:" + owner.shopId] : [], (type) => {
    if (type === "review.bad") return;
    refresh();
  });
  const nav = (q) => go("w/members", { ...query, ...q });

  const actions = (
    <>
      <div className="w21-range" role="group" aria-label="统计时间范围">
        <span className="w21-range__d">{s ? `${dot(s.from)}  —  ${dot(s.to)}` : "…"}</span>
        {RANGES.map((d) => (
          <button key={d} className={cx(d === days && "is-on")} aria-pressed={d === days} onClick={() => nav({ days: d })}>
            近 {d} 天
          </button>
        ))}
      </div>
      <Btn size="lg" className="w21-switch" onClick={() => window.open(location.pathname + "#/m/club", "txj-club")}>
        切到街坊卡 <ExternalLink size={16} />
      </Btn>
    </>
  );

  return (
    <OwnerShell
      path={path}
      title="会员复购"
      sub="模拟数据"
      actions={actions}
      tabs={<SubTabs items={TABS} active={TABS.findIndex(([, k]) => k === tab)} onChange={(k) => nav({ tab: k })} />}
    >
      {tab === "stats" && <StatsTab stats={stats} days={days} />}
      {tab === "remind" && <RemindTab tick={tick} />}
      {tab === "list" && <ListTab days={days} tick={tick} />}
    </OwnerShell>
  );
}

/* ---------- 复购统计 ---------- */
function StatsTab({ stats, days }) {
  const s = stats.data?.stats;
  if (!s) return stats.error ? <Empty title="统计没加载出来">{stats.error.message}</Empty> : <Loading />;
  const pct = (n) => (s.consumers ? Math.round((n / s.consumers) * 1000) / 10 : 0);
  return (
    <>
      <Kpis
        items={[
          ["消费会员", <CountUp key="a" value={s.consumers} suffix=" 人" />],
          ["复购会员", <CountUp key="b" value={s.repeaters} suffix=" 人" />, "xiaotao"],
          ["复购率", <CountUp key="c" value={s.rate} digits={Number.isInteger(s.rate) ? 0 : 1} suffix="%" />, "ledger", "primary"],
          ["仅消费一次", <CountUp key="d" value={s.once} suffix=" 人" />, "scallion"],
        ]}
      />
      <div className="w21-grid">
        <Card title="消费频次分布" className="w21-dist">
          {s.consumers ? (
            <div className="w21-donut">
              <Donut total={s.consumers} part={s.repeaters} />
              <div className="w21-legend">
                <div>
                  <i className="is-light" />
                  <b>仅消费 1 次</b>
                  <em>{s.once} 人</em>
                  <span>{pct(s.once)}%</span>
                </div>
                <div>
                  <i />
                  <b>2 次及以上</b>
                  <em>{s.repeaters} 人</em>
                  <span>{pct(s.repeaters)}%</span>
                  <small>
                    2 次 {s.dist[1].n} · 3 次 {s.dist[2].n} · 4 次及以上 {s.dist[3].n}（人）
                  </small>
                </div>
              </div>
            </div>
          ) : (
            <Empty title={`近 ${days} 天还没有会员消费`}>有会员下单后，这里会实时更新。</Empty>
          )}
        </Card>
        <Card title="复购率怎么算？" className="w21-how">
          <p className="w21-formula" aria-label={`复购率 ${s.formula}`}>
            {s.repeaters}　÷　{s.consumers}　=　{s.rate}%
          </p>
          <dl className="w21-def">
            <div>
              <dt className="is-num">分子</dt>
              <dd>期内有至少 2 笔有效订单的会员</dd>
            </div>
            <div>
              <dt>分母</dt>
              <dd>期内有消费的会员</dd>
            </div>
          </dl>
          <p className="w21-note">
            会员去重，不计取消或全额退款的订单。本期 {s.from} 至 {s.to} 共 {s.orders.valid} 笔有效订单，剔除已取消 {s.orders.cancelled} 笔、全额退款 {s.orders.refunded} 笔
            {s.onlyInvalid ? `（${s.onlyInvalid} 位会员只有这类订单，不计入分母）` : ""}。
          </p>
          <div className="w21-tell">
            <img src="art/icon/xiaotao.png" alt="" />
            <span>只展示汇总统计，不显示顾客身份。</span>
            <a href={`api/app/members/stats.csv?days=${days}`} download>
              <Download size={15} /> 核对明细（仅会员编号）
            </a>
          </div>
        </Card>
      </div>
    </>
  );
}

function Donut({ total, part, size = 270 }) {
  const r = size / 2 - 19.5;
  const C = 2 * Math.PI * r;
  const frac = total ? part / total : 0;
  return (
    <svg className="w21-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`消费会员 ${total} 人，其中复购 ${part} 人`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#D7E6FF" strokeWidth="39" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="39"
        strokeDasharray={`${C * frac} ${C}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="w21-ring__arc"
      />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" className="w21-ring__t">
        {total} 人
      </text>
    </svg>
  );
}

/* ---------- 到店提醒 ---------- */
const AUD = [
  ["all", "全部会员"],
  ["lapsed", "近 14 天没来过的会员"],
];

// 本次打开工作台的提醒正文（模块级：切到别的标签再回来沿用，自动起草只触发一次）
const draftStore = {
  s: { audience: "all", text: "", base: null, drafting: false, auto: false },
  subs: new Set(),
  set(patch) {
    this.s = { ...this.s, ...(typeof patch === "function" ? patch(this.s) : patch) };
    this.subs.forEach((f) => f(this.s));
  },
};
function useDraft() {
  const [s, set] = useState(draftStore.s);
  useEffect(() => {
    draftStore.subs.add(set);
    set(draftStore.s);
    return () => draftStore.subs.delete(set);
  }, []);
  return s;
}

/**
 * 请 SAIG 起草正文（任务 member.remind；服务端只把门店菜单、营业时间和会员规则发给模型）。
 * auto = 打开提醒页时的自动起草：期间正文显示占位，失败时退回模板并写明原因。
 * 手动「小陶帮写」失败时保留店主当前的正文。
 */
async function draftRemind(audience, template, { auto = false } = {}) {
  if (draftStore.s.drafting || (auto && draftStore.s.auto)) return null;
  draftStore.set(auto ? { drafting: true, auto: true, text: "", base: null } : { drafting: true });
  let next;
  try {
    next = draftFrom(await runTask("member.remind", { audience }), template);
  } catch (e) {
    next = templateFrom(template, e);
  }
  draftStore.set((s) => {
    if (auto || next.source === "ai") return { drafting: false, text: next.text, base: next };
    const keepTemplate = currentSource(s.base, s.text) === "template";
    return { drafting: false, base: keepTemplate ? { ...s.base, error: next.error } : s.base };
  });
  return next;
}

function SourceTag({ source, base }) {
  if (source === "pending") return <AiBadge source="pending" label="SAIG 正在起草…" />;
  if (source === "ai") return <AiBadge source="ai" model={base?.model} ms={base?.ms} />;
  if (source === "template") return <AiBadge source="rule" label="模板" error={base?.error} />;
  if (source === "owner") return <Chip tone="gray" className="w21-owner">店主撰写</Chip>;
  return null;
}

function RemindTab({ tick }) {
  const list = useApi("campaigns", [tick]);
  const opts = list.data?.options;
  const { audience, text, base, drafting } = useDraft();
  const source = drafting ? "pending" : currentSource(base, text);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const tplOf = (a) => opts?.templates?.[a] || opts?.defaultText || "";
  // 打开提醒页：自动请 SAIG 起草一次
  useEffect(() => {
    if (opts && !draftStore.s.auto) draftRemind(draftStore.s.audience, tplOf(draftStore.s.audience), { auto: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts]);
  useEffect(() => setPreview(null), [audience, text]);

  function pickAudience(a) {
    draftStore.set((s) => {
      // 正文还是模板原文：换成这类会员的模板
      if (!s.drafting && currentSource(s.base, s.text) === "template") {
        const t = tplOf(a);
        return { audience: a, text: t, base: { ...s.base, text: t } };
      }
      return { audience: a };
    });
  }
  async function redraft() {
    const next = await draftRemind(audience, tplOf(audience));
    if (next && next.source !== "ai") toast("小陶暂时写不了，已保留当前正文：" + (next.error?.friendly || "模型暂不可用"), "warn");
  }
  // 小屏时预览 / 结果可能在卡片可视区下方：出现时滚到可见处
  const reveal = useCallback((el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" }), []);
  async function run(isPreview) {
    setBusy(true);
    try {
      const j = await api.post("campaigns/remind", { audience, text, preview: isPreview, textSource: source, model: source === "ai" ? base?.model : undefined });
      if (isPreview) {
        setPreview(j);
        setResult(null);
      } else {
        setResult(j);
        setPreview(null);
        list.reload();
        toast(`已发送：送达 ${j.counts.sent}、排队 ${j.counts.scheduled}，拦截未同意 ${j.counts.blocked}`, "ok");
      }
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }

  const len = text.replace(/\s+/g, " ").trim().length;
  return (
    <div className="w21-grid w21-grid--remind">
      <Card title="发送到店提醒" action={<Chip tone="soft">微信服务通知 · 模拟</Chip>} className="w21-send">
        <div className="w21-field">
          <span className="w21-label">发给谁</span>
          <div className="w21-seg" role="radiogroup">
            {AUD.map(([k, t]) => (
              <button key={k} role="radio" aria-checked={audience === k} className={cx(audience === k && "is-on")} onClick={() => pickAudience(k)}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <label className="w21-field">
          <span className="w21-label">
            正文 <small className={cx(len > 80 && "bad")}>{len}/80</small>
          </span>
          <textarea
            rows={2}
            value={text}
            maxLength={120}
            readOnly={drafting}
            aria-busy={drafting || undefined}
            className={cx(drafting && "is-drafting")}
            placeholder={drafting ? "SAIG 正在按本店菜单和会员规则起草正文…" : "写一句给街坊的到店提醒"}
            onChange={(e) => draftStore.set({ text: e.target.value })}
          />
        </label>
        <div className="w21-ai">
          <Btn variant="soft" size="sm" onClick={redraft} disabled={drafting || !opts}>
            <Sparkles size={15} /> 小陶帮写
          </Btn>
          <SourceTag source={source} base={base} />
          <span className="w21-foot">发送时自动附上：{opts?.footer}</span>
        </div>
        <p className="w21-foot">小陶起草时只用本店菜单、营业时间和会员规则，不读取任何会员信息；改过的正文记为「店主撰写」。</p>
        <p className="w21-guard">
          <ShieldCheck size={16} /> 只发给已同意的会员（按各自选的渠道、频率、时段）；未同意的一律拦截，不进收件箱。
        </p>
        {!preview && !result && (
          <Btn size="lg" block disabled={busy || drafting || !len || len > 80} onClick={() => run(true)}>
            {busy ? "计算中…" : "先预览发送范围"}
          </Btn>
        )}
        {preview && (
          <div className="w21-preview" role="status" ref={reveal}>
            <div className="w21-nums">
              <div className="is-go">
                <b>{preview.counts.delivered}</b>
                <span>将发送（已同意）</span>
              </div>
              <div className="is-stop">
                <b>{preview.counts.blocked}</b>
                <span>拦截（未同意）</span>
              </div>
              <div>
                <b>{preview.counts.limited}</b>
                <span>频率限制</span>
              </div>
            </div>
            <p>
              {preview.audienceName} {preview.counts.targeted} 位：
              {preview.counts.sent ? `现在在顾客选的时段内，立即送达 ${preview.counts.sent} 位；` : ""}
              {preview.schedule.map((x) => `${md(x.date)} ${x.time} 送达 ${x.n} 位`).join("，")}
              {preview.counts.scheduled ? "（不在顾客选的时段，排队到时段开始）；" : ""}
              {preview.counts.limited ? `${preview.counts.limited} 位本月已收到过，按频率不再发送；` : ""}
              {preview.counts.blocked} 位没有同意接收提醒，不发送。
            </p>
            <div className="w21-preview__b">
              <Btn variant="ghost" onClick={() => setPreview(null)}>
                返回修改
              </Btn>
              <Btn disabled={busy || drafting || !preview.counts.delivered} onClick={() => run(false)}>
                {preview.counts.delivered ? `确认发送给 ${preview.counts.delivered} 位已同意会员` : "没有可发送的会员"}
              </Btn>
            </div>
          </div>
        )}
        {result && (
          <div className="w21-preview is-done" role="status" ref={reveal}>
            <div className="w21-nums">
              <div className="is-go">
                <b>{result.counts.sent}</b>
                <span>已送达</span>
              </div>
              <div>
                <b>{result.counts.scheduled}</b>
                <span>排队到顾客时段</span>
              </div>
              <div className="is-stop">
                <b>{result.counts.blocked}</b>
                <span>拦截（未同意）</span>
              </div>
              <div>
                <b>{result.counts.limited}</b>
                <span>频率限制</span>
              </div>
            </div>
            <div className="w21-preview__b">
              <p>已记入右侧发送记录。顾客在「我收到的提醒」里能看到；排队的提醒到点前顾客退订就自动作废。</p>
              <Btn variant="ghost" onClick={() => setResult(null)}>
                再发一次
              </Btn>
            </div>
          </div>
        )}
      </Card>
      <Card title="提醒发送记录" action={<span className="muted">{list.data ? `${list.data.campaigns.length} 次` : ""}</span>} className="w21-log" bodyClass="w21-scroll">
        {!list.data ? (
          <Loading />
        ) : list.data.campaigns.length ? (
          list.data.campaigns.map((c) => (
            <article key={c.id} className="w21-camp">
              <header>
                <b>{when(c.at)}</b>
                <Chip tone="soft">{c.audienceName}</Chip>
                <Chip tone="gray">{sourceLabel(c.textSource, c.model)}</Chip>
              </header>
              <p>{c.text}</p>
              <div className="w21-camp__n">
                <span className="ok">送达 {c.live.sent}</span>
                <span>排队 {c.live.scheduled}</span>
                {c.live.cancelled > 0 && <span>退订作废 {c.live.cancelled}</span>}
                <span className="bad">拦截 {c.counts.blocked}</span>
                <span>频率限制 {c.counts.limited}</span>
              </div>
            </article>
          ))
        ) : (
          <Empty icon="plum" title="还没有发送过提醒">在左边写好正文，先预览再发送。</Empty>
        )}
      </Card>
    </div>
  );
}

/* ---------- 会员与授权 ---------- */
const FILTERS = [
  ["all", "全部"],
  ["repeat", "复购"],
  ["once", "仅一次"],
  ["idle", "期内未消费"],
  ["subscribed", "已订阅提醒"],
];
const COLS = [
  ["会员编号", "110px"],
  ["入会日期", "110px"],
  ["积分", "80px", "right"],
  ["期内消费", "90px", "right"],
  ["最近到店", "100px"],
  ["到店提醒", "1fr"],
];

function ListTab({ days, tick }) {
  const [filter, setFilter] = useState("all");
  const list = useApi(`members/list?days=${days}&filter=${filter}`, [days, filter, tick]);
  const log = useApi("members/consent-log", [tick]);
  const d = list.data;
  return (
    <div className="w21-grid w21-grid--list">
      <Card title="会员名单" action={d && <span className="muted">近 {d.days} 天 · {dot(d.from)} — {dot(d.to)}</span>} className="w21-members" bodyClass="w21-flex">
        <div className="w21-filters" role="tablist">
          {FILTERS.map(([k, t]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={cx(filter === k && "is-on")} onClick={() => setFilter(k)}>
              {t}
              {d && <em>{d.counts[k]}</em>}
            </button>
          ))}
        </div>
        {!d ? (
          <Loading />
        ) : (
          <Table cols={COLS} className="w21-table">
            <div className="w21-scroll">
              {d.rows.map((r) => (
                <Tr key={r.id} cols={COLS}>
                  <span className="num">
                    {r.id}
                    {r.isNew && <Chip tone="green" className="w21-new">新</Chip>}
                  </span>
                  <span className="muted num">{r.joinedAt}</span>
                  <span className="num" style={{ textAlign: "right" }}>
                    {r.points}
                  </span>
                  <span className={cx("num", r.visits >= 2 && "w21-strong")} style={{ textAlign: "right" }}>
                    {r.visits} 次
                  </span>
                  <span className="muted">{r.lastVisit ? md(r.lastVisit) : "—"}</span>
                  <span>{r.subscribed ? <Chip tone="green">{r.channels.join("、")}</Chip> : r.unsubscribed ? <Chip tone="gray">已退订</Chip> : <span className="muted">未订阅</span>}</span>
                </Tr>
              ))}
              {!d.rows.length && <Empty title="没有符合条件的会员" />}
            </div>
          </Table>
        )}
        <p className="w21-note">只显示会员编号和汇总，不显示姓名、手机号等身份信息（本店也不收集）。</p>
      </Card>
      <Card title="同意 / 退订记录" className="w21-audit" bodyClass="w21-flex">
        {log.data && (
          <div className="w21-audit__sum">
            <div>
              <b>{log.data.summary.subscribed}</b>
              <span>已同意接收</span>
            </div>
            <div>
              <b>{log.data.summary.unsubscribed}</b>
              <span>已退订</span>
            </div>
            <div>
              <b>{log.data.summary.neverAsked}</b>
              <span>未订阅</span>
            </div>
          </div>
        )}
        <div className="w21-scroll">
          {!log.data ? (
            <Loading />
          ) : (
            log.data.entries.map((x) => (
              <div key={x.id} className={cx("w21-audit__i", "is-" + x.action)}>
                <b>{x.memberId}</b>
                <span>{CONSENT_ACTIONS[x.action] || x.action}</span>
                <small>
                  {x.seed ? `${x.date} · 模拟数据` : when(x.at)}
                  {x.detail?.freq ? ` · ${x.detail.freq} · ${x.detail.window}` : ""}
                  {x.action === "unsubscribe" && x.detail?.cancelled ? ` · 作废排队提醒 ${x.detail.cancelled} 条` : ""}
                </small>
              </div>
            ))
          )}
        </div>
        <p className="w21-note">每次同意都记录渠道、频率、时段和时间，由会员本人在会员页操作；店主无法代为订阅。</p>
      </Card>
    </div>
  );
}
