// 业务接口 /api/app/*：一个很小的路由器。每题一个路由文件（server/routes/r17.mjs …），格式：
//   export default [ ["GET", "/menu/:shop", async (c) => ({ items }) ], ... ]
// 处理函数返回普通对象 → 200 { ok:true, ...对象 }；也可以直接返回 Response（例如 SSE、文件下载）。
// 出错时 throw new HttpError(状态码, 代码, 给人看的说明)。
import { currentOwner } from "./auth.mjs";

export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
export const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...headers } });

const isLoopback = (ip) => !ip || ip === "::1" || ip === "127.0.0.1" || ip.startsWith("::ffff:127.") || ip.startsWith("127.");

function compile(pattern) {
  const keys = [];
  const rx = new RegExp(
    "^" +
      pattern.replace(/\/:([a-zA-Z_]+)/g, (_, k) => {
        keys.push(k);
        return "/([^/]+)";
      }) +
      "/?$",
  );
  return { rx, keys };
}

/** routes: [[method, pattern, handler], ...] */
export function router(routes) {
  const table = routes.map(([method, pattern, fn]) => ({ method, fn, ...compile(pattern) }));
  return async function dispatch(request, { ip = "", base = "/api/app" } = {}) {
    const url = new URL(request.url);
    const path = url.pathname.slice(base.length) || "/";
    let allowed = false;
    for (const r of table) {
      const m = r.rx.exec(path);
      if (!m) continue;
      allowed = true;
      if (r.method !== request.method && !(r.method === "GET" && request.method === "HEAD")) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      let bodyCache;
      const c = {
        request,
        url,
        params,
        query: Object.fromEntries(url.searchParams),
        ip,
        local: isLoopback(ip),
        signal: request.signal,
        owner: currentOwner(request),
        async body() {
          if (bodyCache !== undefined) return bodyCache;
          const text = await request.text();
          if (!text) return (bodyCache = {});
          try {
            return (bodyCache = JSON.parse(text));
          } catch {
            throw new HttpError(400, "bad_json", "请求不是合法的 JSON。");
          }
        },
        /** 要求店主已登录；可指定必须是某个店铺的店主 */
        need(shopId) {
          if (!c.owner) throw new HttpError(401, "login", "请先登录店主账户。");
          if (shopId && c.owner.shopId !== shopId) throw new HttpError(403, "forbidden", "这是其他店铺的数据，当前账户无权查看。");
          return c.owner;
        },
      };
      try {
        const out = await r.fn(c);
        if (out instanceof Response) return out;
        return json(200, { ok: true, ...(out || {}) });
      } catch (e) {
        if (e instanceof HttpError) return json(e.status, { ok: false, code: e.code, message: e.message, ...(e.extra || {}) });
        console.error("[app]", request.method, path, e);
        return json(500, { ok: false, code: "server", message: "服务端出错：" + (e?.message || e) });
      }
    }
    return json(allowed ? 405 : 404, { ok: false, code: allowed ? "method" : "not_found", message: allowed ? "不支持的请求方法。" : "接口不存在：" + path });
  };
}
