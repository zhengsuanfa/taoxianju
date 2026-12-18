// 实时推送：服务端事件流（SSE）。顾客菜单订阅「menu:店铺」，后厨订阅「kitchen:店铺」，
// 店主订阅「owner:店主」（差评提醒等），顾客订单页订阅「order:订单号」。
// 订阅表挂在 globalThis 上，开发热更新后旧连接仍能收到消息。
const G = (globalThis.__txjBus ||= { subs: new Set(), seq: 0 });

/** 发布事件到某个主题 */
export function publish(topic, type, data = {}) {
  const ev = { id: ++G.seq, topic, type, data, at: Date.now() };
  for (const s of G.subs) if (s.topics.has(topic)) s.send(ev);
  return ev;
}

export function listeners(topic) {
  let n = 0;
  for (const s of G.subs) if (s.topics.has(topic)) n++;
  return n;
}

/** 建立一个 SSE 响应；signal 断开时自动退订 */
export function subscribe(topics, signal, hello = {}) {
  const enc = new TextEncoder();
  let ctrl, timer;
  const sub = {
    topics: new Set(topics),
    send(ev) {
      try {
        ctrl?.enqueue(enc.encode(`id: ${ev.id}\ndata: ${JSON.stringify(ev)}\n\n`)); // 统一走 message 事件，类型在 ev.type 里
      } catch {
        close();
      }
    },
  };
  function close() {
    clearInterval(timer);
    G.subs.delete(sub);
    try {
      ctrl?.close();
    } catch {}
  }
  const body = new ReadableStream({
    start(c) {
      ctrl = c;
      G.subs.add(sub);
      c.enqueue(enc.encode(`retry: 2000\ndata: ${JSON.stringify({ type: "hello", topic: "", data: { topics, ...hello }, at: Date.now() })}\n\n`));
      // 每 20 秒一次心跳，防止代理断开空闲连接
      timer = setInterval(() => {
        try {
          c.enqueue(enc.encode(`: ping ${Date.now()}\n\n`));
        } catch {
          close();
        }
      }, 20000);
    },
    cancel: close,
  });
  signal?.addEventListener("abort", close);
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
      connection: "keep-alive",
    },
  });
}
