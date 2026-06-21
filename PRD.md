# PRD — Webcam Hand Joint & Wrist Pose Visualizer

**Author:** joseph@thefixercorporation.com
**Date:** 2026-06-19
**Status:** Draft (pre-implementation)

---

## 1. Overview

A browser-based app that uses the computer's webcam to detect hand joints
and wrist position in real time, and visualizes them in a two-panel layout:
the live camera feed with a skeleton overlay on the left, and an isolated
skeleton on a black background on the right.

The goal is a polished, shareable **demo / visualization** of real-time hand
tracking.

## 2. Goals

- Detect and display hand joints and wrist position from a live webcam feed
  in real time.
- Match the reference two-panel visual style (overlay + isolated skeleton +
  legend).
- Be trivially easy to run and share — no install, no build step.

### Non-goals (v1)

- Gesture recognition / sign language / classification.
- Wrist *orientation* (rotation) — v1 shows wrist **position only**.
- Recording video or exporting landmark data.
- Mobile-specific UI (desktop browser is the target).

## 3. Target users & use case

A single user (the author) running the app on a desktop browser to present
or share a live hand-tracking demo. Camera may be front-facing or overhead
(as in the reference desk shot).

## 4. Functional requirements

### 4.1 Camera input
- Request webcam access via the browser (`getUserMedia`).
- Handle permission denial gracefully with an on-screen message.
- Video is shown in **true camera orientation (not mirrored)**.

### 4.2 Hand detection
- Track up to **two hands** simultaneously.
- Detect all standard hand joints (21 landmarks per hand via MediaPipe).
- Detect **handedness** (Left / Right) and color-code each hand
  (e.g. blue / red), with Left/Right labels shown.
- Detect the **wrist position** (landmark 0), rendered as a distinct marker
  (e.g. a yellow dot, per the reference).

### 4.3 Visualization — two-panel layout
- **Left panel:** live webcam feed with the hand skeleton (joints + bones)
  drawn on top of the user's hands, plus the wrist marker.
- **Right panel:** the isolated skeleton on a black background — same joints,
  bones, and wrist marker, no video.
- **Legend:** "Hand Joints" and "Wrist Pose" with their color swatches.

### 4.4 Live numeric panel
- On-screen readout showing at minimum:
  - **FPS** (tracking/render rate).
  - **Wrist x/y** for each detected hand.
- Updates in real time. Visual-only mode otherwise (no files written).

## 5. Non-functional requirements

- **Performance:** target ≥ 24 FPS on a typical laptop webcam.
- **Privacy:** all processing happens locally in the browser; no video or
  data leaves the device.
- **Portability:** runs in modern Chrome / Edge / Safari.

## 6. Technical approach

- **Single self-contained `index.html`** using **vanilla JS**.
- **MediaPipe Hands** (or MediaPipe Tasks HandLandmarker) loaded via **CDN** —
  no npm, no build step.
- Two `<canvas>` elements (left overlay over the `<video>`, right isolated)
  drawn each frame from the same landmark results.
- Note: served over `http://localhost` or `https://` since `getUserMedia`
  requires a secure context. (Opening the file directly via `file://` may
  block the camera — we'll serve it with a tiny local server.)

## 7. Success criteria

- Both hands tracked and color-coded with correct Left/Right labels.
- Skeleton renders smoothly in both panels with the wrist marker visible.
- FPS and wrist coordinates display live.
- App runs by serving one HTML file — nothing to install.

## 8. Open questions / future ideas

- Wrist orientation gizmo (roll/pitch/yaw).
- Data export (JSON/CSV) and video recording.
- Mirror toggle.
- 3D depth (z) visualization.
- Gesture recognition layer.
