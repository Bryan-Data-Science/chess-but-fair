import { DurableObject } from "cloudflare:workers";
import { z } from "zod";
import {
  apply,
  command,
  digits,
  finish,
  fresh,
  normalize,
  other,
  schema,
  tick,
  turn,
  type Game,
  type Seat,
} from "./game.ts";
interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  LIMITS: DurableObjectNamespace<Limit>;
}
const json = (value: unknown, status = 200) => Response.json(value, { status });
const person = z.object({
  name: z.string().trim().min(1).max(24),
  rating: z.string().regex(/^\d{0,4}$/),
});
type Player = z.infer<typeof person> & {
  id: string;
  token: string;
  approved: boolean;
};
type Data = {
  game: Game;
  host: Player;
  guest?: Player;
  queue: Player[];
  paused: boolean;
  expires: number;
  away: Partial<Record<Seat, number>>;
  stats: { wins: number; losses: number; draws: number; streak: number };
};
const player = (input: unknown): Player => ({
  ...person.parse(input),
  id: crypto.randomUUID(),
  token: crypto.randomUUID(),
  approved: true,
});
function view(p?: Player) {
  if (p)
    return { id: p.id, name: p.name, rating: p.rating, approved: p.approved };
}
const seats = ["host", "guest"] as const;
export class Limit extends DurableObject {
  allow() {
    const db = this.ctx.storage.kv,
      minute = Math.floor(Date.now() / 60000);
    const n =
      db.get<number>("minute") === minute ? db.get<number>("count") || 0 : 0;
    if (n >= 90) return false;
    db.put("minute", minute);
    db.put("count", n + 1);
    return true;
  }
}
export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url),
      [, , path, raw] = url.pathname.split("/");
    if (
      req.headers.has("Origin") &&
      new URL(req.headers.get("Origin")!).host !== url.host
    )
      return json({ error: "Wrong origin" }, 403);
    if (
      !(await env.LIMITS.getByName(
        req.headers.get("CF-Connecting-IP") || "local",
      ).allow())
    )
      return json({ error: "Try again in one minute" }, 429);
    try {
      if (path === "create" && req.method === "POST") {
        const body = await req.json<{ code: string }>();
        for (let i = 0; i < 10; i++) {
          const code = body.code ? normalize(body.code) : digits();
          const token = await env.ROOMS.getByName(code).create(body);
          if (token) return json({ token, code });
          if (body.code) return json({ error: "Code already taken" }, 409);
        }
      }
      const room = env.ROOMS.getByName(normalize(raw));
      if (path === "available")
        return json({ available: await room.available() });
      if (path === "room" && req.headers.get("Upgrade") === "websocket")
        return room.fetch(req);
    } catch {
      return json({ error: "Invalid code, name or starting position" }, 400);
    }
    return json({ error: "Unavailable" }, 404);
  },
};
export class Room extends DurableObject {
  get data() {
    return this.ctx.storage.kv.get<Data>("room");
  }
  available() {
    return (this.data?.expires || 0) <= Date.now();
  }
  create(body: unknown) {
    if (!this.available()) return "";
    const host = player(body),
      game = fresh(z.object({ cfg: schema }).parse(body).cfg);
    for (const ws of this.ctx.getWebSockets()) ws.close(1000);
    this.save({
      host,
      game,
      queue: [],
      paused: false,
      expires: Date.now() + 86400000,
      away: {},
      stats: { wins: 0, losses: 0, draws: 0, streak: 0 },
    });
    return host.token;
  }
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  save(d: Data) {
    const g = d.game,
      now = Date.now(),
      online = this.ctx
        .getWebSockets()
        .filter((w) => w.readyState === 1 && w.deserializeAttachment());
    const deadlines = [d.expires];
    for (const s of seats) {
      if (
        !d[s] ||
        online.some((w) => w.deserializeAttachment().token === d[s]?.token)
      )
        delete d.away[s];
      else d.away[s] ??= now;
    }
    if (g.started && !g.result) {
      if (g.cfg[turn(g)].seconds) deadlines.push(g.stamp + g.times[turn(g)]);
      for (const s of seats)
        if (d.away[s] && g.cfg.abandon)
          deadlines.push(d.away[s]! + g.cfg.abandon * 1000);
    }
    if (g.result && !this.data?.game.result) {
      const stats = d.stats;
      stats[g.winner === "host" ? "wins" : g.winner ? "losses" : "draws"]++;
      stats.streak =
        g.winner === "host"
          ? Math.max(0, stats.streak) + 1
          : g.winner
            ? Math.min(0, stats.streak) - 1
            : 0;
    }
    this.ctx.storage.kv.put("room", d);
    void this.ctx.storage.setAlarm(Math.min(...deadlines));
    for (const w of online) {
      const { token } = w.deserializeAttachment();
      const role = seats.find((s) => d[s]?.token === token) || "watch";
      w.send(
        JSON.stringify({
          game: g,
          role,
          now,
          host: view(d.host),
          guest: view(d.guest),
          away: d.away,
          stats: d.stats,
          paused: d.paused,
          queue: d.queue.map(view),
          queued: d.queue.some((p) => p.token === token),
        }),
      );
    }
  }
  advance(d: Data) {
    const g = tick(d.game, Date.now());
    for (const s of seats)
      if (
        g.started &&
        !g.result &&
        g.cfg.abandon &&
        d.away[s] &&
        Date.now() - d.away[s]! >= g.cfg.abandon * 1000
      )
        finish(g, "Abandonment", Date.now(), other(s));
  }
  alarm() {
    const d = this.data;
    if (!d) return;
    if (d.expires <= Date.now()) {
      this.ctx.storage.kv.delete("room");
      for (const w of this.ctx.getWebSockets()) w.close(1000);
      return;
    }
    this.advance(d);
    this.save(d);
  }
  webSocketClose(ws: WebSocket) {
    ws.close(1000);
    const d = this.data;
    if (d) this.save(d);
  }
  webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer) {
    const d = this.data;
    if (!d || this.available()) {
      ws.send(JSON.stringify({ error: "Room expired or not found" }));
      ws.close(1000);
      return;
    }
    try {
      if (typeof msg !== "string" || msg.length > 5000) throw Error();
      const a = JSON.parse(msg),
        session = ws.deserializeAttachment();
      if (session && Date.now() - session.time < 1000 && session.count >= 15)
        throw Error("Slow down");
      this.advance(d);
      if (!session) {
        if (!a || typeof a !== "object") throw Error();
        let token = typeof a.token === "string" ? a.token : "";
        if (a.watch) token = "";
        if (
          ![d.host, d.guest, ...d.queue].some((p) => p && p.token === token)
        ) {
          token = "";
          if (!a.watch) {
            const p = player(a);
            if (d.game.cfg.title) {
              if (d.paused || d.queue.length >= (d.game.cfg.capacity || 100))
                throw Error("Queue closed or full");
              p.approved = !d.game.cfg.approval;
              d.queue.push(p);
            } else if (!d.guest) d.guest = p;
            else throw Error("Room full. Use the spectator link.");
            token = p.token;
            ws.send(JSON.stringify({ token }));
          }
        }
        ws.serializeAttachment({ token, time: 0 });
      } else {
        ws.serializeAttachment(
          Date.now() - session.time >= 1000
            ? { ...session, time: Date.now(), count: 1 }
            : { ...session, count: session.count + 1 },
        );
        const s = seats.find((k) => d[k]?.token === session.token);
        if (!s) throw Error();
        const g = d.game;
        if (
          s === "host" &&
          g.cfg.title &&
          ["pause", "approve", "remove", "select", "lobby"].includes(a.type)
        ) {
          const p = d.queue.find((x) => x.id === a.id);
          if (a.type === "pause") d.paused = !d.paused;
          if (a.type === "approve" && p) p.approved = true;
          if (a.type === "remove") d.queue = d.queue.filter((x) => x !== p);
          if (a.type === "select" || a.type === "lobby") {
            if (
              (g.started && !g.result) ||
              (a.type === "select" && !p?.approved)
            )
              throw Error();
            d.guest = a.type === "select" ? p : undefined;
            d.queue = d.queue.filter((x) => x !== d.guest);
            d.game = fresh(g.cfg, g.seq + 1);
          }
        } else {
          const c = command.parse(a);
          if (c.cfg && c.cfg.title !== g.cfg.title) throw Error();
          if (
            (!d.guest && c.type === "ready") ||
            (c.type === "ready" && seats.some((k) => d.away[k]))
          )
            throw Error("Both players must be online");
          d.game = apply(g, s, c, Date.now());
        }
      }
      this.save(d);
    } catch (e) {
      ws.send(
        JSON.stringify({
          error:
            (e instanceof Error && e.message.length < 60 && e.message) ||
            "Action unavailable",
        }),
      );
    }
  }
}
