# PRD v2 — Custom Gesture Recognition (Training)

**Author:** joseph@thefixercorporation.com
**Date:** 2026-06-19
**Status:** Draft (pre-implementation)
**Builds on:** [PRD.md](PRD.md) — the webcam hand/wrist visualizer.

---

## 1. Overview

Extend the visualizer so the user can **teach the app custom static hand
poses** by recording examples from the webcam, then have the app **recognize
those poses live, per hand**, showing the gesture name and a confidence score.

No server, no extra libraries — recognition runs in pure JavaScript and the app
stays a single self-contained `index.html`.

## 2. Goals

- Let the user define and train any static hand pose by capturing example
  frames in-app.
- Recognize trained poses in real time, independently for each detected hand.
- Display the recognized gesture name + confidence on each hand; show
  "no match" when confidence is low.
- Persist trained gestures across sessions and allow backup/transfer.

### Non-goals (v2)

- Dynamic / motion gestures (swipes, waves, circles) — static poses only.
- Two-hand *combined* gestures — each hand is classified independently.
- Mapping gestures to actions / keypresses (possible v3).
- Cloud sync or accounts.

## 3. Core decisions (from PRD discussion)

| Topic | Decision |
|---|---|
| Concept | Recognize **custom** gestures (not just built-ins) |
| Gesture type | **Static poses** only (single-frame) |
| Training | **Record samples in-app** (capture example frames) |
| Persistence | **Auto-save** to `localStorage` **+ export/import JSON** |
| Hand scope | **Per-hand** — classify each hand independently |
| Output | **Big gesture label per hand + confidence score**; "no match" below threshold |
| Engine | **KNN** (k-nearest-neighbors) in pure JS — no new dependencies |

## 4. Functional requirements

### 4.1 Training a gesture
- "Add gesture" flow: enter a **name**, then **capture samples** by holding the
  pose. Capture continuously (e.g. ~1–2s burst) or click-to-grab frames; target
  ~30–60 samples per gesture for stability.
- Show a live sample count while capturing and a per-gesture sample total.
- Allow capturing additional samples for an existing gesture (improve it).
- Allow **rename** and **delete** of a gesture.
- Each captured sample stores a **normalized feature vector** (see 4.4), not the
  raw image — small footprint, privacy-friendly.

### 4.2 Recognition (live)
- For each detected hand, compute its feature vector and classify against all
  stored samples via **KNN** (k configurable, default k≈5).
- Output per hand: **gesture name + confidence (%)**.
- If confidence is below a **threshold**, show **"no match"** instead of forcing
  a label. Threshold adjustable in a small settings control.
- Recognition is **hand-agnostic**: a pose trained with the right hand should
  also match the left (handled via the normalization in 4.4).

### 4.3 Persistence & portability
- All gestures (name + sample vectors) **auto-save to `localStorage`** and
  reload on next open.
- **Export** all gestures to a downloadable JSON file.
- **Import** a JSON file to restore/merge gestures (with a clear merge-vs-replace
  choice).

### 4.4 Feature representation (engine)
- From the 21 hand landmarks, build a pose descriptor that is invariant to where
  the hand is and how big it appears:
  - Translate so the **wrist is the origin**.
  - Scale-normalize (e.g. by hand span / a reference bone length).
  - Optionally rotation-normalize so wrist→middle-finger points "up", improving
    consistency across hand tilt.
  - Mirror-normalize so left/right hands map into the same space (hand-agnostic).
- The resulting fixed-length vector is what gets stored and compared.
- **KNN**: Euclidean distance to stored samples; majority vote of nearest k;
  confidence derived from vote share / distance margin.

### 4.5 UI additions (within the existing two-panel app)
- A **Gestures panel** (e.g. collapsible sidebar or bottom drawer):
  - List of gestures with sample counts; add / rename / delete; export / import;
    confidence-threshold control.
- **On-hand labels** in the left (and/or right) panel: gesture name + confidence
  rendered near each hand's wrist, color-matched to that hand.
- A clear **capture mode** state (recording indicator, sample counter).

## 5. Non-functional requirements
- Recognition adds negligible latency; maintain ≥ 24 FPS (per PRD v1).
- Still a **single self-contained `index.html`**, MediaPipe via CDN, no build
  step, no new libraries.
- All data stays **local** (landmarks/vectors only; no images stored or sent).

## 6. Success criteria
- User can add a named gesture, capture samples, and immediately see it
  recognized live with a confidence score.
- Trained gestures survive a page reload and can be exported and re-imported.
- Each hand is labeled independently and "no match" shows when appropriate.

## 7. Open questions / future (v3+)
- Map recognized gestures to actions (keypress, media control, on-screen events).
- Dynamic/motion gestures (sequence models).
- Two-hand combined gestures.
- Per-gesture confidence tuning and a confusion/accuracy view.
- Optional TensorFlow.js classifier if KNN proves limiting at scale.
