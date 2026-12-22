import assert from "node:assert/strict";
const origin = process.env.APP_URL || "http://localhost:8787";
const { defaults } = await import("../src/game.ts");
const cfg = defaults();
cfg.title = "Challenge";
cfg.approval = true;
cfg.capacity = 1;
const code = "ABC" + Date.now();
const create = () =>
  fetch(origin + "/api/create", {
    method: "POST",
    body: JSON.stringify({ cfg, code, name: "Host", rating: "" }),
  });
const { token } = await (await create()).json();
assert(token);
assert.equal((await create()).status, 409);
const sockets = [];
async function client(hello) {
  const ws = new WebSocket(origin.replace("http", "ws") + "/api/room/" + code);
  sockets.push(ws);
  const messages = [];
  ws.onmessage = (e) => messages.push(JSON.parse(e.data));
  ws.onopen = () => ws.send(JSON.stringify(hello));
  async function until(predicate) {
    for (let n = 0; n < 80; n++) {
      const match = messages.find(predicate);
      if (match) return match;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw Error("No expected state");
  }
  return {
    until,
    send: async (action) => {
      await new Promise((r) => setTimeout(r, 80));
      ws.send(JSON.stringify(action));
    },
  };
}
try {
  const host = await client({ token });
  await host.until((m) => m.role === "host");
  const viewer = await client({ name: "Viewer", rating: "800" });
  const waiting = await viewer.until((m) => m.queued);
  assert.equal(waiting.role, "watch");
  assert(!JSON.stringify(waiting).includes(token));
  const extra = await client({ name: "Extra", rating: "" });
  await extra.until((m) => m.error);
  const id = waiting.queue[0].id;
  await host.send({ type: "approve", id });
  await viewer.until((m) => m.queue?.[0]?.approved);
  await host.send({ type: "select", id });
  await viewer.until((m) => m.role === "guest");
  const watch = await client({ watch: true });
  const snapshot = await watch.until((m) => m.role === "watch");
  await watch.send({ type: "ready", seq: snapshot.game.seq });
  await watch.until((m) => m.error);
  await viewer.send({ type: "pause" });
  await viewer.until((m) => m.error);
  console.log(
    "Room collision, approval queue, capacity, spectator and host authorization passed",
  );
} finally {
  for (const s of sockets) s.close();
}
