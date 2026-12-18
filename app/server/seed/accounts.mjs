// 演示用店主账户（仅本机演示与测试使用的测试口令，不是任何真实账户）。
// u1 是陶仙居店主；u2 是另一家示例小店，用来验证「账目只存在店主自己的账户」：用 u2 登录看不到陶仙居的任何账目。
export const ACCOUNTS = [
  { id: "u1", login: "taoxianju", password: "txj-demo-2026", name: "陶仙居店主", shopId: "txj" },
  { id: "u2", login: "xiaodian", password: "xd-demo-2026", name: "示例小店店主", shopId: "demo" },
];

export const SHOPS = [
  {
    id: "txj",
    ownerId: "u1",
    name: "陶仙居鱼籽炸酱面",
    short: "陶仙居",
    tables: ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"],
    hours: "10:30 – 20:30",
    pay: "到店付款",
  },
  {
    id: "demo",
    ownerId: "u2",
    name: "示例小店（另一账户）",
    short: "示例小店",
    tables: ["01", "02"],
    hours: "10:00 – 20:00",
    pay: "到店付款",
  },
];
