# Chess but Fair

## Different skill. Equal chances.

Create a private room, send its link or QR code, review the odds and press Ready on both devices. For pass-and-play, choose Play locally. No account, database service or API key is required.

## Game setup

Each player starts with ten minutes and no increment. Choose a preset or open Advanced for minutes, seconds and the per-move increment in seconds. Select 15+10 for fifteen minutes with a ten-second increment. New assistance switches default to unlimited. In Advanced, select a use limit for each active switch. Hover, tap or focus an information icon for details.

Choose a board preset to replace both back ranks while keeping kings and pawns. Select the active preset again or use Reset for the standard board. In Advanced, drag pieces from either tray or select a piece and tap its destination. Tap a board piece to remove it. Kings can be relocated. Finish any invalid edits before saving or playing.

## Run locally

Use Node 24 and npm on Linux. From the repository root run

```sh
npm ci
npm run check
npm test
npm run build
npm run preview
```

The last command runs Wrangler locally on port 8787. Build before starting it and restart it after a new build. For hot reload, leave Wrangler running and use `npm run dev` in a second terminal. Vite on port 5173 proxies the API and WebSockets. Vite alone supports local games. The static guides are generated during the production build.

In a second terminal, with Wrangler running, use

```sh
npm run rooms
APP_URL=http://localhost:8787 npm run e2e
```

The WebSocket tests create an approval lobby. The browser test uses two isolated Chromium contexts, including a 390px viewport, to play Fool’s Mate with a reload and start a rematch. It also loads Stockfish for a local hint. The script writes screenshots to /tmp. Use a disposable local server for these tests.

## Configuration and deployment

For Cloudflare Workers Builds, select the repository root, enable automatic dependency installation and use `npx wrangler deploy`. Wrangler runs `npm run build` before packaging the Worker and dist. Leave the separate build command blank. Set NODE_VERSION to 24.

- `SITE_URL` sets the build-time canonical origin. The fallback https://chessbutfair.com is an assumption. Set it to your verified HTTPS domain before deployment.
- `APP_URL` overrides the test origin. Browser tests default to Vite, socket tests to Wrangler. `CHROME` overrides /usr/bin/chromium.
- The npm cache and local Wrangler configuration use writable temporary directories for this cloud workspace. Local Durable Object data lives under .wrangler.
- No runtime secrets are required. A deployer needs Cloudflare authorization with Workers and Durable Objects access. Never put tokens in frontend configuration.

For a separately approved release, run `SITE_URL=https://your-domain.example npm run build` with the real origin. Inspect the generated notices, sitemap, index headers and source links. Use `npx wrangler deploy --dry-run` to inspect the bundle. After checking quotas, pricing and account selection, an authorized operator can run `npx wrangler deploy` and bind the domain. The SQLite Durable Object migration and assets are in wrangler.jsonc. Worker static assets replace a separate Pages origin so sockets and invites remain same-origin. No infrastructure is provisioned by the local setup.

## Architecture and trust

- src/game.ts defines Zod schemas, chess.js legality, SAN replay, odds, clock transitions and command sequencing. The same module runs on the device for local games and inside a Worker for remote games. Coordinates such as e2e4 and a7a8q work in the keyboard move field. Zero time means unlimited. Assistance uses 0 for disabled and 86400 for effectively unlimited.
- src/worker.ts routes normalized codes to distinct Durable Objects. Synchronous storage operations reserve rooms and persist snapshots. Random six-digit codes retry collisions. A separate per-IP object limits discovery and creation requests. Public snapshots omit bearer credentials. Random seat tokens live in browser local storage and travel in WebSocket messages. Use HTTPS. Anyone with the invitation can take an open seat. Use /watch/CODE for viewers and /obs/CODE?qr=1 for a transparent source. Remove qr=1 to hide the QR and add stats=0 to hide the record. Rooms expire 24 hours after creation.
- Commands carry a monotonically increasing sequence. The server checks role, turn, move, timestamps, increment, drain, restricted pieces and usage counters. The client estimates clock display from server timestamps. Alarms settle flags and disconnects. When all legal moves use restricted pieces, the restriction lifts for that turn. A takeback restores pre-move clock values and retains assistance spent. Threefold repetition and fifty moves allow a claim. Fivefold and seventy-five moves end automatically.
- src/engine.ts runs the single-thread lite Stockfish build in a separate browser worker. MultiPV compares candidate scores from the same root perspective. Piece-specific hints restrict root moves. Searches time out, cache up to 50 results and terminate on turn changes. The clock keeps running. Engine veto always leaves a choice. Blunder Shield starts a separate background search on the protected turn. It compares complete iterations from depth five, deepening for up to three seconds on devices with four or fewer logical processors and 6.5 seconds elsewhere. The latest ranking stays available for the rest of the turn. Early moves pass immediately without spending a shield use. The first intervention costs one use for the turn. Repeating the same blocked move prompts for confirmation. No keeps the position and Yes plays the move. A separately enabled Engine Veto can still require a search if its ranking is unavailable. Engine failures allow ordinary play. Modified clients can bypass engine-derived restrictions, so play consensually with trusted friends.
- src/play.tsx handles games, stream controls, reconnection, PGN and read-only views. src/setup.tsx handles presets and odds. Local browser events named cbf carry event names and short categories. There is no external analytics collector. Avoid transmitting names, tokens, ratings or invitation codes when adding one.
- Keep future durable account ownership and aggregate statistics separate from temporary room sessions. Add optional themes, coaching presets or streamer tools through configuration, without inserting ads into games.

## Release limits and roadmap

The current build has local functional coverage. It has not been load-tested or deployed. Before a public launch, test browser/network suspension, simultaneous commands, large queues, assistive technology and physical phones. Add production abuse monitoring, stronger moderation, queue cleanup, per-room connection limits, a retention policy for rate-limit records and a review of token storage. Six-digit codes remain guessable.

FEN validation checks structure, kings, castling pieces and basic legality. It does not prove historical reachability. Rare dead positions and mating potential on timeout need deeper adjudication. Threat estimates inspect one recapture, not full tactical sequences. The streamer queue remains alongside the result until the host picks a viewer or returns to the lobby. Premoves use coordinate input. Saved presets are device-local. A fresh offline page load still needs the static files.

See [third-party licensing](LICENSES.md) and [implementation milestones](PLAN.md).
