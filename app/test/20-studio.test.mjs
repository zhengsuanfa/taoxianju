// #20 门店海报和图文：种子成品与菜单价格一致、店主权限与跨店隔离、保存版本 / 冲突 / 恢复、
// 红线（极限词 / 功效说法 / 个人信息）服务端拦截、AI 标识不能关闭、导出登记、素材来源表、演示重置、
// 配文任务的规则版本（价格跟随菜单、带 AI 说明、无红线词）、价格核对与隐式标识（PNG iTXt）读写。
// 运行：node --test test/20-studio.test.mjs（不调用模型；数据写在临时目录）
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const DIR = mkdtempSync(path.join(tmpdir(), "txj-20-"));
process.env.TXJ_DATA_DIR = DIR;
process.env.SAIG_DISABLED = "1";
process.env.SAIG_LOG = "off";
process.env.TXJ_TODAY = "2026-12-18";

let handle, guard, t20, rules, meta, seed, sources;
const B = "http://127.0.0.1/api/";

before(async () => {
  rmSync(DIR, { recursive: true, force: true });
  ({ handle } = await import("../server/api.mjs"));
  guard = await import("../server/guard.mjs");
  t20 = await import("../server/tasks/t20.mjs");
  rules = await import("../src/m20/rules.js");
  meta = await import("../src/m20/meta.js");
  seed = await import("../server/seed/20-studio.mjs");
  sources = await import("../server/seed/20-sources.mjs");
});

function client() {
  let cookie = "";
  return async function call(method, p, body) {
    const url = p.startsWith("ai/") ? B + p : B + "app/" + p;
    const r = await handle(
      new Request(url, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }),
      { ip: "127.0.0.1" },
    );
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    const text = await r.text();
    let j;
    try {
      j = JSON.parse(text);
    } catch {
      j = { text };
    }
    return { status: r.status, ...j };
  };
}
async function login(name = "taoxianju", password = "txj-demo-2026") {
  const c = client();
  const r = await c("POST", "auth/login", { login: name, password });
  assert.equal(r.status, 200, "登录 " + name);
  return c;
}
const anon = client();
const reset = async (scope = "20") => assert.equal((await anon("POST", "demo/reset", { scope })).status, 200);

test("种子：9 件成品 + 合发文案，价格快照与菜单一致，文字无红线词与个人信息", async () => {
  await reset("all");
  const c = await login();
  const j = await c("GET", "studio");
  assert.equal(j.status, 200);
  assert.deepEqual(
    j.pieces.map((p) => p.piece),
    ["posterA", "posterB", "menu", "post1", "post2", "post3", "post4", "post5", "post6"],
  );
  assert.ok(j.bundle && j.bundle.copy.title, "六图合发文案");
  const menu = (await c("GET", "studio/menu")).items;
  for (const p of j.pieces) {
    for (const [id, v] of Object.entries(p.prices || {})) assert.equal(v, menu.find((m) => m.id === id).price, `${p.piece} ${id} 价格`);
    for (const it of p.items || []) assert.equal(it.price, menu.find((m) => m.id === it.id).price, `菜单图 ${it.name}`);
    const all = [...Object.values(p.texts), ...(p.copy ? [p.copy.title, p.copy.body, ...p.copy.tags] : [])].join("\n");
    assert.deepEqual(guard.scanRedline(all), [], p.piece + " 无极限词 / 功效说法");
    assert.deepEqual(guard.scanPII(all), [], p.piece + " 无个人信息");
    assert.deepEqual(rules.priceMismatches(all, menu), [], p.piece + " 文字里的价格与菜单一致");
    if (p.kind === "post") {
      assert.ok([...p.copy.title].length <= 20, "小红书标题 ≤ 20 字");
      assert.match(p.copy.body, /配图为 AI 生成/, p.piece + " 正文写明 AI 生成");
    }
    assert.ok(["br", "bl", "tr", "tl"].includes(p.options.markCorner), "AI 标识默认在一个角上");
  }
  const menuPiece = j.pieces.find((p) => p.piece === "menu");
  assert.equal(menuPiece.items.length, menu.length, "菜单图包含全部菜品");
  // 图文 05 标题「20元，配个卤蛋」= 鱼籽炸酱面 18 + 卤蛋 2
  assert.deepEqual(rules.sumMismatch("post5", j.pieces.find((p) => p.piece === "post5").texts, menu), []);
});

