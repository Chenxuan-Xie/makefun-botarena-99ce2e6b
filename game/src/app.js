// app.js — BotArena screens (Arena / Replay / Leaderboard / Compare / Developer),
// every one driven live by duel-engine.js: no hard-coded results anywhere.
import { runDuel, RULES } from './duel-engine.js';
import { BUILT_IN_BOTS, botById, botLabel } from './bots.js';
import { runRoundRobin, compareVersions } from './leaderboard.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLog } from './log-io.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = (sel) => BUILT_IN_BOTS.map((b) =>
  `<option value="${b.id}"${b.id === sel ? ' selected' : ''}>${botLabel(b)}</option>`).join('');

// ---------- shared duel viewer (arena + replay step through the same event list) ----------
function flatEvents(log) { return log.playings.flatMap((p) => p.events); }

function stateAt(log, step) {
  // Scores/capacity after `step` revealed orders (step 0 = before order 1 of playing 1).
  const events = flatEvents(log);
  const cur = step > 0 ? events[step - 1] : null;
  const playing = cur ? cur.playing : 1;
  const seatA = playing === 1 ? log.botA : log.botB;
  const seatB = playing === 1 ? log.botB : log.botA;
  const totals = { [log.botA]: 0, [log.botB]: 0 };
  for (let i = 0; i < step; i++) if (events[i].winnerBotId) totals[events[i].winnerBotId] += events[i].profit;
  const capacity = cur ? cur.capacityAfter : { [log.botA]: 24, [log.botB]: 24 };
  return { events, cur, playing, seatA, seatB, totals, capacity, done: step >= events.length };
}

function botCard(log, botId, seat, st) {
  const bot = botById(botId);
  const bid = st.cur?.bids.find((b) => b.botId === botId);
  const cap = st.capacity[botId];
  const pips = Array.from({ length: RULES.startCapacity }, (_, i) =>
    `<span class="pip${i < cap ? ' full' : ''}"></span>`).join('');
  const bidHtml = !st.cur ? '<span class="note">bids hidden until the order is played…</span>'
    : bid.bid === null ? `<b class="invalid">PASS</b> <span class="note">(${esc(bid.reason)})</span>`
    : `<b class="${bid.valid ? 'valid' : 'invalid'}">${bid.bid}</b> <span class="note">${bid.valid ? 'valid bid' : esc(bid.reason)}</span>`;
  const won = st.cur?.winnerBotId === botId;
  return `<div class="card" style="border-top:6px solid ${bot.color}">
    <div class="seat">Seat ${seat}${seat === 'A' ? ' · wins ties' : ''}${won ? ' · ★ won this order +' + st.cur.profit : ''}</div>
    <div class="botname"><span class="dot" style="background:${bot.color}"></span>${botLabel(bot)}</div>
    <div class="blurb">${esc(bot.blurb)}</div>
    <div class="scorelab">Duel score so far</div><div class="score">${st.totals[botId]}</div>
    <div class="bid">Bid: ${bidHtml}</div>
    <div class="scorelab" style="margin-top:8px">Capacity left this playing: ${cap} / 24</div>
    <div class="pips">${pips}</div></div>`;
}

