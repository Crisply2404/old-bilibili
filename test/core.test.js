import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isHomePage, createPicker, zoneOf, zoneTabs, inZoneTab, inEra, earliest, topByViews, topUploaders,
  formatCount, formatDuration, dateLabel, escapeHtml, coverUrl,
  seasonOf, onThisDay, titleTags, hasTag, featured, pickRandom, poolStats,
  byUploader, sameZoneAndYear, playerUrl, playingIn, homepageThen, videoPageOf, viewFromHash, channelFor, noticeStart,
} from '../src/core.js';

let nextAid = 1;
const video = (bvid, { score = 0, year = 2011, view = 100, danmaku = 5, mid = 1, pubdate = 1316217600, title, tid } = {}) => ({
  bvid,
  aid: nextAid++,
  cid: 7,
  title: title ?? `title ${bvid}`,
  cover: `https://i0.hdslb.com/bfs/archive/${bvid}.jpg`,
  duration: 60,
  pubdate,
  year,
  owner: { mid, name: `up${mid}` },
  stat: { view, danmaku },
  score,
  tid,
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

test('a video belongs to the broad section its section id falls under', () => {
  assert.equal(zoneOf(video('a', { tid: 17 })), 'game'); // 单机游戏
  assert.equal(zoneOf(video('b', { tid: 22 })), 'kichiku'); // 鬼畜调教
  assert.equal(zoneOf(video('c', { tid: 138 })), 'life'); // 搞笑
  assert.equal(zoneOf(video('d', { tid: 99999 })), 'other');
  assert.equal(zoneOf(video('e')), 'other');
});

test('small sections share one 其他 tab, after the others in their usual order', () => {
  const pool = [
    ...many(6, 'g', { tid: 17 }), ...many(7, 'k', { tid: 22 }), ...many(2, 'm', { tid: 31 }), video('x', { tid: 99999 }),
  ];
  const tabs = zoneTabs(pool);
  assert.deepEqual(tabs.map((t) => t.key), ['game', 'kichiku', 'other']);
  assert.deepEqual(tabs[2].zones.sort(), ['music', 'other']);
  assert.equal(pool.filter((v) => inZoneTab(v, tabs[2])).length, 3);
  assert.deepEqual(zoneTabs(many(6, 'g', { tid: 17 })).map((t) => t.key), ['game']);
});

test('eras go by the year a video was made', () => {
  assert.equal(inEra(video('a', { year: 2009 }), 'early'), true);
  assert.equal(inEra(video('b', { year: 2012 }), 'early'), false);
  assert.equal(inEra(video('c', { year: 2014 }), '2012-2014'), true);
  assert.equal(inEra(video('d', { year: 2017 }), '2015-2017'), true);
  assert.equal(inEra(video('e', { year: null }), 'early'), false);
  assert.equal(inEra(video('f', { year: null }), ''), true);
});

test('ranking and uploader lists', () => {
  const pool = [video('a', { view: 5, mid: 1 }), video('b', { view: 50, mid: 2 }), video('c', { view: 20, mid: 2 })];
  assert.deepEqual(ids(topByViews(pool, 2)), ['b', 'c']);
  const dated = [video('p', { pubdate: 300 }), video('q', { pubdate: 100 }), video('r', { pubdate: 200 })];
  assert.deepEqual(ids(earliest(dated, 2)), ['q', 'r']);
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

// Seconds since the epoch for a date and time in China.
const cst = (iso) => Date.parse(`${iso}+08:00`) / 1000;

test('seasons follow the months in China', () => {
  assert.equal(seasonOf(new Date('2026-03-01T00:00:00+08:00')), 'spring');
  assert.equal(seasonOf(new Date('2026-08-31T23:00:00+08:00')), 'summer');
  assert.equal(seasonOf(new Date('2026-11-25T12:00:00+08:00')), 'autumn');
  assert.equal(seasonOf(new Date('2026-12-01T00:30:00+08:00')), 'winter');
  // Still 31 May in UTC, already June in China.
  assert.equal(seasonOf(new Date('2026-05-31T17:00:00Z')), 'summer');
});

test('this day in earlier years: closest day first, widening only when short', () => {
  const now = new Date('2026-11-25T12:00:00+08:00');
  const pool = [
    video('same-day', { pubdate: cst('2011-11-25T20:00:00') }),
    video('two-days', { year: 2015, pubdate: cst('2015-11-23T08:00:00') }),
    video('ten-days', { year: 2012, pubdate: cst('2012-12-05T08:00:00') }),
    video('this-year', { year: 2026, pubdate: cst('2026-11-24T08:00:00') }),
    video('far', { year: 2013, pubdate: cst('2013-06-01T08:00:00') }),
    video('re-upload', { year: 2009, pubdate: cst('2021-11-25T08:00:00') }),
  ];
  assert.deepEqual(onThisDay(pool, now, 2).map((x) => [x.video.bvid, x.yearsAgo, x.days]),
    [['same-day', 15, 0], ['two-days', 11, 2]]);
  // Needing three widens the window to half a month. Uploads from 2018 on
  // (this year's, a re-upload's) never count.
  assert.deepEqual(ids(onThisDay(pool, now, 3).map((x) => x.video)), ['same-day', 'two-days', 'ten-days']);
  assert.deepEqual(ids(onThisDay(pool, now, 9).map((x) => x.video)), ['same-day', 'two-days', 'ten-days']);
});

test('this day wraps around the turn of the year', () => {
  const now = new Date('2027-01-02T09:00:00+08:00');
  // 31 December 2012 is two days from 2 January.
  const pool = [video('nye', { year: 2012, pubdate: cst('2012-12-31T21:00:00') })];
  assert.deepEqual(onThisDay(pool, now, 1).map((x) => [x.video.bvid, x.days]), [['nye', 2]]);
});

test('tags come from the words in 【】 and [] that several titles share', () => {
  const titled = (bvid, title) => video(bvid, { title });
  const pool = [
    titled('a', '【实况】坑爹游戏 Part1'),
    titled('b', '【逆风笑丨实况】躲猫猫'),
    titled('c', '[搬运]老广告【实况】'),
    titled('d', '[搬运] 第二弹 [52]【52集全】【第一部】【3P】'),
    titled('e', '【逆风笑】又一个'),
    titled('f', '没有括号的标题'),
  ];
  assert.deepEqual(titleTags(pool, 10), [
    { word: '实况', count: 3 }, { word: '搬运', count: 2 }, { word: '逆风笑', count: 2 },
  ]);
  assert.deepEqual(titleTags(pool, 1), [{ word: '实况', count: 3 }]);
  assert.equal(hasTag(pool[1], '逆风笑'), true);
  assert.equal(hasTag(pool[5], '实况'), false);
});

test('featured videos are the ones with the most danmaku for their plays, outside the ranking', () => {
  const big = (bvid, mid, tid, danmaku, view = 100000) => video(bvid, { mid, tid, danmaku, view });
  const pool = [
    ...Array.from({ length: 10 }, (_, i) => big(`top${i}`, 100 + i, 17, 90000, 9000000)), // the ranking
    big('a', 1, 17, 9000), big('b', 2, 22, 8000), big('c', 3, 138, 7000), big('d', 4, 31, 6000),
    big('e', 5, 17, 5000), big('few', 6, 24, 99000, 1000), // too few plays
  ];
  const day = new Date('2026-11-25T12:00:00+08:00');
  const picks = ids(featured(pool, 4, { now: day }));
  // Four sections, so the two game videos (a, e) never both make it.
  assert.equal(picks.length, 4);
  assert.ok(picks.every((id) => 'abcde'.includes(id)));
  assert.ok(!(picks.includes('a') && picks.includes('e')));
  // The same all day, and changes from one day to the next.
  assert.deepEqual(ids(featured(pool, 4, { now: new Date('2026-11-25T23:00:00+08:00') })), picks);
  const week = Array.from({ length: 7 }, (_, i) => ids(featured(pool, 4, { now: new Date(day.getTime() + i * 86400000) })).join());
  assert.ok(new Set(week).size > 1);
});

test('featured videos come from different uploaders while there are enough', () => {
  const pool = [video('a', { mid: 1, danmaku: 50 }), video('b', { mid: 1, danmaku: 40 }), video('c', { mid: 2, danmaku: 30 })];
  const picks = featured(pool, 2, { skip: 0, minViews: 0 });
  assert.notEqual(picks[0].owner.mid, picks[1].owner.mid);
  assert.equal(featured(pool, 3, { skip: 0, minViews: 0 }).length, 3);
});

test('a lucky pick is any video in the pool', () => {
  const pool = many(4, 'l');
  assert.equal(pickRandom(pool, () => 0).bvid, 'l0');
  assert.equal(pickRandom(pool, () => 0.99).bvid, 'l3');
});

test('pool numbers count every video and find the earliest year', () => {
  const pool = [video('a', { year: 2011 }), video('b', { year: null, pubdate: cst('2009-07-01T00:00:00') }), video('c', { year: 2008 })];
  assert.deepEqual(poolStats(pool), { count: 3, firstYear: 2008 });
});

test('a video opened some other way counts as seen, so the next batches leave it out', () => {
  const pool = many(4, 'v');
  const saved = [];
  const picker = createPicker(pool, { random: seq(0.5), onSeen: (list) => saved.push(list) });
  picker.see('v2');
  picker.see('nope');
  assert.deepEqual(saved, [['v2']]);
  assert.ok(!ids(picker.next(3)).includes('v2'));
});

test('the play page lists the uploader\'s other videos and the same section\'s from that year', () => {
  const pool = [
    video('a', { mid: 1, view: 5, tid: 17, year: 2012 }), video('b', { mid: 1, view: 50, tid: 22, year: 2010 }),
    video('c', { mid: 2, view: 9, tid: 65, year: 2012 }), video('d', { mid: 3, view: 1, tid: 17, year: 2013 }),
    video('e', { mid: 1, view: 7, tid: 171, year: 2012 }),
  ];
  assert.deepEqual(ids(byUploader(pool, pool[0], 5)), ['b', 'e']);
  assert.deepEqual(ids(sameZoneAndYear(pool, pool[0], 5)), ['c', 'e']);
});

test('plays with Bilibili\'s own player, and finds the video in the URL', () => {
  assert.equal(playerUrl('BV1xx411c7mD'),
    'https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&page=1&autoplay=1&danmaku=1&high_quality=1');
  assert.equal(playingIn('#video/BV1xx411c7mD'), 'BV1xx411c7mD');
  assert.equal(playingIn('video/BV1xx411c7mD'), 'BV1xx411c7mD');
  assert.equal(playingIn('#game'), null);
  assert.equal(playingIn('#video/BV1xx'), null);
  assert.equal(playingIn(''), null);
});

test('links to Bilibili\'s homepage of the year a video was made, as the Wayback Machine has it', () => {
  assert.deepEqual(homepageThen(2009), { year: 2010, url: 'https://web.archive.org/web/20101201000000/http://bilibili.us/' });
  assert.deepEqual(homepageThen(2012), { year: 2012, url: 'https://web.archive.org/web/20120601000000/http://www.bilibili.tv/' });
  assert.deepEqual(homepageThen(2016), { year: 2016, url: 'https://web.archive.org/web/20160601000000/http://www.bilibili.com/' });
  assert.equal(homepageThen(2020).year, 2017);
  assert.equal(homepageThen(null).year, 2010);
});

test('recognises a video page by its BV id or av number, and nothing else', () => {
  assert.deepEqual(videoPageOf('https://www.bilibili.com/video/BV1xx411c7mD/?p=2&vd_source=x'), { bvid: 'BV1xx411c7mD' });
  assert.deepEqual(videoPageOf('https://www.bilibili.com/video/BV1xx411c7mD'), { bvid: 'BV1xx411c7mD' });
  assert.deepEqual(videoPageOf('https://www.bilibili.com/video/av170001/'), { aid: 170001 });
  assert.deepEqual(videoPageOf('https://www.bilibili.com/en/video/BV1xx411c7mD/'), { bvid: 'BV1xx411c7mD' });
  assert.deepEqual(videoPageOf('https://www.bilibili.com/zh-Hant/video/av2'), { aid: 2 });
  assert.equal(videoPageOf('https://www.bilibili.com/'), null);
  assert.equal(videoPageOf('https://www.bilibili.com/video/BV1xx411c7mD/comments'), null);
  assert.equal(videoPageOf('https://m.bilibili.com/video/BV1xx411c7mD'), null);
});

test('a homepage view names its channel for 连播 and says which videos are in it', () => {
  const pool = [video('g', { tid: 17, year: 2012, title: '实况一个' }), video('m', { tid: 28, year: 2009 })];
  const tabs = zoneTabs(pool, 1);
  const game = viewFromHash('#game/2012-2014', tabs);
  assert.equal(game.tab.key, 'game');
  assert.equal(channelFor(game).name, '游戏 2012–2014');
  assert.deepEqual(ids(pool.filter(channelFor(game).include)), ['g']);
  assert.deepEqual(viewFromHash('#tag=%E5%AE%9E%E5%86%B5', tabs), { tag: '实况' });
  assert.equal(channelFor({ tag: '实况' }).name, '带「实况」的视频');
  assert.deepEqual(viewFromHash('#video/BV1xx411c7mD', tabs), {});
  assert.equal(channelFor({}).name, '全部老视频');
  assert.equal(pool.filter(channelFor().include).length, 2);
});

test('the notice bar starts on the old notice closest to today in the year, Beijing time', () => {
  const notices = [{ date: '2010-01-24' }, { date: '2010-11-25' }, { date: '2011-05-02' }, { date: '2012-07-26' }];
  assert.equal(noticeStart(notices, new Date('2026-11-29T12:00:00+08:00')), 1);
  assert.equal(noticeStart(notices, new Date('2026-07-20T12:00:00+08:00')), 3);
  // 年底和年初挨着：12 月 31 日离 1 月 24 日比离 11 月 25 日近
  assert.equal(noticeStart(notices, new Date('2026-12-31T12:00:00+08:00')), 0);
  // 北京时间已经到了 5 月 2 日
  assert.equal(noticeStart(notices, new Date('2026-05-01T17:00:00Z')), 2);
});