test("权限：未登录 401；别家店主看不到、改不了陶仙居的成品", async () => {
  await reset();
  assert.equal((await anon("GET", "studio")).status, 401);
  assert.equal((await anon("PUT", "studio/piece/posterA", { texts: { title: "x" } })).status, 401);
  const other = await login("xiaodian", "xd-demo-2026");
  const j = await other("GET", "studio");
  assert.equal(j.status, 200);
  assert.deepEqual(j.pieces, [], "示例小店没有陶仙居的成品");
  assert.equal((await other("GET", "studio/piece/posterA")).status, 404);
  assert.equal((await other("PUT", "studio/piece/posterA", { texts: { title: "改别人的" } })).status, 404);
  assert.ok((await other("GET", "studio/menu")).items.every((m) => m.shopId === undefined && !m.id.startsWith("txj-")), "只读本店菜单");
  const c = await login();
  assert.equal((await c("GET", "studio/piece/posterA")).piece.texts.title, "鱼籽炸酱面", "陶仙居的成品没被改");
});

test("保存：生成新版本、记录历史；旧版本上修改返回 409；可恢复历史版本", async () => {
  await reset();
  const c = await login();
  const a = await c("PUT", "studio/piece/posterA", { baseVersion: 1, texts: { sub: "先看一眼鱼籽，再拌开。" } });
  assert.equal(a.status, 200);
  assert.equal(a.piece.version, 2);
  assert.equal(a.piece.texts.sub, "先看一眼鱼籽，再拌开。");
  assert.equal(a.piece.texts.title, "鱼籽炸酱面", "没改的字段保留");
  assert.equal(a.piece.history[0].version, 1);
  const stale = await c("PUT", "studio/piece/posterA", { baseVersion: 1, texts: { sub: "冲突" } });
  assert.equal(stale.status, 409);
  assert.equal(stale.code, "conflict");
  const back = await c("POST", "studio/piece/posterA/restore", { version: 1 });
  assert.equal(back.status, 200);
  assert.equal(back.piece.version, 3, "恢复也记为新版本");
  assert.equal(back.piece.texts.sub, "先看鱼籽，再拌一碗。");
  assert.equal((await c("POST", "studio/piece/posterA/restore", { version: 99 })).status, 404);
});

test("输入校验：只能改已有文字图层；价格 0–9999；标题 ≤ 20 字；AI 标识只能换角不能关闭", async () => {
  await reset();
  const c = await login();
  assert.equal((await c("PUT", "studio/piece/posterA", { texts: { star: "明星同款" } })).code, "bad_key");
  assert.equal((await c("PUT", "studio/piece/posterA", { texts: { title: "很".repeat(61) } })).code, "too_long");
  assert.equal((await c("PUT", "studio/piece/posterA", { prices: { "txj-yuzi": -1 } })).code, "bad_price");
  assert.equal((await c("PUT", "studio/piece/posterA", { prices: { "txj-classic": 14 } })).code, "bad_price_key", "海报 A 上没有经典炸酱面");
  assert.equal((await c("PUT", "studio/piece/post1", { copy: { title: "一".repeat(21), body: "x", tags: [] } })).code, "title_long");
  for (const corner of ["none", "", "off", null]) {
    const r = await c("PUT", "studio/piece/menu", { options: { markCorner: corner } });
    assert.equal(r.status, 400, `markCorner=${corner} 被拒绝`);
  }
  const ok = await c("PUT", "studio/piece/menu", { options: { markCorner: "tl" } });
  assert.equal(ok.piece.options.markCorner, "tl");
  assert.equal((await c("PUT", "studio/piece/posterA", { options: { heroScale: 9 } })).code, "bad_scale", "主图缩放有上限");
  assert.equal((await c("PUT", "studio/piece/posterA", { options: { heroScale: 1.2 } })).piece.options.heroScale, 1.2);
});

test("红线：极限词、功效说法、个人信息在服务端拦截（422），不落库", async () => {
  await reset();
  const c = await login();
  const cases = [
    ["posterA", { texts: { title: "最正宗鱼籽炸酱面" } }, "redline"],
    ["posterB", { texts: { sub: "武汉第一碗炸酱面" } }, "redline"],
    ["post3", { copy: { title: "热乎的肉酱", body: "开胃又暖胃，配图为 AI 生成，仅作示意。", tags: ["陶仙居"] } }, "redline"],
    ["post1", { copy: { title: "在武汉吃面", body: "预订电话 13812345678。配图为 AI 生成，仅作示意。", tags: [] } }, "pii"],
    ["menu", { items: [{ id: "txj-yuzi", key: "yuzi", name: "鱼籽炸酱面", desc: "全国销量第一", price: 18, cat: "noodle" }] }, "redline"],
    ["post6", { copy: { title: "打包", body: "配图为 AI 生成。", tags: ["顶级美味"] } }, "redline"],
  ];
  for (const [piece, body, code] of cases) {
    const r = await c("PUT", "studio/piece/" + piece, body);
    assert.equal(r.status, 422, piece + " 被拦截");
    assert.equal(r.code, code);
    assert.ok(r.hits.length > 0);
  }
  const after = await c("GET", "studio");
  assert.ok(after.pieces.every((p) => p.version === 1), "被拦截的修改没有保存");
  const chk = await c("POST", "studio/check", { texts: [["标题", "最好吃的面"], ["正文", "鱼籽炸酱面 18 元"]] });
  assert.equal(chk.pass, false);
  assert.equal(chk.redline, 1);
  assert.equal(chk.hits[0].field, "标题");
  assert.equal((await c("POST", "studio/check", { text: "青花碗里，先看一眼鱼籽" })).pass, true);
});

