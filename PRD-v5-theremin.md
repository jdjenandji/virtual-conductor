# PRD v5 — Theremin Mode

**Author:** joseph@thefixercorporation.com
**Date:** 2026-06-19
**Status:** Draft (pre-implementation)
**Builds on:** [PRD.md](PRD.md) and later versions.

---

## 1. Overview

A playable **theremin** driven by hand position. The right hand's height sets
pitch, the left hand's height sets volume — like a real theremin. Pure Web Audio
in the browser; no helper needed.

## 2. Core decisions (from PRD discussion)

| Topic | Decision |
|---|---|
| Control | **Two-hand** (classic) |
| Mapping | **Right hand height = pitch**, **left hand height = volume** |
| Pitch behavior | **Toggle** between continuous glide and snap-to-scale (C major) |
| Tone / range | **Sine**, ~3 octaves (**C3–C6**) |

## 3. Functional requirements

- A **Theremin mode** toggle (top bar). Enabling it starts/resumes audio (on the
  click, so the browser permits it) and switches the left panel to a theremin HUD.
- **Pitch:** right-hand wrist height → frequency, exponential map across C3–C6
  (raise hand = higher pitch). **Continuous** mode glides; **scale** mode snaps
  to the nearest C-major note. A "Snap to scale" checkbox toggles live.
- **Volume:** left-hand wrist height → loudness (raise = louder).
- **Both hands required to sound:** no right hand → silent; volume set by the
  left hand (no left hand → silent).
- **Swap hands** checkbox (handedness can read reversed on a non-mirrored
  camera, so make it flippable).
- **Smoothing:** ramp frequency/gain each frame to avoid zipper noise.
- **HUD (left panel):** big current note name + Hz + mode; a vertical pitch
  ladder (with scale ticks in scale mode) and a volume meter; the live hand
  skeleton stays visible.
- While theremin mode is on, gesture recognition/actions are suspended.

## 4. Non-functional
- Single `index.html`, no new libraries (Web Audio is built in).
- Low latency; audio updates every animation frame.

## 5. Success criteria
- Two hands in frame produce a smooth, pitch/volume-controlled sine tone.
- Snap-to-scale makes it play in tune; continuous gives the classic glide.
- Swap hands fixes any reversed handedness.

## 6. Future ideas
- Selectable waveform, vibrato, octave range, other scales/keys.
- Pinch for volume; portamento time control; simple reverb/delay.
- Record/loop performances.
