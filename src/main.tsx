import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  Users,
  Radio,
  Moon,
  Sun,
  ChevronRight,
  Scale,
  Clock,
  Lightbulb,
  Menu,
} from "lucide-react";
import { defaults, schema, normalize, start, type Config } from "./game.ts";
import { preset, presets } from "./presets.ts";
import { Setup } from "./setup.tsx";
import { Play } from "./play.tsx";
import "@fontsource-variable/manrope";
import "./style.css";
const [, route, code] = location.pathname.split("/");
const params = new URLSearchParams(location.search);
function initial() {
  try {
    if (params.has("challenge")) {
      const c = schema.parse(JSON.parse(params.get("challenge")!));
      start(c.fen);
      return c;
    }
  } catch {
    return null;
  }
  if (params.has("preset")) return preset(Number(params.get("preset")));
  return null;
}
function App() {
  const [dark, theme] = useState(localStorage.theme === "dark"),
    [menu, toggle] = useState(false),
    [all, show] = useState(false),
    [input, type] = useState(""),
    [error, warn] = useState("");
  const [cfg, edit] = useState<Config | null>(initial),
    [local, setLocal] = useState(false),
    [game, start] = useState<Config | null>(null);
  const open = (c: Config, l = false) => {
    edit(c);
    setLocal(l);
    toggle(false);
    scrollTo(0, 0);
  };
  const overlay = route === "obs";
  return (
    <div className={overlay ? "overlay" : dark ? "page dark" : "page"}>
      {!overlay && (
        <header>
          <nav>
            <a className="brand" href="/">
              <img src="/mark.svg" width="38" />
              Chess but Fair
            </a>
            <button
              className="mobile plain"
              aria-label="Menu"
              onClick={() => toggle(!menu)}
            >
              <Menu />
            </button>
            <div className={"links " + (menu ? "visible" : "")}>
              <a href="/#how">How it works</a>
              <a href="/#presets">Presets</a>
              <button className="plain" onClick={() => open(preset(8))}>
                <Radio /> Streamer mode
              </button>
            </div>
            <button
              className="plain"
              aria-label="Change theme"
              onClick={() => {
                localStorage.theme = dark ? "light" : "dark";
                theme(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </nav>
        </header>
      )}
      {cfg ? (
        <Setup
          initial={cfg}
          local={local}
          close={() => edit(null)}
          launch={(c) => {
            edit(null);
            start(c);
          }}
        />
      ) : game || code ? (
        <Play
          local={game}
          code={code}
          watch={route !== "join"}
          overlay={overlay}
        />
      ) : (
        <main>
          <section className="hero">
            <div>
              <div className="eyebrow">
                <Scale /> Chess with odds
              </div>
              <h1>
                Different skill.
                <br />
                <em>Equal chances.</em>
              </h1>
              <p>
                Play chess with friends of any level. Set the odds with missing
                pieces, time limits, and smart hints.
              </p>
              <div className="actions">
                <button className="primary" onClick={() => open(defaults())}>
                  <Plus />
                  Create game
                </button>
                <button onClick={() => open(defaults(), true)}>
                  <Users />
                  Play locally
                </button>
              </div>
              <form
                className="join"
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    location.href = "/join/" + normalize(input);
                  } catch {
                    warn("Enter a valid invite code");
                  }
                }}
              >
                <input
                  aria-label="Invite code"
                  placeholder="Enter invite code"
                  value={input}
                  onChange={(e) => type(e.target.value)}
                />
                <button className="plain">
                  Join game <ArrowRight />
                </button>
              </form>
              {error && <p role="alert">{error}</p>}
            </div>
            <img
              src="/balance.svg"
              alt="A knight and a pawn balancing on a chessboard"
            />
          </section>
          <section id="presets">
            <div className="row">
              <h2>Popular presets</h2>
              <button className="plain accent" onClick={() => show(!all)}>
                {all ? "Show less" : "View all"}
                <ChevronRight />
              </button>
            </div>
            <div className="cards">
              {presets
                .slice(0, all ? undefined : 5)
                .map(([title, sub, Icon, color], i) => (
                  <button key={title} onClick={() => open(preset(i))}>
                    <span style={{ background: color }}>
                      <Icon />
                    </span>
                    <ArrowUpRight />
                    <b>{title}</b>
                    <small>{sub}</small>
                  </button>
                ))}
            </div>
          </section>
          <section id="how">
            <h2>How it works</h2>
            <div className="cols">
              {[
                [
                  Scale,
                  "Material odds",
                  "Remove a piece from the stronger side before the first move.",
                  "material-odds",
                ],
                [
                  Clock,
                  "Time odds",
                  "Give one player extra thinking time or a bigger increment.",
                  "time-odds",
                ],
                [
                  Lightbulb,
                  "Engine assistance",
                  "Agree on a hint budget or catch blunders before they land.",
                  "hints",
                ],
              ].map(([Icon, title, body, path]) => (
                <article key={String(title)}>
                  <Icon />
                  <h3>{String(title)}</h3>
                  {String(body)} <a href={"/chess-with-" + path}>Learn more</a>
                </article>
              ))}
            </div>
          </section>
          <h2>Frequently asked questions</h2>
          {[
            [
              "Do I need an account?",
              "No. Create a game and send a friend your link, QR code or invite code. Both players review the odds and confirm before the clock starts.",
            ],
            [
              "Can we play on one device?",
              "Choose Play locally and pass the board between turns. No room server is needed.",
            ],
            [
              "Is assistance hidden?",
              "Both players can see the agreed limits. Stockfish runs in your browser while your clock continues. Play with people you trust.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              {a}
            </details>
          ))}
        </main>
      )}
      {!overlay && (
        <footer>
          Chess but Fair <a href="/licenses.txt">Licenses</a>{" "}
          <a href="/stockfish.txt">Stockfish GPLv3</a>{" "}
          <a href="https://github.com/nmrugg/stockfish.js/tree/93c994592dcf3b4b21052ab925e9b534df9c0918">
            Engine source
          </a>
        </footer>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
