// 17.11 后厨看板 · 17.12 制作中 · 17.16 后厨出餐 · 17.18 打包单 · 17.19 单碗
// 订阅 kitchen:<店铺>：新订单立即自动收单（ack，记录 receivedAt），响铃、高亮、可自动打印 58mm 小票；
// 页面打开或断线重连时补收尚未收单的订单。店主点「开始制作 / 标记出餐」，顾客订单页实时看到进度。
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Printer, Volume2, VolumeX, ExternalLink, RefreshCw } from "lucide-react";
import { cx, Btn, Chip, Dialog, Empty, Loading, Tell, toast, yuan } from "../ui/kit.jsx";
import { OwnerShell, SubTabs, Kpis, Card, chime, notify, useOwner } from "../ui/owner.jsx";
import { api, useEvents } from "../lib/api.js";
import { go, href } from "../lib/router.js";
import { STATUS, hms, placeText, tasteOf, useLocal, dishImg, elapsedOf, duration } from "./store.js";
import { Timeline, PrintZone, Ticket58, printNow, elapsedText } from "./parts.jsx";

export const OWNER_TABS = [
  ["厨房队列", "w/kitchen"],
  ["菜单管理", "w/menu"],
  ["桌码", "w/tables"],
];

export function openWindow(hash, size = "430x900") {
  const [w, h] = size.split("x");
  window.open(href(hash.replace(/\?.*$/, ""), Object.fromEntries(new URLSearchParams(hash.split("?")[1] || ""))), "_blank", `popup,width=${w},height=${h}`);
}

function stats(orders) {
  const live = orders.filter((o) => o.status !== "cancelled" && o.status !== "refunded");
  return { total: live.length, new: orders.filter((o) => o.status === "new").length, cooking: orders.filter((o) => o.status === "cooking").length, done: orders.filter((o) => o.status === "done").length };
}

