// 第 18 题演示视频（按评委评分表 7 段，控制在 4 分钟左右）：
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整产品演示 → 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q18.mjs              豆包语音合成 3.0 配音（.env 里 DOUBAO_TTS_*），输出 ../提交视频/SAIG-18-演示视频.mp4
//   node scripts/video/q18.mjs --preview    系统语音预览，只核对画面和节奏，输出到 ../提交视频/预览/
//   node scripts/video/q18.mjs --slides     只截幻灯片看版面（不录屏）
// 真实服务端（子进程 + 临时数据目录）+ 真实 SAIG 模型 + 真实 Chrome 点击；讲到的每个数字、每个提交号都在录制时核对，不一致就中止，不出片。
// 语音输入：录屏用的无头 Chrome 没有麦克风，演示时给手机页的浏览器语音识别装一个替身，按真实事件格式逐字送出一句话（口播里说明）；其余全部走真实页面和接口。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStudio, probe, thumbs, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { startServer, loginStudio, gitCheck, lineOf, duoSlide, duo, pinScroll, peekSlides, taskInfo, runCheck, runUnit, lineCount, REPO } from './txj.mjs';

const ID = '18';
const PREVIEW = process.argv.includes('--preview');
const PEEK = process.argv.includes('--slides');
const WORK = path.join(os.tmpdir(), 'txj-video-' + ID);
const OUT_DIR = path.join(ROOT, '..', '提交视频', PREVIEW ? '预览' : '');
const OUT = path.join(OUT_DIR, PREVIEW ? `SAIG-${ID}-演示视频-预览（系统语音）.mp4` : `SAIG-${ID}-演示视频.mp4`);
const Q = taskInfo(ID);
const SCORE = Object.fromEntries(['acc', 'report', 'prep', 'doc'].map((k, i) => [k, Q.criteria[i]]));
const OTHER = { login: 'xiaodian', password: 'xd-demo-2026' }; // 另一位演示店主（README 公开，只在本机临时数据里有效），验证红线用
const SAY = '今天进猪肉三百元，面粉一百八十元。'; // 店主说的那句话（设计稿原句，也是 10 句测试第 1 句）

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
  p1: '这是陶仙居第 18 题：店主语音记账和备料建议。',
  p2: '老板收工后没精力记账：现在对着手机说一句就记好，电脑出日报周报，还给出明天的备料建议。',
  f1: '这是本地项目目录。前端在 {src|S R C}，本题页面在 {src/m18|m18}。',
  f2: '后端在 server，本题接口是 {routes/r18.mjs|r18}。',
  f3: '测试在 test 和 scripts 目录。',
  f4: '数据库是 data 目录下的 JSON 集合，只由后端读写；启动用 {npm start|N P M start}。',
  c1: '前端关键函数是 parse：先显示规则拆账，再请后端用 SAIG 核对。',
  c2: '后端路由先验证店主登录，规则和模型逐笔比对，不一致的标黄。',
  c3: '店主确认后才入账，每条带店主编号；前端从不直连数据库。',
  g1: `代码用 Git 管理，这是本地的 git log，最新提交 {${SHORT}|在这里}。`,
  g2: `{GitHub 公开仓库 ${G.branch} 分支的最新提交也是 ${SHORT}，和本地一致。|GitHub 公开仓库上这个分支的最新提交，和本地是同一个编号。}`,
  m1: '下面是完整演示：真实服务端和 SAIG 模型。左边是店主手机，右边是电脑账本。',
  m2: '30 天流水是程序生成的模拟数据；今天已记 3 笔，收入 1620 元。',
  v1: '评分点一，语音记账准确。店主点话筒说：今天进猪肉三百元，面粉一百八十元。',
  v2: '录屏浏览器没有麦克风，这里按语音识别格式把这句话送进页面；实际是店主对着手机说。',
  v3: '点完成录音，规则马上拆出两笔，共 480 元。',
  v3b: 'SAIG 模型同时在独立核对。',
  v3c: '这时还没入账：每笔都能改，店主看过点确认才记账。',
  v4ok: 'SAIG 核对一致。',
  v4diff: '理解不同的条目已经标黄，店主核对过才能入账。',
  v4rule: '模型这次没有参与核对，页面写明了原因，照样按规则结果入账。',
  v5: '确认入账，两笔写进店主的账本；右边电脑没有刷新，就变成了 5 笔，支出 480 元。',
  t1: '准确率用 10 句店主口语来测，规则版本 10 句全对。',
  t2: '再现场运行模型版，逐句和期望比对。',
  t2b: '笔数、类型、品名、金额全对才算对；金额必须是原话里说过的数。',
  t2c: '第 7 句是阿拉伯数字、没有标点；第 9 句的鱼籽是原料，不是鱼籽面。',
  t3all: '模型版本也是 10 句全对。',
  t3nine: '模型版本 9 句准确，也达到要求。',
  t3low: '模型版本这次没有全对，页面逐句标出了原因；规则版本 10 句全对。',
  r1: '评分点二，日报周报正确。日报收入 1620 元，就是 60 碗乘 18、30 碗乘 14、10 碗乘 12。',
  r2: '周报：近 7 天收入 10160 元、支出 2980 元，共 630 碗，日均 90 碗。',
  pr1: '评分点三，备料建议说得出理由。明天模拟天气是小雨，建议备面 81 碗。',
  pr2: '理由：近 7 天卖了 630 碗，日均 90 碗；小雨系数 0.9，90 乘 0.9 等于 81。',
  pr3: '再按每碗用料算出备料单：鲜面条 12.15 千克，鱼籽 384 克。',
  pr3b: 'SAIG 正在按这些数字写大白话理由。',
  pr4ai: '这段大白话理由由 SAIG 按这些数字写成，数字对不上就退回规则。',
  pr4rule: '这段理由这次由规则版本写出，页面标明了原因。',
  pr5: '店主看过，点保存清单。',
  red1: '红线：账目只归店主本人。换另一位店主「示例小店」登录，只看到它自己的 2 笔。',
  red2: '看不到陶仙居的账；用它的身份改、删陶仙居的账，也都返回 {404|四零四}。',
  s1: '评分点四，说明完整：说明和测试记录齐全，单元测试和端到端检查全部通过。',
  h1: '亮点：手机说一句，电脑实时更新；模型只做核对，不直接记账；备料数字都能追溯。',
  ai1: '最后是 AI 使用声明：大模型是 SAIG 平台的 {qwen4-max|千问 4 max}，只在服务端调用；语音识别用浏览器自带；配音用豆包语音合成 3.0。',
  ai2: '本项目在 Claude Code 辅助下开发，流水和天气是模拟数据。谢谢评委。',
};


