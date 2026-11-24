import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isHomePage, createPicker, yearsOf, yearTabs, topByViews, topUploaders,
  formatCount, formatDuration, dateLabel, escapeHtml, coverUrl,
} from '../src/core.js';

let nextAid = 1;
const video = (bvid, { score = 0, year = 2011, view = 100, mid = 1, pubdate = 1316217600 } = {}) => ({
  bvid,
  aid: nextAid++,
  cid: 7,
  title: `title ${bvid}`,
  cover: `https://i0.hdslb.com/bfs/archive/${bvid}.jpg`,
  duration: 60,
  pubdate,
  year,
  owner: { mid, name: `up${mid}` },
  stat: { view, danmaku: 5 },
  score,
});
const ids = (list) => list.map((v) => v.bvid);
const many = (n, prefix, opts) => Array.from({ length: n }, (_, i) => video(`${prefix}${i}`, opts));

// A deterministic stand-in for Math.random.
const seq = (...xs) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

test('recognises the homepage at each path it is served from', () => {
  for (const url of [
    'https://www.bilibili.com/',
    'https://www.bilibili.com/?spm_id_from=333.1007',
    'https://www.bilibili.com/index.html',
    'https://www.bilibili.com/zh-Hans',
    'https://www.bilibili.com/zh-Hans/',
    'https://www.bilibili.com/zh-Hant?x=1',
    'https://www.bilibili.com/en/',
  ]) assert.ok(isHomePage(url), url);
  for (const url of [
    'https://www.bilibili.com/video/BV1gx411w77y',
    'https://www.bilibili.com/zh-Hans/video/BV1gx411w77y',
    'https://www.bilibili.com/en/video/BV1gx411w77y',
    'https://www.bilibili.com/zh-Hansel',
    'https://space.bilibili.com/',
    'https://www.bilibili.com.evil.example/',
    'not a url',
  ]) assert.equal(isHomePage(url), false, url);
});

test('higher scores come first, equal scores in random order', () => {
  const pool = [video('low1'), video('high', { score: 2 }), video('mid', { score: 1 }), video('low2')];
  const picker = createPicker(pool, { random: seq(0.1, 0.2, 0.3, 0.9) });
  assert.deepEqual(ids(picker.next(4)), ['high', 'mid', 'low2', 'low1']);
});

test('no repeats within a page until the whole pool has been shown', () => {
  const picker = createPicker(many(30, 'v'));
  const shown = [...picker.next(12), ...picker.next(12), ...picker.next(6)];
  assert.equal(new Set(ids(shown)).size, 30);
  const again = picker.next(12);
  assert.equal(again.length, 12);
  assert.equal(new Set(ids(again)).size, 12);
});

test('a batch never holds the same video twice, even across a wrap-around', () => {
  const picker = createPicker(many(5, 'v'));
  picker.next(3);
  const batch = picker.next(4);
  assert.equal(batch.length, 4);
  assert.equal(new Set(ids(batch)).size, 4);
});

test('asking for more than the pool holds returns the whole pool once', () => {
  assert.deepEqual(ids(createPicker([video('a'), video('b')]).next(20)).sort(), ['a', 'b']);
});

test('videos seen on an earlier visit wait until the rest have been shown', () => {
  const pool = [video('seen', { score: 2 }), video('new1'), video('new2')];
  const saved = [];
  const picker = createPicker(pool, { seen: ['seen', 'gone'], onSeen: (list) => saved.push(list) });
  assert.deepEqual(ids(picker.next(2)).sort(), ['new1', 'new2']);
  assert.deepEqual(saved.at(-1).sort(), ['new1', 'new2', 'seen']);
  assert.deepEqual(ids(picker.next(1)), ['seen']);
});

