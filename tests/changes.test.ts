import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_POSITION } from "chess.js";
import { start } from "../src/game.ts";
import { collectIteration, type Score } from "../src/engine.ts";
import {
  armies,
  armyPosition,
  placePiece,
  clearPiece,
} from "../src/positions.ts";

test("shield publishes only complete, comparable root scores", () => {
  const rounds: Score[][] = [];
  const receive = collectIteration(["a2a4", "b2b4"], (scores) =>
    rounds.push(scores),
  );
  const line = (depth: number, move: string, cp: number) =>
    receive(
      "info depth " +
        depth +
        " seldepth 7 multipv 1 score cp " +
        cp +
        " nodes 210 pv " +
        move,
    );
  line(1, "a2a4", 0);
  line(1, "b2b4", 25);
  line(5, "a2a4", 500);
  line(6, "b2b4", 75);
  line(5, "a2a4", 30);
  line(6, "e2e4", 50);
  assert.equal(rounds.length, 0);
  line(6, "a2a4", 10);
  assert.deepEqual(rounds[0], [
    { move: "b2b4", cp: 75 },
    { move: "a2a4", cp: 10 },
  ]);
  line(7, "a2a4", 90);
  assert.equal(rounds.length, 1);
  line(7, "b2b4", 20);
  assert.equal(rounds[1][0].cp, 90);
});
test("army presets keep kings and pawns with valid castling rights", () => {
  for (const type of Object.values(armies)) {
    const c = start(armyPosition(type));
    for (const color of ["w", "b"] as const) {
      assert.equal(c.findPiece({ color, type }).length, 7);
      assert.equal(c.findPiece({ color, type: "p" }).length, 8);
      assert.deepEqual(c.findPiece({ color, type: "k" }), [
        color === "w" ? "e1" : "e8",
      ]);
      assert.deepEqual(c.getCastlingRights(color), {
        k: type === "r",
        q: type === "r",
      });
    }
  }
});
test("piece placement can replace, move, remove and relocate kings", () => {
  const f = placePiece(DEFAULT_POSITION, "wN", "a1");
  assert.ok(!start(f).getCastlingRights("w").q);
  const moved = start(placePiece(f, "bK", "e6"));
  assert.ok(!moved.get("e8"));
  assert.deepEqual(moved.getCastlingRights("b"), { k: false, q: false });
  assert.throws(() => placePiece(f, "wN", "e8"));
  assert.throws(() => placePiece(f, "bP", "b1"));
  assert.throws(() => clearPiece(f, "e1"));
  const extra = placePiece(f, "bQ", "e5");
  assert.throws(() => start(extra));
  assert.equal(start(clearPiece(extra, "d8")).get("e5")?.type, "q");
});
