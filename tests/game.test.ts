import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_POSITION, Chess } from "chess.js";
import {
  apply,
  defaults,
  digits,
  fresh,
  normalize,
  remaining,
  remove,
  replay,
  start,
  tick,
  turn,
  type Config,
  type Game,
} from "../src/game.ts";
import { score, unsafe } from "../src/engine.ts";
function live(c: Config = defaults()) {
  return apply(
    apply(fresh(c), "host", { type: "ready", seq: 0 }, 1000),
    "guest",
    { type: "ready", seq: 1 },
    1000,
  );
}
const move = (g: Game, move: string, now = 1100) =>
  apply(g, turn(g), { seq: g.seq, type: "move", move }, now);
test("legal moves and stale sequences", () => {
  const g = live();
  assert.throws(() => move(g, "e2e5"));
  assert.throws(() =>
    apply(g, "guest", { type: "move", move: "e2e4", seq: g.seq }, 1010),
  );
  const next = move(g, "e2e4");
  assert.deepEqual(
    next,
    apply(next, "host", { type: "move", move: "e2e4", seq: g.seq }, 1200),
  );
});
test("en passant", () => {
  const g = ["e2e4", "a7a6", "e4e5", "d7d5", "e5d6"].reduce(
    (g, m) => move(g, m),
    live(),
  );
  assert.equal(replay(g).get("d5"), undefined);
});
test("custom promotion and illegal positions", () => {
  const cfg = defaults();
  cfg.fen = "7k/P7/8/8/8/8/8/K7 w - - 0 1";
  assert.equal(replay(move(live(cfg), "a7a8r")).get("a8")?.type, "r");
  assert.throws(() => start("8/8/8/8/8/8/8/K7 w - - 0 1"));
  assert.throws(() => start("7k/8/8/8/8/8/8/K6R w - - 0 1"));
});
test("material odds and castling", () => {
  const fen = remove(remove(DEFAULT_POSITION, "a1"), "d8");
  assert.ok(!new Chess(fen).get("d8"));
  assert.deepEqual(start(fen).getCastlingRights("w"), { k: true, q: false });
  assert.throws(() => remove(fen, "e1"));
  assert.throws(() => start(fen.replace("Kkq", "KQkq")));
});
test("asymmetric increment, unlimited and flag", () => {
  const cfg = defaults();
  cfg.host.seconds = 10;
  cfg.host.inc = 2;
  cfg.guest.seconds = 0;
  const g = move(live(cfg), "e2e4", 6000);
  assert.equal(remaining(g, "host", 7000), 7000);
  assert.equal(tick(g, 1000000).result, "");
  assert.equal(tick(live(cfg), 11000).winner, "guest");
});
test("codes preserve zeros, reject reserved names", () => {
  assert.equal(digits(123), "000123");
  assert.match(digits(), /^\d{6}$/);
  assert.equal(normalize(" aBc1 "), "ABC1");
  for (const code of ["admin", "ab", "a-b", "x".repeat(25)])
    assert.throws(() => normalize(code));
});
test("hint usage survives duplicate, depleted and rematch", () => {
  const cfg = defaults();
  cfg.host.uses.Piece = 1;
  const a = { type: "use", seq: 2, mode: "Piece" } as const;
  const g = apply(live(cfg), "host", a, 1050);
  assert.equal(apply(g, "host", a, 1060).used.host.Piece, 1);
  assert.throws(() => apply(g, "host", { ...a, seq: 3 }, 1070));
  const end = apply(g, "guest", { type: "resign", seq: 3 }, 1080);
  const next = apply(end, "host", { type: "swap", seq: end.seq }, 1100);
  assert.equal(turn(next), "guest");
  assert.deepEqual(next.used.host, {});
});
test("shield uses root perspective and includes threshold", () => {
  const a = score("a", "cp", -350),
    b = score("b", "cp", -550);
  assert.equal(unsafe(a, b, 2, true), true);
  assert.equal(unsafe(b, a, 2, true), false);
  assert.equal(unsafe(a, a, 0.1, true), false);
});
test("forced mates and losing alternatives", () => {
  const win = score("a", "mate", 3),
    lose = score("b", "mate", -3),
    even = score("c", "cp", 0);
  assert.ok(unsafe(even, lose, 2, true));
  assert.ok(!unsafe(even, lose, 2, false));
  assert.ok(unsafe(win, even, 2, true));
  assert.ok(!unsafe(lose, score("d", "mate", -1), 2, true));
});
test("threefold draw requires a valid claim", () => {
  const g = [
    "g1f3",
    "g8f6",
    "f3g1",
    "f6g8",
    "g1f3",
    "g8f6",
    "f3g1",
    "f6g8",
  ].reduce((g, m) => move(g, m), live());
  assert.equal(g.claim, "Repetition");
  assert.equal(
    apply(g, "host", { type: "claim", seq: g.seq }, 1200).result,
    "Repetition",
  );
});
