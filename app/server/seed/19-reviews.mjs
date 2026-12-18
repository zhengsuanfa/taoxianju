// #19 模拟评价（自己编写的测试样本，不来自任何真实平台或真实顾客；从不对外发布）。
// - SAMPLES：50 条，陶仙居外卖场景，分布 36 好评 / 9 中评 / 5 差评；truth 是人工标注的真值。
//   故意包含容易判错的样本：五星但抱怨（R029）、一星但其实是手滑（R043）、反话（R038）、好坏参半（R040 等）、
//   只有表情（R033、R041）、「还行」（R045）、错别字（R006、R035）；R014、R017、R019、R023 故意带手机号、门牌地址、称呼、微信号，
//   用来检验「导入即打码、回复不泄露」。
// - HOLDOUT：20 条留出测试集，不参与调规则，只用来报告分类准确率。
// - INCOMING：「模拟收到一条新评价」轮流使用的预置评价。
// 时间都相对「今天」生成（R044–R050 在今天，其余在最近 6 天）。
import { today, addDays, at } from "../clock.mjs";
import { maskPII, scanPII } from "../guard.mjs";
import { classifyRule, draftRule } from "../tasks/t19.mjs";

const MT = "美团外卖（模拟）";
const ELM = "饿了么（模拟）";

// [编号, 几天前, 时间, 平台, 星级, 原文, 真值, 状态]   状态：p = 待回复，r = 已回复
export const SAMPLES = [
  ["R001", 6, "11:20", MT, 5, "鱼籽炸酱面拌开超香，鱼籽一咬一包汁，下次还点。", "good", "r"],
  ["R002", 6, "11:47", ELM, 5, "面条很筋道，肉酱咸淡正好。", "good", "r"],
  ["R003", 6, "12:15", MT, 4, "量挺足的，一个人吃撑了。", "good", "r"],
  ["R004", 6, "12:40", MT, 5, "拍黄瓜蒜味很足，配面绝了！", "good", "r"],
  ["R005", 6, "17:55", ELM, 5, "冬天来一碗热乎的炸酱面，舒服。", "good", "r"],
  ["R006", 6, "18:30", MT, 4, "中规中矩吧，面条劲到还行，酱偏咸了一点点。", "mid", "r"],
  ["R007", 5, "11:10", ELM, 5, "老板很细心，备注不要葱真的一点葱都没放。", "good", "r"],
  ["R008", 5, "11:33", MT, 5, "第二次点了，稳定发挥👍", "good", "r"],
  ["R009", 5, "12:02", MT, 5, "卤蛋很入味，孩子一个人吃了两个。", "good", "r"],
  ["R010", 5, "12:26", ELM, 4, "二十块吃得饱饱的，挺实惠。", "good", "r"],
  ["R011", 5, "12:51", MT, 5, "酸梅汤酸甜刚好，配炸酱面很搭。", "good", "r"],
  ["R012", 5, "18:05", ELM, 3, "酱给得有点少，拌到后面有点干，黄瓜丝倒是挺新鲜。", "mid", "r"],
  ["R013", 5, "18:44", MT, 5, "葱油拌面香得很，葱油一点都不腻。", "good", "r"],
  ["R014", 4, "11:18", MT, 5, "备注了面硬一点，送来刚刚好。骑手小哥找不到楼还打了我电话138 7123 4567，态度很好。", "good", "r"],
  ["R015", 4, "11:52", ELM, 5, "没有洒，包装很严实，酱和面都是分开装的。", "good", "r"],
  ["R016", 4, "12:20", MT, 5, "好吃不贵，单位附近就这家常点。", "good", "r"],
  ["R017", 4, "12:47", ELM, 1, "送到幸福小区3栋2单元502的时候，肉酱洒了一袋子，面全泡在酱里，没法吃。", "bad", "r"],
  ["R018", 4, "18:10", MT, 5, "鱼籽是真的多，不是只撒了几粒做样子。", "good", "r"],
  ["R019", 4, "18:36", ELM, 5, "帮楼下王阿姨点的，她说跟以前巷子里吃的味道很像。", "good", "r"],
  ["R020", 3, "11:05", MT, 4, "面条根根分明，拌起来不费劲。", "good", "r"],
  ["R021", 3, "11:41", ELM, 3, "一般般，没有朋友说的那么惊艳。", "mid", "r"],
  ["R022", 3, "12:09", MT, 5, "包装很用心，还多给了一包纸巾。", "good", "r"],
  ["R023", 3, "12:33", MT, 5, "经典炸酱面肉酱给得大方，黄瓜丝很新鲜。公司想订团餐，老板加我微信 lily_2024 聊聊。", "good", "r"],
  ["R024", 3, "12:58", ELM, 5, "送得很快，十几分钟就到了，面还是热的。", "good", "r"],
  ["R025", 3, "17:48", MT, 5, "五星，没什么好说的，好吃。", "good", "r"],
  ["R026", 3, "18:22", ELM, 4, "味道可以，就是18块一碗稍微有点贵。", "mid", "r"],
  ["R027", 2, "11:12", MT, 5, "加了一勺鱼籽，值！", "good", "r"],
  ["R028", 2, "11:39", ELM, 5, "比上次点的还好吃，酱更香了。", "good", "r"],
  ["R029", 2, "12:04", MT, 5, "五星是手滑点的。面太咸了，齁得我喝了两瓶水，鱼籽也少得可怜。", "bad", "r"],
  ["R030", 2, "12:29", MT, 5, "一点都不咸，刚刚好，家里老人也爱吃。", "good", "r"],
  ["R031", 2, "12:55", ELM, 4, "本来担心送到会坨，结果还是根根分明，可以的。", "good", "r"],
  ["R032", 2, "18:15", MT, 5, "酸梅汤冰冰凉凉的，一口面一口汤，美滋滋。", "good", "r"],
  ["R033", 2, "18:47", ELM, 3, "😐", "mid", "r"],
  ["R034", 1, "11:08", MT, 5, "第一次点就成了回头客，已经推荐给同事了。", "good", "r"],
  ["R035", 1, "11:30", ELM, 5, "好次！鱼仔超多，酱也香，下回还点。", "good", "r"],
  ["R036", 1, "12:01", MT, 4, "面条有嚼劲，就是我自己口重，多加了点醋，整体很满意。", "good", "r"],
  ["R037", 1, "12:24", MT, 5, "孩子不爱吃饭，这个面倒是吃光了。", "good", "r"],
  ["R038", 1, "12:50", ELM, 1, "真是“好”吃，等了一个半小时，面全坨成一块了。", "bad", "r"],
  ["R039", 1, "18:12", MT, 5, "拍黄瓜和面一起点，清爽不腻。", "good", "r"],
  ["R040", 1, "18:40", ELM, 4, "鱼籽挺香的，就是送到的时候面有点坨了，下次去店里吃。", "mid", "r"],
  ["R041", 1, "19:05", MT, 5, "👍👍👍", "good", "r"],
  ["R042", 1, "19:40", ELM, 5, "开门就点了，热乎乎的，配个卤蛋刚好。", "good", "r"],
  ["R043", 0, "10:35", MT, 1, "不好意思手滑点成一星了，面很好吃，鱼籽一咬就爆，下次还点。", "good", "p"],
  ["R044", 0, "10:58", ELM, 3, "还行吧，就是等得有点久，四十多分钟。", "mid", "p"],
  ["R045", 0, "11:15", MT, 4, "份量还行。", "mid", "r"],
  ["R046", 0, "11:42", ELM, 2, "酱汁漏出来了。", "bad", "r"],
  ["R047", 0, "11:50", MT, 5, "黄瓜丝很脆。", "good", "r"],
  ["R048", 0, "11:56", MT, 5, "酱和面分开装了，很方便。", "good", "r"],
  ["R049", 0, "12:01", ELM, 3, "面有点软。", "mid", "p"],
  ["R050", 0, "12:06", MT, 2, "少送了一个卤蛋。", "bad", "p"],
];

