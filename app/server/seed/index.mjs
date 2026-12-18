// 共用集合的种子数据与重置：店铺、菜单、订单（#17）、会员 / 积分 / 消息（#21）。
// #18 账本、#19 评价、#20 图文在各自的 routes 文件里注册种子和重置。
import { col, seeder } from "../store.mjs";
import { today } from "../clock.mjs";
import { registerReset } from "../lib/reset.mjs";
import { SHOPS } from "./accounts.mjs";
import { menuSeed, demoMenuSeed } from "./menu.mjs";
import { todayOrdersSeed } from "./orders.mjs";
import { membersSeed } from "./members.mjs";

seeder("shops", () => SHOPS.map((s) => ({ ...s })));
seeder("menu", () => [...menuSeed(), ...demoMenuSeed()]);
seeder("orders", () => [...todayOrdersSeed(), ...membersSeed().orders]);
seeder("members", () => membersSeed().members);
seeder("points", () => membersSeed().points);
seeder("messages", () => []);
seeder("counters", () => [{ id: `orderNo:txj:${today()}`, n: 27 }]);
seeder("meta", () => [{ id: "seed", date: today(), at: Date.now() }]);

// #17：菜单恢复示例价格与售罄状态，今天的订单回到 A001–A027（保留会员历史订单）
registerReset("17", () => {
  col("menu").replace((m) => m.shopId === "txj", menuSeed());
  col("orders").replace((o) => o.shopId === "txj" && o.date === today() && !o.memberId, todayOrdersSeed());
  col("orders").remove((o) => o.shopId === "txj" && o.date === today() && o.source !== "seed" && o.source !== "seed-member");
  col("counters").remove((c) => c.id.startsWith("orderNo:txj:"));
  col("counters").insert({ id: `orderNo:txj:${today()}`, n: 27 });
});

// #21：会员、积分流水、提醒记录、会员历史订单全部回到种子
registerReset("21", () => {
  const s = membersSeed();
  col("members").replace(() => true, s.members);
  col("points").replace(() => true, s.points);
  col("messages").replace(() => true, []);
  col("orders").replace((o) => o.source === "seed-member" || (o.memberId && o.date !== today()), s.orders);
  // 今天由演示会员下的单也一并清掉
  col("orders").remove((o) => o.memberId && o.date === today() && o.source !== "seed-member");
});
