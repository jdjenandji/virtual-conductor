/**
 * Mobile-emulation smoke test for Virtual Conductor audio.
 * Run: node scripts/test-mobile-audio.mjs
 */
import { chromium, devices } from "playwright";
import { spawn } from "child_process";
import http from "http";

const PORT = 8765;

function waitForServer(ms = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      http.get(`http://127.0.0.1:${PORT}/game.html`, (res) => {
        res.resume();
        resolve();
      }).on("error", () => {
        if (Date.now() - start > ms) reject(new Error("server timeout"));
        else setTimeout(tick, 200);
      });
    };
    tick();
  });
}

const server = spawn("python3", ["-m", "http.server", String(PORT)], { cwd: "/workspace", stdio: "ignore" });

try {
  await waitForServer();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    ...devices["iPhone 13"],
    permissions: ["camera"],
  });
  await context.addInitScript(() => {
    window.__plays = [];
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      window.__plays.push({ t: Date.now(), paused: this.paused, src: this.currentSrc?.slice(-40) });
      return orig.apply(this, args);
    };
    const fakeTrack = { stop() {}, getSettings() { return { width: 640, height: 480 }; } };
    const fakeStream = { getTracks() { return [fakeTrack]; }, getVideoTracks() { return [fakeTrack]; } };
    navigator.mediaDevices.getUserMedia = async () => fakeStream;
  });

  const page = await context.newPage();
  const logs = [];
  page.on("console", (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));

  await page.goto(`http://127.0.0.1:${PORT}/game.html?v=64`, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const skip = document.getElementById("skipIntroBtn");
    if (skip && skip.offsetParent !== null) skip.click();
    else if (typeof skipIntro === "function") skipIntro();
    else {
      const s = document.getElementById("skipIntroBtn");
      if (s) { s.style.display = "block"; s.click(); }
    }
  }).catch(() => {});
  // Fallback: click through intro START then skip
  const introStart = page.locator("#playIntroBtn");
  if (await introStart.isVisible({ timeout: 2000 }).catch(() => false)) await introStart.click();
  const skipBtn = page.locator("#skipIntroBtn");
  if (await skipBtn.isVisible({ timeout: 3000 }).catch(() => false)) await skipBtn.click();
  await page.waitForTimeout(1000);

  await page.waitForFunction(() => {
    const c = document.getElementById("conductorSelect");
    const t = document.getElementById("titleScreen");
    return (c && c.style.display !== "none") || (t && t.style.display !== "none");
  }, { timeout: 20000 });

  const onConductor = await page.evaluate(() => document.getElementById("conductorSelect").style.display !== "none");
  if (!onConductor) await page.locator("#toStageBtn").click({ timeout: 5000 });

  await page.locator("#toStageBtn").click({ timeout: 15000 });
  await page.locator("#condContinueBtn").click({ timeout: 5000 });
  await page.locator("#stageSelectBtn").click({ timeout: 5000 });

  // Tap START (audio unlock gesture)
  await page.locator("#instStartBtn").click();

  await page.waitForTimeout(12000);

  const diag = await page.evaluate(() => {
    const song = document.getElementById("song");
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctxState = "none";
    try {
      const ctx = new AC();
      ctxState = ctx.state;
      ctx.close();
    } catch (e) {
      ctxState = String(e);
    }
    return {
      plays: window.__plays || [],
      songPaused: song?.paused,
      songVol: song?.volume,
      songSrc: song?.currentSrc || "",
      songReady: song?.readyState,
      loadStatus: document.getElementById("loadStatus")?.textContent || "",
      instDisplay: document.getElementById("instructions")?.style.display,
      ctxProbe: ctxState,
    };
  });

  console.log("=== Mobile audio smoke test ===");
  console.log(JSON.stringify(diag, null, 2));
  console.log("Console (last 20):");
  logs.slice(-20).forEach((l) => console.log(l));

  await browser.close();

  const playCalled = diag.plays.length > 0;
  const hasSrc = diag.songSrc.includes("music.mp3");
  console.log("\nResult:", { playCalled, hasSrc, songPaused: diag.songPaused });
  process.exit(playCalled && hasSrc ? 0 : 1);
} catch (e) {
  console.error("Test failed:", e);
  process.exit(1);
} finally {
  server.kill();
}
