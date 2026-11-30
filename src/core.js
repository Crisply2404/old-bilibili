// Pure logic for the homepage script: recognising the homepage, picking videos
// from the pool, and the small formatting rules of the page. No DOM or network
// access here, so it can be unit-tested in Node.

function parseUrl(url, base) {
  try {
    return new URL(url, base ?? 'https://www.bilibili.com/');
  } catch {
    return null;
  }
}

// Bilibili serves the homepage at / in mainland China and redirects to a
// language path (/zh-Hans, /zh-Hant, /en) elsewhere.
const HOME_PATH = /^\/(?:index\.html|(?:zh-Hans|zh-Hant|en)\/?)?$/;

/** True on the Bilibili homepage, whichever language path it is served at. */
export function isHomePage(url) {
  const u = parseUrl(url);
  return !!u && u.hostname === 'www.bilibili.com' && HOME_PATH.test(u.pathname);
}

/**
 * The video a Bilibili video page shows, as { bvid } or { aid }; null on any
 * other page. Outside mainland China the video pages, like the homepage, move
 * to a language path (/en/video/…).
 */
export function videoPageOf(url) {
  const u = parseUrl(url);
  if (!u || u.hostname !== 'www.bilibili.com') return null;
  const m = /^\/(?:(?:zh-Hans|zh-Hant|en)\/)?video\/(?:(BV[0-9A-Za-z]{10})|av(\d+))\/?$/i.exec(u.pathname);
  if (!m) return null;
  return m[1] ? { bvid: m[1] } : { aid: Number(m[2]) };
}

/**
 * Hands out pool videos in batches, optionally limited to part of the pool
 * (one section, say).
 *
 * Videos the viewer has not seen yet come first; among those, a higher
 * `score` wins and equal scores are shuffled, so the wildest videos lead but
 * every batch differs. Once everything in the requested part has been seen,
 * that part starts over, still avoiding what this page has already shown
 * until it too runs out. `seen` is the list saved from earlier visits;
 * `onSeen` receives the updated list after each batch so it can be saved.
 */
export function createPicker(pool, { seen = [], random = Math.random, onSeen } = {}) {
  const ids = new Set(pool.map((v) => v.bvid));
  const seenIds = new Set(seen.filter((id) => ids.has(id)));
  const shownThisPage = new Set();
  const rank = (list) =>
    list
      .map((v) => [(v.score ?? 0) + random(), v])
      .sort((a, b) => b[0] - a[0])
      .map(([, v]) => v);

  return {
    next(n, include = () => true) {
      const part = pool.filter(include);
      const batch = [];
      const inBatch = new Set();
      const take = (keep) => {
        for (const v of rank(part.filter((v) => !inBatch.has(v.bvid) && keep(v)))) {
          if (batch.length >= n) break;
          batch.push(v);
          inBatch.add(v.bvid);
        }
      };

      take((v) => !seenIds.has(v.bvid) && !shownThisPage.has(v.bvid));
      if (batch.length < n) {
        for (const v of part) seenIds.delete(v.bvid);
        take((v) => !shownThisPage.has(v.bvid));
      }
      if (batch.length < n) {
        for (const v of part) shownThisPage.delete(v.bvid);
        take(() => true);
      }

      for (const v of batch) {
        seenIds.add(v.bvid);
        shownThisPage.add(v.bvid);
      }
      onSeen?.([...seenIds]);
      return batch;
    },
    /** Counts a video as seen that was opened some other way (a link, say). */
    see(bvid) {
      if (!ids.has(bvid)) return;
      seenIds.add(bvid);
      shownThisPage.add(bvid);
      onSeen?.([...seenIds]);
    },
  };
}

// Bilibili's sections (分区), merged into the few broad ones the old site's
// navigation had. Each lists the section ids the video API reports as `tid`:
// the top-level id and the ids of its subsections.
export const ZONES = [
  { key: 'anime', name: '动画', en: 'Animation',
    tids: [1, 24, 25, 47, 210, 86, 253, 27, 13, 51, 152, 32, 33, 167, 153, 168, 169, 170, 195] },
  { key: 'music', name: '音乐', en: 'Music',
    tids: [3, 28, 31, 30, 59, 193, 29, 130, 243, 244, 194, 267, 129, 20, 154, 156, 198, 199, 200, 255] },
  { key: 'game', name: '游戏', en: 'Game', tids: [4, 17, 171, 172, 65, 173, 121, 136, 19] },
  { key: 'kichiku', name: '鬼畜', en: 'Kichiku', tids: [119, 22, 26, 126, 216, 127] },
  { key: 'film', name: '影视', en: 'Film & TV',
    tids: [181, 182, 183, 85, 184, 256, 177, 37, 178, 179, 180, 23, 147, 145, 146, 83, 11, 185, 187] },
  { key: 'tech', name: '科技', en: 'Technology',
    tids: [36, 201, 124, 228, 207, 208, 209, 229, 122, 39, 96, 98, 188, 95, 230, 231, 232, 233] },
  { key: 'life', name: '生活', en: 'Life',
    tids: [160, 138, 250, 251, 239, 161, 162, 21, 254, 174, 211, 76, 212, 213, 214, 215, 217, 218, 219, 222, 221, 220, 75,
      155, 157, 252, 158, 159, 223, 245, 246, 247, 248, 240, 227, 176, 234, 235, 249, 164, 236, 237, 238] },
  { key: 'ent', name: '娱乐', en: 'Entertainment', tids: [5, 71, 241, 242, 137, 202, 203, 204, 205, 206] },
];
const OTHER = { key: 'other', name: '其他', en: 'Others' };
const ZONE_BY_TID = new Map(ZONES.flatMap((z) => z.tids.map((tid) => [tid, z.key])));