function stageHtml(log, step) {
  const st = stateAt(log, step);
  const next = st.events[step];
  const shown = st.cur || next;
  const orderCard = st.done
    ? `<div class="card ordercard"><div class="num">Duel finished</div>
       <div class="size">${log.totals[log.botA]}–${log.totals[log.botB]}</div>
       <div class="ceil">${log.winnerBotId ? `<b>${esc(botLabel(botById(log.winnerBotId)))}</b> wins` : '<b>Draw</b>'}</div>
       <p class="note">Both playings done. Open Replay to step through why every order went the way it did.</p></div>`
    : `<div class="card ordercard"><div class="num">Playing ${shown.playing} of 2 · Order ${shown.index + 1} of 30</div>
       <div class="size">${shown.size} <span style="font-size:24px;color:var(--dim)">units</span></div>
       <div class="ceil">ceiling <b>${shown.ceiling}</b> pts</div>
       <p class="note">cost ${shown.cost} pts (3 × ${shown.size}) — ${shown.ceiling > shown.cost
         ? `a valid bid is ${shown.cost + 1}…${shown.ceiling}, lowest wins, Seat A takes ties`
         : `<b>no valid bid exists</b>: ceiling ${shown.ceiling} is not above cost ${shown.cost}`}</p></div>`;
  const strips = [1, 2].map((p) => `<div class="striplab">Playing ${p} — Seat A: ${esc(botLabel(botById(p === 1 ? log.botA : log.botB)))} (tie priority)</div>
    <div class="strip">${log.playings[p - 1].events.map((e, i) => {
      const revealed = (p - 1) * 30 + i < step;
      const isCur = st.cur && st.cur.playing === p && st.cur.index === i;
      const bg = revealed && e.winnerBotId ? `background:${botById(e.winnerBotId).color};color:#111;font-weight:700` : '';
      return `<span class="cell${isCur ? ' cur' : ''}${revealed && !e.winnerBotId ? ' nobody' : ''}" style="${bg}" title="Order ${i + 1}: size ${e.size}, ceiling ${e.ceiling}${revealed ? ' — ' + esc(e.why) : ''}">${i + 1}</span>`;
    }).join('')}</div>`).join('');
  return `<div class="stage">${botCard(log, st.seatA, 'A', st)}${orderCard}${botCard(log, st.seatB, 'B', st)}</div>
    <div class="why">${st.cur ? `<b>Order ${st.cur.index + 1} (playing ${st.cur.playing}):</b> ${esc(st.cur.why)}`
      : 'Press ▶ Play or Step: both bots bid hidden, then the bids are revealed.'}</div>${strips}`;
}

function setSeedBar(log) {
  $('seedBig').textContent = log.seed;
  $('hashLab').textContent = 'Duel-log hash ';
  $('hashBig').textContent = log.hash;
}
function setSeedBarText(seed, label, value) {
  $('seedBig').textContent = seed;
  $('hashLab').textContent = label + ' ';
  $('hashBig').textContent = value;
}

// ---------- Arena ----------
const arena = { log: null, step: 0, timer: null };
function newArenaDuel(step = 0) {
  arena.log = runDuel(botById($('arenaA').value), botById($('arenaB').value), $('arenaSeed').value.trim() || '42');
  arena.step = step; stopPlay(); renderArena();
}
function renderArena() {
  setSeedBar(arena.log);
  $('arenaStage').innerHTML = stageHtml(arena.log, arena.step);
  $('arenaPos').textContent = `Order ${Math.min(arena.step, 60)} / 60 revealed`;
}
function stopPlay() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; $('arenaPlay').textContent = '▶ Play'; } }

$('screen-arena').innerHTML = `
  <div class="controls">
    <label>Bot A (Seat A first)<select id="arenaA">${botOptions('taktik-v2')}</select></label>
    <label>Bot B<select id="arenaB">${botOptions('marge-v1')}</select></label>
    <label>Seed<input id="arenaSeed" class="seed" value="42"></label>
    <button class="btn primary" id="arenaNew">New duel</button>
    <button class="btn" id="arenaBack">⏮ Back</button>
    <button class="btn primary" id="arenaPlay">▶ Play</button>
    <button class="btn" id="arenaStep">Step ⏭</button>
    <span class="note" id="arenaPos"></span>
  </div><div id="arenaStage"></div>`;
$('arenaNew').onclick = () => newArenaDuel(0);
$('arenaStep').onclick = () => { stopPlay(); arena.step = Math.min(60, arena.step + 1); renderArena(); };
$('arenaBack').onclick = () => { stopPlay(); arena.step = Math.max(0, arena.step - 1); renderArena(); };
$('arenaPlay').onclick = () => {
  if (arena.timer) return stopPlay();
  if (arena.step >= 60) arena.step = 0;
  $('arenaPlay').textContent = '⏸ Pause';
  arena.timer = setInterval(() => {
    arena.step = Math.min(60, arena.step + 1); renderArena();
    if (arena.step >= 60) stopPlay();
  }, 650);
};

// ---------- Replay ----------
const replay = { log: null, step: 0 };
function loadReplay(step = 0) {
  replay.log = runDuel(botById($('replayA').value), botById($('replayB').value), $('replaySeed').value.trim() || '42');
  replay.step = step; renderReplay();
}
function renderReplay() {
  setSeedBar(replay.log);
  $('replayStage').innerHTML = stageHtml(replay.log, replay.step);
  $('replaySlider').value = replay.step;
  const st = stateAt(replay.log, replay.step);
  $('replayWhy').innerHTML = st.cur
    ? `<b>Why order ${st.cur.index + 1} (playing ${st.cur.playing}) went this way:</b> ${esc(st.cur.why)}<br>
       <span class="note">Size ${st.cur.size}, ceiling ${st.cur.ceiling}, cost ${st.cur.cost}. Bids:
       ${st.cur.bids.map((b) => `Seat ${b.seat} ${esc(botLabel(botById(b.botId)))} ${b.bid === null ? 'passed' : 'bid ' + b.bid} (${esc(b.reason)})`).join(' · ')}.
       Capacity after: ${Object.entries(st.cur.capacityAfter).map(([id, c]) => `${esc(botLabel(botById(id)))} ${c}`).join(', ')}.</span>`
    : 'Step forward to see, order by order, exactly why each one was won, lost, or went to nobody.';
}
$('screen-replay').innerHTML = `
  <div class="controls">
    <label>Bot A<select id="replayA">${botOptions('taktik-v2')}</select></label>
    <label>Bot B<select id="replayB">${botOptions('marge-v1')}</select></label>
    <label>Seed<input id="replaySeed" class="seed" value="42"></label>
    <button class="btn primary" id="replayLoad">Open replay from seed</button>
    <button class="btn" id="replayBack">⏮ Back</button>
    <button class="btn" id="replayStep">Step ⏭</button>
    <button class="btn" id="replayVerify">Verify determinism</button>
    <button class="btn" id="replayExport">⬇ Export log JSON</button>
  </div>
  <input type="range" id="replaySlider" min="0" max="60" value="0">
  <div id="replayStage"></div>
  <div class="why" id="replayWhy"></div>
  <p class="note" id="replayMsg"></p>`;
$('replayLoad').onclick = () => loadReplay(0);
$('replayStep').onclick = () => { replay.step = Math.min(60, replay.step + 1); renderReplay(); };
$('replayBack').onclick = () => { replay.step = Math.max(0, replay.step - 1); renderReplay(); };
$('replaySlider').oninput = (e) => { replay.step = Number(e.target.value); renderReplay(); };
$('replayVerify').onclick = () => {
  const again = runDuel(botById(replay.log.botA), botById(replay.log.botB), replay.log.seed);
  $('replayMsg').textContent = again.hash === replay.log.hash
    ? `✓ Determinism verified: re-running seed "${replay.log.seed}" reproduces hash ${replay.log.hash} exactly.`
    : `✗ Mismatch: ${again.hash} ≠ ${replay.log.hash}`;
};
$('replayExport').onclick = () => downloadDuelLog(replay.log);

// ---------- Leaderboard ----------
function renderLeaderboard() {
  const seed = $('leagueSeed').value.trim() || '42';
  const { rows, duels } = runRoundRobin(BUILT_IN_BOTS, seed);
  setSeedBarText(seed, 'League', `${duels.length} duels`);
  $('leagueTable').innerHTML = `<table><tr><th>#</th><th>Bot</th><th class="num">Played</th><th class="num">W</th>
    <th class="num">D</th><th class="num">L</th><th class="num">League pts (3/1/0)</th><th class="num">Avg score / duel</th>
    <th class="num">Score for–against</th></tr>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><span class="dot" style="background:${r.bot.color}"></span><b>${botLabel(r.bot)}</b>
      <span class="note">${esc(r.bot.blurb)}</span></td><td class="num">${r.played}</td><td class="num">${r.wins}</td>
      <td class="num">${r.draws}</td><td class="num">${r.losses}</td><td class="num"><b>${r.points}</b></td>
      <td class="num">${r.avgScore.toFixed(1)}</td><td class="num">${r.scoreFor}–${r.scoreAgainst}</td></tr>`).join('')}</table>
    <p class="note">Round-robin of all ${BUILT_IN_BOTS.length} built-in bots: every pair meets in both seat orders
    (${duels.length} duels; seeds "${esc(seed)}" and "${esc(seed)}+1"), and each duel plays its 30 orders twice with
    seats swapped. Change the seed and re-run — the table is recomputed from the engine, never stored.</p>`;
}
$('screen-leaderboard').innerHTML = `
  <div class="controls"><label>League seed<input id="leagueSeed" class="seed" value="42"></label>
  <button class="btn primary" id="leagueRun">Run round-robin</button></div><div id="leagueTable"></div>`;
