# PRD v6 — Conductor Mode

**Author:** joseph@thefixercorporation.com
**Date:** 2026-06-19
**Status:** Implemented
**Builds on:** [PRD.md](PRD.md) and later versions (esp. [PRD-v5-theremin.md](PRD-v5-theremin.md)).

---

## 1. Overview

"Conduct" a classical track with your hands. Load an audio file, then control it
by moving your hands in front of the camera: continuous motion plays the music,
stopping pauses it, and the **speed of motion drives the tempo**. Pure in-browser
(HTML `<audio>` element); no helper or libraries.

## 2. Core decisions (from PRD discussion)

| Topic | Decision |
|---|---|
| Audio source | **User loads their own file** (file picker + drag-and-drop) |
| Control | Hand motion **gates play/pause** + **drives tempo** (faster = faster) |
| Pitch | Preserved while changing tempo (`preservesPitch`) — no chipmunk effect |
| Pause feel | **Smooth fade + ritardando** to a stop over ~0.3s |

## 3. Functional requirements

- **🎼 Conductor** toggle in the top bar; mutually exclusive with Theremin mode.
- **Load song:** file picker (`<input type=file accept="audio/*">`) and
  drag-and-drop onto the left video panel. No bundled assets.
- **Motion sensing:** per-frame max wrist speed across hands (normalized
  units/sec), smoothed with an EMA.
- **Gate:** motion above a threshold = playing; below = stopping.
- **Tempo:** motion magnitude maps to `playbackRate` (≈0.7×–1.6×).
- **Smoothing:** volume and rate ease toward targets each frame; the song
  `play()`s when moving and `pause()`s only after the fade reaches silence, so
  the fade/ritardando is audible.
- **HUD (left panel):** Playing/Paused status, current tempo (×), a motion meter
  with the play threshold marked, song name and time; a "drop a file" prompt when
  nothing is loaded.
- Gesture recognition/actions are suspended while Conductor mode is on.

## 4. Tunables (in `index.html`)

`MOTION_MIN`, `MOTION_MAX` (gate/tempo range), `RATE_MIN`, `RATE_MAX`,
`STOP_RATE` (ritardando target), `EASE` (fade speed), `MOT_EMA` (motion
smoothing).

## 5. Success criteria

- Loading a file then moving both hands plays the music and speeds it up with
  faster motion; pitch stays natural.
- Holding still fades/slows to a pause within ~0.3s; resuming motion continues.
- Toggling Theremin turns Conductor off and vice versa.

## 5a. Update — beat-driven redesign (implemented)

The original motion-speed→tempo model felt unnatural and swung too fast. It was
replaced with authentic **beat detection**:
- Beats come from the bottom of each hand up/down stroke (the *ictus*), aggregated
  across either hand with a debounce.
- Tempo is **auto-calibrated**: the opening beats set 1.0× (like a preparatory
  beat); beating faster/slower scales `playbackRate` (clamped by the Tempo-range
  slider), smoothed for a progressive feel.
- Music starts after the 2nd beat and fades/pauses when beats stop (then
  re-calibrates on the next start).
- Dynamics come from stroke size (bigger = louder).
- The right panel shows a **tempo-over-time graph** (beat dots, 1.0× baseline);
  the left HUD shows BPM, ×rate, a beat-pulse, and a dynamics meter.
- Controls: **Beat sensitivity** (min stroke amplitude) and **Tempo range**.

## 6. Future ideas

- Two-hand roles (right = tempo, left = dynamics/volume).
- Beat-synced tempo (quantize rate to musical tempo).
- Seek/scrub, loop region, multiple loaded tracks.
- Route through Web Audio for an analyser/visualizer (needs same-origin or CORS).
