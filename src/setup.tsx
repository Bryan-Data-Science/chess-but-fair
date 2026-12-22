import { useEffect, useState } from "react";
import { Chessboard } from "react-chessboard";
import { DEFAULT_POSITION, type Square } from "chess.js";
import { ArrowLeft, Copy } from "lucide-react";
import {
  modes,
  remove,
  normalize,
  start,
  schema,
  type Config,
  type Side,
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
  return (
    <section className="panel">
      <h3>{label}</h3>
      <div className="fields">
        <NumberField
          label="Time (sec, 0 = ∞)"
          n={p.seconds}
          change={(seconds) => set({ seconds })}
        />
        <NumberField
          label="Increment (sec)"
          n={p.inc}
          change={(inc) => set({ inc })}
        />
      </div>
      <h4>Assistance uses</h4>
      <small>0 off · 86400 unlimited</small>
      <div className="fields">
        {modes
          .filter(
            (m) => advanced || ["Best move", "Shield"].includes(m) || p.uses[m],
          )
          .map((m) => (
            <NumberField
              key={m}
              label={m}
              n={p.uses[m]}
              change={(n) => set({ uses: { ...p.uses, [m]: n } })}
            />
          ))}
      </div>
      {!!p.uses.Shield && (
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
      {!!p.uses.Takeback && (
        <label>
          <input
            type="checkbox"
            checked={p.approval}
            onChange={() => set({ approval: !p.approval })}
          />{" "}
          Require approval
        </label>
      )}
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
  const [saved, save] = useState<Record<string, Config>>(() =>
    JSON.parse(localStorage.cbfPresets || "{}"),
  );
  const set = (v: Partial<Config>) => change({ ...c, ...v });
  const swap = (white: boolean) => {
    if (c.white === white) return;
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
    set({ fen: f });
    position(f);
    tell("");
  };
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
        </div>
        <aside>
          <div className="board">
            <Chessboard
              options={{
                ...colors,
                position: c.fen,
                allowDragging: false,
                onSquareClick: ({ square }) => {
                  try {
                    board(remove(c.fen, square as Square));
                  } catch (e) {
                    tell(String(e));
                  }
                },
              }}
            />
          </div>
          <p>Tap pieces to remove them.</p>
          <div className="actions">
            {["Pawn", "Knight", "Bishop", "Rook", "Queen", "Reset"].map(
              (x, i) => (
                <button
                  key={x}
                  onClick={() =>
                    board(
                      i === 5
                        ? DEFAULT_POSITION
                        : remove(
                            DEFAULT_POSITION,
                            ("ebcad"[i] +
                              (c.white ? (i ? 1 : 2) : i ? 8 : 7)) as Square,
                          ),
                    )
                  }
                >
                  {x}
                </button>
              ),
            )}
          </div>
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
          <p role="status">{notice}</p>
          <button className="primary wide" disabled={busy} onClick={submit}>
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
