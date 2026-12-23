// Capture the 4 screenshots as real renders: serve game/ locally, drive headless Chromium
// to each ?shot= staged state at 1280x800. Usage: node tools/shots.mjs [chrome-binary]
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const chrome = process.argv[2] || process.env.CHROME ||
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell`;
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));

const server = spawn('node', ['serve.ts'], { cwd: here, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
try {
  for (const shot of shots) {
    const out = join(here, 'screenshots', shot.name);
    const res = spawnSync(chrome, [
      '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
      '--window-size=1280,800', '--virtual-time-budget=4000',
      `--screenshot=${out}`, `http://127.0.0.1:8080/${shot.query}`,
    ], { encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`${shot.name}: ${res.stderr}`);
    console.log(`${shot.name}: ${statSync(out).size} bytes`);
  }
} finally {
  server.kill();
}
