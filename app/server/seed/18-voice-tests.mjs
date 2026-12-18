// #18 验收：10 句语音记账测试。句子是店主收工后的真实口语说法（自拟），覆盖中文数字、阿拉伯数字、
// 「块」「三块五」「¥1,260」、碗 / 份 / 个 / 杯 / 斤 / 公斤 / 箱 / 袋、一句多笔、沿用前一笔动作、退单、单价说法、口头语。
// 第 7 句是浏览器语音识别常见的输出样子（阿拉伯数字、没有标点）。
// 期望条目：type 类型；menu 菜单 key（销售 / 退单）；item 名称（采购 / 支出，按规范名比对）；qty 数量（写了才比对）；amount 金额（元）。
export const VOICE_TESTS = [
  {
    n: 1,
    text: "今天进猪肉三百元，面粉一百八十元。",
    covers: "设计稿原句：一句两笔采购、后一笔沿用「进」",
    expect: [
      { type: "purchase", item: "猪肉", amount: 300 },
      { type: "purchase", item: "面粉", amount: 180 },
    ],
  },
  {
    n: 2,
    text: "鱼籽面卖了六十碗，经典的三十碗，葱油十碗。",
    covers: "菜名简称（鱼籽面 / 经典的 / 葱油）、碗、十",
    expect: [
      { type: "sale", menu: "yuzi", qty: 60, amount: 1080 },
      { type: "sale", menu: "classic", qty: 30, amount: 420 },
      { type: "sale", menu: "scallion", qty: 10, amount: 120 },
    ],
  },
  {
    n: 3,
    text: "买了二十斤黄瓜花了六十",
    covers: "数量在前、斤、「花了」后的金额不带单位",
    expect: [{ type: "purchase", item: "黄瓜", qty: 20, amount: 60 }],
  },
  {
    n: 4,
    text: "交电费两百五",
    covers: "其他支出、口语省略「两百五」= 250",
    expect: [{ type: "expense", item: "电费", amount: 250 }],
  },
  {
    n: 5,
    text: "卤蛋卖了四十个 拍黄瓜十二份",
    covers: "小吃按个 / 份，空格代替标点",
    expect: [
      { type: "sale", menu: "egg", qty: 40, amount: 80 },
      { type: "sale", menu: "cucumber", qty: 12, amount: 72 },
    ],
  },
  {
    n: 6,
    text: "退了一碗鱼籽炸酱面",
    covers: "退单冲减收入",
    expect: [{ type: "refund", menu: "yuzi", qty: 1, amount: 18 }],
  },
  {
    n: 7,
    text: "下午又卖了鱼籽的25碗收了450块",
    covers: "语音识别输出样式（阿拉伯数字、无标点）、说了金额要和菜单价核对",
    expect: [{ type: "sale", menu: "yuzi", qty: 25, amount: 450 }],
  },
  {
    n: 8,
    text: "小葱三块五一斤买了十斤，鸡蛋两箱一共两百四",
    covers: "单价说法「三块五一斤」、箱、「一共」",
    expect: [
      { type: "purchase", item: "小葱", qty: 10, amount: 35 },
      { type: "purchase", item: "鸡蛋", qty: 2, amount: 240 },
    ],
  },
  {
    n: 9,
    text: "鱼籽进了3公斤花了¥1,260",
    covers: "原料鱼籽（不是鱼籽面）、公斤、¥ 和千位逗号",
    expect: [{ type: "purchase", item: "鱼籽", qty: 3, amount: 1260 }],
  },
  {
    n: 10,
    text: "嗯那个酸梅汤卖了二十杯，面粉两袋一百二，燃气费交了三百",
    covers: "口头语、一句三笔三种类型（卖 → 进 → 交），面粉不会沿用「卖」",
    expect: [
      { type: "sale", menu: "plum", qty: 20, amount: 100 },
      { type: "purchase", item: "面粉", qty: 2, amount: 120 },
      { type: "expense", item: "燃气费", amount: 300 },
    ],
  },
];
