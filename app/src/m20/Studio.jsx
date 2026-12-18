// #20 门店图文首页（设计稿 20.01 门店物料 / 20.02 小红书图文）：
//   海报与菜单 = 3 件印刷品卡片（预览、规格、印前状态、打开编辑）；
//   小红书图文 = 6 张图文卡片（缩略图、配文、发布前检查）+ 六图合发文案 + 一键打包下载。
import React, { useMemo, useState } from "react";
import { Download, Copy, ShieldCheck, Pencil, Maximize2, RefreshCw, WifiOff } from "lucide-react";
import { go } from "../lib/router.js";
import { Btn, Chip, Empty, Loading, toast } from "../ui/kit.jsx";
import { OwnerShell } from "../ui/owner.jsx";
import { useStudio, renderCtx } from "./data.js";
import { buildDoc, SPECS, viewIndex } from "./scene.js";
import { preflight } from "./preflight.js";
import { Preview, FontGate, StudioTabs, ReadyChip } from "./parts.jsx";
import { exportPostsZip, download, copyText } from "./exporter.js";
import { api } from "../lib/api.js";
import "./studio.css";

/** 成品 + 当前菜单 → 图层文档与检查结果 */
export function useDocs(pieces, menu) {
  return useMemo(() => {
    const ctx = renderCtx();
    return (pieces || []).map((row) => {
      const doc = buildDoc(row, ctx);
      return { row, doc, pf: preflight(doc, row, menu) };
    });
  }, [pieces, menu]);
}

function Shell({ path, children, actions }) {
  return (
    <OwnerShell title="门店图文" sub="海报、菜单与小红书图文" path={path} tabs={<StudioTabs path={path} />} actions={actions}>
      {children}
    </OwnerShell>
  );
}

function StateBlock({ s }) {
  if (s.error)
    return (
      <Empty icon="xiaotao" title={s.error.status === 0 || !navigator.onLine ? "网络断开了" : "没有读到门店图文"}>
        <span className="s20-emsg">{s.error.message}</span>
        <Btn variant="ghost" onClick={s.reload}>
          <RefreshCw size={16} /> 重试
        </Btn>
      </Empty>
    );
  return <Loading label="正在读取门店物料…" />;
}

export function NoPieces() {
  return (
    <Empty icon="shop" title="这家店还没有门店物料">
      <span className="s20-emsg">门店图文现在只给陶仙居做了 9 件示例成品（2 张海报、1 张菜单、6 张图文）。其他店铺的数据互不可见。</span>
    </Empty>
  );
}

function MenuNote({ menu }) {
  if (menu.error)
    return (
      <span className="s20-note is-warn">
        <WifiOff size={15} /> 菜单读取失败，价格暂时无法核对
      </span>
    );
  if (!menu.items) return null;
  return (
    <span className="s20-note">
      价格同步自当前菜单（{menu.items.length} 项）{menu.changedAt ? " · 菜单刚刚有变动，已重新核对" : ""}
    </span>
  );
}

export function StudioPage({ path }) {
  const s = useStudio();
  return (
    <Shell path={path} actions={<MenuNote menu={s.menu} />}>
      {!s.pieces ? (
        <StateBlock s={s} />
      ) : !s.pieces.length ? (
        <NoPieces />
      ) : (
        <FontGate>
          <PrintGrid s={s} />
        </FontGate>
      )}
    </Shell>
  );
}

