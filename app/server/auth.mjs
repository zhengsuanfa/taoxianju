// 店主账户与登录会话。#18 红线「账目数据只存在店主自己的账户」：账本、评价、会员统计、后厨等接口都要求登录，
// 并且只按当前登录店主的 ownerId / shopId 读写，换一个账户什么都看不到。
// 密码用 scrypt 加盐哈希保存；会话号放在 HttpOnly Cookie 里，页面脚本读不到。
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { col, seeder } from "./store.mjs";

export const COOKIE = "txj_sid";
const SESSION_DAYS = 7;

function hash(password, salt = randomBytes(16).toString("hex")) {
  return { salt, hash: scryptSync(String(password), salt, 32).toString("hex") };
}

// 演示账户（测试用口令写在 server/seed/accounts.mjs，见 README「演示账户」）
import { ACCOUNTS } from "./seed/accounts.mjs";
seeder("owners", () =>
  ACCOUNTS.map((a) => ({ id: a.id, login: a.login, name: a.name, shopId: a.shopId, ...hash(a.password), createdAt: Date.now() })),
);
seeder("sessions", () => []);

export function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1));
  }
  return out;
}

/** 从请求里取出当前登录的店主（未登录返回 null） */
export function currentOwner(request) {
  const sid = parseCookies(request.headers.get("cookie") || "")[COOKIE];
  if (!sid) return null;
  const s = col("sessions").get(sid);
  if (!s || s.expires < Date.now()) return null;
  const o = col("owners").get(s.ownerId);
  if (!o) return null;
  return { id: o.id, login: o.login, name: o.name, shopId: o.shopId, sid };
}

export function login(loginName, password) {
  const o = col("owners").find((x) => x.login === String(loginName || "").trim());
  if (!o) return null;
  const h = hash(password, o.salt).hash;
  if (!timingSafeEqual(Buffer.from(h, "hex"), Buffer.from(o.hash, "hex"))) return null;
  const sid = randomBytes(24).toString("base64url");
  col("sessions").remove((s) => s.expires < Date.now());
  col("sessions").insert({ id: sid, ownerId: o.id, createdAt: Date.now(), expires: Date.now() + SESSION_DAYS * 86400000 });
  return { sid, owner: { id: o.id, login: o.login, name: o.name, shopId: o.shopId } };
}

export function logout(sid) {
  if (sid) col("sessions").remove((s) => s.id === sid);
}

export function sessionCookie(sid, secure = false) {
  const base = `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  return sid ? `${base}; Max-Age=${SESSION_DAYS * 86400}` : `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
