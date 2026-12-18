// #20 门店图文 · 页面路由
//   w/studio            20.01 海报与菜单（3 件印刷品）
//   w/studio/posts      20.02 小红书图文（6 张）
//   w/studio/print/:id  印刷品编辑器（文字图层、印前检查、导出 PDF / SVG / JSON / PNG）
//   w/studio/post/:n    图文编辑（画面文字、配文、AI 改写、复制、下载）；n = 0 为六图合发文案
//   w/studio/view/:n    20.03–20.11 大图浏览
//   w/studio/audit      AI 标识与素材来源（标识检查、素材来源表）
import { lazy } from "react";

const load = () => import("./pages.jsx");
const page = (name) => lazy(() => load().then((m) => ({ default: m[name] })));
const StudioPage = page("StudioPage");
const PostsPage = page("PostsPage");
const PrintEditorPage = page("PrintEditorPage");
const PostEditorPage = page("PostEditorPage");
const ViewerPage = page("ViewerPage");
const AuditPage = page("AuditPage");

export const routes = [
  { path: "w/studio", title: "门店图文", page: StudioPage },
  { path: "w/studio/posts", title: "小红书图文", page: PostsPage },
  { path: "w/studio/print/:id", title: "印刷品编辑", page: PrintEditorPage },
  { path: "w/studio/post/:n", title: "图文编辑", page: PostEditorPage },
  { path: "w/studio/view/:n", title: "图文大图", page: ViewerPage, pad: false },
  { path: "w/studio/audit", title: "AI 标识与素材来源", page: AuditPage },
];
