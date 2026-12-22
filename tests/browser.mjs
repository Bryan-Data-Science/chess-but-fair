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
  await a.goto(origin + "/?preset=-1");
  const host = a.locator(".settings").first();
  const guest = a.locator(".settings").last();
  assert.equal(await host.getByLabel("Minutes").count(), 0);
  assert.equal(
    await host.locator(".clockOptions [aria-pressed=true]").innerText(),
    "10",
  );
  await click(host, "15+10");
  await click(guest, "3");
  const shield = host.getByRole("switch", { name: "Blunder Shield" });
  await shield.click();
  assert.equal(await host.getByLabel("Blunder Shield uses").count(), 0);
  await host.getByLabel("About Blunder Shield").hover();
  await host
    .getByRole("tooltip")
    .filter({ hasText: /Checks moves/ })
    .waitFor();
  await click(a, "Only queens");
  await click(a, "Advanced");
  assert.equal(await host.getByLabel("Minutes").inputValue(), "15");
  assert.equal(await guest.getByLabel("Minutes").inputValue(), "3");
  assert.equal(await host.getByLabel("Increment").inputValue(), "10");
  await host.getByLabel("Seconds").fill("45");
  await host.getByLabel("Blunder Shield uses").selectOption("3");
  await shield.click();
  assert.equal(await host.getByLabel("Blunder Shield uses").count(), 0);
  const fen = a.getByLabel("Starting FEN");
  assert.match(await fen.inputValue(), /^qqqqkqqq.*QQQQKQQQ w - /);
  await click(a, "Reset");
  const square = (name) => a.locator('[data-square="' + name + '"]');
  for (const [name, to, expected] of [
    ["White knight", "d1", "RNBNKBNR"],
    ["Black bishop", "d8", "rnbbkbnr"],
  ]) {
    await square(to).click();
    const button = a.getByRole("button", { name, exact: true });
    await button.scrollIntoViewIfNeeded();
    const from = await button.boundingBox(),
      target = await square(to).boundingBox();
    await a.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await a.mouse.down();
    await a.mouse.move(
      target.x + target.width / 2,
      target.y + target.height / 2,
      { steps: 16 },
    );
    await a.mouse.up();
    await a.waitForFunction(
      (s) => document.querySelector(".layout aside input").value.includes(s),
      expected,
    );
  }
  console.log("Time controls, assistance, presets and both piece trays passed");
  const { defaults } = await import("../src/game.ts");
  const challenge = defaults();
  challenge.fen =
    "rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2";
  challenge.host.uses.Shield = 1;
  async function launchShield(page) {
    await page.goto(
      origin + "/?challenge=" + encodeURIComponent(JSON.stringify(challenge)),
    );
    await click(page, "Local");
    await click(page, "Start game");
  }
  async function blunder(page) {
    for (const sq of ["g2", "g4"])
      await page.locator('[data-square="' + sq + '"]').click();
  }
  await launchShield(a);
  await a
    .getByText("Shield ready", { exact: true })
    .waitFor({ timeout: 12000 });
  await blunder(a);
  await a.getByText(/Blunder Shield stopped/).waitFor();
  await blunder(a);
  const popup = a.getByRole("dialog");
  await popup
    .getByText(
      "Stockfish thinks this is a blunder, are you sure you'd like to make this move?",
    )
    .waitFor();
  await click(popup, "No");
  await blunder(a);
  await click(popup, "Yes");
  await a.getByText(/2\. g4/).waitFor();
  await b.route("**/stockfish-18-lite-single.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "// Deliberately silent engine",
    }),
  );
  await launchShield(b);
  await blunder(b);
  await b.getByText(/2\. g4/).waitFor({ timeout: 1200 });
  console.log(
    "Shield block, repeated attempts, No, Yes and immediate fallback passed",
  );
} finally {
  await browser.close();
}
