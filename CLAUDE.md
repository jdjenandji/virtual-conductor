# CLAUDE.md

Guidance for AI assistants working in this repository.

## What this is

A **client-side, zero-build browser app** for real-time hand tracking from the
webcam, built on Google's MediaPipe Tasks `HandLandmarker` (loaded from a CDN).
There is **no package.json, no bundler, no transpile step, and no dependencies
to install** — files are served statically and run as-is. ES modules and CDN
imports do the rest.

There are two independent front-ends in the repo:

| Entry point | What it is | Code |
|---|---|---|
| `index.html` | **Hand Gesture Trainer** — the main app. Train/recognize custom static gestures, plus Theremin and Conductor modes. Fully self-contained: ~1700 lines of inline HTML/CSS/JS in one file. | All inline in `index.html` |
| `game.html` | **Virtual Conductor** — a separate arcade-style scoring game (conduct to a target tempo, get ranked). | `js/engine.js` + `js/game.js` |

The two front-ends **do not share code**. `index.html` has its own inline copies
of the tracking/audio/MIDI logic; `js/engine.js` is a cleaned-up port of that
logic used only by `game.html`. If you change shared behavior (e.g. the beat
detector or MIDI parser), be aware it exists in **both** places and they can
drift.

## Running it

The browser blocks webcam access on `file://`, so always serve over localhost:

```sh
python3 -m http.server 8000
# Main app:        http://localhost:8000
# Conductor game:  http://localhost:8000/game.html
```

Any static server works (`npx serve`, etc.) as long as it's `http://localhost`
or `https://` (a secure context for `getUserMedia`). First load fetches the
MediaPipe model (~a few MB) from Google's CDN, so the **first run needs
internet**. There are no tests, no linter, and no CI configured — verification
is manual in the browser.

`.claude/launch.json` defines a `conductor` launch config that serves on port
8001 via Homebrew's python3 (`/opt/homebrew/bin/python3`); it assumes macOS.

## The optional media-key helper (`helper.py`)

`helper.py` is a small **localhost-only** HTTP server (port 5005) that lets
gestures trigger **macOS** system media keys (play/pause, next, prev, volume).
It is the *only* outbound call the app makes — all vision/recognition stays in
the browser. macOS-specific (uses AppleScript + optional `pyobjc`/Quartz).

```sh
python3 -m venv .venv
.venv/bin/pip install pyobjc-framework-Quartz
.venv/bin/python helper.py          # listens on http://localhost:5005
```

Contract between app and helper:
- `GET /health` → `{ok, media}` — the app polls this to show "Helper connected".
- `GET /action?name=<name>` → fires the action. Valid names live in the `KEYS`
  dict in `helper.py` **and must stay in sync** with the `ACTIONS` array in
  `index.html` (`playpause`, `next`, `previous`, `volup`, `voldown`).

Volume uses system volume via AppleScript (no permission). Transport prefers
controlling Spotify/Apple Music via AppleScript, falling back to synthetic
media-key events (needs Accessibility permission).

## Architecture of `index.html` (the main app)

One inline `<script type="module">`. It is organized into clearly banner-commented
sections (`/* ===== Section ===== */`) — search for these banners to navigate:

- **Config** — constants (`K`, `SIGMA`, `MAX_SAMPLES`, `STORE_KEY`, `HELPER`,
  `ACTIONS`, …). Theremin and Conductor have their own config blocks. Note:
  some "constants" are `let` because live sliders mutate them.
- **State** — all mutable module-level state (`gestures`, `recording`,
  `playback`, theremin/conductor sub-state, etc.).
- **Model load / Camera** — `initTracking`-style boot, GPU→CPU delegate
  fallback, a load watchdog that surfaces CDN/network errors.
- **Render loop (always on)** — single `requestAnimationFrame` loop that
  detects landmarks once per new video frame and dispatches to whichever mode
  is active.
- **Playback** — replays a gesture's recorded frames on the right panel.
- **Actions** — gesture→media-key state machine (`HOLD_MS` debounce; fires once,
  re-arms on pose change) + helper health polling.
- **Theremin / Conductor** — mutually exclusive modes (enabling one disables the
  other); gesture actions are suspended while either is active.
- **Synth score / MIDI parser / Tempo analysis / Trails** — Web Audio synth,
  a dependency-free Standard MIDI File parser, an offline tempogram BPM
  estimator, and the fingertip motion-trail ribbon renderer.