$('leagueRun').onclick = renderLeaderboard;

// ---------- Version comparison ----------
function renderCompare() {
  const x = botById($('cmpX').value), y = botById($('cmpY').value);
  const base = $('cmpSeed').value.trim() || '42';
  // Same three opponents for both versions: the latest bot of each other family.
  const byFamily = new Map();
  for (const b of BUILT_IN_BOTS) if (b.family !== x.family && b.family !== y.family) byFamily.set(b.family, b);
  const opponents = [...byFamily.values()].slice(0, 3);
  const seeds = [base, `${base}+1`, `${base}+2`];
  const cmp = compareVersions(x, y, opponents, seeds);
  setSeedBarText(base, 'Changed orders', String(cmp.changedOrders.length));
  $('cmpOut').innerHTML = `
    <div class="grid2">
      <div class="card"><div class="seat">Same 3 opponents · same seeds (${seeds.map(esc).join(', ')})</div>
        <div class="botname">${botLabel(x)} → ${botLabel(y)}</div>
        <div class="diff ${cmp.diff >= 0 ? 'pos' : 'neg'}">${cmp.diff >= 0 ? '+' : ''}${cmp.diff} pts</div>
        <p>${botLabel(x)} scored <b>${cmp.totalX}</b> (${cmp.winsX}W ${cmp.drawsX}D) ·
           ${botLabel(y)} scored <b>${cmp.totalY}</b> (${cmp.winsY}W ${cmp.drawsY}D) against
           ${opponents.map((o) => botLabel(o)).join(', ')}.</p></div>
      <div><table><tr><th>Opponent</th><th class="num">${botLabel(x)}</th><th class="num">${botLabel(y)}</th><th class="num">Diff</th></tr>
        ${cmp.perOpponent.map((r) => `<tr><td><span class="dot" style="background:${r.opponent.color}"></span>${botLabel(r.opponent)}</td>
          <td class="num">${r.scoreX} <span class="note">(opp ${r.oppX})</span></td>
          <td class="num">${r.scoreY} <span class="note">(opp ${r.oppY})</span></td>
          <td class="num ${r.diff >= 0 ? 'pos' : 'neg'}"><b>${r.diff >= 0 ? '+' : ''}${r.diff}</b></td></tr>`).join('')}</table></div>
    </div>
    <h3>Orders where the result changed (${cmp.changedOrders.length})</h3>
    <div class="scroll"><table><tr><th>Opponent</th><th>Seed</th><th>Playing</th><th>Order</th><th>Size / ceiling</th>
      <th>${botLabel(x)}</th><th>${botLabel(y)}</th></tr>
      ${cmp.changedOrders.slice(0, 60).map((c) => `<tr><td>${esc(botLabel(botById(c.opponent)))}</td><td>${esc(c.seed)}</td>
        <td>${c.playing}</td><td>${c.index + 1}</td><td>${c.size} / ${c.ceiling}</td><td>${c.before}</td><td><b>${c.after}</b></td></tr>`).join('')}
      </table></div>
    <p class="note">Identical tasks, seat for seat: only the bot version changed, so every changed order is the version's doing.</p>`;
}
$('screen-compare').innerHTML = `
  <div class="controls">
    <label>Version X (old)<select id="cmpX">${botOptions('taktik-v1')}</select></label>
    <label>Version Y (new)<select id="cmpY">${botOptions('taktik-v2')}</select></label>
    <label>Base seed<input id="cmpSeed" class="seed" value="42"></label>
    <button class="btn primary" id="cmpRun">Compare on identical tasks</button>
  </div><div id="cmpOut"></div>`;
