// 17.13 改价与售罄 · 17.14 同步结果 · 17.17 恢复供应
// 店主改价、标记售罄 / 恢复供应、改名称描述口味：保存后通过 menu:<店铺> 实时推送到所有正在点单的手机；
// 已下单的订单保存了价格快照，金额不变。菜单文字过红线检查（极限词、功效说法），不通过不能保存。
import React, { useEffect, useMemo, useState } from "react";
import { Plus, ExternalLink, History, Check, AlertCircle } from "lucide-react";
import { cx, Btn, Chip, Dialog, Empty, Loading, Tell, toast, yuan } from "../ui/kit.jsx";
import { OwnerShell, SubTabs, Card, Table, Tr, useOwner } from "../ui/owner.jsx";
import { api } from "../lib/api.js";
import { go } from "../lib/router.js";
import { useMenu, hm, dishImg } from "./store.js";
import { Switch } from "./parts.jsx";
import { OWNER_TABS, openWindow } from "./Kitchen.jsx";

const COLS = [
  ["菜品", "2.2fr"],
  ["分类", "0.8fr"],
  ["售价", "0.8fr"],
  ["状态", "0.9fr", "center"],
  ["操作", "1fr", "center"],
];
const CATS = [
  ["noodle", "拌面"],
  ["snack", "小吃"],
  ["drink", "饮品"],
  ["extra", "加料"],
];
const catName = (id) => CATS.find(([k]) => k === id)?.[1] || id;
const formOf = (m) => ({ price: String(m.price), soldOut: m.soldOut, name: m.name, desc: m.desc || "", ingredients: m.ingredients || "", options: (m.options || []).join("、"), hot: !!m.hot, tag: m.tag || "" });

