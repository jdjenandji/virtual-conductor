# PRD v4 — Gesture → Media Actions

**Author:** joseph@thefixercorporation.com
**Date:** 2026-06-19
**Status:** Draft (pre-implementation)
**Builds on:** [PRD.md](PRD.md), [PRD-v2-gestures.md](PRD-v2-gestures.md), [PRD-v3-playback.md](PRD-v3-playback.md)

---

## 1. Overview

Map trained gestures to **macOS media actions** (play/pause, next, previous,
volume up/down). Because a browser cannot control other apps, a small **local
helper** (Python) runs alongside the page; the web app calls it over localhost
when a gesture fires, and the helper simulates the corresponding **system media
key** — controlling whatever app currently owns media (Spotify, Apple Music,
browser video, etc.).

## 2. Goals

- Assign any trained gesture to one of: play/pause, next, previous, volume up,
  volume down.
- Fire the action reliably and **once per gesture** (debounced), not every frame.
- A master enable toggle and a visible helper-connection status, so training and
  testing never fire actions by accident.

### Non-goals (v4)

- Cross-platform OS control (macOS only for now).
- Non-media actions (keystrokes, app launching, webhooks) — possible later.
- Continuous/held repeat (e.g. holding to ramp volume) — fire-once for v4.

## 3. Architecture

```
Webcam → browser (MediaPipe + KNN) → gesture recognized
      → fetch http://localhost:5005/action?name=playpause
      → Python helper → macOS system media key → music app
```

- **Helper:** `helper.py`, stdlib `http.server` + `pyobjc` (Quartz/AppKit) to
  post a system-defined media-key NSEvent. Listens on `127.0.0.1:5005`,
  sends permissive CORS headers, exposes `/health` and `/action?name=…`.
- **Requirements:** `pip3 install pyobjc`, and a one-time **Accessibility**
  permission for the terminal (System Settings → Privacy & Security →
  Accessibility), since macOS guards synthetic key events. The helper prints
  clear guidance if either is missing and still answers `/health`.

## 4. Core decisions (from PRD discussion)

| Topic | Decision |
|---|---|
| OS control | **Local helper** (real OS control), not browser-only |
| Target | **System media key** (app-agnostic: Spotify/Music/browser) |
| Actions | **Full set**: play/pause, next, previous, volume up, volume down |
| Trigger | **Fire once** on a brief stable hold; re-arm after pose changes |
| Safety | Master **Trigger-actions toggle** (default off) + helper status |

## 5. Functional requirements

### 5.1 Mapping
- Each gesture gains an **Action** field, chosen from a dropdown:
  None / Play-Pause / Next / Previous / Volume Up / Volume Down.
- Mapping persists with the gesture (localStorage) and is included in
  export/import. Existing gestures default to **None**.

### 5.2 Triggering / debounce
- Recognition runs per frame; the highest-confidence matched gesture is the
  "primary".
- An action fires when the primary gesture is held continuously for
  ~350ms **and** hasn't already fired for this hold. After firing, it will not
  fire again until the primary changes (incl. to "no match").
- Only fires when the master **Trigger actions** toggle is ON.
- On-screen **toast** confirms each fired action (so feedback is visible even if
  the helper or music isn't running).

### 5.3 Helper integration
- The app **polls `/health`** every few seconds and shows a status indicator:
  ● connected (and whether media support is available) / ○ offline.
- Firing an action is fire-and-forget `GET /action?name=…`; failures are
  swallowed (toast still shows what was attempted).

### 5.4 Helper behavior
- `/action?name=` maps to media keys:
  `playpause→16, next→17, previous→18, volup→0, voldown→1` (NX_KEYTYPE_*).
- If `pyobjc` is missing, `/health` reports `media:false` and `/action` returns
  an error explaining how to install it.

## 6. Non-functional requirements
- Web app stays a single `index.html`; the only addition is `helper.py`.
- Helper binds to `127.0.0.1` only (not exposed to the network).
- All recognition stays local; the only outbound call is to localhost.

## 7. Success criteria
- With the helper running and Trigger actions ON, holding a gesture mapped to
  play/pause toggles the user's music; volume/next/previous likewise.
- With the helper off, the app shows "offline" and never errors; toasts still
  show intended actions.
- Mappings survive reload and export/import.

## 8. Future ideas
- Held-repeat for volume; per-gesture cooldown tuning.
- Non-media actions (keystrokes, shell commands, webhooks).
- Windows/Linux helper variants.
