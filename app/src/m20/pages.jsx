// 页面与导出代码（pdf-lib、jszip、字体）较大，按需加载：只有打开图文页面时才下载，顾客点单页不受影响。
import { StudioPage, PostsPage } from "./Studio.jsx";
import { PrintEditorPage } from "./PrintEditor.jsx";
import { PostEditorPage } from "./PostEditor.jsx";
import { ViewerPage } from "./Viewer.jsx";
import { AuditPage } from "./Audit.jsx";
import { installHook } from "./exporter.js";

if (typeof window !== "undefined") installHook();

export { StudioPage, PostsPage, PrintEditorPage, PostEditorPage, ViewerPage, AuditPage };
