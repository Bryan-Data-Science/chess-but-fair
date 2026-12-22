import { Chess, type Square, type PieceSymbol, type Color } from "chess.js";

export const armies = {
  Knights: "n",
  Queens: "q",
  Bishops: "b",
  Rooks: "r",
} as const;
export function armyPosition(type: (typeof armies)[keyof typeof armies]) {
  const back = type.repeat(4) + "k" + type.repeat(3);
  return (
    back +
    "/pppppppp/8/8/8/8/PPPPPPPP/" +
    back.toUpperCase() +
    (type === "r" ? " w KQkq - 0 1" : " w - - 0 1")
  );
}

// Spare kings relocate the existing king. Chess.js revokes castling rights
// when an original king or corner rook is moved or replaced.
export function placePiece(
  fen: string,
  piece: string,
  target: Square,
  from?: Square,
) {
  const c = new Chess(fen);
  const color = piece[0] as Color,
    type = piece[1].toLowerCase() as PieceSymbol;
  if (from === target) return fen;
  if (c.get(target)?.type === "k") throw Error("Move the king first.");
  if (type === "p" && /[18]$/.test(target))
    throw Error("Pawns cannot start on the first or last rank.");
  if (type === "k") c.remove(c.findPiece({ color, type })[0]);
  else if (from) c.remove(from);
  c.remove(target);
  if (!c.put({ color, type }, target))
    throw Error("Choose a different square.");
  const fields = c.fen().split(" ");
  fields[3] = "-";
  return fields.join(" ");
}
export function clearPiece(fen: string, square: Square) {
  const c = new Chess(fen);
  if (c.get(square)?.type === "k")
    throw Error("Keep both kings. Drag a king to relocate it.");
  c.remove(square);
  return c.fen();
}
