// 红线守门（#17、#20：不写「最正宗」「第一」等极限词，不写功效类说法；#19：回复不泄露顾客信息）。
// 前端也会引用同一份词表（src/lib/redline.js 从这里复制规则），服务端以这里为准。

/** 广告法极限词（门店菜单、推荐话术、海报、图文都要过这一遍） */
export const EXTREME = [
  "最正宗", "最地道", "最好吃", "最好", "最佳", "最强", "最优", "最便宜", "最低价", "最高级", "最顶级", "最受欢迎", "最火",
  "第一", "NO.1", "No.1", "no.1", "TOP1", "Top1", "top1", "唯一", "首选", "首家", "独家", "顶级", "极品", "绝无仅有", "史无前例",
  "全网", "全国", "全市第一", "武汉第一", "冠军", "王牌", "国家级", "世界级", "百分百", "100%", "万能", "永久", "正宗", "祖传秘方", "秘制配方",
];
/** 功效、医疗、保健类说法（餐饮宣传不得出现） */
export const EFFICACY = [
  "养胃", "护胃", "暖胃", "健脾", "开胃", "助消化", "降火", "去火", "排毒", "减肥", "瘦身", "美容", "养颜", "补钙", "补血", "补肾", "壮阳",
  "延年益寿", "长寿", "抗衰老", "治疗", "治病", "治愈", "药膳", "提高免疫力", "增强免疫", "预防", "保健", "滋补", "调理", "降血压", "降血糖",
  "降血脂", "防癌", "抗癌", "解酒", "醒酒", "消暑", "祛湿", "生津止渴", "清热解毒",
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const RX = new RegExp([...EXTREME, ...EFFICACY].sort((a, b) => b.length - a.length).map(esc).join("|"), "g");

/** 找出文本里的违规词：[{ word, kind, index }] */
export function scanRedline(text = "") {
  const out = [];
  for (const m of String(text).matchAll(RX)) {
    const word = m[0];
    out.push({ word, kind: EFFICACY.includes(word) ? "功效" : "极限词", index: m.index });
  }
  return out;
}

/** 把违规词删掉 / 换成中性说法，返回 { text, hits } */
const SOFT = { 最好吃: "好吃", 最受欢迎: "常点", 最火: "常点", 招牌: "招牌", 正宗: "", 最地道: "", 第一: "", 开胃: "清爽", 消暑: "清凉", 生津止渴: "解渴" };
export function cleanRedline(text = "") {
  const hits = scanRedline(text);
  if (!hits.length) return { text: String(text), hits };
  const t = String(text)
    .replace(RX, (w) => (w in SOFT ? SOFT[w] : ""))
    .replace(/[，,、]\s*(?=[，。,.!！])/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { text: t, hits };
}

/* ---------- 个人信息：手机号、身份证、地址门牌、订单号、姓名称呼 ---------- */
const PII = [
  { kind: "手机号", rx: /(?<!\d)1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g },
  { kind: "固定电话", rx: /(?<!\d)0\d{2,3}-?\d{7,8}(?!\d)/g },
  { kind: "身份证号", rx: /(?<![0-9A-Za-z])\d{17}[\dXx](?![0-9A-Za-z])/g },
  { kind: "订单号", rx: /(?<![0-9A-Za-z])\d{12,20}(?![0-9A-Za-z])/g },
  { kind: "门牌地址", rx: /[\u4e00-\u9fa5]{2,12}(?:小区|花园|公寓|大厦|社区|村)\s*\d{1,3}\s*(?:栋|幢|号楼)(?:\s*\d{1,2}\s*单元)?(?:\s*\d{3,4}\s*(?:室|号)?)?/g },
  { kind: "门牌地址", rx: /\d{1,3}\s*(?:栋|幢|号楼)\s*\d{1,2}\s*单元\s*\d{3,4}/g },
  { kind: "门牌地址", rx: /[\u4e00-\u9fa5]{2,8}(?:路|街|大道)\s*\d{1,4}\s*号(?:\s*\d{1,4}\s*室)?/g },
  { kind: "微信号", rx: /(?:微信|wx|vx|VX|WX)[号:：\s]*[A-Za-z][-_A-Za-z0-9]{5,19}/g },
  { kind: "姓名称呼", rx: /[王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤][\u4e00-\u9fa5]?(?:先生|女士|小姐|阿姨|师傅|老师)/g },
];

/** 找出个人信息：[{ kind, text, index }] */
export function scanPII(text = "") {
  const out = [];
  for (const { kind, rx } of PII) for (const m of String(text).matchAll(rx)) out.push({ kind, text: m[0], index: m.index });
  return out.sort((a, b) => a.index - b.index);
}

/** 打码个人信息 */
export function maskPII(text = "") {
  let t = String(text);
  for (const { kind, rx } of PII) t = t.replace(rx, kind === "姓名称呼" ? "顾客" : "〔已隐去" + kind + "〕");
  return t;
}
