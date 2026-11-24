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
 * Hands out pool videos in batches, optionally limited to part of the pool
 * (one year, say).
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
  };
}

/** Years that have videos, oldest first, with how many each has. */
export function yearsOf(pool) {
  const counts = new Map();
  for (const v of pool) if (v.year) counts.set(v.year, (counts.get(v.year) ?? 0) + 1);
  return [...counts].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count }));
}

/**
 * The year tabs: one per year, except that years before the first one with
 * at least `minCount` videos share a single "更早" tab.
 */
export function yearTabs(pool, minCount = 4) {
  const years = yearsOf(pool);
  const tab = (key, label, list) => ({ key, label, years: list.map((y) => y.year) });
  const firstFull = years.findIndex((y) => y.count >= minCount);
  if (firstFull <= 0) return years.map((y) => tab(String(y.year), String(y.year), [y]));
  return [
    tab('early', '更早', years.slice(0, firstFull)),
    ...years.slice(firstFull).map((y) => tab(String(y.year), String(y.year), [y])),
  ];
}

/** The most played videos. */
export function topByViews(pool, n) {
  return [...pool].sort((a, b) => (b.stat?.view ?? 0) - (a.stat?.view ?? 0)).slice(0, n);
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

/** Escape text for use inside HTML. */
export function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** A Bilibili cover URL resized by Bilibili's image service, falling back to the original. */
export function coverUrl(cover, width, height) {
  if (!/^https:\/\/i\d\.hdslb\.com\//.test(cover ?? '')) return cover;
  return `${cover}@${width}w_${height}h_1c.webp`;
}