export function KitchenPage({ path, query }) {
  const { owner } = useOwner();
  const shop = owner.shopId;
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null);
  const [sel, setSel] = useState(query.id || null);
  const [tab, setTab] = useState("live");
  const [sound, setSound] = useLocal("txj.m17.sound", true);
  const [autoPrint, setAutoPrint] = useLocal("txj.m17.autoprint", false);
  const [fresh, setFresh] = useState({});
  const ordersRef = useRef(null);
  ordersRef.current = orders;
  const [printing, setPrinting] = useState(null);
  const [cancel, setCancel] = useState(null);
  const [busy, setBusy] = useState("");
  const acking = useRef(new Set());

  const merge = (o) => setOrders((l) => (l ? (l.some((x) => x.id === o.id) ? l.map((x) => (x.id === o.id ? o : x)) : [o, ...l]) : l));

  async function ack(o) {
    if (o.receivedAt || o.status !== "new" || acking.current.has(o.id)) return;
    acking.current.add(o.id);
    try {
      const j = await api.post(`orders/${o.id}/ack`);
      merge(j.order);
    } catch (e) {
      acking.current.delete(o.id);
    }
  }

  async function load() {
    try {
      const j = await api.get("kitchen/" + shop);
      setOrders(j.orders);
      setError(null);
      j.orders.filter((o) => !o.receivedAt && o.status === "new").forEach(ack);
      return j.orders;
    } catch (e) {
      setError(e);
    }
  }
  useEffect(() => {
    load().then((list) => {
      if (!list || query.id) return;
      const first = list.find((o) => o.status === "new") || list.find((o) => o.status === "cooking") || list[0];
      if (first) setSel((s) => s || first.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop]);

  const conn = useEvents(["kitchen:" + shop], (type, data) => {
    const o = data?.order;
    if (!o) return;
    merge(o);
    if (type === "order.new") {
      ack(o);
      setFresh((f) => ({ ...f, [o.id]: true }));
      setTimeout(() => setFresh((f) => ({ ...f, [o.id]: false })), 9000);
      setTab("live");
      // 新单最需要看备注：除非厨师正看着另一张还没开做的新单，否则自动切到这张
      setSel((s) => {
        const cur = s && ordersRef.current?.find((x) => x.id === s);
        return cur && cur.id !== o.id && cur.status === "new" ? s : o.id;
      });
      if (sound) chime("order");
      notify(`陶仙居 · 新订单 ${o.no}`, `${placeText(o)} · ${o.lines.reduce((n, l) => n + l.qty, 0)} 件 · ¥${o.total}`);
      toast(`新订单 ${o.no} · ${placeText(o)}`, "ok");
      if (autoPrint) {
        setPrinting(o);
        setTimeout(() => printNow("ticket"), 80);
      }
    }
  });
  // 重连后补单
  const wasOpen = useRef(false);
  useEffect(() => {
    if (conn === "open" && wasOpen.current) load();
    if (conn === "open") wasOpen.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn]);
  // 兜底：每 30 秒同步一次
  useEffect(() => {
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop]);
  // 浏览器要求先有一次点击才能出声：任意点击后解锁提示音
  useEffect(() => {
    const f = () => chime.ac?.resume?.();
    addEventListener("pointerdown", f);
    return () => removeEventListener("pointerdown", f);
  }, []);

  async function setStatus(o, status, reason) {
    setBusy(o.id + status);
    try {
      const j = await api.post(`orders/${o.id}/status`, { status, reason });
      merge(j.order);
      toast(status === "cooking" ? `${o.no} 开始制作` : status === "done" ? `${o.no} 已出餐` : `${o.no} 已取消`, status === "cancelled" ? "warn" : "ok");
      if (status === "done") {
        const next = orders?.find((x) => x.id !== o.id && (x.status === "new" || x.status === "cooking"));
        if (next) setSel(next.id);
      }
    } catch (e) {
      toast(e.message, "bad");
    } finally {
      setBusy("");
    }
  }

  const k = useMemo(() => stats(orders || []), [orders]);
  // 进行中：待制作在前（新单最需要注意），其次制作中；同一状态先来先做
  const live = (orders || []).filter((o) => o.status === "new" || o.status === "cooking").sort((a, b) => (a.status === "new" ? 0 : 1) - (b.status === "new" ? 0 : 1) || a.submitAt - b.submitAt);
  const past = (orders || []).filter((o) => o.status !== "new" && o.status !== "cooking");
  const list = tab === "live" ? live : past;
  const cur = (orders || []).find((o) => o.id === sel) || null;

  const connChip = (
    <span className={cx("m17-conn", conn === "open" ? "is-open" : "is-wait")}>
      <i />
      {conn === "open" ? "消息已连接" : "重连中…"}
    </span>
  );

  return (
    <OwnerShell
      path={path}
      title="后厨看板"
      sub={connChip}
      actions={
        <>
          <label className="m17-autoprint">
            <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />
            新单自动打印
          </label>
          <Btn size="lg" onClick={() => go("w/menu")}>
            菜单管理
          </Btn>
        </>
      }
      tabs={<SubTabs items={OWNER_TABS} active={0} onChange={(p) => p !== path && go(p)} />}
    >
      <Kpis
        items={[
          ["今日收单", k.total],
          ["待制作", k.new, "ledger", "orange"],
          ["制作中", k.cooking, "scallion", "primary"],
          ["已出餐", k.done, "shop", "green"],
        ]}
      />
      {error && !orders ? (
        <Empty title="后厨数据没有加载出来">
          {error.message}
          <br />
          <Btn variant="soft" onClick={load}>
            重试
          </Btn>
        </Empty>
      ) : !orders ? (
        <Loading label="正在连接后厨…" />
      ) : (
        <div className="m17-kgrid">
          <Card
            title="订单队列"
            className="m17-queue"
            action={
              <button className={cx("m17-pillbtn", !sound && "is-off")} onClick={() => (setSound(!sound), !sound && chime("order"))} aria-pressed={sound}>
                {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
                {sound ? "提示音已开启" : "提示音已关闭"}
              </button>
            }
          >
            <div className="m17-qtabs" role="tablist">
              <button role="tab" aria-selected={tab === "live"} className={cx(tab === "live" && "is-on")} onClick={() => setTab("live")}>
                进行中 {live.length}
              </button>
              <button role="tab" aria-selected={tab === "past"} className={cx(tab === "past" && "is-on")} onClick={() => setTab("past")}>
                已完成 {past.length}
              </button>
              <span className="grow" />
              <button className="m17-link" onClick={load} title="重新读取">
                <RefreshCw size={14} /> 刷新
              </button>
            </div>
            <div className="m17-qlist">
              {!list.length ? (
                <Empty icon="shop" title={tab === "live" ? "暂时没有待做的订单" : "还没有完成的订单"}>
                  {tab === "live" ? "顾客扫码下单后会自动出现在这里并响铃。" : ""}
                </Empty>
              ) : (
                list.map((o) => {
                  const [label, tone] = STATUS[o.status] || [o.status, "gray"];
                  return (
                    <button key={o.id} className={cx("m17-qi", o.id === sel && "is-on", fresh[o.id] && "is-fresh")} onClick={() => setSel(o.id)} aria-current={o.id === sel ? "true" : undefined}>
                      <span className="m17-qi__t">
                        <b>{o.no}</b>
                        {o.mode === "pack" ? "打包" : `堂食 · ${o.table} 桌`}
                      </span>
                      <Chip tone={o.id === sel && tone === "soft" ? "line" : tone === "soft" ? "soft" : tone}>{label}</Chip>
                      <span className="m17-qi__m num">
                        {hms(o.submitAt)}　/　{o.lines.reduce((n, l) => n + l.qty, 0)} 件　/　{yuan(o.total)}
                        {tasteOf(o) && <em> · {tasteOf(o)}</em>}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <Tell className="m17-qtell">新订单自动收单、响铃；断线重连后自动补单。</Tell>
          </Card>

          <Card
            title={cur ? <>{cur.no}　{placeText(cur).replace(" · ", " · ")}</> : "厨房小票"}
            className="m17-ticketcard"
            action={cur && <Chip tone={cur.status === "cancelled" ? "red" : cur.receivedAt ? "soft" : "orange"}>{cur.status === "cancelled" ? "已取消" : cur.status === "done" ? "已出餐" : cur.status === "cooking" ? "制作中" : cur.receivedAt ? "后厨已收单" : "收单中…"}</Chip>}
          >
            {!cur ? (
              <Empty icon="xiaotao" title="选择左侧的订单查看小票" />
            ) : (
              <div className="m17-tk">
                <div className={cx("m17-tk__taste", !tasteOf(cur) && "is-none")}>口味备注　·　{tasteOf(cur) || "无"}</div>
                <div className="m17-tk__lines">
                  {cur.lines.map((l, i) => (
                    <div className="m17-tk__l" key={i}>
                      <img className="pic" src={dishImg(l)} alt="" />
                      <b>
                        {l.name}
                        {l.options?.length > 0 && <small>{l.options.join("、")}</small>}
                      </b>
                      <span className="m17-tk__q">×{l.qty}</span>
                      <span className="m17-tk__p">{yuan(l.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="m17-tk__sum">
                  {cur.discount && (
                    <span className="muted">
                      小计 {yuan(cur.subtotal)} · 会员优惠 −{yuan(Math.round((cur.subtotal - cur.total) * 100) / 100)}
                    </span>
                  )}
                  {cur.cutlery ? <span className="muted">餐具 {cur.cutlery} 份　</span> : null}
                  <b>合计　{yuan(cur.total)}</b>
                  <span className="muted">　{cur.pay || "到店付款"}</span>
                </div>
                <div className="m17-tk__tl">
                  <Timeline order={{ ...cur }} compact />
                  {elapsedOf(cur) != null && <Chip tone="soft" className="m17-tk__used">{elapsedText(cur)}</Chip>}
                </div>
                {(cur.cookAt || cur.doneAt || cur.cancelledAt) && (
                  <p className="m17-tk__more muted">
                    {cur.cookAt && `开始制作 ${hms(cur.cookAt)}`}
                    {cur.doneAt && `　·　出餐 ${hms(cur.doneAt)}`}
                    {cur.cancelledAt && `　·　取消 ${hms(cur.cancelledAt)}${cur.cancelReason ? "（" + cur.cancelReason + "）" : ""}`}
                  </p>
                )}
                <div className="m17-tk__btns">
                  <Btn variant="ghost" onClick={() => openWindow("m/order/" + cur.id)}>
                    <ExternalLink size={15} /> 顾客端详情
                  </Btn>
                  <Btn
                    variant="ghost"
                    onClick={() => {
                      setPrinting(cur);
                      setTimeout(() => printNow("ticket"), 60);
                    }}
                  >
                    <Printer size={15} /> 打印小票
                  </Btn>
                  {(cur.status === "new" || cur.status === "cooking") && (
                    <Btn variant="danger" onClick={() => setCancel(cur)}>
                      取消订单
                    </Btn>
                  )}
                  <span className="grow" />
                  {cur.status === "new" && (
                    <Btn size="lg" className="m17-tk__go" disabled={!!busy} onClick={() => setStatus(cur, "cooking")}>
                      开始制作
                    </Btn>
                  )}
                  {cur.status === "cooking" && (
                    <Btn size="lg" className="m17-tk__go" disabled={!!busy} onClick={() => setStatus(cur, "done")}>
                      标记出餐
                    </Btn>
                  )}
                  {cur.status === "done" && (
                    <Btn size="lg" variant="soft" className="m17-tk__go" onClick={() => go("w/menu")}>
                      查看菜单
                    </Btn>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {cancel && (
        <Dialog
          title={`取消订单 ${cancel.no}？`}
          width={440}
          onClose={() => setCancel(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setCancel(null)}>
                不取消
              </Btn>
              <Btn
                variant="danger"
                onClick={() => {
                  setStatus(cancel, "cancelled", "店内取消");
                  setCancel(null);
                }}
              >
                确认取消
              </Btn>
            </>
          }
        >
          <p>顾客的订单页会立即显示「订单已取消」。{cancel.memberId ? "这单用掉的积分和券会退回给会员，获得的积分会扣回。" : ""}</p>
          <p className="muted">请先和顾客当面确认（例如菜品做不了、顾客改主意）。</p>
        </Dialog>
      )}
      <PrintZone>{printing && <Ticket58 order={printing} />}</PrintZone>
    </OwnerShell>
  );
}