$('cmpRun').onclick = renderCompare;

// ---------- Developer ----------
$('screen-developer').innerHTML = `
  <div class="grid2">
    <div><h3>The bot interface</h3>
    <p>A bot is one JavaScript object. <code>bid(state)</code> sees only what the rules allow —
    the order, its own remaining capacity, orders left, its seat — and returns an integer bid
    or <code>null</code> to pass. <code>state.random</code> is seeded by the duel, so even a
    random bot replays identically. Never call <code>Math.random()</code>.</p>
    <pre>export const myBot = {
  id: 'my-bot-v1', name: 'MyBot', version: 'v1',
  family: 'MyBot', color: '#5aa9ff',
  blurb: 'What it does, in one line.',
  bid(state) {
    // state.order {index,size,ceiling}
    // state.cost = 3*size, state.capacityLeft,
    // state.ordersLeft, state.seat ('A'|'B'),
    // state.playing (1|2), state.random (0..1)
    if (state.capacityLeft &lt; state.order.size) return null;
    const margin = state.ordersLeft &lt; 5 ? 2 : 5;
    const bid = state.cost + margin;
    return bid &lt;= state.order.ceiling ? bid : null;
  },
};</pre>
    <p><b>Add a bot:</b> paste an object like this into <code>game/src/bots.js</code> and add it to
    <code>BUILT_IN_BOTS</code>. Arena, replay, leaderboard and version comparison pick it up
    automatically. A new version is just a second object with the same <code>family</code>.</p></div>
    <div><h3>Duel-log JSON export / import</h3>
    <p>Export the current arena duel, or paste a log to import it. Import verifies the hash
    <i>and</i> re-runs the duel from its seed — a tampered log is rejected.</p>
    <div class="controls">
      <button class="btn" id="devExport">Export arena duel ↓</button>
      <button class="btn" id="devDownload">Download .json</button>
      <button class="btn primary" id="devImport">Import &amp; verify</button>
    </div>
    <textarea id="devLog" placeholder="Duel-log JSON appears / goes here…"></textarea>
    <p class="note" id="devMsg"></p></div>
  </div>`;
