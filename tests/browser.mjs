import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const origin = process.env.APP_URL || "http://localhost:5173";
async function page(width) {
  const p = await browser.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(6500);
  p.on("pageerror", (e) => console.error(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 200));
  });
  return p;
}
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const move = async (p, lan) => {
  for (const sq of [lan.slice(0, 2), lan.slice(2)])
    await p
      .locator('[data-square="' + sq + '"]')
      .first()
      .click();
  await p
    .getByText(lan.slice(2), { exact: false })
    .first()
    .waitFor({ timeout: 1800 })
    .catch(() => {});
};
try {
  const a = await page(1360),
    b = await page(390);
  await a.goto(origin);
  await a.locator("h1").waitFor();
  await a.evaluate(() => document.fonts.ready);
  await a.screenshot({ path: "/tmp/home.png" });
  await click(a, "Create game");
  await click(a, "Create room");
  await a.getByText("Invite a friend").waitFor();
  await b.goto(a.url());
  await click(b, "Join game");
  await click(b, "Ready");
  await click(a, "Ready");
  await a.getByText("Offer draw").waitFor();
  await b.screenshot({ path: "/tmp/mobile.png" });
  for (const p of [a, b])
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await move(a, "f2f3");
  await b.reload();
  await b.getByText("Offer draw").waitFor();
  await move(b, "e7e5");
  await move(a, "g2g4");
  await move(b, "d8h4");
  for (const p of [a, b]) await p.getByText(/Checkmate/).waitFor();
  await click(a, "Rematch");
  for (const p of [a, b]) await click(p, "Ready");
  await b.getByText("Offer draw").waitFor();
  console.log("Multiplayer, reload, mate, rematch passed");
  await a.goto(origin + "/?preset=3");
  await click(a, "Local");
  await click(a, "Start game");
  await move(a, "e2e4");
  await click(a, "Best move · 5");
  await a.getByText(/Best move · 4/).waitFor({ timeout: 16000 });
  console.log("Local Stockfish passed");
} finally {
  await browser.close();
}
