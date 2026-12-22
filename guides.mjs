import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const base = new URL(process.env.SITE_URL || "https://chessbutfair.com").origin;
const pages = [
  [
    "chess-with-odds",
    "How to play chess with odds",
    "Start with one small advantage for the less experienced player. A knight is a useful first experiment when one friend wins most games.",
    "Try two games with the same odds and different colors. If the same player wins both, change just one setting so you can tell what helped.",
    1,
  ],
  [
    "chess-with-time-odds",
    "Chess with different clocks",
    "Time odds preserve familiar openings. Give a fast club player a minute while a friend learning the rules gets ten.",
    "Each clock counts only during that side’s turn. Add a two-second increment to the faster clock if endgames become too frantic. Set a clock to zero for unlimited thinking time.",
    2,
  ],
  [
    "chess-with-material-odds",
    "Choosing material odds",
    "A material handicap removes pieces before play. Start with a pawn for close rivals, a minor piece for a regular winner or a rook for a larger gap.",
    "Select the stronger player’s color and tap a piece on the setup board to remove it. Check the newly open lines before confirming the position.",
    1,
  ],
  [
    "queen-odds",
    "Playing without a queen",
    "Queen odds give a beginner a substantial advantage against an experienced opponent. The queen is worth roughly nine pawns, though its practical value depends on coordination.",
    "The host starts without the white queen. As the stronger side, develop with tempo. As the learner, exchange active attackers and protect your queen from forks.",
    0,
  ],
  [
    "rook-odds",
    "Playing with rook odds",
    "Rook odds often become most noticeable after queens come off the board. Try this when a knight handicap still leaves one player winning easily.",
    "The a1 rook starts off the board, removing White’s queenside castling option. Keep the other rook connected to open files and plan kingside safety early.",
    5,
  ],
  [
    "knight-odds",
    "Playing with knight odds",
    "Giving up a knight makes opening development less familiar for a stronger player without changing the pawn structure.",
    "The b1 knight is absent. White can still castle either way. Black can contest central squares like d5 without worrying about a knight developing to c3.",
    1,
  ],
  [
    "chess-with-hints",
    "How to share a chessboard with Stockfish hints",
    "Give a learner five chances to consult Stockfish. For a teaching game, try Piece hints instead so the learner still chooses the destination.",
    "On your turn choose Best move to highlight both squares, or select a piece and choose Square to limit the search. Your clock keeps running, so leave a little time in reserve.",
    3,
  ],
  [
    "chess-with-blunder-protection",
    "Practice with Blunder Shield",
    "Blunder Shield compares a candidate with a stronger move from the same position. A two-pawn threshold can catch a hanging piece while leaving smaller inaccuracies alone.",
    "Choose warning mode for coaching or blocking mode for a second attempt. The estimate comes from a short browser search and can miss tactics. Try explaining the warning before playing again.",
    4,
  ],
  [
    "play-chess-with-friends",
    "Private chess with friends",
    "Choose a memorable room code for a call, or let the host generate six digits. A nearby friend can scan the invitation QR code.",
    "Share the invitation directly. The first player to join can take the open seat. Both players check the terms and press Ready. For a single device, select Local in setup.",
    -1,
  ],
  [
    "streamer-mode",
    "Hosting a chess challenge on stream",
    "Create a named lobby with a short code viewers can type. Enable approval to curate the queue, then pick an opponent and review the odds together.",
    "Copy the OBS link into a browser source. Remove the qr query parameter to hide the invitation. Pause the queue before the last round and use the spectator link for read-only viewing.",
    8,
  ],
];
const file = readFileSync("dist/index.html", "utf8");
const css = file.match(/<link rel="stylesheet"[^>]*>/)?.[0] || "";
for (const [slug, title, desc, body, id] of pages) {
  const link = base + "/" + slug;
  mkdirSync("dist/" + slug, { recursive: true });
  writeFileSync(
    "dist/" + slug + "/index.html",
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Chess but Fair</title><meta name="description" content="${desc}"><link rel="canonical" href="${link}"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${link}"><link rel="icon" href="/mark.svg">${css}<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Article", headline: title, description: desc, url: link })}</script></head><body><div class="page"><nav><a class="brand" href="/"><img src="/mark.svg" width="38" alt="">Chess but Fair</a></nav><main class="hero"><article><h1>${title}</h1><p>${desc}</p><p>${body}</p><a class="primary" style="display:inline-block;padding:16px;border-radius:10px" href="/?preset=${id}">Create game →</a></article><img src="/balance.svg" alt=""></main></div></body></html>`,
  );
}
writeFileSync(
  "dist/index.html",
  file.replace("</head>", `<link rel="canonical" href="${base}/"></head>`),
);
writeFileSync(
  "dist/sitemap.xml",
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    ["", ...pages.map((p) => p[0])]
      .map((path) => "<url><loc>" + base + "/" + path + "</loc></url>")
      .join("") +
    "</urlset>",
);
writeFileSync(
  "dist/robots.txt",
  "User-agent: *\nDisallow: /api/\nSitemap: " + base + "/sitemap.xml",
);
writeFileSync(
  "dist/_headers",
  ["join", "watch", "obs", "api"]
    .map(
      (p) =>
        "/" +
        p +
        "/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store",
    )
    .join("\n"),
);