/** The broad section a video belongs to, or 'other' when its section is unknown. */
export function zoneOf(video) {
  return ZONE_BY_TID.get(video.tid) ?? 'other';
}

/**
 * The section tabs: the broad sections with at least `minCount` videos, in
 * the order of ZONES, then one 其他 tab holding everything else. Each tab is
 * { key, name, en, zones } with `zones` the section keys it covers.
 */
export function zoneTabs(pool, minCount = 6) {
  const counts = new Map();
  for (const v of pool) counts.set(zoneOf(v), (counts.get(zoneOf(v)) ?? 0) + 1);
  const tabs = ZONES.filter((z) => (counts.get(z.key) ?? 0) >= minCount)
    .map(({ key, name, en }) => ({ key, name, en, zones: [key] }));
  const rest = [...counts.keys()].filter((key) => !tabs.some((t) => t.key === key));
  if (rest.length) tabs.push({ ...OTHER, zones: rest });
  return tabs;
}

/** True when a video is in a section tab. */
export function inZoneTab(video, tab) {
  return tab.zones.includes(zoneOf(video));
}

// The stretches of years a section can be narrowed to. A video counts by the
// year it was made; a re-upload of unknown age is in none of them.
export const ERAS = [
  { key: 'early', label: '更早', from: 0, to: 2011 },
  { key: '2012-2014', label: '2012–2014', from: 2012, to: 2014 },
  { key: '2015-2017', label: '2015–2017', from: 2015, to: 2017 },
];

/** True when a video was made in the era with this key; any video passes when the key is empty. */
export function inEra(video, key) {
  if (!key) return true;
  const era = ERAS.find((e) => e.key === key);
  return !!era && video.year != null && video.year >= era.from && video.year <= era.to;
}

/**
 * The homepage view a URL hash asks for: { tab, era } for a section tab
 * (#game, #game/2012-2014), { tag } for a tag (#tag=实况), or {} for the home
 * view.
 */
export function viewFromHash(hash, tabs) {
  let h = String(hash ?? '').replace(/^#/, '');
  try {
    h = decodeURIComponent(h);
  } catch {
    // A hand-typed, half-encoded hash: use it as it is.
  }
  if (h.startsWith('tag=') && h.length > 4) return { tag: h.slice(4) };
  const [key, era] = h.split('/');
  const tab = tabs.find((t) => t.key === key);
  if (!tab) return {};
  return { tab, era: ERAS.some((e) => e.key === era) ? era : '' };
}

/** What 连播 plays from a homepage view: its name, and which videos are in it. */
export function channelFor({ tab, era, tag } = {}) {
  return {
    name: tab ? `${tab.name}${era ? ` ${ERAS.find((e) => e.key === era).label}` : ''}` : tag ? `带「${tag}」的视频` : '全部老视频',
    include: tab ? (v) => inZoneTab(v, tab) && inEra(v, era) : tag ? (v) => hasTag(v, tag) : () => true,
  };
}

/** The videos uploaded first. */
export function earliest(pool, n) {
  return [...pool].sort((a, b) => a.pubdate - b.pubdate).slice(0, n);
}

/** The most played videos. */
export function topByViews(pool, n) {
  return [...pool].sort((a, b) => (b.stat?.view ?? 0) - (a.stat?.view ?? 0)).slice(0, n);
}

/** The uploader's other videos, most played first. */
export function byUploader(pool, video, n) {
  return topByViews(pool.filter((v) => v.owner.mid === video.owner.mid && v.bvid !== video.bvid), n);
}

/** Other videos from the same broad section, made the same year, most played first. */
export function sameZoneAndYear(pool, video, n) {
  const zone = zoneOf(video);
  return topByViews(pool.filter((v) => v.bvid !== video.bvid && v.year === video.year && zoneOf(v) === zone), n);
}

/** Uploaders with the most videos in the pool. */
export function topUploaders(pool, n) {
  const byMid = new Map();
  for (const v of pool) {
    const up = byMid.get(v.owner.mid) ?? { mid: v.owner.mid, name: v.owner.name, count: 0 };
    up.count++;
    byMid.set(v.owner.mid, up);
  }
  return [...byMid.values()].sort((a, b) => b.count - a.count).slice(0, n);
}

/** 1234 → "1234", 12345 → "1.2万", 12345678 → "1234.6万". */
export function formatCount(n) {
  if (!n) return '0';
  return n < 10000 ? String(n) : `${(n / 10000).toFixed(1).replace(/\.0$/, '')}万`;
}

/** 3215 → "53:35", 4000 → "1:06:40". */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const pad = (x) => String(x).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/**
 * The date shown under a video: the upload date, or for an old video that
 * reached Bilibili years later, the year it was made.
 */
export function dateLabel(video, timeZone = 'Asia/Shanghai') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(video.pubdate * 1000));
  const get = (type) => parts.find((p) => p.type === type).value;
  const uploaded = Number(get('year'));
  if (video.year && video.year < uploaded) return `${video.year}年`;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Where the notice bar starts: the old notice (dated 'YYYY-MM-DD') whose
 * month and day come closest to today's, counting round the end of the year,
 * so the bar opens on what Bilibili announced around this time of year.
 */
