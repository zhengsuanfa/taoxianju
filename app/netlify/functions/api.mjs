// Netlify Function：把整个后端（/api/app/* 业务接口、/api/ai/* 模型接口）接到同一个 handle(Request)。
// 数据放函数实例的临时目录（/tmp），首次请求按种子数据生成；实例回收后会回到演示初始数据。
// 模型密钥只从 Netlify 环境变量读取（SAIG_API_KEY 等），不进仓库、不进前端。
process.env.TXJ_DATA_DIR ||= "/tmp/txj-data";

let handleP;
export default async (request, context) => {
  handleP ||= import("../../server/api.mjs").then((m) => m.handle);
  const handle = await handleP;
  return handle(request, { ip: context?.ip || "" });
};

export const config = { path: "/api/*" };
