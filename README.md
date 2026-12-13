# Emberfall Deck — a roguelike deckbuilder

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/Drippinblood333/emberfall-deck/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/Drippinblood333/emberfall-deck/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

An original roguelike deckbuilder that runs in a desktop browser from
static files, with no libraries and no network requests — everything is
drawn on canvas and every sound is synthesised with WebAudio. Made for
the make.fun bounty “Make the best roguelike deckbuilder game”
(best-roguelike-deckbuilder-game-20261212-1600).

## The game

You are the last ember-keeper climbing a burning tower. Each run crosses
a branching map of nine floors — battles, elites, campfires, a merchant,
and the Ashen Warden waiting at the top.

- **A real deckbuilder loop** — a 10-card starter deck, a hand of five,
  three energy a turn, draw/discard/exhaust piles, and a 1-of-3 card
  draft after every victory (or skip to stay lean).
- **Enemies with intents** — every foe telegraphs its next move (attack
  for exactly N, block, buff, hex), so each turn is a genuine decision:
  block the blow, race the kill, or set up poison and strength.
- **16 cards** — heavy mauls, twin sparks, flame sweeps, poison,
  weak/vulnerable hexes, strength and plating powers, card draw, energy,
  healing and a 3-energy Wildfire finisher.
- **A map that ends the run** — choose your route through fights, an
  elite for better gold, campfires to heal or temper (upgrade) a card,
  and a merchant selling cards and stew; the boss ends the climb, one
  way or the other.
- Status effects (poison, weak, vulnerable, strength, block), floating
  damage numbers, particles, rising embers, and a screen-reader status
  line announcing every fight and reward.

## Play

- Click a glowing room to travel; click a card to play it (then click a
  target when asked), or use keys `1`–`9` for cards and targets.
- `E` or the End Turn button ends your turn. `M` mutes.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

Screenshots are staged renders of the game's own code:

```sh
node shoot.mjs http://localhost:8080 screenshots
```

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22+, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `/output/dossier.json` with the
vendored make.fun library.
