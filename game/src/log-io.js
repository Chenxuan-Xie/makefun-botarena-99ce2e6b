// log-io.js — JSON export and import of a full duel log (developer page + replay screen).
import { hashDuelLog, runDuel } from './duel-engine.js';
import { botById } from './bots.js';

export function exportDuelLogJson(log) {
  // The full log as pretty JSON: seed, both bots, all 30 orders, both playings, totals, hash.
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  // Parse an exported log and verify it two ways: its hash must match its contents, and
  // re-running the duel from its seed + bots must reproduce the identical hash.
  let log;
  try { log = JSON.parse(text); } catch (e) { return { ok: false, error: `Not JSON: ${e.message}` }; }
  if (log?.format !== 'botarena-duel-log/v1') return { ok: false, error: 'Missing format "botarena-duel-log/v1".' };
  if (!Array.isArray(log.orders) || log.orders.length !== 30) return { ok: false, error: 'Log must hold exactly 30 orders.' };
  if (!Array.isArray(log.playings) || log.playings.length !== 2) return { ok: false, error: 'Log must hold exactly 2 playings.' };
  const contentHash = hashDuelLog(log);
  if (contentHash !== log.hash) return { ok: false, error: `Hash mismatch: log says ${log.hash}, contents hash to ${contentHash}.` };
  const rerun = runDuel(botById(log.botA), botById(log.botB), log.seed);
  if (rerun.hash !== log.hash) return { ok: false, error: `Replay mismatch: re-running seed ${log.seed} gives ${rerun.hash}, not ${log.hash}.` };
  return { ok: true, log, verified: `Hash ${log.hash} verified; re-running seed "${log.seed}" reproduces this log exactly.` };
}

export function downloadDuelLog(log) {
  // Browser-only convenience: save the exported JSON as a file. No network involved.
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `botarena-${log.botA}-vs-${log.botB}-seed-${log.seed}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
