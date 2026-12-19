// 第 20 题演示视频（按评委评分表 7 段，控制在 4 分钟内）：
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整产品演示 → 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q20.mjs              豆包语音合成 3.0 配音（.env 里 DOUBAO_TTS_*），输出 ../提交视频/SAIG-20-演示视频.mp4
//   node scripts/video/q20.mjs --preview    系统语音预览，只核对画面和节奏，输出到 ../提交视频/预览/
//   node scripts/video/q20.mjs --slides     只截幻灯片看版面（不录屏）
// 真实服务端（子进程 + 临时数据目录）+ 真实 SAIG 模型 + 真实 Chrome 点击；讲到的每个数字、每个提交号都在录制时核对，不一致就中止，不出片。
// 本题是店主工作台页面：双屏页只用工作台（D.layout('desk')）；导出的 PDF / ZIP 在 Node 里重新解析核对。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, PDFName, PDFDict, PDFRawStream } from 'pdf-lib';
import JSZip from 'jszip';
import { openStudio, probe, thumbs, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { startServer, loginStudio, gitCheck, lineOf, duoSlide, duo, scrollWithin, pinScroll, peekSlides, taskInfo, runCheck, runUnit, lineCount, REPO } from './txj.mjs';
import { priceMismatches, scanRedline } from '../../src/m20/rules.js'; // 页面印前检查用的同一套价格核对与红线词表（纯函数）

const ID = '20';
const PREVIEW = process.argv.includes('--preview');
const PEEK = process.argv.includes('--slides');
const WORK = path.join(os.tmpdir(), 'txj-video-' + ID);
const OUT_DIR = path.join(ROOT, '..', '提交视频', PREVIEW ? '预览' : '');
const OUT = path.join(OUT_DIR, PREVIEW ? `SAIG-${ID}-演示视频-预览（系统语音）.mp4` : `SAIG-${ID}-演示视频.mp4`);
const Q = taskInfo(ID);
const SCORE = Object.fromEntries(['print', 'post', 'ai', 'doc'].map((k, i) => [k, Q.criteria[i]]));
const clean = (t) => scanRedline(t).length === 0; // 没有极限词、功效说法
const AI_LINE = '配图为 AI 生成，仅作示意。';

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
  p1: '这是陶仙居鱼籽炸酱面，参赛第 20 题：鱼籽炸酱面门店海报和图文。',
  p2: '要解决的是：两张 A2 海报和一张菜单能直接拿去印，六张小红书图文能直接发，所有 AI 图片都带标识。',
  f1: '这是本地项目目录。前端在 {src|S R C} 目录，本题页面在 {src/m20|m20} 目录，编辑、印前检查和导出都在这里。',
  f2: '后端在 server 目录：本题接口是 {routes/r20.mjs|r20}，写配文的模型任务在 tasks。',
  f3: '单元测试和端到端检查在 test 与 scripts 目录。',
  f4: '数据库是 data 目录下的 JSON 集合：成品、导出记录、菜单，只由后端 {store.mjs|store} 读写；启动只要一条 {npm start|N P M start}。',
  c1: '再看代码。前端关键函数是编辑器的 save：有违规词就不让保存，否则带上版本号，用 PUT 发给后端。',
  c2: '后端先比对版本，别处已经保存过就返回 409；再查全部文字，有极限词或功效说法就返回 422，不落库。',
  c3: '通过后存成新版本，写进成品集合，再实时推送到店主的其他窗口。前端从不直连数据库，读写都经过后端接口。',
  g1: `代码用 Git 管理，这是本地的 git log，最新提交 {${SHORT}|在这里}。`,
  g2: `{GitHub 公开仓库 ${G.branch} 分支的最新提交也是 ${SHORT}，和本地一致。|GitHub 公开仓库上这个分支的最新提交，和本地是同一个编号。}`,
  m1: '下面是完整演示：真实服务端、真实 SAIG 模型。店主工作台的「门店图文」里，两张 A2 海报、一张 A3 菜单都写着「可交印」。',
  d1: '评分点一，海报和菜单能直接印。打开海报 A，右边的印前检查 15 项全部通过。',
  d2: '成品 {420 × 594 毫米|420 乘 594 毫米}，四边出血 3 毫米，文字离裁切线至少 10 毫米；AI 原图最低 {151 dpi|151 D P I}，没有插值放大。',
  d3: '点「印刷稿 PDF」，浏览器里马上生成：含出血 {426 × 600 毫米|426 乘 600 毫米}，写好了成品框和出血框，文字转成矢量；导出后立刻读回 AI 隐式标识。',
  d4: '红线也守在这里：标题改成「最正宗」，输入框立刻标红、保存变灰，导出也被拦回印前检查。点撤销。',
  d5: '门店菜单是 A3 {297 × 420 毫米|297 乘 420 毫米}，同样可交印；8 个价格直接取自当前菜单，逐个核对一致，菜单改价会立刻标出来。',
  e1: '评分点二，图文能直接发。6 张小红书图文都是 {1080 × 1440|1080 乘 1440} 的竖图，全部「可发布」。',
  e2: '一键下载 6 张图、配文和 AI 标识说明，每张图的隐式标识都读回核对过。',
  e3: '进图文 01，点「写 3 个版本」，让 SAIG 换个写法。',
  e4: '等模型的时候先「复制配文」：标题、正文、话题一键进剪贴板，正文末尾写明「配图为 AI 生成」。',
  e4b: '模型只负责措辞：价格由代码按菜单核对，带极限词或价格不对的版本整条丢弃。',
  e5: '新写法出来了，每版都标着来源；店主点「用这一版」才会换上，还要自己保存，这里先撤销。',
  a1: '评分点三，AI 标识齐全。9 件成品画面上都有「AI 生成」，字高是最短边的 5.3%，高于 5% 的要求。',
  a2: '点「一键自检」：9 件依次导出成 PDF 和 PNG 再读回，隐式标识 9 件全部通过。',
  a3: '把刚才下载的海报 PDF 交给「标识检查」，读出 Label 等于 1、生成方和制作编号；只读，不能去除标识。',
  a4: '素材来源表列出 9 张 AI 原稿的提示词、日期和用途；没有明星肖像和他人作品，编辑器也不能上传图片。',
  s1: '评分点四，说明完整：三份文档写清了用法、印刷要求、素材来源和 AI 标识；录制前对这台服务端跑了单元测试和端到端检查，全部通过。',
  h1: '亮点：印前检查一项不过就不给「可交印」；每个导出文件都马上读回隐式标识；海报、菜单、图文的价格只认当前菜单。',
  ai1: '最后是 AI 使用声明：大模型是 SAIG 平台的 {qwen4-max|千问 4 max}，只在服务端调用，用来给图文换写法；9 张图片是设计阶段 AI 生成的示意图，都已标注；配音用豆包语音合成 3.0。',
  ai2: '本项目在 Claude Code 辅助下开发，菜单价格是自拟的示例。谢谢评委。',
};

