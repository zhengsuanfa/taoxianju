// #18 店主语音记账和备料建议 · 页面路由
//   o/voice          语音录入（手机，18.01）
//   o/voice/check    拆分核对（18.02）
//   o/voice/saved    入账完成（18.03）
//   w/ledger         经营账本：日报 / 周报 / 备料建议（电脑，18.04–18.07），?tab=day|week|prep&date=
//   w/ledger/test    10 句语音记账测试（验收）
import { VoicePage } from "./Voice.jsx";
import { CheckPage } from "./Check.jsx";
import { SavedPage } from "./Saved.jsx";
import { LedgerPage } from "./Ledger.jsx";
import { TestPage } from "./Test.jsx";

export const routes = [
  { path: "o/voice", title: "语音记账", page: VoicePage },
  { path: "o/voice/check", title: "核对账目", page: CheckPage },
  { path: "o/voice/saved", title: "记账完成", page: SavedPage },
  { path: "w/ledger", title: "经营账本", page: LedgerPage },
  { path: "w/ledger/test", title: "10 句语音记账测试", page: TestPage },
];
