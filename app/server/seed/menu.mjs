// #17 示例菜单（自拟示例，价格可在店主后台修改）。图片为 AI 生成，从门店菜单视觉稿裁切。
// 描述只写用料与份量，不写极限词和功效（server/guard.mjs 会校验）。
export const CATEGORIES = [
  { id: "hot", name: "热销", icon: "xiaotao" },
  { id: "noodle", name: "拌面", icon: "scallion" },
  { id: "snack", name: "小吃", icon: "egg" },
  { id: "drink", name: "饮品", icon: "plum" },
  { id: "extra", name: "加料", icon: "basket" },
];

export function menuSeed() {
  const t = Date.now();
  const rows = [
    ["yuzi", "鱼籽炸酱面", "noodle", "鱼籽 · 肉酱 · 黄瓜丝", 18, "碗", "招牌", ["不要葱", "不要黄瓜", "少酱", "面硬一点"], "鲜面条、猪肉酱、鱼籽、黄瓜丝、葱花"],
    ["classic", "经典炸酱面", "noodle", "肉酱 · 黄瓜丝", 14, "碗", "", ["不要葱", "不要黄瓜", "少酱", "面硬一点"], "鲜面条、猪肉酱、黄瓜丝、葱花"],
    ["scallion", "葱油拌面", "noodle", "细面 · 葱油", 12, "碗", "", ["少油", "面硬一点"], "细面、葱油、酱油、葱花"],
    ["egg", "卤蛋", "snack", "1 个", 2, "个", "", [], "鸡蛋、卤汁"],
    ["cucumber", "拍黄瓜", "snack", "1 份", 6, "份", "", ["不要蒜", "不要辣"], "黄瓜、蒜、醋、辣椒油"],
    ["plum", "酸梅汤", "drink", "1 杯", 5, "杯", "", ["少冰", "去冰"], "乌梅、山楂、冰糖"],
    ["roe", "加一勺鱼籽", "extra", "约 8 克", 4, "份", "", [], "鱼籽"],
    ["sauce", "加一勺肉酱", "extra", "约 40 克", 3, "份", "", [], "猪肉酱"],
  ];
  return rows.map(([id, name, cat, desc, price, unit, tag, options, ingredients], i) => ({
    id: "txj-" + id,
    key: id,
    shopId: "txj",
    name,
    cat,
    hot: i < 4 || id === "cucumber" || id === "plum",
    desc,
    price,
    unit,
    tag,
    options,
    ingredients,
    img: `art/dish/${id === "roe" ? "yuzi" : id === "sauce" ? "classic" : id}.jpg`,
    aiImage: true,
    soldOut: id === "plum", // 设计稿：酸梅汤今日售罄
    order: i,
    version: 1,
    updatedAt: t,
  }));
}

/** 另一家示例小店的菜单（只用于验证不同账户的数据互不可见） */
export function demoMenuSeed() {
  return [
    { id: "demo-hot", key: "hot", shopId: "demo", name: "热干面", cat: "noodle", hot: true, desc: "芝麻酱 · 萝卜丁", price: 8, unit: "碗", tag: "", options: [], ingredients: "碱面、芝麻酱", img: "art/dish/scallion.jpg", aiImage: true, soldOut: false, order: 0, version: 1, updatedAt: Date.now() },
  ];
}
