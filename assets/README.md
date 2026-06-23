# Virtual Conductor — assets

Drop sprite/audio files here. The game runs **without** them (drawn fallbacks),
and swaps them in automatically when present. Paths are set in
`js/game.js` → `CONFIG.assets`.

| File | Used for | Notes |
|---|---|---|
| `backdrop.png` | Orchestra-hall background of the gameplay screen | ~1280×800 (16:10). Drawn as `object-fit: cover`. Missing → dark gradient + drawn grid. |
| `music.mp3` | **The track you conduct (preferred)** | Any audio file. **Drop it here** and the game plays it in *Recording mode*: your **hand-motion speed sets the tempo** (`playbackRate`, pitch preserved) and **hand height sets the volume** (up = louder, down = softer). Stop conducting → it pauses. |
| `piece.mid` | Fallback if no `music.mp3` | Standard MIDI played by the built-in synth, driven the same way. Missing too → built-in "Ode to Joy". |

The audio is routed through the analyser, so the **mirrored waveform highway** (center of the floor) reflects the music's loudness/phrasing in real time, scrolling toward the conductor.

## Tuning (in `js/game.js`)

- `CONFIG.bpm` — target tempo (the metronomic reference for PERFECT/EARLY/LATE).
- `CONFIG.gameSeconds` — round length (the 99 countdown).
- `CONFIG.stage`, `CONFIG.conductor` — labels shown on the start screen.
- Judge windows: `W_PERFECT` (70 ms), `W_GOOD` (140 ms), `W_MISS` (180 ms).

## Run

Serve over http (camera needs a secure context) and open `game.html`:

```sh
python3 -m http.server 8000
# → http://localhost:8000/game.html
```

Click **START**, allow the camera, wait for the 3-2-1, then conduct a steady
beat. On-time = PERFECT (streak climbs, KO bar fills); rushing = EARLY, dragging
= LATE; raise/lower your hands for louder/softer. Timer hits 0 → results + rank.
