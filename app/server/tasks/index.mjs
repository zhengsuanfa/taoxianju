// 模型任务注册表（/api/ai/task/<名称>）：每题一个文件，提示词与后处理都在服务端。
// 任务形如 { "名称": { run(input, ctx) => 结果对象, stream?(input, ctx) => 异步迭代器 } }
// ctx: { chat(opts), stream(opts), image(opts), parseJson(text), fail(message), signal, cfg }
// 业务路由（server/routes/*.mjs）也可以直接 import { chat } from "../saig.mjs" 调用模型，失败时回到规则版本。
import ping from "./ping.mjs";
import t17 from "./t17.mjs";
import t18 from "./t18.mjs";
import t19 from "./t19.mjs";
import t20 from "./t20.mjs";
import t21 from "./t21.mjs";

export const tasks = { ...ping, ...t17, ...t18, ...t19, ...t20, ...t21 };