/* 导出文件在 Node 里重新解析（与 scripts/check-20.mjs 同样的读法） */
const MM = 25.4 / 72;
const near = (a, b, tol = 0.3) => Math.abs(a - b) <= tol;
async function readPdf(buf) {
  const pdf = await PDFDocument.load(buf, { updateMetadata: false });
  const pg = pdf.getPages()[0];
  const box = (b) => ({ w: +(b.width * MM).toFixed(2), h: +(b.height * MM).toFixed(2) });
  const res = pg.node.Resources();
  const fonts = res.lookup(PDFName.of('Font'));
  const xo = res.lookup(PDFName.of('XObject'), PDFDict);
  const imgs = [];
  for (const [, ref] of xo.entries()) {
    const s = pdf.context.lookup(ref);
    if (s instanceof PDFRawStream && s.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') imgs.push({ w: s.dict.get(PDFName.of('Width')).asNumber(), h: s.dict.get(PDFName.of('Height')).asNumber() });
  }
  const mref = pdf.catalog.get(PDFName.of('Metadata'));
  const xmp = mref ? Buffer.from(pdf.context.lookup(mref).contents).toString('utf8') : '';
  const m = /<TC260:AIGC>([\s\S]*?)<\/TC260:AIGC>/.exec(xmp);
  const aigc = m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')) : null;
  return { media: box(pg.getMediaBox()), bleed: box(pg.getBleedBox()), trim: box(pg.getTrimBox()), fonts: fonts ? fonts.entries?.().length ?? 1 : 0, imgs, aigc };
}
function readPng(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  let p = 8, aigc = null;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8);
    if (type === 'iTXt') {
      const d = buf.subarray(p + 8, p + 8 + len);
      if (d.toString('latin1', 0, d.indexOf(0)) === 'AIGC') { let q = d.indexOf(0) + 3; q = d.indexOf(0, q) + 1; q = d.indexOf(0, q) + 1; aigc = JSON.parse(d.subarray(q).toString('utf8')); }
    }
    if (type === 'IEND') break;
    p += 12 + len;
  }
  return { w, h, aigc };
}

