// End-to-end check of the built userscript against the live Bilibili homepage.
//
// Opens the homepage in a throwaway headless Chrome profile (logged out, no
// existing cookies), injects the userscript the way a manager does at
// document-start, and checks that the old-bilibili page replaced Bilibili's:
// every video comes from the pool, no Bilibili API is called, "换一批" and the
// year tabs work, and "新版首页" shows today's homepage once.
//
// Usage: node scripts/check-home.mjs [--script dist/old-bilibili.user.js]
//          [--pool pool/local/pool.json] [--shots <dir>] [--width 1920]
// Set CHROME to the browser binary if it is not at the macOS default path.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    script: { type: 'string', default: 'dist/old-bilibili.user.js' },
    pool: { type: 'string', default: 'pool/local/pool.json' },
    shots: { type: 'string' },
    width: { type: 'string', default: '1920' },
  },
});

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9300 + Math.floor(Math.random() * 500);
const WIDTH = Number(values.width);
const userscript = readFileSync(values.script, 'utf8');
const pool = JSON.parse(readFileSync(values.pool, 'utf8'));
const poolIds = new Set(pool.map((v) => v.bvid));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), 'old-bilibili-check-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--lang=zh-CN', `--window-size=${WIDTH},1080`, 'about:blank',
], { stdio: 'ignore' });

// A page that never paints makes screenshots wait forever; give up instead.
setTimeout(() => {
  console.error('FAIL the check did not finish within 2 minutes');
  chrome.kill();
  process.exit(1);
}, 120000).unref();

const failures = [];
const check = (ok, message) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};

try {
  let targets;
  for (let i = 0; i < 150 && !targets; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    } catch {
      await sleep(200);
    }
  }
  if (!targets) throw new Error(`Chrome did not start (${CHROME})`);

  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  let apiRequests = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method === 'Network.requestWillBeSent') {
      const host = new URL(m.params.request.url).hostname;
      if (/^(api|data)\.bilibili\.com$/.test(host)) apiRequests.push(m.params.request.url);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const shot = async (name) => {
    if (!values.shots) return;
    mkdirSync(values.shots, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(values.shots, name), Buffer.from(data, 'base64'));
  };
  const cards = () => evaluate(`[...document.querySelectorAll('.ob-grid .ob-card')].map((c) => ({
    bvid: c.dataset.bvid, year: c.dataset.year,
    link: c.querySelector('a.ob-title')?.getAttribute('href'),
  }))`);

  await send('Network.enable');
  await send('Page.enable');
  await send('Network.setExtraHTTPHeaders', { headers: { 'Accept-Language': 'zh-CN,zh;q=0.9' } });
  await send('Emulation.setLocaleOverride', { locale: 'zh-CN' });
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: userscript });
  await send('Page.navigate', { url: 'https://www.bilibili.com/' });
  await sleep(4000);

  const page = await evaluate(`({
    url: location.href,
    title: document.title,
    ours: !!document.querySelector('.ob-grid'),
    theirs: !!document.querySelector('#app, .bili-feed4-layout, .bili-header'),
    heading: document.querySelector('.ob-content h2')?.textContent,
    rank: document.querySelectorAll('.ob-rank li').length,
    tabs: [...document.querySelectorAll('.ob-nav a[data-tab]')].map((a) => a.dataset.tab),
  })`);
  console.log(`page: ${page.url}`);
  const matches = [...userscript.matchAll(/^\/\/ @match\s+(\S+)/gm)].map(
    ([, glob]) => new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`),
  );
  check(matches.some((re) => re.test(page.url)), `the script's @match lines cover the page the homepage ended up at`);
  check(page.title === 'old bilibili' && page.ours && !page.theirs, 'the old-bilibili page replaced Bilibili\'s homepage');
  check(page.rank === 10, `the ranking lists 10 videos (${page.rank})`);

  const first = await cards();
  const firstIds = first.map((c) => c.bvid);
  check(first.length === 20 && new Set(firstIds).size === 20, `the grid shows 20 different videos (${first.length})`);
  check(first.every((c) => poolIds.has(c.bvid) && c.link === `https://www.bilibili.com/video/${c.bvid}`),
    'every video shown is from the pool and links to its Bilibili page');

  await evaluate('window.scrollTo(0, document.body.scrollHeight)');
  await sleep(2500);
  const images = await evaluate(`(() => {
    const imgs = [...document.querySelectorAll('.ob-grid img')];
    return { total: imgs.length, loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length };
  })()`);
  check(images.loaded === images.total, `every cover loaded (${images.loaded}/${images.total})`);
  await evaluate('window.scrollTo(0, 0)');
  await sleep(300);
  await shot('home-top.png');

  await evaluate(`document.querySelector('.ob-btn[data-action="more"]').click()`);
  const second = await cards();
  const repeated = second.filter((c) => firstIds.includes(c.bvid)).length;
  check(second.length === 20 && repeated === 0, `换一批 shows 20 other videos (${repeated} repeated)`);

  const year = page.tabs.includes('2011') ? '2011' : page.tabs.find((t) => /^\d+$/.test(t));
  await evaluate(`location.hash = '#${year}'`);
  await sleep(300);
  const yearCards = await cards();
  const yearView = await evaluate(`({
    heading: document.querySelector('.ob-content h2').textContent,
    on: document.querySelector('.ob-nav a.ob-on')?.dataset.tab,
  })`);
  const expected = pool.filter((v) => String(v.year) === year).length;
  check(yearCards.length === Math.min(20, expected) && yearCards.every((c) => c.year === year) && yearView.on === year,
    `the ${year} tab shows only ${year} videos (${yearCards.length} of ${expected})`);
  await shot('home-year.png');

  const seen = await evaluate(`JSON.parse(localStorage.getItem('old-bilibili:seen') ?? '[]').length`);
  check(seen >= 40, `shown videos are remembered for the next visit (${seen})`);
  check(apiRequests.length === 0, `no Bilibili API was called (${apiRequests.length})`);

  // "新版首页" shows today's homepage once; the next visit is old again.
  await evaluate(`document.querySelector('[data-action="modern"]').click()`);
  await sleep(6000);
  const modern = await evaluate(`({ title: document.title, theirs: !!document.querySelector('.bili-feed4-layout, #app') })`);
  check(modern.title !== 'old bilibili' && modern.theirs, '新版首页 shows today\'s Bilibili homepage');
  await evaluate(`sessionStorage.removeItem('old-bilibili:bypass-until'); location.reload()`).catch(() => {});
  await sleep(4000);
  const back = await evaluate('document.title');
  check(back === 'old bilibili', 'the next visit shows old bilibili again');
  ws.close();
} finally {
  chrome.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exit(1);
}