$('devExport').onclick = () => { $('devLog').value = exportDuelLogJson(arena.log); $('devMsg').textContent = `Exported seed ${arena.log.seed}, hash ${arena.log.hash}.`; };
$('devDownload').onclick = () => downloadDuelLog(arena.log);
$('devImport').onclick = () => {
  const r = importDuelLogJson($('devLog').value);
  $('devMsg').textContent = r.ok ? `✓ ${r.verified}` : `✗ ${r.error}`;
  if (r.ok) { replay.log = r.log; replay.step = 0; $('replaySeed').value = r.log.seed; renderReplay(); }
};

// ---------- tabs + staged screenshot states (?shot=arena|replay|leaderboard|compare) ----------
function show(name) {
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.screen === name);
  for (const s of ['arena', 'replay', 'leaderboard', 'compare', 'developer'])
    $(`screen-${s}`).classList.toggle('hidden', s !== name);
  if (name === 'arena') setSeedBar(arena.log);
  else if (name === 'replay') setSeedBar(replay.log);
  else if (name === 'leaderboard') renderLeaderboard();
  else if (name === 'compare') renderCompare();
}
$('tabs').onclick = (e) => { if (e.target.dataset.screen) { stopPlay(); show(e.target.dataset.screen); } };

newArenaDuel(0);
loadReplay(0);
renderLeaderboard();
renderCompare();
show('arena');
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'arena') { show('arena'); arena.step = 18; renderArena(); }
else if (shot === 'replay') {
  show('replay');
  const tie = flatEvents(replay.log).findIndex((e) => e.why.includes('Equal bids'));
  replay.step = (tie >= 0 ? tie : 16) + 1; renderReplay();
}
else if (shot === 'leaderboard') show('leaderboard');
else if (shot === 'compare') show('compare');
else if (shot === 'developer') show('developer');
