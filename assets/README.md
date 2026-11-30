# Virtual Conductor — assets

Drop sprite/audio files here. The game runs **without** them (drawn fallbacks),
and swaps them in automatically when present. Gameplay paths are set in
`js/game.js` → `CONFIG.assets`; menu paths come from the `HALLS` / `CONDUCTORS`
data arrays at the top of `js/game.js`.

## Gameplay screen

| File | Used for | Notes |
|---|---|---|
| `backdrop.png` | Default (Vienna) gameplay background | ~1280×800 (16:10). Drawn as `object-fit: cover`. Missing → dark gradient + drawn grid. |
| `music.mp3` | **The track you conduct (preferred)** | Any audio file. **Drop it here** and the game plays it in *Recording mode*: your **conducting beat rate sets the tempo** (your beat ÷ target BPM → `playbackRate`, pitch preserved) and **hand height sets the volume** (up = louder, down = softer). Stop beating → it pauses. |
| `piece.mid` | Fallback if no `music.mp3` | Standard MIDI played by the built-in synth, driven the same way. Missing too → built-in "Ode to Joy". |

The audio is routed through the analyser, so the **mirrored waveform highway** (center of the floor) reflects the music's loudness/phrasing in real time, scrolling toward the conductor.

## Menu screens (Title → Conductor Select → Stage Select)

All optional — each has a drawn/CSS fallback, so the menus are fully playable
with **zero** of these files. Use **pixel-art** style to match the
`Press Start 2P` arcade look. `<id>` = the lowercase key in the data arrays
(halls: `vienna`, `berlin`, `newyork`, `montreal`, `lahti`, `tokyo`;
conductors: `karajan`, `bernstein`, `rattle`, `dutoit`, `ozawa`, `abbado`).

| File | Used for | Notes |
|---|---|---|
| `intro.mp4` | Optional skippable intro before the select screens | Full-stage video, drawn with `object-fit: cover`. Use **START** to start with sound; browsers require that click/key gesture for audible playback. Missing or finished → proceeds to conductor select. Skip with the button or Esc. |
| `title.png` | Title-screen wordmark | ~1280×720, transparent. Missing → the CSS `VIRTUAL CONDUCTOR` text logo. |
| `world-map-dots.png` | Stage-select dotted map overlay | 1280×800 (16:10), transparent amber land dots. Missing → solid blue stage-select background with city pins. |
| `world-map.png` | Source world-map art | 1280×800 (16:10). Kept as the source for regenerating the dotted overlay. |
| `halls/<id>.png` | A hall's gameplay backdrop **and** its select-screen preview | 1280×800. Vienna's gameplay backdrop is the top-level `backdrop.png`, but its map preview uses `halls/vienna.png`. Missing → text-only preview + initial letter. |
| `halls/<id>.mp3` | Per-hall track | Played in Recording mode when that hall is chosen; the hall's `bpm` in `HALLS` must match the recording's beat rate. Bundled tracks are public-domain/CC0 recordings — see `halls/CREDITS.md`. Missing → falls back to the shared `music.mp3` (at 120 BPM), then the synth score. |
| `halls/<id>.mid` | Optional per-hall MIDI | Used by the synth fallback for that hall. Missing → shared `piece.mid` → Ode to Joy. |
| `conductors/<id>.png` | Conductor portrait (card + large 1P pane) | ~320×400, transparent. Missing → a card/box with the conductor's initial. |
| `flags/<id>.png` | Optional country flag chip in the hall preview | ~32×24. Missing → hidden. |

Conductors are **cosmetic** (name + portrait only) — they do not change tempo or
difficulty. Pin positions on the world map come from each hall's `x`/`y`
percentage fields in the `HALLS` array.

## Tuning (in `js/game.js`)

- `CONFIG.bpm` — target tempo (the metronomic reference for ON TEMPO / DRAGGING / RUSHING).
- `CONFIG.gameSeconds` — round length (the 99 countdown).
- `CONFIG.stage`, `CONFIG.conductor` — default labels; overwritten by the menu selection.
- `HALLS` / `CONDUCTORS` (top of `js/game.js`) — the roster shown in the select screens.

## Run

Serve over http (camera needs a secure context) and open `game.html`:

```sh
python3 -m http.server 8000
# → http://localhost:8000/game.html
```

**START** → pick a **conductor** → pick a **stage** on the world map → allow the
camera → wait for the 3-2-1, then conduct a steady beat. (Camera access is only
requested *after* you pick a conductor.) On-time = ON TEMPO (streak climbs, KO
bar fills); rushing = RUSHING, dragging = DRAGGING; raise/lower your hands for
louder/softer. Timer hits 0 → results + rank. Navigate menus with the **mouse**
or **arrow keys + Enter** (Esc goes back).
