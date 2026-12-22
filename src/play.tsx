import {
  useState,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
} from "react";
import { Chess } from "chess.js";
import { Chessboard } from "react-chessboard";
import QRCode from "qrcode";
import { Copy, RefreshCw, Maximize, Volume2, VolumeX } from "lucide-react";
import {
  apply,
  allowed,
  fresh,
  modes,
  other,
  remaining,
  replay,
  tick,
  turn,
  type Config,
  type Seat,
  type Game,
  type Action,
  type Mode,
} from "./game.ts";
import { Setup, colors, event, guest } from "./setup.tsx";
import { analyse, unsafe, stop, watchPosition, type Score } from "./engine.ts";
type Person = { name: string; rating: string; id: string; approved: boolean };
interface Snapshot {
  game: Game;
  host: Person;
  guest?: Person;
  role: Seat | "watch";
  now: number;
  away: Partial<Record<Seat, number>>;
  queue: Person[];
  queued: boolean;
  paused: boolean;
  stats: { wins: number; losses: number; draws: number; streak: number };
}
type Send = (a: Partial<Action> | { type: string; id?: string }) => void;
const url = (path: string, code: string) =>
  location.origin + "/" + path + "/" + code;
const fmt = (n: number) => {
  const s = Math.max(0, Math.ceil(n / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const count = (n: number) => (n === 86400 ? "∞" : n);
function Invite({
  code,
  stream,
  qrOnly = false,
}: {
  code: string;
  stream: boolean;
  qrOnly?: boolean;
}) {
  const [qr, set] = useState(""),
    [msg, say] = useState("");
  const link = url("join", code);
  useEffect(() => {
    QRCode.toDataURL(link, { width: 320 }).then(set);
    event("qr_generated");
  }, [link]);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      say("Copied");
      event("invite_copied");
    } catch {
      say(text);
    }
  }
  const image = (
    <a download={code + ".png"} href={qr}>
      <img
        width={130}
        src={qr || undefined}
        alt="Download invitation QR code"
      />
    </a>
  );
  if (qrOnly) return image;
  return (
    <section className="panel invite">
      <h3>Invite a friend</h3>
      <button onClick={() => copy(code)}>
        {code}
        <Copy />
      </button>
      {image}
      <div className="actions">
        <button onClick={() => copy(link)}>Copy link</button>
        {!!navigator.share && (
          <button
            onClick={() => navigator.share({ url: link }).catch(() => {})}
          >
            Share
          </button>
        )}
        <button onClick={() => copy(url("watch", code))}>Spectator link</button>
        {stream && (
          <button onClick={() => copy(url("obs", code) + "?qr=1")}>
            OBS link
          </button>
        )}
      </div>
      <small>{msg}</small>
    </section>
  );
}
function beginLocal(c: Config) {
  const g = fresh(c),
    now = Date.now();
  return apply(
    apply(g, "host", { type: "ready", seq: 0 }, now),
    "guest",
    { type: "ready", seq: 1 },
    now,
  );
}
export function Play({
  local,
  code,
  watch,
  overlay,
}: {
  local: Config | null;
  code: string;
  watch: boolean;
  overlay: boolean;
}) {
  const [game, set] = useState(() => (local ? beginLocal(local) : null)),
    [snap, sync] = useState<Snapshot>(),
    [connected, connect] = useState(!!local),
    [error, warn] = useState(""),
    [name, rename] = useState(guest),
    [rating, rate] = useState(""),
    [joined, join] = useState(
      !!local || watch || !!localStorage["room" + code],
    ),
    [edit, adjust] = useState(false);
  useEffect(() => {
    if (game?.started) {
      scrollTo(0, 0);
      event("game_started");
    }
  }, [game?.started]);
  useEffect(() => {
    if (game?.result) event("game_completed", game.result);
  }, [game?.result]);
  const socket = useRef<WebSocket | null>(null),
    offset = useRef(0);
  const [time, clock] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now() + offset.current;
      clock(now);
      if (local)
        set((old) => {
          if (!old || !old.started || old.result) return old;
          const next = tick({ ...old, times: { ...old.times } }, now);
          return next.result ? next : old;
        });
    }, 200);
    return () => clearInterval(interval);
  }, [local]);
  useEffect(() => {
    if (local || !joined) return;
    let alive = true,
      timer: number,
      retry = 0,
      queueReported = false;
    function open() {
      const ws = (socket.current = new WebSocket(
        location.origin.replace(/^http/, "ws") + "/api/room/" + code,
      ));
      ws.onopen = () =>
        ws.send(
          JSON.stringify({
            name,
            rating,
            watch,
            token: watch ? "" : localStorage["room" + code],
          }),
        );
      ws.onmessage = (e) => {
        if (!alive) return;
        const data = JSON.parse(e.data);
        if (data.error) return warn(data.error);
        if (data.token) {
          event("seat_joined");
          localStorage["room" + code] = data.token;
          return;
        }
        if (retry) event("reconnected");
        if (data.queued && !queueReported) event("queue_joined");
        queueReported = data.queued;
        retry = 0;
        offset.current = data.now - Date.now();
        sync(data);
        set(data.game);
        connect(true);
        warn("");
      };
      ws.onclose = (e) => {
        if (alive) {
          connect(false);
          if (e.code !== 1000)
            timer = window.setTimeout(open, Math.min(8000, 500 * 2 ** retry++));
        }
      };
    }
    open();
    return () => {
      alive = false;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, [joined, code, local, watch, name, rating]);
  if (!joined)
    return (
      <main className="narrow panel">
        <h2>Join {code}</h2>
        <label>
          Display name
          <input
            value={name}
            maxLength={24}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <label>
          Rating (optional)
          <input
            value={rating}
            maxLength={4}
            onChange={(e) => rate(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <button
          className="primary"
          onClick={() => {
            localStorage.nameCBF = name;
            join(true);
          }}
          disabled={!name.trim()}
        >
          Join game
        </button>
      </main>
    );
  if (!game)
    return (
      <main role="status">
        {error || "Connecting…"} <a href="/">Home</a>
      </main>
    );
  const g = game,
    c = g.cfg,
    s = turn(g),
    role = snap?.role || s,
    host = !!local || role === "host",
    player = role !== "watch";
  function send(a: Parameters<Send>[0]) {
    if (a.type === "rematch" || a.type === "swap") event("rematch_requested");
    const command = { ...a, seq: g.seq };
    if (local) {
      try {
        set((old) => {
          if (!old) return null;
          try {
            const side = ["adjust", "swap", "rematch"].includes(a.type!)
              ? "host"
              : a.type === "accept" || a.type === "decline"
                ? other(old.undo || s)
                : a.type === "draw" && old.offer
                  ? other(old.offer)
                  : a.type === "takeback"
                    ? other(s)
                    : s;
            let next = apply(old, side, command as Action, Date.now());
            if (!next.started) {
              for (const seat of ["host", "guest"] as const)
                next = apply(
                  next,
                  seat,
                  { type: "ready", seq: next.seq },
                  Date.now(),
                );
            }
            return next;
          } catch {
            return old;
          }
        });
      } catch {
        warn("Action unavailable");
      }
    } else if (socket.current?.readyState === 1)
      socket.current.send(JSON.stringify(command));
  }

  if (edit)
    return (
      <Setup
        initial={c}
        adjust
        local={!!local}
        close={() => adjust(false)}
        launch={(cfg) => {
          send({ type: "adjust", cfg });
          adjust(false);
        }}
      />
    );
  function info(k: Seat) {
    const p = c[k],
      who = snap?.[k],
      white = c.white === (k === "host");
    return (
      <div className={"player " + (k === s ? "active" : "")} key={k}>
        <div>
          <b>
            {white ? "♔ White" : "♚ Black"} ·{" "}
            {who?.name || (local ? k : "Waiting…")} {who?.rating}{" "}
            {snap?.away[k] ? "offline" : g.ready[k] && !g.started ? "✓" : ""}
          </b>
          <small>
            {p.seconds ? p.seconds + "s +" + p.inc : "Unlimited"}{" "}
            {p.drain ? "−" + p.drain + "s" : ""}{" "}
            {p.veto ? "Veto " + p.veto : ""}{" "}
            {p.restrict && p.restrict + " locked " + p.turns + " turns"}{" "}
            {modes
              .filter((m) => p.uses[m])
              .map(
                (m) =>
                  m +
                  " " +
                  count(
                    p.uses[m] === 86400
                      ? 86400
                      : p.uses[m] - (g.used[k][m] || 0),
                  ) +
                  (m === "Shield"
                    ? " (" +
                      p.loss +
                      " " +
                      (p.block ? "block" : "warn") +
                      (p.mate ? ", mate" : "") +
                      ")"
                    : m === "Takeback" && p.approval
                      ? " by approval"
                      : ""),
              )
              .join(" · ")}
          </small>
        </div>
        <strong>{p.seconds ? fmt(remaining(g, k, time)) : "∞"}</strong>
      </div>
    );
  }
  const stats = snap && c.title && (
    <p>
      {snap.stats.wins + snap.stats.losses + snap.stats.draws} games ·{" "}
      {snap.stats.wins} W · {snap.stats.losses} L · {snap.stats.draws} D ·{" "}
      {snap.stats.streak} streak · {snap.queue.length} waiting
    </p>
  );
  if (overlay)
    return (
      <aside>
        {info("host")}
        {info("guest")}
        {!location.search.includes("stats=0") && stats}
        {location.search.includes("qr=1") && (
          <Invite code={code} qrOnly stream />
        )}
      </aside>
    );
  return (
    <main>
      <div className="row">
        <h3>{c.title || (local ? "Local game" : "Room " + code)}</h3>
        <small>
          {local
            ? "Pass & play"
            : connected
              ? "● Connected · " + role
              : "Reconnecting…"}
        </small>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="match">
        <Board
          g={g}
          enabled={
            connected &&
            player &&
            (!!local || role === s) &&
            !!g.started &&
            !g.result
          }
          send={send}
          info={info}
          participant={player && connected}
          local={!!local}
          black={!local && player && (role === "host") !== c.white}
        />
        <aside>
          {!g.started && player && (
            <section className="panel">
              <h3>Review the odds</h3>
              <p>
                Check both clocks, the starting board and assistance limits
                before confirming. Clocks run during hints.
              </p>
              <button
                className="primary"
                disabled={!snap?.guest || g.ready[role]}
                onClick={() => send({ type: "ready" })}
              >
                {g.ready[role] ? "Waiting for opponent" : "Ready"}
              </button>{" "}
              {host && (
                <button onClick={() => adjust(true)}>Adjust odds</button>
              )}
            </section>
          )}
          {g.result && (
            <section className="panel">
              <h2>
                {g.winner
                  ? (snap?.[g.winner]?.name || g.winner) + " wins"
                  : "Draw"}
              </h2>
              {g.result} · {fmt(g.end - g.started)}
              <p>
                {g.winner
                  ? "Try giving the winner less time next round."
                  : "Keep these odds for a close rematch."}
              </p>
              {(["host", "guest"] as const).map((k) => (
                <small key={k}>
                  {k} assistance used ·{" "}
                  {Object.entries(g.used[k])
                    .map(([m, n]) => m + " " + n)
                    .join(", ") || "none"}
                </small>
              ))}
              {host && (
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => send({ type: "rematch" })}
                  >
                    Rematch
                  </button>
                  <button onClick={() => send({ type: "swap" })}>
                    Swap colors
                  </button>
                  <button onClick={() => adjust(true)}>Adjust odds</button>
                  {c.title && (
                    <button onClick={() => send({ type: "lobby" })}>
                      Return to lobby
                    </button>
                  )}
                </div>
              )}
              <a href="/">Home</a>
            </section>
          )}
          {g.started && !g.result && player && (
            <div className="actions">
              <button
                onClick={() => {
                  if (confirm("Resign this game?")) send({ type: "resign" });
                }}
              >
                Resign
              </button>
              <button
                disabled={!local && g.offer === role}
                onClick={() => send({ type: "draw" })}
              >
                {g.offer ? "Accept draw" : "Offer draw"}
              </button>
              {g.claim && role === s && (
                <button onClick={() => send({ type: "claim" })}>
                  Claim draw · {g.claim}
                </button>
              )}
              {g.undo && (local || g.undo !== role) ? (
                <>
                  <button onClick={() => send({ type: "accept" })}>
                    Allow takeback
                  </button>
                  <button onClick={() => send({ type: "decline" })}>
                    Decline
                  </button>
                </>
              ) : (
                !!c[local ? other(s) : role].uses.Takeback && (
                  <button
                    disabled={!g.moves.length}
                    onClick={() => send({ type: "takeback" })}
                  >
                    Takeback
                  </button>
                )
              )}
            </div>
          )}
          {snap && c.title && (
            <section className="panel">
              <h3>Viewer queue {snap.paused ? "· paused" : ""}</h3>
              {stats}
              {snap.queued && <p>You’re in the queue.</p>}
              {host && (
                <button onClick={() => send({ type: "pause" })}>
                  {snap.paused ? "Resume" : "Pause queue"}
                </button>
              )}
              {host &&
                snap.queue.some((p) => p.approved) &&
                (!g.started || g.result) && (
                  <button
                    onClick={() =>
                      send({
                        type: "select",
                        id: snap.queue.find((p) => p.approved)!.id,
                      })
                    }
                  >
                    Play next
                  </button>
                )}
              {snap.queue.map((p) => (
                <div className="actions" key={p.id}>
                  {p.name} {p.rating}
                  {host && (
                    <>
                      <button
                        disabled={!!g.started && !g.result && p.approved}
                        onClick={() =>
                          send({
                            type: p.approved ? "select" : "approve",
                            id: p.id,
                          })
                        }
                      >
                        {p.approved ? "Play" : "Approve"}
                      </button>
                      <button
                        onClick={() => send({ type: "remove", id: p.id })}
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              ))}
            </section>
          )}
          {!local && host && (!g.started || c.title) && (
            <Invite code={code} stream={!!c.title} />
          )}
          {g.started && (
            <section className="panel">
              <h3>Moves</h3>
              <History g={g} />
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
function History({ g }: { g: Game }) {
  const c = useMemo(() => replay(g), [g]);
  const moves = c.history({ verbose: true });
  c.header(
    "Result",
    g.winner
      ? (g.winner === "host") === g.cfg.white
        ? "1-0"
        : "0-1"
      : g.result
        ? "1/2-1/2"
        : "*",
  );
  return (
    <>
      <p>
        {moves
          .map(
            (m, i) =>
              (m.color === "w" ? m.before.split(" ")[5] + ". " : i ? "" : "…") +
              m.san,
          )
          .join(" ") || "White to move"}
      </p>
      <p>
        Captured ·{" "}
        {moves.map((m) => m.captured && "♟♞♝♜♛"["pnbrq".indexOf(m.captured)])}
      </p>
      <a
        download="game.pgn"
        href={"data:text/plain;charset=utf-8," + encodeURIComponent(c.pgn())}
      >
        Download PGN
      </a>
    </>
  );
}
let audio: AudioContext | undefined;
function Board({
  g,
  enabled,
  send,
  info,
  local,
  black,
  participant,
}: {
  participant: boolean;
  g: Game;
  enabled: boolean;
  send: Send;
  info: (s: Seat) => React.ReactNode;
  local: boolean;
  black: boolean;
}) {
  const [flip, rotate] = useState(black),
    [auto, pass] = useState(false),
    [mute, silence] = useState(false);
  const s = turn(g),
    bottom = auto ? s : flip === g.cfg.white ? "guest" : "host";
  const [premove, setPremove] = useState("");
  const canQueue =
    !local &&
    !!g.started &&
    !g.result &&
    !enabled &&
    g.cfg[black === g.cfg.white ? "guest" : "host"].veto === 0 &&
    !g.cfg[black === g.cfg.white ? "guest" : "host"].uses.Shield;
  useEffect(() => {
    if (enabled && premove) {
      setPremove("");
      if (allowed(replay(g), g.cfg[s]).some((m) => m.lan === premove))
        send({ type: "move", move: premove });
    }
    if (!g.started || g.result) setPremove("");
  }, [enabled, premove, g.started, g.result]);
  const actual = bottom === "host" ? !g.cfg.white : g.cfg.white;
  const last = useRef(g.moves.length);
  useEffect(() => {
    if (!mute && g.moves.length > last.current && audio) {
      const osc = audio.createOscillator(),
        gain = audio.createGain();
      osc.frequency.value = 380;
      gain.gain.value = 0.07;
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.09);
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.1);
    }
    last.current = g.moves.length;
  }, [g.moves.length, mute]);
  return (
    <div>
      {info(other(bottom))}
      <Turn
        key={g.started + "-" + g.moves.length + "-" + g.end + "-" + enabled}
        g={g}
        enabled={enabled}
        send={send}
        black={actual}
      />
      {info(bottom)}
      {participant && canQueue && (
        <details>
          <summary>Premove {premove}</summary>
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault();
              setPremove(String(new FormData(e.currentTarget).get("next")));
            }}
          >
            <input
              aria-label="Premove"
              name="next"
              placeholder="e7e5"
              required
              pattern="[a-h][1-8][a-h][1-8][qrbn]?"
            />
            <button>Queue</button>
            <button type="button" onClick={() => setPremove("")}>
              Clear
            </button>
          </form>
        </details>
      )}
      <div className="actions">
        <button
          aria-label="Flip board"
          onClick={() => {
            pass(false);
            rotate(!actual);
          }}
        >
          <RefreshCw />
        </button>
        <button aria-label="Toggle sound" onClick={() => silence(!mute)}>
          {mute ? <VolumeX /> : <Volume2 />}
        </button>
        {document.fullscreenEnabled && (
          <button
            aria-label="Fullscreen"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
          >
            <Maximize />
          </button>
        )}
        {local && (
          <label>
            <input
              type="checkbox"
              checked={auto}
              onChange={() => pass(!auto)}
            />{" "}
            Auto flip
          </label>
        )}
      </div>
    </div>
  );
}
function BlunderDialog({ answer }: { answer: (yes: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-blunder"
      onCancel={() => answer(false)}
    >
      <h3 id="confirm-blunder">
        Stockfish thinks this is a blunder, are you sure you'd like to make this
        move?
      </h3>
      <div className="actions">
        <button onClick={() => answer(false)}>No</button>
        <button className="primary" onClick={() => answer(true)}>
          Yes
        </button>
      </div>
    </dialog>
  );
}
function Turn({
  g,
  enabled,
  send,
  black,
}: {
  g: Game;
  enabled: boolean;
  send: Send;
  black: boolean;
}) {
  const c = useMemo(() => replay(g), [g]),
    s = turn(g),
    p = g.cfg[s],
    moves = useMemo(() => allowed(c, p), [c, p]);
  const [quality, shade] = useState<Record<string, string>>({});
  const [selected, select] = useState(""),
    [note, tell] = useState(""),
    [marks, mark] = useState<string[]>([]),
    [busy, wait] = useState(false),
    [promotion, promote] = useState(""),
    [warning, confirmMove] = useState(""),
    [confirming, ask] = useState("");
  const vetoFailed = useRef(false);
  const blocked = useRef(new Set<string>());
  const scores = useRef<Score[]>([]);
  const [ready, markReady] = useState(false);
  const fen = c.fen();
  const roots = moves.map((m) => m.lan).join(" ");
  const shield =
    !!p.uses.Shield &&
    (p.uses.Shield > (g.used[s].Shield || 0) || g.seen.includes(s + "Shield"));
  const analyseTurn = enabled && moves.length > 1 && (shield || !!p.veto);
  useEffect(() => {
    scores.current = [];
    markReady(false);
    if (!analyseTurn) return;
    return watchPosition(
      fen,
      roots.split(" "),
      (ranked) => {
        if (!scores.current.length) markReady(true);
        scores.current = ranked;
      },
      () =>
        tell(
          "Background analysis unavailable. Blunder Shield will let moves through.",
        ),
    );
  }, [analyseTurn, fen, roots]);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
      stop();
    },
    [],
  );
  const styles: Record<string, CSSProperties> = {};
  const last = g.moves.at(-1);
  if (last)
    for (const i of [0, 2])
      styles[last.slice(i, i + 2)] = { backgroundColor: "#efd674" };
  if (c.isCheck())
    for (const piece of c.board().flat())
      if (piece?.type === "k" && piece.color === c.turn())
        styles[piece.square] = { backgroundColor: "#fa8278" };
  if (selected) {
    styles[selected] = { boxShadow: "inset 0 0 0 5px #fec744" };
    for (const m of moves)
      if (m.from === selected)
        styles[m.to] = {
          backgroundImage: "radial-gradient(#18443988 21%, transparent 23%)",
        };
  }
  for (const [k, color] of Object.entries(quality))
    styles[k] = { boxShadow: "inset 0 0 0 6px " + color };
  for (const k of marks) styles[k] = { boxShadow: "inset 0 0 0 5px #4771ff" };
  const left = (m: Mode) => p.uses[m] - (g.used[s][m] || 0);
  const seen = (m: Mode) => g.seen.includes(s + m);
  const use = (mode: Mode) => {
    send({ type: "use", mode });
    event("assistance", mode);
  };
  async function engine(fn: () => Promise<void>) {
    wait(true);
    tell("Stockfish is thinking…");
    try {
      await fn();
    } catch {
      tell("Hint unavailable. Try again or play a move.");
    } finally {
      wait(false);
    }
  }
  function play(move: string) {
    if (!enabled || busy) return;
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) {
      tell("Enter a move like e2e4.");
      return;
    }
    const legal = moves.filter((m) => m.lan.startsWith(move));
    if (!legal.length) {
      tell("Choose a legal move.");
      return;
    }
    if (legal.length > 1) {
      promote(move);
      return;
    }
    promote("");
    confirmMove("");
    if (blocked.current.has(move)) {
      select("");
      ask(move);
      return;
    }
    const ranked = scores.current;
    const veto = Math.min(p.veto, moves.length - 1);
    // A separately configured veto still needs a ranking. Never start a
    // search on a move attempt solely for Blunder Shield.
    if (veto && !ranked.length && !vetoFailed.current) {
      void engine(async () => {
        try {
          const top = await analyse(fen, roots.split(" "), veto);
          if (!alive.current) return;
          if (top.some((x) => x.move === move)) {
            tell("Engine veto. Try another move.");
            select("");
          } else send({ type: "move", move });
        } catch {
          vetoFailed.current = true;
          tell("Veto unavailable. Retry your move.");
        }
      });
      return;
    }
    if (ranked.slice(0, veto).some((x) => x.move === move)) {
      tell("Engine veto. Try another move.");
      select("");
      return;
    }
    const best = ranked[veto],
      attempt = ranked.find((x) => x.move === move);
    if (shield && best && attempt && unsafe(best, attempt, p.loss, p.mate)) {
      if (!seen("Shield") && !blocked.current.size) use("Shield");
      blocked.current.add(move);
      select("");
      tell(
        p.block
          ? "Blunder Shield stopped " +
              move +
              ". Try a different move or repeat it to confirm."
          : "Shield warning. This move loses ground.",
      );
      if (!p.block) confirmMove(move);
      return;
    }
    send({ type: "move", move });
  }
  function hint(m: Mode) {
    if ((m === "Square" || m === "Quality") && !selected) {
      tell("Select a piece first.");
      return;
    }
    void engine(async () => {
      if (m === "Threats") {
        const attacked = c
          .board()
          .flat()
          .filter(
            (x) =>
              x &&
              x.color === c.turn() &&
              c.isAttacked(x.square, c.turn() === "w" ? "b" : "w"),
          );
        const list = attacked.map((x) => x!.square);
        const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
        const fields = c.fen().split(" ");
        fields[1] = fields[1] === "w" ? "b" : "w";
        fields[3] = "-";
        const enemy = new Chess(fields.join(" "));
        const profitable = c.isCheck()
          ? []
          : list.filter((square) =>
              enemy.moves({ verbose: true }).some((move) => {
                if (move.to !== square || !move.captured) return false;
                enemy.move(move);
                const safe = !enemy
                  .moves({ verbose: true })
                  .some((m) => m.to === square);
                enemy.undo();
                return safe || values[move.captured] > values[move.piece];
              }),
            );
        mark(list.filter((x) => !profitable.includes(x)));
        shade(Object.fromEntries(profitable.map((x) => [x, "#c63527"])));
        tell(
          "Attacked: " +
            (list.join(", ") || "none") +
            " · Likely material loss (one recapture): " +
            (profitable.join(", ") || "none detected"),
        );
      } else {
        let options = moves;
        if (p.veto) {
          const all = await analyse(
            c.fen(),
            moves.map((x) => x.lan),
          );
          if (!alive.current) return;
          const banned = all
            .slice(0, Math.min(p.veto, moves.length - 1))
            .map((x) => x.move);
          options = moves.filter((x) => !banned.includes(x.lan));
        }
        const roots = options
          .filter(
            (x) => !["Square", "Quality"].includes(m) || x.from === selected,
          )
          .map((x) => x.lan);
        if (!roots.length) {
          tell("Select a movable piece.");
          return;
        }
        const ranked = await analyse(
          c.fen(),
          roots,
          m === "Quality" ? roots.length : 1,
        );
        if (!alive.current) return;
        const best = ranked[0].move,
          from = best.slice(0, 2),
          to = best.slice(2, 4);
        shade(
          m === "Quality"
            ? Object.fromEntries(
                ranked.map((x) => [
                  x.move.slice(2, 4),
                  x.cp >= ranked[0].cp - 50
                    ? "#00734c"
                    : x.cp < ranked[0].cp - 150
                      ? "#c63527"
                      : "#d69217",
                ]),
              )
            : {},
        );
        mark(
          m === "Quality"
            ? []
            : m === "Piece"
              ? [from]
              : m === "Square"
                ? [to]
                : [from, to],
        );
        tell(
          m === "Piece"
            ? "Move the piece on " + from
            : m === "Square"
              ? "Try " + to
              : m === "Quality"
                ? ranked
                    .map(
                      (x) =>
                        x.move.slice(2) +
                        " " +
                        (x.cp >= ranked[0].cp - 50
                          ? "✓"
                          : x.cp < ranked[0].cp - 150
                            ? "×"
                            : "~"),
                    )
                    .join(" · ")
                : best,
        );
        if (m === "Lifeline") {
          send({ type: "move", move: best, mode: m });
          return;
        }
      }
      use(m);
    });
  }
  function click(square: string) {
    if (!enabled || busy) return;
    if (!audio && window.AudioContext) audio = new AudioContext();
    if (selected && moves.some((m) => m.from === selected && m.to === square))
      play(selected + square);
    else
      select(
        moves.some((m) => m.from === square) && selected !== square
          ? square
          : "",
      );
  }
  return (
    <>
      <div
        className="board"
        role="group"
        aria-label={
          "Board. " +
          (c.turn() === "w" ? "White" : "Black") +
          " to move. " +
          c
            .board()
            .flat()
            .filter((x) => x)
            .map(
              (x) =>
                x!.square +
                " " +
                (x!.color === "w" ? "white " : "black ") +
                {
                  p: "pawn",
                  r: "rook",
                  b: "bishop",
                  n: "knight",
                  k: "king",
                  q: "queen",
                }[x!.type],
            )
            .join(", ")
        }
      >
        <Chessboard
          options={{
            ...colors,
            position: c.fen(),
            boardOrientation: black ? "black" : "white",
            squareStyles: styles,
            allowDragging: enabled && !busy,
            onSquareClick: ({ square }) => click(square),
            onPieceDrop: ({ sourceSquare, targetSquare }) => {
              if (targetSquare) play(sourceSquare + targetSquare);
              return false;
            },
          }}
        />
      </div>
      {enabled && (
        <>
          <div role="status">
            {!note && shield && moves.length > 1 && (
              <small>
                {ready
                  ? "Shield ready"
                  : "Shield warming up · Quick moves play immediately"}
              </small>
            )}
            {note}
            {busy && <button onClick={stop}>Cancel</button>}
          </div>
          {promotion && (
            <div className="actions">
              Promote{" "}
              {["q", "r", "b", "n"].map((x, i) => (
                <button key={x} onClick={() => play(promotion + x)}>
                  {["Queen", "Rook", "Bishop", "Knight"][i]}
                </button>
              ))}
            </div>
          )}
          {confirming && (
            <BlunderDialog
              answer={(yes) => {
                if (yes) send({ type: "move", move: confirming });
                ask("");
              }}
            />
          )}
          {warning && (
            <button onClick={() => send({ type: "move", move: warning })}>
              Play anyway
            </button>
          )}
          <div className="actions">
            {modes
              .filter((m) => !["Shield", "Takeback"].includes(m) && p.uses[m])
              .map((m) => (
                <button
                  key={m}
                  disabled={busy || seen(m) || !left(m)}
                  onClick={() => hint(m)}
                >
                  {m} · {count(p.uses[m] === 86400 ? 86400 : left(m))}
                </button>
              ))}
          </div>
          <form
            className="keyboard"
            onSubmit={(e) => {
              e.preventDefault();
              play(String(new FormData(e.currentTarget).get("move")));
            }}
          >
            <input name="move" aria-label="Move like e2e4" placeholder="e2e4" />
            <button>Move</button>
          </form>
        </>
      )}
    </>
  );
}