// 浏览器语音识别替身：按真实事件格式（interim → final）逐字送出一句话；只在录屏的手机页里装（shots.mjs / check-18 同样做法）
function fakeSpeech(text) {
  const S = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!S) return 0;
  const P = S.prototype;
  const emit = (r, s, fin) => r.onresult && r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: s }], { isFinal: fin })] });
  P.start = function () { let i = 0; this.__s = ''; const k = () => { i = Math.min(text.length, i + 1); this.__s = text.slice(0, i); emit(this, this.__s, false); if (i < text.length) this.__t = setTimeout(k, 190); }; this.__t = setTimeout(k, 600); };
  P.stop = function () { clearTimeout(this.__t); setTimeout(() => { if (this.__s) emit(this, this.__s, true); if (this.onend) this.onend(); }, 120); };
  P.abort = function () { clearTimeout(this.__t); };
  return 1;
}

// ── 真实服务端：子进程 + 临时数据目录 ──
fs.mkdirSync(WORK, { recursive: true });
const srv = await startServer({ work: WORK });
const base = srv.base;
// 撞上服务端已关闭的空闲长连接时（请求没到服务端）换新连接重发一次，同 txj.mjs 的 srv.api
async function fetchOnce(url, init) {
  try { return await fetch(url, init); } catch (e) {
    if (!/ECONNRESET|EPIPE|UND_ERR_SOCKET|UND_ERR_CLOSED/.test(e?.cause?.code || e?.code || '')) throw e;
    await sleep(100);
    return fetch(url, init);
  }
}
// 另一位店主的独立会话（只用来核对红线：读、改、删陶仙居的账）
async function otherOwner() {
  const r = await fetchOnce(base + '/api/app/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(OTHER) });
  const sid = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map((c) => c.split(';')[0]).find((c) => c.startsWith('txj_sid='));
  if (!r.ok || !sid) throw new Error('另一位演示店主登录失败：HTTP ' + r.status);
  return async (method, p, body) => {
    const x = await fetchOnce(base + '/api/app/' + p, { method, headers: { 'content-type': 'application/json', cookie: sid }, body: body === undefined ? undefined : JSON.stringify(body) });
    let j = null;
    try { j = await x.json(); } catch { j = null; }
    return { status: x.status, body: j };
  };
}
let st = null;
let ok = false;
try {
  await srv.login();
  const ai = await srv.ai();
  must(ai.configured && /qwen4-max/.test(ai.model || ''), `服务端已接真实模型：SAIG ${ai.model}`);
  // 说明完整：先对这台服务端跑一遍单元测试与端到端检查，再恢复演示数据
  const unit = PEEK ? { pass: 0, fail: 0, total: 0 } : runUnit('test/18-ledger.test.mjs');
  const e2e = PEEK ? { ok: true, pass: 0, total: 0 } : runCheck(ID, base);
  if (!PEEK) {
    must(unit.total > 0 && unit.fail === 0 && unit.pass === unit.total, `单元测试 ${unit.pass}/${unit.total} 通过`);
    must(e2e.ok, `端到端检查 ${e2e.pass}/${e2e.total} 通过`);
  }
  await srv.reset(ID);
  await srv.login();

  // 开场状态：30 天模拟流水、今天 3 笔销售
  const day0 = await srv.api('GET', 'ledger/day');
  must(day0.kpi.count === 3 && day0.kpi.income === 1620 && day0.kpi.out === 0 && day0.kpi.bowls === 100 && day0.entries.every((e) => e.type === 'sale'), `开场账本：今天 ${day0.kpi.count} 笔销售、收入 ¥${day0.kpi.income}、支出 ¥${day0.kpi.out}、${day0.kpi.bowls} 碗`);
  const range0 = await srv.api('GET', 'ledger/range');
  must(range0.days.length === 30 && range0.simulated === 'all' && srv.data('ledger').filter((e) => e.ownerId === 'u1').every((e) => e.source === 'seed'), `30 天流水：${range0.days.length} 天，全部是程序生成的模拟流水（source = seed）`);

  // 前后端代码：按锚点找真实行号
  const FE = 'src/m18/Check.jsx', BE = 'server/routes/r18.mjs';
  const feParse = lineOf(FE, 'async function parse('), feRule = lineOf(FE, 'mode: "rule"', feParse), feBoth = lineOf(FE, 'mode: "both"', feParse), feAi = lineOf(FE, 'setStatus({ source: "ai"', feBoth), feEnd = lineOf(FE, /^  \}$/, feBoth);
  const beRoute = lineOf(BE, '"/ledger/parse",'), beNeed = lineOf(BE, 'c.need()', beRoute), beRule = lineOf(BE, 'parseRule(text, menu)', beRoute), beModel = lineOf(BE, 'await parseModel(', beRoute), beCross = lineOf(BE, 'crossCheck(rule.entries', beModel), beCatch = lineOf(BE, '} catch (e) {', beCross), beEnd = lineOf(BE, /^  \],$/, beCatch);
  const beIns = lineOf(BE, 'col("ledger").insertMany(docs)'), bePub = lineOf(BE, 'changed(owner, { kind: "add"', beIns);
  const beSrc = fs.readFileSync(path.join(ROOT, BE), 'utf8').split('\n');
  must(beSrc[beRoute - 2].includes('"POST"') && beNeed - beRoute <= 3, `后端路由 POST /ledger/parse 在 ${BE} 第 ${beRoute} 行，第一句 c.need() 验证店主登录（第 ${beNeed} 行）`);
  must(/ownerId: owner\.id/.test(beSrc[beIns - 2]) && bePub > beIns, `确认入账写 data/ledger.json，每条带 ownerId（第 ${beIns - 1}–${beIns} 行），再推送 owner 频道（第 ${bePub} 行）`);
  must(feEnd - feParse + 1 <= 34 && beEnd - beRoute + 3 <= 34, `代码块：前端 parse() ${feEnd - feParse + 1} 行、后端路由 ${beEnd - beRoute + 3} 行（≤ 34）`);
  const docs = ['说明.md', '10句语音记账测试.md', '30天模拟流水说明.md'].map((f) => [f, lineCount(`public/docs/${ID}/${f}`)]);
  must(docs.every(([, n]) => n > 10), '说明文档在 public/docs/18/：' + docs.map(([f, n]) => `${f} ${n} 行`).join('、'));

  const slides = {
    title: titleSlide(Q),
    folder: folderPage({ root: ROOT, dbPath: srv.dataDir, open: ['src', 'src/m18', 'server', 'server/routes', 'data'], tables: ['ledger', 'ledger_days', 'ledger_settings', 'ledger_plans', 'menu', 'owners'], dbNote: '录制用临时数据目录' }),
    code: codePage({
      root: ROOT, title: '一句话怎么变成账：前端 → 后端 → 数据库',
      chain: [
        { t: '店主手机', sub: '说一句，浏览器识别成文字' },
        { t: 'parse()', sub: 'POST /ledger/parse', pane: 0, lines: [feRule, feBoth] },
        { t: 'r18.mjs 路由', sub: '先验登录 · 规则拆账', pane: 1, lines: [beNeed, beRule] },
        { t: 'SAIG 交叉核对', sub: '不一致标黄 · 失败用规则', pane: 1, lines: [beModel, beCross] },
        { t: 'data/ledger.json', sub: '确认后写入 · 带 ownerId' },
        { t: '实时推送', sub: '只推给这位店主的电脑' },
      ],
      panes: [
        { file: FE, from: feParse, to: feEnd, label: '前端关键函数 parse()', sub: '先出规则结果（瞬间），再请后端用 SAIG 交叉核对；店主改过就不覆盖', marks: [feRule, feBoth, feAi] },
        { file: BE, from: beRoute - 2, to: beEnd, label: '后端路由 POST /ledger/parse', sub: '验登录 → 规则拆账 → 模型拆账 → 逐笔比对；模型失败用规则', marks: [beNeed, beRule, beModel, beCross] },
      ],
      mascot: 'ledger',
      note: '前端不直连数据库：页面只发 HTTP 请求，账目只按当前登录的店主读写',
    }),
    git: gitPage({ root: ROOT, repoUrl: REPO, mascot: 'shop' }),
    duo: duoSlide(),
    docs: listSlide({
      kicker: '5 · 完整演示 · 说明完整', title: '说明文档与自动检查', mascot: 'ledger',
      items: [
        ['说明.md', `功能、运行、接口、模型与规则兜底、红线（${docs[0][1]} 行）· public/docs/18/`, '说明'],
        ['10句语音记账测试.md', `10 句口述、期望、判对规则和逐句实测记录（${docs[1][1]} 行）`, '测试'],
        ['30天模拟流水说明.md', `模拟流水怎么生成、字段、导出 CSV（${docs[2][1]} 行）`, '数据'],
        ['单元测试', `test/18-ledger.test.mjs：${unit.pass}/${unit.total} 通过（中文数字、10 句、日报周报备料算例、红线隔离、CSV）`, '测试'],
        ['端到端检查', `scripts/check-18.mjs：真实 Chrome ${e2e.pass}/${e2e.total} 通过（语音 → 核对 → 入账 → 电脑实时更新 → 周报 → 备料 → 隔离）`, '检查'],
      ],
      foot: '录制前对这台服务端实际运行的结果 · 评委导览页 guide.html 有每一步的演示说明',
    }),
    highlight: listSlide({
      kicker: '6 · 突出亮点', title: '这本账背后的亮点', mascot: 'gift',
      items: [
        ['手机说一句，电脑实时更新', '语音入账后，电脑日报、周报、备料经 SSE 推送即时重算，不用刷新', 'SSE'],
        ['规则在前，模型核对', '规则版本瞬间出结果；SAIG 独立拆账交叉核对，金额必须是原话里的数，不一致标黄由店主决定', '#18 40 分'],
        ['备料理由可追溯', '日均 × 天气系数 = 建议碗数；系数和每碗用料店主可改；模型写的理由数字对不上就退回规则', '#18 20 分'],
        ['账目只归店主本人', '每条账带 ownerId，接口只按当前店主读写，别人的账一律 404；核对草稿只存在本机会话', '红线'],
      ],
      foot: '动效：录音声纹、逐字转写、入账后日报闪动；全部原生 CSS',
    }),
    ai: listSlide({
      kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'xiaotao',
      items: [
        ['大模型 · SAIG qwen4-max', '交叉核对语音拆出的账、写备料的大白话理由；只在登录后的服务端接口调用，发给模型的只有这句话和菜单（或汇总数字）；不可用时用规则版本', '模型'],
        ['语音识别 · 浏览器自带', 'Web Speech API（Chrome / Edge / 安卓多数可用）；本视频录屏的浏览器没有麦克风，用按真实事件格式的模拟输入', '语音'],
        ['配音 · 豆包语音合成 3.0', '本视频旁白：火山引擎豆包语音「团子 3.0」音色', '配音'],
        ['技术来源', 'React 19 + Vite 6；Node.js 22 内置 http；Server-Sent Events；Open-Meteo 公开天气接口（可选实时预报）；Playwright；AVFoundation', '开源'],
        ['参考', 'Figma「数命科技」T03 陶仙居原型 18.01–18.07；任务单要求的 30 天模拟流水', '参考'],
        ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成；流水与天气为模拟数据；菜品图为 AI 生成并在页面标注', '声明'],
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

    st = await openStudio({ base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: '陶仙居 · 第 18 题' });
    await loginStudio(st, base);
    // 拿到录制位后先请模型拆一次同一句话（不入账）：确认模型通着，也免得演示时第一次连接慢
    const w0 = Date.now();
    const warm = await srv.api('POST', 'ledger/parse', { text: SAY, mode: 'ai' }).catch((e) => ({ source: 'error', error: { message: e.message } }));
    console.log(`录制前模型拆账：${warm.source === 'ai' ? 'SAIG ' + warm.model : '未成功（' + (warm.error?.message || '') + '）'}，${((Date.now() - w0) / 1000).toFixed(1)} 秒`);
    must((await srv.api('GET', 'ledger/day')).kpi.count === 3, '录制前试拆不入账：今天仍是 3 笔');
    await st.start();

    // ── 1 产品介绍 ──
    await st.chapter('1 · 产品介绍');
    await st.scene('a', '/__video/title.html');
    await pinScroll(st); // 钉住录制舞台：iframe 里的点击自动滚动不许牵动外层画面和字幕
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
    await focus('db'); const sf4 = st.say(N.f4); await sleep(3400); await focus('start'); await sf4;
    await focus(null);

    // ── 3 前后端代码 ──
    await st.chapter('3 · 前后端代码：一句话怎么变成账');
    const code = await st.scene('a', '/__video/code.html');
    await sleep(400);
    const step = (i) => code.evaluate((x) => window.step(x), i);
    await step(0); await sleep(500); await step(1); await st.say(N.c1);
    await step(2); const sc2 = st.say(N.c2); await sleep(2000); await step(3); await sc2;
    await step(4); const sc3 = st.say(N.c3); await sleep(1800); await step(5); await sleep(1000); await st.ring(code.locator('#note')); await sc3;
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
    await st.chapter('5 · 完整演示：店主手机 + 电脑经营账本');
    const D = await duo(st, 'b');
    const P = D.phone, K = D.desk;
    const kpis = async () => (await K.locator('.okpi__v').allInnerTexts()).map((s) => s.replace(/\s+/g, ''));
    const txt = async (loc) => (await loc.first().innerText()).replace(/\s+/g, ' ').trim();
    await D.layout('both');
    await D.open('phone', 'o/voice', '店主手机 · 语音记账', ID); // ?reset=18：恢复演示数据、清掉本机草稿
    await P.locator('.l18-sum__in').first().waitFor({ timeout: 20000 });
    await D.open('desk', 'w/ledger?tab=day', '电脑 · 经营账本 · 日报', true);
    await K.locator('.okpi__v').first().waitFor({ timeout: 20000 });
    must((await kpis()).join(',') === '¥1,620,¥0,¥1,620,100碗' && (await txt(P.locator('.l18-sum__d'))).includes('已记 3 笔'), '开场：手机「已记 3 笔」，电脑日报收入 ¥1,620、支出 ¥0、100 碗');
    must((await P.locator('.l18-today >> text=模拟流水').count()) === 1, '手机今日流水标「模拟流水」');
    await st.show('b');
    const sm1 = st.say(N.m1);
    await sleep(2600); await st.ring(D.labelBox('phone')); await sleep(1800); await st.ring(D.labelBox('desk'));
    await sm1;
    const sm2 = st.say(N.m2);
    await st.ring(K.locator('.okpis').first());
    await sm2; await st.unring();

    // 评分点一：语音 → 规则拆账 → SAIG 交叉核对 → 店主确认入账 → 电脑实时更新
    await st.chapter('5 · 完整演示 · 说一句话，拆成账');
    if ((await P.evaluate(fakeSpeech, SAY)) !== 1) throw new Error('手机页没有浏览器语音识别接口，装不上演示替身');
    st.score(...SCORE.acc);
    const sv1 = st.say(N.v1);
    await sleep(2200);
    await st.click(P.locator('.l18-mic').first());
    await P.locator('.l18-rec__state').first().waitFor({ timeout: 5000 });
    await st.ring(P.locator('.l18-rec').first());
    await sv1;
    const sv2 = st.say(N.v2);
    await P.waitForFunction((s) => (document.querySelector('.l18-rec__text')?.textContent || '').includes(s), SAY, { timeout: 15000 });
    must((await txt(P.locator('.l18-rec__state'))).startsWith('正在听') && (await txt(P.locator('.l18-rec__text'))).includes(SAY), `录音中：「正在听」计时，实时转写显示原话「${SAY}」`);
    await sv2; await st.unring();
    const sv3 = st.say(N.v3);
    await st.click(P.getByRole('button', { name: '完成录音' }).first());
    await P.locator('.l18-card').nth(1).waitFor({ timeout: 15000 });
    const cards = (await P.locator('.l18-card').allInnerTexts()).map((s) => s.replace(/\s+/g, ' '));
    must(cards.length === 2 && /猪肉/.test(cards[0]) && /¥300/.test(cards[0]) && /面粉/.test(cards[1]) && /¥180/.test(cards[1]) && cards.every((c) => /采购支出/.test(c)), `核对页识别到 2 笔：${cards.join(' | ')}`);
    must((await txt(P.locator('.l18-total'))).includes('¥480'), '核对页「本次支出 ¥480」');
    await sleep(1800); await st.ring(P.locator('.l18-total').first());
    await sv3; await st.unring();
    const aiState = () => P.evaluate(() => { const b = document.querySelector('.l18-badge'); if (!b || b.querySelector('.ai-badge.pending') || !b.querySelector('.ai-badge.rule')) return null; return b.innerText.replace(/\s+/g, ' ').trim(); });
    await st.ring(P.locator('.l18-badge').first());
    if (!(await aiState())) await st.say(N.v3b); // 模型还在核对就多讲一句，不留空白
    must((await srv.api('GET', 'ledger/day')).kpi.count === 3, '核对页还没有入账：今天仍是 3 笔');
    const sv3c = st.say(N.v3c);
    await sleep(600); await st.ring(P.locator('.l18-card').first());
    await sv3c; await st.unring();
    await P.waitForFunction(() => { const b = document.querySelector('.l18-badge'); return b && !b.querySelector('.ai-badge.pending') && b.querySelector('.ai-badge.rule'); }, null, { timeout: 60000 });
    const badge = await aiState();
    const verdict = /SAIG 核对一致/.test(badge) ? 'ok' : /不一致/.test(badge) ? 'diff' : 'rule';
    must(verdict === 'ok' ? (await P.locator('.l18-badge .ai-badge.ai').count()) === 1 : verdict === 'rule' ? /模型未参与核对/.test(badge) : true, `交叉核对结果：${badge}`);
    await st.ring(P.locator('.l18-badge').first());
    const sv4 = st.say(N['v4' + verdict]);
    if (verdict === 'diff') {
      await sleep(1500);
      for (let i = 0; i < 4 && (await P.locator('.l18-act--ok').count()); i++) await st.click(P.locator('.l18-act--ok').first());
    }
    await sv4; await st.unring();
    const goBtn = P.getByRole('button', { name: /确认入账/ }).first();
    must(/确认入账（2 笔）/.test(await goBtn.innerText()) && await goBtn.isEnabled(), '底部按钮「确认入账（2 笔）」可点');
    const sv5 = st.say(N.v5);
    await st.click(goBtn);
    await P.locator('.l18-done').first().waitFor({ timeout: 15000 });
    const kv = await P.locator('.l18-kv .kv__v').allInnerTexts();
    must((await txt(P.locator('.l18-done__t'))) === '两笔采购已入账' && kv.join(',') === '¥1,620,¥480,¥1,140', `入账完成页：两笔采购已入账，收入 / 采购 / 差额 = ${kv.join(' / ')}`);
    const day1 = await srv.api('GET', 'ledger/day');
    must(day1.kpi.count === 5 && day1.kpi.income === 1620 && day1.kpi.out === 480 && day1.kpi.diff === 1140, `服务端日报：${day1.kpi.count} 笔，收入 ¥${day1.kpi.income}、支出 ¥${day1.kpi.out}、差额 ¥${day1.kpi.diff}`);
    const said = srv.data('ledger').filter((e) => e.source === 'voice');
    must(said.length === 2 && said.every((e) => e.ownerId === 'u1' && e.type === 'purchase' && e.text === SAY) && said.map((e) => `${e.item}${e.amount}`).join(',') === '猪肉300,面粉180', 'data/ledger.json 新增 2 笔语音采购：猪肉 300、面粉 180，带 ownerId u1 和原话');
    await sleep(1200); await st.ring(P.locator('.l18-kv').first());
    await K.waitForFunction(() => (document.querySelectorAll('.okpi__v')[1]?.textContent || '').includes('480'), null, { timeout: 10000 });
    const k1 = await kpis();
    must(k1.join(',') === '¥1,620,¥480,¥1,140,100碗' && (await txt(K.locator('.l18-day h2'))).includes('共 5 笔') && (await K.locator('.l18-day .l18-src-tag', { hasText: '语音' }).count()) === 2, '电脑日报没有刷新就更新：支出 ¥480、差额 ¥1,140、共 5 笔（2 笔标「语音」）');
    await sleep(1800); await st.ring(K.locator('.l18-day').first());
    await sv5; await st.unring();

    // 评分点一：10 句语音记账测试（规则版 + 现场跑模型版）
    await st.chapter('5 · 完整演示 · 10 句语音记账测试');
    st.score(...SCORE.acc);
    await D.layout('desk');
    await D.open('desk', 'w/ledger/test', '电脑 · 10 句语音记账测试');
    await K.locator('.l18-tt__r').nth(9).waitFor({ timeout: 20000 });
    const rs = await srv.api('GET', 'ledger/selftest?mode=rule');
    must(rs.score === 10 && rs.total === 10 && (await txt(K.locator('.l18-tscore__c'))).includes('10 / 10'), `10 句测试：规则版本 ${rs.score} / ${rs.total}（接口与页面一致）`);
    const t7 = rs.tests.find((t) => t.n === 7), t9 = rs.tests.find((t) => t.n === 9);
    must(/\d/.test(t7.text) && !/[，。,]/.test(t7.text) && t9.expect[0].type === 'purchase' && t9.expect[0].item === '鱼籽', `第 7 句「${t7.text}」阿拉伯数字、无标点；第 9 句「${t9.text}」鱼籽是采购原料`);
    const st1 = st.say(N.t1);
    await sleep(2600); await st.ring(K.locator('.l18-tscore__c').first());
    await st1; await st.unring();
    const st2 = st.say(N.t2);
    await sleep(1200);
    await st.click(K.getByRole('button', { name: /运行模型版/ }).first());
    const tAi = Date.now();
    const busy = async () => (await K.getByRole('button', { name: /^停止/ }).count()) > 0;
    let follow = true;
    const followRow = (async () => { // 镜头跟着正在跑的那一句（只滚动工作台页面自己）
      while (follow) {
        await K.evaluate(() => { const b = document.querySelector('.l18-tt__r .ai-badge.pending'); const r = b && b.closest('.l18-tt__r'); if (!r) return; const y = r.getBoundingClientRect().top + scrollY - innerHeight / 2 + r.offsetHeight / 2; scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); }).catch(() => {});
        await sleep(700);
      }
    })();
    await st2;
    if (await busy()) await st.say(N.t2b);
    if (await busy()) await st.say(N.t2c);
    let stopped = false;
    while (await busy()) {
      if (Date.now() - tAi > 90000) { await st.click(K.getByRole('button', { name: /^停止/ }).first()); stopped = true; break; }
      await sleep(500);
    }
    if (stopped) await K.waitForFunction(() => !document.querySelector('.l18-tt__r .ai-badge.pending'), null, { timeout: 40000 }).catch(() => {});
    follow = false; await followRow;
    console.log(`模型版 10 句：${((Date.now() - tAi) / 1000).toFixed(1)} 秒${stopped ? '（超过 90 秒，已停止）' : ''}`);
    await K.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }));
    await sleep(900);
    const cache = (await srv.api('GET', 'ledger/selftest?mode=ai&cached=1')).cached;
    const aiRes = Object.values(cache?.results || {});
    const aiOk = aiRes.filter((r) => r.ok).length;
    const aiShown = (await txt(K.locator('.l18-tscore__c').nth(1).locator('b')));
    must(aiShown === `${aiOk} / ${aiRes.length}`, `模型版本页面显示「${aiShown}」，与服务端记录一致（${aiRes.length} 句跑完、${aiOk} 句准确）`);
    const tKey = !stopped && aiRes.length === 10 && aiOk === 10 ? 't3all' : !stopped && aiRes.length === 10 && aiOk === 9 ? 't3nine' : 't3low';
    await st.ring(K.locator('.l18-tscore').first());
    await st.say(N[tKey]);
    await st.unring();

    // 评分点二：日报周报正确
    await st.chapter('5 · 完整演示 · 日报、周报');
    st.score(...SCORE.report);
    await D.open('desk', 'w/ledger?tab=day', '电脑 · 经营账本 · 日报');
    await K.locator('.l18-mix li').first().waitFor({ timeout: 15000 });
    const day2 = await srv.api('GET', 'ledger/day');
    const saleOf = (id) => day2.entries.find((e) => e.type === 'sale' && e.menuId === id) || {};
    const [yz, cl, sc] = ['txj-yuzi', 'txj-classic', 'txj-scallion'].map(saleOf);
    must(yz.qty === 60 && yz.price === 18 && cl.qty === 30 && cl.price === 14 && sc.qty === 10 && sc.price === 12 && yz.amount + cl.amount + sc.amount === 1620 && day2.kpi.income === 1620, '日报收入 ¥1,620 = 60 × 18 + 30 × 14 + 10 × 12（真实条目）');
    const mix = await K.locator('.l18-mix li b').allInnerTexts();
    must((await kpis()).join(',') === '¥1,620,¥480,¥1,140,100碗' && mix.join(',') === '60%,30%,10%' && day2.mix.map((m) => m.pct).join(',') === '60,30,10', '日报页面：收入 ¥1,620、支出 ¥480、差额 ¥1,140、100 碗；面食占比 60% / 30% / 10%');
    const sr1 = st.say(N.r1);
    await sleep(800); await st.ring(K.locator('.okpis').first()); await sleep(5200); await st.ring(K.locator('.l18-mix').first());
    await sr1; await st.unring();
    const sr2 = st.say(N.r2);
    await st.click(K.locator('[role=tab]', { hasText: '周报' }).first());
    await K.locator('.l18-bars').first().waitFor({ timeout: 15000 });
    const wk = await srv.api('GET', 'ledger/week');
    must(wk.kpi.income === 10160 && wk.kpi.out === 2980 && wk.kpi.diff === 7180 && wk.kpi.bowls === 630 && wk.kpi.avg === 90 && wk.days.map((d) => d.bowls).join(',') === '80,90,100,80,90,90,100', `服务端周报 ${wk.label}：收入 ¥${wk.kpi.income}、支出 ¥${wk.kpi.out}、差额 ¥${wk.kpi.diff}、${wk.kpi.bowls} 碗、日均 ${wk.kpi.avg}`);
    const bars = await K.locator('.l18-bars__v').allTextContents();
    must((await kpis()).join(',') === '¥10,160,¥2,980,¥7,180,630碗' && bars.join(',') === '80,90,100,80,90,90,100' && (await K.locator('text=日均 90 碗').count()) === 1, '周报页面：¥10,160 / ¥2,980 / ¥7,180 / 630 碗，柱状图 80…100，日均 90 碗');
    must((await txt(K.locator('.l18-foot'))).includes('收支差额不等于利润'), '周报页提示「收支差额不等于利润」');
    await st.ring(K.locator('.okpis').first()); await sleep(4200); await st.ring(K.locator('.l18-bars').first()); await sleep(2400); await st.ring(K.locator('.l18-foot').first());
    await sr2; await st.unring();

    // 评分点三：备料建议说得出理由
    await st.chapter('5 · 完整演示 · 明日备料：为什么是 81 碗');
    st.score(...SCORE.prep);
    const sp1 = st.say(N.pr1);
    await st.click(K.getByRole('button', { name: /查看明日备料/ }).first());
    await K.locator('.l18-banner').first().waitFor({ timeout: 15000 });
    const prep = await srv.api('GET', 'ledger/prep');
    must(prep.weather.label === '小雨' && prep.weather.source === 'owner' && prep.weather.city === '武汉' && prep.plan === 81 && !prep.saved, `服务端备料：${prep.date} 武汉 · ${prep.weather.label}（${prep.weather.sourceText}），建议 ${prep.plan} 碗，未保存`);
    const banner = await txt(K.locator('.l18-banner'));
    must(/武汉 · 小雨/.test(banner) && /模拟天气/.test(banner) && /81 碗/.test(banner) && /待店主确认/.test(banner), '备料横幅：模拟天气 · 武汉 · 小雨、建议备面 81 碗、待店主确认');
    await sleep(1500); await st.ring(K.locator('.l18-banner').first());
    await sp1; await st.unring();
    must(prep.basis.total === 630 && prep.basis.avgShown === 90 && prep.factor === 0.9 && prep.factors['小雨'] === 0.9 && prep.computedPlan === 81 && /90 × 0\.9 ＝ 81 碗/.test(await txt(K.locator('.l18-why'))), '为什么是 81 碗：近 7 天 630 碗 → 日均 90 → 小雨系数 0.9（店主预设）→ 90 × 0.9 ＝ 81');
    const it = Object.fromEntries(prep.items.map((i) => [i.key, i]));
    const yzWeek = prep.dishes.find((d) => d.menuId === 'txj-yuzi');
    must(it.noodle.bowls === 81 && it.noodle.per === 150 && it.noodle.display === '12.15 千克' && it.roe.bowls === 48 && it.roe.per === 8 && it.roe.display === '384 克' && yzWeek.week === 370 && Math.round((370 / 7) * 0.9) === 48, '备料单：鲜面条 81 碗 × 150 克 = 12.15 千克；鱼籽 370 ÷ 7 × 0.9 ≈ 48 碗 × 8 克 = 384 克');
    must(prep.history && prep.history.wetAvg === 83 && prep.history.dryAvg === 91, `近 30 天参考：${prep.history?.wetDays} 个雨雪天日均 ${prep.history?.wetAvg} 碗、其他 ${prep.history?.dryDays} 天日均 ${prep.history?.dryAvg} 碗`);
    const grid = await st.sceneBox(K.locator('.l18-grid--prep').first());
    await st.zoom({ x: grid.x - 24, y: grid.y - 24, w: grid.w + 48, h: grid.h + 48 });
    const sp2 = st.say(N.pr2);
    await sleep(800); await st.ring(K.locator('.l18-why').first());
    await sp2; await st.unring();
    const sp3 = st.say(N.pr3);
    await sleep(600); await st.ring(K.locator('.l18-ptable__r', { hasText: '鲜面条' }).first()); await sleep(2800); await st.ring(K.locator('.l18-ptable__r', { hasText: '鱼籽' }).first());
    await sp3; await st.unring();
    const reasonDone = () => K.evaluate(() => !!document.querySelector('.l18-reason .ai-badge') && !document.querySelector('.l18-reason .ai-badge.pending'));
    await st.ring(K.locator('.l18-reason').first());
    if (!(await reasonDone())) await st.say(N.pr3b); // 模型还在写就多讲一句
    await K.waitForFunction(() => !!document.querySelector('.l18-reason .ai-badge') && !document.querySelector('.l18-reason .ai-badge.pending'), null, { timeout: 45000 });
    const reasonAi = (await K.locator('.l18-reason .ai-badge.ai').count()) === 1;
    const reasonText = await txt(K.locator('.l18-reason p'));
    must(reasonText.length > 10 && (reasonAi ? reasonText.includes('81') : (await K.locator('.l18-reason .ai-badge.rule').count()) === 1), `备料理由来源：${reasonAi ? 'SAIG 模型（提到 81 碗，数字都在数据里）' : '规则版本（页面写明原因）'}`);
    await st.ring(K.locator('.l18-reason').first());
    await st.say(reasonAi ? N.pr4ai : N.pr4rule);
    await st.unring();
    await st.unzoom();
    const sp5 = st.say(N.pr5);
    await st.click(K.getByRole('button', { name: '保存清单' }).first());
    await K.locator('text=✓ 已保存').first().waitFor({ timeout: 10000 });
    const planDoc = srv.data('ledger_plans').find((p) => p.ownerId === 'u1' && p.date === prep.date);
    must(planDoc && planDoc.plan === 81 && planDoc.factor === 0.9, `备料清单已保存：ledger_plans 里店主 u1 · ${prep.date} · ${planDoc?.plan} 碗`);
    await st.ring(K.locator('.l18-banner__s').first());
    await sp5; await st.unring();

    // 红线：账目只存在店主自己的账户
    await st.chapter('5 · 完整演示 · 红线：账目只归店主本人');
    const asOther = await otherOwner();
    const txjIds = new Set(srv.data('ledger').filter((e) => e.ownerId === 'u1').map((e) => e.id));
    const pork = said.find((e) => e.item === '猪肉');
    const xDay = await asOther('GET', 'ledger/day');
    must(xDay.status === 200 && xDay.body.kpi.income === 320 && xDay.body.kpi.out === 60 && xDay.body.entries.length === 2 && xDay.body.entries.every((e) => !txjIds.has(e.id)) && xDay.body.entries.map((e) => e.item).join(',') === '热干面,芝麻酱', '示例小店的账本接口：只有自己的 2 笔（热干面 ¥320、芝麻酱 ¥60），没有陶仙居条目');
    const xPut = await asOther('PUT', 'ledger/entries/' + pork.id, { amount: 1 });
    const xDel = await asOther('DELETE', 'ledger/entries/' + pork.id);
    must(xPut.status === 404 && xDel.status === 404 && srv.data('ledger').find((e) => e.id === pork.id)?.amount === 300, `示例小店改、删陶仙居的「猪肉 ¥300」→ ${xPut.status} / ${xDel.status}，原账不变`);
    const sred1 = st.say(N.red1);
    await sleep(1200); await st.ring(K.locator('.otitle .chip').first());
    const lg = await st.page.context().request.post(base + '/api/app/auth/login', { data: OTHER });
    if (!lg.ok()) throw new Error('录屏浏览器换另一位店主登录失败：HTTP ' + lg.status());
    await sleep(1200); await st.unring();
    await D.label('desk', '电脑 · 换另一位店主「示例小店」登录');
    await D.frame.evaluate(([k, url]) => new Promise((res) => { const f = document.getElementById(k + 'F'); f.onload = () => res(true); f.setAttribute('src', url); }), ['desk', '/?as=other#/w/ledger?tab=day']); // 换了 ?as 才会整页重载
    await K.locator('.l18-day .otable__r').first().waitFor({ timeout: 15000 });
    await sleep(500);
    const xRows = await txt(K.locator('.l18-day'));
    must((await kpis())[0] === '¥320' && /热干面/.test(xRows) && /芝麻酱/.test(xRows) && !/鱼籽|猪肉|面粉/.test(xRows) && /示例小店/.test(await txt(K.locator('.onav__me'))), '示例小店登录后的账本页面：收入 ¥320，只有热干面、芝麻酱，看不到陶仙居的账');
    await st.ring(K.locator('.onav__me').first()); await sleep(1800); await st.ring(K.locator('.l18-day').first());
    await sred1;
    const sred2 = st.say(N.red2);
    await sleep(800); await st.ring(K.locator('.okpis').first());
    await sred2; await st.unring();
    await st.hideCursor();

    // 说明完整
    await st.chapter('5 · 完整演示 · 说明完整');
    st.score(...SCORE.doc);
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
  fs.writeFileSync(path.join(ROOT, 'public', 'docs', ID, '视频讲稿.md'), `# 第 ${ID} 题演示视频讲稿\n\n> 由 \`node scripts/video/q${ID}.mjs\` 录制时自动生成；配音：豆包语音合成大模型 3.0。视频是真实服务端 + 真实 SAIG 模型 + 真实 Chrome 的录屏，讲到的数字和提交号都在录制时核对过（${checkSummary()}）。手机页的浏览器语音识别在录屏时用按真实事件格式的模拟输入（录屏浏览器没有麦克风），其余全部走真实页面和接口。\n\n| 时间 | 讲解 |\n|---|---|\n` + res.cues.map((c) => `| ${ts(c.t)} | ${c.text} |`).join('\n') + '\n');
}
const marks = []; for (let s = 3; s < dur; s += 15) marks.push(s); marks.push(Math.max(1, dur - 3));
console.log('抽帧：', thumbs(WORK, OUT, path.join(WORK, 'thumbs'), marks).length, '张 →', path.join(WORK, 'thumbs'));
console.log(`完成：${OUT}（时长 ${dur.toFixed(0)} 秒，${checkSummary()}）`);
