// 模型配置集中在这里：先读进程环境变量，再读项目根目录的 .env（不提交到 Git），
// 本机开发时两者都没有密钥，再尝试 macOS 钥匙串。密钥只在服务端使用，不会发给前端，也不会打印。
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith("#")) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

function fromKeychain(account, service) {
  if (process.platform !== "darwin") return "";
  try {
    return execFileSync("security", ["find-generic-password", "-a", account, "-s", service, "-w"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    }).trim();
  } catch {
    return "";
  }
}

let cached;
export function loadConfig({ env = process.env, fresh = false } = {}) {
  if (cached && !fresh) return cached;
  const file = parseEnvFile(path.join(ROOT, ".env"));
  const get = (k) => (env[k] !== undefined && env[k] !== "" ? env[k] : file[k]);

  // 供应商：默认 SAIG（OpenAI 兼容）。保留通用 LLM_* 变量，方便换成其他 OpenAI 兼容服务。
  let apiKey = get("SAIG_API_KEY") || get("LLM_API_KEY") || "";
  let keySource = apiKey ? (env.SAIG_API_KEY || env.LLM_API_KEY ? "env" : ".env") : "";
  // macOS 钥匙串：账户名和服务名都由环境变量给出，代码里不写任何个人账户名；两者缺一就不读钥匙串。
  const kcAccount = get("SAIG_KEYCHAIN_ACCOUNT"), kcService = get("SAIG_KEYCHAIN_SERVICE");
  if (!apiKey && get("SAIG_KEYCHAIN") !== "off" && kcAccount && kcService) {
    apiKey = fromKeychain(kcAccount, kcService);
    if (apiKey) keySource = "keychain";
  }
  const model = get("SAIG_MODEL") || get("LLM_MODEL") || "qwen4-max";
  const num = (k, d) => (Number.isFinite(+get(k)) && get(k) !== undefined ? +get(k) : d);

  cached = {
    provider: get("AI_PROVIDER") || "saig",
    baseUrl: (get("SAIG_BASE_URL") || get("LLM_BASE_URL") || "https://llm.markyin.com/v1").replace(/\/+$/, ""),
    model,
    fastModel: get("SAIG_FAST_MODEL") || model,
    visionModel: get("SAIG_VISION_MODEL") || model,
    imageModel: get("SAIG_IMAGE_MODEL") || "qwen-image-2.0",
    apiKey,
    keySource,
    disabled: get("SAIG_DISABLED") === "1",
    timeoutMs: num("SAIG_TIMEOUT_MS", 45000),
    streamTimeoutMs: num("SAIG_STREAM_TIMEOUT_MS", 60000),
    visionTimeoutMs: num("SAIG_VISION_TIMEOUT_MS", 60000),
    imageTimeoutMs: num("SAIG_IMAGE_TIMEOUT_MS", 60000),
    maxConcurrency: num("SAIG_MAX_CONCURRENCY", 4),
    maxQueue: num("SAIG_MAX_QUEUE", 24),
    rateLimitPerMin: num("SAIG_RATE_LIMIT_PER_MIN", 90),
    maxBodyBytes: num("SAIG_MAX_BODY_BYTES", 6 * 1024 * 1024),
  };
  return cached;
}

// 给页面和日志看的配置摘要：不含密钥
export function publicConfig(cfg = loadConfig()) {
  return {
    configured: Boolean(cfg.apiKey) && !cfg.disabled,
    provider: cfg.provider,
    model: cfg.model,
    fastModel: cfg.fastModel,
    visionModel: cfg.visionModel,
    imageModel: cfg.imageModel,
    baseHost: new URL(cfg.baseUrl).host,
    keySource: cfg.keySource || "none",
  };
}
