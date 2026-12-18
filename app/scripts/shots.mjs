// 按 public/docs/<题号>/guide.json 里的 shots 导出关键截图：
//   public/shots/<题号>/<名称>.png              导航页「关键截图 / 备用画面」用（1 倍）
//   ../交付/<题号>-<题名>/截图/<名称>.png          交付用高清图（手机 3 倍、电脑 2 倍）
// 需要服务在运行（npm run dev 或 npm start），或用 BASE 指定地址。ONLY=17,21 只导出部分题。
// shots 写法见 开发约定.md：reset 先重置本题；actions 依次执行 click / fill / press / wait / login / goto / waitFor。
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE || "http://127.0.0.1:5181/").replace(/\/?$/, "/");
const TITLES = {
  17: "17-扫码点单智能体",
  18: "18-店主语音记账和备料建议",
  19: "19-外卖评价回复助手",
  20: "20-鱼籽炸酱面门店海报和图文",
  21: "21-老顾客复购助手",
};
const DELIVER = path.resolve(process.env.DELIVER || "../交付");
const ids = (process.env.ONLY || "home,17,18,19,20,21").split(",");
// 演示店主账户（本机测试口令，见 README「演示账户」）
const DEMO = { login: "taoxianju", password: "txj-demo-2026" };

const list = [];
if (ids.includes("home")) list.push({ id: "home", hash: "", name: "00 演示目录", size: "1440x900" });
for (const id of ids.filter((x) => x !== "home")) {
  const file = `public/docs/${id}/guide.json`;
  if (!existsSync(file)) {
    console.warn("缺少", file);
    continue;
  }
  for (const s of JSON.parse(readFileSync(file, "utf8")).shots || []) list.push({ id, ...s });
}

const isPhone = (s) => (s.size ? +s.size.split("x")[0] < 600 : /^[mo]\//.test(s.hash || ""));

async function act(page, ctx, a) {
  if (a.login) {
    const r = await ctx.request.post(BASE + "api/app/auth/login", { data: DEMO });
    if (!r.ok()) throw new Error("演示店主登录失败 " + r.status());
  } else if (a.goto != null) {
    await page.evaluate((h) => (location.hash = "/" + h), a.goto);
    await page.waitForTimeout(500);
  } else if (a.click) {
    await page.locator(a.click).first().click({ timeout: 8000 });
    await page.waitForTimeout(250);
  } else if (a.fill) {
    await page.locator(a.fill[0]).first().fill(a.fill[1], { timeout: 8000 });
  } else if (a.press) {
    await page.keyboard.press(a.press);
  } else if (a.waitFor) {
    await page.locator(a.waitFor).first().waitFor({ timeout: a.timeout || 30000 });
  } else if (a.wait) {
    await page.waitForTimeout(a.wait);
  } else if (a.post) {
    // 直接调接口准备演示状态，例如 { "post": ["reviews/simulate", {}] }
    const r = await ctx.request.post(BASE + "api/app/" + a.post[0], { data: a.post[1] || {} });
    if (!r.ok()) throw new Error(a.post[0] + " → " + r.status());
  } else if (a.eval) {
    await page.evaluate(a.eval);
  }
}

const browser = await chromium.launch({ channel: process.env.CHROME || "chrome", headless: true });
let failed = 0;
try {
  for (const s of list) {
    const phone = isPhone(s);
    const [w, h] = (s.size || (phone ? "390x844" : "1440x900")).split("x").map(Number);
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: phone ? 3 : 2,
      isMobile: phone,
      hasTouch: phone,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      if (s.id !== "home" && s.login !== false) {
        // 店主页面默认先登录；顾客页面登录与否不影响
        await act(page, ctx, { login: true });
      }
      const q = [s.reset ? "reset=" + (s.reset === true ? s.id : s.reset) : "", "capture=1"].filter(Boolean).join("&");
      await page.goto(BASE + "?" + q + "#/" + (s.hash || ""));
      await page.locator("#root > *").first().waitFor({ state: "attached", timeout: 10000 });
      await page.waitForTimeout(700);
      for (const a of s.actions || []) await act(page, ctx, a);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
      });
      await page.waitForTimeout(s.wait || 500);
      const full = !!s.fullPage;
      if (s.id !== "home") {
        mkdirSync(`public/shots/${s.id}`, { recursive: true });
        await page.screenshot({ path: `public/shots/${s.id}/${s.name}.png`, animations: "disabled", scale: "css", fullPage: full });
      }
      const dir = s.id === "home" ? DELIVER : path.join(DELIVER, TITLES[s.id] || s.id, "截图");
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, s.name + ".png"), animations: "disabled", fullPage: full });
      if (errors.length) throw new Error(errors.join("; "));
      console.log("✓", s.id, s.name);
    } catch (e) {
      failed++;
      console.error("✗", s.id, s.name, "·", e.message.split("\n")[0]);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
