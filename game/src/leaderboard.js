// leaderboard.js — round-robin league table and bot version comparison, both driven by runDuel.
import { runDuel } from './duel-engine.js';

export function runRoundRobin(bots, baseSeed) {
  // Every pair meets in both seat orders: duel 1 seats the first bot in Seat A on seed S,
  // duel 2 seats the other bot in Seat A on seed S+1. (Each duel itself already plays its
  // sequence twice with seats swapped.) League points: 3 per win, 1 per draw.
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [a, b, seed] of [[bots[i], bots[j], baseSeed], [bots[j], bots[i], `${baseSeed}+1`]]) {
        const log = runDuel(a, b, seed);
        duels.push(log);
        const ra = table.get(a.id), rb = table.get(b.id);
        ra.played++; rb.played++;
        ra.scoreFor += log.totals[a.id]; ra.scoreAgainst += log.totals[b.id];
        rb.scoreFor += log.totals[b.id]; rb.scoreAgainst += log.totals[a.id];
        if (!log.winnerBotId) { ra.draws++; rb.draws++; ra.points++; rb.points++; }
        else if (log.winnerBotId === a.id) { ra.wins++; rb.losses++; ra.points += 3; }
        else { rb.wins++; ra.losses++; rb.points += 3; }
      }
    }
  }
  const rows = [...table.values()].map((r) => ({ ...r, avgScore: r.scoreFor / r.played }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.bot.id.localeCompare(y.bot.id));
  return { rows, duels, baseSeed: String(baseSeed) };
}

export function compareVersions(versionX, versionY, opponents, seeds) {
  // Version X and version Y face the SAME three opponents on the SAME seeds, seat for seat.
  // Reports the score difference per opponent and every order whose outcome changed.
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;
  for (const opponent of opponents) {
    let scoreX = 0, scoreY = 0, oppX = 0, oppY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      scoreX += logX.totals[versionX.id]; oppX += logX.totals[opponent.id];
      scoreY += logY.totals[versionY.id]; oppY += logY.totals[opponent.id];
      if (logX.winnerBotId === versionX.id) winsX++; else if (!logX.winnerBotId) drawsX++;
      if (logY.winnerBotId === versionY.id) winsY++; else if (!logY.winnerBotId) drawsY++;
      for (let p = 0; p < 2; p++) {
        for (let k = 0; k < logX.playings[p].events.length; k++) {
          const ex = logX.playings[p].events[k], ey = logY.playings[p].events[k];
          const outcomeX = ex.winnerBotId === versionX.id ? 'won' : ex.winnerBotId ? 'lost' : 'nobody';
          const outcomeY = ey.winnerBotId === versionY.id ? 'won' : ey.winnerBotId ? 'lost' : 'nobody';
          if (outcomeX !== outcomeY || (outcomeX === 'won' && ex.profit !== ey.profit)) {
            changedOrders.push({
              opponent: opponent.id, seed: String(seed), playing: p + 1, index: k,
              size: ex.size, ceiling: ex.ceiling,
              before: `${outcomeX}${outcomeX === 'won' ? ` +${ex.profit}` : ''}`,
              after: `${outcomeY}${outcomeY === 'won' ? ` +${ey.profit}` : ''}`,
            });
          }
        }
      }
    }
    totalX += scoreX; totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, oppX, oppY, diff: scoreY - scoreX });
  }
  return { versionX, versionY, opponents, seeds: seeds.map(String), perOpponent, changedOrders,
           totalX, totalY, diff: totalY - totalX, winsX, winsY, drawsX, drawsY };
}
