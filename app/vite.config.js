import os from "node:os";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { apiMiddleware, guardProcess } from "./server/node-adapter.mjs";

// 后端接口：页面通过 /api/app/*（业务）和 /api/ai/*（模型）调用自己的后端。
// 开发时用 ssrLoadModule 加载 server/api.mjs，改 server/ 下的文件不用重启。
function backend() {
  return {
    name: "txj-backend",
    configureServer(server) {
      guardProcess();
      server.middlewares.use(apiMiddleware(async () => (await server.ssrLoadModule("/server/api.mjs")).handle));
    },
    hotUpdate({ file, modules }) {
      if (!file.replaceAll("\\", "/").includes("/server/")) return;
      if (this.environment.name === "ssr") for (const m of modules) this.environment.moduleGraph.invalidateModule(m);
      return [];
    },
  };
}

// npm run demo（监听 0.0.0.0）时把局域网地址写进页面：桌码二维码、手机扫码打开都用这个地址。
function lanOrigin() {
  let origin = "";
  return {
    name: "txj-lan-origin",
    apply: "serve",
    configureServer(server) {
      server.httpServer?.once("listening", () => {
        const host = server.config.server.host;
        if (host !== true && host !== "0.0.0.0") return;
        const ip = Object.values(os.networkInterfaces())
          .flat()
          .find((a) => a && a.family === "IPv4" && !a.internal)?.address;
        const { port } = server.httpServer.address();
        if (ip) origin = `http://${ip}:${port}`;
        if (ip) console.log(`\n  手机扫码地址: ${origin}/   评委导航页: ${origin}/guide.html\n`);
      });
    },
    transformIndexHtml(html) {
      return origin ? html.replace("<head>", `<head><script>window.__LAN_ORIGIN__=${JSON.stringify(origin)}</script>`) : html;
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), lanOrigin(), backend()],
  server: { watch: { ignored: ["**/.env", "**/data/**"] } },
  build: { sourcemap: false, chunkSizeWarningLimit: 1500 },
});
