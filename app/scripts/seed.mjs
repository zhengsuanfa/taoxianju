// 生成 / 重建演示数据：node scripts/seed.mjs [all|17|18|19|20|21]
// 数据写在 data/（或 TXJ_DATA_DIR），不提交到 Git。
import "../server/api.mjs"; // 加载全部种子与重置函数
import { runReset } from "../server/lib/reset.mjs";
import { col, DATA_DIR } from "../server/store.mjs";

const scope = process.argv[2] || "all";
const done = runReset(scope);
for (const name of ["shops", "owners", "menu", "orders", "members", "points", "messages", "ledger", "reviews", "studio"]) col(name).count();
console.log(`已重建演示数据：${done.join("、") || "（无）"} → ${DATA_DIR}`);
