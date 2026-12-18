// #21 老顾客复购助手（街坊会员）· 页面路由
//   顾客手机端：m/club 入会 / 街坊卡，m/club/coupon/:id 生日券，m/club/redeem/:orderId 核销详情，
//              m/club/remind 到店提醒（同意 / 退订），m/club/inbox 我收到的提醒，m/club/points 积分流水，m/club/rules 会员规则与隐私
//   店主工作台：w/members 会员复购（复购率、到店提醒发送、会员名单与同意审计）
import { ClubPage } from "./Club.jsx";
import { CouponPage, RedeemPage } from "./Coupon.jsx";
import { RemindPage, InboxPage } from "./Remind.jsx";
import { RulesPage, PointsPage } from "./Info.jsx";
import { MembersPage } from "./Members.jsx";

export const routes = [
  { path: "m/club", title: "街坊会员", page: ClubPage },
  { path: "m/club/coupon/:id", title: "生日券详情", page: CouponPage },
  { path: "m/club/redeem/:orderId", title: "核销详情", page: RedeemPage },
  { path: "m/club/remind", title: "到店提醒", page: RemindPage },
  { path: "m/club/inbox", title: "我收到的提醒", page: InboxPage, pad: false },
  { path: "m/club/points", title: "积分明细", page: PointsPage, pad: false },
  { path: "m/club/rules", title: "会员规则与隐私", page: RulesPage },
  { path: "w/members", title: "会员复购", page: MembersPage },
];
