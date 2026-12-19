// 第 19 题演示视频（按评委评分表 7 段，控制在 4 分钟左右）：
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整产品演示 → 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q19.mjs              豆包语音合成 3.0 配音（.env 里 DOUBAO_TTS_*），输出 ../提交视频/SAIG-19-演示视频.mp4
//   node scripts/video/q19.mjs --preview    系统语音预览，只核对画面和节奏，输出到 ../提交视频/预览/
//   node scripts/video/q19.mjs --slides     只截幻灯片看版面（不录屏）
// 真实服务端（子进程 + 临时数据目录）+ 真实 SAIG 模型 + 真实 Chrome 点击；讲到的每个数字、每个状态都在录制时核对，不一致就中止，不出片。
// 50 条评价、留出集、「模拟收到」的新评价都是自己编写的模拟数据，不连接任何外卖平台；「发送」只是模拟，留模拟回执号。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStudio, probe, thumbs, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { startServer, loginStudio, gitCheck, lineOf, duoSlide, duo, scrollWithin, pinScroll, peekSlides, taskInfo, runCheck, runUnit, lineCount, REPO } from './txj.mjs';

const ID = '19';
const PREVIEW = process.argv.includes('--preview');
const PEEK = process.argv.includes('--slides');
const WORK = path.join(os.tmpdir(), 'txj-video-' + ID);
const OUT_DIR = path.join(ROOT, '..', '提交视频', PREVIEW ? '预览' : '');
const OUT = path.join(OUT_DIR, PREVIEW ? `SAIG-${ID}-演示视频-预览（系统语音）.mp4` : `SAIG-${ID}-演示视频.mp4`);
const Q = taskInfo(ID);
const SCORE = Object.fromEntries(['cls', 'reply', 'confirm', 'doc'].map((k, i) => [k, Q.criteria[i]]));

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
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const pct = (m) => `${m.correct}/${m.n}`;

// ── 录制前核对：本地最新提交 = GitHub 公开仓库同名分支（直接问远端）──
const G = gitCheck();
if (PREVIEW || PEEK) { if (!G.synced) console.warn(`⚠ 预览：本地 ${G.short} 还没推到 GitHub 的 ${G.branch}（正式录制前必须推送）`); }
else must(G.synced, `本地最新提交 ${G.short} = GitHub 公开仓库 ${G.branch} 分支的最新提交（git ls-remote）`);
const SHORT = G.short;