// 留出测试集：写好后不再改，不用来调规则
export const HOLDOUT = [
  ["H01", 5, "面很香，鱼籽也给得大方，下次带家里人来店里吃。", "good"],
  ["H02", 2, "等了快一个钟头，到手面都凉了。", "bad"],
  ["H03", 5, "挺好的", "good"],
  ["H04", 1, "酸梅汤没给，备注了也没用。", "bad"],
  ["H05", 3, "还可以，就是酱稍微有点甜。", "mid"],
  ["H06", 2, "误触点了两星，其实味道很好！", "good"],
  ["H07", 3, "呵呵，面糊成一团，真是谢谢了。", "bad"],
  ["H08", 4, "量足，价格也公道。", "good"],
  ["H09", 3, "一般", "mid"],
  ["H10", 5, "卤蛋很入味，孩子抢着吃。", "good"],
  ["H11", 2, "汤汁洒了半袋，袋子黏糊糊的。", "bad"],
  ["H12", 5, "🥰🥰", "good"],
  ["H13", 3, "黄瓜不太新鲜，其他都还行。", "mid"],
  ["H14", 5, "送餐小哥很快，面也好吃。", "good"],
  ["H15", 4, "不咸不淡，刚刚好。", "good"],
  ["H16", 5, "肉酱香，面条有嚼劲，好评。", "good"],
  ["H17", 3, "味道还行，就是包装有点简陋。", "mid"],
  ["H18", 5, "第三次点了，一如既往的好吃。", "good"],
  ["H19", 3, "面有点少，不够吃。", "mid"],
  ["H20", 5, "很好吃很好吃很好吃", "good"],
];

