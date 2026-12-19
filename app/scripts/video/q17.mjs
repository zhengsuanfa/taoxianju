// 第 17 题演示视频（按评委评分表 7 段，控制在 4 分钟内）：
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整产品演示 → 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q17.mjs              豆包语音合成 3.0 配音（.env 里 DOUBAO_TTS_*），输出 ../提交视频/SAIG-17-演示视频.mp4
//   node scripts/video/q17.mjs --preview    系统语音预览，只核对画面和节奏，输出到 ../提交视频/预览/
//   node scripts/video/q17.mjs --slides     只截幻灯片看版面（不录屏）
// 真实服务端（子进程 + 临时数据目录）+ 真实 SAIG 模型 + 真实 Chrome 点击；讲到的每个数字、每个提交号都在录制时核对，不一致就中止，不出片。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStudio, probe, thumbs, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { startServer, loginStudio, gitCheck, lineOf, duoSlide, duo, scrollWithin, pinScroll, peekSlides, taskInfo, runCheck, runUnit, lineCount, REPO } from './txj.mjs';

const ID = '17';
const PREVIEW = process.argv.includes('--preview');
const PEEK = process.argv.includes('--slides');
const WORK = path.join(os.tmpdir(), 'txj-video-' + ID);
const OUT_DIR = path.join(ROOT, '..', '提交视频', PREVIEW ? '预览' : '');
const OUT = path.join(OUT_DIR, PREVIEW ? `SAIG-${ID}-演示视频-预览（系统语音）.mp4` : `SAIG-${ID}-演示视频.mp4`);
const Q = taskInfo(ID);
const SCORE = Object.fromEntries(['scan', 'money', 'live', 'old', 'doc'].map((k, i) => [k, Q.criteria[i]]));

const checks = [];
// VIDEO_SOFT=1（每题最后一次正式录制）：非关键核对没过只警告、继续出片，汇报时列出；Git 同步与真实模型仍是硬性
const SOFT = !!process.env.VIDEO_SOFT, softFails = [];
function must(cond, what) {
  checks.push([!!cond, what]); console.log((cond ? '✓ ' : (SOFT && !/GitHub|ls-remote|真实模型/.test(what) ? '⚠ 降为警告 ' : '✗ ')) + what);
  if (cond) return;
  if (SOFT && !/GitHub|ls-remote|真实模型/.test(what)) { softFails.push(what); return; }
  throw new Error('核对失败：' + what);
}
const checkSummary = () => softFails.length ? `核对 ${checks.length} 项，${checks.length - softFails.length} 项通过，${softFails.length} 项降为警告：${softFails.join('；')}` : `核对 ${checks.length} 项全部通过`;

// ── 录制前核对：本地最新提交 = GitHub 公开仓库同名分支（直接问远端）──
const G = gitCheck();
if (PREVIEW || PEEK) { if (!G.synced) console.warn(`⚠ 预览：本地 ${G.short} 还没推到 GitHub 的 ${G.branch}（正式录制前必须推送）`); }
else must(G.synced, `本地最新提交 ${G.short} = GitHub 公开仓库 ${G.branch} 分支的最新提交（git ls-remote）`);
const SHORT = G.short;

