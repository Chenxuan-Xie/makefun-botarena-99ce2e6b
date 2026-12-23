# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Chenxuan-Xie/makefun-botarena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Chenxuan-Xie/makefun-botarena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bot strategies bid on delivery orders. Watch the duel live, replay a loss
order by order to see exactly why each order was won or lost, run a round-robin
league, and compare two versions of your own bot on identical tasks. Everything
is deterministic: the same seed and the same two bots always produce the same
duel log, fingerprinted by the hash shown on the arena and replay screens.

## The duel (sealed-bid delivery orders)

- A duel has exactly **30 delivery orders**; each needs **1–5 capacity units**
  and pays at most **8–28 points** (its price ceiling).
- Each bot starts each playing with **24 capacity units**. Cost is
  **3 points per capacity unit**.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity. Each submits one hidden integer bid, or passes.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and
  the bot has enough capacity left.
- The **lowest valid bid wins**; on equal bids fixed seat priority decides —
  **Seat A wins ties** (shown on every screen). No valid bid: the order goes
  to nobody.
- The winner spends the capacity and earns its own bid minus its cost.
- Every order sequence is played **twice with the seats swapped** (so each bot
  holds Seat-A tie priority in one playing). The higher total score wins the
  duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders (30 × 2 playings) with both bids,
   the winner, capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through every
   order, with a plain-language explanation of why each order was won, lost,
   tied to Seat A, or went to nobody. Seed and duel-log hash are shown large;
   "Verify determinism" re-runs the duel and compares hashes.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both seat
   orders, with wins, draws, losses, league points (3 per win, 1 per draw)
   and average score.
4. **Version comparison** — bot version X and version Y against the same three
   opponents on the same seeds: the score difference per opponent, and every
   order where the result changed.
5. **Developer page** — the bot interface, how to add a bot, and JSON export /
   import of a full duel log (import verifies the hash and re-runs the seed).

## Built-in bots

| Bot | Idea |
| --- | --- |
| Sprint v1 / v2 | Bids low to win volume; v2 skips fat thin orders and hoards the last units. |
| Marge v1 | Bids for margin near the ceiling; passes thin orders — feasts once a rival runs dry. |
| Taktik v1 / v2 | Adapts margin to remaining capacity and orders left; v2 demands more early and spends down at the end. |
| Zufall-fix v1 | Seeded pseudo-random bids — wild, but perfectly replayable. |

## The bot interface / adding a bot

A bot is a JavaScript object whose `bid(state)` receives only what the rules
let it see and returns an integer bid or `null` to pass:

```js
export const myBot = {
  id: 'my-bot-v1', name: 'MyBot', version: 'v1', family: 'MyBot',
  color: '#5aa9ff', blurb: 'What it does, in one line.',
  bid(state) {
    // state.order {index, size, ceiling}; state.cost = 3 * size
    // state.capacityLeft (own), state.ordersLeft, state.seat ('A' | 'B')
    // state.playing (1 | 2), state.random (deterministic 0..1, seeded)
    if (state.capacityLeft < state.order.size) return null;
    const bid = state.cost + (state.ordersLeft < 5 ? 2 : 5);
    return bid <= state.order.ceiling ? bid : null;
  },
};
```

Add the object to `BUILT_IN_BOTS` in `game/src/bots.js` and it appears in the
arena, replay, leaderboard and version comparison automatically. A new version
is a second object with the same `family`. Use `state.random`, never
`Math.random()`, or replays will diverge.

## Run it

```sh
node serve.ts            # then open http://localhost:8080 (any static server works)
node tests/duel.test.mjs # determinism, rules, league + comparison checks
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

No build step, no network requests, no external fonts or scripts, no real
money, tokens, wallets or sign-in. Screenshot states are real staged states of
the running app: `?shot=arena`, `?shot=replay`, `?shot=leaderboard`,
`?shot=compare`.

## Layout

- `game/index.html` — the app shell and styles
- `game/src/duel-engine.js` — seeded orders, the sealed-bid engine, log hashing
- `game/src/bots.js` — the bot interface and the six built-in bots
- `game/src/leaderboard.js` — round-robin league and version comparison
- `game/src/log-io.js` — duel-log JSON export / import with verification
- `game/src/app.js` — the five screens, all driven by the engine
- `main.ts` + `vendor/makefun-game.ts` — hands `game/` and `screenshots/` in

MIT licensed; see `LICENSE`. No third-party libraries are used.
