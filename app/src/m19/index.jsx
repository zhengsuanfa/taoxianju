// #19 外卖评价回复助手 · 页面路由
//   w/reviews              评价管理（分类、筛选、导入、模拟收到新评价）
//   w/reviews/accuracy     分类准确率（50 条样本 + 20 条留出集）
//   w/reviews/:id          回复助手（草稿 → 预览 → 店主确认 → 模拟回执）
//   o/alerts               差评提醒（手机，实时）
//   o/review/:id           核对草稿（手机）
//   o/review/:id/approve   确认发送回复（手机）
import { ReviewsPage } from "./Reviews.jsx";
import { ReplyPage } from "./Reply.jsx";
import { AccuracyPage } from "./Accuracy.jsx";
import { AlertsPage, PhoneReview, PhoneApprove } from "./Phone.jsx";

export const routes = [
  { path: "w/reviews", title: "评价管理", page: ReviewsPage },
  { path: "w/reviews/accuracy", title: "分类准确率", page: AccuracyPage },
  { path: "w/reviews/:id", title: "回复助手", page: ReplyPage },
  { path: "o/alerts", title: "差评提醒", page: AlertsPage },
  { path: "o/review/:id", title: "核对草稿", page: PhoneReview },
  { path: "o/review/:id/approve", title: "确认发送回复", page: PhoneApprove },
];
