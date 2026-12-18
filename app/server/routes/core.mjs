// 共用接口：登录、店铺信息、实时事件流、演示数据重置。
import { HttpError } from "../app.mjs";
import { login, logout, sessionCookie, currentOwner } from "../auth.mjs";
import { col } from "../store.mjs";
import { subscribe } from "../bus.mjs";
import { runReset, freshen } from "../lib/reset.mjs";
import { today } from "../clock.mjs";
import { CATEGORIES } from "../seed/menu.mjs";
import { json } from "../app.mjs";

export function shopOf(id) {
  const s = col("shops").get(String(id || ""));
  if (!s) throw new HttpError(404, "no_shop", "没有这家店铺。");
  return s;
}

/** 事件主题的访问控制：菜单、订单、会员主题公开（订单号与会员号本身难以猜到）；后厨、店主主题只给本店店主 */
function canSubscribe(topic, owner) {
  const [kind, id] = topic.split(":");
  if (kind === "menu" || kind === "order" || kind === "member") return Boolean(id);
  if (kind === "kitchen" || kind === "shop") return owner?.shopId === id;
  if (kind === "owner") return owner?.id === id;
  return false;
}

export default [
  ["GET", "/health", () => ({ today: today(), time: Date.now() })],

  [
    "POST",
    "/auth/login",
    async (c) => {
      const b = await c.body();
      const r = login(b.login, b.password);
      if (!r) throw new HttpError(401, "bad_login", "账号或口令不对。");
      return json(200, { ok: true, owner: r.owner }, { "set-cookie": sessionCookie(r.sid, c.url.protocol === "https:") });
    },
  ],
  [
    "POST",
    "/auth/logout",
    (c) => {
      logout(c.owner?.sid);
      return json(200, { ok: true }, { "set-cookie": sessionCookie("") });
    },
  ],
  ["GET", "/auth/me", (c) => ({ owner: c.owner ? { id: c.owner.id, login: c.owner.login, name: c.owner.name, shopId: c.owner.shopId, shop: shopOf(c.owner.shopId) } : null })],

  [
    "GET",
    "/shop/:shop",
    (c) => {
      const s = shopOf(c.params.shop);
      return { shop: { id: s.id, name: s.name, short: s.short, tables: s.tables, hours: s.hours, pay: s.pay }, categories: CATEGORIES, today: today() };
    },
  ],

  [
    "GET",
    "/events",
    (c) => {
      const owner = currentOwner(c.request);
      const topics = String(c.query.topics || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 12);
      if (!topics.length) throw new HttpError(400, "no_topics", "需要 topics 参数。");
      const bad = topics.filter((t) => !canSubscribe(t, owner));
      if (bad.length) throw new HttpError(owner ? 403 : 401, "forbidden", "无权订阅：" + bad.join(", "));
      return subscribe(topics, c.signal, { owner: owner?.id || null });
    },
  ],

  [
    "POST",
    "/demo/reset",
    async (c) => {
      // 演示重置只允许本机或已登录店主调用
      // 演示数据都属于陶仙居店主：只允许本机（演示电脑）或陶仙居店主本人重置，别的店主不能动（#18 红线）
      if (!c.local && c.owner?.shopId !== "txj") throw new HttpError(403, "forbidden", "只有演示电脑本机或陶仙居店主可以重置演示数据。");
      const b = await c.body();
      const scope = String(b.scope || c.query.scope || "all");
      freshen();
      const done = runReset(scope);
      return { reset: done, today: today() };
    },
  ],
];
