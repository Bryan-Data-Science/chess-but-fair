import {
  copyFileSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
for (const ext of ["js", "wasm"]) {
  const f = "stockfish-18-lite-single." + ext;
  copyFileSync("node_modules/stockfish/bin/" + f, "public/" + f);
}
copyFileSync("node_modules/stockfish/Copying.txt", "public/stockfish.txt");
let notices = "";
for (const [path, p] of Object.entries(
  JSON.parse(readFileSync("package-lock.json")).packages,
)) {
  if (!path || p.dev || !p.license) continue;
  notices += path + " " + p.version + " " + p.license + "\n";
  for (const file of readdirSync(path).filter((f) =>
    /^(licen[sc]e|ofl|copying)(\.|$)/i.test(f),
  ))
    notices += readFileSync(path + "/" + file, "utf8") + "\n";
}
writeFileSync("public/licenses.txt", notices);
