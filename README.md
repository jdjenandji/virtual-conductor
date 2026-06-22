# Hand Gesture Trainer

A browser app that detects hand joints and wrist position from your webcam,
draws them in a two-panel view (live feed + overlay on the left, isolated
skeleton on the right), and lets you **train custom static gestures** and
recognize them live, per hand. Built with MediaPipe Tasks `HandLandmarker`
(loaded via CDN), no build step. See [PRD.md](PRD.md) and
[PRD-v2-gestures.md](PRD-v2-gestures.md) for the specs.

## Train & recognize gestures

1. Click **Start Camera**.
2. In the **Gestures** drawer at the bottom, type a name and click **Add gesture**.
3. Click **● Record** and hold the pose with **one hand** for ~2s (it captures
   ~30–60 samples). Vary angle/distance slightly for robustness.
4. The gesture is recognized live — its name + confidence appear by each hand.
   Adjust the **confidence threshold** slider to tune how strict matching is.

Gestures **auto-save** in the browser and can be **exported/imported** as JSON.
Recognition is hand-agnostic (a pose trained with one hand works on the other)
and invariant to position, scale, and rotation.

## Play a trained gesture

Each gesture has a **▶ Play** button — it replays the recorded frames on the
right panel (works even with the camera off). Handy as a reference while you
mimic it on the left.

## Theremin mode

Click **🎵 Theremin** in the top bar to play a two-hand theremin (pure Web
Audio, no helper needed). Spec: [PRD-v5-theremin.md](PRD-v5-theremin.md).

- **Right hand height = pitch**, **left hand height = volume** (raise both hands
  to make sound).
- **Snap to scale (C major)** quantizes to notes; unchecked = continuous glide.
- **Swap hands** if the handedness reads reversed on your camera.
- Range is a sine wave across C3–C6. The left panel shows the current note, a
  pitch ladder, and a volume meter.

Gesture recognition/actions pause while theremin mode is on.

## Conductor mode

Click **🎼 Conductor** in the top bar to conduct a song with your hands. Spec:
[PRD-v6-conductor.md](PRD-v6-conductor.md) (notes in the plan file).

1. Click **Start Camera**, then **🎼 Conductor**.
2. **Load song** (or drag an audio file onto the left video panel).
3. **Move your hands** continuously → the music plays; **faster motion speeds up
   the tempo** (pitch preserved, progressively eased). **Stop moving** → it fades
   and slows to a pause.

The left HUD shows Playing/Paused, the current tempo (×), and a motion meter with
the play threshold ticked. On load, the app **analyzes the song's tempo (BPM) over
time** and plots it on the right panel (blue **Song** line) — handy for seeing a
classical piece's rubato. Your own pace is overlaid live (purple **You** line =
the song's BPM × your playback rate) with a playhead and a *rushing / on tempo /
dragging* readout, so you can tell whether you're conducting at the right pace.
Two sliders tune control: **Motion threshold** (how much movement is needed to
play) and **Tempo range** (how wide the speed swing can be).

Note: automatic BPM estimation is solid for steady-beat music but only approximate
for classical/rubato (soft onsets, no drums); treat the Song curve as an estimate.

Conductor mode also shows the hand skeleton plus **glowing orange motion-trail
ribbons** that follow each index fingertip over the last ~2 seconds — a
long-exposure "light painting" of your conducting gestures (additive glow,
velocity-based thickness/brightness, smooth spline curves, fading afterimages).
The conductor controls live in the **Settings** drawer (it replaces the Gestures
panel while conducting). A **Tempo mode** toggle picks how your hands drive speed:

- **Motion** — speed of hand motion sets the tempo (sliders: Motion threshold, Smoothing).
- **Beat** — conduct the beat; the app times your strokes into a BPM and sets
  `playbackRate = your BPM ÷ the song's analyzed BPM`. Conduct at the song's tempo
  and it plays ×1; drag and it slows; rush and it speeds up (sliders: Beat
  sensitivity, Tempo smoothing). Accuracy depends on the song's BPM estimate.

- **Tilson** (after Michael Tilson Thomas) — reads gesture *direction*: **up/down**
  = faster + Marcato/Staccato, **side-to-side** = slower + sustained/legato, and
  moving your hand **toward/away from the camera** = volume up/down. Shows an
  articulation badge, a legato↔staccato balance bar, and a volume meter (sliders:
  Activity threshold, Volume response).

Tempo range (shared) caps how far the speed can swing.

**Sound source** can be **Recording** (your loaded audio file, time-stretched) or
**Score** — a note score played by a small Web Audio synth, where your conducting
advances the playhead note-by-note (true rubato, hold, dynamics, no time-stretch
artifacts). Starts with a built-in melody (Ode to Joy); use **Load MIDI** to play
any standard `.mid` file (parsed in-browser, no deps — its notes and tempo are
used; conducting drives the playhead). In Score mode the right panel shows a
scrolling piano-roll of the notes. Concept inspired by Google Creative Lab's
[Semi-Conductor](https://github.com/googlecreativelab/semi-conductor) (Apache-2.0);
this is an independent reimplementation — no code or assets copied, and Ode to Joy
is public domain.

Conductor and Theremin are mutually exclusive (turning one on turns the other
off), and gesture actions are suspended while either is active.

## Control your music with gestures (macOS)

Gestures can trigger system media keys (play/pause, next, previous, volume) via
a small local helper. Spec: [PRD-v4-actions.md](PRD-v4-actions.md).

**One-time setup** (Homebrew Python blocks system-wide pip installs, so use a
virtual environment):

```sh
python3 -m venv .venv
.venv/bin/pip install pyobjc-framework-Quartz   # pulls in Cocoa/AppKit + core
```

Then grant your terminal **Accessibility** permission so macOS allows synthetic
key events: *System Settings → Privacy & Security → Accessibility* → add your
terminal app (Terminal/iTerm).

**Run the helper** (alongside the web server), from the venv so it has pyobjc:

```sh
.venv/bin/python helper.py        # listens on http://localhost:5005
```

**In the app:**

1. Pick an **Action** for a gesture from its dropdown (e.g. Play / Pause).
2. Tick **Trigger actions** in the Gestures drawer. The status should read
   *Helper connected*.
3. Hold the gesture briefly — it fires once (a toast confirms it) and re-arms
   when you change pose.

The helper binds to localhost only and is the *only* outbound call the app
makes; all recognition stays in your browser.

## Run it

The browser blocks webcam access on `file://`, so serve the folder over
localhost:

```sh
cd handwristjoint
python3 -m http.server 8000
```

Then open <http://localhost:8000> and click **Start Camera**.

(Any static server works — e.g. `npx serve` — as long as it's `http://localhost`
or `https://`.)

## Notes

- First load fetches the model (~a few MB) from Google's CDN — needs internet
  the first time.
- Video is shown in **true camera orientation** (not mirrored). MediaPipe
  reports handedness assuming a mirrored image, so with a non-mirrored desk/
  overhead camera the Left/Right labels may read swapped — the two colors still
  distinguish the hands correctly.
