# Distribution notes

The application uses React, React DOM, react-chessboard, qrcode and Zod under MIT, chess.js under BSD-2-Clause, lucide-react under ISC and Manrope under the SIL Open Font License. The board uses the default pieces shipped with react-chessboard. Inspect package-lock.json for pinned versions. The asset preparation script collects runtime dependency license files and package metadata into /licenses.txt, including transitive dependencies. Keep these notices and the font license with distributions.

## Stockfish

Stockfish.js 18 by Chess.com and the Stockfish contributors is a separate GPLv3 engine. The app sends UCI text messages to the unmodified stockfish-18-lite-single.js and .wasm files from npm stockfish 18.0.8. The wrapper credits T. Romstad, M. Costalba, J. Kiiski, G. Linscott, other Stockfish contributors and Linmiao Xu for the nets. The full license is copied to /stockfish.txt. The footer links to the source revision reported by the npm package.

- [Source revision and build scripts](https://github.com/nmrugg/stockfish.js/tree/93c994592dcf3b4b21052ab925e9b534df9c0918)
- [Stockfish project](https://github.com/official-stockfish/Stockfish)
- [Network identified by the wrapper](https://tests.stockfishchess.org/nns?network_name=nn-9067e33176e)

Before public distribution verify that recipients can obtain complete, machine-readable corresponding source for the exact binaries, including build scripts, network files and any changes, at no extra charge. Preserve notices, link directly from the download location and maintain access for as long as required. Archive and host the corresponding source alongside the release if upstream availability or completeness cannot be guaranteed. This repository includes a build-time binary copy and a source link, not a mirrored engine source archive.
