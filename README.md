[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/KanekiCraynet/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/KanekiCraynet/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

# Emberfall Vale — Survival Game

A complete, original survival game that runs offline in a desktop browser from
static files. Built for the [make.fun bounty "Make the best survival game"](https://make.fun/bounty/best-survival-game-20261130-2200).

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network requests, no dependencies. The island, the wolves
and the weather are all custom-written for this game — no engine, no assets
borrowed from anywhere.

## What you can do

- **Gather by day** — swing your axe (E or click) at trees for wood, rocks for
  stone, berry bushes for food and grass tufts for fibre. The sun is your clock.
- **Build** — 1 Campfire (light + warmth + health regen), 2 Shelter (rest
  indoors at night), 3 Spike trap (catches a wolf), 4 Signal beacon (its light
  holds the whole night back).
- **Survive the night** — wolves hunt after dark. Firelight drives them back;
  your axe drives them off. Hunger drains faster at night, and starving hurts.
  Fires burn fuel at night — stand by a fire and press F to feed it 1 wood
  for +20s of light, or it goes out and the wolves close in.
- **Win** — live to the dawn of day 6. Every day survived, thing gathered,
  thing built and wolf repelled adds to your score.
- **Controls** — WASD / arrows move, E or click swing, Q eat berries, 1–4
  build, F feed the fire, P pause, Enter start / restart. Synthesized WebAudio sounds (no files).

## Layout

- `game/` — the playable game (`index.html`, `style.css`, `src/*.js`)
- `main.ts` — the make.fun entry program (Node 22, stdlib only): copies `game/` and
  `screenshots/` to `/output` and writes `dossier.json`
- `screenshots/` — 4 real renders of the game (see `shots.json` for the staged scenes)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

## License

MIT — see [LICENSE](LICENSE).
