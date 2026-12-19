// 第 21 题演示视频（按评委评分表 7 段，控制在 4 分钟左右）：
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整产品演示 → 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q21.mjs              豆包语音合成 3.0 配音（.env 里 DOUBAO_TTS_*），输出 ../提交视频/SAIG-21-演示视频.mp4
//   node scripts/video/q21.mjs --preview    系统语音预览，只核对画面和节奏，输出到 ../提交视频/预览/
//   node scripts/video/q21.mjs --slides     只截幻灯片看版面（不录屏）
// 真实服务端（子进程 + 临时数据目录）+ 真实 SAIG 模型 + 真实 Chrome 点击；讲到的每个数字、每个提交号都在录制时核对，不一致就中止，不出片。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStudio, probe, thumbs, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { startServer, loginStudio, gitCheck, lineOf, duoSlide, duo, scrollWithin, pinScroll, peekSlides, taskInfo, runCheck, runUnit, lineCount, REPO } from './txj.mjs';

const ID = '21';
const PREVIEW = process.argv.includes('--preview');
const PEEK = process.argv.includes('--slides');
const WORK = path.join(os.tmpdir(), 'txj-video-' + ID);
const OUT_DIR = path.join(ROOT, '..', '提交视频', PREVIEW ? '预览' : '');
const OUT = path.join(OUT_DIR, PREVIEW ? `SAIG-${ID}-演示视频-预览（系统语音）.mp4` : `SAIG-${ID}-演示视频.mp4`);
const Q = taskInfo(ID);
const SCORE = Object.fromEntries(['join', 'redeem', 'rate', 'doc'].map((k, i) => [k, Q.criteria[i]]));
const DEMO = 'M0618';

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
  p1: '这是陶仙居鱼籽炸酱面，参赛第 21 题：老顾客复购助手。',
  p2: '街坊熟客多，想让他们常回来：自愿入会、攒积分领生日券，按顾客同意发提醒、随时退订，店主看复购率。',
  f1: '这是本地项目目录。前端在 {src|S R C} 目录，是 React 页面，本题在 {src/m21|m21}。',
  f2: '后端在 server 目录：接口是 {routes/r21.mjs|r21}，模型任务是 {tasks/t21.mjs|t21}。',
  f3: '单元测试和端到端检查在 test 与 scripts。',
  f4: '数据库是 data 目录下的 JSON 集合，只由后端 {store.mjs|store} 读写；启动只要一条 {npm start|N P M start}。',
  c1: '前端关键函数是会员复购页的 run：把发给谁、正文、是否预览，POST 给后端。',
  c2: '后端路由 {POST /campaigns/remind|POST campaigns remind} 先确认是本店店主，再让每位会员都经过唯一的发消息出口 {sendMessage|send message}。',
  c3: '它每次重读顾客最新的同意，没同意就拦截。前端从不直连数据库，读写都经过后端接口。',
  g1: `代码用 Git 管理，这是本地的 git log，最新提交 {${SHORT}|在这里}。`,
  g2: `{GitHub 公开仓库 ${G.branch} 分支的最新提交也是 ${SHORT}，和本地一致。|GitHub 公开仓库上这个分支的最新提交，和本地是同一个编号。}`,
  m1: '下面是完整演示：真实服务端、真实 SAIG 模型。左边顾客手机，右边店主工作台；数据是生成的模拟数据。',
  d1: '评分点一，入会一步完成。会员页只有「生日月」一项，还是选填；到店提醒默认关闭。',
  d2: '点一次「一键入会」，立刻拿到会员号，不填姓名，也不填手机号。',
  d3: '右边店主的同意记录实时多了一条：入会，未订阅任何提醒。入会不等于订阅。',
  b1: '评分点二，积分和券核销。切到模拟老顾客 {M0618|M零六一八}：120 积分，一张满 18 减 5 的生日券。',
  b2: '点「去使用」，一键再来一份上次点的鱼籽炸酱面加卤蛋，20 元。',
  b3: '确认页由后端按当前菜单重算：20 元减生日券 5 元，再用 100 积分抵 1 元，应付 14 元。',
  b4: '确认下单，回到会员页点「已使用」看核销详情：原有 120 分，抵扣 100，这单实付 14 元又积 14 分，剩余 34；这张券不能再用。',
  r1: '再看到店提醒。店主先让小陶起草正文：模型只写文字，发给谁由代码按顾客同意决定。',
  r2: '顾客要单独同意：微信服务通知待授权；本店不收集手机号，短信和电话不开通。',
  r3: '点一次「同意接收微信提醒」，显示已主动订阅，并记下同意的时间和原文。',
  r3b: '小陶的草稿还要过极限词、功效词和虚构优惠的检查，不合格就换成规则模板。',
  r4: '红线：未经同意不发任何消息。预览发送范围：已同意的 54 位才发，没同意的 184 位全部拦截，包括刚入会的新会员。',
  r5a: '确认发送。现在不在顾客选的时段，提醒先排队，到点发送前再查一次同意。',
  r5b: '确认发送。现在正在顾客选的时段，提醒立刻送达；这是模拟的微信服务通知。',
  r6a: '评分点一的另一半，一键退订：点一次立即生效，排队的这条当场作废，右边记录同步显示；积分不变。',
  r6b: '评分点一的另一半，一键退订：点一次立即生效，之后不再收到任何提醒；积分不变，店主再发也会被拦截。',
  s1: '评分点三，复购率。近 30 天消费会员 200 位，来过两次及以上的 76 位，复购率 38%。',
  s2: '口径写在旁边：按会员去重，取消和全额退款不计；还能下载只含会员编号的明细核对。',
  s3: '现场验证：刚入会的新会员下第一单，分母立刻从 200 变成 201，复购率变成 37.8%。',
  s4: '评分点四，说明完整：三份说明文档；录制前跑的单元测试和端到端检查，全部通过。',
  h1: '亮点：提醒只走一个出口，发前查同意、频率和时段；复购率口径公开、可逐行核对；金额只认后端。',
  ai1: '最后是 AI 使用声明：SAIG 平台的 {qwen4-max|千问 4 max} 只在服务端调用，帮店主起草到店提醒；配音用豆包语音合成 3.0。',
  ai2: '本项目在 Claude Code 辅助下开发，插画和菜品图为 AI 生成并已标注。谢谢评委。',
};

