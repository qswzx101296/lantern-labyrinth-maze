# Lantern Labyrinth 提灯迷宫

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/qswzx101296/lantern-labyrinth-maze/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/qswzx101296/lantern-labyrinth-maze/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme)

A complete, original maze game in pure Canvas 2D, entered in the
[make.fun best maze game bounty](https://make.fun/c/best-maze-game-20261212-1200).
You carry a lantern into a procedurally generated stone labyrinth. The
maze is dark beyond your lantern's pool of light, and the map panel
inks in tile by tile as you explore — watch it fill. Somewhere in a
dead end lies the golden key; moon gems glint in the side passages;
shadow wisps patrol the corridors and thorn patches snag your feet.
Unlock the glowing EXIT gate to clear the level, then descend into a
bigger maze. Every run is timed and step-counted, with hearts,
stamina, score, pause/restart and a level-clear stats screen.

## Play

Serve the `game/` folder with any static file server and open
`index.html` in a desktop browser. No network requests, no build
step, no dependencies, no image or audio files — every sprite is
painted with Canvas shapes and every sound is synthesized with
WebAudio.

- Move: WASD or arrow keys (or hold the mouse to walk toward it)
- Sprint: Shift (drains stamina; thorns drain it too and slow you)
- Pause: P or Esc · Restart level: R · Mute: M
- Enter / Space confirms on menu screens; buttons are clickable

The compass arrow by your lantern points at the key, then at the exit
once you hold it. Wisps chase when you stray close — break line of
sight around corners and let the map guide you back.

Levels grow (13×9 cells up to 25×15), with more gems, wisps and
thorns each time. Scoring rewards gems, the key, remaining hearts,
map coverage and a fast clear.

Screenshot scenes are deterministic: `?shot=cover|play|exit|win&seed=1`
(see `shots.json`).

## Source layout

- `game/maze.js` — seeded PRNG, maze generation (backtracker + braid), BFS pathfinding
- `game/render.js` — all Canvas drawing: stone, lantern light, fog, minimap, HUD, screens
- `game/main.js` — game state, movement/collision, wisp AI, pickups, level flow, shot staging
- `game/input.js` — keyboard and mouse input
- `game/audio.js` — WebAudio synthesized chimes, footsteps, ambient pad
- `game/index.html` — page shell (1280×720 canvas)
- `main.ts` — copies `game/` and `screenshots/` to the output and builds the dossier

## License

MIT. Art, names and sounds are original to this entry.
