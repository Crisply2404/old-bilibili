// End-to-end check of the built website.
//
// Serves dist/site/ under /old-bilibili/ (the way a GitHub project page
// would) and opens it in a throwaway headless Chrome, first at desktop size
// and then as a phone. Checks that every video comes from the pool and links
// to Bilibili, that covers load without sending a Referer, that no Bilibili
// API is called, that "换一批" and the year tabs work, that the site can be
// installed and opens offline, and that the phone layout fits the screen.
//
// Usage: node scripts/check-site.mjs [--site dist/site] [--pool pool/local/pool.json] [--shots <dir>]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launch, checker, watchdog, sleep } from './lib/chrome.mjs';

const { values } = parseArgs({
  options: {
    site: { type: 'string', default: 'dist/site' },
    pool: { type: 'string', default: 'pool/local/pool.json' },
    shots: { type: 'string' },
  },
});

const pool = JSON.parse(readFileSync(values.pool, 'utf8'));
const poolIds = new Set(pool.map((v) => v.bvid));
const { check, finish } = checker();

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
const PREFIX = '/old-bilibili/';
const root = resolve(values.site);
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = resolve(join(root, (path.startsWith(PREFIX) ? path.slice(PREFIX.length) : '\0') || 'index.html'));
  try {
    if (!file.startsWith(root)) throw new Error('outside');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${server.address().port}${PREFIX}`;

const browser = await launch({ width: 1280, height: 900 });
watchdog(180000, async () => {
  server.close();
  await browser.close();
});
try {
  const { send, evaluate, on } = browser;
  const apiRequests = [];
  const coverRequests = [];
  on('Network.requestWillBeSent', ({ request }) => {
    const host = new URL(request.url).hostname;
    if (/^(api|data)\.bilibili\.com$/.test(host)) apiRequests.push(request.url);
    if (/\.hdslb\.com$/.test(host)) coverRequests.push(request);
  });
  const shot = async (name, full = false) => {
    if (!values.shots) return;
    mkdirSync(values.shots, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
    writeFileSync(join(values.shots, name), Buffer.from(data, 'base64'));
  };
  const cards = () => evaluate(`[...document.querySelectorAll('.ob-grid .ob-card')].map((c) => ({
    bvid: c.dataset.bvid, year: c.dataset.year,
    link: c.querySelector('a.ob-title')?.getAttribute('href'),
  }))`);
  const coversSettled = async () => {
    await evaluate('window.scrollTo(0, document.body.scrollHeight)');
    for (let i = 0; i < 40; i++) {
      const pending = await evaluate(`[...document.querySelectorAll('.ob-grid img')]
        .filter((i) => !i.complete && !i.closest('.ob-nocover')).length`);
      if (pending === 0) break;
      await sleep(250);
    }
    await evaluate('window.scrollTo(0, 0)');
    await sleep(300);
    return evaluate(`(() => {
      const imgs = [...document.querySelectorAll('.ob-grid img')];
      return {
        total: imgs.length,
        loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
        placeholders: document.querySelectorAll('.ob-grid .ob-nocover').length,
      };
    })()`);
  };

  await send('Network.enable');
  await send('Page.enable');
  await send('Emulation.setLocaleOverride', { locale: 'zh-CN' });

  // Desktop.
  await send('Page.navigate', { url: URL_ });
  await sleep(1500);
  const page = await evaluate(`({
    title: document.title,
    rank: document.querySelectorAll('.ob-rank li').length,
    tabs: [...document.querySelectorAll('.ob-nav a[data-tab]')].map((a) => a.dataset.tab),
    footer: document.querySelector('.ob-footer')?.textContent ?? '',
    takedown: !!document.querySelector('.ob-footer a[href$="/issues/new"]'),
    width: document.querySelector('.ob-main').getBoundingClientRect().width,
  })`);
  check(page.title === 'old bilibili' && page.width === 980, `the desktop page draws at 980px (${page.width})`);
  check(page.rank === 10, `the ranking lists 10 videos (${page.rank})`);
  check(page.footer.includes('非官方') && page.footer.includes('与哔哩哔哩无关') && page.takedown,
    'the footer says the page is unofficial and links to takedown requests');

  const first = await cards();
  const firstIds = first.map((c) => c.bvid);
  check(first.length === 20 && new Set(firstIds).size === 20, `the grid shows 20 different videos (${first.length})`);
  check(first.every((c) => poolIds.has(c.bvid) && c.link === `https://www.bilibili.com/video/${c.bvid}`),
    'every video shown is from the pool and links to its Bilibili page');
  const covers = await coversSettled();
  check(covers.loaded === covers.total && covers.total === 20, `every cover loaded (${covers.loaded}/${covers.total})`);
  check(coverRequests.length > 0 && coverRequests.every((r) => r.referrerPolicy === 'no-referrer' && !r.headers.Referer),
    `covers are requested without a Referer (${coverRequests.length} requests)`);
  await shot('site-desktop.png');

  await evaluate(`document.querySelector('.ob-btn[data-action="more"]').click()`);
  const second = await cards();
  const repeated = second.filter((c) => firstIds.includes(c.bvid)).length;
  check(second.length === 20 && repeated === 0, `换一批 shows 20 other videos (${repeated} repeated)`);

  const year = page.tabs.includes('2011') ? '2011' : page.tabs.find((t) => /^\d+$/.test(t));
  await evaluate(`location.hash = '#${year}'`);
  await sleep(300);
  const yearCards = await cards();
  const expected = pool.filter((v) => String(v.year) === year).length;
  check(yearCards.length === Math.min(20, expected) && yearCards.every((c) => c.year === year),
    `the ${year} tab shows only ${year} videos (${yearCards.length} of ${expected})`);
  await evaluate(`location.hash = ''`);

  // Installing to the home screen, and opening without a network.
  const manifest = await send('Page.getAppManifest');
  check(manifest.errors.length === 0, `the manifest has no errors (${manifest.errors.map((e) => e.message).join('; ')})`);
  const sw = await evaluate(`Promise.race([
    navigator.serviceWorker.ready.then((r) => r.active?.state ?? 'none'),
    new Promise((r) => setTimeout(() => r('timeout'), 10000)),
  ])`);
  check(sw === 'activated', `the service worker is active (${sw})`);
  const { installabilityErrors } = await send('Page.getInstallabilityErrors');
  check(installabilityErrors.length === 0,
    `Chrome can install the site (${installabilityErrors.map((e) => e.errorId).join(', ') || 'no errors'})`);

  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send('Page.reload');
  await sleep(1500);
  const offline = await evaluate(`({
    title: document.title,
    cards: document.querySelectorAll('.ob-grid .ob-card').length,
    controlled: !!navigator.serviceWorker.controller,
  })`);
  check(offline.title === 'old bilibili' && offline.cards === 20 && offline.controlled,
    `the site opens offline from the stored copy (${offline.cards} videos)`);
  const offlineCovers = await coversSettled();
  check(offlineCovers.placeholders === offlineCovers.total,
    `covers that cannot load show the placeholder (${offlineCovers.placeholders}/${offlineCovers.total})`);
  await shot('site-no-covers.png');
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send('Network.setCacheDisabled', { cacheDisabled: false });

  // A phone.
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  });
  await send('Page.reload');
  await sleep(1500);
  const phone = await evaluate(`(() => {
    const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    const title = document.querySelector('.ob-grid .ob-title');
    return {
      viewport: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      topbar: rect('.ob-topbar').height,
      thumb: rect('.ob-grid .ob-thumb').width,
      card: rect('.ob-grid .ob-card').width,
      titleSize: parseFloat(getComputedStyle(title).fontSize),
      button: rect('.ob-btn').height,
      searchSize: parseFloat(getComputedStyle(document.querySelector('.ob-search input')).fontSize),
    };
  })()`);
  check(phone.scrollWidth <= phone.viewport, `the phone page fits the screen (${phone.scrollWidth}px of ${phone.viewport}px)`);
  check(phone.topbar <= 32 && phone.thumb < 120 && phone.card > 300,
    `the phone page is one line of top links, then one column of small thumbnails beside text (top bar ${phone.topbar}px, thumb ${phone.thumb}px, row ${phone.card}px)`);
  check(phone.titleSize >= 15 && phone.button >= 40 && phone.searchSize >= 16,
    `phone text and buttons are big enough to read and tap (title ${phone.titleSize}px, button ${phone.button}px)`);
  const phoneCovers = await coversSettled();
  check(phoneCovers.loaded === phoneCovers.total, `every cover loaded on the phone (${phoneCovers.loaded}/${phoneCovers.total})`);
  await shot('site-phone.png');
  await shot('site-phone-full.png', true);

  check(apiRequests.length === 0, `no Bilibili API was called (${apiRequests.length})`);
} finally {
  server.close();
  await browser.close();
}
finish();
