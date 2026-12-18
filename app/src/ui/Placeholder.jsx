import React from "react";
import { Empty } from "./kit.jsx";

export function Placeholder({ n, title }) {
  return (
    <Empty title={`#${n} ${title}`}>
      页面开发中。<a href="#/">返回演示目录</a>
    </Empty>
  );
}
