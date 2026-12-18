// #21 街坊会员 · 页面零件：会员页头、街坊卡、生日券、底部弹层、生日月选择、未入会提示。
import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cx, Btn, Empty } from "../ui/kit.jsx";
import { Mast, CustomerTabs } from "../ui/mobile.jsx";
import { go } from "../lib/router.js";
import { readCart } from "./lib.js";
import "./club.css";

/** 带桌号的查询参数：从点单页进来的顾客回去时还是原来的桌 */
export function tableQuery(query = {}) {
  const t = query.t || readCart().table;
  return t ? { t } : undefined;
}

/** 会员页头（21.01 / 21.02）：江城店招 + 「街坊会员」 + 点单三栏导航 */
export function ClubHead({ query }) {
  return (
    <>
      <Mast sub="街坊会员" status="" />
      <CustomerTabs active={2} query={tableQuery(query)} />
    </>
  );
}

/** 深蓝街坊卡：join = 入会页的「自愿加入」版 */
export function VipCard({ points = 0, coupons = 0, join = false, id }) {
  return (
    <section className={cx("c21-vip", join && "c21-vip--join")} aria-label="陶仙居街坊卡">
      <div className="c21-vip__top">
        <img src="art/logo-white.png" alt="陶仙居" />
        <b>{join ? "街坊卡  ·  自愿加入" : "街坊卡"}</b>
      </div>
      {!join && (
        <div className="c21-vip__nums">
          <div>
            <span>可用积分</span>
            <strong className="num">{points}</strong>
          </div>
          <div>
            <span>优惠券</span>
            <strong className="num">
              {coupons} <small>张</small>
            </strong>
          </div>
        </div>
      )}
      {id && !join && <span className="c21-vip__id">会员号 {id}</span>}
    </section>
  );
}

const endText = (d) => (d ? `${+d.slice(5, 7)}月${+d.slice(8, 10)}日到期` : "");

/** 生日券（21.02 去使用 / 21.05 已使用） */
export function Ticket({ coupon, onOpen, onUse, onUsed }) {
  const used = coupon.status === "used";
  const expired = coupon.status === "expired";
  return (
    <section className={cx("c21-ticket", (used || expired) && "is-used")}>
      <button className="c21-ticket__main" onClick={onOpen} aria-label={`${coupon.name}详情`}>
        <span className="c21-ticket__ico">
          <img src="art/icon/gift.png" alt="" />
        </span>
        <span className="c21-ticket__v">¥{coupon.value}</span>
        <span className="c21-ticket__t">
          <b>{coupon.name}</b>
          <small>
            {used ? (
              `本次已抵扣 ${coupon.value} 元`
            ) : expired ? (
              "已过期"
            ) : (
              <>
                <span>满{coupon.min}可用</span> · <span>{endText(coupon.expires)}</span>
              </>
            )}
          </small>
        </span>
      </button>
      {used ? (
        <button className="c21-ticket__btn is-used" onClick={onUsed}>
          已使用
        </button>
      ) : expired ? (
        <span className="c21-ticket__btn is-used">已过期</span>
      ) : (
        <button className="c21-ticket__btn" onClick={onUse}>
          去使用
        </button>
      )}
    </section>
  );
}

/** 底部弹层 */
export function Sheet({ title, onClose, children, footer }) {
  const ref = useRef();
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose?.();
    addEventListener("keydown", k);
    ref.current?.focus();
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="c21-sheet" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="c21-sheet__in" ref={ref} tabIndex={-1}>
        <header>
          <h3>{title}</h3>
          <button onClick={onClose} aria-label="关闭">
            <X size={22} />
          </button>
        </header>
        <div className="c21-sheet__b">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

/** 生日月选择：12 个月 + 不填写 */
export function MonthSheet({ value, onPick, onClose, busy, note }) {
  return (
    <Sheet title="生日月（选填）" onClose={onClose}>
      <p className="c21-sheet__note">{note || "只记月份，不需要具体日期。生日当月到店满 18 元可用一张 5 元生日券，每年一张。"}</p>
      <div className="c21-months" role="radiogroup" aria-label="选择生日月">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <button key={m} role="radio" aria-checked={value === m} className={cx(value === m && "is-on")} disabled={busy} onClick={() => onPick(m)}>
            {m} 月
          </button>
        ))}
      </div>
      <Btn variant="ghost" block size="lg" disabled={busy} onClick={() => onPick(null)}>
        {value ? "清空，不填写" : "暂不填写"}
      </Btn>
    </Sheet>
  );
}

/** 没有会员号时的提示（会员子页面直接打开时） */
export function NoMember() {
  return (
    <div className="mbody">
      <Empty icon="gift" title="这台手机还没有入会">
        入会是自愿的，不入会也可以正常点单。
      </Empty>
      <Btn size="lg" block onClick={() => go("m/club")}>
        去看看街坊会员
      </Btn>
    </div>
  );
}

/** 加载失败（断网等） */
export function LoadError({ error, onRetry }) {
  return (
    <div className="mbody">
      <Empty icon="xiaotao" title="会员信息没加载出来">
        {error?.message || "请检查网络后重试。"}
      </Empty>
      <Btn size="lg" block onClick={onRetry}>
        重试
      </Btn>
    </div>
  );
}
