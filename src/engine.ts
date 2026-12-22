export interface Score {
  move: string;
  cp: number;
  mate?: number;
}
export function score(move: string, unit: string, value: number): Score {
  return unit === "mate"
    ? { move, mate: value, cp: Math.sign(value) * (100000 - Math.abs(value)) }
    : { move, cp: value };
}
// Both root scores belong to the same side to move.
export function unsafe(
  best: Score,
  attempt: Score,
  loss: number,
  mate: boolean,
) {
  if (best.move === attempt.move || best.cp <= attempt.cp) return false;
  if (attempt.mate && attempt.mate < 0)
    return (mate && !best.mate) || (mate && best.cp > 0);
  if (best.mate) return mate && !attempt.mate;
  return best.cp - attempt.cp >= 100 * loss;
}
let worker: Worker | undefined, cancel: (() => void) | undefined;
const cache = new Map<string, Score[]>();
export function stop() {
  cancel?.();
  worker?.terminate();
  worker = undefined;
}
export async function analyse(
  fen: string,
  moves: string[],
  limit = moves.length,
): Promise<Score[]> {
  const key = JSON.stringify([fen, moves, limit]);
  if (cache.has(key)) return cache.get(key)!;
  if (!moves.length) return [];
  if (cancel) stop();
  const w = (worker ??= new Worker("/stockfish-18-lite-single.js"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => stop(), 14000);
    cancel = () => {
      clearTimeout(timer);
      cancel = undefined;
      reject(Error("Engine unavailable. Retry or continue without analysis."));
    };
    w.onerror = stop;
    const lines = new Map<string, Score>();
    w.onmessage = ({ data }) => {
      const line = String(data);
      if (line === "readyok") {
        w.postMessage("setoption name MultiPV value " + limit);
        w.postMessage("position fen " + fen);
        w.postMessage(
          "go depth 10 movetime " +
            (limit > 4 ? 1400 : 550) +
            " searchmoves " +
            moves.join(" "),
        );
      }
      const m = line.match(/score (cp|mate) (-?\d+).* pv (\w+)/);
      if (m) lines.set(m[3], score(m[3], m[1], +m[2]));
      if (line.startsWith("bestmove")) {
        const sorted = [...lines.values()].sort((a, b) => b.cp - a.cp);
        if (!sorted.length) {
          stop();
          return;
        }
        clearTimeout(timer);
        cancel = undefined;
        if (cache.size >= 50) cache.clear();
        cache.set(key, sorted);
        resolve(sorted);
      }
    };
    w.postMessage("uci");
    w.postMessage("isready");
  });
}

// Publish only complete MultiPV iterations. Partial results can mix depths
// and make a move look worse than the best alternative by mistake.
export function collectIteration(
  roots: string[],
  publish: (ranked: Score[]) => void,
) {
  const legal = new Set(roots);
  const lines = new Map<string, Score>();
  let depth = 0;
  return (line: string) => {
    const info = line.match(
      /^info depth (\d+) .*?score (cp|mate) (-?\d+) .*?\bpv (\w+)/,
    );
    if (
      !info ||
      !legal.has(info[4]) ||
      +info[1] < Math.max(5, depth) ||
      /upperbound|lowerbound/.test(line)
    )
      return;
    if (+info[1] > depth) {
      lines.clear();
      depth = +info[1];
    }
    lines.set(info[4], score(info[4], info[2], +info[3]));
    if (lines.size === legal.size) {
      publish([...lines.values()].sort((a, b) => b.cp - a.cp));
      lines.clear();
    }
  };
}

// The foreground hint worker can be cancelled independently of the shield.
export function watchPosition(
  fen: string,
  roots: string[],
  publish: (ranked: Score[]) => void,
  unavailable: () => void,
) {
  let w: Worker;
  try {
    w = new Worker("/stockfish-18-lite-single.js");
  } catch {
    unavailable();
    return;
  }
  let active = true,
    ready = false;
  const collect = collectIteration(roots, (ranked) => {
    ready = true;
    publish(ranked);
  });
  const timer = setTimeout(() => finish(true), 15000);
  function finish(report = false) {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    w.terminate();
    if (report && !ready) unavailable();
  }
  w.onerror = () => finish(true);
  w.onmessage = ({ data }) => {
    if (!active) return;
    const line = String(data);
    if (line === "readyok") {
      w.postMessage("setoption name MultiPV value " + roots.length);
      w.postMessage("position fen " + fen);
      // Deepen while the player thinks, then keep the last complete result.
      const budget = navigator.hardwareConcurrency <= 4 ? 3000 : 6500;
      w.postMessage(
        "go movetime " + budget + " searchmoves " + roots.join(" "),
      );
    } else if (line.startsWith("bestmove")) finish(true);
    else collect(line);
  };
  w.postMessage("uci");
  w.postMessage("isready");
  return () => finish();
}
