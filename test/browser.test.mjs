import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const root = new URL("../", import.meta.url);
const keepScreenshots = Boolean(process.env.SCREENSHOT_DIR);
const screenshotDirectory = process.env.SCREENSHOT_DIR
  ? path.resolve(process.env.SCREENSHOT_DIR)
  : await mkdtemp(path.join(os.tmpdir(), "3d-site-gen-screenshots-"));
const port = 41000 + Math.floor(Math.random() * 1000);
const baseUrl = `http://127.0.0.1:${port}`;
await mkdir(screenshotDirectory, { recursive: true });

function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CHROMIUM_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      `No Chrome/Chromium executable found. Set CHROME_BIN or CHROMIUM_PATH. Checked: ${candidates.join(", ")}`,
    );
  }
  return found;
}

const server = spawn(process.execPath, ["serve.ts"], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverErrors = "";
server.stderr.on("data", (chunk) => { serverErrors += chunk; });

try {
  await waitForServer(`${baseUrl}/`);
  const browser = await chromium.launch({
    executablePath: resolveChromeExecutable(),
    headless: true,
    args: [
      "--mute-audio",
      // Never touch the real macOS Keychain / OS password store from tests.
      "--use-mock-keychain",
      "--password-store=basic",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-gpu-sandbox",
    ],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });
    const browserFailures = [];
    page.on("pageerror", (error) => browserFailures.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") browserFailures.push(`console: ${message.text()}`);
    });

    await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__site3d?.getState().activeGeometry?.walls === 4);
    const browserContract = await page.evaluate(() => {
      const output = window.__site3d.normalizeSource("sitemap", '{"title":"Parity","urls":["/one"]}');
      let invalidMessage = "";
      try { window.__site3d.normalizeSource("sitemap", "not-json"); } catch (error) { invalidMessage = error.message; }
      return { output, invalidMessage };
    });
    assert.equal(browserContract.output.name, "Parity", "browser executes the shared normalization output contract");
    assert.equal(browserContract.invalidMessage, "The sitemap must be valid JSON or XML.", "browser executes the shared invalid-input contract");
    const beforePath = path.join(screenshotDirectory, "before-generation.png");
    await page.screenshot({ path: beforePath, fullPage: true });

    await submitSource(page, "sitemap", JSON.stringify({
      path: "/", title: "Test Atlas", description: "Root room",
      children: [
        { path: "/docs", title: "Docs", children: [{ path: "/docs/api", title: "API", description: "API reference plaque" }] },
        { path: "/about", title: "About" },
      ],
    }));
    await assertScene(page, { kind: "sitemap", areas: 4, minimumPlaques: 4, activePortals: 2 });
    assert.equal(await page.locator("#plaque-list").getByText("Root room").count(), 1, "sitemap root plaque is visible");

    await submitSource(page, "links", `<nav>
      <a href="/alpha">Alpha room</a>
      <a href="/beta">Beta room</a>
      <a href="/beta">Duplicate beta</a>
      <a href="https://example.test/gamma">Gamma room</a>
    </nav>`);
    await assertScene(page, { kind: "links", areas: 4, minimumPlaques: 4, activePortals: 3 });
    assert.equal(await page.locator('[data-testid="portal-button"]').count(), 3, "HTML links generate unique portal controls");

    await submitSource(page, "markdown", `# Browser Field Notes

Visible introduction.

## First room

The first plaque has useful content.

### Nested room

Nested content remains connected.

## Last room

The last plaque is readable.`);
    await assertScene(page, { kind: "markdown", areas: 4, minimumPlaques: 4, activePortals: 2 });
    assert.equal(await page.locator("#plaque-list").getByText("Visible introduction.").count(), 1, "Markdown introduction is shown on a plaque");

    const canvas = page.locator("#scene-canvas");
    const box = await canvas.boundingBox();
    assert(box, "Three.js canvas has a rendered size");

    const orbitBefore = await cameraPosition(page);
    await page.locator("#mode-orbit").click();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.38, { steps: 8 });
    await page.mouse.up();
    const orbitAfter = await cameraPosition(page);
    assert.notDeepEqual(roundVector(orbitAfter), roundVector(orbitBefore), "orbit drag changes the camera position");

    await page.locator("#mode-walk").click();
    await canvas.focus();
    const walkBefore = await cameraPosition(page);
    await page.keyboard.press("w");
    const walkAfter = await cameraPosition(page);
    assert.notDeepEqual(roundVector(walkAfter), roundVector(walkBefore), "W changes the walk camera position");
    assert.equal((await page.evaluate(() => window.__site3d.getState().mode)), "walk", "walk mode is active");

    await page.locator("#reset-camera").click();
    const portalPoint = await page.evaluate(() => window.__site3d.viewer.getPortalScreenPosition());
    assert(portalPoint && Number.isFinite(portalPoint.x), "a 3D portal projects to a pointer target");
    const initialArea = await page.locator("#active-area").getAttribute("data-area-id");
    await page.mouse.move(portalPoint.x, portalPoint.y);
    await page.waitForFunction(() => document.body.hasAttribute("data-hovered-portal"));
    assert.equal(await page.locator("#portal-tooltip").isVisible(), true, "portal hover displays a visible tooltip");
    await page.mouse.click(portalPoint.x, portalPoint.y);
    await page.waitForFunction((previous) => window.__site3d.getState().activeAreaId !== previous, initialArea);
    const navigated = await page.evaluate(() => window.__site3d.getState());
    assert.notEqual(navigated.activeAreaId, initialArea, "3D portal click changes active area");
    assert.equal(new URL(page.url()).hash, `#${navigated.activeAreaId}`, "3D portal click updates the area hash");
    assert.equal(await page.locator("#active-area").getAttribute("data-area-id"), navigated.activeAreaId, "visible room details follow active 3D room");
    assert.equal(navigated.activeGeometry.walls, 4, "destination room geometry replaces the visible scene");
    await page.waitForFunction(() => document.querySelector("#portal-tooltip").hidden && !document.body.hasAttribute("data-hovered-portal"));
    assert.equal(await page.locator("#portal-tooltip").isHidden(), true, "navigation clears the visible portal tooltip");
    assert.equal(await page.locator("body").getAttribute("data-hovered-portal"), null, "navigation clears the DOM hover marker");
    const afterPath = path.join(screenshotDirectory, "after-portal-navigation.png");
    await page.screenshot({ path: afterPath, fullPage: true });

    await page.goto(`${baseUrl}/?forceFallback=1`, { waitUntil: "networkidle" });
    await page.locator("#webgl-fallback").waitFor();
    await submitSource(page, "links", "/fallback-one | Fallback one\n/fallback-two | Fallback two");
    assert.equal((await page.evaluate(() => window.__site3d.getState().webgl)), false, "forced WebGL fallback is active");
    assert.equal(await page.locator('[data-testid="portal-button"]').count(), 2, "fallback retains portal navigation");
    await page.locator('[data-testid="portal-button"]').first().click();
    await page.waitForFunction(() => location.hash === "#/fallback-one" || location.hash === "#fallback-one");
    assert.match(await page.locator("#active-area").textContent(), /Fallback one/, "fallback portal reveals destination plaque and room details");
    const fallbackPath = path.join(screenshotDirectory, "webgl-fallback.png");
    await page.screenshot({ path: fallbackPath, fullPage: true });

    for (const filePath of [beforePath, afterPath, fallbackPath]) {
      const info = await stat(filePath);
      assert(info.size > 0, `expected non-empty screenshot at ${filePath}`);
    }

    assert.deepEqual(browserFailures, [], `browser emitted errors:\n${browserFailures.join("\n")}`);
    console.log("Browser acceptance passed: 3 source submissions, generated geometry, orbit/walk camera movement, 3D hover/click/hash navigation, and WebGL fallback.");
    console.log(`Screenshots (${keepScreenshots ? "kept" : "verified in temp dir"}): ${beforePath}, ${afterPath}, ${fallbackPath}`);
  } finally {
    await browser.close();
  }
} finally {
  server.kill("SIGTERM");
  await Promise.race([new Promise((resolve) => server.once("exit", resolve)), new Promise((resolve) => setTimeout(resolve, 1000))]);
  if (server.exitCode && server.exitCode !== 143) console.error(serverErrors);
  if (!keepScreenshots) {
    await rm(screenshotDirectory, { recursive: true, force: true });
  }
}