test("导出登记：记录文件、ProduceID、SHA-256 与读回结果；只看得到本店的", async () => {
  await reset();
  const c = await login();
  const r = await c("POST", "studio/exports", { piece: "posterA", kind: "pdf", file: "海报A.pdf", bytes: 1234, sha256: "a".repeat(64), version: 1, produceId: "TXJ20-posterA-v1-x", verified: true });
  assert.equal(r.status, 200);
  assert.equal((await c("POST", "studio/exports", { piece: "nope" })).status, 400);
  const list = await c("GET", "studio/exports");
  assert.equal(list.exports.length, 1);
  assert.equal(list.exports[0].verified, true);
  const other = await login("xiaodian", "xd-demo-2026");
  assert.deepEqual((await other("GET", "studio/exports")).exports, []);
  await reset();
  assert.deepEqual((await c("GET", "studio/exports")).exports, [], "演示重置清空导出记录");
});

test("素材来源表：9 张 AI 原稿都有文件、像素、提示词、用途；字体为 OFL 开源字体", async () => {
  const c = await login();
  const s = await c("GET", "studio/sources");
  assert.equal(s.visuals.length, 9);
  for (const v of s.visuals) {
    assert.ok(v.file && v.px && v.prompt.length > 40 && v.usedIn.length && v.crop, v.id);
  }
  // 每件成品用到的原稿都登记在表里
  for (const p of s.pieces) assert.ok(s.visuals.some((v) => v.usedIn.includes(p.id)), p.id + " 有来源");
  assert.ok(s.others.filter((o) => /Open Font License/.test(o.origin)).length === 2);
  assert.match(s.gen.promptFile, /ImageGen提示词/);
  assert.ok(s.rules.some((r) => /明星/.test(r)));
  assert.equal(sources.VISUALS.length, 9);
});

test("配文任务（规则版本）：3 版、带 AI 说明、无红线词、价格跟随菜单", async () => {
  await reset("all");
  const c = await login();
  const r = await c("POST", "ai/task/studio.copy", { input: { n: 5, shop: "txj" } });
  assert.equal(r.status, 200);
  assert.equal(r.source, "rule", "模型关闭时走规则版本");
  assert.equal(r.options.length, 3);
  const menu = (await c("GET", "studio/menu")).items;
  for (const o of r.options) {
    assert.ok([...o.title].length <= 20);
    assert.match(o.body, /配图为 AI 生成，仅作示意。$/);
    assert.deepEqual(guard.scanRedline(o.title + o.body + o.tags.join("")), []);
    assert.deepEqual(t20.priceMismatches(o.title + "\n" + o.body, menu), []);
  }
  // 店主在菜单管理把鱼籽炸酱面改成 19 元：规则版本的配文跟着变
  assert.equal((await c("PUT", "menu/txj-yuzi", { price: 19 })).status, 200);
  const r2 = await c("POST", "ai/task/studio.copy", { input: { n: 5, shop: "txj" } });
  assert.match(r2.options[0].body, /19 元/);
  assert.match(r2.options[0].title, /^21元/, "18→19 元后，「20元，配个卤蛋」变成 21 元");
  // 成品上的价格快照与新菜单不一致 → 印前检查能发现（rules.priceMismatches / sumMismatch）
  const menu2 = (await c("GET", "studio/menu")).items;
  const post5 = (await c("GET", "studio/piece/post5")).piece;
  assert.equal(post5.prices["txj-yuzi"], 18);
  assert.equal(rules.sumMismatch("post5", post5.texts, menu2)[0].price, 21);
  assert.equal(rules.priceMismatches(post5.copy.body, menu2)[0].price, 19);
  assert.equal(rules.syncPriceText(post5.copy.body, menu2).includes("鱼籽炸酱面 19 元"), true);
  await reset("all");
});