export function noticeStart(notices, now, timeZone = 'Asia/Shanghai') {
  const { month, day } = dateParts(now, timeZone);
  const dayOfYear = (m, d) => Date.UTC(2001, m - 1, d) / 86400000;
  const today = dayOfYear(month, day);
  let best = 0;
  let bestGap = Infinity;
  notices.forEach((n, i) => {
    const [, m, d] = n.date.split('-').map(Number);
    const apart = Math.abs(dayOfYear(m, d) - today);
    const gap = Math.min(apart, 365 - apart);
    if (gap < bestGap) {
      best = i;
      bestGap = gap;
    }
  });
  return best;
}

/** Escape text for use inside HTML. */
export function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** A Bilibili cover URL resized by Bilibili's image service, falling back to the original. */
export function coverUrl(cover, width, height) {
  if (!/^https:\/\/i\d\.hdslb\.com\//.test(cover ?? '')) return cover;
  return `${cover}@${width}w_${height}h_1c.webp`;
}

/** Year, month and day of a moment in a time zone. */
function dateParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

const SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
export const SEASON_NAMES = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };

/** The season of a date: spring is March to May, and so on. */
export function seasonOf(date, timeZone = 'Asia/Shanghai') {
  return SEASONS[dateParts(date, timeZone).month - 1];
}

/** "Old" means made before this year. */
export const OLD_BEFORE = 2018;

/**
 * Up to `n` videos uploaded to the old site (before OLD_BEFORE) around this
 * day of the year,
 * closest day first. Looks three days either side, and widens the window
 * (a week, half a month, a month) while it has fewer than `n`.
 * Returns [{ video, yearsAgo, days }], `days` being how far the upload day
 * is from today's date.
 */
export function onThisDay(pool, now, n, timeZone = 'Asia/Shanghai') {
  const today = dateParts(now, timeZone);
  // Day of the year in a non-leap year, so 29 February counts as 1 March.
  const dayOfYear = (p) => Math.round((Date.UTC(2001, p.month - 1, p.day) - Date.UTC(2001, 0, 1)) / 86400000);
  const todayIndex = dayOfYear(today);
  const candidates = [];
  for (const video of pool) {
    const uploaded = new Date(video.pubdate * 1000);
    const uploadDay = dateParts(uploaded, timeZone);
    const yearsAgo = Math.round((now - uploaded) / (365.2425 * 86400000));
    // Only days on the old site count: a video uploaded in 2018 or later is
    // a re-upload, and its upload day says nothing about back then.
    if (yearsAgo < 1 || uploadDay.year >= OLD_BEFORE) continue;
    const apart = Math.abs(dayOfYear(uploadDay) - todayIndex);
    candidates.push({ video, yearsAgo, days: Math.min(apart, 365 - apart) });
  }
  candidates.sort((a, b) => a.days - b.days || (b.video.score ?? 0) - (a.video.score ?? 0) || b.yearsAgo - a.yearsAgo);
  for (const window of [3, 7, 15]) {
    const within = candidates.filter((c) => c.days <= window);
    if (within.length >= n) return within.slice(0, n);
  }
  return candidates.filter((c) => c.days <= 30).slice(0, n);
}

/**
 * The words people put in 【】 or [] in titles back then (【实况】,
 * 【搬运】, an uploader's series name), the `n` most common ones that appear
 * in at least `minCount` titles. "逆风笑丨抽风" counts as both words.
 */