async function submitSource(page, kind, source) {
  await page.locator("#source-kind").selectOption(kind);
  await page.locator("#source-input").fill(source);
  await page.locator("#generate").click();
  await page.waitForFunction((expected) => window.__site3d?.getState().sceneData?.sourceKind === expected, kind);
  assert.equal(await page.locator("#form-error").isHidden(), true, `${kind} submitted without a validation error`);
}

async function assertScene(page, expected) {
  const state = await page.evaluate(() => window.__site3d.getState());
  assert.equal(state.webgl, true, "a genuine WebGL Three.js renderer is active");
  assert.equal(state.sceneData.sourceKind, expected.kind);
  assert.equal(state.areaCount, expected.areas);
  assert.equal(state.roomCount, expected.areas, "every area has room geometry metadata");
  assert(state.plaqueCount >= expected.minimumPlaques, "plaque count is generated from source content");
  assert.equal(state.activeGeometry.floors, 1);
  assert.equal(state.activeGeometry.walls, 4);
  assert.equal(state.activeGeometry.portals, expected.activePortals);
  assert.equal(state.activeGeometry.plaques, 1);
}

async function cameraPosition(page) {
  return page.evaluate(() => window.__site3d.getState().camera.position);
}

function roundVector(vector) {
  return vector.map((value) => Math.round(value * 1000) / 1000);
}

async function waitForServer(url) {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* server is still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Local server did not start: ${serverErrors}`);
}
