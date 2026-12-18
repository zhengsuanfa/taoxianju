// 顾客设备上的本地状态：会员号、我下过的订单号、大字版开关。都只存在这台手机的浏览器里。
const K = {
  member: "txj.member",
  orders: "txj.orders",
  big: "txj.big",
  scan: "txj.scanAt",
};

const read = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v == null ? d : JSON.parse(v);
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

export const getMemberId = () => read(K.member, null);
export const setMemberId = (id) => {
  write(K.member, id);
  dispatchEvent(new CustomEvent("txj:member", { detail: id }));
};

export const myOrders = () => read(K.orders, []);
export const rememberOrder = (id) => write(K.orders, [id, ...myOrders().filter((x) => x !== id)].slice(0, 30));

/** 大字版（老人模式）：整页字号与点击区域放大 */
export const isBig = () => read(K.big, false);
export function setBig(on) {
  write(K.big, !!on);
  applyBig();
}
export function applyBig() {
  document.documentElement.classList.toggle("big", !!isBig());
  document.documentElement.style.setProperty("--fs", isBig() ? "1.25" : "1");
}

/** 扫码进店的时间（从扫码到后厨收单计时用；每次带桌号打开点单页时记一次） */
export const markScan = () => write(K.scan, Date.now());
export const scanAt = () => read(K.scan, null);

/** 清空本机演示状态（导航页「重置本题」会带 ?reset 参数打开）。
 *  大字版、后厨提示音 / 自动打印这类显示偏好不清。 */
const SCOPES = {
  17: [K.orders, K.scan, "txj.cart.*", "txj.m17.chat", "txj.m17.lastSubmit", "txj.m17.cutlery"],
  18: ["txj.ledger.draft", "txj.ledger.last"],
  21: [K.member, "txj.member.keys", "txj.member.mine", "txj.cart.*"],
};
export function clearDevice(scope = "all") {
  const keys = scope === "all" ? [...new Set(Object.values(SCOPES).flat())] : SCOPES[scope] || [];
  for (const store of [globalThis.localStorage, globalThis.sessionStorage]) {
    try {
      for (const k of Object.keys(store))
        if (keys.some((x) => (x.endsWith("*") ? k.startsWith(x.slice(0, -1)) : k === x))) store.removeItem(k);
    } catch {}
  }
}
