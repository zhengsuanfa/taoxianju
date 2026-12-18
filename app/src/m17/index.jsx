// #17 扫码点单 · 页面路由
//   顾客手机端：m/menu（?t=06 桌码 / ?mode=pack 打包自取）、m/chat 问小陶、m/checkout 确认订单、m/order/:id 订单详情、m/orders 我的订单
//   店主工作台：w/kitchen 后厨看板、w/menu 菜单管理（改价、售罄）、w/tables 桌码
import { MenuPage } from "./Menu.jsx";
import { ChatPage } from "./Chat.jsx";
import { CheckoutPage } from "./Checkout.jsx";
import { OrderPage, OrdersPage } from "./Order.jsx";
import { KitchenPage } from "./Kitchen.jsx";
import { MenuAdminPage } from "./MenuAdmin.jsx";
import { TablesPage } from "./Tables.jsx";
import "./m17.css";

export const routes = [
  { path: "m/menu", title: "扫码点菜", page: MenuPage, pad: false },
  { path: "m/chat", title: "问小陶", page: ChatPage, pad: false },
  { path: "m/checkout", title: "确认订单", page: CheckoutPage },
  { path: "m/order/:id", title: "订单详情", page: OrderPage },
  { path: "m/orders", title: "我的订单", page: OrdersPage },
  { path: "w/kitchen", title: "后厨看板", page: KitchenPage },
  { path: "w/menu", title: "菜单管理", page: MenuAdminPage },
  { path: "w/tables", title: "桌码", page: TablesPage },
];
