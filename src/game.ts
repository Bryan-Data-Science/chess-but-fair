import { Chess, DEFAULT_POSITION, SQUARES, type Square } from "chess.js";
import { z } from "zod";
export const modes = [
  "Piece",
  "Square",
  "Best move",
  "Quality",
  "Threats",
  "Lifeline",
  "Shield",
  "Takeback",
] as const;
export type Mode = (typeof modes)[number];
const count = z.number().int().min(0).max(86400);
const side = z.object({
  seconds: count,
  inc: count,
  drain: count,
  uses: z.record(z.enum(modes), count),
  loss: z.number().min(0.1).max(100),
  block: z.boolean(),
  mate: z.boolean(),
  veto: count.max(3),
  restrict: z.string().regex(/^[prnbqk]*$/),
  turns: count,
  approval: z.boolean(),
});
export const schema = z.object({
  fen: z.string().max(120),
  white: z.boolean(),
  host: side,
  guest: side,
  title: z.string().trim().max(40),
  capacity: count.max(100),
  approval: z.boolean(),
  abandon: count,
});
export type Config = z.infer<typeof schema>;
export type Side = Config["host"];
export function defaults(): Config {
  const player = () => ({
    seconds: 600,
    inc: 0,
    drain: 0,
    uses: {
      Piece: 0,
      Square: 0,
      "Best move": 0,
      Quality: 0,
      Threats: 0,
      Lifeline: 0,
      Shield: 0,
      Takeback: 0,
    },
    loss: 2,
    block: true,
    mate: true,
    veto: 0,
    restrict: "",
    turns: 5,
    approval: false,
  });
  return {
    fen: DEFAULT_POSITION,
    white: true,
    host: player(),
    guest: player(),
    title: "",
    capacity: 30,
    approval: false,
    abandon: 120,
  };
}
export function start(fen: string) {
  const c = new Chess(fen);
  for (const color of ["w", "b"] as const) {
    const pieces = c
      .board()
      .flat()
      .filter((p) => p?.color === color);
    if (pieces.length > 16 || pieces.filter((p) => p?.type === "p").length > 8)
      throw Error("Too many pieces");
    const rank = color === "w" ? 1 : 8;
    const rights = c.getCastlingRights(color);
    for (const flank of ["k", "q"] as const) {
      const r = c.get(((flank === "k" ? "h" : "a") + rank) as Square),
        k = c.get(("e" + rank) as Square);
      if (
        rights[flank] &&
        (r?.type !== "r" ||
          r.color !== color ||
          k?.type !== "k" ||
          k.color !== color)
      )
        throw Error("Invalid castling rights");
    }
    if (
      color !== c.turn() &&
      c.isAttacked(pieces.find((p) => p?.type === "k")!.square, c.turn())
    )
      throw Error("Inactive king in check");
  }
  if (c.isGameOver()) throw Error("Position already finished");
  return c;
}
export function remove(fen: string, s: Square) {
  const c = new Chess(fen);
  if (c.get(s)?.type === "k") throw Error("Keep both kings");
  c.remove(s);
  return start(c.fen()).fen();
}
export function normalize(s: string) {
  const code = s.trim().toUpperCase();
  if (
    !/^[A-Z0-9]{3,24}$/.test(code) ||
    /^(ADMIN|API|JOIN|WATCH|SUPPORT|SYSTEM|OBS)$|FUCK|SHIT|NIGGER|CUNT/.test(
      code,
    )
  )
    throw Error("Choose another code (3–24 letters or digits)");
  return code;
}
export function digits(n = crypto.getRandomValues(new Uint32Array(1))[0]) {
  return n >= 4294000000
    ? digitsRandom()
    : String(n % 1000000).padStart(6, "0");
}
function digitsRandom(): string {
  return digits();
}
export type Seat = "host" | "guest";
export const other = (s: Seat): Seat => (s === "host" ? "guest" : "host");
export function fresh(cfg: Config, seq = 0) {
  start(cfg.fen);
  return {
    cfg,
    seq,
    moves: [] as string[],
    ready: { host: false, guest: false },
    claim: "",
    started: 0,
    stamp: 0,
    end: 0,
    result: "",
    winner: "" as Seat | "",
    times: { host: cfg.host.seconds * 1000, guest: cfg.guest.seconds * 1000 },
    used: { host: {}, guest: {} } as Record<
      Seat,
      Partial<Record<Mode, number>>
    >,
    seen: [] as string[],
    offer: "" as Seat | "",
    undo: "" as Seat | "",
    before: [] as Record<Seat, number>[],
  };
}
export type Game = ReturnType<typeof fresh>;
export function replay(g: Game) {
  const c = new Chess(g.cfg.fen);
  for (const m of g.moves) c.move(m);
  return c;
}
export function turn(g: Game): Seat {
  return ((g.cfg.fen.split(" ")[1] === "w") === (g.moves.length % 2 === 0)) ===
    g.cfg.white
    ? "host"
    : "guest";
}
export function allowed(c: Chess, p: Side) {
  const all = c.moves({ verbose: true });
  const open = all.filter((m) => !p.restrict.includes(m.piece));
  return c.history().length < p.turns * 2 && open.length ? open : all;
}
export function remaining(g: Game, s: Seat, now: number) {
  return (
    g.times[s] -
    (g.started && !g.result && turn(g) === s ? Math.max(0, now - g.stamp) : 0)
  );
}
export function finish(
  g: Game,
  result: string,
  now: number,
  winner: Seat | "" = "",
) {
  g.times[turn(g)] = Math.max(0, remaining(g, turn(g), now));
  g.result = result;
  g.winner = winner;
  g.end = now;
  g.seq++;
}
export function tick(g: Game, now: number) {
  const s = turn(g);
  if (g.started && !g.result && g.cfg[s].seconds && remaining(g, s, now) <= 0) {
    const c = replay(g);
    const material = c
      .board()
      .flat()
      .filter((p) => p && p.color !== c.turn() && p.type !== "k");
    const bareKing = !material.length;
    finish(
      g,
      bareKing ? "Time expired against a bare king" : "Time expired",
      now,
      bareKing ? "" : other(s),
    );
  }
  return g;
}
export const command = z.object({
  seq: count,
  type: z.enum([
    "ready",
    "move",
    "use",
    "resign",
    "claim",
    "draw",
    "takeback",
    "accept",
    "decline",
    "rematch",
    "swap",
    "adjust",
  ]),
  move: z
    .string()
    .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
    .optional(),
  mode: z.enum(modes).optional(),
  cfg: schema.optional(),
});
export type Action = z.infer<typeof command>;
export function apply(old: Game, s: Seat, a: Action, now: number) {
  const g = tick(structuredClone(old), now),
    p = g.cfg[s],
    opp = other(s);
  if (a.seq !== g.seq) return g;
  const invalid = () => {
    throw Error("Action unavailable");
  };
  if (a.type === "adjust" || a.type === "swap" || a.type === "rematch") {
    if (s !== "host" || (g.started && !g.result)) return invalid();
    const cfg = a.type === "adjust" ? a.cfg! : g.cfg;
    if (a.type === "swap") cfg.white = !cfg.white;
    return fresh(cfg, g.seq + 1);
  }
  g.seq++;
  if (g.result) return invalid();
  if (a.type === "ready" && !g.started) {
    g.ready[s] = true;
    if (g.ready[opp]) g.started = g.stamp = now;
    return g;
  }
  if (!g.started) return invalid();
  function use(who: Seat, m: Mode) {
    const n = g.used[who][m] || 0,
      key = who + m;
    if (n >= g.cfg[who].uses[m] || g.seen.includes(key)) invalid();
    g.used[who][m] = n + 1;
    g.seen.push(key);
  }
  function undo(who: Seat) {
    const n = turn(g) === who ? 2 : 1;
    if (g.moves.length < n) invalid();
    use(who, "Takeback");
    g.moves.splice(-n);
    g.claim = "";
    g.times = g.before.splice(-n)[0];
    g.stamp = now;
    g.undo = g.offer = "";
    g.seen = [];
  }
  switch (a.type) {
    case "resign":
      finish(g, "Resignation", now, opp);
      break;
    case "claim":
      if (!g.claim || turn(g) !== s) return invalid();
      finish(g, g.claim, now);
      break;
    case "draw":
      if (g.offer === opp) finish(g, "Agreed draw", now);
      else g.offer = s;
      break;
    case "takeback":
      if (
        g.moves.length < (turn(g) === s ? 2 : 1) ||
        (g.used[s].Takeback || 0) >= p.uses.Takeback
      )
        invalid();
      if (p.approval) g.undo = s;
      else undo(s);
      break;
    case "accept":
      if (g.undo !== opp) invalid();
      undo(opp);
      break;
    case "decline":
      if (g.undo !== opp) invalid();
      g.undo = "";
      break;
    case "use":
      if (turn(g) !== s || !a.mode || a.mode === "Takeback") return invalid();
      use(s, a.mode);
      break;
    case "move": {
      if (turn(g) !== s) return invalid();
      const c = replay(g);
      if (!allowed(c, p).some((m) => m.lan === a.move)) return invalid();
      if (a.mode === "Lifeline") use(s, "Lifeline");
      c.move(a.move!);
      g.before.push({ ...g.times });
      if (p.seconds)
        g.times[s] = remaining(g, s, now) + 1000 * (p.inc - p.drain);
      g.moves.push(a.move!);
      g.stamp = now;
      g.seen = [];
      g.undo = "";
      if (g.offer === opp) g.offer = "";
      if (p.seconds && g.times[s] <= 0) finish(g, "Time drain", now, opp);
      else if (c.isCheckmate()) finish(g, "Checkmate", now, s);
      else if (c.isStalemate() || c.isInsufficientMaterial())
        finish(g, c.isStalemate() ? "Stalemate" : "Insufficient material", now);
      else {
        g.claim = c.isThreefoldRepetition()
          ? "Repetition"
          : c.isDrawByFiftyMoves()
            ? "Fifty moves"
            : "";
        if (+c.fen().split(" ")[4] >= 150) finish(g, "Seventy-five moves", now);
        else if (c.isThreefoldRepetition()) {
          const position = (fen: string) =>
            fen.split(" ").slice(0, 4).join(" ");
          if (
            c
              .history({ verbose: true })
              .filter((m) => position(m.before) === position(c.fen())).length >=
            4
          )
            finish(g, "Fivefold repetition", now);
        }
      }
      break;
    }
    default:
      invalid();
  }
  return g;
}
export const squares = SQUARES;