- **Feature extraction / KNN classify** — the core recognition (see below).
- **Recording / Gesture CRUD / Rendering table / Persistence / Export-Import /
  Controls** — the gesture-management UI and storage.

### Gesture recognition (the heart of the app)

- **Feature** (`landmarksToFeature`): 21 MediaPipe landmarks → a 40-dim vector,
  made invariant to **position** (translate to wrist), **chirality**
  (mirror-canonicalize so a pose trained with one hand matches the other),
  **rotation** (align wrist→middle-MCP to "up"), and **scale** (divide by that
  length). This is why recognition is hand-agnostic and pose-only.
- **Classifier** (`classify`): weighted **KNN** (`K=5`, Gaussian falloff
  `SIGMA=1.5`). Confidence = `closeness × agreement`, both in [0,1], gated by a
  user `threshold` slider. No training step — it's lazy/instance-based over the
  stored samples.
- **Recording**: holds for `RECORD_MS` (~2s), capturing up to `MAX_SAMPLES`
  (200) feature vectors from **one** hand.

### Persistence & data shape

- Gestures auto-save to `localStorage` under `STORE_KEY = "handGestures.v1"`.
- Shape: `[{ id, name, samples: [[40 floats], …], action }]`.
- `loadGestures()` migrates older saves (defaults missing `action` to `"none"`).
  **If you change the gesture shape, bump the store key version and add a
  migration** rather than breaking existing saved gestures.
- Gestures can be exported/imported as JSON via the UI.

## Architecture of `game.html` (Virtual Conductor)

- `js/engine.js` — reusable, **exported** mechanics: hand tracking, beat
  detection (ictus = bottom of a down-stroke), motion/dynamics, fingertip
  trails, MIDI parsing, and a small Web Audio synth with an `AnalyserNode`.
- `js/game.js` — the gameplay screen: beat rate → tempo, hand height →
  volume. Scored on holding the hall's tempo chart (`HALLS[].chart`: looped
  `[beats, rate × CONFIG.bpm, dynamic]` sections), per-beat timing (each
  down-stroke vs one target interval after the last), and the dynamics zone; the KO bar ends the round at 0. Rank
  B+ unlocks the next hall; bests live in `localStorage` `vc.progress.v1`. Prefers
  a dropped `assets/music.mp3` ("Recording mode", time-stretched via
  `playbackRate`); falls back to a MIDI/synth score, then a built-in Ode to Joy.
- **Cache-busting**: `game.js` imports `engine.js?v=82` and `game.html` loads
  `game.js?v=82`. When you edit these files, **bump the `?v=` query string in
  both** so browsers don't serve stale modules.
- **Menus**: `game.html` opens on a Title → Stage Select (world map) → Conductor
  Select flow before gameplay; the roster lives in the `HALLS` / `CONDUCTORS`
  arrays at the top of `js/game.js`, and all menu art is optional (drawn/CSS
  fallbacks). Camera/model init is deferred until a conductor is confirmed.
- `assets/` is optional — see `assets/README.md`. The game runs with drawn
  fallbacks when assets are absent.

## Conventions & house style

- **Vanilla everything.** No frameworks, no JSX, no TypeScript, no build. Keep
  it that way unless explicitly asked. New browser code should be plain ES
  modules or inline `<script type="module">`.
- **Dense, compact style.** Existing code packs multiple statements per line and
  uses terse helpers (`$ = id => document.getElementById(id)`, `clamp`,
  `midiToFreq`). Match the surrounding density rather than reformatting.
- **Section banners.** Group related code under `/* ===== Title ===== */`
  banners; that's how the files are navigated.
- **CDN-pinned deps.** MediaPipe is pinned to `@mediapipe/tasks-vision@0.10.14`
  in import URLs. Keep the version consistent across `index.html` and
  `js/engine.js` if you bump it.
- **Privacy.** All tracking is local; the helper is the only network egress.
  Don't add outbound calls without good reason.
- **Specs live in PRD files.** `PRD.md` and `PRD-v2`…`v6` document the staged
  feature evolution (visualizer → gestures → playback → actions → theremin →
  conductor). Consult them for intent; they are specs, not generated docs.

## Git workflow

- Active development branch for this work: `claude/claude-md-docs-voqtv6`.
  Develop, commit, and push there; create it locally if missing.
- Do **not** open a pull request unless explicitly asked.
- `git push -u origin <branch>`; retry network failures with exponential backoff.