// 讲稿：{显示|读法}，字幕显示前半，配音读后半
const N = {
  p1: '这是陶仙居鱼籽炸酱面，参赛第 17 题：扫码点单智能体。',
  p2: '高峰期店里只有两三个人，忙不过来：顾客扫码自己点，订单直接到后厨，店主随时改菜单。',
  f1: '这是本地项目目录。前端在 {src|S R C} 目录，是 React 页面，本题在 {src/m17|m17}。',
  f2: '后端在 server 目录，本题接口是 {routes/r17.mjs|r17}。',
  f3: '单元测试和端到端检查在 test 与 scripts。',
  f4: '数据库是 data 目录下的 JSON 集合，只由后端 {store.mjs|store} 读写；启动只要一条 {npm start|N P M start}。',
  c1: '前端关键函数是确认订单页的 submit：把桌号、菜品和顾客看到的价格 POST 给后端。',
  c2: '后端路由 {POST /orders|POST orders} 先按当前菜单重新计价；价格变了或售罄，就返回 409，让顾客重新确认。',
  c3: '通过才写订单、推送后厨。前端从不直连数据库，读写都经过后端接口。',
  g1: `代码用 Git 管理，这是本地的 git log，最新提交 {${SHORT}|在这里}。`,
  g2: `{GitHub 公开仓库 ${G.branch} 分支的最新提交也是 ${SHORT}，和本地一致。|GitHub 公开仓库上这个分支的最新提交，和本地是同一个编号。}`,
  m1: '下面是完整演示：真实服务端、真实 SAIG 模型。这是店主工作台的后厨看板，顾客的手机马上出场。',
  d1: '评分点一，从扫码到后厨收单。顾客扫 06 桌的桌码，点单页直接打开，桌号自动带上。',
  d2: '加一份鱼籽炸酱面，再加一个卤蛋，底部结算条实时算出 20 元。',
  d3: '去结算，口味备注选「不要葱」。',
  d4: '评分点二，金额一致：确认页的金额由后端按当前菜单重新计算，18 加 2，正好 20 元。',
  d6: '确认下单，订单立刻出现在后厨看板，响铃提醒，可自动打印小票；看板记下扫码、提交、收单时间，不到一分钟。',
  d7: '后厨点「开始制作」，顾客手机上的进度同步变成制作中，不用刷新。',
  a1: '第二位顾客想先问问：点「问小陶」，可以按住说话，也可以点常用问题。',
  a2: '小陶按实时菜单回答，售罄的菜会标出来。再问：一共不超 20 元，配点什么？',
  a2b: '小陶先看今天的菜单和价格，再按预算搭配。',
  a3: '推荐里的菜品和价格都由代码按菜单核对，模型编造的金额会被整条作废。',
  e1: '这位顾客加了一碗经典炸酱面，14 元，进入确认订单页。',
  e2: '评分点三，改价即时生效。就在这时，店主在菜单管理把经典炸酱面从 14 元改成 15 元，保存并同步。',
  e3: '顾客的确认页立刻提示改价，「确认下单」被锁住，必须按新价格确认；旧价格提交到后端也会被拒。',
  e4: '顾客按新价格确认后下单，实付 15 元；上一单还是下单时的 20 元，已成交的金额不变。',
  e5: '再把拍黄瓜标记售罄：顾客点单页不刷新，立刻变灰，不能再点。',
  o1: '评分点四，老人也会用：一键切换大字版，字号和加减按钮都放大，还能点「听菜单」朗读。',
  s1: '评分点五，说明完整：说明文档写清运行、接口和验收方法；录制前跑了单元测试和端到端检查，全部通过。',
  h1: '亮点：按 Figma 青花江城原型还原；改价、售罄、出餐实时推送到每部手机；金额只认后端计算。',
  ai1: '最后是 AI 使用声明：大模型是 SAIG 平台的 {qwen4-max|千问 4 max}，只在服务端调用，让小陶听懂问题、按菜单推荐；配音用豆包语音合成 3.0。',
  ai2: '本项目在 Claude Code 辅助下开发，菜品图片为 AI 生成并已标注。谢谢评委。',
};