test("价格核对：认得「菜名 18 元 / ¥18」，较长的菜名优先（加一勺鱼籽 ≠ 鱼籽炸酱面）", () => {
  const menu = [
    { id: "a", name: "鱼籽炸酱面", price: 18 },
    { id: "b", name: "加一勺鱼籽", price: 4 },
    { id: "c", name: "卤蛋", price: 2 },
  ];
  assert.deepEqual(rules.priceMismatches("鱼籽炸酱面 18 元，加一勺鱼籽 4 元", menu), []);
  assert.equal(rules.priceMismatches("鱼籽炸酱面 ¥20", menu)[0].wrote, 20);
  assert.equal(rules.priceMismatches("卤蛋 3元", menu)[0].price, 2);
  assert.equal(rules.syncPriceText("一碗鱼籽炸酱面 20 元，添个卤蛋 3 元。", menu), "一碗鱼籽炸酱面 18 元，添个卤蛋 2 元。");
  assert.deepEqual(rules.priceMismatches("鱼籽炸酱面，配个卤蛋", menu), [], "没写价格不算");
});

test("隐式标识：PNG 写入 iTXt（AIGC / XMP / 说明）后能原样读回；不是 PNG 的文件报错", async () => {
  // 1×1 白色 PNG
  const crc = (b) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.from([0, 255, 255, 255]))), chunk("IEND", Buffer.alloc(0))]);
  const id = meta.produceId("post1", 3, new Date("2026-12-18T10:00:00"));
  assert.match(id, /^TXJ20-post1-v3-20261218100000-[0-9A-Z]{4}$/);
  const fields = meta.aigcFields({ piece: "post1", version: 3, id });
  const out = Buffer.from(meta.pngWithMeta(png, { fields, title: "陶仙居 图文 01", explicit: "右下角「AI 生成」" }));
  const r = await meta.inspectFile(out, "a.png");
  assert.equal(r.kind, "PNG");
  assert.equal(r.aigc.Label, "1");
  assert.equal(r.aigc.ProduceID, id);
  assert.match(r.aigc.ContentProducer, /ImageGen/);
  assert.equal(r.explicit, "右下角「AI 生成」");
  assert.deepEqual(r.size, { w: 1, h: 1 });
  // 每个块的 CRC 正确（图片查看器能正常打开）
  let p = 8;
  while (p < out.length) {
    const len = out.readUInt32BE(p);
    assert.equal(out.readUInt32BE(p + 8 + len), crc(out.subarray(p + 4, p + 8 + len)), "CRC " + out.toString("latin1", p + 4, p + 8));
    p += 12 + len;
  }
  const plain = await meta.inspectFile(png, "plain.png");
  assert.equal(plain.aigc, null, "没写标识的 PNG 读不到");
  assert.throws(() => meta.pngWithMeta(Buffer.from("not a png"), { fields, title: "x" }));
  // SVG 源文件里的 RDF 也能读回
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><metadata>${meta.rdf({ fields, title: "t", description: "d" })}</metadata><g id="ai-mark" data-aigc="explicit"></g></svg>`;
  const s = await meta.inspectFile(new TextEncoder().encode(svg), "a.svg");
  assert.equal(s.kind, "SVG");
  assert.equal(s.aigc.ProduceID, id);
  assert.ok(s.explicit);
});

test("隐式标识：PDF 文档信息与 XMP 写入后能读回（pdf-lib）", async () => {
  const { PDFDocument, PDFName, PDFHexString } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([100, 100]);
  page.setTrimBox(10, 10, 80, 80);
  const id = meta.produceId("menu", 1);
  const fields = meta.aigcFields({ piece: "menu", version: 1, id });
  pdf.setSubject("AI 生成内容标识：AIGC Label=1。ProduceID=" + id);
  pdf.setKeywords(["AIGC", "AI生成"]);
  pdf.getInfoDict().set(PDFName.of("AIGC"), PDFHexString.fromText(JSON.stringify(fields)));
  const xmp = meta.xmpPacket({ fields, title: "菜单", description: meta.DESCRIPTION, keywords: ["AIGC"], pdf: true });
  pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(pdf.context.stream(new TextEncoder().encode(xmp), { Type: "Metadata", Subtype: "XML" })));
  const bytes = await pdf.save();
  const r = await meta.inspectFile(bytes, "m.pdf");
  assert.equal(r.kind, "PDF");
  assert.equal(r.aigc.Label, "1");
  assert.equal(r.aigc.ProduceID, id);
  assert.equal(r.pages[0].trim.w, 28.2, "TrimBox 80 pt = 28.2 mm");
});
