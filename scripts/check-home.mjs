// End-to-end check of the built userscript against the live Bilibili homepage.
//
// Opens the homepage in a throwaway headless Chrome profile (logged out, no
// existing cookies), injects the userscript the way a manager does at
// document-start, and checks that the old-bilibili page replaced Bilibili's:
// every video comes from the pool, no Bilibili API is called, "换一批" and the
// section tabs work, and "新版首页" shows today's homepage once.
//
// Usage: node scripts/check-home.mjs [--script dist/old-bilibili.user.js]
//          [--pool pool/local/pool.json] [--shots <dir>] [--width 1920]
// Set CHROME to the browser binary if it is not at the macOS default path.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { launch, checker, watchdog, sleep } from './lib/chrome.mjs';
import { zoneTabs, inZoneTab } from '../src/core.js';

const { values } = parseArgs({
  options: {
    script: { type: 'string', default: 'dist/old-bilibili.user.js' },
    pool: { type: 'string', default: 'pool/local/pool.json' },
    shots: { type: 'string' },
    width: { type: 'string', default: '1920' },
  },
});

const WIDTH = Number(values.width);
const userscript = readFileSync(values.script, 'utf8');
const pool = JSON.parse(readFileSync(values.pool, 'utf8'));
const poolIds = new Set(pool.map((v) => v.bvid));
const { check, finish } = checker();

const browser = await launch({ width: WIDTH, height: 1080 });
// A page that never paints makes screenshots wait forever; give up instead.
watchdog(120000, browser.close);
try {
  const { send, evaluate, on } = browser;
  const apiRequests = [];
  on('Network.requestWillBeSent', ({ request }) => {
    if (/^(api|data)\.bilibili\.com$/.test(new URL(request.url).hostname)) apiRequests.push(request.url);
  });
  const shot = async (name) => {
    if (!values.shots) return;
    mkdirSync(values.shots, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(values.shots, name), Buffer.from(data, 'base64'));
  };
  const cards = () => evaluate(`[...document.querySelectorAll('.ob-grid .ob-card')].map((c) => ({
    bvid: c.dataset.bvid, year: c.dataset.year, zone: c.dataset.zone,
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
    rank: document.querySelectorAll('#ob-rank li').length,
    parts: ['.ob-season', '.ob-notice-text', '.ob-slide', '.ob-today-list', '.ob-tag', '.ob-lucky', '.ob-jump', '.ob-tv', '.ob-zone', '.ob-footer-cols']
      .filter((sel) => !document.querySelector(sel)),
    tabs: [...document.querySelectorAll('.ob-nav a[data-zone]')].map((a) => a.dataset.zone),
  })`);
  console.log(`page: ${page.url}`);
  const matches = [...userscript.matchAll(/^\/\/ @match\s+(\S+)/gm)].map(
    ([, glob]) => new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`),
  );
  check(matches.some((re) => re.test(page.url)), `the script's @match lines cover the page the homepage ended up at`);
  check(page.title === 'old bilibili' && page.ours && !page.theirs, 'the old-bilibili page replaced Bilibili\'s homepage');
  check(page.rank === 10, `the ranking lists 10 videos (${page.rank})`);
  check(page.parts.length === 0, `the season, notice, slides, 那年今日, tags, 手气不错, side links, section blocks, TV and footer are all there${page.parts.length ? ` (missing ${page.parts.join(' ')})` : ''}`);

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

  const tab = zoneTabs(pool).find((t) => t.key === page.tabs[0]);
  await evaluate(`location.hash = '#${tab.key}'`);
  await sleep(300);
  const zoneCards = await cards();
  const onTab = await evaluate(`document.querySelector('.ob-nav a.ob-on')?.dataset.zone`);
  const expected = pool.filter((v) => inZoneTab(v, tab)).length;
  check(zoneCards.length === Math.min(20, expected) && zoneCards.every((c) => tab.zones.includes(c.zone)) && onTab === tab.key,
    `the ${tab.name} tab shows only ${tab.name} videos (${zoneCards.length} of ${expected})`);
  await shot('home-zone.png');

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
} finally {
  await browser.close();
}
finish();
