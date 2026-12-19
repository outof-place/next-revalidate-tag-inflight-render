// usage: node repro.mjs <stable|canary> [--control] [--cc]
// Stale-page race: a render that starts before revalidateTag and ends after it.
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const variant = process.argv[2] ?? 'stable';
const control = process.argv.includes('--control');
const cc = process.argv.includes('--cc');
const dir = path.join(here, variant);
const dataFile = path.join(dir, 'data.json');
const setVersion = (n) => fs.writeFileSync(dataFile, JSON.stringify({ version: n }));
const freePort = () =>
  new Promise((res) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
const withTimeout = (p, ms, what) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout: ${what}`)), ms).unref())]);

// --- data source + gate server: GET /data reads the JSON file at request time, then waits while gated ---
let gated = false;
let release;
let gate = Promise.resolve();
let onHeld;
const held = () => new Promise((r) => (onHeld = r));
const dataServer = http.createServer(async (req, res) => {
  const { version } = JSON.parse(fs.readFileSync(dataFile, 'utf8')); // version fixed at request start
  if (gated) {
    gated = false;
    onHeld(version);
    await gate;
  }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ version }));
});
await new Promise((r) => dataServer.listen(0, '127.0.0.1', r));
const dataUrl = `http://127.0.0.1:${dataServer.address().port}`;

// --- app sources into the variant dir, fresh build ---
fs.rmSync(path.join(dir, '.next'), { recursive: true, force: true });
fs.rmSync(path.join(dir, 'app'), { recursive: true, force: true });
fs.cpSync(path.join(here, 'src/app'), path.join(dir, 'app'), { recursive: true });
fs.copyFileSync(path.join(here, 'src/next.config.mjs'), path.join(dir, 'next.config.mjs'));
const env = { ...process.env, DATA_URL: dataUrl, CC: cc ? '1' : '0', NEXT_TELEMETRY_DISABLED: '1' };
const nextBin = path.join(dir, 'node_modules/.bin/next');
const nextVersion = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules/next/package.json'), 'utf8')).version;

setVersion(1);
// async spawn: the data server lives in this process and the build fetches from it
const build = spawn(nextBin, ['build'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
let buildLog = '';
build.stdout.on('data', (d) => (buildLog += d));
build.stderr.on('data', (d) => (buildLog += d));
const code = await withTimeout(new Promise((r) => build.on('exit', r)), 180000, 'next build');
if (code !== 0) {
  console.log(buildLog);
  process.exit(2);
}
const port = await freePort();
const server = spawn(nextBin, ['start', '-p', String(port), '-H', '127.0.0.1'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
await withTimeout(
  new Promise((r) => server.stdout.on('data', (d) => /Ready/.test(String(d)) && r())),
  60000,
  'next start',
);
const base = `http://127.0.0.1:${port}`;
const get = async () => {
  const r = await fetch(base + '/');
  const t = await r.text();
  return { v: Number(/version=(?:<!-- -->)?(\d+)/.exec(t)?.[1]), cache: r.headers.get('x-nextjs-cache') };
};
const revalidate = async () => {
  const r = await fetch(base + '/api/revalidate', { method: 'POST' });
  if (!r.ok) throw new Error('revalidate ' + r.status);
};
const fmt = (x) => `v${x.v} (x-nextjs-cache: ${x.cache})`;

let verdict;
try {
  console.log(`next ${nextVersion}  variant=${variant}  cacheComponents=${cc}  mode=${control ? 'CONTROL (2nd revalidate after release)' : 'RACE (2nd revalidate while render held)'}`);
  console.log('initial GET          :', fmt(await get()), '(prerendered at version 1)');
  setVersion(2);
  await revalidate();
  gated = true;
  gate = new Promise((r) => (release = r));
  const heldSeen = held();
  const heldGet = get(); // render starts after revalidate #1, blocks in the data fetch
  console.log('render started, data source saw version', await withTimeout(heldSeen, 30000, 'render never reached the gate'));
  setVersion(3);
  if (!control) {
    await revalidate();
    console.log('revalidateTag #2 sent while the render is held');
  }
  release();
  console.log('held GET finished    :', fmt(await withTimeout(heldGet, 30000, 'held GET')));
  if (control) {
    await revalidate();
    console.log('revalidateTag #2 sent after the gate was released');
  }
  const seq = [];
  for (let i = 1; i <= 3; i++) {
    const x = await get();
    seq.push(x);
    console.log(`GET after release #${i} :`, fmt(x));
  }
  const allV3 = seq.every((x) => x.v === 3);
  const lastV2 = seq[seq.length - 1].v === 2;
  if (control) verdict = allV3 ? 'CONTROL PASSES (version 3 served)' : 'CONTROL FAILS';
  else verdict = lastV2 ? 'REPRODUCED' : allV3 ? 'NOT REPRODUCED' : 'NOT REPRODUCED (mixed)';
  console.log('served versions      :', seq.map((x) => x.v).join(','));
  console.log('VERDICT:', verdict);
} catch (e) {
  console.log('ERROR', e.message);
  verdict = 'ERROR';
} finally {
  server.kill('SIGKILL');
  dataServer.closeAllConnections?.();
  dataServer.close();
}
process.exit(verdict === 'ERROR' ? 2 : 0);
