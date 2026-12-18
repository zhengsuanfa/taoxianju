// #20 门店海报和图文 · 端到端自检（真实浏览器）。
//   BASE=http://127.0.0.1:5181/ node scripts/check-20.mjs
//   MENU_LIVE=1 时额外在「菜单管理」真改一次价（测改价后印前检查不刷新即时提示，结束时改回原价）。
// 对应验收：海报和菜单能直接印（尺寸、出血、TrimBox、分辨率、文字转曲、价格一致、可交印）、
//          图文能直接发（6 张 1080×1440 + 文案 + 复制）、AI 标识齐全（显式 + 隐式读回）、
//          红线拦截（极限词 / 功效）、价格同步、跨店隔离、1440×900 / 1280×800 布局、说明文件齐全。
import { chromium } from "playwright";
import { PDFDocument, PDFName, PDFDict, PDFRawStream } from "pdf-lib";
import JSZip from "jszip";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const BASE = (process.env.BASE || "http://127.0.0.1:5181/").replace(/\/?$/, "/");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass: Boolean(pass) });
  console.log(`${pass ? "✓" : "✗"} ${name}${detail ? " · " + detail : ""}`);
};
const MM = 25.4 / 72;
const near = (a, b, tol = 0.3) => Math.abs(a - b) <= tol;
const SPEC = {
  posterA: { w: 420, h: 594, dpi: 150 },
  posterB: { w: 420, h: 594, dpi: 150 },
  menu: { w: 297, h: 420, dpi: 200 },
};

/** 读 PDF：页面框（毫米）、底图像素、是否还有字体（文字转曲后应没有）、AIGC 隐式标识 */
async function readPdf(buf) {
  const pdf = await PDFDocument.load(buf, { updateMetadata: false });
  const pg = pdf.getPages()[0];
  const box = (b) => ({ w: +(b.width * MM).toFixed(2), h: +(b.height * MM).toFixed(2) });
  const res = pg.node.Resources();
  const fonts = res.lookup(PDFName.of("Font"));
  const xo = res.lookup(PDFName.of("XObject"), PDFDict);
  const imgs = [];
  for (const [, ref] of xo.entries()) {
    const st = pdf.context.lookup(ref);
    if (st instanceof PDFRawStream && st.dict.get(PDFName.of("Subtype"))?.toString() === "/Image") imgs.push({ w: st.dict.get(PDFName.of("Width")).asNumber(), h: st.dict.get(PDFName.of("Height")).asNumber() });
  }
  const mref = pdf.catalog.get(PDFName.of("Metadata"));
  const xmp = mref ? Buffer.from(pdf.context.lookup(mref).contents).toString("utf8") : "";
  const m = /<TC260:AIGC>([\s\S]*?)<\/TC260:AIGC>/.exec(xmp);
  const aigc = m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")) : null;
  return { media: box(pg.getMediaBox()), bleed: box(pg.getBleedBox()), trim: box(pg.getTrimBox()), fonts: fonts ? fonts.entries?.().length ?? 1 : 0, imgs, aigc, subject: pdf.getSubject() || "", pages: pdf.getPageCount() };
}

/** 读 PNG：尺寸与 iTXt 里的 AIGC */
function readPng(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  let p = 8, aigc = null, ai = false;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString("latin1", p + 4, p + 8);
    if (type === "iTXt") {
      const data = buf.subarray(p + 8, p + 8 + len);
      const k = data.toString("latin1", 0, data.indexOf(0));
      if (k === "AIGC") {
        let q = data.indexOf(0) + 3;
        q = data.indexOf(0, q) + 1;
        q = data.indexOf(0, q) + 1;
        aigc = JSON.parse(data.subarray(q).toString("utf8"));
      }
      if (k === "AIGC-Explicit") ai = true;
    }
    if (type === "IEND") break;
    p += 12 + len;
  }
  return { w, h, aigc, explicitNote: ai };
}

async function saveDownload(page, click) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), click()]);
  const p = await dl.path();
  return { name: dl.suggestedFilename(), buf: readFileSync(p) };
}

const browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
let restorePrice = null;
try {
  const api = await browser.newContext();
  const reset = await api.request.post(BASE + "api/app/demo/reset", { data: { scope: "20" } });
  ok("恢复 #20 演示数据", reset.ok(), `HTTP ${reset.status()}`);
  const menu = (await (await api.request.get(BASE + "api/app/menu/txj")).json()).items;
  const P = Object.fromEntries(menu.map((x) => [x.id, x.price]));

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(BASE).origin });
  const login = await ctx.request.post(BASE + "api/app/auth/login", { data: { login: "taoxianju", password: "txj-demo-2026" } });
  ok("店主登录", login.ok());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  /* 1. 20.01 门店物料：3 件印刷品都「可交印」，每件都有 AI 标识 */
  const t0 = Date.now();
  await page.goto(BASE + "#/w/studio");
  await page.waitForSelector(".s20-pcard .s20-pv svg", { timeout: 60000 });
  ok("门店物料页打开（含字体加载）", true, `${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  const cards = await page.locator(".s20-pcard").count();
  const ready = await page.locator(".s20-pcard .s20-ready").count();
  const marks1 = await page.locator(".s20-pcard #ai-mark").count();
  ok("3 件印刷品全部显示「可交印」", cards === 3 && ready === 3, `${ready}/${cards}`);
  const overflow = async () => page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth);
  ok("1440×900 无横向滚动", (await overflow()) <= 0);

  /* 2. 印刷品编辑器：印前检查全部通过、导出 PDF 并逐项核对 */
  for (const id of ["posterA", "posterB", "menu"]) {
    const s = SPEC[id];
    await page.goto(BASE + "#/w/studio/print/" + id);
    await page.waitForSelector(".s20-verdict", { timeout: 30000 });
    const verdict = await page.locator(".s20-verdict b").innerText();
    const fails = await page.locator(".s20-checks .is-fail, .s20-checks .is-warn").count();
    ok(`${id} 印前检查：${verdict}`, verdict === "可交印" && fails === 0, `${await page.locator(".s20-checks li").count()} 项`);
    const pdf = await saveDownload(page, () => page.getByRole("button", { name: "印刷稿 PDF" }).click());
    const r = await readPdf(pdf.buf);
    ok(`${id} PDF 成品 ${s.w}×${s.h} mm（TrimBox）`, near(r.trim.w, s.w) && near(r.trim.h, s.h), `${r.trim.w}×${r.trim.h}`);
    ok(`${id} PDF 含 3 mm 出血（MediaBox = BleedBox = ${s.w + 6}×${s.h + 6} mm）`, near(r.media.w, s.w + 6) && near(r.media.h, s.h + 6) && near(r.bleed.w, s.w + 6), `${r.media.w}×${r.media.h}`);
    const dpi = r.imgs.length ? (r.imgs[0].w / (s.w + 6)) * 25.4 : 0;
    ok(`${id} 底图 ≥ ${s.dpi} dpi，文字已转曲（无字体依赖）`, dpi >= s.dpi - 1 && r.fonts === 0, `${Math.round(dpi)} dpi · ${r.imgs[0]?.w}×${r.imgs[0]?.h} px · 字体 ${r.fonts}`);
    ok(`${id} PDF 隐式标识 AIGC Label=1（XMP + Subject）`, r.aigc?.Label === "1" && /AIGC/.test(r.subject), r.aigc?.ProduceID || "无");
    const msg = await page.locator(".s20-exp__msg").innerText();
    ok(`${id} 导出后页面读回隐式标识`, /已读回/.test(msg), msg.slice(0, 60));
    if (id === "menu") {
      const mk = await saveDownload(page, () => page.getByRole("button", { name: "带裁切标记" }).click());
      const rm = await readPdf(mk.buf);
      ok("带裁切标记版：版边 12 mm、TrimBox 不变", near(rm.media.w, s.w + 6 + 24) && near(rm.trim.w, s.w), `${rm.media.w}×${rm.media.h} mm`);
      const svg = await saveDownload(page, () => page.getByRole("button", { name: "SVG 源文件" }).click());
      const t = svg.buf.toString("utf8");
      ok("SVG 源文件：分图层、文字可编辑、带 AI 标识与元数据", /inkscape:label="文字"/.test(t) && /<text /.test(t) && /id="ai-mark"/.test(t) && /TC260:AIGC/.test(t), `${(svg.buf.length / 1048576).toFixed(1)} MB`);
      const json = await saveDownload(page, () => page.getByRole("button", { name: "图层 JSON" }).click());
      const j = JSON.parse(json.buf.toString("utf8"));
      ok("图层 JSON：毫米坐标、出血、元素齐全", j.unit === "mm" && j.bleed === 3 && j.elements.some((e) => e.type === "aimark") && j.aigc?.Label === "1");
      // 菜单图价格 = 菜单价
      const items = j.items.map((x) => `${x.name}${x.price === P[x.id] ? "" : "≠"}`);
      ok("菜单图上 8 个价格与当前菜单完全一致", j.items.length === menu.length && j.items.every((x) => x.price === P[x.id]), items.join(" "));
    }
  }

  /* 3. 红线：写「最正宗」立刻标红、不能保存、不能导出；服务端也拦 */
  await page.goto(BASE + "#/w/studio/print/posterA");
  await page.waitForSelector(".s20-verdict");
  await page.getByRole("tab", { name: /文字/ }).click();
  const title = page.locator("#f-title");
  await title.fill("最正宗鱼籽炸酱面");
  const err = await page.locator(".s20-f.is-bad .s20-f__e").first().innerText();
  const saveDisabled = await page.getByRole("button", { name: /保存/ }).isDisabled();
  ok("红线：输入「最正宗」立即标红并禁止保存", /极限词/.test(err) && saveDisabled, err);
  await page.getByRole("button", { name: "印刷稿 PDF" }).click();
  await page.waitForTimeout(300);
  ok("红线：有违规词时导出被拦下", (await page.getByRole("tab", { name: /印前检查/ }).getAttribute("aria-selected")) === "true" && /需修改/.test(await page.locator(".s20-verdict b").innerText()));
  const srv = await ctx.request.put(BASE + "api/app/studio/piece/posterB", { data: { copy: undefined, texts: { sub: "开胃暖胃，武汉第一" } } });
  ok("红线：服务端拒绝功效说法与极限词（422）", srv.status() === 422);
  await page.getByRole("button", { name: /撤销/ }).click();

  /* 4. 价格同步：成品上的价格与菜单不一致 → 印前检查标红 → 一键同步 → 可交印 */
  const stale = await ctx.request.put(BASE + "api/app/studio/piece/posterA", { data: { prices: { "txj-yuzi": P["txj-yuzi"] + 2 } } });
  await page.reload();
  ok("模拟旧价格快照（鱼籽炸酱面写成 " + (P["txj-yuzi"] + 2) + " 元）", stale.ok());
  await page.goto(BASE + "#/w/studio/print/posterA");
  await page.waitForSelector(".s20-verdict");
  const priceRow = page.locator(".s20-checks li", { hasText: "价格与当前菜单一致" });
  ok("印前检查发现价格不一致", (await priceRow.getAttribute("class")).includes("is-fail"), (await priceRow.innerText()).replace(/\s+/g, " ").slice(0, 60));
  await priceRow.getByRole("button", { name: "同步菜单价" }).click();
  await page.getByRole("button", { name: /保存/ }).click();
  await page.waitForFunction(() => document.querySelector(".s20-verdict b")?.textContent === "可交印", null, { timeout: 10000 });
  const saved = await (await ctx.request.get(BASE + "api/app/studio/piece/posterA")).json();
  ok("同步菜单价并保存后恢复「可交印」，价格 = 菜单价", saved.piece.prices["txj-yuzi"] === P["txj-yuzi"], `第 ${saved.piece.version} 版`);

  if (process.env.MENU_LIVE === "1") {
    const before = P["txj-yuzi"];
    restorePrice = before;
    const t = Date.now();
    await ctx.request.put(BASE + "api/app/menu/txj-yuzi", { data: { price: before + 1 } });
    await page.waitForFunction(() => document.querySelector(".s20-verdict b")?.textContent !== "可交印", null, { timeout: 10000 });
    ok("菜单管理改价后，编辑器不刷新即提示价格不一致", true, `${Date.now() - t} ms`);
    await ctx.request.put(BASE + "api/app/menu/txj-yuzi", { data: { price: before } });
    restorePrice = null;
  }

  /* 5. 20.02 小红书图文：6 张、可发布；复制配文；ZIP = 6 张 1080×1440 PNG + 文案 + 标识说明 */
  await page.goto(BASE + "#/w/studio/posts");
  await page.waitForSelector(".s20-post .s20-pv svg", { timeout: 30000 });
  const posts = await page.locator(".s20-post").count();
  const postReady = await page.locator(".s20-post .s20-ready").count();
  const marks2 = await page.locator(".s20-post #ai-mark").count();
  ok("6 张图文全部「可发布」", posts === 6 && postReady === 6, `${postReady}/${posts}`);
  ok("AI 标识：9 件成品画面上都有「AI 生成」", marks1 + marks2 === 9, `${marks1 + marks2}/9`);
  const zip = await saveDownload(page, () => page.getByRole("button", { name: /下载 6 张/ }).click());
  const z = await JSZip.loadAsync(zip.buf);
  const pngs = Object.keys(z.files).filter((n) => n.endsWith(".png"));
  const infos = await Promise.all(pngs.map(async (n) => readPng(Buffer.from(await z.file(n).async("uint8array")))));
  ok("ZIP 里 6 张 PNG 都是 1080×1440", pngs.length === 6 && infos.every((i) => i.w === 1080 && i.h === 1440), pngs.join(" "));
  ok("6 张 PNG 都写有 AIGC 隐式标识（Label=1、ProduceID）", infos.every((i) => i.aigc?.Label === "1" && /^TXJ20-post\d/.test(i.aigc.ProduceID) && i.explicitNote));
  const txt = await z.file("文案.txt")?.async("string");
  const src = await z.file("素材与AI标识说明.txt")?.async("string");
  const titles = [...(txt || "").matchAll(/^0\d ｜ (.+)$/gm)].map((m) => m[1]);
  ok("文案.txt：6 段配文，标题 ≤ 20 字，写明配图为 AI 生成", titles.length === 6 && titles.every((t) => [...t].length <= 20) && (txt.match(/配图为 AI 生成/g) || []).length >= 6, titles.join(" / "));
  ok("素材与AI标识说明.txt：逐张写明显式 / 隐式标识与图像来源", src && (src.match(/显式标识/g) || []).length >= 6 && /ProduceID=TXJ20/.test(src) && /提示词/.test(src));
  ok("配文无极限词、功效说法", !/最正宗|第一|顶级|唯一|开胃|暖胃|养生/.test(txt || ""));

  await page.goto(BASE + "#/w/studio/post/1");
  await page.waitForSelector("#f-copy-title");
  await page.getByRole("button", { name: /复制配文/ }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  ok("复制配文：标题 + 正文 + 话题进剪贴板", /在武汉/.test(clip) && /#陶仙居/.test(clip) && /AI 生成/.test(clip), clip.split("\n")[0]);
  const one = await saveDownload(page, () => page.getByRole("button", { name: /下载这张 PNG/ }).click());
  const oi = readPng(one.buf);
  ok("单张下载：1080×1440 PNG，带隐式标识", oi.w === 1080 && oi.h === 1440 && oi.aigc?.Label === "1", one.name);
  await page.locator("#f-copy-title").fill("全网第一的鱼籽面");
  ok("配文红线：标题写「第一」立即标红并禁止保存", (await page.locator(".s20-f.is-bad").count()) > 0 && (await page.getByRole("button", { name: /保存/ }).isDisabled()));
  await page.getByRole("button", { name: /撤销/ }).click();
  await page.getByRole("button", { name: "写 3 个版本" }).click();
  await page.waitForSelector(".s20-ai__src .ai-badge", { timeout: 120000 });
  const badge = await page.locator(".s20-ai__src .ai-badge").first().innerText();
  const opts = await page.locator(".s20-opt").count();
  ok("换个写法：给出版本并标明来源（SAIG 或规则版本）", opts >= 1, `${opts} 版 · ${badge.replace(/\s+/g, " ")}`);

  /* 6. 大图浏览 20.03–20.11 */
  await page.goto(BASE + "#/w/studio/view/1");
  await page.waitForSelector(".s20-view .s20-pv svg", { timeout: 30000 });
  let seen = 1;
  for (let i = 2; i <= 9; i++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction((n) => document.querySelector(".s20-view__n")?.textContent.startsWith(String(n).padStart(2, "0")), i);
    if (await page.locator(".s20-view #ai-mark").count()) seen++;
  }
  ok("大图浏览：← → 切换 9 张，每张都带「AI 生成」", seen === 9, `${seen}/9`);

  /* 7. 标识与来源：一键自检（导出 9 件 → 读回）、素材来源表 */
  await page.goto(BASE + "#/w/studio/audit");
  await page.waitForSelector(".s20-atable tbody tr", { timeout: 30000 });
  await page.getByRole("button", { name: /一键自检/ }).click();
  await page.waitForSelector(".s20-run", { timeout: 10000 });
  await page.waitForSelector(".s20-run", { state: "detached", timeout: 180000 });
  const okRows = await page.locator(".s20-atable tbody tr .s20-st.ok").count();
  ok("一键自检：9 件成品显式 + 隐式标识全部通过", okRows === 18, `${okRows}/18`);
  const srcCards = await page.locator(".s20-src__i").count();
  ok("素材来源表：9 张 AI 原稿（提示词、日期、用途）+ 字体与矢量图形", srcCards === 9 && (await page.locator(".s20-atable--o tbody tr").count()) >= 4);
  const csv = await saveDownload(page, () => page.getByRole("button", { name: "CSV" }).click());
  ok("素材来源表可导出 CSV", csv.buf.toString("utf8").split("\r\n").length >= 14, csv.name);

  /* 8. 1280×800 */
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const h of ["w/studio", "w/studio/posts", "w/studio/print/menu", "w/studio/audit"]) {
    await page.goto(BASE + "#/" + h);
    await page.waitForSelector(".omain .s20-pv svg, .omain .s20-audit", { timeout: 30000 });
    const o = await overflow();
    if (o > 0) ok(`1280×800 ${h} 无横向滚动`, false, `${o}px`);
  }
  ok("1280×800 四个页面不出现横向滚动", true);
  ok("页面无脚本错误", errors.length === 0, errors.slice(0, 2).join(" | "));

  /* 9. 跨店隔离 */
  const x = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await x.request.post(BASE + "api/app/auth/login", { data: { login: "xiaodian", password: "xd-demo-2026" } });
  const xp = await x.newPage();
  await xp.goto(BASE + "#/w/studio");
  await xp.waitForSelector(".empty, .s20-pcard", { timeout: 20000 });
  const xr = await x.request.get(BASE + "api/app/studio/piece/posterA");
  ok("别的店主看不到陶仙居的物料（页面为空、接口 404）", (await xp.locator(".s20-pcard").count()) === 0 && xr.status() === 404);
  const an = await api.request.get(BASE + "api/app/studio");
  ok("未登录不能读门店图文（401）", an.status() === 401);

  /* 10. 说明文件 */
  const docs = ["说明.md", "印刷说明.md", "素材来源与AI标识.md", "guide.json"].map((f) => path.join(ROOT, "public/docs/20", f));
  const g = existsSync(docs[3]) ? JSON.parse(readFileSync(docs[3], "utf8")) : null;
  ok("说明文件齐全（说明、印刷说明、素材来源与 AI 标识、guide.json 5 张截图）", docs.every(existsSync) && g?.shots?.length === 5 && g.steps.length >= 4);
} catch (e) {
  ok("运行出错", false, e.message.split("\n")[0]);
} finally {
  const api = await browser.newContext();
  if (restorePrice != null) {
    await api.request.post(BASE + "api/app/auth/login", { data: { login: "taoxianju", password: "txj-demo-2026" } });
    await api.request.put(BASE + "api/app/menu/txj-yuzi", { data: { price: restorePrice } });
  }
  await api.request.post(BASE + "api/app/demo/reset", { data: { scope: "20" } });
  await browser.close();
}
const failed = results.filter((r) => !r.pass).length;
console.log(`\n#20 端到端：${results.length - failed}/${results.length} 通过`);
process.exit(failed ? 1 : 0);
