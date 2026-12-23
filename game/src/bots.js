// bots.js — the BotArena bot interface and the built-in reference bots.
//
// BOT INTERFACE: a bot is a plain object { id, name, version, family, blurb, bid(state) }.
// bid(state) receives ONLY what the rules let a bot see, and returns an integer bid or null to pass:
//   state.order        { index, size, ceiling }  the order on the table (size 1-5, ceiling 8-28)
//   state.cost         3 * size                  a valid bid must be ABOVE this and <= ceiling
//   state.capacityLeft this bot's own remaining capacity units (starts at 24 each playing)
//   state.ordersLeft   orders still to come in this playing, including the current one
//   state.seat         'A' or 'B'                Seat A wins equal bids (fixed priority)
//   state.playing      1 or 2                    the same sequence is played twice, seats swapped
//   state.random       a deterministic 0..1 value seeded by (duel seed, bot id, playing, order)
//                      so even a "random" bot replays identically. Never use Math.random().
// To add a bot: write one object like the ones below and add it to BUILT_IN_BOTS. That is all —
// the arena, replay, leaderboard and version comparison pick it up automatically.

export function clampBid(want, state) {
  // Turn a desired bid into a legal one, or null (pass) when no legal bid exists at that level.
  const bid = Math.round(want);
  if (state.capacityLeft < state.order.size) return null;
  if (bid <= state.cost || bid > state.order.ceiling) return null;
  return bid;
}

export function sprintV1(state) {
  // Sprint v1: bid one point above cost and win on volume. Starves late: capacity runs out.
  return clampBid(state.cost + 1, state);
}

export function sprintV2(state) {
  // Sprint v2: still cheap, but skips fat low-ceiling orders and saves the last units for small ones.
  const { size, ceiling } = state.order;
  if (size >= 4 && ceiling - state.cost <= 3) return null;
  if (state.capacityLeft <= 6 && size >= 4 && state.ordersLeft > 4) return null;
  return clampBid(state.cost + (size >= 4 ? 2 : 1), state);
}

export function margeV1(state) {
  // Marge: only plays for real margin — bids near the ceiling, passes thin orders entirely.
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 6) return null;
  return clampBid(state.order.ceiling - 2, state);
}

export function taktikV1(state) {
  // Taktik v1: prices capacity scarcity. Plenty left -> bid low; scarce -> demand more margin.
  const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft); // units per remaining order
  const margin = scarcity > 1.4 ? 2 : scarcity > 0.8 ? 4 : 7;
  if (state.order.ceiling - state.cost < margin) return null;
  return clampBid(state.cost + margin, state);
}

export function taktikV2(state) {
  // Taktik v2: v1's scarcity pricing, plus endgame spend-down (unused capacity scores nothing)
  // and a ceiling-aware cap so it never bids far above what a rival could plausibly ask.
  const { size, ceiling } = state.order;
  const headroom = ceiling - state.cost;
  if (headroom < 1) return null;
  const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft);
  // v2 learned v1's lesson: winning cheap exhausts capacity and lets the rival feast alone
  // afterwards, so it demands more margin early and only spends down at the very end.
  let margin = scarcity > 1.4 ? 4 : scarcity > 0.9 ? 6 : scarcity > 0.55 ? 8 : 10;
  if (state.ordersLeft <= 3 && state.capacityLeft >= size) margin = 2; // spend it or lose it
  if (size === 5 && headroom < 7 && state.ordersLeft > 8) return null; // fat order, thin pay: wait
  if (headroom < margin) return null;
  return clampBid(Math.min(state.cost + margin, ceiling - 1 > state.cost ? ceiling - 1 : ceiling), state);
}

export function zufallFixV1(state) {
  // Zufall-fix: seeded pseudo-random. state.random is derived from the duel seed, so the
  // "random" bids are identical on every replay of the same seed.
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 1 || state.random < 0.18) return null;
  return clampBid(state.cost + 1 + Math.floor(state.random * headroom), state);
}

export const BUILT_IN_BOTS = [
  { id: 'sprint-v1', name: 'Sprint', version: 'v1', family: 'Sprint', color: '#ff7a59',
    blurb: 'Bids cost+1, wins on volume, runs dry late.', bid: sprintV1 },
  { id: 'sprint-v2', name: 'Sprint', version: 'v2', family: 'Sprint', color: '#ffb059',
    blurb: 'Cheap, but skips fat thin orders and hoards the last units.', bid: sprintV2 },
  { id: 'marge-v1', name: 'Marge', version: 'v1', family: 'Marge', color: '#4cc38a',
    blurb: 'Margin only: bids near the ceiling, passes thin orders.', bid: margeV1 },
  { id: 'taktik-v1', name: 'Taktik', version: 'v1', family: 'Taktik', color: '#5aa9ff',
    blurb: 'Prices capacity scarcity: low when rich, dear when scarce.', bid: taktikV1 },
  { id: 'taktik-v2', name: 'Taktik', version: 'v2', family: 'Taktik', color: '#9b7bff',
    blurb: 'Scarcity pricing + endgame spend-down + ceiling cap.', bid: taktikV2 },
  { id: 'zufall-fix-v1', name: 'Zufall-fix', version: 'v1', family: 'Zufall-fix', color: '#f2c94c',
    blurb: 'Seeded pseudo-random bids — wild, but perfectly replayable.', bid: zufallFixV1 },
];

export function botById(id) {
  return BUILT_IN_BOTS.find((b) => b.id === id) || BUILT_IN_BOTS[0];
}
export function botLabel(bot) { return `${bot.name} ${bot.version}`; }