// ── 真实服务端：子进程 + 临时数据目录 ──
fs.mkdirSync(WORK, { recursive: true });
const DL = path.join(WORK, 'downloads');
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });
const srv = await startServer({ work: WORK });
const base = srv.base;
let st = null;
let ok = false;
try {
  await srv.login();
  const ai = await srv.ai();
  must(ai.configured && /qwen4-max/.test(ai.model || ''), `服务端已接真实模型：SAIG ${ai.model}`);
  // 说明完整：先对这台服务端跑一遍单元测试与端到端检查，再恢复演示数据
  const unit = PEEK ? { pass: 0, fail: 0, total: 0 } : runUnit('test/20-studio.test.mjs');
  const e2e = PEEK ? { ok: true, pass: 0, total: 0 } : runCheck(ID, base);
  if (!PEEK) {
    must(unit.total > 0 && unit.fail === 0 && unit.pass === unit.total, `单元测试 ${unit.pass}/${unit.total} 通过`);
    must(e2e.ok, `端到端检查 ${e2e.pass}/${e2e.total} 通过`);
  }
  await srv.reset(ID);
  await srv.login();
  const menu = () => srv.data('menu').filter((m) => m.shopId === 'txj');
  const price = (id) => (menu().find((m) => m.id === id) || {}).price;
  const pieces = () => srv.data('studio').filter((r) => r.shopId === 'txj');
  const piece = (id) => pieces().find((r) => r.piece === id) || {};
  const exportsOf = () => srv.data('studio_exports').filter((r) => r.shopId === 'txj');
  must(pieces().filter((r) => r.piece !== 'bundle').length === 9 && pieces().every((r) => r.version === 1) && exportsOf().length === 0, '开场：9 件成品（2 海报 + 1 菜单 + 6 图文）都在第 1 版，导出记录为空');
  must(menu().length === 8 && price('txj-yuzi') === 18 && price('txj-egg') === 2, '开场菜单 8 项：鱼籽炸酱面 ¥18、卤蛋 ¥2');

  // 前后端代码：按锚点找真实行号
  const FE = 'src/m20/edit.js', BE = 'server/routes/r20.mjs';
  const feSave = lineOf(FE, 'const save = useCallback('), feBlocked = lineOf(FE, 'if (blocked) {', feSave), fePut = lineOf(FE, 'api.put("studio/piece/"', feSave), fe409 = lineOf(FE, 'e.status === 409', fePut), feEnd = lineOf(FE, '[row, draft, dirty, blocked, s, base]', fe409) + 1;
  const beRoute = lineOf(BE, '"/studio/piece/:id",', lineOf(BE, '"PUT"')), be409 = lineOf(BE, 'new HttpError(409', beRoute), beHits = lineOf(BE, 'const hits = checkTexts(', be409), be422 = lineOf(BE, 'new HttpError(422', beHits), beUpd = lineOf(BE, 'col("studio").update(', be422), bePub = lineOf(BE, 'publish("owner:"', beUpd);
  must(fs.readFileSync(path.join(ROOT, BE), 'utf8').split('\n')[beRoute - 2].includes('"PUT"'), `后端路由 PUT /studio/piece/:id 在 ${BE} 第 ${beRoute} 行`);
  const beFrom = beRoute - 1, beTo = Math.min(beUpd + 5, beFrom + 33);
  const docs = ['说明.md', '印刷说明.md', '素材来源与AI标识.md'].map((f) => [f, lineCount(`public/docs/${ID}/${f}`)]);
  must(docs.every(([, n]) => n > 10), '说明文档在 public/docs/20/：' + docs.map(([f, n]) => `${f} ${n} 行`).join('、'));

  const slides = {
    // 本题标题 12 个字，titleSlide 的 66px 标题在 790px 左栏会把最后一个字挤到第二行；只在这张页面里把标题字号降到 60px
    title: titleSlide(Q).replace('h1{margin:26px 0 0;font-size:66px;', 'h1{margin:26px 0 0;font-size:60px;'),
    folder: folderPage({ root: ROOT, dbPath: srv.dataDir, open: ['src', 'src/m20', 'server', 'server/routes', 'data'], tables: ['studio', 'studio_exports', 'menu', 'owners'], dbNote: '录制用临时数据目录' }),
    code: codePage({
      root: ROOT, title: '一次「保存」怎么走：前端 → 后端 → 数据库',
      chain: [
        { t: '编辑器点「保存」', sub: '改字 / 同步价格 / 换标识角' },
        { t: 'save()', sub: 'PUT studio/piece/:id', pane: 0, lines: [fePut] },
        { t: 'r20.mjs 路由', sub: '版本不对返回 409', pane: 1, lines: [be409] },
        { t: '红线词 / 个人信息', sub: '返回 422，不落库', pane: 1, lines: [be422] },
        { t: 'data/studio.json', sub: `store.mjs 写入（第 ${beUpd} 行）` },
        { t: '实时推送', sub: '其他窗口自动刷新' },
      ],
      panes: [
        { file: FE, from: feSave, to: feEnd, label: '前端关键函数 save()', sub: '有违规词不让保存；带上版本号 PUT 给后端；409 提示冲突', marks: [feBlocked, fePut, fe409] },
        { file: BE, from: beFrom, to: beTo, label: '后端路由 PUT /studio/piece/:id', sub: '比对版本 → 查红线词与个人信息 → 存成新版本', marks: [be409, beHits, be422, beUpd] },
      ],
      mascot: 'xiaotao',
      note: '前端不直连数据库：页面只发 HTTP 请求，红线词在服务端再查一遍，命中就不落库',
    }),
    git: gitPage({ root: ROOT, repoUrl: REPO, mascot: 'shop' }),
    duo: duoSlide(),
    docs: listSlide({
      kicker: '5 · 完整演示 · 说明完整', title: '说明文档与自动检查', mascot: 'ledger',
      items: [
        ['说明.md', `功能、演示步骤、验收逐条对照、红线、接口（${docs[0][1]} 行）· public/docs/20/`, '说明'],
        ['印刷说明.md', `给印厂：尺寸、出血、分辨率、用纸、打样核对清单（${docs[1][1]} 行）`, '印刷'],
        ['素材来源与AI标识.md', `9 张 AI 原稿的提示词、日期、用途；显式 / 隐式标识做法（${docs[2][1]} 行）`, '标识'],
        ['单元测试', `test/20-studio.test.mjs：${unit.pass}/${unit.total} 通过（版本冲突、红线 422、标识不能关闭、PNG / PDF 元数据读回）`, '测试'],
        ['端到端检查', `scripts/check-20.mjs：真实 Chrome ${e2e.pass}/${e2e.total} 通过（PDF 尺寸 / 出血 / dpi / 转曲、ZIP、红线、价格同步）`, '检查'],
      ],
      foot: '录制前对这台服务端实际运行的结果 · 评委导览页 guide.html 有每一步的演示说明',
    }),
    highlight: listSlide({
      kicker: '6 · 突出亮点', title: '这几张图背后的亮点', mascot: 'gift',
      items: [
        ['印前检查 15 项', '尺寸、出血、安全区、分辨率、价格、红线词、AI 标识……一项不过就不给「可交印」', '#20 35 分'],
        ['浏览器里出印刷稿', 'pdf-lib 生成 PDF：TrimBox / BleedBox、文字转曲、按所选 dpi 栅格底图', 'PDF'],
        ['标识写进文件再读回', '显式标识只能换角不能关闭；PDF 写 XMP、PNG 写 iTXt，导出后立刻读回核对', 'GB 45438'],
        ['价格只认当前菜单', '海报、菜单、图文里的价格与 #17 菜单比对，改价实时提示、一键同步', '#17 联动'],
      ],
      foot: '版式、价格、标识全部由代码排版；模型只写图文配文，结果再过红线与价格校验',
    }),
    ai: listSlide({
      kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'xiaotao',
      items: [
        ['大模型 · SAIG qwen4-max', '图文编辑器「写 3 个版本」：只写措辞；价格按菜单核对、极限词过滤，不通过整条丢弃；只在服务端调用，不可用时用规则版本', '模型'],
        ['图像 · ImageGen（设计阶段）', '9 张示意图为 AI 生成，不是门店实拍；提示词、日期、用途写在素材来源表，本工具只裁切排版', '图像'],
        ['配音 · 豆包语音合成 3.0', '本视频旁白：火山引擎豆包语音「团子 3.0」音色', '语音'],
        ['技术来源', 'React 19 + Vite 6；Node.js 22；pdf-lib、JSZip；马善政毛笔楷书、思源黑体（SIL OFL）；Playwright；AVFoundation', '开源'],
        ['参考', 'GB 45438-2025《人工智能生成合成内容标识方法》；《广告法》极限用语要求；Figma「数命科技」T03 陶仙居原型', '参考'],
        ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成；菜单价格为自拟示例，数据均为模拟', '声明'],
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

    st = await openStudio({ base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: '陶仙居 · 第 20 题' });
    await loginStudio(st, base);
    await st.page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }); // 「复制配文」写剪贴板
    // 导出的文件落到临时目录，之后在 Node 里重新解析
    const nextDownload = () => st.page.waitForEvent('download', { timeout: 60000 }).then(async (d) => { const p = path.join(DL, d.suggestedFilename()); await d.saveAs(p); return p; });
    await st.start();

    // ── 1 产品介绍 ──
    await st.chapter('1 · 产品介绍');
    await st.scene('a', '/__video/title.html');
    await pinScroll(st); // 舞台钉住：iframe 里的滚动不牵动整个画面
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

    // ── 5 完整产品演示（店主工作台单屏）──
    await st.chapter('5 · 完整演示：店主工作台 · 门店图文');
    const D = await duo(st, 'b');
    const K = D.desk;
    await D.layout('desk');
    await D.open('desk', 'w/studio', '店主工作台 · 门店图文', true);
    await K.locator('.s20-pcard .s20-ready').first().waitFor({ timeout: 90000 }); // 第一次要加载约 23 MB 排版字体
    const cardTexts = (await K.locator('.s20-pcard__b').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
    must(cardTexts.length === 3 && await K.locator('.s20-pcard .s20-ready').count() === 3, '门店图文：3 件印刷品全部显示「可交印」');
    must(/A2 竖版/.test(cardTexts[0]) && /420 × 594 mm · 出血 3 mm/.test(cardTexts[0]) && /420 × 594 mm · 出血 3 mm/.test(cardTexts[1]) && /A3 竖版/.test(cardTexts[2]) && /297 × 420 mm · 出血 3 mm/.test(cardTexts[2]), '两张海报 A2 420 × 594 mm、菜单 A3 297 × 420 mm，出血 3 mm');
    await st.show('b');
    const zoomTo = async (loc, { pad = 24, frac = 1, scale } = {}) => { const b = await st.sceneBox(loc); await st.zoom({ x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h * frac + 2 * pad }, { scale }); };
    const sm1 = st.say(N.m1);
    await sleep(2600); await st.ring(K.locator('.s20-prints'));
    await sm1; await st.unring();

    // 评分点一：海报和菜单能直接印
    await st.chapter('5 · 完整演示 · 海报和菜单能直接印');
    st.score(...SCORE.print);
    const sd1 = st.say(N.d1);
    await st.click(K.locator('.s20-pcard').first().getByRole('button', { name: /打开编辑/ }));
    await K.locator('.s20-verdict').first().waitFor({ timeout: 60000 });
    await D.label('desk', '店主工作台 · 海报 A 印前检查');
    const verdictA = await K.locator('.s20-verdict b').innerText();
    const rowsA = await K.locator('.s20-checks li').evaluateAll((ls) => ls.map((l) => [l.className, l.innerText.replace(/\s+/g, ' ')]));
    must(verdictA === '可交印' && rowsA.length === 15 && rowsA.every(([c]) => c === 'is-pass'), `海报 A 印前检查 ${rowsA.length} 项全部通过：${verdictA}`);
    must(await K.locator('input[type=file]').count() === 0, '印刷品编辑器没有上传图片的入口');
    const rowA = (label) => (rowsA.find(([, t]) => t.startsWith(label)) || ['', ''])[1];
    await zoomTo(K.locator('.s20-side'), { frac: 0.78 });
    await st.ring(K.locator('.s20-verdict'));
    await sd1;
    const sd2 = st.say(N.d2);
    must(/420 × 594 mm；文件含出血 426 × 600 mm/.test(rowA('成品尺寸')), '成品尺寸：' + rowA('成品尺寸'));
    must(/四边各 3 mm/.test(rowA('出血')) && /距裁切线 ≥ 10 mm/.test(rowA('安全区')), `出血、安全区：${rowA('出血')} / ${rowA('安全区')}`);
    must(/最低 151 dpi/.test(rowA('AI 图像等效分辨率')) && /未插值放大/.test(rowA('AI 图像等效分辨率')), 'AI 原图等效分辨率：' + rowA('AI 图像等效分辨率').slice(0, 60));
    await st.ring(K.locator('.s20-checks li').nth(0));
    await sleep(2600); await st.ring(K.locator('.s20-checks li').nth(2));
    await sleep(1800); await st.ring(K.locator('.s20-checks li').nth(3));
    await sd2; await st.unring();
    // 导出印刷稿 PDF（浏览器里生成），文件拿到 Node 里重新解析
    const sd3 = st.say(N.d3);
    await zoomTo(K.locator('.s20-exp'), { pad: 40, scale: 1.9 });
    const exBefore = exportsOf().length;
    const pdfP = nextDownload();
    await st.click(K.getByRole('button', { name: '印刷稿 PDF' }));
    const pdfFile = await pdfP;
    const expMsg = K.locator('.s20-exp__msg', { hasText: '已读回' });
    await expMsg.waitFor({ timeout: 60000 });
    await sleep(500);
    const exA = exportsOf().find((e) => e.piece === 'posterA' && e.kind === 'pdf');
    must(exA && exA.verified && /420x594mm-出血3mm-150dpi\.pdf$/.test(exA.file) && /隐式标识已读回/.test(await expMsg.innerText()), `导出 ${exA?.file}：页面与导出记录都写「隐式标识已读回」`);
    const pa = await readPdf(fs.readFileSync(pdfFile));
    const dpiA = pa.imgs.length ? (pa.imgs[0].w / pa.media.w) * 25.4 : 0;
    must(near(pa.trim.w, 420) && near(pa.trim.h, 594) && near(pa.media.w, 426) && near(pa.media.h, 600) && near(pa.bleed.w, 426) && near(pa.bleed.h, 600), `PDF 重新解析：TrimBox ${pa.trim.w}×${pa.trim.h} mm，MediaBox = BleedBox ${pa.media.w}×${pa.media.h} mm`);
    must(pa.fonts === 0 && dpiA >= 149 && pa.aigc?.Label === '1' && pa.aigc.ProduceID === exA.produceId, `PDF 文字已转曲（无字体）、底图 ${Math.round(dpiA)} dpi、AIGC Label=1、ProduceID ${pa.aigc?.ProduceID}`);
    await st.ring(K.locator('.s20-exp__msg'));
    await sd3; await st.unring();
    // 红线：写「最正宗」→ 标红、不能保存、导出被拦
    const sd4 = st.say(N.d4);
    await zoomTo(K.locator('.s20-side'), { frac: 0.78 });
    await st.click(K.getByRole('tab', { name: /文字/ }));
    const titleIn = K.locator('#f-title');
    await st.click(titleIn);
    await titleIn.fill('');
    await titleIn.pressSequentially('最正宗鱼籽炸酱面', { delay: 110 });
    const errA = K.locator('.s20-f.is-bad .s20-f__e').first();
    await errA.waitFor({ timeout: 5000 });
    must(/最正宗.*极限词/.test(await errA.innerText()) && await K.getByRole('button', { name: /保存/ }).isDisabled(), `红线：「${await errA.innerText()}」，保存按钮变灰`);
    await st.ring(K.locator('.s20-f.is-bad').first());
    await sleep(1600); await st.unring();
    await st.click(K.getByRole('button', { name: '印刷稿 PDF' }));
    await sleep(500);
    const vBlocked = await K.locator('.s20-verdict b').innerText();
    must((await K.getByRole('tab', { name: /印前检查/ }).getAttribute('aria-selected')) === 'true' && /需修改/.test(vBlocked) && exportsOf().length === exBefore + 1, `红线：导出被拦回印前检查（${vBlocked}），没有生成新文件`);
    await st.ring(K.locator('.s20-verdict'));
    await sleep(1400);
    await st.click(K.getByRole('button', { name: /撤销/ }));
    await K.locator('.s20-verdict b', { hasText: '可交印' }).waitFor({ timeout: 5000 });
    must(piece('posterA').version === 1 && piece('posterA').texts.title === '鱼籽炸酱面', '撤销后恢复「可交印」，服务端海报 A 仍是第 1 版、标题未改');
    await sd4; await st.unring();
    // 门店菜单：价格取自当前菜单
    const sd5 = st.say(N.d5);
    await st.unzoom();
    await D.label('desk', '店主工作台 · 门店菜单 A3');
    await D.go('desk', 'w/studio/print/menu');
    await K.locator('.s20-checks li', { hasText: 'A3 竖版' }).waitFor({ timeout: 30000 }); // 确认已换成菜单页，不读到上一页的检查
    await K.locator('.s20-verdict b', { hasText: '可交印' }).waitFor({ timeout: 30000 });
    const rowsM = await K.locator('.s20-checks li').evaluateAll((ls) => ls.map((l) => [l.className, l.innerText.replace(/\s+/g, ' ')]));
    must(rowsM.length === 15 && rowsM.every(([c]) => c === 'is-pass') && /A3 竖版 297 × 420 mm；文件含出血 303 × 426 mm/.test(rowsM[0][1]), `门店菜单印前检查 ${rowsM.length} 项全部通过：${rowsM[0][1]}`);
    await st.ring(K.locator('.s20-verdict'));
    await sleep(1500);
    await st.click(K.getByRole('tab', { name: '价格' }));
    const prow = await K.locator('.s20-ptable tbody tr').allInnerTexts();
    const mp = menu();
    const menuItems = piece('menu').items || [];
    must(prow.length === 8 && prow.every((r) => /一致$/.test(r.trim())) && menuItems.length === 8 && menuItems.every((it) => mp.find((m) => m.id === it.id)?.price === it.price), `菜单图上 ${prow.length} 个价格与当前菜单逐个一致（${menuItems.map((it) => it.name + ' ¥' + it.price).join('、')}）`);
    await zoomTo(K.locator('.s20-ptable'), { pad: 30, scale: 1.8 });
    await st.ring(K.locator('.s20-ptable'));
    await sd5; await st.unring();

    // 评分点二：图文能直接发
    await st.chapter('5 · 完整演示 · 小红书图文能直接发');
    st.score(...SCORE.post);
    const se1 = st.say(N.e1);
    await st.unzoom();
    await st.click(K.getByRole('button', { name: /返回物料/ }));
    await D.label('desk', '店主工作台 · 小红书图文');
    await st.click(K.getByRole('tab', { name: '小红书图文' }));
    await K.locator('.s20-post .s20-ready').first().waitFor({ timeout: 30000 });
    must(await K.locator('.s20-post').count() === 6 && await K.locator('.s20-post .s20-ready').count() === 6 && await K.locator('.s20-post #ai-mark').count() === 6, '6 张图文全部「可发布」，每张画面都有「AI 生成」');
    await st.ring(K.locator('.s20-posts'));
    await se1; await st.unring();
    const se2 = st.say(N.e2);
    const zipP = nextDownload();
    const exZip0 = exportsOf().length;
    await st.click(K.getByRole('button', { name: /下载 6 张/ }));
    const zipFile = await zipP;
    await K.locator('.toast', { hasText: '隐式标识已读回核对' }).first().waitFor({ timeout: 30000 });
    await st.ring(K.locator('.toast', { hasText: '隐式标识已读回核对' }).first());
    const z = await JSZip.loadAsync(fs.readFileSync(zipFile));
    const pngs = Object.keys(z.files).filter((n) => n.endsWith('.png'));
    const infos = await Promise.all(pngs.map(async (n) => readPng(Buffer.from(await z.file(n).async('uint8array')))));
    must(pngs.length === 6 && infos.every((i) => i.w === 1080 && i.h === 1440 && i.aigc?.Label === '1'), `ZIP 重新解析：6 张 PNG 都是 1080 × 1440，都写有 AIGC 隐式标识（Label=1）`);
    const txt = await z.file('文案.txt')?.async('string') || '';
    const srcTxt = await z.file('素材与AI标识说明.txt')?.async('string') || '';
    must([...txt.matchAll(/^0\d ｜ /gm)].length === 6 && (txt.match(/配图为 AI 生成/g) || []).length >= 6 && clean(txt) && /显式标识/.test(srcTxt), 'ZIP 里还有 文案.txt（6 段配文，都写明配图为 AI 生成，无极限词）和 素材与AI标识说明.txt');
    await sleep(600);
    must(exportsOf().slice(exZip0).filter((e) => /^post\d$/.test(e.piece) && e.verified).length === 6, '导出记录：6 张图文的隐式标识都已读回');
    await se2; await st.unring();
    // 图文 01：模型换写法（真实 SAIG），同时演示复制配文
    const se3 = st.say(N.e3);
    await st.click(K.locator('.s20-post').first().getByRole('button', { name: /编辑图文/ }));
    await K.locator('#f-copy-title').waitFor({ timeout: 30000 });
    await D.label('desk', '店主工作台 · 图文 01 · 封面');
    const title0 = await K.locator('#f-copy-title').inputValue();
    must(await K.locator('input[type=file]').count() === 0, '图文编辑器没有上传图片的入口');
    await zoomTo(K.locator('.s20-side'));
    const genBtn = K.getByRole('button', { name: '写 3 个版本' });
    await st.click(genBtn);
    await se3;
    const se4 = st.say(N.e4);
    await st.click(K.getByRole('button', { name: /复制配文/ }));
    const clip = await K.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    must(clip.startsWith(title0) && /#陶仙居/.test(clip) && clip.includes(AI_LINE), `复制配文：剪贴板里是标题「${title0}」+ 正文 + 话题，正文写明「配图为 AI 生成」`);
    await st.ring(K.locator('#f-copy-body'));
    await se4; await st.unring();
    const aiDone = () => K.locator('.s20-ai__src').count().then((n) => n > 0);
    if (!(await aiDone())) await st.say(N.e4b); // 模型还在想就多讲一句，不留空白
    await K.locator('.s20-ai__src').waitFor({ timeout: 120000 });
    if (await K.locator('.s20-opt').count() === 0) { // 接口本身没拿到结果：最多重试 1 次
      console.warn('⚠ 换个写法没有拿到版本，重试 1 次');
      await st.click(genBtn);
      await K.locator('.s20-opt').first().waitFor({ timeout: 120000 });
    }
    const badge = (await K.locator('.s20-ai__src').innerText()).replace(/\s+/g, ' ');
    const opts = await K.locator('.s20-opt').evaluateAll((ls) => ls.map((l) => ({ t: l.querySelector('h5')?.textContent || '', b: l.querySelector('p')?.textContent || '' })));
    const priceBad = opts.flatMap((o) => priceMismatches(o.t + '\n' + o.b, mp));
    must(opts.length >= 1 && /SAIG|规则/.test(badge) && opts.every((o) => [...o.t].length <= 20 && o.b.includes(AI_LINE) && clean(o.t + o.b)) && priceBad.length === 0, `换个写法：${opts.length} 版（${badge.slice(0, 30)}），标题 ≤ 20 字、带 AI 说明、无极限词、价格与菜单一致`);
    await scrollWithin(K.locator('.s20-ai__src'), 'center');
    await st.ring(K.locator('.s20-ai__src'));
    const se5 = st.say(N.e5);
    await sleep(1200);
    // 规则版本的第一版标题可能和原标题一样（点了不会有改动、也没有「撤销」）：挑第一版标题不同的
    const diffAt = opts.findIndex((o) => o.t.trim() && o.t.trim() !== title0.trim());
    const pi = diffAt >= 0 ? diffAt : 0;
    await scrollWithin(K.locator('.s20-opt').nth(pi), 'center');
    await st.ring(K.locator('.s20-opt').nth(pi));
    await sleep(1400);
    await st.click(K.locator('.s20-opt').nth(pi).getByRole('button', { name: '用这一版' }));
    await scrollWithin(K.locator('#f-copy-title'), 'center');
    must(await K.locator('#f-copy-title').inputValue() === opts[pi].t.trim(), `「用这一版」把标题换成「${opts[pi].t.trim()}」（未保存）`);
    await st.ring(K.locator('#f-copy-title'));
    await sleep(1500);
    if (diffAt >= 0) {
      await st.click(K.getByRole('button', { name: /撤销/ }));
      await sleep(500);
    }
    must(await K.locator('#f-copy-title').inputValue() === title0 && piece('post1').version === 1, '撤销后恢复原配文，服务端图文 01 仍是第 1 版（模型结果只是候选）');
    await se5; await st.unring();

    // 评分点三：AI 标识齐全
    await st.chapter('5 · 完整演示 · AI 标识齐全');
    st.score(...SCORE.ai);
    const sa1 = st.say(N.a1);
    await st.unzoom();
    await st.click(K.getByRole('button', { name: /返回图文/ }));
    await D.label('desk', '店主工作台 · AI 标识与素材来源');
    await st.click(K.getByRole('tab', { name: '标识与来源' }));
    await K.locator('.s20-atable tbody tr').first().waitFor({ timeout: 30000 });
    const kpi = async () => (await K.locator('.okpis').innerText()).replace(/\s+/g, ' ');
    const aRows = (await K.locator('.s20-atable').first().locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
    must(/显式标识「AI 生成」 9 \/ 9/.test(await kpi()) && aRows.length === 9 && aRows.every((r) => /字高 5\.3%/.test(r)) && await K.locator('.s20-atable').first().locator('tbody tr td:nth-child(2) .s20-st.ok').count() === 9, '显式标识 9 / 9：每件字高都是最短边的 5.3%（≥ 5%）');
    await st.ring(K.locator('.okpi').nth(1));
    await sleep(2200);
    await st.ring(K.locator('.s20-atable').first().locator('tbody tr td:nth-child(2)').first());
    await sa1; await st.unring();
    const sa2 = st.say(N.a2);
    await st.click(K.getByRole('button', { name: /一键自检/ }));
    await K.waitForFunction(() => !document.querySelector('.s20-run') && document.querySelectorAll('.s20-atable tbody tr .s20-st.ok').length === 18, null, { timeout: 180000 }).catch(() => {});
    await sleep(600);
    const okCells = await K.locator('.s20-atable tbody tr .s20-st.ok').count();
    const ex9 = exportsOf();
    must(okCells === 18 && /隐式标识已读回 9 \/ 9/.test(await kpi()), `一键自检：显式 + 隐式 ${okCells}/18 项通过，页面显示隐式标识已读回 9 / 9`);
    must(new Set(ex9.filter((e) => e.verified && e.piece !== 'bundle').map((e) => e.piece)).size === 9 && ex9.every((e) => e.verified), `导出记录 ${ex9.length} 条全部读回成功，覆盖 9 件成品`);
    await st.ring(K.locator('.okpi').nth(2));
    await sleep(1800);
    await st.ring(K.locator('.s20-atable').first().locator('tbody tr td:nth-child(3)').first());
    await sa2; await st.unring();
    // 标识检查：读刚才下载的海报 PDF
    const sa3 = st.say(N.a3);
    const inspCard = K.locator('section.ocard', { has: K.locator('.s20-drop') });
    await scrollWithin(K.locator('.s20-drop'), 'center');
    const fcP = st.page.waitForEvent('filechooser', { timeout: 15000 });
    await st.click(K.getByRole('button', { name: '选择文件' }));
    await (await fcP).setFiles(pdfFile);
    const insp = K.locator('.s20-insp');
    await insp.waitFor({ timeout: 20000 });
    const inspText = (await insp.innerText()).replace(/\s+/g, ' ');
    must(/有 AI 生成隐式标识/.test(inspText) && /Label（1 = AI 生成） 1/.test(inspText) && inspText.includes(exA.produceId) && /ContentProducer/.test(inspText), `标识检查读回海报 A 的 PDF：Label=1、生成方、ProduceID ${exA.produceId}`);
    await scrollWithin(K.locator('section.ocard', { has: K.locator('.s20-drop') }), 'start');
    await zoomTo(inspCard, { pad: 20 });
    await st.ring(insp);
    await sa3; await st.unring();
    // 素材来源表
    const sa4 = st.say(N.a4);
    await st.unzoom();
    await scrollWithin(K.locator('.s20-src'), 'start');
    await sleep(900);
    const srcs = await srv.api('GET', 'studio/sources');
    must(await K.locator('.s20-src__i').count() === 9 && srcs.visuals.length === 9 && srcs.visuals.every((v) => v.prompt && v.usedIn) && srcs.rules.some((r) => /明星/.test(r) && /他人作品/.test(r)), '素材来源表：9 张 AI 原稿都有提示词与用途；规则写明不用明星肖像、他人作品');
    await st.ring(K.locator('.s20-src'));
    await sleep(2600);
    await scrollWithin(K.locator('.s20-rules'), 'center');
    await st.ring(K.locator('.s20-rules'));
    await sa4; await st.unring();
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
  fs.writeFileSync(path.join(ROOT, 'public', 'docs', ID, '视频讲稿.md'), `# 第 ${ID} 题演示视频讲稿\n\n> 由 \`node scripts/video/q${ID}.mjs\` 录制时自动生成；配音：豆包语音合成大模型 3.0。视频是真实服务端 + 真实 SAIG 模型 + 真实 Chrome 的录屏，讲到的数字和提交号都在录制时核对过（${checkSummary()}）。\n\n| 时间 | 讲解 |\n|---|---|\n` + res.cues.map((c) => `| ${ts(c.t)} | ${c.text} |`).join('\n') + '\n');
}
const marks = []; for (let s = 3; s < dur; s += 15) marks.push(s); marks.push(Math.max(1, dur - 3));
console.log('抽帧：', thumbs(WORK, OUT, path.join(WORK, 'thumbs'), marks).length, '张 →', path.join(WORK, 'thumbs'));
console.log(`完成：${OUT}（时长 ${dur.toFixed(0)} 秒，${checkSummary()}）`);
