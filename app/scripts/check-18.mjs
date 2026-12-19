// #18 店主语音记账和备料建议 · 端到端自检（真实浏览器：店主手机 + 店主电脑同时在线）。
//   BASE=http://127.0.0.1:5181/ node scripts/check-18.mjs
// 浏览器语音识别在自动化里用一个“替身”按真实事件格式逐字吐出识别结果（interim → final），其余全部走真实页面和接口。
// 检查：语音录入 → SAIG 拆账 + 规则校验 → 单笔重录（同样走模型）→ 入账、电脑端不刷新即时更新、日报 / 周报与设计算例一致、
//       备料（默认 Open-Meteo 实时天气：期望值按接口返回的天气和系数现算；再切到店主设定「小雨」核对设计算例 81 碗）、
//       备料理由（加载中只有占位、出错标「规则理由」）、10 句测试、CSV 导出、红线（另一位店主看不到也改不了）、
//       手机按钮 ≥ 44px、1280×800 不溢出。结束时恢复演示数据。
//   服务端配了 SAIG 时，拆账必须是模型结果（source: "ai"，页面有 SAIG 徽标）；没配时必须标「规则识别」并写原因。
//   AI=1 时额外逐句跑模型版 10 句测试（约 10 次模型调用）。
import { chromium } from "playwright";

const BASE = (process.env.BASE || "http://127.0.0.1:5181/").replace(/\/?$/, "/");
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass: Boolean(pass) });
  console.log(`${pass ? "✓" : "✗"} ${name}${detail ? " · " + detail : ""}`);
};
const SAY = "今天进猪肉三百元，面粉一百八十元。";
const fakeSpeech = `(() => {
  class FakeSR {
    start() {
      const text = window.__say || ${JSON.stringify(SAY)};
      let i = 0; this._said = "";
      const tick = () => {
        i = Math.min(text.length, i + 2); this._said = text.slice(0, i);
        this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: this._said }], { isFinal: false })] });
        if (i < text.length) this._t = setTimeout(tick, 120);
      };
      this._t = setTimeout(tick, 200);
    }
    stop() { clearTimeout(this._t); setTimeout(() => { if (this._said) this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: this._said }], { isFinal: true })] }); this.onend?.(); }, 80); }
    abort() { clearTimeout(this._t); }
  }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
})();`;
const text = async (page, sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, " ").trim();
const kpis = async (page) => (await page.locator(".okpi__v").allInnerTexts()).map((s) => s.replace(/\s+/g, ""));