test('a batch can be limited to part of the pool', () => {
  const pool = [...many(5, 'a', { year: 2010 }), ...many(5, 'b', { year: 2011 })];
  const picker = createPicker(pool);
  const only2011 = (v) => v.year === 2011;
  const first = picker.next(3, only2011);
  assert.ok(first.every(only2011));
  // Exhausting one year starts that year over without disturbing the others.
  const second = picker.next(3, only2011);
  assert.ok(second.every(only2011));
  assert.equal(new Set(ids([...first, ...second])).size, 5);
  // The 2010 videos are all still unseen, so they all come in the next batch
  // along with the two 2011 videos that the restart made unseen again.
  assert.equal(picker.next(7).filter((v) => v.year === 2010).length, 5);
});

test('an empty pool, or an empty part of it, yields empty batches', () => {
  assert.deepEqual(createPicker([]).next(20), []);
  assert.deepEqual(createPicker([video('a')]).next(20, () => false), []);
});

test('years are listed oldest first with their counts, skipping unknown years', () => {
  const pool = [video('a', { year: 2012 }), video('b', { year: 2009 }), video('c', { year: 2012 }), video('d', { year: null })];
  assert.deepEqual(yearsOf(pool), [{ year: 2009, count: 1 }, { year: 2012, count: 2 }]);
});

test('sparse early years share one tab', () => {
  const pool = [
    video('a', { year: 2005 }), video('b', { year: 2008 }),
    ...many(4, 'c', { year: 2009 }), ...many(2, 'd', { year: 2010 }),
  ];
  assert.deepEqual(yearTabs(pool), [
    { key: 'early', label: '更早', years: [2005, 2008] },
    { key: '2009', label: '2009', years: [2009] },
    { key: '2010', label: '2010', years: [2010] },
  ]);
  assert.deepEqual(yearTabs(many(4, 'e', { year: 2011 })), [{ key: '2011', label: '2011', years: [2011] }]);
  assert.deepEqual(yearTabs([video('f', { year: 2011 })]).map((t) => t.key), ['2011']);
});

test('ranking and uploader lists', () => {
  const pool = [video('a', { view: 5, mid: 1 }), video('b', { view: 50, mid: 2 }), video('c', { view: 20, mid: 2 })];
  assert.deepEqual(ids(topByViews(pool, 2)), ['b', 'c']);
  assert.deepEqual(topUploaders(pool, 5), [{ mid: 2, name: 'up2', count: 2 }, { mid: 1, name: 'up1', count: 1 }]);
});

test('counts read like they did on the page', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(undefined), '0');
  assert.equal(formatCount(9999), '9999');
  assert.equal(formatCount(10000), '1万');
  assert.equal(formatCount(12345), '1.2万');
  assert.equal(formatCount(26332000), '2633.2万');
});

test('durations read mm:ss, or h:mm:ss past an hour', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(59), '00:59');
  assert.equal(formatDuration(3215), '53:35');
  assert.equal(formatDuration(3600), '1:00:00');
  assert.equal(formatDuration(54552), '15:09:12');
});

test('dates show the upload day, or the year an old re-upload was made', () => {
  // 2011-09-16 16:00 UTC is already the 17th in China.
  assert.equal(dateLabel(video('a', { pubdate: 1316188800, year: 2011 })), '2011-09-17');
  assert.equal(dateLabel(video('b', { pubdate: 1593043200, year: 2011 })), '2011年');
  assert.equal(dateLabel(video('c', { pubdate: 1593043200, year: null })), '2020-06-25');
});

test('text is escaped before it goes into the page', () => {
  assert.equal(escapeHtml('<b>"A" & \'B\'</b>'), '&#60;b&#62;&#34;A&#34; &#38; &#39;B&#39;&#60;/b&#62;');
  assert.equal(escapeHtml(null), '');
});

test('covers are resized by the image server only when it is Bilibili\'s', () => {
  assert.equal(coverUrl('https://i0.hdslb.com/bfs/archive/x.jpg', 320, 240), 'https://i0.hdslb.com/bfs/archive/x.jpg@320w_240h_1c.webp');
  assert.equal(coverUrl('https://example.com/x.jpg', 320, 240), 'https://example.com/x.jpg');
  assert.equal(coverUrl('', 320, 240), '');
});
