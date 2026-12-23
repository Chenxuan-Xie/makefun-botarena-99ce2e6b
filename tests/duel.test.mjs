// Headless tests: determinism (same seed twice = identical log hash), the sponsor's rules,
// leaderboard arithmetic and version comparison. Run: node tests/duel.test.mjs
import assert from 'node:assert';
import { generateOrders, runDuel, validateBid, RULES } from '../game/src/duel-engine.js';
import { BUILT_IN_BOTS, botById } from '../game/src/bots.js';
import { runRoundRobin, compareVersions } from '../game/src/leaderboard.js';
import { exportDuelLogJson, importDuelLogJson } from '../game/src/log-io.js';

let n = 0;
const ok = (cond, msg) => { assert(cond, msg); console.log(`ok ${++n} - ${msg}`); };

// Order generation bounds
for (const seed of ['1', '42', 'arena-7', 'xyz']) {
  const orders = generateOrders(seed);
  assert.equal(orders.length, 30);
  assert(orders.every((o) => o.size >= 1 && o.size <= 5 && o.ceiling >= 8 && o.ceiling <= 28));
}
ok(true, '30 orders per duel, size 1-5, ceiling 8-28, for numeric and word seeds');

// DETERMINISM: same seed + same bots twice = byte-identical log and identical hash
const a = runDuel(botById('taktik-v2'), botById('zufall-fix-v1'), '42');
const b = runDuel(botById('taktik-v2'), botById('zufall-fix-v1'), '42');
assert.equal(a.hash, b.hash);
assert.equal(JSON.stringify(a), JSON.stringify(b));
ok(true, `determinism: seed 42 twice -> identical log, hash ${a.hash}`);
const c = runDuel(botById('taktik-v2'), botById('zufall-fix-v1'), '43');
assert.notEqual(a.hash, c.hash);
ok(true, 'different seed -> different log hash');

// Rules inside every event of many duels
let ties = 0, nobodies = 0, invalid = 0;
for (const seed of ['1', '2', '3', '42', '99', 'final']) {
  for (const x of BUILT_IN_BOTS) for (const y of BUILT_IN_BOTS) {
    if (x === y) continue;
    const log = runDuel(x, y, seed);
    assert.equal(log.playings.length, 2);
    assert.equal(log.playings[0].seatA, x.id); assert.equal(log.playings[1].seatA, y.id); // seats swapped
    for (const p of log.playings) {
      assert.equal(p.events.length, 30);
      const cap = { [x.id]: 24, [y.id]: 24 }, score = { [x.id]: 0, [y.id]: 0 };
      for (const e of p.events) {
        assert.equal(e.cost, 3 * e.size);
        for (const bid of e.bids) {
          if (bid.valid) assert(bid.bid > e.cost && bid.bid <= e.ceiling && Number.isInteger(bid.bid));
          else invalid++;
        }
        const valid = e.bids.filter((v) => v.valid);
        if (!valid.length) { assert.equal(e.winnerBotId, null); nobodies++; }
        else {
          const low = Math.min(...valid.map((v) => v.bid));
          const winners = valid.filter((v) => v.bid === low);
          if (winners.length === 2) { assert.equal(e.winnerSeat, 'A'); ties++; } // Seat A tie priority
          else assert.equal(e.winnerSeat, winners[0].seat);
          assert.equal(e.profit, low - e.cost);
          cap[e.winnerBotId] -= e.size; score[e.winnerBotId] += e.profit;
          assert(cap[e.winnerBotId] >= 0, 'capacity never negative');
        }
        assert.deepEqual(e.capacityAfter, cap);
        assert.deepEqual(e.scoreAfter, score);
      }
      assert.deepEqual(p.scores, score);
    }
    assert.equal(log.totals[x.id], log.playings[0].scores[x.id] + log.playings[1].scores[x.id]);
    assert.equal(log.winnerBotId,
      log.totals[x.id] === log.totals[y.id] ? null : log.totals[x.id] > log.totals[y.id] ? x.id : y.id);
  }
}
ok(true, `rules hold across 180 duels (ties to Seat A: ${ties}, no-valid-bid orders: ${nobodies}, invalid/pass bids: ${invalid})`);
assert(ties > 0 && nobodies > 0, 'tie and no-bid paths actually exercised');

// Bid validation edge cases
assert.equal(validateBid(15, { size: 5, ceiling: 28 }, 24).valid, false); // == cost, must be above
assert.equal(validateBid(16, { size: 5, ceiling: 28 }, 24).valid, true);
assert.equal(validateBid(29, { size: 5, ceiling: 28 }, 24).valid, false); // above ceiling
assert.equal(validateBid(16, { size: 5, ceiling: 28 }, 4).valid, false);  // capacity
assert.equal(validateBid(null, { size: 1, ceiling: 8 }, 24).reason, 'passed');
ok(true, 'validateBid: above-cost, ceiling, capacity and pass rules');

// Export / import round-trip + tamper detection
const round = importDuelLogJson(exportDuelLogJson(a));
assert(round.ok, round.error);
const tampered = exportDuelLogJson(a).replace(/"profit": \d+/, '"profit": 99');
assert.equal(importDuelLogJson(tampered).ok, false);
ok(true, 'log JSON export/import verifies by hash + re-run; tampering is rejected');

// Leaderboard: 6 bots -> 15 pairs x 2 seat orders = 30 duels; points arithmetic
const league = runRoundRobin(BUILT_IN_BOTS, '42');
assert.equal(league.duels.length, 30);
for (const r of league.rows) {
  assert.equal(r.played, 10);
  assert.equal(r.wins + r.draws + r.losses, 10);
  assert.equal(r.points, r.wins * 3 + r.draws);
}
console.log('   league:', league.rows.map((r) => `${r.bot.id} ${r.points}pts avg ${r.avgScore.toFixed(1)}`).join(' | '));
ok(true, 'round-robin: each pair both seat orders, 3/1/0 league points, average score');

// Version comparison: same 3 opponents, same seeds
const cmp = compareVersions(botById('taktik-v1'), botById('taktik-v2'),
  [botById('sprint-v2'), botById('marge-v1'), botById('zufall-fix-v1')], ['42', '43', '44']);
assert.equal(cmp.perOpponent.length, 3);
assert.equal(cmp.diff, cmp.totalY - cmp.totalX);
console.log(`   taktik v1 ${cmp.totalX} vs v2 ${cmp.totalY} (diff ${cmp.diff >= 0 ? '+' : ''}${cmp.diff}), changed orders: ${cmp.changedOrders.length}`);
ok(true, 'version comparison vs same 3 opponents on same seeds, changed orders listed');

console.log(`\nAll ${n} test groups passed. Rules: ${JSON.stringify(RULES)}`);
