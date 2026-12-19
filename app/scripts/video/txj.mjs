// 陶仙居录制辅助（各题 qNN.mjs 共用）：
//   ensureBuild()                构建前端（dist/ 比源码旧时才构建；加锁，几个录制同时跑也只构建一次）
//   startServer({ work })        子进程启动真实生产服务端 server/index.mjs：单独端口 + 临时数据目录（TXJ_DATA_DIR）+ 自己那份 dist 快照，接真实 SAIG 模型
//   srv.api(method, path, body)  以演示店主身份调用真实接口（核对用）；srv.data(name) 读临时数据目录里的真实集合
//   loginStudio(st, base)        录屏浏览器里登录演示店主（店主页面需要）
//   duoSlide()                   双屏页面：左边顾客手机（390×844），右边店主工作台（1440×900 缩放）；页面函数 layout / go / label
//   gitCheck()                   本地 HEAD 与 GitHub 上同名分支（git ls-remote，直接问远端）
//   peekSlides(base, slides, dir) 只截幻灯片（不录屏、不占录制位），先看版面
// 密钥：服务端自己读 app/.env；这里不读、不打印 SAIG / 豆包密钥。
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { ROOT, sleep } from './studio.mjs';

export const REPO = 'https://github.com/zhengsuanfa/taoxianju';
export const OWNER = { login: 'taoxianju', password: 'txj-demo-2026' }; // 演示账号（README 公开，只在本机临时数据里有效）

