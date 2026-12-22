import { useEffect, useState, useId } from "react";
import { Chessboard, ChessboardProvider, SparePiece } from "react-chessboard";
import { armies, armyPosition, placePiece, clearPiece } from "./positions.ts";
import { DEFAULT_POSITION, type Square } from "chess.js";
import { ArrowLeft, Copy, Info } from "lucide-react";
import {
  modes,
  normalize,
  start,
  schema,
  type Config,
  type Side,
  type Mode,
} from "./game.ts";
export const colors = {
  darkSquareStyle: { backgroundColor: "#559b86" },
  lightSquareStyle: { backgroundColor: "#f6edda" },
};
export const guest = () =>
  localStorage.nameCBF || "Guest " + Math.floor(Math.random() * 9999);
export function event(name: string, detail = "") {
  window.dispatchEvent(new CustomEvent("cbf", { detail: { name, detail } }));
}
function NumberField({
  label,
  n,
  change,
}: {
  label: string;
  n: number;
  change: (n: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min="0"
        max="86400"
        step="any"
        value={n || ""}
        placeholder="0"
        onChange={(e) => change(+e.target.value)}
      />
    </label>
  );
}
const clockOptions = [1, 3, 5, 10, 15, 30];
const assistance: Record<Mode, [string, string]> = {
  Piece: [
    "Piece hint",
    "Highlights the piece Stockfish recommends moving. You choose where it goes.",
  ],
  Square: ["Square hint", "Select a piece to see its strongest destination."],
  "Best move": [
    "Best move",
    "Highlights both squares of the recommended move.",
  ],
  Quality: [
    "Move quality",
    "Select a piece to compare its destinations by color and symbol.",
  ],
  Threats: [
    "Threat detector",
    "Shows attacked pieces and flags likely material losses.",
  ],
  Lifeline: ["Engine lifeline", "Lets Stockfish play a move for you."],
  Shield: [
    "Blunder Shield",
    "Checks moves in the background. Quick moves go through if analysis isn’t ready. Repeat a blocked move to confirm.",
  ],
  Takeback: [
    "Takeback",
    "Undo your last move, including your opponent’s reply if they have moved.",
  ],
};
const unlimited = 86400;
function Tip({ name, text }: { name: string; text: string }) {
  const id = useId();
  return (
    <span className="help">
      <button
        type="button"
        className="plain"
        aria-label={"About " + name}
        aria-describedby={id}
        onClick={(e) => e.currentTarget.focus()}
      >
        <Info />
      </button>
      <span id={id} role="tooltip">
        {text}
      </span>
    </span>
  );
}
function Player({
  p,
  label,
  update,
  advanced,
}: {
  p: Side;
  label: string;
  update: (p: Side) => void;
  advanced: boolean;
}) {
  const set = (v: Partial<Side>) => update({ ...p, ...v });
  const minutes = Math.floor(p.seconds / 60),
    seconds = p.seconds % 60;
  const timeLabel = !p.seconds
    ? "Unlimited"
    : minutes +
      ":" +
      String(seconds).padStart(2, "0") +
      (p.inc ? " +" + p.inc : "");
  const [previous, remember] = useState<Partial<Record<Mode, number>>>({});
  function uses(m: Mode, n: number) {
    if (!n) remember({ ...previous, [m]: p.uses[m] });
    set({ uses: { ...p.uses, [m]: n } });
  }
  return (
    <section className="panel settings" aria-label={label}>
      <h3>{label}</h3>
      <div className="row">
        <h4>Time</h4>
        <small>{timeLabel}</small>
      </div>
      <div className="clockOptions">
        {clockOptions.map((min) => {
          const inc = min === 15 ? 10 : 0;
          return (
            <button
              key={min}
              aria-pressed={p.seconds === min * 60 && p.inc === inc}
              onClick={() => set({ seconds: min * 60, inc })}
            >
              {inc ? "15+10" : min}
            </button>
          );
        })}
      </div>
      {advanced && (
        <>
          <div className="clockInputs">
            <NumberField
              label="Minutes"
              n={minutes}
              change={(n) =>
                set({
                  seconds: Math.min(
                    86400,
                    Math.max(0, Math.trunc(n)) * 60 + seconds,
                  ),
                })
              }
            />
            <NumberField
              label="Seconds"
              n={seconds}
              change={(n) =>
                set({
                  seconds: Math.min(
                    86400,
                    minutes * 60 + Math.min(59, Math.max(0, Math.trunc(n))),
                  ),
                })
              }
            />
            <NumberField
              label="Increment"
              n={p.inc}
              change={(inc) => set({ inc })}
            />
          </div>
          <small>
            Set minutes and seconds to 0 for unlimited time. Increment adds
            seconds per move.
          </small>
        </>
      )}
      <h4>Assistance</h4>
      {modes.map((m) => {
        const [name, text] = assistance[m],
          n = p.uses[m];
        return (
          <div className="assist" key={m}>
            <div className="assistRow">
              <button
                role="switch"
                aria-checked={!!n}
                aria-label={name}
                onClick={() => uses(m, n ? 0 : previous[m] || unlimited)}
              >
                <span className="switch" />
                {name}
              </button>
              <Tip name={name} text={text} />
            </div>
            {advanced && !!n && (
              <div className="limits">
                <label>
                  Uses
                  <select
                    aria-label={name + " uses"}
                    value={[1, 3, 5, 10, unlimited].includes(n) ? n : "custom"}
                    onChange={(e) =>
                      uses(m, e.target.value === "custom" ? 2 : +e.target.value)
                    }
                  >
                    <option value={unlimited}>Unlimited</option>
                    {[1, 3, 5, 10].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                    <option value="custom">Custom</option>
                  </select>
                </label>
                {n !== unlimited && (
                  <label>
                    Count
                    <input
                      type="number"
                      aria-label={name + " count"}
                      min={1}
                      max={unlimited - 1}
                      defaultValue={n}
                      key={n}
                      onBlur={(e) => {
                        const value = Math.max(
                          1,
                          Math.min(unlimited - 1, Math.floor(+e.target.value)),
                        );
                        e.target.value = String(value);
                        uses(m, value);
                      }}
                    />
                  </label>
                )}
              </div>
            )}
            {advanced && m === "Shield" && !!n && (
              <>
                <NumberField
                  label="Shield loss (pawns)"
                  n={p.loss}
                  change={(loss) => set({ loss })}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={p.block}
                    onChange={() => set({ block: !p.block })}
                  />{" "}
                  Block instead of warn
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={p.mate}
                    onChange={() => set({ mate: !p.mate })}
                  />{" "}
                  Protect against mate
                </label>
              </>
            )}
            {advanced && m === "Takeback" && !!n && (
              <label>
                <input
                  type="checkbox"
                  checked={p.approval}
                  onChange={() => set({ approval: !p.approval })}
                />{" "}
                Require approval
              </label>
            )}
          </div>
        );
      })}
      {advanced && (
        <>
          <NumberField
            label="Veto top moves (0–3)"
            n={p.veto}
            change={(veto) => set({ veto })}
          />
          <NumberField
            label="Drain (sec)"
            n={p.drain}
            change={(drain) => set({ drain })}
          />
          <label>
            Restricted pieces (prnbqk)
            <input
              value={p.restrict}
              onChange={(e) => set({ restrict: e.target.value.toLowerCase() })}
            />
          </label>
          <NumberField
            label="Restricted turns"
            n={p.turns}
            change={(turns) => set({ turns })}
          />
        </>
      )}
    </section>
  );
}
function Editor({
  fen,
  advanced,
  change,
  tell,
}: {
  fen: string;
  advanced: boolean;
  change: (fen: string) => void;
  tell: (message: string) => void;
}) {
  const [chosen, choose] = useState("");
  function edit(square: string, piece?: string, from?: string) {
    try {
      const sq = square as Square;
      if (piece) change(placePiece(fen, piece, sq, from as Square | undefined));
      else change(clearPiece(fen, sq));
      choose("");
      return true;
    } catch (e) {
      tell(String(e));
      return false;
    }
  }
  function tray(color: "w" | "b") {
    return (
      <div className="tray">
        {["King", "Queen", "Rook", "Bishop", "Knight", "Pawn"].map(
          (name, i) => {
            const piece = color + "KQRBNP"[i];
            const label =
              (color === "w" ? "White " : "Black ") + name.toLowerCase();
            return (
              <button
                key={piece}
                type="button"
                aria-label={label}
                aria-pressed={chosen === piece}
                title={label}
                onClick={() => choose(chosen === piece ? "" : piece)}
              >
                <SparePiece pieceType={piece} />
              </button>
            );
          },
        )}
      </div>
    );
  }
  return (
    <>
      <ChessboardProvider
        options={{
          ...colors,
          position: fen,
          allowDragging: advanced,
          allowDrawingArrows: false,
          onSquareClick: ({ square }) =>
            edit(square, advanced ? chosen : undefined),
          onPieceDrop: ({ piece, sourceSquare, targetSquare }) =>
            !!targetSquare &&
            edit(
              targetSquare,
              piece.pieceType,
              piece.isSparePiece ? undefined : sourceSquare,
            ),
        }}
      >
        {advanced && tray("b")}
        <div className="board">
          <Chessboard />
        </div>
        {advanced && tray("w")}
      </ChessboardProvider>
      <div className="row">
        <small>
          {advanced
            ? "Drag or select a piece to place it. Tap a board piece to remove it."
            : "Tap pieces to remove them."}
        </small>
        <button
          onClick={() => {
            choose("");
            change(DEFAULT_POSITION);
          }}
        >
          Reset
        </button>
      </div>
    </>
  );
}
export function Setup({
  initial,
  local,
  close,
  launch,
  adjust = false,
}: {
  initial: Config;
  local: boolean;
  close: () => void;
  launch: (c: Config) => void;
  adjust?: boolean;
}) {
  const [c, change] = useState(initial),
    [offline, toggle] = useState(local),
    [code, type] = useState(""),
    [name, rename] = useState(guest),
    [notice, tell] = useState(""),
    [available, status] = useState(""),
    [advanced, expand] = useState(false),
    [busy, wait] = useState(false),
    [fen, position] = useState(c.fen);
  const [draft, setDraft] = useState("");
  const [saved, save] = useState<Record<string, Config>>(() =>
    JSON.parse(localStorage.cbfPresets || "{}"),
  );
  const set = (v: Partial<Config>) => change({ ...c, ...v });
  const swap = (white: boolean) => {
    if (c.white === white) return;
    if (draft) {
      set({ white });
      return;
    }
    const source = c.fen.split(" ");
    if (
      source
        .slice(1)
        .join(" ")
        .match(/^w [KQkq-]+ - 0 1$/)
    ) {
      const mirror = source[0]
        .split("/")
        .reverse()
        .join("/")
        .replace(/[a-zA-Z]/g, (x) =>
          x.toLowerCase() === x ? x.toUpperCase() : x.toLowerCase(),
        );
      const rights =
        ["k", "q", "K", "Q"]
          .map((x, i) => (source[2].includes(x) ? "KQkq"[i] : ""))
          .join("") || "-";
      const next = mirror + " w " + rights + " - 0 1";
      try {
        start(next);
        position(next);
        setDraft("");
        tell("");
        set({ white, fen: next });
        return;
      } catch {
        /* Keep a custom position if mirroring is illegal. */
      }
    }
    set({ white });
  };
  const board = (f: string) => {
    start(f);
    setDraft("");
    set({ fen: f });
    position(f);
    tell("");
  };
  function preview(f: string) {
    try {
      board(f);
    } catch (error) {
      // Keep incomplete edits visible but out of playable and shared configs.
      setDraft(f);
      position(f);
      tell(
        error instanceof Error && error.message === "Too many pieces"
          ? "Remove a piece to finish. Each side can have up to 16 pieces and 8 pawns."
          : String(error),
      );
    }
  }
  useEffect(() => {
    let live = true;
    status("");
    const timer = setTimeout(async () => {
      if (code)
        try {
          const r = await fetch("/api/available/" + normalize(code));
          const data = (await r.json()) as { available: boolean };
          if (live) status(data.available ? "Available" : "Unavailable");
        } catch {
          if (live) status("Check code (3–24 letters or digits)");
        }
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [code]);
  async function submit() {
    try {
      if (!schema.safeParse(c).success || fen !== c.fen)
        throw Error("Check the numeric limits and apply your position.");
      start(c.fen);
      event(
        "handicap_selected",
        [
          c.fen !== DEFAULT_POSITION ? "material" : "",
          c.host.seconds !== c.guest.seconds ? "time" : "",
          modes.some((m) => c.host.uses[m] || c.guest.uses[m])
            ? "assistance"
            : "",
        ]
          .filter(Boolean)
          .join(","),
      );
      if (offline || adjust) return launch(c);
      wait(true);
      const res = await fetch("/api/create", {
        method: "POST",
        body: JSON.stringify({ cfg: c, name, code, rating: "" }),
      });
      const d = (await res.json()) as {
        error: string;
        code: string;
        token: string;
      };
      if (!res.ok) throw Error(d.error);
      localStorage.nameCBF = name;
      localStorage["room" + d.code] = d.token;
      event(c.title ? "stream_created" : "game_created");
      location.href = "/join/" + d.code;
    } catch (e) {
      tell(String(e));
      wait(false);
    }
  }
  return (
    <main>
      <button className="plain" onClick={close}>
        <ArrowLeft />
        Back
      </button>
      <h2>
        {adjust
          ? "Adjust odds"
          : c.title
            ? "Streamer mode"
            : offline
              ? "Play locally"
              : "Create game"}
      </h2>
      <div className="layout">
        <div>
          {!adjust && !c.title && (
            <div className="actions">
              <button aria-pressed={!offline} onClick={() => toggle(false)}>
                Online
              </button>
              <button aria-pressed={offline} onClick={() => toggle(true)}>
                Local
              </button>
            </div>
          )}
          {!offline && !adjust && (
            <div className="fields">
              <label>
                Your name
                <input
                  value={name}
                  maxLength={24}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label>
                Custom invite code
                <input
                  placeholder="Automatic"
                  value={code}
                  onChange={(e) => type(e.target.value.toUpperCase())}
                />
                {available}
              </label>
            </div>
          )}
          {c.title && (
            <>
              <label>
                Lobby name
                <input
                  disabled={adjust}
                  defaultValue={c.title}
                  onBlur={(e) =>
                    set({ title: e.target.value.trim() || c.title })
                  }
                />
              </label>
              <NumberField
                label="Queue size (0 = default)"
                n={c.capacity}
                change={(capacity) => set({ capacity })}
              />
              <label>
                <input
                  type="checkbox"
                  checked={c.approval}
                  onChange={() => set({ approval: !c.approval })}
                />{" "}
                Approve viewers
              </label>
            </>
          )}
          <div className="actions">
            <button onClick={() => swap(!c.white)}>
              Host plays {c.white ? "White" : "Black"}
            </button>
            <button onClick={() => swap(Math.random() < 0.5)}>Randomize</button>
            <button aria-pressed={advanced} onClick={() => expand(!advanced)}>
              Advanced
            </button>
          </div>
          {advanced && !offline && (
            <NumberField
              label="Abandon after disconnect (sec, 0 off)"
              n={c.abandon}
              change={(abandon) => set({ abandon })}
            />
          )}
          <div className="players">
            {(["host", "guest"] as const).map((s) => (
              <Player
                key={s}
                label={
                  (s === "host" ? "Host" : "Guest") +
                  ((s === "host") === c.white ? " · White" : " · Black")
                }
                p={c[s]}
                update={(p) => set({ [s]: p })}
                advanced={advanced}
              />
            ))}
          </div>
          <section className="armies">
            <h3>Board presets</h3>
            <div>
              {Object.entries(armies).map(([name, type]) => {
                const f = armyPosition(type);
                return (
                  <button
                    key={name}
                    aria-pressed={!draft && c.fen === f}
                    onClick={() => board(c.fen === f ? DEFAULT_POSITION : f)}
                  >
                    Only {name.toLowerCase()}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
        <aside>
          <Editor
            fen={draft || c.fen}
            advanced={advanced}
            change={preview}
            tell={tell}
          />
          <p role="status">{notice}</p>
          {advanced && (
            <>
              <label>
                Starting FEN
                <input value={fen} onChange={(e) => position(e.target.value)} />
              </label>
              <button
                onClick={() => {
                  try {
                    board(fen);
                  } catch (e) {
                    tell(String(e));
                  }
                }}
              >
                Apply FEN
              </button>
            </>
          )}
          <div className="actions">
            <button
              disabled={!!draft}
              onClick={() => {
                const title = prompt("Preset name")?.trim();
                if (!title) return;
                const list = { ...saved, [title]: c };
                localStorage.cbfPresets = JSON.stringify(list);
                save(list);
                tell("Saved on this device");
              }}
            >
              Save preset
            </button>
            {!!Object.keys(saved).length && (
              <select
                aria-label="Load saved preset"
                value=""
                onChange={(e) => {
                  const preset = schema.parse(saved[e.target.value]);
                  change({ ...preset, title: c.title });
                  position(preset.fen);
                  setDraft("");
                  tell("");
                }}
              >
                <option value="" disabled>
                  Load preset
                </option>
                {Object.keys(saved).map((title) => (
                  <option key={title}>{title}</option>
                ))}
              </select>
            )}
            <button
              disabled={!!draft}
              onClick={async () => {
                await navigator.clipboard.writeText(
                  location.origin +
                    "/?challenge=" +
                    encodeURIComponent(JSON.stringify(c)),
                );
                tell("Challenge copied");
              }}
            >
              <Copy />
              Share
            </button>
          </div>
          <button
            className="primary wide"
            disabled={busy || !!draft}
            onClick={submit}
          >
            {adjust
              ? "Apply odds"
              : offline
                ? "Start game"
                : c.title
                  ? "Create lobby"
                  : "Create room"}
          </button>
        </aside>
      </div>
    </main>
  );
}
