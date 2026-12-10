// Smoke test of the built single-file application in headless Chrome:
// opens dist/e-invoicing-workbench.html#selftest from disk, with all network
// access disabled, and checks that every view renders with every sample.
//
//   node tools/smoke.mjs            (set CHROME=/path/to/chrome if it isn't found)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = path.join(root, 'dist', 'e-invoicing-workbench.html');
if (!fs.existsSync(html)) { console.error('dist/e-invoicing-workbench.html not found – run npm run build first'); process.exit(2); }

const candidates = [
  process.env.CHROME,
  'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'eiw-smoke-'));
const args = [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`,
  // no network at all: unreachable proxy and no DNS
  '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND',
  '--virtual-time-budget=60000', '--dump-dom', `${pathToFileURL(html).href}#selftest`,
];
if (process.platform === 'linux') args.unshift('--no-sandbox');

let dom = null, used = null;
for (const c of candidates) {
  try { dom = execFileSync(c, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 180000, stdio: ['ignore', 'pipe', 'ignore'] }); used = c; break; } catch (e) { if (e.code !== 'ENOENT' && e.stdout) { dom = e.stdout; used = c; break; } }
}
fs.rmSync(profile, { recursive: true, force: true });
if (dom == null) { console.error('No Chrome/Chromium/Edge found. Set CHROME to its path.'); process.exit(2); }
const m = /<pre id="eiw-selftest">([\s\S]*?)<\/pre>/.exec(dom);
if (!m) { console.error(`Self-test did not finish (browser: ${used}).`); process.exit(1); }
const text = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
console.log(text.trim());
process.exitCode = text.startsWith('SELFTEST PASS') ? 0 : 1;
