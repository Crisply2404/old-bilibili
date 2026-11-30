// End-to-end check of the built website.
//
// Serves dist/site/ under /old-bilibili/ (the way a GitHub project page
// would) and opens it in a throwaway headless Chrome, first at desktop size
// and then as a phone. Checks that every video comes from the pool and links
// to Bilibili, that covers load without sending a Referer, that no Bilibili
// API is called, that "换一批", the section tabs and the year choices work,
// that the site can be installed and opens offline, and that the phone layout
// fits the screen. Also checks the parts around the grid: the season, the
// notice bar, the 强力推荐 slides, 那年今日, the tags, 手气不错, the section
// blocks, the side links and the TV in the corner; and the play page: a
// video plays on the site in Bilibili's own player, back returns to the
// homepage as it was, 连播 moves on by itself, 看不了 leaves a video out, and
// the play page fits a phone. (Bilibili's player calls Bilibili's APIs from
// its own frame; the page itself must not.)
//
// Usage: node scripts/check-site.mjs [--site dist/site] [--pool pool/local/pool.json] [--shots <dir>]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launch, checker, watchdog, sleep } from './lib/chrome.mjs';
import {
  seasonOf, zoneTabs, inZoneTab, inEra, onThisDay, titleTags, hasTag, featured, topByViews, earliest,
  playerUrl, playingIn, sameZoneAndYear, noticeStart,
} from '../src/core.js';
import { NOTICES } from '../src/words.js';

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
watchdog(240000, async () => {
  server.close();
  await browser.close();
});
try {
  const { send, evaluate, on } = browser;
  const apiRequests = [];
  const coverRequests = [];
  let mainFrame = null;
  on('Network.requestWillBeSent', ({ request, frameId }) => {
    // Requests from Bilibili's player, in its own frame, are its business.
    if (mainFrame && frameId !== mainFrame) return;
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
    bvid: c.dataset.bvid, year: c.dataset.year, zone: c.dataset.zone,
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
  mainFrame = (await send('Page.getFrameTree')).frameTree.frame.id;
  const page = await evaluate(`({
    title: document.title,
    rank: document.querySelectorAll('#ob-rank li').length,
    tabs: [...document.querySelectorAll('.ob-nav a[data-zone]')].map((a) => a.dataset.zone),
    bubbles: document.querySelectorAll('.ob-nav em').length,
    footer: document.querySelector('.ob-footer')?.textContent ?? '',
    takedown: !!document.querySelector('.ob-footer a[href$="/issues/new"]'),
    width: document.querySelector('.ob-main').getBoundingClientRect().width,
    notice: document.querySelector('.ob-notice-text').textContent.trim(),
    noticeLink: document.querySelector('.ob-notice-text a')?.href,
  })`);
  check(page.title === 'old bilibili' && page.width === 980, `the desktop page draws at 980px (${page.width})`);
  // 公告栏每 6 秒换一条，所以趁页面刚打开时看它从哪一条开始
  const firstNotice = NOTICES[noticeStart(NOTICES, new Date())];
  check(page.notice === `[${firstNotice.date}]${firstNotice.text}` && page.noticeLink === firstNotice.url
    && firstNotice.url.startsWith('https://web.archive.org/web/'),
  `the notice bar opens on Bilibili's old notice closest to today, linked to its archive (${page.notice})`);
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

  const tabs = zoneTabs(pool);
  check(JSON.stringify(page.tabs) === JSON.stringify(tabs.map((t) => t.key)) && page.bubbles === 0,
    `the nav has one tab per section and no count bubbles (${page.tabs.join(', ')})`);
  const tab = tabs.reduce((a, b) => (pool.filter((v) => inZoneTab(v, b)).length > pool.filter((v) => inZoneTab(v, a)).length ? b : a));
  const inTab = pool.filter((v) => inZoneTab(v, tab));
  await evaluate(`location.hash = '#${tab.key}'`);
  await sleep(300);
  const zoneCards = await cards();
  const zoneTitle = await evaluate(`document.querySelector('.ob-view-name').textContent`);
  check(zoneTitle === tab.name && zoneCards.length === Math.min(20, inTab.length) && zoneCards.every((c) => tab.zones.includes(c.zone)),
    `the ${tab.name} tab shows only ${tab.name} videos (${zoneCards.length} of ${inTab.length})`);
  await evaluate(`document.querySelector('.ob-recommend .ob-eras [data-era="2012-2014"]').click()`);
  await sleep(300);
  const eraCards = await cards();
  const inEraTab = inTab.filter((v) => inEra(v, '2012-2014'));
  check(await evaluate('location.hash') === `#${tab.key}/2012-2014` && eraCards.length === Math.min(20, inEraTab.length)
    && eraCards.every((c) => tab.zones.includes(c.zone) && c.year >= 2012 && c.year <= 2014),
  `choosing 2012–2014 there narrows it to those years (${eraCards.length} of ${inEraTab.length})`);
  await evaluate(`location.hash = ''`);
  await sleep(300);

  // The parts around the grid.
  const around = await evaluate(`({
    season: document.querySelector('.ob-header').dataset.season,
    poolCount: Number(document.querySelector('.ob-notice-stats b').textContent),
    slides: [...document.querySelectorAll('.ob-slide')].map((a) => a.dataset.bvid),
    shownSlides: document.querySelectorAll('.ob-slide.ob-on').length,
    today: [...document.querySelectorAll('.ob-today-list .ob-card')].map((li) => li.dataset.bvid),
    tags: [...document.querySelectorAll('.ob-tag')].map((a) => decodeURIComponent(a.getAttribute('href').slice(5))),
    grid: [...document.querySelectorAll('.ob-grid .ob-card')].map((li) => li.dataset.bvid),
  })`);
  check(around.season === seasonOf(new Date()), `the header shows this season (${around.season})`);
  check(around.poolCount === pool.length, `the notice bar shows the pool size (${around.poolCount})`);
  const picks = featured(pool, 5);
  const slideOwners = new Set(picks.map((v) => v.owner.mid));
  check(JSON.stringify(around.slides) === JSON.stringify(picks.map((v) => v.bvid)) && around.shownSlides === 1
    && slideOwners.size === picks.length,
  `强力推荐 shows today's ${around.slides.length} picks by danmaku, from ${slideOwners.size} uploaders, one at a time`);
  check(!around.grid.some((id) => around.slides.includes(id)), 'the home grid leaves out the videos in the slides');
  await evaluate(`document.querySelector('.ob-slide-nums button[data-slide="2"]').click()`);
  const slideNow = await evaluate(`document.querySelector('.ob-slide.ob-on').dataset.bvid`);
  check(slideNow === around.slides[2], 'clicking a slide number shows that slide');
  const expectedToday = onThisDay(pool, new Date(), 4).map((x) => x.video.bvid);
  check(JSON.stringify(around.today) === JSON.stringify(expectedToday), `那年今日 lists the old uploads closest to today (${around.today.length})`);
  check(JSON.stringify(around.tags) === JSON.stringify(titleTags(pool, 20).map((t) => t.word)), `the tag list comes from the titles (${around.tags.length} tags)`);
  if (around.tags.length) {
    const word = around.tags[0];
    await evaluate(`document.querySelector('.ob-tag').click()`);
    await sleep(300);
    const tagView = await evaluate(`({
      name: document.querySelector('.ob-view-name').textContent,
      ids: [...document.querySelectorAll('.ob-grid .ob-card')].map((li) => li.dataset.bvid),
    })`);
    const matching = pool.filter((v) => hasTag(v, word)).length;
    check(tagView.name === `带「${word}」的视频` && tagView.ids.length === Math.min(20, matching)
      && tagView.ids.every((id) => hasTag(pool.find((v) => v.bvid === id), word)),
    `clicking the tag 「${word}」 shows only videos with it in the title (${tagView.ids.length})`);
    await evaluate(`location.hash = ''`);
    await sleep(300);
  }
  await evaluate(`document.querySelector('.ob-lucky').click(); 0`);
  await sleep(300);
  const lucky = playingIn(await evaluate('location.hash'));
  check(poolIds.has(lucky), `手气不错 plays a video from the pool (${lucky})`);
  await evaluate(`location.hash = ''`);
  await sleep(300);

  // The play page.
  const before = (await cards()).map((c) => c.bvid);
  const clicked = pool.find((v) => v.bvid === before[2]);
  await evaluate(`document.querySelectorAll('.ob-grid .ob-card a.ob-title')[2].click(); 0`);
  await sleep(1500);
  const played = await evaluate(`({
    hash: location.hash,
    title: document.title,
    src: document.querySelector('.ob-player iframe')?.src,
    homeHidden: getComputedStyle(document.querySelector('.ob-main')).display === 'none',
    out: document.querySelector('.ob-play-links a[data-out]')?.href,
    more: [...document.querySelectorAll('.ob-play-more .ob-card')].map((c) => c.dataset.bvid),
  })`);
  check(played.hash === `#video/${clicked.bvid}` && played.src === playerUrl(clicked.bvid) && played.homeHidden
    && played.title === `${clicked.title} - old bilibili` && played.out === `https://www.bilibili.com/video/${clicked.bvid}`,
  `clicking a video plays it on the site in Bilibili's own player, with a link out to Bilibili (${played.hash})`);
  check(JSON.stringify(played.more) === JSON.stringify(sameZoneAndYear(pool, clicked, 10).map((v) => v.bvid)),
    `under the player are that year's videos from the same section (${played.more.length})`);
  await evaluate('history.back()');
  await sleep(500);
  const back = await evaluate(`({
    home: getComputedStyle(document.querySelector('.ob-main')).display !== 'none',
    player: !!document.querySelector('.ob-player'),
    title: document.title,
  })`);
  check(back.home && !back.player && back.title === 'old bilibili'
    && JSON.stringify((await cards()).map((c) => c.bvid)) === JSON.stringify(before), 'back returns to the homepage as it was');

  // 连播, on the shortest video in one part: it says what is next and moves on by itself.
  const short = [...pool].filter((v) => !(v.parts > 1)).sort((a, b) => a.duration - b.duration)[0];
  await evaluate(`location.hash = 'video/${short.bvid}'; 0`);
  await sleep(500);
  await evaluate(`(() => {
    const box = document.querySelector('[data-action="autoplay"]');
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  })(); 0`);
  let following = null;
  let warned = false;
  for (const end = Date.now() + (short.duration + 30) * 1000; Date.now() < end;) {
    await sleep(500);
    const now = await evaluate(`({ hash: location.hash, countdown: document.querySelector('.ob-countdown')?.hidden === false })`);
    warned ||= now.countdown;
    if (now.hash !== `#video/${short.bvid}`) {
      following = playingIn(now.hash);
      break;
    }
  }
  check(warned && poolIds.has(following), `连播 says what comes next and moves on once a video has run (${short.duration}s, then ${following})`);
  await evaluate(`localStorage.removeItem('old-bilibili:autoplay'); 0`);

  // 连播 from a section block plays that section.
  await evaluate(`location.hash = ''`);
  await sleep(300);
  const firstTab = tabs[0];
  await evaluate(`document.querySelector('.ob-zone[data-zone="${firstTab.key}"] [data-action="channel"]').click(); 0`);
  await sleep(800);
  const channel = await evaluate(`({
    hash: location.hash,
    name: document.querySelector('.ob-channel-name')?.textContent,
    on: document.querySelector('[data-action="autoplay"]')?.checked,
  })`);
  const channelVideo = pool.find((v) => v.bvid === playingIn(channel.hash));
  check(channelVideo && inZoneTab(channelVideo, firstTab) && channel.name === `频道：${firstTab.name}` && channel.on,
    `a section's 连播 plays that section, one after another (${channel.name})`);

  // 看不了: the video is left out from then on.
  await evaluate(`document.querySelector('[data-action="broken"]').click(); 0`);
  await sleep(500);
  const afterBroken = await evaluate(`({ hash: location.hash, hidden: JSON.parse(localStorage.getItem('old-bilibili:hidden') ?? '[]') })`);
  await evaluate(`location.hash = ''; location.reload(); 0`);
  await sleep(1500);
  const counted = await evaluate(`Number(document.querySelector('.ob-notice-stats b').textContent)`);
  check(afterBroken.hidden.includes(channelVideo?.bvid) && playingIn(afterBroken.hash) !== channelVideo?.bvid && counted === pool.length - 1,
    `看不了 moves on and leaves the video out from then on (${counted} of ${pool.length})`);
  await evaluate(`localStorage.removeItem('old-bilibili:hidden'); location.reload(); 0`);
  await sleep(1500);
  // The section blocks under the grid.
  const blocks = await evaluate(`[...document.querySelectorAll('.ob-zone')].map((b) => ({
    zone: b.dataset.zone,
    cards: [...b.querySelectorAll('.ob-zone-grid .ob-card')].map((c) => c.dataset.zone),
    list: [...b.querySelectorAll('.ob-zone-list li')].map((li) => li.dataset.bvid),
  }))`);
  check(blocks.length === tabs.length && blocks.every((b, i) => {
    const t = tabs[i];
    const part = pool.filter((v) => inZoneTab(v, t));
    return b.zone === t.key && b.cards.length === Math.min(8, part.length) && b.cards.every((z) => t.zones.includes(z))
      && JSON.stringify(b.list) === JSON.stringify(topByViews(part, 10).map((v) => v.bvid));
  }), `each section has a block of its own videos and its most played list (${blocks.map((b) => `${b.zone} ${b.cards.length}`).join(', ')})`);
  const blockSel = `#ob-zone-${tab.key}`;
  await evaluate(`document.querySelector('${blockSel} [data-order="earliest"]').click()`);
  const earliestList = await evaluate(`[...document.querySelectorAll('${blockSel} .ob-zone-list li')].map((li) => li.dataset.bvid)`);
  check(JSON.stringify(earliestList) === JSON.stringify(earliest(inTab, 10).map((v) => v.bvid)),
    `最早投稿 switches the ${tab.name} list to its earliest uploads`);
  await evaluate(`document.querySelector('${blockSel} .ob-eras [data-era="early"]').click()`);
  const earlyBlock = await evaluate(`({
    years: [...document.querySelectorAll('${blockSel} .ob-zone-grid .ob-card')].map((c) => Number(c.dataset.year)),
    list: [...document.querySelectorAll('${blockSel} .ob-zone-list li')].map((li) => li.dataset.bvid),
  })`);
  const earlyPart = inTab.filter((v) => inEra(v, 'early'));
  check(earlyBlock.years.length === Math.min(8, earlyPart.length) && earlyBlock.years.every((y) => y <= 2011)
    && JSON.stringify(earlyBlock.list) === JSON.stringify(earliest(earlyPart, 10).map((v) => v.bvid)),
  `更早 narrows the ${tab.name} block to videos made by 2011 (${earlyBlock.years.length})`);
  await shot('site-zones.png');

  const firstBlock = `ob-zone-${tabs[0].key}`;
  await evaluate(`document.querySelector('.ob-jump [data-jump="${firstBlock}"]').click()`);
  await sleep(400);
  const jumped = await evaluate(`({
    top: Math.round(document.querySelector('#${firstBlock}').getBoundingClientRect().top),
    on: document.querySelector('.ob-jump a.ob-on')?.dataset.jump,
    // A block near the end of the page stops short of the top once the page runs out.
    atEnd: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight,
  })`);
  check((Math.abs(jumped.top) <= 2 || jumped.atEnd) && jumped.on === firstBlock, `the side links jump to a section and light it up (${jumped.top}px, ${jumped.on})`);
  await evaluate(`document.querySelector('.ob-tv').click()`);
  await sleep(300);
  check(await evaluate('scrollY') === 0, 'the TV in the corner goes back to the top');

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
      jumpRow: rect('.ob-jump').width > 300 && getComputedStyle(document.querySelector('.ob-jump')).position === 'static',
      tvShown: getComputedStyle(document.querySelector('.ob-tv')).display !== 'none',
      slidesWidth: rect('.ob-slides').width,
      zoneCards: [...document.querySelectorAll('.ob-zone')].map((b) =>
        [...b.querySelectorAll('.ob-zone-grid .ob-card')].filter((c) => c.getBoundingClientRect().height > 0).length),
      zoneSide: getComputedStyle(document.querySelector('.ob-zone-side')).display,
    };
  })()`);
  check(phone.scrollWidth <= phone.viewport, `the phone page fits the screen (${phone.scrollWidth}px of ${phone.viewport}px)`);
  check(phone.topbar <= 32 && phone.thumb < 120 && phone.card > 300,
    `the phone page is one line of top links, then one column of small thumbnails beside text (top bar ${phone.topbar}px, thumb ${phone.thumb}px, row ${phone.card}px)`);
  check(phone.jumpRow && !phone.tvShown && phone.slidesWidth <= phone.viewport,
    `on the phone the side links become a row of text links, the TV stays away, and the slides fit (${phone.slidesWidth}px)`);
  check(phone.zoneCards.every((n) => n <= 4) && phone.zoneSide === 'none',
    `on the phone each section shows at most 4 videos and no side list (${phone.zoneCards.join(', ')})`);
  check(phone.titleSize >= 15 && phone.button >= 40 && phone.searchSize >= 16,
    `phone text and buttons are big enough to read and tap (title ${phone.titleSize}px, button ${phone.button}px)`);
  const phoneCovers = await coversSettled();
  check(phoneCovers.loaded === phoneCovers.total, `every cover loaded on the phone (${phoneCovers.loaded}/${phoneCovers.total})`);
  await shot('site-phone.png');
  await shot('site-phone-full.png', true);

  await evaluate(`location.hash = 'video/${pool[0].bvid}'; 0`);
  await sleep(1000);
  const phonePlay = await evaluate(`(() => {
    const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
    const { width, height } = rect('.ob-player');
    return {
      scrollWidth: document.documentElement.scrollWidth,
      player: { width, height },
      bar: rect('.ob-play-bar').top,
      side: rect('.ob-play-side').top,
      button: rect('.ob-play-bar .ob-btn').height,
    };
  })()`);
  check(phonePlay.scrollWidth <= phone.viewport && Math.abs(phonePlay.player.width - phone.viewport) <= 1
    && Math.abs(phonePlay.player.height - (phonePlay.player.width * 9) / 16) <= 2 && phonePlay.bar < phonePlay.side && phonePlay.button >= 36,
  `on the phone the player fills the width at 16:9 with the buttons right under it (${Math.round(phonePlay.player.width)}×${Math.round(phonePlay.player.height)})`);
  await shot('site-phone-play.png');
  const loginLink = () => evaluate(`!!document.querySelector('.ob-play-links [data-action="login"]')`);
  const onSite = await loginLink();
  await send('Emulation.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 OldBilibiliApp/1',
  });
  await send('Page.reload');
  await sleep(1500);
  check(!onSite && await loginLink(), 'in the Android app the play page offers 登录 B 站 for 720P; on the site it does not');

  check(apiRequests.length === 0, `the page itself called no Bilibili API (${apiRequests.length})`);
} finally {
  server.close();
  await browser.close();
}
finish();
