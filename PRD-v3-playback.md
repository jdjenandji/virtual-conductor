# PRD v3 — Gesture Playback

**Author:** joseph@thefixercorporation.com
**Date:** 2026-06-19
**Status:** Draft (pre-implementation)
**Builds on:** [PRD.md](PRD.md), [PRD-v2-gestures.md](PRD-v2-gestures.md)

---

## 1. Overview

Let the user **play back a trained gesture** on the skeleton. Selecting a
gesture's **Play** button replays its recorded sample frames, in order and on a
loop, rendered on the right panel — even with the camera off. No new data is
stored: playback reconstructs a drawable skeleton from the normalized pose
descriptors we already capture.

## 2. Goals

- Replay any trained gesture as a looping animation of its captured frames.
- Render it on the existing right panel; works whether or not the camera is on.
- With the camera on, the live hand (left) and the replay (right) sit side by
  side for comparison.

### Non-goals (v3)

- Editing/trimming recordings, scrubbing a timeline, exporting video.
- Mapping gestures to actions (deferred).
- Storing raw images or new data formats.

## 3. Core decisions (from PRD discussion)

| Topic | Decision |
|---|---|
| What "play" means | **Replay a saved pose** on the skeleton |
| Where | **Right panel** (skeleton area); works with camera off |
| Motion | **Replay the captured sample frames in order, looped** |

## 4. Functional requirements

### 4.1 Reconstructing a pose
- Each stored sample is a normalized descriptor (wrist at origin, mirror-
  canonicalized, rotated upright, scaled by hand length).
- Reconstruct 21 drawable points by prepending the wrist (origin) to the
  descriptor's 20 points, then fit-and-center them into the panel (preserve
  aspect; scale to a comfortable fraction of the panel).
- Note: poses render in canonical orientation (upright) and single chirality —
  this is a clean reference view, not the raw camera framing.

### 4.2 Playback
- Each gesture row gets a **▶ Play** button (disabled if it has no samples).
- Play renders the gesture's sample frames in sequence on the right panel,
  looping at a fixed, readable rate (~24 fps).
- A small banner shows the gesture name and frame counter (e.g. "▶ fist 12/48").
- Clicking **Play** again (or its **■ Stop**) stops playback; selecting a
  different gesture switches to it.
- Playback is independent of the camera: it works with the camera off, and when
  the camera is on it takes over the right panel (live skeleton is suppressed
  there) while the left panel keeps showing the live hand + labels.

### 4.3 Rendering details
- Same visual language as live tracking: colored bones + joints, yellow wrist
  marker.
- A single always-on render loop drives both live tracking and playback so the
  two never fight over the canvas.

## 5. Non-functional requirements
- Stays a single self-contained `index.html`; no new libraries; data stays local.
- Negligible overhead; maintains smooth animation.

## 6. Success criteria
- With the camera off, clicking Play on a trained gesture shows its frames
  looping on the right panel.
- With the camera on, the live hand shows on the left and the replay on the
  right simultaneously.
- Stop returns the right panel to live (camera on) or black (camera off).

## 7. Future ideas
- Adjustable playback speed / pause / scrub.
- Play the *averaged* clean pose vs the raw recording (toggle).
- Side-by-side "match score" while mimicking the replay.