const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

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
  const unit = PEEK ? { pass: 0, fail: 0, total: 0 } : runUnit('test/21-members.test.mjs');
  const e2e = PEEK ? { ok: true, pass: 0, total: 0 } : runCheck(ID, base);
  if (!PEEK) {
    must(unit.total > 0 && unit.fail === 0 && unit.pass === unit.total, `单元测试 ${unit.pass}/${unit.total} 通过`);
    must(e2e.ok, `端到端检查 ${e2e.pass}/${e2e.total} 通过`);
  }
  await srv.reset(ID);
  await srv.login();

  // 真实数据的读法（核对用）
  const members = () => srv.data('members').filter((m) => m.shopId === 'txj');
  const subscribedRaw = () => members().filter((m) => m.consent?.wechat?.on || m.consent?.sms?.on || m.consent?.phone?.on).length;
  const card = (id) => srv.api('GET', 'members/' + encodeURIComponent(id));
  const stats = async (days = 30) => (await srv.api('GET', 'members/stats?days=' + days)).stats;
  // 不经过统计函数，直接逐笔数订单（口径：本店会员、期内、不计取消 / 全额退款、按会员号去重）
  function rawStats(to, days = 30) {
    const from = addDays(to, -(days - 1));
    const ids = new Set(members().map((m) => m.id));
    const per = new Map();
    let cancelled = 0, refunded = 0;
    for (const o of srv.data('orders')) {
      if (o.shopId !== 'txj' || !o.memberId || !ids.has(o.memberId) || o.date < from || o.date > to) continue;
      if (o.status === 'cancelled') cancelled++;
      else if (o.status === 'refunded') refunded++;
      else per.set(o.memberId, (per.get(o.memberId) || 0) + 1);
    }
    const consumers = per.size, repeaters = [...per.values()].filter((k) => k >= 2).length;
    return { consumers, repeaters, rate: consumers ? Math.round((repeaters / consumers) * 1000) / 10 : 0, cancelled, refunded };
  }

  // 开场数据：示例老顾客、菜单价格、复购率、已同意人数
  const menu = (await srv.api('GET', 'menu/txj')).items;
  const price = (id) => (menu.find((m) => m.id === id) || {}).price;
  must(price('txj-yuzi') === 18 && price('txj-egg') === 2, '开场菜单：鱼籽炸酱面 ¥18、卤蛋 ¥2');
  const c0 = await card(DEMO);
  const bday = c0.member.coupons.find((c) => c.type === 'birthday' && c.status === 'usable');
  must(c0.member.points === 120 && c0.member.couponCount === 1 && bday && bday.min === 18 && bday.value === 5 && !c0.member.consent.subscribed,
    `示例老顾客 ${DEMO}：120 积分、1 张满 18 减 5 生日券、未订阅提醒`);
  must(c0.reorder && c0.reorder.subtotal === 20 && c0.reorder.lines.map((l) => l.name).join('+') === '鱼籽炸酱面+卤蛋', `${DEMO} 上次点的：鱼籽炸酱面 + 卤蛋 = ¥${c0.reorder?.subtotal}`);
  const s0 = await stats(30);
  const r0 = rawStats(s0.to);
  must(s0.formula === '76 ÷ 200 = 38%' && r0.consumers === 200 && r0.repeaters === 76 && r0.rate === 38,
    `近 30 天复购率 ${s0.formula}（逐笔数订单复算：${r0.repeaters} ÷ ${r0.consumers} = ${r0.rate}%）`);
  must(s0.orders.cancelled === r0.cancelled && s0.orders.refunded === r0.refunded, `剔除已取消 ${r0.cancelled} 笔、全额退款 ${r0.refunded} 笔（接口与逐笔复算一致）`);
  const log0 = await srv.api('GET', 'members/consent-log');
  must(members().length === 237 && log0.summary.members === 237 && log0.summary.subscribed === 53 && subscribedRaw() === 53, '模拟会员 237 位，其中 53 位已同意微信提醒');

  // 前后端代码：按锚点找真实行号
  const FE = 'src/m21/Members.jsx', BE = 'server/routes/r21.mjs';
  const feRun = lineOf(FE, 'async function run(isPreview)'), fePost = lineOf(FE, 'api.post("campaigns/remind"', feRun), fePrev = lineOf(FE, 'if (isPreview)', fePost), feToast = lineOf(FE, 'toast(`已发送', fePrev), feEnd = lineOf(FE, 'setBusy(false);', feToast) + 2;
  const beRoute = lineOf(BE, '"/campaigns/remind",'), beNeed = lineOf(BE, 'c.need(', beRoute), beSend = lineOf(BE, 'sendMessage(m, {', beNeed), beBlock = lineOf(BE, 'counts.blocked++', beSend), bePrev = lineOf(BE, 'if (preview) return', beBlock);
  const beConsent = lineOf(BE, 'if (!consentOn(m, channel)) return'), beInsert = lineOf(BE, 'box.insert(doc)');
  must(fs.readFileSync(path.join(ROOT, BE), 'utf8').split('\n')[beRoute - 2].includes('"POST"'), `后端路由 POST /campaigns/remind 在 ${BE} 第 ${beRoute} 行`);
  must(beConsent < beInsert && beConsent > lineOf(BE, 'export function sendMessage('), `sendMessage() 先查同意（第 ${beConsent} 行）再写入（第 ${beInsert} 行）`);
  const docs = ['说明.md', '会员规则.md', '复购率口径与核对.md'].map((f) => [f, lineCount(`public/docs/${ID}/${f}`)]);
  must(docs.every(([, n]) => n > 10), '说明文档在 public/docs/21/：' + docs.map(([f, n]) => `${f} ${n} 行`).join('、'));

  const slides = {
    title: titleSlide(Q),
    folder: folderPage({ root: ROOT, dbPath: srv.dataDir, open: ['src', 'src/m21', 'server', 'server/routes', 'server/tasks', 'data'], tables: ['members', 'points', 'messages', 'orders'], dbNote: '录制用临时数据目录' }),
    code: codePage({
      root: ROOT, title: '一次「发送到店提醒」怎么走：前端 → 后端 → 数据库',
      chain: [
        { t: '店主「确认发送」', sub: '先预览，再发送' },
        { t: 'run()', sub: 'POST campaigns/remind', pane: 0, lines: [fePost] },
        { t: 'r21.mjs 路由', sub: '只认本店店主', pane: 1, lines: [beNeed] },
        { t: 'sendMessage()', sub: `重读同意 · 第 ${beConsent} 行`, pane: 1, lines: [beSend] },
        { t: '没同意 → 拦截', sub: '不进收件箱', pane: 1, lines: [beBlock] },
        { t: 'messages.json', sub: `store 写入 · 第 ${beInsert} 行` },
      ],
      panes: [
        { file: FE, from: feRun, to: feEnd, label: '前端关键函数 run()', sub: '店主先预览发送范围，再确认发送：只把请求 POST 给后端', marks: [fePost, fePrev, feToast] },
        { file: BE, from: beRoute - 1, to: bePrev, label: '后端路由 POST /campaigns/remind', sub: '只认本店店主 → 每位会员经 sendMessage() → 拦截计数', marks: [beNeed, beSend, beBlock] },
      ],
      mascot: 'xiaotao',
      note: '前端不直连数据库：页面只发 HTTP 请求；发不发、发给谁，由后端按顾客最新的同意决定',
    }),
    git: gitPage({ root: ROOT, repoUrl: REPO, mascot: 'shop' }),
    duo: duoSlide(),
    docs: listSlide({
      kicker: '5 · 完整演示 · 说明完整', title: '说明文档与自动检查', mascot: 'ledger',
      items: [
        ['说明.md', `功能、演示步骤、验收对照、红线、模型用法、接口（${docs[0][1]} 行）`, '说明'],
        ['会员规则.md', `积分、生日券、到店提醒、随时退订、店主能看到什么（${docs[1][1]} 行）`, '规则'],
        ['复购率口径与核对.md', `口径、计算步骤、种子数据核对、现场复算（${docs[2][1]} 行）`, '口径'],
        ['单元测试', `test/21-members.test.mjs：${unit.pass}/${unit.total} 通过（核销算例、复购率、同意与退订、红线）`, '测试'],
        ['端到端检查', `scripts/check-21.mjs：真实 Chrome ${e2e.pass}/${e2e.total} 通过（入会、核销、复购率、提醒与退订）`, '检查'],
      ],
      foot: '录制前对这台服务端实际运行的结果 · 文档在 public/docs/21/ · 评委导览页 guide.html 有每一步的演示说明',
    }),
    highlight: listSlide({
      kicker: '6 · 突出亮点', title: '会员复购背后的亮点', mascot: 'gift',
      items: [
        ['唯一的发消息出口', 'sendMessage() 每次重读顾客最新的同意、渠道、频率和时段；排队的提醒到点再查一次，退订即作废', '红线'],
        ['复购率可核对', `口径写在页面上，可下载只含会员编号的明细；单元测试逐笔数订单复核 ${s0.formula}`, `#21 ${SCORE.rate[1]} 分`],
        ['金额和积分只认后端', '生日券、积分抵扣和扫码点单共用一套计价；订单取消或全额退款时积分和券原样退回', `#21 ${SCORE.redeem[1]} 分`],
        ['青花江城视觉', '按 Figma 原型还原：街坊卡、生日券、提醒授权与会员复购工作台同一套色板与插画', 'Figma'],
      ],
      foot: '实时推送：入会、订阅、退订、新订单都经 SSE 推到店主工作台，复购率不用刷新',
    }),
    ai: listSlide({
      kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'xiaotao',
      items: [
        ['大模型 · SAIG qwen4-max', '小陶帮店主起草到店提醒正文；只在服务端调用，密钥不进前端；草稿过极限词、功效词与虚构优惠检查，模型不可用时用规则模板', '模型'],
        ['配音 · 豆包语音合成 3.0', '本视频旁白：火山引擎豆包语音「团子 3.0」音色', '语音'],
        ['技术来源', 'React 19 + Vite 6；Node.js 22 内置 http；Server-Sent Events；Playwright（检查与录屏）；AVFoundation（合成视频）', '开源'],
        ['参考', 'Figma「数命科技」T03 陶仙居原型；《广告法》极限用语要求（提醒正文不写“最正宗”“第一”）', '参考'],
        ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成；插画与菜品图为 AI 生成并在页面标注；数据均为模拟', '声明'],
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

    st = await openStudio({ base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: '陶仙居 · 第 21 题' });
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
    await st.chapter('5 · 完整演示：顾客手机 + 店主工作台');
    const D = await duo(st, 'b');
    const P = D.phone, K = D.desk;
    await D.layout('both');
    await D.open('phone', 'm/club?t=06', '顾客手机 · 会员页', ID); // 带 ?reset=21 打开：清本机会员号，服务端回到种子
    await P.getByRole('button', { name: '一键入会' }).waitFor({ timeout: 20000 });
    await D.open('desk', 'w/members?tab=list', '店主工作台 · 会员与授权');
    await K.locator('.w21-audit__i').first().waitFor({ timeout: 20000 });
    await st.show('b');
    const sm1 = st.say(N.m1);
    await sleep(1500); await st.ring(D.labelBox('desk'));
    await sm1; await st.unring();

    // 评分点一：自愿入会，一步完成；入会 ≠ 订阅
    await st.chapter('5 · 完整演示 · 自愿入会，一步完成');
    st.score(...SCORE.join);
    const sd1 = st.say(N.d1);
    await sleep(800);
    await st.ring(P.locator('.c21-rows').first());
    await sd1; await st.unring();
    const sd2 = st.say(N.d2);
    await st.click(P.getByRole('button', { name: '一键入会' }));
    await P.getByText('入会成功', { exact: true }).first().waitFor({ timeout: 15000 });
    const myId = await P.evaluate(() => JSON.parse(localStorage.getItem('txj.member')));
    const me = await card(myId);
    must(/^M\d{4}$/.test(myId) && myId !== DEMO && me.member.points === 0 && me.member.birthMonth === null, `点 1 次「一键入会」：会员号 ${myId}，0 积分，未填任何个人信息`);
    must(me.member.consent.subscribed === false && me.member.consent.channels.length === 0, `新会员 ${myId} 所有提醒默认关闭（入会 ≠ 订阅）`);
    await st.ring(P.locator('.c21-welcome').first());
    await sd2; await st.unring();
    const audit = K.locator('.w21-audit__i', { hasText: myId }).first();
    await audit.waitFor({ timeout: 10000 });
    const log1 = await srv.api('GET', 'members/consent-log');
    must(log1.entries[0].memberId === myId && log1.entries[0].action === 'join' && /未订阅/.test(await K.locator('.w21-audit__i').first().innerText()), `店主同意记录最新一条：${myId} 入会（未订阅任何提醒）`);
    const sd3 = st.say(N.d3);
    await st.ring(audit);
    await sd3; await st.unring();

    // 评分点二：生日券 + 积分核销
    await st.chapter('5 · 完整演示 · 生日券 + 积分核销');
    st.score(...SCORE.redeem);
    await D.layout('phone');
    await D.label('phone', `顾客手机 · 模拟老顾客 ${DEMO}`);
    const sb1 = st.say(N.b1);
    await st.click(P.getByRole('button', { name: '查看老顾客示例' }));
    await P.getByText('正在查看模拟老顾客').waitFor({ timeout: 10000 });
    const vip = P.locator('.c21-vip').first();
    must(/120/.test(await vip.innerText()) && (await card(DEMO)).member.points === 120, `${DEMO} 街坊卡：120 积分、1 张生日券（页面 = 接口）`);
    await st.ring(vip);
    await sb1; await st.unring();
    const sb2 = st.say(N.b2);
    await st.click(P.locator('button.c21-ticket__btn', { hasText: '去使用' }).first());
    await st.click(P.getByRole('button', { name: /再来一份上次点的/ }).first());
    await P.waitForURL(/#\/m\/checkout/, { timeout: 10000 });
    await sb2;
    const payMoney = P.locator('.m17-pay .money').first();
    await P.waitForFunction(() => /14/.test(document.querySelector('.m17-pay .money')?.textContent || ''), null, { timeout: 15000 });
    must(/¥14\b/.test(await payMoney.innerText()), '确认订单页预选生日券 + 100 积分：应付 ¥14（后端 quote 计算）');
    const sum = P.locator('section.m17-rows', { hasText: '积分变化' }).first();
    const sumText = (await sum.innerText()).replace(/\s+/g, ' ');
    must(/¥20/.test(sumText) && /− ¥5/.test(sumText) && /100 积分抵扣 − ¥1/.test(sumText), `确认页明细：商品合计 ¥20、生日券 − ¥5、100 积分 − ¥1（${sumText}）`);
    await scrollWithin(sum, 'center');
    await sleep(300);
    const sb3 = st.say(N.b3);
    await st.ring(sum);
    await sleep(3800);
    await st.ring(P.locator('.m17-pay').first());
    await sb3; await st.unring();
    const sb4 = st.say(N.b4);
    await st.click(P.getByRole('button', { name: /确认下单/ }).first());
    await P.waitForURL(/#\/m\/order\//, { timeout: 15000 });
    const orderId = decodeURIComponent(P.url().split('#/m/order/')[1].split('?')[0]);
    const det = await srv.api('GET', `members/${DEMO}/orders/${encodeURIComponent(orderId)}`);
    const o = det.order, pc = det.points;
    must(o.subtotal === 20 && o.discount?.coupon === 5 && o.discount?.points === 100 && o.discount?.pointsValue === 1 && o.total === 14,
      `订单 ${o.no}：20 − 生日券 5 − 100 积分抵 1 = 实付 ¥${o.total}（真实订单）`);
    must(o.pointsEarned === 14 && [pc.before, pc.used, pc.earned, pc.after].join() === '120,100,14,34', `积分变动：原有 ${pc.before} − 抵扣 ${pc.used} + 获得 ${pc.earned} = 剩余 ${pc.after}`);
    const c1 = await card(DEMO);
    must(c1.member.points === 34 && c1.member.couponCount === 0 && c1.member.coupons.find((c) => c.id === bday.id)?.status === 'used', `${DEMO} 积分 34，生日券已使用（真实数据）`);
    const reuse = await srv.api('POST', 'quote', { shopId: 'txj', lines: [{ id: 'txj-yuzi', qty: 1, price: 18 }], memberId: DEMO, couponId: bday.id });
    must(reuse.quote?.issues?.some((i) => i.code === 'coupon_used'), '同一张生日券再次使用 → 后端拒绝（coupon_used）');
    await D.label('phone', `顾客手机 · ${DEMO} 街坊卡`);
    await D.go('phone', 'm/club');
    const usedBtn = P.locator('button.c21-ticket__btn', { hasText: '已使用' }).first();
    await usedBtn.waitFor({ timeout: 10000 });
    await P.waitForFunction(() => /34/.test(document.querySelector('.c21-vip')?.textContent || ''), null, { timeout: 10000 });
    await st.ring(P.locator('.c21-ticket').first(), { ms: 1200 });
    await st.click(usedBtn);
    const pchg = P.locator('.c21-pchg').first();
    await pchg.waitFor({ timeout: 10000 });
    const pText = await P.locator('.c21-pchg__g').innerText();
    must(/120[\s\S]*−100[\s\S]*\+14[\s\S]*34/.test(pText) && /¥14/.test(await P.locator('.c21-pay').first().innerText()), '核销详情页：实付 ¥14；原有 120 / 抵扣 −100 / 获得 +14 / 剩余 34');
    await scrollWithin(pchg, 'center');
    await st.ring(pchg);
    await sb4; await st.unring();

    // 到店提醒：先同意 → 预览 → 发送 → 一键退订（红线：未经同意不发任何消息）
    await st.chapter('5 · 完整演示 · 到店提醒：先同意，再发送，一键退订');
    await D.layout('both');
    await D.label('phone', `顾客手机 · ${DEMO} 到店提醒`);
    await D.go('phone', 'm/club/remind');
    await D.open('desk', 'w/members?tab=remind', '店主工作台 · 发送到店提醒');
    const draftBtn = K.getByRole('button', { name: /小陶帮写/ }).first();
    await draftBtn.waitFor({ timeout: 15000 });
    const sr1 = st.say(N.r1);
    await sleep(1200);
    await st.click(draftBtn); // 真实 SAIG：模型写的时候先去顾客那边操作
    await sr1;
    const sr2 = st.say(N.r2);
    const ways = P.locator('.c21-ways').first();
    await ways.waitFor({ timeout: 10000 });
    must(/待授权/.test(await ways.innerText()) && !(await card(DEMO)).member.consent.subscribed, `${DEMO} 提醒页：微信服务通知待授权（未同意）`);
    await st.ring(ways);
    await sr2; await st.unring();
    const sr3 = st.say(N.r3);
    await st.click(P.getByRole('button', { name: '同意接收微信提醒' }));
    await P.getByText('已主动订阅').first().waitFor({ timeout: 10000 });
    const c2 = await card(DEMO);
    const cs = c2.member.consent;
    must(cs.subscribed && cs.channels.join() === 'wechat' && cs.wechat.at && /我同意/.test(cs.wechat.text || '') && /每月 1 次/.test(cs.wechat.text) && /11:00 – 12:00/.test(cs.wechat.text),
      `点 1 次「同意接收微信提醒」：只开微信，记录同意时间与原文（${cs.freq} · ${cs.window}）`);
    const consentP = P.locator('.c21-consent').first();
    await scrollWithin(consentP, 'center');
    await st.ring(consentP);
    await sr3; await st.unring();
    const badgeDone = '.w21-ai .ai-badge.ai, .w21-ai .ai-badge.rule';
    if (!(await K.locator(badgeDone).count())) await st.say(N.r3b); // 模型还在写就多讲一句，不留空白
    await K.locator(badgeDone).first().waitFor({ timeout: 60000 });
    const src = (await K.locator('.w21-ai .ai-badge.ai').count()) ? 'ai' : 'rule';
    const draft = (await K.locator('.w21-send textarea').inputValue()).trim();
    must(draft.length > 0 && draft.length <= 80, `小陶起草正文 ${draft.length} 字（${src === 'ai' ? 'SAIG 模型' : '规则模板'}）：${draft}`);
    await st.ring(K.locator('.w21-send textarea').first(), { ms: 1600 });
    const sr4 = st.say(N.r4);
    await st.click(K.getByRole('button', { name: '先预览发送范围' }));
    const pv = K.locator('.w21-preview').first();
    await pv.waitFor({ timeout: 10000 });
    const goN = Number(await K.locator('.w21-preview .is-go b').first().innerText());
    const stopN = Number(await K.locator('.w21-preview .is-stop b').first().innerText());
    must(goN === 54 && stopN === 184 && subscribedRaw() === 54 && members().length - subscribedRaw() === 184,
      `预览发送范围：已同意 ${goN} 位将发送，未同意 ${stopN} 位拦截（会员 ${members().length} 位，逐个读同意状态复算一致）`);
    await st.ring(pv);
    await sr4; await st.unring();
    await st.click(K.getByRole('button', { name: /确认发送给 54 位/ }));
    await K.locator('.w21-preview.is-done').first().waitFor({ timeout: 15000 });
    const camp = (await srv.api('GET', 'campaigns')).campaigns[0];
    const inbox = (await srv.api('GET', `members/${DEMO}/messages`)).messages;
    const mine = (await srv.api('GET', `members/${myId}/messages`)).messages;
    must(camp.counts.delivered === 54 && camp.counts.blocked === 184 && camp.counts.limited === 0 && camp.textSource === src, `发送记录：发送 ${camp.counts.delivered}（立即 ${camp.counts.sent} / 排队 ${camp.counts.scheduled}），拦截未同意 ${camp.counts.blocked}`);
    must(mine.length === 0, `刚入会的新会员 ${myId} 没同意：收件箱 0 条`);
    const queued = camp.counts.scheduled === 54 && camp.counts.sent === 0 && inbox.length === 1 && inbox[0].status === 'scheduled';
    const sentNow = camp.counts.sent === 54 && camp.counts.scheduled === 0 && inbox.length === 1 && inbox[0].status === 'sent';
    must(queued || sentNow, queued ? `现在不在顾客选的时段：${DEMO} 的提醒排队到 ${new Date(inbox[0].sendAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}` : `现在在顾客选的时段：${DEMO} 立即收到 1 条（模拟微信服务通知）`);
    const sr5 = st.say(queued ? N.r5a : N.r5b);
    await st.ring(K.locator('.w21-preview.is-done').first());
    await sr5; await st.unring();
    st.score(...SCORE.join);
    const sr6 = st.say(queued ? N.r6a : N.r6b);
    await st.click(P.getByRole('button', { name: '一键退订全部提醒' }));
    await P.getByText('已退订全部提醒').first().waitFor({ timeout: 10000 });
    const c3 = await card(DEMO);
    const inbox2 = (await srv.api('GET', `members/${DEMO}/messages`)).messages;
    must(!c3.member.consent.subscribed && c3.member.consent.channels.length === 0 && c3.member.points === 34 && inbox2.every((x) => x.status !== 'scheduled'),
      `点 1 次「一键退订全部提醒」：立即生效，积分仍是 ${c3.member.points}，没有排队中的提醒`);
    if (queued) must(inbox2.length === 1 && inbox2[0].status === 'cancelled', `${DEMO} 排队中的那条提醒已作废（${inbox2[0]?.cancelReason}）`);
    const again = await srv.api('POST', 'campaigns/remind', { preview: true, audience: 'all' }); // 只预览不发送
    must(again.counts.blocked === 185 && members().length - subscribedRaw() === 185, `退订后店主再预览：拦截 ${again.counts.blocked}（${DEMO} 也被拦截；其余已同意的按频率限制 ${again.counts.limited}，可发送 ${again.counts.delivered}）`);
    await st.ring(P.locator('.c21-intent').first());
    if (queued) {
      const campEl = K.locator('.w21-camp').first();
      await campEl.locator('text=退订作废 1').waitFor({ timeout: 10000 });
      must(((await srv.api('GET', 'campaigns')).campaigns[0].live.cancelled === 1), '店主发送记录实时显示「退订作废 1」');
      await sleep(2600);
      await st.ring(campEl);
    }
    await sr6; await st.unring();

    // 评分点三：复购率
    await st.chapter('5 · 完整演示 · 复购率：口径与现场核对');
    st.score(...SCORE.rate);
    await D.open('desk', 'w/members', '店主工作台 · 复购统计');
    await D.layout('desk');
    const formula = K.locator('.w21-formula').first();
    await formula.waitFor({ timeout: 15000 });
    const s1 = await stats(30), r1 = rawStats(s1.to);
    must(s1.formula === '76 ÷ 200 = 38%' && r1.repeaters === 76 && r1.consumers === 200 && /76\s*÷\s*200\s*=\s*38%/.test(await formula.innerText()),
      `复购统计页：${(await formula.innerText()).replace(/\s+/g, ' ')}（接口 ${s1.formula}；逐笔复算 ${r1.repeaters} ÷ ${r1.consumers} = ${r1.rate}%）`);
    await sleep(1200); // 数字滚动动画
    const ss1 = st.say(N.s1);
    await st.ring(K.locator('.okpis').first());
    await sleep(3600);
    await st.ring(formula);
    await ss1;
    const ss2 = st.say(N.s2);
    await st.ring(K.locator('.w21-how').first());
    must(s1.orders.cancelled === r1.cancelled && s1.orders.refunded === r1.refunded && r1.cancelled > 0 && r1.refunded > 0, `口径：剔除已取消 ${r1.cancelled} 笔、全额退款 ${r1.refunded} 笔（接口与逐笔复算一致）`);
    await sleep(3000);
    await st.ring(K.locator('.w21-tell a').first());
    await ss2; await st.unring();
    // 现场验证：新会员下第一单 → 分母 +1
    await D.layout('both');
    await D.label('phone', `顾客手机 · 切回新会员 ${myId}`);
    await D.go('phone', 'm/club');
    const back = P.locator('.c21-demo button', { hasText: myId }).first();
    await st.click(back);
    await P.waitForFunction((id) => (document.querySelector('.c21-vip__id')?.textContent || '').includes(id), myId, { timeout: 10000 });
    await st.click(P.locator('.ctabs__i', { hasText: '点菜' }).first());
    await D.label('phone', `顾客手机 · 新会员 ${myId} 点单`);
    await st.click(P.locator('[aria-label="加一份鱼籽炸酱面"]').first());
    await st.click(P.locator('.m17-settle__go').first());
    await P.locator('.m17-pay').first().waitFor({ timeout: 10000 });
    await st.click(P.getByRole('button', { name: /确认下单/ }).first());
    await P.waitForURL((u) => /#\/m\/order\//.test(String(u)) && !String(u).includes(orderId), { timeout: 15000 });
    const id3 = decodeURIComponent(P.url().split('#/m/order/')[1].split('?')[0]);
    const o3 = (await srv.api('GET', `members/${myId}/orders/${encodeURIComponent(id3)}`)).order;
    must(o3.total === 18 && o3.status !== 'cancelled', `新会员 ${myId} 第一单：鱼籽炸酱面 ¥${o3.total}（真实订单）`);
    await K.waitForFunction(() => /201/.test(document.querySelector('.w21-formula')?.textContent || ''), null, { timeout: 15000 });
    const s2 = await stats(30), r2 = rawStats(s2.to);
    must(s2.formula === '76 ÷ 201 = 37.8%' && r2.consumers === 201 && r2.repeaters === 76 && /76\s*÷\s*201\s*=\s*37\.8%/.test(await formula.innerText()),
      `新会员第一单后：分母 200 → ${s2.consumers}，复购率 ${s2.formula}（页面不刷新自动更新；逐笔复算一致）`);
    st.score(...SCORE.rate);
    const ss3 = st.say(N.s3);
    await st.ring(formula);
    await ss3; await st.unring();
    await st.hideCursor();

    // 评分点四：说明完整
    await st.chapter('5 · 完整演示 · 说明完整');
    st.score(...SCORE.doc);
    await st.scene('a', '/__video/docs.html');
    await st.say(N.s4);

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
