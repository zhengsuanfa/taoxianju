// 17.04 堂食核单 · 17.07 打包核单 · 17.09 单碗核单 · 17.23 餐篮为空
// 金额由服务端 /quote 按当前菜单实时计算；提交时菜单若已改价或售罄，服务端返回 409，弹窗列出变动，顾客按新价格重新确认。
// 会员（本机有会员号时）：生日券、100 积分抵 1 元，链接带 ?coupon=…&points=100 时预先选中。
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, MapPin, AlertTriangle } from "lucide-react";
import { cx, Btn, Dialog, Loading, toast, yuan } from "../ui/kit.jsx";
import { MHead, BottomBar, Note } from "../ui/mobile.jsx";
import { api } from "../lib/api.js";
import { go } from "../lib/router.js";
import { getMemberId, rememberOrder, scanAt } from "../lib/device.js";
import { SHOP, useCart, useMenu, addLine, cartIssues, confirmCart, cartSum, noteSubmitted, useLocal, dishImg } from "./store.js";
import { DishLines, Stepper, Switch } from "./parts.jsx";

const TAGS = ["不要葱", "不要黄瓜", "少酱", "面硬一点", "面煮软一点", "不要辣", "酱面分开装"];

export function CheckoutPage({ query }) {
  const [cart, setCart] = useCart();
  const menu = useMenu(SHOP);
  const items = menu.items;
  const memberId = getMemberId();
  const [perks, setPerks] = useState(null);
  const [couponOn, setCouponOn] = useState(Boolean(query.coupon));
  const [pointsOn, setPointsOn] = useState(Number(query.points) > 0);
  const [cutlery, setCutlery] = useLocal("txj.m17.cutlery", 1);
  const [q, setQ] = useState(null);
  const [remarkInfo, setRemarkInfo] = useState(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!memberId) return;
    api.get("checkout/perks/" + encodeURIComponent(memberId)).then(setPerks, () => setPerks({ member: null, coupons: [] }));
  }, [memberId]);
  const coupon = perks?.coupons?.find((c) => c.id === query.coupon) || perks?.coupons?.[0] || null;
  const couponId = couponOn && coupon ? coupon.id : null;
  const usePoints = pointsOn && perks?.member?.points >= 100 ? Math.max(100, Math.floor((Number(query.points) || 100) / 100) * 100) : 0;

  // 实时报价（服务端按当前菜单计算）
  const seq = useRef(0);
  const key = JSON.stringify([cart.lines, cart.mode, cart.remark, couponId, usePoints, menu.version]);
  useEffect(() => {
    if (!cart.lines.length) return setQ(null);
    const n = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const j = await api.post("quote", { shopId: SHOP, lines: cart.lines, mode: cart.mode, memberId: memberId || undefined, couponId, usePoints, remark: cart.remark });
        if (n !== seq.current) return;
        setQ(j.quote);
        setRemarkInfo(j.remark);
        setErr("");
      } catch (e) {
        if (n === seq.current) setErr(e.message);
      }
    }, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const local = useMemo(() => cartSum(cart, items), [cart, items]);
  const issues = useMemo(() => cartIssues(cart, items), [cart, items]);
  const memberIssues = (q?.issues || []).filter((i) => /^(coupon|points|no_member)/.test(i.code));
  const total = q ? q.total : local.total;
  const count = q ? q.count : local.count;
  const needTable = cart.mode === "dine" && !cart.table;
  const blocked = busy || !cart.lines.length || needTable || issues.length > 0 || memberIssues.length > 0;

  async function submit() {
    if (blocked) return;
    setBusy(true);
    setErr("");
    try {
      const j = await api.post("orders", {
        shopId: SHOP,
        table: cart.table,
        mode: cart.mode,
        lines: cart.lines,
        remark: cart.remark,
        memberId: memberId || undefined,
        couponId,
        usePoints,
        scanAt: scanAt(),
        cutlery,
      });
      rememberOrder(j.order.id);
      noteSubmitted(j.order.submitAt);
      setCart((c) => ({ ...c, lines: [], remark: "" }));
      go("m/order/" + j.order.id, { new: 1 }, { replace: true });
    } catch (e) {
      if (e.status === 409 && e.code === "quote_issues") {
        setConflict(e.issues || []);
        menu.reload();
      } else setErr(e.message);
      setBusy(false);
    }
  }

  const tableQuery = cart.mode === "dine" && cart.table ? { t: cart.table } : {};
  if (!cart.lines.length) return <EmptyBasket items={items} onAdd={(m) => setCart((c) => addLine(c, m, 1))} tableQuery={tableQuery} />;

  const lines = cart.lines.map((l) => {
    const m = items?.find((x) => x.id === l.id);
    return { ...l, name: m?.name || "已下架菜品", img: m?.img, cat: m?.cat, amount: (m?.price ?? l.price) * l.qty };
  });
  const tags = (cart.remark || "").split(/[，,、\s]+/).filter(Boolean);
  const toggleTag = (t) => setCart((c) => {
    const cur = (c.remark || "").split(/[，,、\s]+/).filter(Boolean);
    const next = cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t];
    return { ...c, remark: next.join("，").slice(0, 60) };
  });
  const optionText = [...new Set(cart.lines.flatMap((l) => l.options || []))].join("、");

  return (
    <div className="m17-check page-in">
      <MHead title="确认订单" backTo="m/menu" />
      <div className="mbody">
        <section className="pane m17-where">
          <div className="m17-tabs2" role="radiogroup" aria-label="就餐方式">
            {[
              ["dine", "堂食"],
              ["pack", "打包"],
            ].map(([k, t]) => (
              <button key={k} role="radio" aria-checked={cart.mode === k} className={cx(cart.mode === k && "is-on")} onClick={() => setCart((c) => ({ ...c, mode: k }))}>
                {t}
              </button>
            ))}
          </div>
          <div className="m17-where__shop">
            <MapPin size={18} aria-hidden="true" />
            <b className="grow">陶仙居鱼籽炸酱面</b>
            {cart.mode === "pack" ? (
              <b className="m17-where__t">到店自取</b>
            ) : (
              <label className="m17-where__sel">
                <span className="sr-only">桌号</span>
                <select value={cart.table} onChange={(e) => setCart((c) => ({ ...c, table: e.target.value }))} aria-invalid={needTable}>
                  <option value="">选择桌号</option>
                  {(menu.shop?.tables || []).map((t) => (
                    <option key={t} value={t}>
                      {t} 桌
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="m17-where__row">
            <span>餐具数量</span>
            <span className="grow" />
            <Stepper qty={cutlery} onAdd={() => setCutlery(Math.min(20, cutlery + 1))} onDec={() => setCutlery(Math.max(0, cutlery - 1))} name="餐具" />
            <span className="m17-where__n">{cutlery ? `${cutlery} 人份` : "不要餐具"}</span>
          </div>
        </section>

        {issues.length > 0 && (
          <div className="m17-issues m17-issues--card" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <p>
              <b>菜单刚刚有变化：</b>
              {issues.map((i) => i.message).join("；")}
            </p>
            <Btn size="sm" onClick={() => setCart((c) => confirmCart(c, items))}>
              {issues.some((i) => i.code === "price_changed") ? "按新价格确认" : "移出餐篮"}
            </Btn>
          </div>
        )}

        <DishLines
          title={`已选菜品（${count}）`}
          lines={lines}
          total={q?.subtotal ?? local.total}
          action={
            <button className="m17-link" onClick={() => go("m/menu", tableQuery)}>
              继续点单 <ChevronRight size={16} />
            </button>
          }
        />

        <section className="pane m17-rows">
          <button className="m17-row" onClick={() => setEditing(!editing)} aria-expanded={editing}>
            <span>口味备注</span>
            <span className="m17-row__v">{[optionText, cart.remark].filter(Boolean).join("，") || "无"}</span>
            <ChevronRight size={18} className={cx("m17-row__a", editing && "is-open")} />
          </button>
          {editing && (
            <div className="m17-remark">
              <div className="m17-remark__tags">
                {TAGS.map((t) => (
                  <button key={t} className={cx("m17-tag", tags.includes(t) && "is-on")} aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>
                    {t}
                  </button>
                ))}
              </div>
              <textarea rows={2} maxLength={60} value={cart.remark} onChange={(e) => setCart((c) => ({ ...c, remark: e.target.value }))} placeholder="其他要求，例如：辣椒放旁边" aria-label="口味备注" />
              {remarkInfo?.hits?.length > 0 && <p className="m17-remark__warn">备注里的「{remarkInfo.hits.join("」「")}」不会写进小票，后厨看到的是：{remarkInfo.text || "（空）"}</p>}
              <Btn variant="soft" size="sm" onClick={() => setEditing(false)}>
                好了
              </Btn>
            </div>
          )}
          <div className="m17-row">
            <span>打包费</span>
            <span className="m17-row__v">{yuan(q?.packFee || 0)}</span>
          </div>
          {memberId && perks?.member ? (
            <>
              <div className="m17-row">
                <span>街坊会员</span>
                <span className="m17-row__v">
                  {perks.member.nick} · {perks.member.points} 积分
                </span>
              </div>
              <div className="m17-row">
                <span>
                  生日券
                  <small>{coupon ? `满 ${coupon.min} 减 ${coupon.value}` : "暂无可用的券"}</small>
                </span>
                <span className="m17-row__v">{couponId && q?.discount?.coupon ? "− " + yuan(q.discount.coupon) : ""}</span>
                <Switch on={couponOn && !!coupon} onChange={setCouponOn} label="使用生日券" disabled={!coupon} />
              </div>
              <div className="m17-row">
                <span>
                  积分抵扣
                  <small>100 积分抵 1 元</small>
                </span>
                <span className="m17-row__v">{usePoints && q?.discount?.pointsValue ? `${q.discount.points} 分 − ${yuan(q.discount.pointsValue)}` : ""}</span>
                <Switch on={pointsOn && perks.member.points >= 100} onChange={setPointsOn} label="使用积分抵扣" disabled={perks.member.points < 100} />
              </div>
              {memberIssues.length > 0 && <p className="m17-remark__warn">{memberIssues.map((i) => i.message).join("；")}</p>}
            </>
          ) : (
            <button className="m17-row" onClick={() => go("m/club")}>
              <span>优惠券</span>
              <span className="m17-row__v">暂不使用 · 入会可领生日券</span>
              <ChevronRight size={18} className="m17-row__a" />
            </button>
          )}
          <div className="m17-row">
            <span>结算方式</span>
            <span className="m17-row__v">到店付款</span>
          </div>
        </section>

        {q?.discount && (
          <section className="pane m17-rows">
            <div className="m17-row">
              <span>商品合计</span>
              <span className="m17-row__v">{yuan(q.subtotal)}</span>
            </div>
            {q.discount.coupon > 0 && (
              <div className="m17-row">
                <span>生日券</span>
                <span className="m17-row__v">− {yuan(q.discount.coupon)}</span>
              </div>
            )}
            {q.discount.pointsValue > 0 && (
              <div className="m17-row">
                <span>{q.discount.points} 积分抵扣</span>
                <span className="m17-row__v">− {yuan(q.discount.pointsValue)}</span>
              </div>
            )}
            {q.member && (
              <div className="m17-row">
                <span>积分变化</span>
                <span className="m17-row__v">
                  {q.member.points} {q.discount.points ? `− ${q.discount.points}` : ""} + {q.pointsEarned} = <b>{q.member.pointsAfter}</b>
                </span>
              </div>
            )}
          </section>
        )}

        {err && <p className="m17-err" role="alert">{err}</p>}
        <Note>{needTable ? "请先选择桌号，或改为打包自取" : "确认下单后，订单将直接发送到后厨"}</Note>
      </div>

      <BottomBar className="m17-paybar">
        <div className="m17-pay">
          <span>共 {count} 件 · 应付</span>
          <b className="money">{yuan(total)}</b>
        </div>
        <Btn size="lg" onClick={submit} disabled={blocked}>
          {busy ? "正在下单…" : "确认下单"}
        </Btn>
      </BottomBar>

      {conflict && (
        <Dialog
          title="菜单刚刚有变化"
          width={360}
          onClose={() => setConflict(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => go("m/menu", tableQuery)}>
                返回菜单
              </Btn>
              <Btn
                onClick={async () => {
                  try {
                    const j = await api.get("menu/" + SHOP);
                    setCart((c) => confirmCart(c, j.items));
                    menu.reload();
                    setConflict(null);
                  } catch (e) {
                    toast(e.message, "bad");
                  }
                }}
              >
                按新价格重新确认
              </Btn>
            </>
          }
        >
          <p className="muted">店家刚刚调整了菜单，订单还没有提交。请看一下变动：</p>
          <ul className="m17-conflict">
            {conflict.map((i, k) => (
              <li key={k}>
                {i.code === "price_changed" && i.was != null ? (
                  <>
                    {i.name} <s>¥{i.was}</s> → <b>¥{i.now}</b>
                  </>
                ) : (
                  i.message
                )}
              </li>
            ))}
          </ul>
          <p className="muted">确认后会按新价格重新计算，售罄的菜会移出餐篮，需要您再点一次「确认下单」。</p>
        </Dialog>
      )}
    </div>
  );
}

/** 17.23 餐篮为空 */
function EmptyBasket({ items, onAdd, tableQuery }) {
  const lead = items?.find((m) => m.tag === "招牌" && !m.soldOut) || items?.find((m) => m.hot && !m.soldOut);
  return (
    <div className="m17-check page-in">
      <MHead title="已选菜品" backTo="m/menu" />
      <div className="mbody">
        <section className="pane m17-empty">
          <img src="art/icon/xiaotao.png" alt="" />
          <b>餐篮还是空的</b>
          <p>还未下单，选好菜品再结算。</p>
        </section>
        {!items ? (
          <Loading />
        ) : (
          lead && (
            <section className="pane m17-card1">
              <img className="pic" src={dishImg(lead)} alt={lead.name} />
              <div className="grow">
                <b>{lead.name}</b>
                <span>店里热销</span>
                <span className="money">{yuan(lead.price)}</span>
              </div>
              <Btn size="sm" onClick={() => (onAdd(lead), toast(`已加入：${lead.name}`, "ok"))}>
                加一份
              </Btn>
            </section>
          )
        )}
        <Note>图片为 AI 生成</Note>
      </div>
      <BottomBar>
        <Btn variant="ghost" size="lg" className="mbar__a" onClick={() => go("m/chat", tableQuery)}>
          问问小陶
        </Btn>
        <Btn size="lg" className="mbar__b" onClick={() => go("m/menu", tableQuery)}>
          {lead ? "去菜单点菜" : "去菜单"}
        </Btn>
      </BottomBar>
    </div>
  );
}