/** 题面（标题、等级、满分、场景、要求、评分标准、红线）直接取评委导览页 public/guide.html 的 TASKS，和网站保持一致 */
export function taskInfo(id) {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'guide.html'), 'utf8');
  const a = html.indexOf('var TASKS = [');
  const b = html.indexOf('\n    ];', a);
  if (a < 0 || b < 0) throw new Error('guide.html 里找不到 TASKS');
  const list = vm.runInNewContext('(' + html.slice(a + 'var TASKS = '.length, b + 6) + ')');
  const t = list.find((x) => x.id === String(id));
  if (!t) throw new Error('guide.html 里没有第 ' + id + ' 题');
  return {
    no: t.id, title: t.title, level: t.level, score: t.score, bg: t.bg,
    reqs: t.todo.map((x) => x[1]), criteria: t.criteria, red: t.red,
    product: '陶仙居鱼籽炸酱面', brandNote: '· T03 小店与本地生活 · 数据均为模拟',
  };
}
/** 跑本题的检查脚本 / 单元测试，返回 { ok, pass, total, lines } */
export function runCheck(id, base) {
  let out = '';
  try { out = execFileSync(process.execPath, [`scripts/check-${id}.mjs`], { cwd: ROOT, env: { ...process.env, BASE: base + '/' }, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
  const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
  const m = [...out.matchAll(/(\d+)\s*\/\s*(\d+)\s*(?:项)?\s*通过/g)].pop();
  const pass = m ? Number(m[1]) : lines.filter((l) => l.startsWith('✓')).length;
  const total = m ? Number(m[2]) : pass + lines.filter((l) => /^[✗×]/.test(l)).length;
  return { ok: total > 0 && pass === total && !lines.some((l) => /^[✗×]/.test(l)), pass, total, lines };
}
export function runUnit(file) {
  let out = '';
  try { out = execFileSync(process.execPath, ['--test', file], { cwd: ROOT, env: { ...process.env, SAIG_DISABLED: '1' }, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = String(e.stdout || ''); }
  const n = (k) => Number((out.match(new RegExp('^# ' + k + ' (\\d+)', 'm')) || [])[1] || 0);
  return { pass: n('pass'), fail: n('fail'), total: n('tests') };
}
export const lineCount = (rel) => { try { return fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n').length; } catch { return 0; } };

/* ---------- 构建 ---------- */
function newest(p) {
  let st;
  try { st = fs.statSync(p); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  let m = 0;
  for (const n of fs.readdirSync(p)) if (n !== 'node_modules' && !n.startsWith('.')) m = Math.max(m, newest(path.join(p, n)));
  return m;
}
// 几个录制可能同时在跑：构建加锁（同一时间只有一个 vite build），每个服务端用自己那份 dist 快照，别人重建不影响正在录的
export async function ensureBuild() {
  const idx = path.join(ROOT, 'dist', 'index.html');
  const src = () => Math.max(newest(path.join(ROOT, 'src')), newest(path.join(ROOT, 'public')), newest(path.join(ROOT, 'index.html')), newest(path.join(ROOT, 'vite.config.js')));
  const fresh = () => fs.existsSync(idx) && fs.statSync(idx).mtimeMs >= src();
  if (fresh()) return false;
  const lock = path.join(ROOT, 'dist.build-lock');
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 300_000) { fs.rmSync(lock, { recursive: true, force: true }); continue; } } catch { continue; }
      if (i % 15 === 0) console.log('等别的录制构建完前端 …');
      await sleep(2000);
    }
  }
  try {
    if (fresh()) return false;
    console.log('构建前端 npm run build …');
    execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
    return true;
  } finally { fs.rmSync(lock, { recursive: true, force: true }); }
}

/* ---------- 服务端 ---------- */
const freePort = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.once('error', rej);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
});

export async function startServer({ work, env = {} }) {
  await ensureBuild();
  const dist = path.join(work, 'dist');
  fs.rmSync(dist, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'dist'), dist, { recursive: true });
  const dataDir = path.join(work, 'data');
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  let out = '';
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: { ...process.env, ...env, HOST: '127.0.0.1', PORT: String(port), TXJ_DATA_DIR: dataDir, STATIC_DIR: dist },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { out = (out + d).slice(-8000); });
  child.stderr.on('data', (d) => { out = (out + d).slice(-8000); });
  let exited = null;
  child.on('exit', (code) => { exited = code; });
  const stop = () => { if (exited === null) child.kill('SIGTERM'); };
  process.once('exit', stop);
  for (let i = 0; ; i++) {
    if (exited !== null) throw new Error('服务端没有启动起来：\n' + out.slice(-1500));
    try { if ((await fetch(base + '/')).ok) break; } catch { /* 还没起来 */ }
    if (i > 100) { stop(); throw new Error('服务端 20 秒内没有响应'); }
    await sleep(200);
  }
  let cookie = '';
  async function call(method, p, body, { auth = true } = {}) {
    const send = () => fetch(base + (p.startsWith('/') ? p : '/api/app/' + p), {
      method,
      headers: { 'content-type': 'application/json', ...(auth && cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let r;
    // 跑单元测试 / 端到端检查时（同步子进程）事件循环被阻塞，服务端关掉了空闲的长连接；
    // 下一次请求会撞上这条已关闭的连接（ECONNRESET，请求没有到达服务端），换新连接重发一次
    try { r = await send(); } catch (e) {
      const code = e?.cause?.code || e?.code || '';
      if (!/ECONNRESET|EPIPE|UND_ERR_SOCKET|UND_ERR_CLOSED/.test(code) || exited !== null) throw e;
      await sleep(100);
      r = await send();
    }
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    const sid = sc.map((c) => c.split(';')[0]).find((c) => c.startsWith('txj_sid='));
    if (sid) cookie = sid;
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 200) }; }
    if (!r.ok) { const e = new Error(`${method} ${p} → ${r.status} ${j && (j.message || j.error) || ''}`); e.status = r.status; e.body = j; throw e; }
    return j;
  }
  const srv = {
    base, port, dataDir, child, stop,
    output: () => out,
    api: call,
    async login() { await call('POST', 'auth/login', OWNER, { auth: false }); return srv; },
    async reset(scope) { return call('POST', 'demo/reset', { scope: String(scope) }); },
    async ai() { return call('GET', '/api/ai/status'); },
    data(name) { try { return JSON.parse(fs.readFileSync(path.join(dataDir, name + '.json'), 'utf8')); } catch { return []; } },
  };
  return srv;
}

/** 录屏浏览器（studio 的 context）里登录演示店主 */
export async function loginStudio(st, base) {
  const r = await st.page.context().request.post(base + '/api/app/auth/login', { data: OWNER });
  if (!r.ok()) throw new Error('录屏浏览器登录演示店主失败：HTTP ' + r.status());
}

/* ---------- Git ---------- */
export function gitCheck() {
  const g = (args, o = {}) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', timeout: 30000, ...o }).trim();
  const head = g(['rev-parse', 'HEAD']);
  const branch = g(['rev-parse', '--abbrev-ref', 'HEAD']);
  let remote = '';
  try { remote = (g(['ls-remote', 'origin', 'refs/heads/' + branch]).split(/\s+/)[0] || '').trim(); } catch { remote = ''; }
  const dirty = g(['status', '--porcelain', '--', '.']).split('\n').filter((l) => l && !/^\?\? /.test(l)).length;
  return { head, short: head.slice(0, 7), branch, remote, synced: !!remote && remote === head, dirty };
}

/** 源码锚点 → 真实行号（文件改了也不会指错行） */
export function lineOf(file, needle, from = 1) {
  const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
  for (let i = from - 1; i < lines.length; i++) if (typeof needle === 'string' ? lines[i].includes(needle) : needle.test(lines[i])) return i + 1;
  throw new Error(`${file} 里找不到「${needle}」`);
}

/* ---------- 双屏页面 ---------- */
export function duoSlide() {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>双屏演示</title><style>
html,body{margin:0;width:1920px;height:1080px;overflow:hidden}
body{font-family:"PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",system-ui,sans-serif;color:#16305E;
  background:linear-gradient(rgba(249,245,239,.9),rgba(238,243,252,.97) 420px),url("/art/visual/river-day.jpg") right top/1200px auto no-repeat,#EEF3FC}
.dev{position:absolute;left:0;top:0;transform-origin:0 0;transition:transform .7s cubic-bezier(.22,1,.36,1),opacity .5s}
.dev.hide{opacity:0;pointer-events:none}
.lb{position:absolute;left:4px;bottom:100%;margin-bottom:12px;display:flex;align-items:center;gap:10px;font-size:23px;font-weight:700;white-space:nowrap;transform-origin:0 100%}
.lb::before{content:"";width:11px;height:11px;border-radius:50%;background:#1F9D5B;box-shadow:0 0 0 4px rgba(31,157,91,.18)}
.fr{overflow:hidden;background:#fff;box-shadow:0 24px 60px rgba(22,48,94,.22),0 2px 8px rgba(22,48,94,.12)}
#phone .fr{width:390px;height:844px;border-radius:46px;border:11px solid #17213A}
#desk .fr{width:1440px;height:900px;border-radius:16px;border:1px solid #D6DEEC}
iframe{display:block;width:100%;height:100%;border:0;background:#fff}
</style></head><body>
<div class="dev" id="phone"><div class="lb" id="phoneLb"></div><div class="fr"><iframe id="phoneF" name="phone"></iframe></div></div>
<div class="dev" id="desk"><div class="lb" id="deskLb"></div><div class="fr"><iframe id="deskF" name="desk"></iframe></div></div>
<script>
var $ = function (id) { return document.getElementById(id); };
// 摆位：both 双屏 / phone 只看手机 / desk 只看工作台（内容都在 y ≤ 950，字幕条不挡）
function put(id, x, y, s, on) { var d = $(id); d.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')'; d.classList.toggle('hide', !on); $(id + 'Lb').style.transform = 'scale(' + (1 / s) + ')'; }
window.layout = function (mode) {
  if (mode === 'phone') { put('phone', 755, 76, 1, true); put('desk', 560, 80, 0.93, false); }
  else if (mode === 'desk') { put('desk', 238, 66, 0.98, true); put('phone', 90, 76, 1, false); }
  else { put('phone', 84, 76, 1, true); put('desk', 540, 94, 0.93, true); }
};
window.label = function (k, t) { $(k + 'Lb').textContent = t || ''; };
// 打开页面：reload 或第一次时整页装入（返回装好的 Promise），否则只改路由（不刷新）
window.go = function (k, hash, reload) {
  var f = $(k + 'F');
  return new Promise(function (res) {
    if (reload || !f.getAttribute('src')) { f.onload = function () { res(true); }; f.setAttribute('src', '/' + (reload && reload !== true ? '?reset=' + reload : '') + '#/' + hash); }
    else { f.contentWindow.location.hash = '/' + hash; setTimeout(function () { res(true); }, 300); }
  });
};
layout('both');
</script></body></html>`;
}

/** 双屏页面的操作：const D = await duo(st, 'b')；D.phone / D.desk 是两个 iframe 的 Frame */
// 嵌套 iframe 里 element.scrollIntoView() / locator.scrollIntoViewIfNeeded() 会连带滚动外层的双屏页和录制舞台，
// 整个画面（连字幕）上移、底部露出空白，直到片尾。这里把舞台和双屏页钉住：一有滚动立刻归零。
const PIN_SCROLL = () => {
  if (window.__pinScroll) return;
  window.__pinScroll = true;
  const zero = (t) => {
    const el = t === document || t === window ? document.scrollingElement : t;
    if (el && (el.scrollTop || el.scrollLeft)) { el.scrollTop = 0; el.scrollLeft = 0; }
  };
  addEventListener('scroll', (e) => zero(e.target), true);
  zero(document);
};
export async function pinScroll(st, frame) {
  await st.page.evaluate(PIN_SCROLL);
  if (frame) await frame.evaluate(PIN_SCROLL);
}
// 只在元素自己所在的页面里滚动（找最近的可滚动祖先，没有就滚该页面窗口），不牵动外层页面
export async function scrollWithin(locator, block = 'start') {
  await locator.evaluate((el, blk) => {
    let p = el.parentElement;
    const scrollable = (n) => n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY);
    while (p && p !== document.body && !scrollable(p)) p = p.parentElement;
    const r = el.getBoundingClientRect();
    if (p && p !== document.body) {
      const pr = p.getBoundingClientRect();
      const d = blk === 'center' ? (r.top + r.height / 2) - (pr.top + p.clientHeight / 2) : r.top - pr.top - 8;
      p.scrollTop += d;
    } else {
      const d = blk === 'center' ? (r.top + r.height / 2) - innerHeight / 2 : r.top - 8;
      window.scrollBy(0, d);
    }
  }, block);
}

export async function duo(st, id = 'b') {
  const f = await st.frameOf(id);
  await f.waitForFunction(() => typeof window.go === 'function');
  await pinScroll(st, f);
  const phone = await (await f.$('#phoneF')).contentFrame();
  const desk = await (await f.$('#deskF')).contentFrame();
  return {
    frame: f, phone, desk,
    layout: (m) => f.evaluate((x) => window.layout(x), m).then(() => sleep(800)),
    label: (k, t) => f.evaluate(([a, b]) => window.label(a, b), [k, t]),
    go: (k, hash, reload) => f.evaluate(([a, b, c]) => window.go(a, b, c), [k, hash, reload || false]),
    open: async (k, hash, labelText, reload) => { if (labelText != null) await f.evaluate(([a, b]) => window.label(a, b), [k, labelText]); await f.evaluate(([a, b, c]) => window.go(a, b, c), [k, hash, reload || false]); },
    labelBox: (k) => f.locator('#' + k + 'Lb'),
  };
}

/* ---------- 只看幻灯片 ---------- */
export async function peekSlides(base, slides, dir, { steps = {} } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--hide-scrollbars'] });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await ctx.route(base + '/__video/**', (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/__video\//, '').replace(/\.html$/, '');
    return slides[name] ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: slides[name] }) : route.fulfill({ status: 404, body: 'no slide' });
  });
  const page = await ctx.newPage();
  const out = [];
  for (const name of Object.keys(slides)) {
    if (name === 'duo') continue;
    await page.goto(base + '/__video/' + name + '.html');
    await sleep(1400);
    if (steps[name]) await page.evaluate(steps[name]).catch(() => {});
    await sleep(700);
    const file = path.join(dir, name + '.jpg');
    await page.screenshot({ path: file, type: 'jpeg', quality: 80 });
    out.push(file);
  }
  await browser.close();
  return out;
}
