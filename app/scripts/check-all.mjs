// 一键验收：单元测试（规则版本，不调用模型）+ 各题端到端检查（scripts/check-<题号>.mjs）。
// 端到端检查需要服务在运行（npm run dev 或 npm start），可用 BASE 指定地址。
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

const env = { ...process.env, BASE: process.env.BASE || "http://127.0.0.1:5181/" };
const rows = [];
function run(label, args, extra = {}) {
  const t0 = Date.now();
  console.log(`\n━━ ${label} ━━`);
  const r = spawnSync(process.execPath, args, { stdio: "inherit", env: { ...env, ...extra } });
  rows.push([label, r.status === 0, ((Date.now() - t0) / 1000).toFixed(1) + "s"]);
}

const tests = readdirSync("test").filter((f) => f.endsWith(".test.mjs")).map((f) => "test/" + f);
run("单元测试（规则版本）", ["--test", ...tests], { SAIG_DISABLED: "1" });
for (const id of ["17", "18", "19", "20", "21"]) {
  const f = `scripts/check-${id}.mjs`;
  if (existsSync(f)) run(`#${id} 端到端检查`, [f]);
  else rows.push([`#${id} 端到端检查`, null, "无"]);
}

console.log("\n━━ 汇总 ━━");
for (const [label, ok, t] of rows) console.log(`${ok === null ? "·" : ok ? "✓" : "✗"} ${label.padEnd(16)} ${t}`);
if (rows.some((r) => r[1] === false)) process.exitCode = 1;
