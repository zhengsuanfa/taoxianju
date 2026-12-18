// 编辑器共用：读取一件成品、维护草稿、保存为新版本、恢复历史版本、导出前自动保存。
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";
import { toast } from "../ui/kit.jsx";
import { useStudio, useFonts, renderCtx } from "./data.js";
import { buildDoc } from "./scene.js";
import { preflight } from "./preflight.js";
import { textIssues, syncPriceText, sumMismatch } from "./rules.js";

const pick = (r) => ({ texts: r.texts, prices: r.prices, items: r.items, copy: r.copy, options: r.options });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function usePiece(piece) {
  const s = useStudio();
  const row = piece === "bundle" ? s.bundle : s.pieces?.find((p) => p.piece === piece) || null;
  const [draft, setDraft] = useState(null);
  const [base, setBase] = useState(null); // 草稿是在哪一版上改的 { piece, version, data }
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(null);
  const dirty = Boolean(base && draft && !same(base.data, draft));

  // 服务端版本变了（自己保存成功、别的窗口保存、恢复版本）：没有未保存修改就跟上；有修改就提示冲突，不覆盖
  useEffect(() => {
    if (!row) return;
    if (!base || base.piece !== row.piece || !dirty) {
      setBase({ piece: row.piece, version: row.version, data: pick(row) });
      setDraft(pick(row));
      setConflict(null);
    } else if (row.version !== base.version) setConflict(`这件成品在别处保存到了第 ${row.version} 版，你的修改是在第 ${base.version} 版上做的。`);
  }, [row?.piece, row?.version]);

  const cur = useMemo(() => (row && draft ? { ...row, ...draft } : row), [row, draft]);
  const menu = s.menu.items;
  // 版式要用字体量字宽，字体加载完再生成
  const fonts = useFonts();
  const doc = useMemo(() => (fonts.ready && cur && cur.kind !== "copy" ? buildDoc(cur, renderCtx()) : null), [cur, fonts.ready]);

  const set = useCallback((part, key, value) => setDraft((d) => ({ ...d, [part]: key == null ? value : { ...(d?.[part] || {}), [key]: value } })), []);

  /** 每个文字字段的问题（红线词、个人信息） */
  const issues = useMemo(() => {
    const out = {};
    if (!cur) return out;
    for (const [k, v] of Object.entries(cur.texts || {})) {
      const x = textIssues(v);
      if (x.length) out["texts." + k] = x;
    }
    for (const it of cur.items || [])
      for (const f of ["name", "desc"]) {
        const x = textIssues(it[f]);
        if (x.length) out[`items.${it.id}.${f}`] = x;
      }
    if (cur.copy) {
      for (const f of ["title", "body"]) {
        const x = textIssues(cur.copy[f]);
        if (x.length) out["copy." + f] = x;
      }
      const t = (cur.copy.tags || []).flatMap((tag) => textIssues(tag));
      if (t.length) out["copy.tags"] = t;
    }
    return out;
  }, [cur]);
  const blocked = Object.keys(issues).length > 0;

  /** 价格同步自当前菜单：价格快照、菜单条目、文字里的价格一起改成菜单价 */
  const syncPrices = useCallback(() => {
    if (!menu || !cur) return 0;
    let n = 0;
    setDraft((d) => {
      const next = { ...d };
      if (d.prices) {
        next.prices = { ...d.prices };
        for (const k of Object.keys(d.prices)) {
          const m = menu.find((x) => x.id === k);
          if (m && m.price !== d.prices[k]) {
            next.prices[k] = m.price;
            n++;
          }
        }
      }
      if (d.items) {
        const keep = d.items.filter((it) => menu.some((m) => m.id === it.id));
        const add = menu.filter((m) => !d.items.some((it) => it.id === m.id));
        next.items = [...keep, ...add].map((it) => {
          const m = menu.find((x) => x.id === it.id);
          if (m.price !== it.price || m.name !== it.name) n++;
          return { id: m.id, key: m.key, name: m.name, desc: it.desc ?? m.desc, price: m.price, cat: m.cat };
        });
        if (keep.length !== d.items.length || add.length) n++;
      }
      if (d.texts) {
        next.texts = { ...d.texts };
        for (const [k, v] of Object.entries(d.texts)) {
          const t = syncPriceText(v, menu);
          if (t !== v) {
            next.texts[k] = t;
            n++;
          }
        }
        for (const x of sumMismatch(cur.piece, next.texts, menu)) {
          next.texts[x.field] = x.fix;
          n++;
        }
      }
      if (d.copy) {
        const body = syncPriceText(d.copy.body, menu), title = syncPriceText(d.copy.title, menu);
        if (body !== d.copy.body || title !== d.copy.title) {
          next.copy = { ...d.copy, body, title };
          n++;
        }
        const sm = sumMismatch(cur.piece, { title: next.copy.title }, menu);
        if (sm.length) next.copy = { ...next.copy, title: sm[0].fix };
      }
      return next;
    });
    return n;
  }, [menu, cur]);

  const save = useCallback(
    async (note = "") => {
      if (!row || !draft) return null;
      if (blocked) {
        toast("有违规用词或个人信息，改掉后才能保存", "bad");
        return null;
      }
      if (!dirty) return row;
      setSaving(true);
      try {
        const j = await api.put("studio/piece/" + row.piece, { baseVersion: base?.version ?? row.version, ...draft, note });
        setBase({ piece: j.piece.piece, version: j.piece.version, data: pick(j.piece) });
        setDraft(pick(j.piece));
        s.replace(j.piece);
        setConflict(null);
        toast(`已保存为第 ${j.piece.version} 版`, "ok");
        return j.piece;
      } catch (e) {
        if (e.status === 409) setConflict(e.message);
        toast(e.message, "bad");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [row, draft, dirty, blocked, s, base],
  );

  const restore = useCallback(
    async (version) => {
      try {
        const j = await api.post(`studio/piece/${row.piece}/restore`, { version });
        s.replace(j.piece);
        toast(`已恢复第 ${version} 版的内容（存为第 ${j.piece.version} 版）`, "ok");
      } catch (e) {
        toast(e.message, "bad");
      }
    },
    [row, s],
  );

  // 撤销：回到服务端当前版本
  const discard = useCallback(() => {
    if (!row) return;
    setBase({ piece: row.piece, version: row.version, data: pick(row) });
    setDraft(pick(row));
    setConflict(null);
  }, [row]);

  // Ctrl / ⌘ + S 保存
  useEffect(() => {
    const k = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [save]);

  // 有未保存修改时离开页面提醒
  useEffect(() => {
    if (!dirty) return;
    const k = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    addEventListener("beforeunload", k);
    return () => removeEventListener("beforeunload", k);
  }, [dirty]);

  return { s, row, cur, draft, doc, menu, set, setDraft, dirty, saving, save, restore, discard, issues, blocked, syncPrices, conflict };
}

/** 检查结果（随草稿实时更新） */
export function usePreflight(doc, cur, menu, outDpi) {
  return useMemo(() => (doc && cur ? preflight(doc, cur, menu, { outDpi }) : null), [doc, cur, menu, outDpi]);
}

export const issueText = (list) =>
  list
    .map((h) => (h.type === "redline" ? `「${h.word}」属于${h.kind}，不能用` : `疑似${h.kind}「${h.word}」，门店物料不写个人信息`))
    .filter((v, i, a) => a.indexOf(v) === i)
    .join("；");
