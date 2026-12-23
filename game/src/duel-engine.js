// duel-engine.js — the sealed-bid duel engine, exactly per the sponsor's rules:
//   * A duel is exactly 30 delivery orders; each needs 1-5 capacity units, ceiling 8-28 points.
//   * Each bot starts each playing with 24 capacity units. Cost is 3 points per capacity unit.
//   * On every order both bots see size, ceiling and their own remaining capacity, then each
//     submits one hidden integer bid, or passes.
//   * A bid is valid only if it is ABOVE cost, NOT above the ceiling, and capacity suffices.
//   * The lowest valid bid wins; on equal bids fixed seat priority decides: SEAT A wins ties.
//   * The winner spends the capacity and earns its own bid minus its cost.
//   * No valid bid -> the order goes to nobody. The sequence is played twice, seats swapped
//     (so each bot holds Seat-A tie priority in one playing). Higher total wins; equal = draw.
// Everything is a pure function of (seed, botA, botB): same seed, same bots, same log, same hash.

export const RULES = {
  ordersPerDuel: 30, minSize: 1, maxSize: 5, minCeiling: 8, maxCeiling: 28,
  startCapacity: 24, costPerUnit: 3, playings: 2, tiePrioritySeat: 'A',
};

export function hashSeed(text) {
  // xmur3-style string hash -> 32-bit seed, so seeds may be words as well as numbers.
  let h = 1779033703 ^ String(text).length;
  for (let i = 0; i < String(text).length; i++) {
    h = Math.imul(h ^ String(text).charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export function mulberry32(seed32) {
  let a = seed32 >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  // The 30 orders of a duel, generated from the seed alone. Both playings use this sequence.
  const rand = mulberry32(hashSeed(`botarena-orders:${seed}`));
  return Array.from({ length: RULES.ordersPerDuel }, (_, index) => ({
    index,
    size: RULES.minSize + Math.floor(rand() * (RULES.maxSize - RULES.minSize + 1)),
    ceiling: RULES.minCeiling + Math.floor(rand() * (RULES.maxCeiling - RULES.minCeiling + 1)),
  }));
}

export function validateBid(bid, order, capacityLeft) {
  // Returns { valid, reason } — every rejection names the exact rule it broke.
  const cost = RULES.costPerUnit * order.size;
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: `bid ${bid} is not an integer` };
  if (capacityLeft < order.size) return { valid: false, reason: `needs ${order.size} capacity, only ${capacityLeft} left` };
  if (bid <= cost) return { valid: false, reason: `bid ${bid} is not above cost ${cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid bid' };
}

function botRandom(seed, botId, playing, orderIndex) {
  return mulberry32(hashSeed(`botarena-bot:${seed}:${botId}:${playing}:${orderIndex}`))();
}

export function playSequence(orders, seatABot, seatBBot, seed, playing) {
  // One playing of the order sequence: seatABot holds Seat A (tie priority), seatBBot Seat B.
  const seats = [
    { seat: 'A', bot: seatABot, capacity: RULES.startCapacity, score: 0, won: 0 },
    { seat: 'B', bot: seatBBot, capacity: RULES.startCapacity, score: 0, won: 0 },
  ];
  const events = [];
  for (const order of orders) {
    const cost = RULES.costPerUnit * order.size;
    const bids = seats.map((s) => {
      const raw = s.bot.bid({
        order, cost, capacityLeft: s.capacity,
        ordersLeft: orders.length - order.index,
        seat: s.seat, playing, random: botRandom(seed, s.bot.id, playing, order.index),
      });
      const check = validateBid(raw, order, s.capacity);
      return { seat: s.seat, botId: s.bot.id, bid: raw ?? null, valid: check.valid, reason: check.reason };
    });
    const valid = bids.filter((b) => b.valid);
    let winner = null, why;
    if (valid.length === 0) {
      why = `No valid bid — order goes to nobody. (Seat A: ${bids[0].reason}; Seat B: ${bids[1].reason}.)`;
    } else if (valid.length === 1) {
      winner = seats.find((s) => s.seat === valid[0].seat);
      const loser = bids.find((b) => !b.valid);
      why = `Only Seat ${valid[0].seat} bid validly (${valid[0].bid}); Seat ${loser.seat} ${loser.reason}.`;
    } else if (bids[0].bid === bids[1].bid) {
      winner = seats[0]; // fixed seat priority: Seat A wins equal bids
      why = `Equal bids at ${bids[0].bid} — fixed seat priority gives the order to Seat A.`;
    } else {
      const low = bids[0].bid < bids[1].bid ? bids[0] : bids[1];
      winner = seats.find((s) => s.seat === low.seat);
      why = `Lowest valid bid wins: ${low.bid} beats ${bids.find((b) => b !== low).bid}.`;
    }
    let profit = 0;
    if (winner) {
      const winningBid = bids.find((b) => b.seat === winner.seat).bid;
      profit = winningBid - cost;
      winner.capacity -= order.size;
      winner.score += profit;
      winner.won += 1;
    }
    events.push({
      playing, index: order.index, size: order.size, ceiling: order.ceiling, cost,
      bids, winnerBotId: winner ? winner.bot.id : null, winnerSeat: winner ? winner.seat : null,
      profit, why,
      capacityAfter: { [seats[0].bot.id]: seats[0].capacity, [seats[1].bot.id]: seats[1].capacity },
      scoreAfter: { [seats[0].bot.id]: seats[0].score, [seats[1].bot.id]: seats[1].score },
    });
  }
  return { playing, seatA: seatABot.id, seatB: seatBBot.id, events,
           scores: { [seats[0].bot.id]: seats[0].score, [seats[1].bot.id]: seats[1].score } };
}

export function runDuel(botA, botB, seed) {
  // A full duel: the seeded sequence played twice, seats swapped in the second playing.
  const orders = generateOrders(seed);
  const first = playSequence(orders, botA, botB, seed, 1);
  const second = playSequence(orders, botB, botA, seed, 2); // seats swapped
  const totals = {
    [botA.id]: first.scores[botA.id] + second.scores[botA.id],
    [botB.id]: first.scores[botB.id] + second.scores[botB.id],
  };
  const winnerBotId = totals[botA.id] === totals[botB.id] ? null
    : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  const log = {
    format: 'botarena-duel-log/v1', seed: String(seed),
    botA: botA.id, botB: botB.id, tiePrioritySeat: RULES.tiePrioritySeat,
    orders, playings: [first, second], totals, winnerBotId,
    result: winnerBotId ? `${winnerBotId} wins ${totals[winnerBotId]}–${totals[winnerBotId === botA.id ? botB.id : botA.id]}`
                        : `draw ${totals[botA.id]}–${totals[botB.id]}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function canonicalLogJson(log) {
  // Stable serialisation for hashing: keys sorted recursively, hash field excluded.
  const sortDeep = (v) => Array.isArray(v) ? v.map(sortDeep)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]))
      : v;
  const { hash, ...rest } = log;
  return JSON.stringify(sortDeep(rest));
}

export function hashDuelLog(log) {
  // cyrb53 over the canonical log -> short hex fingerprint shown on arena + replay screens.
  const text = canonicalLogJson(log);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
