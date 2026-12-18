// 桌码：01–12 桌和「打包自取」二维码，指向 #/m/menu?t=NN（打包 ?mode=pack）；可打印 A6 桌牌。
// npm run demo 启动时用局域网地址生成（window.__LAN_ORIGIN__），同一 Wi-Fi 下手机微信扫一扫即可打开。
import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Printer, ExternalLink } from "lucide-react";
import { cx, Btn, Chip, Empty, Loading, Tell } from "../ui/kit.jsx";
import { OwnerShell, SubTabs, Card, useOwner } from "../ui/owner.jsx";
import { phoneUrl, LAN } from "../ui/mobile.jsx";
import { api } from "../lib/api.js";
import { go } from "../lib/router.js";
import { PrintZone, printNow } from "./parts.jsx";
import { OWNER_TABS, openWindow } from "./Kitchen.jsx";

const PACK = "pack";
const hashOf = (id) => (id === PACK ? "#/m/menu?mode=pack" : `#/m/menu?t=${id}`);

export function TablesPage({ path }) {
  const { owner } = useOwner();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [qr, setQr] = useState({});
  const [printing, setPrinting] = useState([]);

  useEffect(() => {
    api.get("tables/" + owner.shopId).then(setData, setError);
  }, [owner.shopId]);
  const ids = data ? [...data.tables.map((t) => t.id), PACK] : [];
  useEffect(() => {
    if (!data) return;
    let live = true;
    Promise.all(ids.map((id) => QRCode.toDataURL(phoneUrl(hashOf(id)), { width: 360, margin: 1, errorCorrectionLevel: "M", color: { dark: "#10264B", light: "#FFFFFF" } }).then((u) => [id, u]))).then(
      (pairs) => live && setQr(Object.fromEntries(pairs)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const local = !LAN() && /\/\/(127\.|localhost)/.test(location.origin);
  const doPrint = (list) => {
    setPrinting(list);
    printNow("tent");
  };

  return (
    <OwnerShell
      path={path}
      title="桌码"
      sub="扫码点单 · 到店付款"
      actions={
        <Btn size="lg" onClick={() => doPrint(ids)} disabled={!data}>
          <Printer size={16} /> 打印全部桌牌
        </Btn>
      }
      tabs={<SubTabs items={OWNER_TABS} active={2} onChange={(p) => p !== path && go(p)} />}
    >
      {local && (
        <Tell icon="shop" className="m17-lanwarn">
          当前是本机地址（{location.host}），手机扫不开。现场演示请用 <b>npm run demo</b> 启动，二维码会换成局域网地址，手机连同一个 Wi-Fi 即可扫码。
        </Tell>
      )}
      {error ? (
        <Empty title="桌码没有加载出来">{error.message}</Empty>
      ) : !data ? (
        <Loading />
      ) : (
        <div className="m17-tables">
          {ids.map((id) => {
            const t = data.tables.find((x) => x.id === id);
            return (
              <Card key={id} className={cx("m17-tcard", id === PACK && "is-pack")}>
                <div className="m17-tcard__h">
                  <b>{id === PACK ? "打包自取" : `${id} 桌`}</b>
                  {t?.active?.length ? <Chip tone="orange">{t.active.join("、")} 进行中</Chip> : <Chip tone="gray">空闲</Chip>}
                </div>
                {qr[id] ? <img className="m17-tcard__qr" src={qr[id]} alt={`${id === PACK ? "打包自取" : id + " 桌"}点单二维码`} /> : <span className="m17-tcard__qr" />}
                <code className="m17-tcard__url">{phoneUrl(hashOf(id)).replace(/^https?:\/\//, "")}</code>
                <div className="m17-tcard__btns">
                  <Btn variant="ghost" size="sm" onClick={() => openWindow(hashOf(id).slice(2))}>
                    <ExternalLink size={14} /> 打开
                  </Btn>
                  <Btn variant="soft" size="sm" onClick={() => doPrint([id])}>
                    <Printer size={14} /> 打印桌牌
                  </Btn>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <PrintZone>
        {printing.map((id) => (
          <article className="m17-tent" key={id}>
            <img className="m17-tent__logo" src="art/logo-ink.png" alt="陶仙居" />
            <p className="m17-tent__shop">陶仙居鱼籽炸酱面</p>
            <p className="m17-tent__no">{id === PACK ? "打包自取" : `${id} 桌`}</p>
            {qr[id] && <img className="m17-tent__qr" src={qr[id]} alt="" />}
            <p className="m17-tent__t">扫码点单 · 到店付款</p>
            <p className="m17-tent__s">微信扫一扫 · 可问小陶推荐 · 大字版老人也好用</p>
          </article>
        ))}
      </PrintZone>
    </OwnerShell>
  );
}
