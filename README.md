# Starfall Banner

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/einsa0c404olx/starfall-banner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/einsa0c404olx/starfall-banner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics game that plays offline in a
desktop browser from its own static files — no build step, no assets, no
network requests. Six heroes, one falling star, and a banner that must
not touch the ground.

![Cover](screenshots/1-cover.jpg)

## How it plays

- **Initiative** — every unit acts once per round, fastest first. The
  turn-order queue at the top shows exactly who moves next, so you plan
  around enemy turns instead of reacting to them.
- **Move & strike** — blue tiles are movement (terrain costs apply: forest
  and hills cost 2, rivers block, bridges cross), red tiles are attack
  range. Click a foe to read the forecast — hit %, damage, crit %,
  counterattack, and the terrain reasons behind the numbers
  (`Forest +20 evade`) — then confirm the strike.
- **Terrain matters** — forest grants +20 evade, hills extend ranged
  reach, forts heal and soak damage, roads are swift but exposed.
  Misses explain themselves: `MISS — forest cover`.
- **Six hero classes** — Banner Knight (rally aura + shields), Longbow
  Ranger (2–3 range piercing volley), Storm Mage (chain lightning cross),
  Dawn Cleric (heal + purge), Shadow Rogue (venom, flank crits), Siege
  Engineer (mortar splash + knockback). Each skill runs on a cooldown.
- **Flanking & statuses** — attack a foe with an ally beside it for
  +10 hit and +25 crit. Poison ticks, stuns steal turns, shields soak,
  rallies empower.
- **Five-battle campaign** — rout, seize the banner, survive the fort,
  mistwood ambush, and Vex, the Hollow Standard, whose banner unfurls at
  half health (phase II: stronger, faster, Starfall Ruin unlocked).
  Between battles: level-up boons (pick 1 of 3) and a war council choice.
- **Skirmish & Endless** — a generated random field, or escalating waves
  with a boss every third wave.
- **Enemy AI** — foes focus the wounded, respect counters, seek cover and
  high ground, time their skills, and hunt your mage and cleric.

Keyboard and mouse throughout: click to move/preview, `S` skill,
`Space` wait, `U` undo move, `Tab` inspect, `Esc` pause, `H` help,
`M` mute. All art is hand-drawn canvas with gradients and rim light;
all sound is synthesised WebAudio.

## Run it

```sh
node serve.ts            # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

Add `?bot=1&seed=3` to watch a bot play the whole campaign and report
its result, `?autotest=1` to click through the real input handlers, or
`?shot=cover|campaign|boss|victory` for the staged screenshot states.

## Source layout

- `game/src/data.js` — terrain, classes, enemies, skills, campaign maps
- `game/src/engine.js` — RNG, movement, forecasts, combat, objectives
- `game/src/ai.js` — shared decision scorer for enemies and the bot
- `game/src/art.js` — backdrop, terrain tiles, unit figures
- `game/src/render.js` — board, HUD, forecast panel, every screen
- `game/src/audio.js` — synthesised WebAudio effects and ambient pad
- `game/src/main.js` — flow, input, animation, bot and screenshot staging

Built for the [make.fun best turn-based tactics game bounty](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).
MIT licensed.