const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
try {
  /* 0. 恢复演示数据 */
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const login = await desk.request.post(BASE + "api/app/auth/login", { data: { login: "taoxianju", password: "txj-demo-2026" } });
  ok("演示店主登录", login.ok());
  const reset = await desk.request.post(BASE + "api/app/demo/reset", { data: { scope: "18" } });
  ok("恢复 #18 演示数据（30 天模拟流水）", reset.ok(), `HTTP ${reset.status()}`);
  const aiOn = Boolean((await (await desk.request.get(BASE + "api/ai/status")).json()).configured);
  console.log(`· 服务端模型：${aiOn ? "SAIG 已配置，拆账和重录必须是模型结果" : "未配置，拆账必须标「规则识别」并写原因"}`);

  /* 1. 电脑端先打开日报，看手机记账后是否不刷新就更新 */
  const pc = await desk.newPage();
  await pc.goto(BASE + "#/w/ledger?tab=day");
  await pc.waitForSelector(".okpi__v");
  let k = await kpis(pc);
  ok("电脑日报（入账前）：今日收入 ¥1,620、支出 ¥0、售出 100 碗", k[0] === "¥1,620" && k[1] === "¥0" && k[3] === "100碗", k.join(" / "));
  ok("页面标明「仅店主本人可见」", (await pc.locator("text=仅店主本人可见").count()) > 0);

  /* 2. 店主手机：语音录入 → 核对 → 入账 */
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await phoneCtx.addInitScript(fakeSpeech);
  await phoneCtx.request.post(BASE + "api/app/auth/login", { data: { login: "taoxianju", password: "txj-demo-2026" } });
  const phone = await phoneCtx.newPage();
  await phone.goto(BASE + "#/o/voice");
  await phone.waitForSelector(".l18-sum__in");
  ok("语音录入页：今日摘要 收入 ¥1,620 / 已记 3 笔", (await text(phone, ".l18-sum__in")).includes("¥1,620") && (await text(phone, ".l18-sum__d")).includes("已记 3 笔"));
  ok("今日流水标「模拟流水」", (await phone.locator(".l18-today >> text=模拟流水").count()) === 1);
  const sizes = await phone.evaluate(() => [...document.querySelectorAll(".mbar button, .l18-mic, .l18-eg__i")].map((b) => Math.round(b.getBoundingClientRect().height)));
  ok("手机按钮高度 ≥ 44px（单手好点）", sizes.length > 0 && sizes.every((h) => h >= 44), sizes.join(","));
  const t0 = Date.now();
  await phone.click("button:has-text('开始录音')");
  await phone.waitForSelector(".l18-rec__state");
  ok("开始录音：显示「正在听」和计时", (await text(phone, ".l18-rec__state")).startsWith("正在听"));
  await phone.waitForFunction((s) => document.querySelector(".l18-rec__text")?.textContent.includes(s), SAY, { timeout: 10000 });
  ok("实时转写显示原话", true, SAY);
  await phone.click("button:has-text('完成录音')");
  await phone.waitForSelector(".l18-card", { timeout: 70000 });
  const cards = await phone.locator(".l18-card").allInnerTexts();
  ok("拆分核对：识别到 2 笔（猪肉 ¥300、面粉 ¥180）", cards.length === 2 && cards[0].includes("猪肉") && cards[0].includes("¥300") && cards[1].includes("面粉") && cards[1].includes("¥180"), cards.map((c) => c.replace(/\s+/g, " ")).join(" | "));
  ok("本次支出 ¥480", (await text(phone, ".l18-total")).includes("¥480"));
  const badge = await text(phone, ".l18-badge");
  if (aiOn)
    ok("来源标识：SAIG 拆账（模型名）+ 规则校验一致", (await phone.locator(".l18-badge .ai-badge.ai").count()) === 1 && /SAIG 拆账 · \S+/.test(badge) && /规则校验一致/.test(badge) && !/规则识别/.test(badge), badge);
  else ok("来源标识：规则识别，并写明模型未参与的原因", /规则识别/.test(badge) && /模型未参与：\S+/.test(badge), badge);
  // 接口：整句拆账 source 如实返回（模型为主、规则校验）
  const pj = await (await phoneCtx.request.post(BASE + "api/app/ledger/parse", { data: { text: SAY, mode: "both" }, timeout: 70000 })).json();
  if (aiOn)
    ok("拆账接口：source = ai、带模型名，两笔都和规则校验一致", pj.source === "ai" && Boolean(pj.model) && pj.check === "rule" && pj.agree === true && pj.entries.map((e) => `${e.item}${e.amount}:${e.check}`).join(",") === "猪肉300:agree,面粉180:agree", `${pj.source} · ${pj.model} · ${pj.entries.map((e) => `${e.item} ¥${e.amount} ${e.check}`).join(" / ")}`);
  else ok("拆账接口：模型不可用时 source = rule 并给出原因", pj.source === "rule" && Boolean(pj.error?.message), pj.error?.message);
  // 单笔重录：和整句一样走模型（mode both），卡片上挂这一笔的来源徽标
  await phone.locator(".l18-card").first().locator("button.l18-redo-btn").click();
  await phone.fill(".l18-redo input", "猪肉三百");
  await phone.click(".l18-redo button:has-text('识别')");
  await phone.waitForSelector(".l18-card__via", { timeout: 70000 });
  const via = (await text(phone, ".l18-card__via")) || "";
  const redoCard = (await phone.locator(".l18-card").first().innerText()).replace(/\s+/g, " ");
  if (aiOn) ok("单笔重录：SAIG 重录（带模型名），猪肉 ¥300 规则校验一致", (await phone.locator(".l18-card__via .ai-badge.ai").count()) === 1 && /SAIG 重录 · \S+/.test(via) && /猪肉/.test(redoCard) && /¥300/.test(redoCard) && /规则校验一致/.test(redoCard), `${via} | ${redoCard}`);
  else ok("单笔重录：模型不可用时标「规则重录」并写原因", /规则重录/.test(via) && /模型未参与/.test(via), via);
  ok("重录后仍是 2 笔、本次支出 ¥480", (await phone.locator(".l18-card").count()) === 2 && (await text(phone, ".l18-total")).includes("¥480"));
  await phone.click("button:has-text('确认入账')");
  await phone.waitForSelector(".l18-done");
  ok("入账完成：两笔采购已入账", (await text(phone, ".l18-done__t")) === "两笔采购已入账", `${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  const kv = await phone.locator(".l18-kv .kv__v").allInnerTexts();
  ok("收支变化：收入 ¥1,620、采购 ¥480、差额 ¥1,140", kv.join(",") === "¥1,620,¥480,¥1,140", kv.join(" / "));
  ok("提示「收支差额不等于利润」", (await phone.locator("text=收支差额不等于利润").count()) > 0);

  /* 3. 电脑端不刷新即时更新 */
  await pc.waitForFunction(() => document.querySelectorAll(".okpi__v")[1]?.textContent.includes("480"), null, { timeout: 10000 }).catch(() => {});
  k = await kpis(pc);
  ok("电脑日报不刷新即更新：支出 ¥480、差额 ¥1,140、共 5 笔", k[1] === "¥480" && k[2] === "¥1,140" && (await text(pc, ".l18-day h2")).includes("共 5 笔"), k.join(" / "));
  const mix = await pc.locator(".l18-mix li b").allInnerTexts();
  ok("面食销量占比 60% / 30% / 10%", mix.join(",") === "60%,30%,10%", mix.join(" "));

  /* 4. 周报 */
  await pc.click("[role=tab]:has-text('周报')");
  await pc.waitForSelector(".l18-bars");
  k = await kpis(pc);
  ok("周报：7 天收入 ¥10,160、支出 ¥2,980、差额 ¥7,180、630 碗", k.join(",") === "¥10,160,¥2,980,¥7,180,630碗", k.join(" / "));
  const bars = await pc.locator(".l18-bars__v").allTextContents();
  ok("近 7 天柱状图 80,90,100,80,90,90,100", bars.join(",") === "80,90,100,80,90,90,100", bars.join(","));
  ok("日均 90 碗", (await pc.locator("text=日均 90 碗").count()) === 1);
  const dish = (await pc.locator(".l18-dish li").allInnerTexts()).map((s) => s.replace(/\s+/g, ""));
  ok("本周销量：鱼籽 370、经典 190、葱油 70", /370碗/.test(dish[0]) && /190碗/.test(dish[1]) && /70碗/.test(dish[2]), dish.join(" "));

  /* 5. 明日备料（默认实时天气：期望值按接口返回的天气和系数现算） */
  // 理由接口先延迟 1.5 秒，确认加载中只显示占位：不挂 SAIG 徽标，也不先显示规则理由
  const slow = async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => {});
  };
  await pc.route("**/ledger/prep/reason*", slow);
  await pc.click("button:has-text('查看明日备料')");
  await pc.waitForSelector(".l18-banner");
  await pc.waitForSelector(".l18-reason__wait", { timeout: 5000 }).catch(() => {});
  const waiting = await pc.evaluate(() => {
    const r = document.querySelector(".l18-reason");
    return { wait: Boolean(r?.querySelector(".l18-reason__wait")), badge: r?.querySelectorAll(".ai-badge").length ?? -1, para: r?.querySelectorAll("p").length ?? -1 };
  });
  ok("备料理由加载中只显示占位（没有 SAIG 徽标、没有规则理由文字）", waiting.wait && waiting.badge === 0 && waiting.para === 0, JSON.stringify(waiting));
  await pc.unroute("**/ledger/prep/reason*", slow);
  const live = await (await desk.request.get(BASE + "api/app/ledger/prep")).json();
  const lst = (await (await desk.request.get(BASE + "api/app/ledger/settings")).json()).settings;
  const lw = live.weather;
  const lf = lw.source === "default" ? 1 : lst.factors[lw.label] ?? 1;
  const lplan = Math.round((live.basis.total / 7) * lf);
  ok("默认天气来源是实时预报（Open-Meteo），店主没有预置天气", lst.weatherSource === "live" && lst.manualWeather === null, `${lst.weatherSource} / ${lst.manualWeather}`);
  ok(
    "备料按接口返回的天气算：系数取设置里该天气的系数，建议碗数 = 近 7 天日均 × 系数",
    live.factor === lf && live.plan === lplan && live.computedPlan === lplan && live.basis.total === 630,
    `${lw.city} · ${lw.label}（${lw.sourceText}${lw.source === "live" ? `，代码 ${lw.code}，降水 ${lw.precip} 毫米` : ""}）→ 系数 ${lf} → 630 ÷ 7 × ${lf} ≈ ${lplan} 碗`,
  );
  let banner = await text(pc, ".l18-banner");
  ok(
    lw.source === "live" ? "横幅：实时预报 · 天气和气温降水、建议碗数" : "横幅：天气获取失败时写明「天气获取失败」和按什么算",
    banner.includes(`${lw.city} · ${lw.label}`) && banner.includes(`${lplan} 碗`) && (lw.source === "live" ? /实时预报/.test(banner) && /Open-Meteo/.test(banner) : /天气获取失败/.test(banner)),
    banner.slice(0, 90),
  );
  let rows = (await pc.locator(".l18-ptable__r").allInnerTexts()).map((s) => s.replace(/\s+/g, ""));
  ok(`鲜面条按 ${lplan} 碗 × 150 克算`, rows.some((r) => r.startsWith("鲜面条") && r.includes(`${lplan}碗×150克`)), rows[0]);
  await pc.waitForFunction(() => !document.querySelector(".l18-reason__wait"), null, { timeout: 60000 }).catch(() => {});
  let reason = await text(pc, ".l18-reason");
  const liveAi = (await pc.locator(".l18-reason .ai-badge.ai").count()) === 1;
  ok("备料理由：SAIG 理由（带模型名）或写明原因的规则理由", liveAi ? /SAIG 理由 · \S+/.test(reason) && reason.includes(String(lplan)) : /规则理由/.test(reason) && (await pc.locator(".l18-reason__why").count()) === 1, reason.slice(0, 100));
  // 理由接口出错：标「规则理由」，显示规则版本
  const fail = (route) => route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ ok: false, code: "upstream", message: "测试：理由接口出错" }) });
  await pc.route("**/ledger/prep/reason*", fail);
  await pc.reload();
  await pc.waitForSelector(".l18-reason .ai-badge.rule", { timeout: 15000 }).catch(() => {});
  reason = await text(pc, ".l18-reason");
  ok("理由接口出错时标「规则理由」并显示规则版本", /规则理由/.test(reason) && /理由接口出错/.test(reason) && reason.includes(live.ruleReason.slice(0, 12)), reason.slice(0, 100));
  await pc.unroute("**/ledger/prep/reason*", fail);

  /* 5b. 关掉实时天气、用店主设定「小雨」核对设计算例（固定数字） */
  console.log("· 以下备料数字按店主设定的「小雨」核对（设计算例），不依赖实时天气");
  const setOwner = await desk.request.put(BASE + "api/app/ledger/settings", { data: { weatherSource: "owner", manualWeather: "小雨" } });
  ok("切到店主设定：小雨", setOwner.ok());
  await pc.reload();
  await pc.waitForFunction(() => /小雨/.test(document.querySelector(".l18-banner")?.textContent || ""), null, { timeout: 15000 });
  banner = await text(pc, ".l18-banner");
  ok("备料横幅：店主设定 · 武汉 · 小雨、建议备面 81 碗、待店主确认", /武汉 · 小雨/.test(banner) && /店主设定/.test(banner) && /81 碗/.test(banner) && /待店主确认/.test(banner), banner.slice(0, 80));
  rows = (await pc.locator(".l18-ptable__r").allInnerTexts()).map((s) => s.replace(/\s+/g, ""));
  const has = (name, basis, qty) => rows.some((r) => r.startsWith(name) && r.includes(basis) && r.endsWith(qty));
  ok("鲜面条 81 碗 × 150 克 = 12.15 千克", has("鲜面条", "81碗×150克", "12.15千克"));
  ok("黄瓜 81 碗 × 20 克 = 1.62 千克", has("黄瓜", "81碗×20克", "1.62千克"));
  ok("鱼籽 48 碗 × 8 克 = 384 克", has("鱼籽", "48碗×8克", "384克"));
  const why = await text(pc, ".l18-why");
  ok("为什么是 81 碗：630 碗、日均 90、下调 10%、90 × 0.9 ＝ 81", /630 碗/.test(why) && /90 碗/.test(why) && /10%/.test(why) && /90 × 0.9 ＝ 81 碗/.test(why));
  await pc.waitForFunction(() => !document.querySelector(".l18-reason__wait"), null, { timeout: 60000 }).catch(() => {});
  reason = await text(pc, ".l18-reason");
  ok("备料理由有来源标识且说得出依据", /(SAIG 理由|规则理由)/.test(reason) && /81|90|0\.9|48|370/.test(reason), reason.slice(0, 90));
  await pc.click("button:has-text('保存清单')");
  await pc.waitForSelector("text=✓ 已保存");
  ok("保存清单后显示「已保存」", true);
  // 改碗数即时重算
  await pc.click("[aria-label=多一碗]");
  await pc.waitForFunction(() => document.querySelector(".l18-banner__n b")?.textContent.includes("82"));
  const noodle = (await pc.locator(".l18-ptable__r").first().innerText()).replace(/\s+/g, "");
  ok("手动改成 82 碗，备料即时重算（鲜面条 12.3 千克）", noodle.endsWith("12.3千克"), noodle);

  /* 6. 10 句测试 */
  const st = await (await desk.request.get(BASE + "api/app/ledger/selftest?mode=rule")).json();
  ok("10 句语音记账（规则版本）≥ 9 句", st.score >= 9, `${st.score}/${st.total}`);
  await pc.goto(BASE + "#/w/ledger/test");
  await pc.waitForSelector(".l18-tt__r");
  ok("10 句测试页显示规则版 10 / 10", (await text(pc, ".l18-tscore__c")).includes("10 / 10"));
  if (process.env.AI === "1") {
    let n = 0;
    for (let i = 1; i <= 10; i++) {
      const r = await (await desk.request.get(BASE + "api/app/ledger/selftest?mode=ai&i=" + i, { timeout: 60000 })).json();
      if (r.result?.ok) n++;
    }
    ok("10 句语音记账（SAIG 模型版本）≥ 9 句", n >= 9, `${n}/10`);
  }

  /* 7. CSV 导出 */
  await pc.goto(BASE + "#/w/ledger");
  await pc.click("button:has-text('30 天模拟流水')");
  await pc.waitForSelector(".l18-month__r");
  ok("30 天模拟流水：30 天", (await pc.locator(".l18-month__r").count()) === 30);
  const [dl] = await Promise.all([pc.waitForEvent("download"), pc.click("a:has-text('导出 CSV')")]);
  const path = await dl.path();
  const csv = (await import("node:fs")).readFileSync(path, "utf8");
  ok("CSV 导出：带表头、含今天两笔语音采购", csv.includes("日期,类型,项目") && csv.includes("猪肉") && csv.includes("今天进猪肉三百元"), dl.suggestedFilename());

  /* 8. 红线：账目只存在店主自己的账户 */
  const anon = await browser.newContext();
  ok("未登录读账本 → 401", (await anon.request.get(BASE + "api/app/ledger/day")).status() === 401);
  ok("未登录导出 CSV → 401", (await anon.request.get(BASE + "api/app/ledger/export.csv")).status() === 401);
  const xd = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await xd.request.post(BASE + "api/app/auth/login", { data: { login: "xiaodian", password: "xd-demo-2026" } });
  const myDay = await (await desk.request.get(BASE + "api/app/ledger/day")).json();
  const id = myDay.entries[0].id;
  const xdDay = await (await xd.request.get(BASE + "api/app/ledger/day")).json();
  ok("另一位店主只看到自己的账（¥320，无陶仙居条目）", xdDay.kpi.income === 320 && !xdDay.entries.some((e) => e.id === id), `¥${xdDay.kpi.income}`);
  ok("另一位店主改陶仙居的账 → 404", (await xd.request.put(BASE + "api/app/ledger/entries/" + id, { data: { amount: 1 } })).status() === 404);
  ok("另一位店主删陶仙居的账 → 404", (await xd.request.delete(BASE + "api/app/ledger/entries/" + id)).status() === 404);
  const xcsv = await (await xd.request.get(BASE + "api/app/ledger/export.csv")).text();
  ok("另一位店主导出的 CSV 不含陶仙居的账", !xcsv.includes("鱼籽") && xcsv.includes("热干面"));
  const xp = await xd.newPage();
  await xp.goto(BASE + "#/w/ledger");
  await xp.waitForSelector(".okpi__v");
  await xp.waitForSelector(".l18-day .otable__r");
  const xpRows = await xp.locator(".l18-day").innerText();
  ok("另一位店主的账本页面只有自己的数据", (await kpis(xp))[0] === "¥320" && xpRows.includes("热干面") && !/鱼籽|猪肉/.test(xpRows), (await kpis(xp)).join(" / "));

  /* 9. 1280×800 不溢出 */
  const small = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await small.request.post(BASE + "api/app/auth/login", { data: { login: "taoxianju", password: "txj-demo-2026" } });
  const sp = await small.newPage();
  for (const tab of ["day", "week", "prep"]) {
    await sp.goto(BASE + "#/w/ledger?tab=" + tab);
    await sp.waitForSelector(".okpi, .l18-banner");
    await sp.waitForTimeout(300);
    const over = await sp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(`1280×800 ${tab} 无横向溢出`, over <= 0, `${over}px`);
  }

  /* 恢复演示数据 */
  await desk.request.post(BASE + "api/app/demo/reset", { data: { scope: "18" } });
} catch (e) {
  ok("运行出错", false, e.message.split("\n")[0]);
} finally {
  await browser.close();
}
const bad = results.filter((r) => !r.pass);
console.log(`\n${results.length - bad.length}/${results.length} 通过${bad.length ? "，未通过：" + bad.map((r) => r.name).join("；") : ""}`);
process.exit(bad.length ? 1 : 0);