// 「模拟收到一条新评价」轮流使用（第 1、3、5、7 条是差评，方便现场演示即时提醒）
export const INCOMING = [
  [2, MT, "打包的拍黄瓜没给，订单上明明有。", "bad"],
  [5, ELM, "鱼籽炸酱面拌开超香，下次还点。", "good"],
  [1, MT, "面送到全坨了，拌都拌不开，等了一个多小时。", "bad"],
  [3, ELM, "味道还可以，酱有点咸。", "mid"],
  [2, MT, "酸梅汤洒了一袋子，杯盖都没扣紧。", "bad"],
  [5, ELM, "卤蛋入味，孩子很喜欢。", "good"],
  [1, MT, "加的那勺鱼籽没给，我在幸福小区5栋2单元301，电话13912345678，麻烦补一下。", "bad"],
];

/** 某一天某个时刻；今天还没到的时刻挪到昨天（演示时间早于 12:06 时也不会出现「未来」的评价） */
export function when(daysAgo, hhmm, now = Date.now()) {
  const ts = at(addDays(today(), -daysAgo), hhmm + ":00");
  return ts > now ? ts - 86400000 : ts;
}

/** 导入一条评价时的处理：原文打码（个人信息不落库），只记下出现过哪几类个人信息 */
export function intake(text) {
  const raw = String(text || "");
  const kinds = [...new Set(scanPII(raw).map((h) => h.kind))];
  return { text: maskPII(raw), pii: kinds };
}

/** 50 条样本的初始状态（分类用规则版本；已回复的那些带一条示例回复记录） */
export function sampleRows(shopId = "txj", ownerId = "u1") {
  const rows = [];
  const replies = [];
  // 整组样本一起平移整天数，保证没有「未来」的评价，同时保持先后顺序（R050 始终最新）
  const now = Date.now();
  const stamp = (days, hm) => at(addDays(today(), -days), hm + ":00");
  const latest = Math.max(...SAMPLES.map((s) => stamp(s[1], s[2])));
  const shift = latest > now ? Math.ceil((latest - now) / 86400000) * 86400000 : 0;
  for (const [no, days, hm, platform, stars, raw, truth, st] of SAMPLES) {
    const t = stamp(days, hm) - shift;
    const { text, pii } = intake(raw);
    const c = classifyRule({ stars, text });
    const bad = c.label === "bad";
    const log = [{ t: "received", at: t, seed: true, note: "模拟样本导入" }];
    if (pii.length) log.push({ t: "masked", at: t, seed: true, note: "已隐去" + pii.join("、") });
    log.push({ t: "classified", at: t + 300, seed: true, source: "rule", label: c.label });
    if (bad) log.push({ t: "alerted", at: t + 1000, seed: true, ms: 1000 });
    const row = {
      id: `${shopId}-${no}`,
      no,
      shopId,
      ownerId,
      platform,
      stars,
      text,
      pii,
      at: t,
      truth,
      sample: true,
      source: "sample",
      label: c.label,
      labelSource: "rule",
      reason: c.reason,
      tags: c.tags,
      status: "pending",
      draft: null,
      reply: null,
      log,
    };
    const tone = "natural";
    if (st === "r") {
      const replyText = draftRule({ ...row, id: no }, { tone, others: replies });
      replies.push({ id: no, text: replyText });
      const confirmedAt = t + (bad ? 13 : 35) * 60000 + (Number(no.slice(1)) % 50) * 1000;
      const sentAt = confirmedAt + 1000;
      row.status = "replied";
      row.reply = {
        text: replyText,
        tone,
        source: "rule",
        confirmedBy: ownerId,
        confirmedAt,
        sentAt,
        receiptNo: `SIM-${new Date(t + 8 * 3600000).toISOString().slice(0, 10).replace(/-/g, "")}-${no.slice(1)}`,
        platform,
        simulated: true,
        seeded: true,
        check: { ok: true, piiOk: true, summary: "未发现个人信息" },
      };
      log.push({ t: "drafted", at: confirmedAt - 60000, seed: true, source: "rule", tone });
      log.push({ t: "confirmed", at: confirmedAt, seed: true, by: ownerId });
      log.push({ t: "sent", at: sentAt, seed: true, receiptNo: row.reply.receiptNo });
    } else if (no === "R050") {
      // 设计稿的示例草稿：规则版本对「漏送卤蛋」的第一种说法
      const d = draftRule({ ...row, id: no }, { tone, others: replies });
      row.draft = { text: d, tone, source: "rule", at: t + 2000, edited: false };
      log.push({ t: "drafted", at: t + 2000, seed: true, source: "rule", tone });
    }
    rows.push(row);
  }
  return rows;
}
