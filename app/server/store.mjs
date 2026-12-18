// 服务端数据存储：每个集合一个 JSON 文件（data/<集合>.json），内存里一份、每次改动同步落盘（先写临时文件再改名）。
// 数据量小（几百到几千条），同步写足够快，也不怕进程被杀时写坏文件。
// 状态挂在 globalThis 上：开发时 Vite 热更新会重新加载本模块，新旧模块共用同一份数据，避免互相覆盖。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./config.mjs";

export const DATA_DIR = path.resolve(process.env.TXJ_DATA_DIR || path.join(ROOT, "data"));

const G = (globalThis.__txjStore ||= { cols: new Map(), seeders: new Map() });

function file(name) {
  return path.join(DATA_DIR, name + ".json");
}

function persist(name, rows) {
  mkdirSync(DATA_DIR, { recursive: true });
  const f = file(name);
  const tmp = f + "." + process.pid + ".tmp";
  writeFileSync(tmp, JSON.stringify(rows));
  renameSync(tmp, f);
}

/** 注册一个集合的种子数据（首次启动、或「重置演示数据」时调用） */
export function seeder(name, fn) {
  G.seeders.set(name, fn);
}

function load(name) {
  if (G.cols.has(name)) return G.cols.get(name);
  let rows = null;
  if (existsSync(file(name))) {
    try {
      rows = JSON.parse(readFileSync(file(name), "utf8"));
    } catch (e) {
      console.warn(`[store] ${name}.json 读取失败，按种子数据重建`, e.message);
    }
  }
  if (!Array.isArray(rows)) {
    const seed = G.seeders.get(name);
    rows = seed ? seed() : [];
    persist(name, rows);
  }
  G.cols.set(name, rows);
  return rows;
}

const clone = (x) => (x == null ? x : structuredClone(x));

/** 集合：所有方法返回副本，改动必须经过 insert/update/remove，保证落盘 */
export function col(name) {
  return {
    name,
    all(filter) {
      const rows = load(name);
      return clone(filter ? rows.filter(filter) : rows);
    },
    find(filter) {
      return clone(load(name).find(filter));
    },
    get(id) {
      return clone(load(name).find((r) => r.id === id));
    },
    count(filter) {
      const rows = load(name);
      return filter ? rows.filter(filter).length : rows.length;
    },
    insert(doc) {
      const rows = load(name);
      if (doc.id && rows.some((r) => r.id === doc.id)) throw new Error(`${name} 已存在 ${doc.id}`);
      rows.push(clone(doc));
      persist(name, rows);
      return clone(doc);
    },
    insertMany(docs) {
      const rows = load(name);
      rows.push(...docs.map(clone));
      persist(name, rows);
      return docs.length;
    },
    /** patch 可以是对象，也可以是 (旧文档) => 新文档 */
    update(id, patch) {
      const rows = load(name);
      const i = rows.findIndex((r) => r.id === id);
      if (i < 0) return null;
      const next = typeof patch === "function" ? patch(clone(rows[i])) : { ...rows[i], ...patch };
      rows[i] = clone(next);
      persist(name, rows);
      return clone(next);
    },
    remove(filter) {
      const rows = load(name);
      const keep = rows.filter((r) => !filter(r));
      const n = rows.length - keep.length;
      if (n) {
        rows.length = 0;
        rows.push(...keep);
        persist(name, rows);
      }
      return n;
    },
    /** 用 rows 替换满足 filter 的那部分（重置某一题的演示数据时用） */
    replace(filter, docs) {
      const rows = load(name);
      const keep = rows.filter((r) => !filter(r));
      rows.length = 0;
      rows.push(...keep, ...docs.map(clone));
      persist(name, rows);
    },
    reseed() {
      const seed = G.seeders.get(name);
      const rows = seed ? seed() : [];
      G.cols.set(name, rows);
      persist(name, rows);
      return rows.length;
    },
  };
}

/** 计数器（订单号等），按 key 自增 */
export function nextSeq(key, start = 1) {
  const c = col("counters");
  const cur = c.get(key);
  const n = cur ? cur.n + 1 : start;
  if (cur) c.update(key, { n });
  else c.insert({ id: key, n });
  return n;
}

/** 删除全部数据文件（测试用） */
export function wipe() {
  G.cols.clear();
  rmSync(DATA_DIR, { recursive: true, force: true });
}

export const uid = (p = "") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