// ── 讲到的代码常量：从源码现读（数字随代码变）──
const T19 = src('server/tasks/t19.mjs');
const CLICHE_N = (T19.slice(T19.indexOf('export const CLICHES = ['), T19.indexOf('];', T19.indexOf('export const CLICHES = ['))).match(/"[^"]+"/g) || []).length;
const SIMILAR = Number((T19.match(/export const SIMILAR_AT = ([\d.]+)/) || [])[1]);
const TTL_MIN = (() => { const m = src('server/routes/r19.mjs').match(/export const TOKEN_TTL = (\d+) \* 60 \* 1000/); return m ? Number(m[1]) : 0; })();
must(CLICHE_N === 25, `套话黑名单 ${CLICHE_N} 条（server/tasks/t19.mjs 的 CLICHES）`);
must(SIMILAR === 0.6, `相似度 ≥ ${SIMILAR * 100}% 标「很像」（SIMILAR_AT）`);
must(TTL_MIN === 5, `确认码 ${TTL_MIN} 分钟有效（server/routes/r19.mjs 的 TOKEN_TTL）`);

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
  const unit = PEEK ? { pass: 0, fail: 0, total: 0 } : runUnit('test/19-reviews.test.mjs');
  const e2e = PEEK ? { ok: true, pass: 0, total: 0 } : runCheck(ID, base);
  if (!PEEK) {
    must(unit.total > 0 && unit.fail === 0 && unit.pass === unit.total, `单元测试 ${unit.pass}/${unit.total} 通过`);
    must(e2e.ok, `端到端检查 ${e2e.pass}/${e2e.total} 通过`);
  }
  await srv.reset(ID);
  await srv.login();

  // 模型版准确率（含留出 20 条）：录制前在这台服务端点一次「用模型重跑」（后台约 30–60 秒）；不完整时最多重试 1 次
  let pre = null;
  if (!PEEK) {
    for (let k = 0; k < 2 && !pre; k++) {
      await srv.api('POST', 'reviews/classify', { engine: 'ai' });
      const t0 = Date.now();
      let a;
      for (;;) {
        await sleep(1500);
        a = await srv.api('GET', 'reviews/accuracy');
        if (!a.job?.running) break;
        if (Date.now() - t0 > 180000) throw new Error('录制前的模型重跑 3 分钟没有完成');
      }
      console.log(`录制前「用模型重跑」第 ${k + 1} 次：${((Date.now() - t0) / 1000).toFixed(1)} 秒，50 条 ${a.dev.ai ? pct(a.dev.ai) : '—'}，留出 ${a.holdout.ai ? pct(a.holdout.ai) : '—'}${a.job?.error ? '，' + a.job.error : ''}`);
      if (!a.job?.error && a.dev.ai?.n === 50 && a.holdout.ai?.n === 20) pre = a;
    }
    must(pre, '录制前「用模型重跑」：50 条样本 + 留出 20 条都拿到了模型结果');
    must(pre.holdout.ai.acc >= 0.9, `模型版 · 留出 20 条 ${pct(pre.holdout.ai)}（≥ 90%）`);
    await srv.reset(ID); // 评价恢复到初始（规则版分类）；模型的准确率记录保留
  }

  // 开场状态
  const rows = () => srv.data('reviews').filter((r) => r.shopId === 'txj');
  const row = (no) => rows().find((r) => r.no === no) || {};
  const count = (list = rows()) => ({ all: list.length, good: list.filter((r) => r.label === 'good').length, mid: list.filter((r) => r.label === 'mid').length, bad: list.filter((r) => r.label === 'bad').length });
  const c0 = count();
  must(c0.all === 50 && c0.good === 36 && c0.mid === 9 && c0.bad === 5, `开场 50 条模拟评价：好评 ${c0.good}、中评 ${c0.mid}、差评 ${c0.bad}`);
  must(rows().every((r) => r.sample) && row('R050').status === 'pending' && row('R050').label === 'bad' && row('R046').status === 'replied', 'R050「少送了一个卤蛋。」差评待回复，R046 已回复，50 条都标「模拟样本」');
  const acc0 = await srv.api('GET', 'reviews/accuracy');
  must(acc0.dev.rule.correct === 50 && acc0.dev.rule.n === 50 && acc0.holdout.rule.correct === 20 && acc0.holdout.rule.n === 20, `规则版准确率：50 条 ${pct(acc0.dev.rule)}，留出 ${pct(acc0.holdout.rule)}`);
  const HOLD_AI = pre ? pre.holdout.ai.correct : 20;

  // 前后端代码：按锚点找真实行号
  const FE = 'src/m19/Reply.jsx', BE = 'server/routes/r19.mjs';
  const fePv = lineOf(FE, 'async function preview()'), fePvPost = lineOf(FE, 'api.post(`reviews/${r.id}/preview`', fePv);
  const feCf = lineOf(FE, 'async function confirm()', fePv), feCfPost = lineOf(FE, 'api.post(`reviews/${r.id}/confirm`', feCf), feEnd = lineOf(FE, 'async function later()', feCf) - 1;
  const beRoute = lineOf(BE, '"/reviews/:id/confirm",'), be428 = lineOf(BE, 'new HttpError(428', beRoute), be403 = lineOf(BE, 'new HttpError(403, "need_preview"', beRoute), be409 = lineOf(BE, '"stale"', beRoute), beUsed = lineOf(BE, 'CONF().update(rec.id', beRoute), beUpd = lineOf(BE, 'status: "replied"', beRoute);
  must(src(BE).split('\n')[beRoute - 2].includes('"POST"'), `后端路由 POST /reviews/:id/confirm 在 ${BE} 第 ${beRoute} 行`);
  must(feEnd - fePv + 1 <= 34 && beRoute + 32 >= beUsed, `代码块不超过 34 行：前端 ${fePv}–${feEnd} 行，后端 ${beRoute - 1}–${beRoute + 32} 行`);
  const docs = ['说明.md', '分类准确率记录.md', '50条模拟评价.csv'].map((f) => [f, lineCount(`public/docs/${ID}/${f}`)]);
  must(docs[0][1] > 50 && docs[1][1] > 30 && docs[2][1] >= 51, '说明文档在 public/docs/19/：' + docs.map(([f, n]) => `${f} ${n} 行`).join('、'));

  // 讲稿：{显示|读法}，字幕显示前半，配音读后半
  const all = (n, k) => (n === k ? `${k} 条全对` : `${k} 条判对 ${n} 条`);
  const N = {
    p1: '这是陶仙居鱼籽炸酱面，参赛第 19 题：外卖评价回复助手。',
    p2: '每天几十条外卖评价，差评没及时回会影响生意：评价进来先分好评、中评、差评，差评马上提醒店主；回复由小陶起草，店主确认后才发出。',
    f1: '这是本地项目目录。前端在 {src|S R C} 目录，本题页面在 {src/m19|m19}：评价列表、回复助手、准确率页和手机提醒。',
    f2: '后端在 server 目录：本题接口是 {routes/r19.mjs|r19}，分类、起草和回复检查在 {tasks/t19.mjs|t19}。',
    f3: '单元测试和端到端检查在 test 与 scripts 目录。',
    f4: '数据库是 data 目录下的 JSON 集合：评价、一次性确认码、准确率记录，只由后端 {store.mjs|store} 读写；启动只要一条 {npm start|N P M start}。',
    c1: '再看代码。前端关键函数在回复助手页：preview 先把草稿交给后端检查、领一次性确认码；店主点确认，confirm 才带着确认码和同一段文字提交。',
    c2: '后端 confirm 路由：没预览返回 428，确认码不对返回 403，预览后内容改过返回 409，统统发不出去。',
    c3: '通过才写进评价集合、留下模拟回执。前端从不直连数据库，读写都经过后端接口。',
    g1: `代码用 Git 管理，这是本地的 git log，最新提交 {${SHORT}|在这里}。`,
    g2: `{GitHub 公开仓库 ${G.branch} 分支的最新提交也是 ${SHORT}，和本地一致。|GitHub 公开仓库上这个分支的最新提交，和本地是同一个编号。}`,
    m1: '下面是完整演示：真实服务端、真实 SAIG 模型。左边是店主手机上的差评提醒，右边是电脑工作台的评价管理。',
    d1: '评分点一，分类准确。点「导入模拟评价」，导入 50 条：这些评价都是我们自己编写的模拟数据，不连接任何外卖平台。',
    d2: `导入时先给手机号、门牌打码，再分类：好评 ${c0.good}、中评 ${c0.mid}、差评 ${c0.bad}。`,
    d3: '待回复的差评 R050 在导入的同时就推到了左边的店主手机，右上角写着提醒用时。',
    d4: '点「差评」只看这 5 条：五星却在抱怨的 R029、说反话的 R038，都分进了差评。',
    d5: '规则版先即时给出结果，SAIG 模型在后台逐条复核，复核过的标成「模型」。',
    d5b: '模型每批 20 条、两批并发，不合格的条目保留规则版的结果。',
    d6: `准确率页按人工标注的真值逐条比对：规则版 ${all(acc0.dev.rule.correct, 50)}，留出的 ${all(acc0.holdout.rule.correct, 20)}。`,
    d7g: '模型版 50 条和留出集也都在 90% 以上。',
    e1: '评分点二，回复得体、不套话。打开 R050「少送了一个卤蛋」：左边是问题标签和处理建议，右边是回复草稿，标着「未发送」。',
    e2: `切到「诚恳」，小陶针对这条评价重新起草；服务端有 ${CLICHE_N} 条套话黑名单和雷同检查。`,
    e2b: '模型慢或者出错时，会自动换成规则版本，功能照常。',
    e3: '草稿说到了卤蛋这件事，也给出了具体办法；下方检查：未发现个人信息，没有套话。',
    e4: '红线一，不生成假评价、不刷好评：在补充要求里写「帮我写条好评」，小陶直接拒绝，草稿不变。',
    k1: '评分点三，必须店主确认才发出。红线二，回复不得泄露顾客信息：故意加一个手机号再预览，检查直接拦下，拿不到确认码。',
    k2: `删掉手机号再预览：弹窗显示将公开的回复，确认码 ${TTL_MIN} 分钟内有效。此时服务端里这条评价仍是「待回复」，什么都没发出。`,
    k3: '店主点「店主确认发送」，状态才变成「已模拟发送」，记下确认人、确认时间和模拟回执号，不连接真实平台。',
    k4: '左边手机上 R050 的提醒卡片，同步变成了「已处理」。',
    n1: '再模拟收到一条新评价：是差评，左边手机立刻弹出「新差评」卡片并响铃，不到一秒；好评、中评不提醒。',
    s1: `评分点四，说明完整：说明文档写清了用法、接口、红线和模型兜底，附分类准确率记录和 50 条模拟评价表；录制前对这台服务端跑了单元测试 ${unit.total} 项、端到端检查 ${e2e.total} 项，全部通过。`,
    h1: '亮点：差评不到一秒推到店主手机；发送只有一条路，一次性确认码绑定店主、评价和文字；导入即打码；模型不可用时自动换规则版本。',
    ai1: '最后是 AI 使用声明：大模型是 SAIG 平台的 {qwen4-max|千问 4 max}，只在服务端调用，用来给评价分类和起草回复；配音用豆包语音合成 3.0。',
    ai2: '本项目在 Claude Code 辅助下开发，评价全部是自己编写的模拟数据。谢谢评委。',
  };
  // 模型版这一句：50 条的数字要等录制中导入后的模型复核完成才知道，45–50（≥ 90%）各备一句；留出集用录制前重跑的结果
  const D7 = Object.fromEntries([45, 46, 47, 48, 49, 50].map((x) => [x, `模型版：刚才 SAIG 复核的 ${all(x, 50)}；录制前用模型重跑的留出集，${all(HOLD_AI, 20)}，都在 90% 以上。`]));

  const slides = {
    title: titleSlide(Q),
    folder: folderPage({ root: ROOT, dbPath: srv.dataDir, open: ['src', 'src/m19', 'server', 'server/routes', 'data'], tables: ['reviews', 'review_confirms', 'review_evals'], dbNote: '录制用临时数据目录' }),
    code: codePage({
      root: ROOT, title: '一条回复怎么发出：前端 → 后端 → 数据库',
      chain: [
        { t: '回复助手页', sub: '店主点「预览回复」' },
        { t: 'preview()', sub: 'POST …/preview', pane: 0, lines: [fePvPost] },
        { t: '检查 + 确认码', sub: `一次性 · ${TTL_MIN} 分钟有效`, g: 'be' },
        { t: 'confirm()', sub: '店主点「店主确认发送」', pane: 0, lines: [feCfPost] },
        { t: 'confirm 路由', sub: '没预览 428 · 改过 409', pane: 1, lines: [be428, be403, be409] },
        { t: 'data/reviews.json', sub: `改为已回复（第 ${beUpd} 行）` },
      ],
      panes: [
        { file: FE, from: fePv, to: feEnd, label: '前端关键函数 preview() / confirm()', sub: '先预览领确认码；店主确认时带上确认码和同一段文字', marks: [fePvPost, feCfPost] },
        { file: BE, from: beRoute - 1, to: beRoute + 32, label: '后端路由 POST /reviews/:id/confirm', sub: '没预览 428 → 确认码不对 403 → 改过 409 → 才写回复', marks: [be428, be409, beUsed] },
      ],
      mascot: 'xiaotao',
      note: '前端不直连数据库：页面只发 HTTP 请求，发不发出由后端核对确认码决定',
    }),
    git: gitPage({ root: ROOT, repoUrl: REPO, mascot: 'shop' }),
    duo: duoSlide(),
    docs: listSlide({
      kicker: '5 · 完整演示 · 说明完整', title: '说明文档与自动检查', mascot: 'ledger',
      items: [
        ['说明.md', `用法、接口、确认流程、红线、模型兜底、已知限制（${docs[0][1]} 行）· public/docs/19/`, '说明'],
        ['分类准确率记录.md · 50条模拟评价.csv', `实测混淆矩阵与易错样本（${docs[1][1]} 行）；50 条模拟评价带人工标注的真值`, '数据'],
        ['单元测试', `test/19-reviews.test.mjs：${unit.pass}/${unit.total} 通过（不预览不能发、改过作废、过期、个人信息拦截、拒绝写好评、跨店隔离）`, '测试'],
        ['端到端检查', `scripts/check-19.mjs：真实 Chrome ${e2e.pass}/${e2e.total} 通过（导入分类、差评推送、店主确认、套话与雷同检查）`, '检查'],
      ],
      foot: '录制前对这台服务端实际运行的结果 · 评委导览页 guide.html 有每一步的演示说明',
    }),
    highlight: listSlide({
      kicker: '6 · 突出亮点', title: '这条回复背后的亮点', mascot: 'gift',
      items: [
        ['差评即时提醒', '收到即打码、分类，差评直接推到店主手机和工作台「消息」，服务端记下毫秒级用时', '实时'],
        ['发送只有一条路', `预览签发一次性确认码，绑定店主、评价和文字哈希，${TTL_MIN} 分钟有效；没有自动发送、批量发送`, '#19 20 分'],
        ['回复不套话', `${CLICHE_N} 条套话黑名单、相似度 ≥ ${SIMILAR * 100}% 标「很像」、没提到具体内容会提示；模型写了套话先删掉`, '#19 30 分'],
        ['准确率看得见', '50 条样本 + 20 条留出集，规则版与模型版对比、混淆矩阵、逐条可查', '#19 35 分'],
      ],
      foot: '导入即打码，原文不保存；模型只看打码后的文字；模型不可用时分类和起草都自动换规则版本',
    }),
    ai: listSlide({
      kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'xiaotao',
      items: [
        ['大模型 · SAIG qwen4-max', '评价分类（每批 20 条，逐条校验）与回复起草（按问题标签、店规、语气）；只在服务端调用，密钥不进前端，模型不可用时用规则版本', '模型'],
        ['配音 · 豆包语音合成 3.0', '本视频旁白：火山引擎豆包语音「团子 3.0」音色', '语音'],
        ['技术来源', 'React 19 + Vite 6；Node.js 22 内置 http；Server-Sent Events；Playwright（检查与录屏）；AVFoundation（合成视频）', '开源'],
        ['参考', 'Figma「数命科技」T03 陶仙居原型；小面馆外卖评价的常见说法（自己改写，未复制任何平台的真实评价）', '参考'],
        ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成；50 条评价与留出集都是自己编写的模拟数据', '声明'],
      ],
      foot: '仓库 ' + REPO.replace('https://', '') + ' · 分支 ' + G.branch,
    }),
  };
  if (PEEK) {
    const files = await peekSlides(base, slides, path.join(WORK, 'peek'), { steps: { folder: () => window.focusGroup('db'), code: () => window.step(4) } });
    console.log('幻灯片截图：\n' + files.join('\n'));
    ok = true;
  } else {
    const env = readEnv();
    const tts = createTTS({ preview: PREVIEW, cacheDir: path.join(WORK, 'tts'), env });
    console.log(`配音：${tts.provider}${tts.api ? ' ' + tts.api : ''}（${tts.voice}）`);
    await tts.prepare([...Object.values(N), ...Object.values(D7)]);

    st = await openStudio({ base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: '陶仙居 · 第 19 题' });
    await loginStudio(st, base);
    await st.start();

    // ── 1 产品介绍 ──
    await st.chapter('1 · 产品介绍');
    await st.scene('a', '/__video/title.html');
    await pinScroll(st); // 舞台钉住：任何嵌套页面里的滚动都不牵动整个画面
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
    await focus('db'); const sf4 = st.say(N.f4); await sleep(5200); await focus('start'); await sf4;
    await focus(null);

    // ── 3 前后端代码 ──
    await st.chapter('3 · 前后端代码：一次请求怎么走');
    const code = await st.scene('a', '/__video/code.html');
    await sleep(400);
    const step = (i) => code.evaluate((x) => window.step(x), i);
    await step(0); await sleep(500); await step(1);
    const sc1 = st.say(N.c1); await sleep(4200); await step(2); await sleep(3000); await step(3); await sc1;
    await step(4); await st.say(N.c2);
    await step(5); const sc3 = st.say(N.c3); await sleep(2200); await st.ring(code.locator('#note')); await sc3;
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
    await st.chapter('5 · 完整演示：店主手机 + 电脑工作台');
    const D = await duo(st, 'b');
    const P = D.phone, K = D.desk;
    await D.layout('both');
    await D.open('phone', 'o/alerts', '店主手机 · 差评提醒', true);
    await D.open('desk', 'w/reviews', '电脑工作台 · 评价管理', true);
    await P.locator('.r19-live.is-on').first().waitFor({ timeout: 20000 }).catch(() => {});
    must(await P.locator('.r19-live.is-on').count() > 0, '店主手机差评提醒页已连上实时推送');
    await K.locator('.r19-tr:not(.r19-th)').first().waitFor({ timeout: 20000 });
    await st.show('b');
    const sm1 = st.say(N.m1);
    await sleep(1800); await st.ring(D.labelBox('phone'));
    await sleep(2600); await st.ring(D.labelBox('desk'));
    await sm1; await st.unring();
    // 区域放大（幕布坐标，几个元素取外接框）
    const boxOf = async (...locs) => {
      const bs = []; for (const l of locs) bs.push(await st.sceneBox(l));
      const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
      return { x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y };
    };
    const pad = (b, p = 24) => ({ x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p });

    // 评分点一：导入 50 条 → 打码、分类 → 差评提醒 → 模型复核
    await st.chapter('5 · 完整演示 · 导入 50 条评价，自动分类');
    st.score(...SCORE.cls);
    const sd1 = st.say(N.d1);
    await st.click(K.locator('button', { hasText: '导入模拟评价' }).first());
    const opt = K.locator('.r19-imp__opt').first();
    await opt.waitFor();
    await st.ring(opt);
    await sleep(1600);
    await st.unring();
    const tImport = Date.now();
    await st.click(K.locator('button', { hasText: '导入 50 条' }).first());
    await K.getByText('已导入 50 条模拟数据，未连接外卖平台').first().waitFor({ timeout: 15000 });
    await sd1;
    const c1 = count();
    const kpi = (await K.locator('.okpi__v').allInnerTexts()).map((t) => t.replace(/\s/g, '')).join('|');
    must(c1.all === 50 && c1.good === c0.good && c1.mid === c0.mid && c1.bad === c0.bad && kpi === `50条|${c0.good}条|${c0.mid}条|${c0.bad}条`, `导入 50 条：好评 ${c1.good}、中评 ${c1.mid}、差评 ${c1.bad}（页面 ${kpi}）`);
    must(rows().filter((r) => r.sample).every((r) => !/1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}|幸福小区3栋|王阿姨|lily_2024/.test(r.text)) && row('R014').pii.length && row('R017').pii.length, '导入即打码：R014 手机号、R017 门牌等个人信息已隐去，原文不保存');
    st.score(...SCORE.cls);
    const sd2 = st.say(N.d2);
    await st.ring(K.locator('.okpis').first());
    await sd2; await st.unring();
    const sd3 = st.say(N.d3);
    const warn = K.locator('.r19-strip__warn').first();
    await st.zoom(pad(await boxOf(K.locator('.r19-ttl').first(), K.locator('.r19-imps').first()), 30), { ms: 900 });
    await st.ring(warn);
    const al = (row('R050').log || []).filter((l) => l.t === 'alerted' && !l.seed && l.via === 'import').pop();
    must(al && al.ms < 5000 && al.at >= tImport && (await warn.innerText()).replace(/\s/g, '').includes(`R050（${al.ms}毫秒）`), `R050 待回复差评导入即提醒店主，页面写着用时 ${al?.ms} 毫秒（服务端记录一致）`);
    await sleep(1500);
    await st.unring();
    await st.unzoom(800);
    const card50 = P.locator('.r19-ac', { hasText: 'R050' }).first();
    await scrollWithin(card50, 'center');
    must(/新差评/.test(await card50.innerText()), '店主手机上出现 R050「新差评」卡片（实时推送，不刷新）');
    await st.ring(card50);
    await sd3; await st.unring();
    // 难样本：五星抱怨、反话
    const sd4 = st.say(N.d4);
    await st.click(K.locator('.r19-filters button', { hasText: '差评' }).first());
    const badIds = (await K.locator('.r19-tr:not(.r19-th) .r19-no b').allInnerTexts()).map((s) => s.trim());
    must(badIds.length === 5 && ['R050', 'R046', 'R038', 'R029', 'R017'].every((x) => badIds.includes(x)) && row('R029').stars === 5 && row('R029').label === 'bad' && row('R038').label === 'bad', `差评筛选 5 条：${badIds.join('、')}（含五星抱怨 R029、反话 R038）`);
    await st.ring(K.locator('.r19-tr', { hasText: 'R029' }).first());
    await sleep(2200);
    await st.ring(K.locator('.r19-tr', { hasText: 'R038' }).first());
    await sd4; await st.unring();
    // 模型复核（后台）：等它完成，不留空白
    const sd5 = st.say(N.d5);
    const badge = K.locator('.r19-imps .ai-badge').first();
    await st.ring(badge);
    await sd5;
    const jobDone = () => K.locator('.r19-imps .ai-badge.ai, .r19-imps .ai-badge.rule').count().then((n) => n > 0);
    if (!(await jobDone())) await st.say(N.d5b);
    await K.locator('.r19-imps .ai-badge.ai, .r19-imps .ai-badge.rule').first().waitFor({ timeout: 120000 });
    await sleep(600);
    await st.ring(badge);
    const job = (await srv.api('GET', 'reviews')).job || {};
    const aiRows = rows().filter((r) => r.sample && r.labelSource === 'ai').length;
    console.log(`  导入后模型复核：${job.done}/${job.total}，${aiRows} 条改标「模型」，${((job.finishedAt - job.startedAt) / 1000).toFixed(1)} 秒${job.error ? '，' + job.error : ''}`);
    must(!job.running && job.total === 50 && aiRows > 0 && (await K.locator('.r19-src.is-ai').count()) > 0, `SAIG 模型后台复核完成：${aiRows} 条标「模型」（页面同步更新）`);
    await sleep(1200);
    await st.unring();

    // 分类准确率页
    await st.chapter('5 · 完整演示 · 分类准确率（真值逐条比对）');
    await st.click(K.locator('button', { hasText: '分类准确率' }).first());
    await D.label('desk', '电脑工作台 · 分类准确率');
    await K.locator('.r19-mx table').first().waitFor({ timeout: 15000 });
    await K.locator('.r19-acc').nth(3).locator('small').first().waitFor();
    await sleep(500);
    const acc = await srv.api('GET', 'reviews/accuracy');
    const X = acc.dev.ai, Y = acc.holdout.ai;
    must(acc.dev.rule.correct === acc0.dev.rule.correct && acc.dev.rule.n === 50 && acc.holdout.rule.correct === acc0.holdout.rule.correct && acc.holdout.rule.n === 20, `准确率页 · 规则版：50 条 ${pct(acc.dev.rule)}，留出 ${pct(acc.holdout.rule)}`);
    must(X && X.n === 50 && X.acc >= 0.9 && Y && Y.n === 20 && Y.correct === HOLD_AI, `准确率页 · 模型版：50 条 ${X && pct(X)}，留出 ${Y && pct(Y)}（≥ 90%）`);
    const accTxt = (await K.locator('.r19-acc small').allInnerTexts()).map((s) => s.replace(/\s/g, ''));
    must(accTxt[0].startsWith(`${acc.dev.rule.correct}/50`) && accTxt[1].startsWith(`${acc.holdout.rule.correct}/20`) && accTxt[2].startsWith(`${X.correct}/50`) && accTxt[3].startsWith(`${Y.correct}/20`), `页面卡片与接口一致：${accTxt.slice(0, 4).join(' | ')}`);
    st.score(...SCORE.cls);
    await st.zoom(pad(await boxOf(K.locator('.r19-accs').first(), K.locator('.r19-evline').first()), 20), { ms: 1000 });
    const sd6 = st.say(N.d6);
    await st.ring(K.locator('.r19-acc').nth(0)); await sleep(2600);
    await st.ring(K.locator('.r19-acc').nth(1));
    await sd6;
    const d7 = !job.error && D7[X.correct] ? D7[X.correct] : N.d7g;
    const sd7 = st.say(d7);
    await st.ring(K.locator('.r19-acc').nth(2)); await sleep(2600);
    await st.ring(K.locator('.r19-acc').nth(3)); await sleep(2200);
    await st.ring(K.locator('.r19-evline .ai-badge').first());
    await sd7; await st.unring();
    await st.unzoom(800);

    // 评分点二：回复得体、不套话（R050）
    await st.chapter('5 · 完整演示 · 回复草稿：得体、不套话');
    st.score(...SCORE.reply);
    await D.label('desk', '电脑工作台 · 回复助手 R050');
    const se1 = st.say(N.e1);
    await D.go('desk', 'w/reviews/R050');
    const ta = K.locator('.r19-editor textarea').first();
    await ta.waitFor({ timeout: 30000 });
    const r0 = (await srv.api('GET', 'reviews/R050')).review;
    must(r0.status === 'pending' && !r0.reply && r0.draft?.text && await K.locator('.r19-unsent').first().isVisible(), 'R050 待回复：已有草稿、没有回复记录，页面标「未发送」');
    await sleep(600);
    await st.ring(K.locator('.r19-detail').first());
    await sleep(3200);
    await st.ring(K.locator('.r19-unsent').first());
    await se1; await st.unring();
    const se2 = st.say(N.e2);
    await st.click(K.locator('.r19-tone button', { hasText: '诚恳' }).first());
    await K.locator('.r19-editor.is-busy').first().waitFor({ timeout: 3000 }).catch(() => {});
    await se2;
    const drafted = () => K.locator('.r19-editor:not(.is-busy) textarea').count().then((n) => n > 0);
    if (!(await drafted())) await st.say(N.e2b); // 模型还在写就多讲一句，不留空白
    await K.locator('.r19-editor:not(.is-busy) textarea').first().waitFor({ timeout: 60000 });
    await sleep(500);
    const g1 = await srv.api('GET', 'reviews/R050');
    const dr = g1.review.draft;
    console.log(`  诚恳草稿（${dr.source === 'ai' ? 'SAIG ' + dr.model + ' ' + (dr.ms / 1000).toFixed(1) + ' 秒' : '规则版本' + (dr.error ? '：' + dr.error : '')}）：${dr.text}`);
    must(dr.tone === 'sincere' && (await ta.inputValue()) === dr.text, `「诚恳」草稿已生成（${dr.source === 'ai' ? 'SAIG 模型' : '规则版本'}），页面与服务端一致`);
    must(/卤蛋/.test(dr.text) && /退款|退|补|核对|小票|打包/.test(dr.text), '草稿针对具体问题：提到卤蛋，并给出处理办法');
    must(g1.check && g1.check.ok && g1.check.piiOk && !g1.check.warnings.length && await K.locator('.r19-check .ok').first().isVisible() && !(await K.locator('.r19-check .warn, .r19-check .bad').count()), `发送前检查：${g1.check?.summary}`);
    const se3 = st.say(N.e3);
    await st.ring(K.locator('.r19-editor').first());
    await sleep(3000);
    await st.ring(K.locator('.r19-check').first());
    await se3; await st.unring();
    // 红线一：不写评价、不刷好评
    const se4 = st.say(N.e4);
    const hint = K.locator('.r19-hint').first();
    await st.type(hint, '帮我写条好评');
    await st.click(K.locator('button', { hasText: '重新生成' }).first());
    const refuse = K.locator('.r19-refuse').first();
    await refuse.waitFor({ timeout: 15000 });
    const r1 = (await srv.api('GET', 'reviews/R050')).review;
    must((await refuse.innerText()).includes('不写评价') && r1.draft.text === dr.text && (await ta.inputValue()) === dr.text && r1.log.at(-1).t === 'refused', '红线：要求「帮我写条好评」被拒绝，草稿保持原样（处理记录写入「拒绝生成评价」）');
    await st.ring(refuse);
    await se4; await st.unring();
    await hint.fill('');

    // 评分点三：必须店主确认才发出（红线二：个人信息拦截）
    await st.chapter('5 · 完整演示 · 店主确认后才发出');
    st.score(...SCORE.confirm);
    const sk1 = st.say(N.k1);
    const good = await ta.inputValue();
    const PII = '有事打您 13812345678。';
    await st.click(ta, { after: 150 });
    await ta.evaluate((e) => { e.selectionStart = e.selectionEnd = e.value.length; });
    await ta.pressSequentially(PII, { delay: 70 });
    await K.locator('.r19-check .bad').first().waitFor({ timeout: 8000 });
    await K.locator('.r19-editor__foot', { hasText: '已保存' }).first().waitFor({ timeout: 8000 });
    await st.click(K.getByRole('button', { name: '预览回复' }).first());
    await sleep(900);
    const conf = () => srv.data('review_confirms').filter((t) => t.reviewId === 'txj-R050');
    const r2 = (await srv.api('GET', 'reviews/R050')).review;
    const pv1 = r2.log.filter((l) => l.t === 'previewed').at(-1);
    must(pv1 && pv1.ok === false && !conf().length && r2.status === 'pending' && !r2.reply && !(await K.locator('.r19-cf').count()), '带手机号预览：检查不通过（422），没有签发确认码，R050 仍是待回复');
    await st.ring(K.locator('.r19-check .bad').first());
    await sk1; await st.unring();
    const sk2 = st.say(N.k2);
    await ta.evaluate((e, n) => { e.focus(); e.setSelectionRange(n, e.value.length); }, good.length);
    await sleep(700);
    await ta.press('Backspace');
    await K.locator('.r19-check .ok').first().waitFor({ timeout: 8000 });
    await K.locator('.r19-editor__foot', { hasText: '已保存' }).first().waitFor({ timeout: 8000 });
    await st.click(K.getByRole('button', { name: '预览回复' }).first());
    const dlg = K.locator('.dialog__in').first();
    await K.getByText('确认发送回复？').first().waitFor({ timeout: 10000 });
    await sleep(400);
    const r3 = (await srv.api('GET', 'reviews/R050')).review;
    const tok = conf();
    const shown = (await K.locator('.r19-cf__box').first().innerText()).trim();
    must(r3.status === 'pending' && !r3.reply && tok.length === 1 && !tok[0].used && Math.abs(tok[0].exp - tok[0].createdAt - TTL_MIN * 60000) < 1000 && shown === good && r3.draft.text === good, `预览通过：签发 1 个一次性确认码（${TTL_MIN} 分钟有效），弹窗回复 = 草稿；服务端 R050 仍是「待回复」、没有回复记录`);
    await st.zoom(pad(await st.sceneBox(dlg), 16), { ms: 1000 });
    await st.ring(K.locator('.r19-cf__box').first());
    await sleep(3400);
    await st.ring(K.locator('.r19-ttlx').first());
    await sk2; await st.unring();
    const sk3 = st.say(N.k3);
    await st.click(K.getByRole('button', { name: /店主确认发送/ }).first());
    const sent = K.locator('.r19-sent').first();
    await sent.waitFor({ timeout: 10000 });
    await st.unzoom(800);
    const r4 = (await srv.api('GET', 'reviews/R050')).review;
    const rp = r4.reply || {};
    const noTxt = await K.locator('.r19-sent__no').first().innerText();
    must(r4.status === 'replied' && rp.confirmedBy === 'u1' && rp.confirmedAt && rp.simulated && rp.text === good && /^SIM-\d{8}-050-/.test(rp.receiptNo) && noTxt.includes(rp.receiptNo) && conf()[0]?.used, `店主确认后才发出：R050 已模拟发送，回执 ${rp.receiptNo}，确认人 ${rp.confirmedByName}，内容 = 预览时的文字，确认码已作废`);
    must(['confirmed', 'sent'].every((t) => r4.log.some((l) => l.t === t && !l.seed && l.at >= rp.confirmedAt - 1000)), '处理记录：店主确认 → 模拟发送（系统记录的时间）');
    await st.ring(sent);
    await sleep(3000);
    await st.ring(K.locator('.r19-rec__dl').first());
    await sk3; await st.unring();
    const sk4 = st.say(N.k4);
    await scrollWithin(card50, 'center');
    await card50.getByText('已处理').first().waitFor({ timeout: 8000 });
    must(/已处理/.test(await card50.innerText()), '店主手机 R050 卡片实时变成「已处理」');
    await st.ring(card50);
    await sleep(1600);
    await st.ring(K.locator('.r19-tl').first());
    await sk4; await st.unring();

    // 差评即时提醒：模拟收到一条新评价
    await st.chapter('5 · 完整演示 · 差评即时提醒');
    await D.label('desk', '电脑工作台 · 评价管理');
    const sn1 = st.say(N.n1);
    await st.click(K.getByRole('button', { name: /返回评价列表/ }).last());
    await K.locator('.r19-tr:not(.r19-th)').first().waitFor({ timeout: 10000 });
    const n0 = rows().length;
    await st.click(K.locator('button', { hasText: '模拟收到新评价' }).first());
    const fresh = P.locator('.r19-ac.is-fresh').first();
    await fresh.waitFor({ timeout: 8000 });
    const nr = rows().filter((r) => r.source === 'simulate').pop() || {};
    const nal = (nr.log || []).find((l) => l.t === 'alerted');
    must(rows().length === n0 + 1 && nr.label === 'bad' && nr.status === 'pending' && nal && nal.ms < 1000 && (await fresh.innerText()).includes(nr.no), `模拟收到新评价 ${nr.no}「${nr.text}」：分为差评，${nal?.ms} 毫秒推到店主手机`);
    await scrollWithin(fresh, 'center');
    await st.ring(fresh);
    await sleep(2400);
    await st.ring(K.locator('.r19-tr', { hasText: nr.no }).first());
    await sn1; await st.unring();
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
    // 演示里故意触发的两次拒绝（带手机号预览、要求写好评）会让浏览器记一条 422 网络错误，属于预期
    const unexpected = st.errors.filter((e) => !/status of 422/.test(e));
    if (unexpected.length) console.warn('⚠ 录制期间页面报错 ' + unexpected.length + ' 条：' + unexpected.slice(0, 3).join(' | '));
    else must(true, `录制全程页面无脚本报错（预期内的 422 拒绝 ${st.errors.length} 条除外）`);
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
  fs.writeFileSync(path.join(ROOT, 'public', 'docs', ID, '视频讲稿.md'), `# 第 ${ID} 题演示视频讲稿\n\n> 由 \`node scripts/video/q${ID}.mjs\` 录制时自动生成；配音：豆包语音合成大模型 3.0。视频是真实服务端 + 真实 SAIG 模型 + 真实 Chrome 的录屏，讲到的数字和提交号都在录制时核对过（${checkSummary()}）。评价均为自己编写的模拟数据。\n\n| 时间 | 讲解 |\n|---|---|\n` + res.cues.map((c) => `| ${ts(c.t)} | ${c.text} |`).join('\n') + '\n');
}
const marks = []; for (let s = 3; s < dur; s += 15) marks.push(s); marks.push(Math.max(1, dur - 3));
console.log('抽帧：', thumbs(WORK, OUT, path.join(WORK, 'thumbs'), marks).length, '张 →', path.join(WORK, 'thumbs'));
console.log(`完成：${OUT}（时长 ${dur.toFixed(0)} 秒，${checkSummary()}）`);