export function titleTags(pool, n, minCount = 2) {
  const counts = new Map();
  for (const v of pool) {
    const words = new Set();
    for (const [, a, b] of v.title.matchAll(/【([^】]{1,20})】|\[([^\]]{1,20})\]/g)) {
      for (const part of (a ?? b).split(/[丨|｜/／·・&＆]/)) {
        const word = part.trim();
        // Episode counts and part numbers (52集全, 第二弹, P3) are not tags.
        if (word && word.length <= 8 && !/^[\d\s.:-]+$|\d\s*[集话話期弹P]|^第/i.test(word)) words.add(word);
      }
    }
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
    .slice(0, n)
    .map(([word, count]) => ({ word, count }));
}

/** True when a video's title has the word, which is how a tag picks its videos. */
export function hasTag(video, word) {
  return video.title.includes(word);
}

/**
 * The videos for the 强力推荐 slides, chosen by how viewers took to them
 * rather than by anyone's taste. The candidates are videos with at least
 * `minViews` plays, leaving out the `skip` most played (排行 already shows
 * them); the ones with the most danmaku for their plays make a shortlist four
 * times as long as needed. The shortlist is shuffled by the date, so the
 * slides change every day and stay the same within one. The picks come from
 * different uploaders and different sections: when the shortlist runs out of
 * sections, the next best videos of the missing ones step in, and only then
 * does a section repeat.
 */
export function featured(pool, n, { now = new Date(), skip = 10, minViews = 50000, timeZone = 'Asia/Shanghai' } = {}) {
  const top = new Set(topByViews(pool, skip).map((v) => v.bvid));
  let candidates = pool.filter((v) => !top.has(v.bvid) && (v.stat?.view ?? 0) >= minViews);
  if (candidates.length < n) candidates = pool.filter((v) => !top.has(v.bvid));
  if (candidates.length < n) candidates = [...pool];
  const rate = (v) => (v.stat?.danmaku ?? 0) / Math.max(1, v.stat?.view ?? 0);
  const ranked = candidates.sort((a, b) => rate(b) - rate(a));

  const { year, month, day } = dateParts(now, timeZone);
  const random = seededRandom(`${year}-${month}-${day}`);
  const shortlist = ranked.slice(0, n * 4).map((v) => [random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
  const order = [...shortlist, ...ranked.slice(n * 4)];

  const picks = [];
  const take = (ok) => {
    for (const v of order) {
      if (picks.length >= n) return;
      if (!picks.includes(v) && ok(v)) picks.push(v);
    }
  };
  const newUploader = (v) => !picks.some((p) => p.owner.mid === v.owner.mid);
  take((v) => newUploader(v) && !picks.some((p) => zoneOf(p) === zoneOf(v)));
  take((v) => newUploader(v) && shortlist.includes(v));
  take(newUploader);
  take(() => true);
  return picks;
}

/** A repeatable random sequence for a text seed (mulberry32 over a string hash). */
function seededRandom(seed) {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Bilibili's official player for other sites, playing a video by itself
 * (with sound where the browser allows it), with the danmaku on.
 */
export function playerUrl(bvid) {
  return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&page=1&autoplay=1&danmaku=1&high_quality=1`;
}

// The video playing on the website is in the URL as #video/BV….
const PLAY_HASH = /^#?video\/(BV[0-9A-Za-z]{10})$/;

/** The video a URL hash plays, or null. */
export function playingIn(hash) {
  return PLAY_HASH.exec(hash ?? '')?.[1] ?? null;
}

/**
 * Bilibili's homepage around the year a video was made, in the Wayback
 * Machine: bilibili.us at the end of 2010 (the earliest the archive has),
 * bilibili.tv in 2011–2013 and bilibili.com after, each in June.
 */
export function homepageThen(year) {
  const y = Math.min(Math.max(year ?? 2010, 2010), OLD_BEFORE - 1);
  const host = y <= 2010 ? 'bilibili.us' : y <= 2013 ? 'www.bilibili.tv' : 'www.bilibili.com';
  return { year: y, url: `https://web.archive.org/web/${y <= 2010 ? '20101201' : `${y}0601`}000000/http://${host}/` };
}

/** One video at random, for 手气不错. */
export function pickRandom(pool, random = Math.random) {
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

/** How many videos the pool holds and the earliest year one was made. */
export function poolStats(pool, timeZone = 'Asia/Shanghai') {
  let firstYear = Infinity;
  for (const v of pool) {
    firstYear = Math.min(firstYear, v.year ?? dateParts(new Date(v.pubdate * 1000), timeZone).year);
  }
  return { count: pool.length, firstYear: Number.isFinite(firstYear) ? firstYear : null };
}
