// 演示数据重置：每题注册自己的重置函数（导航页「⟲ 重置本题数据」、营业日变化时调用）。
import { col } from "../store.mjs";
import { today } from "../clock.mjs";

const G = (globalThis.__txjReset ||= { fns: new Map() });

/** scope: '17' | '18' | '19' | '20' | '21' */
export function registerReset(scope, fn) {
  G.fns.set(String(scope), fn);
}

export function runReset(scope = "all") {
  const done = [];
  for (const [k, fn] of G.fns) {
    if (scope === "all" || scope === k) {
      fn();
      done.push(k);
    }
  }
  return done;
}

/** 模拟数据都按「今天」往前排；营业日变了（例如昨天生成、今天演示）就整体重新生成一次 */
export function freshen() {
  const meta = col("meta");
  const cur = meta.get("seed");
  const d = today();
  if (cur?.date === d) return false;
  if (process.env.TXJ_FREEZE === "1" && cur) return false;
  runReset("all");
  if (cur) meta.update("seed", { date: d, at: Date.now() });
  else meta.insert({ id: "seed", date: d, at: Date.now() });
  if (cur) console.log(`[seed] 营业日 ${cur.date} → ${d}，已按今天重新生成演示数据`);
  return true;
}