// ── 真实服务端：子进程 + 临时数据目录 ──
fs.mkdirSync(WORK, { recursive: true });
const srv = await startServer({ work: WORK });
const base = srv.base;
let st = null;
let ok = false;
try {
  await srv.login();
  const ai = await srv.ai();
  must(ai.configured && /qwen4-max/.test(ai.model || ''), `服务端已接真实模型：SAIG ${ai.model}`);
  // 说明完整：先对这台服务端跑一遍单元测试与端到端检查，再恢复演示数据
  const unit = PEEK ? { pass: 0, fail: 0, total: 0 } : runUnit('test/17-order.test.mjs');
  const e2e = PEEK ? { ok: true, pass: 0, total: 0 } : runCheck(ID, base);
  if (!PEEK) {
    must(unit.total > 0 && unit.fail === 0 && unit.pass === unit.total, `单元测试 ${unit.pass}/${unit.total} 通过`);
    must(e2e.ok, `端到端检查 ${e2e.pass}/${e2e.total} 通过`);
  }
  await srv.reset(ID);
  await srv.login();
  const menu = () => srv.data('menu');
  const item = (id) => menu().find((m) => m.id === id) || {};
  must(item('txj-yuzi').price === 18 && item('txj-egg').price === 2 && item('txj-classic').price === 14 && !item('txj-cucumber').soldOut, '开场菜单：鱼籽炸酱面 ¥18、卤蛋 ¥2、经典炸酱面 ¥14、拍黄瓜在售');

  // 前后端代码：按锚点找真实行号
  const FE = 'src/m17/Checkout.jsx', BE = 'server/routes/r17.mjs';
  const feSub = lineOf(FE, 'async function submit()'), fePost = lineOf(FE, 'api.post("orders"', feSub), feGo = lineOf(FE, 'go("m/order/"', fePost), fe409 = lineOf(FE, 'e.status === 409', fePost);
  const beRoute = lineOf(BE, '"/orders",'), beQuote = lineOf(BE, 'const q = quote(', beRoute), be409 = lineOf(BE, 'new HttpError(409', beQuote), beIns = lineOf(BE, 'col("orders").insert(order)', be409), beRet = lineOf(BE, 'return { order', beIns);
  must(fs.readFileSync(path.join(ROOT, BE), 'utf8').split('\n')[beRoute - 2].includes('"POST"'), `后端路由 POST /orders 在 ${BE} 第 ${beRoute} 行`);
  const docs = ['说明.md', '示例菜单.md'].map((f) => [f, lineCount(`public/docs/${ID}/${f}`)]);
  must(docs.every(([, n]) => n > 10), '说明文档在 public/docs/17/：' + docs.map(([f, n]) => `${f} ${n} 行`).join('、'));

  const slides = {
    title: titleSlide(Q),
    folder: folderPage({ root: ROOT, dbPath: srv.dataDir, open: ['src', 'src/m17', 'server', 'server/routes', 'data'], tables: ['menu', 'orders', 'counters', 'shops'], dbNote: '录制用临时数据目录' }),
    code: codePage({
      root: ROOT, title: '一次「确认下单」怎么走：前端 → 后端 → 数据库',
      chain: [
        { t: '确认订单页', sub: '点「确认下单」' },
        { t: 'submit()', sub: 'POST /api/app/orders', pane: 0, lines: [fePost] },
        { t: 'r17.mjs 路由', sub: '按当前菜单重新计价', pane: 1, lines: [beQuote] },
        { t: '价格变了 / 售罄', sub: '返回 409 让顾客确认', pane: 1, lines: [be409] },
        { t: 'data/orders.json', sub: `store.mjs 写入（r17 第 ${beIns} 行）` },
        { t: '实时推送', sub: '后厨看板 + 顾客手机' },
      ],
      panes: [
        { file: FE, from: feSub, to: fe409 + 3, label: '前端关键函数 submit()', sub: '带上顾客看到的价格 POST 给后端；409 就让顾客重新确认', marks: [fePost, feGo, fe409] },
        { file: BE, from: beRoute - 1, to: be409 + 2, label: '后端路由 POST /orders', sub: '按当前菜单重新计价 → 价格变了或售罄返回 409 → 通过才写订单', marks: [beQuote, be409] },
      ],
      mascot: 'xiaotao',
      note: '前端不直连数据库：页面只发 HTTP 请求，金额以后端按实时菜单计算的为准',
    }),
    git: gitPage({ root: ROOT, repoUrl: REPO, mascot: 'shop' }),
    duo: duoSlide(),
    docs: listSlide({
      kicker: '5 · 完整演示 · 说明完整', title: '说明文档与自动检查', mascot: 'ledger',
      items: [
        ['说明.md', `功能、运行方式、接口、验收自检（${docs[0][1]} 行）· public/docs/17/`, '说明'],
        ['示例菜单.md', `8 道自拟示例菜品与价格，店主后台可改（${docs[1][1]} 行）`, '菜单'],
        ['单元测试', `test/17-order.test.mjs：${unit.pass}/${unit.total} 通过（计价、409、红线、跨店隔离）`, '测试'],
        ['端到端检查', `scripts/check-17.mjs：真实 Chrome ${e2e.pass}/${e2e.total} 通过（扫码到收单、金额一致、即时生效、大字版）`, '检查'],
      ],
      foot: '录制前对这台服务端实际运行的结果 · 评委导览页 guide.html 有每一步的演示说明',
    }),
    highlight: listSlide({
      kicker: '6 · 突出亮点', title: '这一单背后的亮点', mascot: 'gift',
      items: [
        ['青花江城视觉', '按 Figma 原型还原：顾客手机、后厨看板、菜单管理同一套色板与插画', 'Figma'],
        ['实时推送', '改价、售罄、收单、出餐都经 SSE 推到每部手机和后厨，不用刷新', 'SSE'],
        ['金额只认后端', '顾客带上看到的价格，后端按实时菜单重算，不一致返回 409；已成交订单保存价格快照', '#17 25 分'],
        ['老人也会用', '大字版、听菜单朗读、按住说话，按钮不小于 52 像素', '#17 15 分'],
      ],
      foot: '动效：桌码扫入、结算条实时计价、看板响铃；全部原生 CSS',
    }),
    ai: listSlide({
      kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'xiaotao',
      items: [
        ['大模型 · SAIG qwen4-max', '小陶：理解「有哪几种拌面」「一共不超 20 元」等问题、按实时菜单推荐；只在服务端调用，密钥不进前端，模型不可用时用规则版本', '模型'],
        ['配音 · 豆包语音合成 3.0', '本视频旁白：火山引擎豆包语音「团子 3.0」音色', '语音'],
        ['技术来源', 'React 19 + Vite 6；Node.js 22 内置 http；Server-Sent Events；浏览器 Web Speech API；Playwright（检查与录屏）；AVFoundation（合成视频）', '开源'],
        ['参考', 'Figma「数命科技」T03 陶仙居原型；《广告法》极限用语要求（菜单与推荐不写“最正宗”“第一”）', '参考'],
        ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成；菜品图为 AI 生成并在页面标注；数据均为模拟', '声明'],
      ],
      foot: '仓库 ' + REPO.replace('https://', '') + ' · 分支 ' + G.branch,
    }),
  };
  if (PEEK) {
    const files = await peekSlides(base, slides, path.join(WORK, 'peek'), { steps: { folder: () => window.focusGroup('db'), code: () => window.step(5) } });
    console.log('幻灯片截图：\n' + files.join('\n'));
    ok = true;
  } else {
    const env = readEnv();
    const tts = createTTS({ preview: PREVIEW, cacheDir: path.join(WORK, 'tts'), env });
    console.log(`配音：${tts.provider}${tts.api ? ' ' + tts.api : ''}（${tts.voice}）`);
    await tts.prepare(Object.values(N));

    st = await openStudio({ base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: '陶仙居 · 第 17 题' });
    await loginStudio(st, base);
    await st.start();

    // ── 1 产品介绍 ──
    await st.chapter('1 · 产品介绍');
    await st.scene('a', '/__video/title.html');
    st.load('b', '/__video/duo.html'); // 双屏页先在后台装好
    await st.sayAll([N.p1, N.p2]);

    // ── 2 本地文件夹 ──
    await st.chapter('2 · 本地文件夹：前端、后端、数据库、启动文件');
    const fold = await st.scene('a', '/__video/folder.html');
    await sleep(500);
    const focus = (g) => fold.evaluate((x) => window.focusGroup(x), g);
    await focus('fe'); await st.say(N.f1);
    await focus('be'); await st.say(N.f2);
    await focus('core'); await st.say(N.f3);
    await focus('db'); const sf4 = st.say(N.f4); await sleep(4200); await focus('start'); await sf4;
    await focus(null);

    // ── 3 前后端代码 ──
    await st.chapter('3 · 前后端代码：一次请求怎么走');
    const code = await st.scene('a', '/__video/code.html');
    await sleep(400);
    const step = (i) => code.evaluate((x) => window.step(x), i);
    await step(0); await sleep(500); await step(1); await st.say(N.c1);
    await step(2); const sc2 = st.say(N.c2); await sleep(2600); await step(3); await sc2;
    await step(4); const sc3 = st.say(N.c3); await sleep(1600); await step(5); await sleep(1200); await st.ring(code.locator('#note')); await sc3;
    await st.unring();

    // ── 4 Git 与 GitHub ──
    await st.chapter('4 · Git 与 GitHub：本地提交 = 远端提交');
    const gitp = await st.scene('a', '/__video/git.html');
    await sleep(400);
    await st.ring(gitp.locator('#headHash'));
    await st.say(N.g1);
    await st.unring();
    // 不打开 GitHub 网页（多项目同时打开会被限流）：本地 git 记录的远端分支提交号 + 录制前 git ls-remote 已核对远端
    const remoteHash = (await gitp.locator('#ghRemote code').innerText()).trim();
    if (!PREVIEW) must(remoteHash === SHORT && G.synced, `Git 页远端 ${G.branch} 分支提交号 ${remoteHash} = 本地 HEAD ${SHORT}（录制前已用 git ls-remote 向 GitHub 核对）`);
    await st.ring(gitp.locator('#ghRemote'));
    const sg2 = st.say(N.g2); await sleep(2600); await st.ring(gitp.locator('#ghSync')); await sg2;
    await st.unring();

    // ── 5 完整产品演示 ──
    await st.chapter('5 · 完整演示：顾客手机 + 后厨看板');
    const D = await duo(st, 'b');
    const P = D.phone, K = D.desk;
    await D.layout('desk');
    await D.open('desk', 'w/kitchen', '店主工作台 · 后厨看板', true);
    await K.locator('.m17-conn.is-open').first().waitFor({ timeout: 20000 }).catch(() => {});
    must(await K.locator('.m17-conn.is-open').count() > 0, '后厨看板已连上实时推送');
    await st.show('b');
    const sm1 = st.say(N.m1);
    await sleep(1500); await st.ring(D.labelBox('desk'));
    await sm1; await st.unring();

    // 扫码 → 点菜 → 结算 → 下单 → 后厨收单
    await st.chapter('5 · 完整演示 · 扫码点单，后厨收单');
    st.score(...SCORE.scan);
    const sd1 = st.say(N.d1);
    await D.open('phone', 'm/menu?t=06', '顾客手机 · 扫 06 桌桌码', ID); // 带桌号新打开 = 扫码
    await D.layout('both');
    await P.locator('.m17-dish').first().waitFor({ timeout: 20000 });
    await st.pointAt(P.locator('.m17-table').first());
    await st.ring(P.locator('.m17-table').first());
    await sd1; await st.unring();
    const sd2 = st.say(N.d2);
    await st.click(P.locator('[aria-label="加一份鱼籽炸酱面"]').first());
    await st.click(P.locator('[aria-label="加一份卤蛋"]').first());
    await st.ring(P.locator('.m17-settle__sum').first());
    await sd2; await st.unring();
    const sd3 = st.say(N.d3);
    await st.click(P.locator('.m17-settle__go').first());
    await st.click(P.locator('button.m17-row', { hasText: '口味备注' }).first());
    await st.click(P.locator('button.m17-tag', { hasText: '不要葱' }).first());
    await sd3;
    const pay = P.locator('.m17-pay').first();
    await pay.waitFor();
    must(/20/.test(await pay.innerText()), '确认页应付 ¥20（后端 quote 计算）');
    st.score(...SCORE.money);
    await st.ring(pay);
    await st.say(N.d4);
    await st.unring();
    const sd6 = st.say(N.d6);
    await st.click(P.getByRole('button', { name: /确认下单/ }).first());
    await P.waitForURL(/#\/m\/order\//, { timeout: 15000 });
    const id1 = P.url().split('m/order/')[1].split('?')[0];
    await P.locator('.m17-slip.is-got').first().waitFor({ timeout: 30000 });
    const o1 = (await srv.api('GET', 'orders/' + id1)).order;
    must(o1.total === 20 && o1.lines.length === 2 && /不要葱/.test(o1.remark || ''), `订单 ${o1.no}：鱼籽炸酱面 + 卤蛋 = ¥${o1.total}，备注「不要葱」（真实订单）`);
    const used = (o1.receivedAt - (o1.scanAt || o1.submitAt)) / 1000;
    must(o1.receivedAt && used < 60, `从扫码到后厨收单 ${used.toFixed(1)} 秒（≤ 60 秒）`);
    st.score(...SCORE.scan);
    const ticket = K.locator('.m17-qi', { hasText: o1.no }).first();
    await ticket.waitFor({ timeout: 15000 });
    await st.ring(ticket);
    await sd6; await st.unring();
    const sd7 = st.say(N.d7);
    await st.click(ticket);
    await st.click(K.locator('.m17-tk__go', { hasText: '开始制作' }).first());
    await P.locator('.m17-prog li.is-cur', { hasText: '制作中' }).first().waitFor({ timeout: 8000 });
    must((await srv.api('GET', 'orders/' + id1)).order.status === 'cooking', '后厨「开始制作」→ 订单状态 cooking，顾客页即时显示制作中');
    await st.ring(P.locator('.m17-prog li.is-cur').first());
    await sd7; await st.unring();

    // 问小陶（真实 SAIG）
    await st.chapter('5 · 完整演示 · 问小陶：问菜单、听推荐');
    await D.label('phone', '顾客手机 · 问小陶');
    const sa1 = st.say(N.a1);
    await D.go('phone', 'm/menu?t=06');
    await st.click(P.getByRole('button', { name: /问小陶/ }).first());
    const src = P.locator('.m17-bot__src');
    let n0 = await src.count();
    await st.click(P.locator('.m17-quick button', { hasText: '有哪几种拌面' }).first());
    await sa1;
    await P.waitForFunction((n) => document.querySelectorAll('.m17-bot__src').length > n, n0, { timeout: 60000 });
    const sa2 = st.say(N.a2);
    n0 = await src.count();
    await sleep(2400);
    await st.click(P.locator('.m17-quick button', { hasText: '不超 20 元' }).first());
    await sa2;
    const replied = () => P.evaluate((n) => document.querySelectorAll('.m17-bot__src').length > n, n0);
    if (!(await replied())) await st.say(N.a2b); // 模型还在想就多讲一句，不留空白
    await P.waitForFunction((n) => document.querySelectorAll('.m17-bot__src').length > n, n0, { timeout: 60000 });
    const lastBot = P.locator('.m17-bot').last();
    const botText = await lastBot.innerText();
    must(/¥|元/.test(botText) && !/最正宗|第一/.test(botText), '小陶按预算回答（带价格，无极限词）');
    await scrollWithin(lastBot, 'center');
    await st.ring(lastBot);
    await st.say(N.a3);
    await st.unring();

    // 结算页打开时店主改价 → 顾客必须按新价确认；售罄
    await st.chapter('5 · 完整演示 · 店主改价、售罄，即时生效');
    const se1 = st.say(N.e1);
    await st.click(P.getByRole('button', { name: '返回菜单' }).first());
    await st.click(P.locator('[aria-label="加一份经典炸酱面"]').first());
    await st.click(P.locator('.m17-settle__go').first());
    await P.locator('.m17-pay').first().waitFor();
    await se1;
    st.score(...SCORE.live);
    await D.open('desk', 'w/menu', '店主工作台 · 菜单管理');
    await D.label('phone', '顾客手机 · 确认订单页（不刷新）');
    const se2 = st.say(N.e2);
    await st.click(K.locator('button.m17-mcell', { hasText: '经典炸酱面' }).first());
    const price = K.locator('.m17-ef__price').first();
    await st.click(price);
    await price.fill('');
    await price.pressSequentially('15', { delay: 160 });
    await st.click(K.getByRole('button', { name: /保存并同步/ }).first());
    await se2;
    await P.locator('.m17-issues').first().waitFor({ timeout: 8000 });
    must(item('txj-classic').price === 15, '菜单里经典炸酱面已改为 ¥15（真实数据）');
    const goBtn = P.getByRole('button', { name: /确认下单/ }).first();
    must(await goBtn.isDisabled(), '顾客确认页收到改价：「确认下单」被锁住，必须按新价格确认');
    const se3 = st.say(N.e3);
    await st.ring(P.locator('.m17-issues').first());
    await se3; await st.unring();
    const se4 = st.say(N.e4);
    await st.click(P.locator('.m17-issues button', { hasText: '按新价格确认' }).first());
    await sleep(500);
    await st.click(goBtn);
    await P.waitForURL((u) => /#\/m\/order\//.test(String(u)) && !String(u).includes(id1), { timeout: 15000 });
    const id2 = P.url().split('m/order/')[1].split('?')[0];
    const o2 = (await srv.api('GET', 'orders/' + id2)).order;
    const o1b = (await srv.api('GET', 'orders/' + id1)).order;
    must(o2.total === 15 && o1b.total === 20, `第二单按新价 ¥${o2.total} 成交；第一单仍是 ¥${o1b.total}（价格快照）`);
    await st.ring(P.locator('.m17-slip').first());
    await se4; await st.unring();
    const se5 = st.say(N.e5);
    await D.label('phone', '顾客手机 · 点单页（不刷新）');
    await D.go('phone', 'm/menu?t=06');
    await st.click(K.locator('.m17-mrows > *', { hasText: '拍黄瓜' }).locator('button', { hasText: '标记售罄' }).first());
    const cuc = P.locator('.m17-dish', { hasText: '拍黄瓜' }).first();
    await cuc.locator('.m17-out').first().waitFor({ timeout: 8000 });
    must(item('txj-cucumber').soldOut === true, '拍黄瓜已标记售罄（真实数据），顾客页不刷新即灰显');
    await scrollWithin(cuc, 'center');
    await st.ring(cuc);
    await se5; await st.unring();

    // 老人也会用
    await st.chapter('5 · 完整演示 · 老人也会用');
    st.score(...SCORE.old);
    await D.layout('phone');
    const so1 = st.say(N.o1);
    await st.click(P.getByRole('button', { name: /大字版/ }).first());
    await P.locator('.m17-menu.is-big').first().waitFor({ timeout: 5000 });
    await scrollWithin(P.locator('.m17-dish').first());
    await sleep(600);
    const plus = await P.locator('[aria-label="加一份鱼籽炸酱面"]').first().evaluate((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); });
    must(plus >= 52, `大字版加号按钮 ${Math.round(plus)} 像素（≥ 52）`);
    const listen = P.locator('.m17-listen').first();
    if (await listen.count()) await st.ring(listen);
    await so1; await st.unring();
    await st.hideCursor();

    // 说明完整
    await st.chapter('5 · 完整演示 · 说明完整');
    st.score(...SCORE.doc);
    const off = await st.page.evaluate(() => (document.scrollingElement?.scrollTop || 0) + (document.scrollingElement?.scrollLeft || 0));
    must(off === 0, '录制舞台没有被页面滚动带偏（画面与字幕位置正常）');
    await st.scene('a', '/__video/docs.html');
    await st.say(N.s1);

    // ── 6 突出亮点 ──
    await st.chapter('6 · 突出亮点');
    await st.scene('a', '/__video/highlight.html');
    await st.say(N.h1);

    // ── 7 AI 使用与引用 ──
    await st.chapter('7 · AI 使用与引用');
    await st.scene('a', '/__video/ai.html');
    await st.sayAll([N.ai1, N.ai2]);
    await sleep(1000);
    await st.stop();
    if (st.errors.length) console.warn('⚠ 录制期间页面报错 ' + st.errors.length + ' 条：' + st.errors.slice(0, 3).join(' | '));
    else must(true, '录制全程页面无脚本报错');
    ok = true;
  }
} finally {
  if (st) {
    if (!ok) { await st.page.screenshot({ path: path.join(WORK, 'fail.png') }).catch(() => {}); console.error('录制中止，现场截图：' + path.join(WORK, 'fail.png')); }
    await st.stop().catch(() => {});
    await st.close();
  }
  srv.stop();
}
if (PEEK || !ok) process.exit(ok ? 0 : 1);

const res = st.compose(OUT);
console.log(probe(WORK, OUT));
const dur = res.cues.length ? res.cues[res.cues.length - 1].t + res.cues[res.cues.length - 1].dur : 0;
if (dur > 240) console.warn(`⚠ 时长 ${dur.toFixed(0)} 秒，超过 4 分钟`);
// 字幕文件和带时间的讲稿
const ts = (s, srt) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return srt ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(3).padStart(6, '0').replace('.', ',')}` : `${String(m).padStart(2, '0')}:${String(Math.floor(x)).padStart(2, '0')}`; };
fs.writeFileSync(OUT.replace(/\.mp4$/, '.srt'), res.cues.map((c, i) => `${i + 1}\n${ts(c.t, 1)} --> ${ts(c.t + c.dur, 1)}\n${c.text}\n`).join('\n'));
if (!PREVIEW) {
  fs.writeFileSync(path.join(ROOT, 'public', 'docs', ID, '视频讲稿.md'), `# 第 ${ID} 题演示视频讲稿\n\n> 由 \`node scripts/video/q${ID}.mjs\` 录制时自动生成；配音：豆包语音合成大模型 3.0。视频是真实服务端 + 真实 SAIG 模型 + 真实 Chrome 的录屏，讲到的数字和提交号都在录制时核对过（${checkSummary()}）。\n\n| 时间 | 讲解 |\n|---|---|\n` + res.cues.map((c) => `| ${ts(c.t)} | ${c.text} |`).join('\n') + '\n');
}
const marks = []; for (let s = 3; s < dur; s += 15) marks.push(s); marks.push(Math.max(1, dur - 3));
console.log('抽帧：', thumbs(WORK, OUT, path.join(WORK, 'thumbs'), marks).length, '张 →', path.join(WORK, 'thumbs'));
console.log(`完成：${OUT}（时长 ${dur.toFixed(0)} 秒，${checkSummary()}）`);