function PrintGrid({ s }) {
  const docs = useDocs(s.pieces?.filter((p) => p.kind === "print"), s.menu.items);
  return (
    <div className="s20-prints">
      {docs.map(({ row, doc, pf }) => {
        const sp = SPECS[row.piece];
        return (
          <article key={row.piece} className="s20-pcard">
            <button className="s20-pcard__pv" onClick={() => go("w/studio/print/" + row.piece)} aria-label={"编辑 " + row.meta.name}>
              <Preview doc={doc} trimOnly label={row.meta.name + " 预览"} />
            </button>
            <div className="s20-pcard__b">
              <div className="s20-pcard__t">
                <h2>{row.meta.short}</h2>
                <Chip tone="soft">{row.piece === "menu" ? "菜单 · " + sp.spec : sp.spec}</Chip>
                <ReadyChip pf={pf} />
              </div>
              <p className="s20-pcard__m">
                {doc.trim.w} × {doc.trim.h} mm · 出血 {doc.bleed} mm · 第 {row.version} 版
              </p>
              <div className="s20-pcard__a">
                <Btn size="sm" onClick={() => go("w/studio/print/" + row.piece)}>
                  <Pencil size={15} /> 打开编辑
                </Btn>
                <Btn size="sm" variant="ghost" onClick={() => go("w/studio/view/" + viewIndex(row.piece))}>
                  <Maximize2 size={15} /> 看大图
                </Btn>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function PostsPage({ path }) {
  const s = useStudio();
  const [busy, setBusy] = useState("");
  const posts = s.pieces?.filter((p) => p.kind === "post");
  async function zip(docs) {
    const blocked = docs.filter((d) => d.pf.block);
    if (blocked.length) return toast(`${blocked.map((d) => d.row.meta.short).join("、")} 有违规用词或缺少 AI 标识，改好后再下载`, "bad");
    setBusy("正在准备…");
    try {
      const sources = await api.get("studio/sources").catch(() => null);
      const f = await exportPostsZip(posts, s.bundle, sources, setBusy);
      download(f.name, f.bytes, f.mime);
      const bad = Object.values(f.exported).filter((x) => !x.ok).length;
      toast(bad ? `已下载，但有 ${bad} 张图片的隐式标识读回失败` : "已下载 6 张图 + 文案 + 标识说明（隐式标识已读回核对）", bad ? "bad" : "ok");
    } catch (e) {
      toast("打包失败：" + e.message, "bad");
    } finally {
      setBusy("");
    }
  }
  return (
    <Shell path={path} actions={<MenuNote menu={s.menu} />}>
      {!posts ? (
        <StateBlock s={s} />
      ) : !posts.length ? (
        <NoPieces />
      ) : (
        <FontGate>
          <PostGrid s={s} posts={posts} busy={busy} onZip={zip} />
        </FontGate>
      )}
    </Shell>
  );
}

function PostGrid({ s, posts, busy, onZip }) {
  const docs = useDocs(posts, s.menu.items);
  const b = s.bundle?.copy;
  const ready = docs.filter((d) => d.pf.ready).length;
  async function copyBundle() {
    try {
      await navigator.clipboard.writeText(copyText(b));
      toast("合发文案已复制", "ok");
    } catch {
      toast("浏览器不允许写剪贴板，请在编辑页手动复制", "bad");
    }
  }
  return (
    <>
      <div className="s20-bundle">
        <div className="s20-bundle__t">
          <b>六图合发</b>
          <span className="s20-bundle__h">{b?.title}</span>
          <span className="muted s20-bundle__x">{b?.body?.split("\n")[0]}</span>
        </div>
        <Chip tone={ready === docs.length ? "green" : "orange"}>
          {ready} / {docs.length} 张可发布
        </Chip>
        <Btn size="sm" variant="ghost" onClick={() => go("w/studio/post/0")}>
          <Pencil size={15} /> 编辑合发文案
        </Btn>
        <Btn size="sm" variant="ghost" onClick={copyBundle} disabled={!b}>
          <Copy size={15} /> 复制
        </Btn>
        <Btn size="sm" onClick={() => onZip(docs)} disabled={Boolean(busy)} aria-busy={Boolean(busy)}>
          <Download size={15} /> {busy || "下载 6 张 + 文案（ZIP）"}
        </Btn>
      </div>
      <div className="s20-posts">
        {docs.map(({ row, doc, pf }) => {
          const n = row.meta.n;
          return (
            <article key={row.piece} className="s20-post">
              <button className="s20-post__pv" onClick={() => go("w/studio/view/" + viewIndex(row.piece))} aria-label={`看大图：${row.meta.short}`}>
                <Preview doc={doc} trimOnly label={`图文 0${n} 预览`} />
              </button>
              <div className="s20-post__b">
                <div className="s20-post__c">
                  <Chip tone={n === 1 ? "blue" : "soft"}>{n === 1 ? "01 封面" : `正文图 0${n}`}</Chip>
                  <ReadyChip pf={pf} print={false} />
                </div>
                <h3>{row.copy?.title}</h3>
                <p>{row.copy?.body}</p>
                <div className="s20-post__a">
                  <button className="s20-link" onClick={() => go("w/studio/post/" + n)}>
                    编辑图文 ›
                  </button>
                  <button className="s20-link" onClick={() => go("w/studio/view/" + viewIndex(row.piece))}>
                    查看原图 ›
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <p className="s20-foot">
        <ShieldCheck size={15} /> 每张图右下角带「AI 生成」标识（不能关闭），下载的 PNG 里写有 AIGC 隐式标识；配文为门店口吻，不写食客评价。
      </p>
    </>
  );
}
