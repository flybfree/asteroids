# Asteroids 🚀

A retro arcade Asteroids clone built with vanilla JavaScript and HTML5 Canvas — no frameworks, no build step.

![genre](https://img.shields.io/badge/genre-arcade-green) ![deps](https://img.shields.io/badge/dependencies-zero-brightgreen)

## Play

No build step required. Either:

```bash
# Option 1: serve it
python3 -m http.server 8000
# then open http://localhost:8000

# Option 2: just open the file
open index.html   # or double-click it
```

## Controls

| Key | Action |
|-----|--------|
| ← → / A D | Rotate ship |
| ↑ / W | Thrust |
| ↓ / Shift | **Hyperspace** (emergency teleport) |
| Space | Fire |
| P / Esc | Pause |
| Enter | Start / Restart |

## Features

- Momentum-based vector ship physics (thrust, rotate, drift)
- Irregular polygon asteroids that split large → medium → small
- **UFO enemies** that fly across the screen and shoot at you — large (200 pts, inaccurate) and small (1000 pts, deadly aim)
- **Wave system** — clear every asteroid to bank a wave-clear bonus (500 × wave) and advance to a bigger, faster wave
- **Hyperspace** emergency teleport (↓ / Shift) — vanish and reappear at a random spot, with a 2s recharge and a real chance of materializing in trouble
- Screen wrap-around, particle explosions, collision detection
- Scoring with extra lives every 10,000 points
- Persistent hi-score (localStorage)
- Difficulty ramps up as your score climbs
- Retro CRT presentation: phosphor glow, scanlines, vignette
- Procedural sound effects via WebAudio (no audio files)

## Files

| File | Purpose |
|------|---------|
| `index.html` | Canvas + CRT overlay structure |
| `style.css` | Retro CRT styling |
| `game.js` | Game engine: physics, entities, rendering, audio |

## Ideas / TODO

- [x] Hyperspace (emergency teleport)
- [x] UFO enemies that shoot back
- [ ] Two-player alternating turns
- [ ] Sound toggle
- [ ] Touch controls for mobile