export function MenuAdminPage({ path, query }) {
  const { owner } = useOwner();
  const shop = owner.shopId;
  const menu = useMenu(shop);
  const items = menu.items;
  const [cat, setCat] = useState("all");
  const [sel, setSel] = useState(query.id || null);
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null); // 最近一次保存结果（17.14 同步结果）
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [check, setCheck] = useState(null);
  const [view, setView] = useState("edit");
  const [log, setLog] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!items || sel) return;
    setSel((items.find((m) => m.key === "classic") || items[0])?.id || null);
  }, [items, sel]);
  const cur = items?.find((m) => m.id === sel) || null;
  useEffect(() => {
    if (cur) setForm(formOf(cur));
    setErr(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, cur?.version]);

  // 红线预检（与保存时同一套服务端规则）
  const text = form ? [form.name, form.desc, form.ingredients, form.tag, form.options].join(" / ") : "";
  useEffect(() => {
    if (!form) return;
    const t = setTimeout(() => api.post("menu-check", { text }).then((j) => setCheck(j.hits), () => setCheck(null)), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const loadLog = () => api.get(`menu/${shop}/log`).then((j) => setLog(j.log), (e) => toast(e.message, "bad"));
  useEffect(() => {
    if (view === "log") loadLog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, menu.version]);

  const list = useMemo(() => (items || []).filter((m) => cat === "all" || m.cat === cat), [items, cat]);
  const dirty = cur && form && JSON.stringify(form) !== JSON.stringify(formOf(cur));
  const newPrice = form && Number(form.price);
  const priceOk = form && form.price !== "" && Number.isFinite(newPrice) && newPrice > 0 && newPrice <= 999;

  async function put(item, patch, quiet) {
    setBusy(true);
    setErr(null);
    try {
      const j = await api.put("menu/" + item.id, patch);
      if (j.change) {
        // 推送人数里包含本页自己（本页也订阅了菜单），减掉后才是顾客端
        const others = Math.max(0, (j.listeners || 0) - (menu.status === "open" ? 1 : 0));
        setSaved({ id: item.id, change: j.change, listeners: others, before: item, after: j.item });
        if (!quiet) toast(`已同步到点单页${others ? `（${others} 个页面正在点单）` : ""}`, "ok");
      } else toast("没有需要保存的改动");
      return j;
    } catch (e) {
      setErr(e);
      toast(e.message, "bad");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!cur || !form) return;
    const patch = {};
    const f0 = formOf(cur);
    for (const k of Object.keys(form)) if (form[k] !== f0[k]) patch[k] = k === "price" ? Number(form[k]) : k === "options" ? form.options.split(/[,，、\s]+/).filter(Boolean) : form[k];
    put(cur, patch);
  }

  const stock = (m) =>
    put(m, { soldOut: !m.soldOut }, true).then((j) => j?.change && toast(`${m.name}${j.item.soldOut ? "已标记售罄" : "已恢复供应"}，顾客端已同步`, "ok"));

  const show = saved && saved.id === sel && !dirty ? saved : null;

  return (
    <OwnerShell
      path={path}
      title="菜单管理"
      sub={items ? `共 ${items.length} 个菜品` : ""}
      actions={
        <>
          <Btn variant="ghost" size="lg" onClick={() => openWindow("m/menu?t=06")}>
            <ExternalLink size={16} /> 预览点单页
          </Btn>
          <Btn size="lg" onClick={() => setAdding(true)}>
            <Plus size={16} /> 新增菜品
          </Btn>
        </>
      }
      tabs={<SubTabs items={OWNER_TABS} active={1} onChange={(p) => p !== path && go(p)} />}
    >
      {!items ? (
        menu.error ? <Empty title="菜单没有加载出来">{menu.error.message}</Empty> : <Loading />
      ) : (
        <div className="m17-mgrid">
          <Card
            title="今日菜单"
            className="m17-mtable"
            action={
              <label className="m17-catsel">
                <span className="sr-only">分类</span>
                <select value={cat} onChange={(e) => setCat(e.target.value)}>
                  <option value="all">全部分类</option>
                  {CATS.map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            }
          >
            <Table cols={COLS}>
              <div className="m17-mrows">
                {list.map((m) => (
                  <Tr key={m.id} cols={COLS} active={m.id === sel} className={cx(m.soldOut && "is-out")}>
                    <button className="m17-mcell" onClick={() => (setSel(m.id), setView("edit"))}>
                      <img className={cx("pic", m.soldOut && "pic--dim", !m.img && "pic--icon")} src={dishImg(m)} alt="" />
                      <span>
                        {m.name}
                        {m.hot && <small>热销</small>}
                      </span>
                    </button>
                    <span className="muted">{catName(m.cat)}</span>
                    <b className="num">{yuan(m.price)}</b>
                    <span style={{ textAlign: "center" }}>
                      <Chip tone={m.soldOut ? "orange" : "green"}>{m.soldOut ? "已售罄" : "在售"}</Chip>
                    </span>
                    <span className="m17-mops">
                      <button className="m17-link" onClick={() => (setSel(m.id), setView("edit"))}>
                        {m.id === sel ? "编辑中" : "编辑"}
                      </button>
                      <button className="m17-link" onClick={() => stock(m)} disabled={busy}>
                        {m.soldOut ? "恢复供应" : "标记售罄"}
                      </button>
                    </span>
                  </Tr>
                ))}
              </div>
            </Table>
            <p className="m17-mfoot muted">图片为 AI 生成 · 改动保存后立即推送到顾客点单页</p>
          </Card>

          <Card
            title={view === "log" ? "改价记录" : show ? "已保存" : "编辑菜品"}
            className="m17-medit"
            action={
              <button className="m17-pillbtn" onClick={() => setView(view === "log" ? "edit" : "log")}>
                <History size={15} /> {view === "log" ? "返回编辑" : "改价记录"}
              </button>
            }
          >
            {view === "log" ? (
              <LogList log={log} />
            ) : !cur || !form ? (
              <Empty title="选择左侧的菜品" />
            ) : (
              <div className="m17-ef">
                <div className="m17-ef__head">
                  <img className={cx("pic", cur.soldOut && "pic--dim", !cur.img && "pic--icon")} src={dishImg(cur)} alt={cur.name} />
                  <div>
                    <h3>{cur.name}</h3>
                    <Chip tone={cur.soldOut ? "orange" : "green"}>{cur.soldOut ? "已售罄" : "在售"}</Chip>
                  </div>
                </div>
                <label className="m17-ef__f">
                  <span>售价（元）</span>
                  <input className="m17-ef__price num" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d.]/g, "") })} aria-invalid={!priceOk} />
                </label>
                <p className={cx("m17-ef__pv", !priceOk && "bad")}>
                  {!priceOk
                    ? "请输入 0.01 到 999 之间的价格"
                    : show?.change?.price
                      ? `原价 ¥${show.change.price.from}　→　现价 ¥${show.change.price.to}`
                      : newPrice !== cur.price
                        ? `当前售价 ¥${cur.price}　·　修改后 ¥${newPrice}`
                        : `当前售价 ¥${cur.price}`}
                </p>
                <div className="m17-ef__sw">
                  <span>标记售罄</span>
                  <Switch on={form.soldOut} onChange={(v) => setForm({ ...form, soldOut: v })} label="标记售罄" />
                  <span>热销</span>
                  <Switch on={form.hot} onChange={(v) => setForm({ ...form, hot: v })} label="热销" />
                </div>
                <details className="m17-ef__more" open={Boolean(err?.code === "redline" || check?.length)}>
                  <summary>名称、描述与口味选项</summary>
                  <div className="m17-ef__grid">
                    <label>
                      名称
                      <input value={form.name} maxLength={16} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </label>
                    <label>
                      标签
                      <input value={form.tag} maxLength={4} placeholder="例如：招牌" onChange={(e) => setForm({ ...form, tag: e.target.value })} />
                    </label>
                    <label className="span2">
                      描述（写用料和份量）
                      <input value={form.desc} maxLength={30} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
                    </label>
                    <label className="span2">
                      口味选项（用顿号隔开）
                      <input value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} placeholder="不要葱、少酱" />
                    </label>
                  </div>
                </details>
                {check?.length ? (
                  <p className="m17-ef__red bad" role="alert" ref={(el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>
                    <AlertCircle size={15} /> 有不能使用的说法：{[...new Set(check.map((h) => `「${h.word}」（${h.kind}）`))].join("、")}，请改成用料、份量等客观描述。
                  </p>
                ) : (
                  <p className="m17-ef__red ok">
                    <Check size={15} /> 红线检查通过：没有极限词和功效说法
                  </p>
                )}
                <Tell>{show ? `顾客端菜单已更新，已下单金额不变。${show.listeners ? `已推送到 ${show.listeners} 个正在点单的页面。` : "顾客下次打开点单页即是新菜单。"}` : dirty ? "尚未保存。保存时再通知顾客重新确认。" : "保存后，顾客端即时更新；已下单金额不变。"}</Tell>
                <div className="m17-ef__btns">
                  {show ? (
                    <>
                      <Btn variant="ghost" size="lg" onClick={() => go("w/kitchen")}>
                        返回后厨
                      </Btn>
                      <Btn size="lg" className="grow" onClick={() => openWindow("m/menu?t=06")}>
                        查看更新后的菜单
                      </Btn>
                    </>
                  ) : (
                    <>
                      <Btn variant="ghost" size="lg" onClick={() => (dirty ? setForm(formOf(cur)) : go("w/kitchen"))}>
                        {dirty ? "撤销修改" : "返回后厨"}
                      </Btn>
                      <Btn size="lg" className="grow" disabled={!dirty || !priceOk || busy || Boolean(check?.length)} onClick={save}>
                        {busy ? "正在保存…" : "保存并同步"}
                      </Btn>
                    </>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
      {adding && (
        <AddDish
          onClose={() => setAdding(false)}
          onDone={(item) => {
            setAdding(false);
            setSel(item.id);
            setView("edit");
          }}
        />
      )}
    </OwnerShell>
  );
}

function LogList({ log }) {
  if (!log) return <Loading />;
  if (!log.length) return <Empty icon="ledger" title="今天还没有改动">改价、售罄、恢复供应都会记在这里。</Empty>;
  return (
    <ol className="m17-log">
      {log.map((h, i) => (
        <li key={i}>
          <img className={cx("pic", !h.img && "pic--icon")} src={dishImg(h)} alt="" />
          <div className="grow">
            <b>
              {h.name} · {h.label}
            </b>
            <span>
              {h.from} → <strong>{h.to}</strong>
            </span>
          </div>
          <span className="muted num">
            {hm(h.at)}
            <br />
            {h.by}
          </span>
        </li>
      ))}
    </ol>
  );
}

function AddDish({ onClose, onDone }) {
  const [f, setF] = useState({ name: "", cat: "snack", price: "", unit: "份", desc: "", options: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e?.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const j = await api.post("menu", { ...f, price: Number(f.price), options: f.options.split(/[,，、\s]+/).filter(Boolean) });
      toast(`已新增 ${j.item.name}，顾客端已同步`, "ok");
      onDone(j.item);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="新增菜品"
      onClose={onClose}
      width={520}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            取消
          </Btn>
          <Btn onClick={submit} disabled={busy || !f.name.trim() || !(Number(f.price) > 0)}>
            保存并上架
          </Btn>
        </>
      }
    >
      <form className="m17-ef__grid" onSubmit={submit}>
        <label>
          名称
          <input value={f.name} maxLength={16} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus placeholder="例如：凉拌海带丝" />
        </label>
        <label>
          分类
          <select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })}>
            {CATS.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          售价（元）
          <input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^\d.]/g, "") })} />
        </label>
        <label>
          单位
          <input value={f.unit} maxLength={3} onChange={(e) => setF({ ...f, unit: e.target.value })} />
        </label>
        <label className="span2">
          描述（写用料和份量）
          <input value={f.desc} maxLength={30} onChange={(e) => setF({ ...f, desc: e.target.value })} placeholder="例如：海带丝 · 1 份" />
        </label>
        <label className="span2">
          口味选项（用顿号隔开，可不填）
          <input value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} placeholder="不要辣、不要蒜" />
        </label>
        {err && <p className="bad span2">{err}</p>}
        <p className="muted span2">新菜品暂无配图，页面显示分类插画；不写「最正宗」「第一」等极限词和功效说法。</p>
      </form>
    </Dialog>
  );
}
