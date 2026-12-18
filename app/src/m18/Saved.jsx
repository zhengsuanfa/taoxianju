// 18.03 入账完成：本次入账了什么、当天收支变化（收入 / 支出 / 收支差额），可撤销本次入账。
import React, { useState } from "react";
import { api, useApi } from "../lib/api.js";
import { go } from "../lib/router.js";
import { MHead, BarButtons, Note } from "../ui/mobile.jsx";
import { Tick, Loading, toast } from "../ui/kit.jsx";
import { Strip, yuan, md, cnCount, readLast, useLedgerEvents } from "./shared.jsx";
import "./m18.css";

function headline(list) {
  const n = list.length;
  const types = new Set(list.map((e) => e.type));
  const only = types.size === 1 ? [...types][0] : null;
  const what = only === "purchase" ? "采购" : only === "sale" ? "销售" : only === "expense" ? "支出" : only === "refund" ? "退单" : "账目";
  return `${cnCount(n)}笔${what}已入账`;
}

export function SavedPage({ query }) {
  const last = readLast();
  const mine = last && (!query.b || last.batchId === query.b) ? last : null;
  const date = mine?.date || "";
  const day = useApi(date ? "ledger/day?date=" + date : "ledger/day");
  useLedgerEvents(() => day.reload());
  const [undone, setUndone] = useState(false);
  const k = day.data?.kpi;
  async function undo() {
    if (!mine) return;
    try {
      await api.del("ledger/batch/" + mine.batchId);
      setUndone(true);
      toast("已撤销这次入账", "ok");
      day.reload();
    } catch (e) {
      toast(e.message, "bad");
    }
  }
  const items = mine?.entries || [];
  return (
    <div className="l18 page-in">
      <MHead title="记账完成" backTo="o/voice" />
      <Strip />
      <div className="l18-body">
        <section className="pane l18-done">
          {undone ? (
            <>
              <b className="l18-done__t">这次入账已撤销</b>
              <p className="muted">可以重新说一遍再入账。</p>
            </>
          ) : mine ? (
            <>
              <Tick size={56} />
              <b className="l18-done__t">{headline(items)}</b>
              <p className="l18-done__s">
                {items
                  .slice(0, 4)
                  .map((e) => `${e.item} ${yuan(e.amount)}`)
                  .join("   +   ")}
                {items.length > 4 ? ` 等 ${items.length} 笔` : ""}
              </p>
            </>
          ) : (
            <>
              <b className="l18-done__t">{md(day.data?.date)} 的账</b>
              <p className="muted">这台手机上没有找到刚才的入账记录，下面是当天的收支。</p>
            </>
          )}
        </section>
        <section className="pane l18-kv" aria-label="收支变化">
          {!k ? (
            <Loading />
          ) : (
            <>
              <p className="l18-kv__d">{md(day.data.date)} 收支</p>
              <div className="kv">
                <span className="kv__k">{day.data.date === day.data.today ? "今日收入" : "当日收入"}</span>
                <span className="kv__v kv__v--strong">{yuan(k.income)}</span>
              </div>
              <div className="kv">
                <span className="kv__k">{k.expense ? "采购及其他支出" : "采购支出"}</span>
                <span className="kv__v kv__v--strong">{yuan(k.out)}</span>
              </div>
              <div className="kv">
                <span className="kv__k">收支差额</span>
                <span className="kv__v kv__v--strong">{yuan(k.diff)}</span>
              </div>
            </>
          )}
        </section>
        <Note>模拟流水 · 收支差额不等于利润</Note>
        {mine && !undone && (
          <button className="btn btn--plain l18-undo" onClick={undo}>
            记错了？撤销这次入账
          </button>
        )}
      </div>
      <BarButtons a="继续记账" onA={() => go("o/voice")} b="查看电脑端日报" onB={() => go("w/ledger", date ? { tab: "day", date } : { tab: "day" })} />
    </div>
  );
}
