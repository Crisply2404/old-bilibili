// The old-bilibili homepage: its markup and what its links and buttons do.
// The userscript draws it over Bilibili's homepage and the website draws it
// on a page of its own; they pass in different top bars and share the rest.
//
// The page is laid out the way Bilibili's homepage was around 2012–2016: a
// header that changes with the seasons, section tabs, a notice bar, a first
// screen of 强力推荐 slides and 那年今日, the recommendation grid beside a
// column of ranking, tags and uploaders, and then one block per section.
//
// Every video links to its page on Bilibili. The website (and the app, which
// shows the website) plays a video on a page of its own instead, in
// Bilibili's official player for other sites; the userscript follows the
// link. Covers come from Bilibili's image servers, requested without a
// Referer so they load on any site.
import {
  createPicker, zoneTabs, inZoneTab, zoneOf, ERAS, inEra, topByViews, earliest, topUploaders,
  formatCount, formatDuration, dateLabel, escapeHtml, coverUrl,
  seasonOf, SEASON_NAMES, onThisDay, titleTags, hasTag, featured, pickRandom, poolStats,
  byUploader, sameZoneAndYear, playerUrl, playingIn, homepageThen, viewFromHash, channelFor, noticeStart,
} from './core.js';
import { NOTICES, TAGLINES, SEARCH_HINTS } from './words.js';

export const SEEN_KEY = 'old-bilibili:seen';
const HIDDEN_KEY = 'old-bilibili:hidden';
export const AUTOPLAY_KEY = 'old-bilibili:autoplay';
// The homepage view a video was opened from (userscript): its 连播 channel.
export const CHANNEL_KEY = 'old-bilibili:channel';
const BATCH = 20;
const ZONE_CARDS = 8;
const ZONE_LIST = 10;
const SLIDES = 5;
const THIS_DAY = 4;
const TAGS = 20;
const BY_UPLOADER = 5;
const SAME_YEAR = 10;
// 连播 moves on this long after a video's length has run, to let it load first.
const SLACK = 4000;
const COUNTDOWN = 5;
const REPO = 'https://github.com/Crisply2404/old-bilibili';

export function storageGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null; // storage blocked (private mode, site data off)
  }
}

export function storageSet(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // Without storage the page still works; it just may repeat videos.
  }
}

export function loadList(key) {
  try {
    const list = JSON.parse(storageGet(localStorage, key) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** The pool without the videos this viewer marked as not playing (看不了). */
export function playablePool(pool) {
  const hidden = new Set(loadList(HIDDEN_KEY));
  return pool.filter((v) => !hidden.has(v.bvid));
}

/** Links to the parts of Bilibili a viewer reaches from the top bar. */
export function bilibiliLinks() {
  return `<a href="https://t.bilibili.com/" target="_blank">动态</a>|
    <a href="https://message.bilibili.com/" target="_blank">消息</a>|
    <a href="https://www.bilibili.com/history" target="_blank">历史</a>|
    <a href="https://member.bilibili.com/platform/upload/video/frame" target="_blank">投稿</a>`;
}

// A die with five pips, for 手气不错.
const DIE = `<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><rect x=".5" y=".5" width="12" height="12" rx="2.5" fill="#fff" stroke="#a86a00"/><g fill="#c0392b"><circle cx="3.6" cy="3.6" r="1.2"/><circle cx="9.4" cy="3.6" r="1.2"/><circle cx="6.5" cy="6.5" r="1.2"/><circle cx="3.6" cy="9.4" r="1.2"/><circle cx="9.4" cy="9.4" r="1.2"/></g></svg>`;

const pick = (list, random) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];

/**
 * The page's markup, to go inside <body>. `topLeft` and `topRight` are HTML
 * for the two ends of the top bar; `logo` and `tv` are SVG markup.
 */
export function pageHtml(pool, { logo, tv, topLeft, topRight, play = false, now = new Date(), random = Math.random }) {
  const stats = poolStats(pool);
  const notice = NOTICES[noticeStart(NOTICES, now)];
  const tabs = zoneTabs(pool);
  const tags = titleTags(pool, TAGS);
  const most = tags[0]?.count ?? 1;
  const tagLinks = tags.map(({ word, count }, i) => {
    const size = count >= most * 0.6 ? 3 : count >= most * 0.3 ? 2 : 1;
    return `<a class="ob-tag ob-tag-c${i % 5} ob-tag-s${size}" href="#tag=${encodeURIComponent(word)}">${escapeHtml(word)}</a>`;
  }).join('');
  const today = onThisDay(pool, now, THIS_DAY);

  return `${headerHtml(pool, { logo, topLeft, topRight, now, random })}
<div class="ob-notice"><div class="ob-wrap">
  <span class="ob-notice-label">公告</span>
  <span class="ob-notice-text">${noticeHtml(notice)}</span>
  <span class="ob-notice-stats">收录 <b>${stats.count}</b> 个老视频${stats.firstYear ? `，最早的来自 <b>${stats.firstYear}</b> 年` : ''}，你翻过 <b class="ob-seen-count">0</b> 个</span>
</div></div>
<div class="ob-jump">
  <a href="#" data-action="lucky" class="ob-jump-lucky">手气不错</a>
  <a href="#" data-jump="ob-today">今日</a>
  <a href="#" data-jump="ob-recommend">推荐</a>
  ${tabs.map((t) => `<a href="#" data-jump="ob-zone-${t.key}">${t.name}</a>`).join('\n  ')}
  <a href="#" data-action="top" class="ob-jump-top">顶部</a>
</div>
<div class="ob-wrap ob-main">
  <div class="ob-content">
    <div class="ob-first">
      <div class="ob-box ob-featured">
        <div class="ob-box-title"><h2>强力推荐<span class="ob-en">Featured</span></h2></div>
        <div class="ob-slides">
          ${featured(pool, SLIDES, { now }).map(slide).join('')}
          <span class="ob-slide-nums">${Array.from({ length: Math.min(SLIDES, pool.length) }, (_, i) =>
            `<button type="button" data-slide="${i}"${i === 0 ? ' class="ob-on"' : ''}>${i + 1}</button>`).join('')}</span>
        </div>
      </div>
      <div class="ob-box ob-today" id="ob-today">
        <div class="ob-box-title"><h2>那年今日<span class="ob-en">This Day</span></h2></div>
        <ul class="ob-today-list">${today.length ? today.map(todayItem).join('') : '<li class="ob-empty">往年这些天没有收录的视频。</li>'}</ul>
      </div>
    </div>
    <div class="ob-box ob-recommend" id="ob-recommend">
      <div class="ob-box-title">
        <h2><span class="ob-view-name">推荐视频</span><span class="ob-en ob-view-en">Recommend</span></h2>
        <span class="ob-tagline"></span>
        <span class="ob-eras" hidden>${eraButtons()}</span>
        ${play ? '<a class="ob-more ob-channel" href="#" data-action="channel" title="一个接一个地放下去">连播</a>' : ''}
        <a class="ob-more" href="#" data-action="more">换一批</a>
      </div>
      <ul class="ob-grid"></ul>
      <div class="ob-more-row"><button class="ob-btn" type="button" data-action="more">换一批</button></div>
    </div>
  </div>
  <div class="ob-side">
    <div class="ob-box" id="ob-rank">
      <div class="ob-box-title"><h2>排行<span class="ob-en">Ranking</span></h2></div>
      <ol class="ob-rank">${topByViews(pool, 10).map(rankItem).join('')}</ol>
    </div>
    <div class="ob-box" id="ob-tags">
      <div class="ob-box-title"><h2>热门TAG<span class="ob-en">Tags</span></h2></div>
      <div class="ob-tags">${tagLinks || '<span class="ob-empty">还没有</span>'}</div>
    </div>
    <div class="ob-box" id="ob-ups">
      <div class="ob-box-title"><h2>UP主<span class="ob-en">Uploaders</span></h2></div>
      <ul class="ob-ups">${topUploaders(pool, 16).map(uploader).join('')}</ul>
    </div>
  </div>
</div>
<div class="ob-wrap ob-zones">
  ${tabs.map((t) => zoneBlock(t, play)).join('')}
</div>
<div class="ob-footer"><div class="ob-wrap">
  <div class="ob-footer-cols">
    <dl><dt>old bilibili</dt>
      <dd><a href="${REPO}" target="_blank">源代码</a></dd>
      <dd><a href="${REPO}/issues" target="_blank">反馈问题</a></dd>
      <dd><a href="${REPO}/issues/new" target="_blank">申请下架</a></dd></dl>
    <dl><dt>去 B 站</dt>
      <dd><a href="https://www.bilibili.com/" target="_blank">主站</a></dd>
      <dd><a href="https://www.bilibili.com/v/popular/rank/all" target="_blank">排行榜</a></dd>
      <dd><a href="https://www.bilibili.com/history" target="_blank">历史记录</a></dd></dl>
    <dl><dt>这一页</dt>
      <dd><a href="#" data-action="lucky">手气不错</a></dd>
      <dd><a href="#" data-action="top">返回顶部</a></dd></dl>
  </div>
  <p>声明：本站不存放任何视频，视频都用哔哩哔哩官方的播放器播放，版权归原作者。</p>
  <p>非官方页面，与哔哩哔哩无关。old bilibili</p>
</div></div>
<a class="ob-tv" href="#" data-action="top" title="回到顶部">${tv}</a>`;
}

/**
 * The top of the page: the top bar, the header with the logo, the season,
 * the search box and 手气不错, and the section tabs. `home` is the
 * homepage's address, for the copy of the top that the userscript puts on
 * Bilibili's video pages; on the homepage itself it is empty.
 */
export function headerHtml(pool, { logo, topLeft, topRight, home = '', now = new Date(), random = Math.random }) {
  const season = seasonOf(now);
  const tabLinks = zoneTabs(pool).map((t) => `<a href="${home}#${t.key}" data-zone="${t.key}">${t.name}</a>`).join('');
  return `<div class="ob-topbar"><div class="ob-wrap"><span>${topLeft}</span><span>${topRight}</span></div></div>
<div class="ob-header" data-season="${season}"><div class="ob-wrap">
  <a class="ob-logo" href="${home}#" title="old bilibili">${logo}</a>
  <span class="ob-season" title="${SEASON_NAMES[season]}">${SEASON_NAMES[season]}</span>
  <div class="ob-tools">
    <form class="ob-search" action="https://search.bilibili.com/all" method="get" target="_blank" role="search">
      <input name="keyword" autocomplete="off" aria-label="搜索 B 站" placeholder="${escapeHtml(pick(SEARCH_HINTS, random))}"><button type="submit">搜索</button>
    </form>
    <a class="ob-lucky" href="https://www.bilibili.com/" target="_blank" data-action="lucky" title="随机打开一个老视频">${DIE}手气不错</a>
  </div>
</div></div>
<div class="ob-nav"><div class="ob-wrap"><a href="${home}#">首页</a>${tabLinks}</div></div>`;
}

/**
 * Fills the grid and wires up the tabs, slides and buttons of a page drawn by
 * pageHtml. With `play`, videos open on the page's own play page (see
 * startPlayer); `app` is the Android app showing the page.
 */
export function startPage(root, pool, { random = Math.random, play = false, app = false } = {}) {
  const tabs = zoneTabs(pool);
  const seenCount = root.querySelector('.ob-seen-count');
  const picker = createPicker(pool, {
    seen: loadList(SEEN_KEY),
    random,
    onSeen: (list) => {
      storageSet(localStorage, SEEN_KEY, JSON.stringify(list));
      seenCount.textContent = list.length;
    },
  });

  const grid = root.querySelector('.ob-grid');
  // The home view leaves out the videos already up in the 强力推荐 slides.
  const inSlides = new Set([...root.querySelectorAll('.ob-slide')].map((a) => a.dataset.bvid));
  const viewName = root.querySelector('.ob-view-name');
  const viewEn = root.querySelector('.ob-view-en');
  const tagline = root.querySelector('.ob-tagline');
  const recommend = root.querySelector('.ob-recommend');
  const viewEras = recommend.querySelector('.ob-eras');

  // The view lives in the URL (#game, #game/2012-2014, #tag=实况), so the
  // back button and bookmarks work the way they did on old sites.
  const currentView = () => viewFromHash(location.hash, tabs);

  function showBatch() {
    const { tab, era, tag } = currentView();
    const include = tab ? (v) => inZoneTab(v, tab) && inEra(v, era)
      : tag ? (v) => hasTag(v, tag) : (v) => !inSlides.has(v.bvid);
    grid.innerHTML = picker.next(BATCH, include).map(card).join('') || '<li class="ob-empty">没有找到这样的视频。</li>';
    tagline.textContent = pick(TAGLINES, random);
  }

  function showView() {
    const { tab, era, tag } = currentView();
    viewName.textContent = tab ? tab.name : tag ? `带「${tag}」的视频` : '推荐视频';
    viewEn.textContent = tab ? tab.en : tag ? 'Tag' : 'Recommend';
    viewEras.hidden = !tab;
    if (tab) markEra(viewEras, era);
    for (const a of root.querySelectorAll('.ob-nav a')) {
      a.classList.toggle('ob-on', !tag && (a.dataset.zone ?? null) === (tab?.key ?? null));
    }
    showBatch();
  }

  // Each section block: a few videos on the left, a list on the right that
  // switches between the most played and the earliest uploaded, and a choice
  // of years that narrows both.
  const fillZone = (block) => {
    const tab = tabs.find((t) => t.key === block.dataset.zone);
    const era = block.querySelector('.ob-eras .ob-on')?.dataset.era ?? '';
    const order = block.querySelector('.ob-zone-tabs .ob-on')?.dataset.order;
    const part = pool.filter((v) => inZoneTab(v, tab) && inEra(v, era));
    block.querySelector('.ob-zone-grid').innerHTML = picker.next(ZONE_CARDS, (v) => inZoneTab(v, tab) && inEra(v, era))
      .map(card).join('') || '<li class="ob-empty">这几年还没有收录。</li>';
    const list = order === 'earliest' ? earliest(part, ZONE_LIST) : topByViews(part, ZONE_LIST);
    block.querySelector('.ob-zone-list').innerHTML = list.map((v, i) => listItem(v, i, order)).join('');
  };
  const zoneBlocks = [...root.querySelectorAll('.ob-zone')];

  const player = play ? startPlayer(root, pool, picker, { tabs, app, channelOf: channelFor }) : null;

  const slides = startSlides(root.querySelector('.ob-slides'));
  startNotices(root.querySelector('.ob-notice-text'), noticeStart(NOTICES, new Date()));
  startJumpHighlight(root);

  root.addEventListener('click', (e) => {
    // On the website a plain click on a video plays it here; a click with a
    // modifier key, or on a link marked as going out, still opens Bilibili.
    const link = player && e.target.closest('a[href^="https://www.bilibili.com/video/"]:not([data-out])');
    if (link && !(e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
      e.preventDefault();
      player.play(/video\/(BV\w+)/.exec(link.href)[1], currentView());
      return;
    }
    // In the userscript, Bilibili's video page plays it: note the view it was
    // opened from, for that page's 连播 (src/video.js).
    if (!player && e.target.closest('a[href^="https://www.bilibili.com/video/"]')) {
      storageSet(localStorage, CHANNEL_KEY, location.hash);
    }
    const target = e.target.closest('[data-action], [data-jump], [data-slide], [data-era], [data-order]');
    if (!target) return;
    const { action, jump, slide, era, order } = target.dataset;
    const block = target.closest('.ob-zone');
    if (player && action === 'channel') {
      e.preventDefault();
      const view = block ? {
        tab: tabs.find((t) => t.key === block.dataset.zone),
        era: block.querySelector('.ob-eras .ob-on')?.dataset.era ?? '',
      } : currentView();
      player.channel(channelFor(view));
      return;
    }
    if (player?.handle(action, e)) return;
    if (era !== undefined && block) {
      markEra(block.querySelector('.ob-eras'), era);
      fillZone(block);
    } else if (era !== undefined) {
      const { tab } = currentView();
      if (tab) location.hash = era ? `${tab.key}/${era}` : tab.key;
    } else if (order && block) {
      for (const b of block.querySelectorAll('.ob-zone-tabs button')) b.classList.toggle('ob-on', b === target);
      fillZone(block);
    } else if (action === 'more') {
      e.preventDefault();
      showBatch();
      recommend.scrollIntoView({ block: 'start' });
    } else if (action === 'top') {
      e.preventDefault();
      window.scrollTo(0, 0);
    } else if (action === 'lucky' && player) {
      e.preventDefault();
      player.play(pickRandom(pool, random).bvid, {});
    } else if (action === 'lucky') {
      // Point the link at a random video just before the browser follows it.
      target.href = videoUrl(pickRandom(pool, random));
      target.target = '_blank';
    } else if (jump) {
      e.preventDefault();
      root.querySelector(`#${jump}`)?.scrollIntoView({ block: 'start' });
    } else if (slide !== undefined) {
      slides.show(Number(slide));
    }
  });

  // A cover that fails at the resized size falls back to the original image;
  // if that fails too, the frame shows a "no cover" placeholder instead.
  root.addEventListener('error', (e) => {
    const img = e.target;
    const frame = img instanceof HTMLImageElement && img.closest('.ob-thumb, .ob-slide');
    if (!frame) return;
    if (img.dataset.fallback && img.src !== img.dataset.fallback) {
      img.src = img.dataset.fallback;
    } else {
      frame.classList.add('ob-nocover');
    }
  }, true);

  // Changing the view from the tabs or the tag list shows the new videos;
  // 首页 goes back to the top.
  const showViewAndScroll = () => {
    showView();
    if (location.hash.length > 1) recommend.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, 0);
  };
  // The homepage view the play page was opened from: going back to it shows
  // the page as it was left, rather than a new batch.
  let homeHash = playingIn(location.hash) ? '' : location.hash;
  window.addEventListener('hashchange', () => {
    const bvid = player && playingIn(location.hash);
    if (bvid) {
      player.open(bvid);
      return;
    }
    if (player?.isOpen()) {
      player.close();
      if (location.hash === homeHash) return;
    }
    homeHash = location.hash;
    showViewAndScroll();
  });
  if (player && playingIn(location.hash)) {
    showView();
    player.open(playingIn(location.hash));
  } else if (location.hash.length > 1) {
    showViewAndScroll();
  } else {
    showView();
  }
  zoneBlocks.forEach(fillZone);
}

/**
 * The play page of the website: the video in Bilibili's official player for
 * other sites, the uploader's other old videos beside it and that year's
 * videos from the same section under it, as #video/BV… in the URL so the
 * back button returns to the homepage as it was.
 *
 * 连播 plays one video after another from a channel (a section, a stretch of
 * years, a tag, or everything). Bilibili's player tells the page nothing,
 * not even when a video ends, so the next one is due once the video's
 * length has passed since its player loaded; a few seconds before switching
 * the page says what comes next and lets the viewer stay. The player plays
 * only the first part of a video in parts (分P), so for those that length is
 * the first part's; 连播 leaves out the ones whose first part's length the
 * pool does not know.
 */
function startPlayer(root, pool, picker, { tabs, app, channelOf }) {
  const layer = document.createElement('div');
  layer.className = 'ob-wrap ob-play';
  layer.hidden = true;
  root.querySelector('.ob-nav').after(layer);
  const byId = new Map(pool.map((v) => [v.bvid, v]));
  const hidden = new Set(loadList(HIDDEN_KEY));
  let current = null;
  let channel = channelOf({});
  let autoplay = storageGet(localStorage, AUTOPLAY_KEY) === '1';
  let loadedAt = 0;
  let timer = 0;
  let ticker = 0;
  let upcoming = null;
  let scrollBack = 0;

  const isOpen = () => !layer.hidden;
  const playable = (v) => !hidden.has(v.bvid) && v.bvid !== current?.bvid;
  const go = (bvid) => {
    location.hash = `video/${bvid}`;
  };
  const stop = () => {
    clearTimeout(timer);
    clearInterval(ticker);
    timer = 0;
    ticker = 0;
  };
  const countdownBox = () => layer.querySelector('.ob-countdown');

  /**
   * Picks the next video of the channel, leaving out this one and the ones
   * marked 看不了; for 连播, also the ones it cannot time.
   */
  const pickNext = (timed = autoplay) => {
    const ok = (v) => playable(v) && (!timed || playLength(v) > 0);
    return picker.next(1, (v) => ok(v) && channel.include(v))[0] ?? picker.next(1, ok)[0];
  };

  function countdown() {
    upcoming = pickNext();
    const box = countdownBox();
    if (!upcoming || !box) return;
    let left = COUNTDOWN;
    box.innerHTML = `<span>下一个：<b>${escapeHtml(upcoming.title)}</b>，<i>${left}</i> 秒后开始</span>
      <button type="button" data-action="next-now">现在就放</button><button type="button" data-action="stay">不了，看完这个</button>`;
    box.hidden = false;
    ticker = setInterval(() => {
      left--;
      if (left > 0) {
        box.querySelector('i').textContent = left;
      } else {
        stop();
        go(upcoming.bvid);
      }
    }, 1000);
  }

  /** Schedules the next video, when 连播 is on, for when this one should have ended. */
  function arm() {
    stop();
    if (!autoplay || !current || !loadedAt || !playLength(current)) return;
    timer = setTimeout(countdown, Math.max(0, loadedAt + playLength(current) * 1000 + SLACK - COUNTDOWN * 1000 - Date.now()));
  }

  function open(bvid) {
    if (!isOpen()) {
      scrollBack = window.scrollY;
      root.classList.add('ob-playing');
      layer.hidden = false;
    }
    stop();
    current = byId.get(bvid) ?? null;
    loadedAt = 0;
    layer.innerHTML = current ? playHtml(current, { pool, tabs, app, autoplay, channel }) : missingHtml(bvid);
    document.title = current ? `${current.title} - old bilibili` : 'old bilibili';
    window.scrollTo(0, 0);
    if (!current) return;
    picker.see(current.bvid);
    layer.querySelector('iframe').addEventListener('load', () => {
      loadedAt = Date.now();
      arm();
    }, { once: true });
  }

  function close() {
    stop();
    current = null;
    layer.innerHTML = '';
    layer.hidden = true;
    root.classList.remove('ob-playing');
    document.title = 'old bilibili';
    window.scrollTo(0, scrollBack);
  }

  layer.addEventListener('change', (e) => {
    if (e.target.dataset.action !== 'autoplay') return;
    autoplay = e.target.checked;
    storageSet(localStorage, AUTOPLAY_KEY, autoplay ? '1' : '0');
    if (!autoplay) countdownBox()?.setAttribute('hidden', '');
    arm();
  });

  return {
    isOpen,
    open,
    close,
    /** Plays a video picked from the homepage view it was clicked in (or, on the play page, keeps the channel). */
    play(bvid, view) {
      if (!isOpen()) channel = channelOf(view);
      go(bvid);
    },
    /** Starts 连播 on a channel, with its first video. */
    channel(next) {
      channel = next;
      autoplay = true;
      storageSet(localStorage, AUTOPLAY_KEY, '1');
      const first = pickNext();
      if (first) go(first.bvid);
    },
    /** The play page's own buttons; true when the click was one of them. */
    handle(action, e) {
      if (!isOpen() || !['next', 'next-now', 'stay', 'broken'].includes(action)) return false;
      e.preventDefault();
      if (action === 'stay') {
        stop();
        countdownBox().hidden = true;
        return true;
      }
      if (action === 'broken' && current) {
        hidden.add(current.bvid);
        storageSet(localStorage, HIDDEN_KEY, JSON.stringify([...hidden]));
      }
      const next = action === 'next-now' && upcoming ? upcoming : pickNext(false);
      stop();
      if (next) go(next.bvid);
      return true;
    },
  };
}

/** How long the player plays a video: the first part of one in parts, or 0 when that is not known. */
function playLength(v) {
  return v.parts > 1 ? v.firstPart ?? 0 : v.duration;
}

/** A play page for a video that is not in the pool (any more). */
function missingHtml(bvid) {
  return `<div class="ob-play-missing">
  <p>这个视频不在 old bilibili 收录的老视频里，可能已经移出去了。</p>
  <p><a href="${videoUrl({ bvid })}" target="_blank" data-out>去 B 站看看</a> | <a href="#">回首页</a></p>
</div>`;
}

function playHtml(v, { pool, tabs, app, autoplay, channel }) {
  const zone = zoneOf(v);
  const tab = tabs.find((t) => t.zones.includes(zone));
  const zoneName = tab?.key === zone ? tab.name : '其他';
  const title = escapeHtml(v.title);
  const then = homepageThen(v.year);
  const byUp = byUploader(pool, v, BY_UPLOADER);
  const sameYear = sameZoneAndYear(pool, v, SAME_YEAR);
  return `<div class="ob-play-head">
  <div class="ob-crumbs"><a href="#">首页</a> &gt; ${tab ? `<a href="#${tab.key}">${tab.name}</a>` : zoneName} &gt; <span>${v.year ?? ''} 年</span></div>
  <h1 class="ob-play-title">${title}</h1>
  <div class="ob-play-info">
    <span>UP主：<a href="https://space.bilibili.com/${v.owner.mid}" target="_blank">${escapeHtml(v.owner.name)}</a></span>
    <span>投稿：${dateLabel(v)}</span>
    <span>播放：<b>${formatCount(v.stat?.view)}</b></span>
    <span>弹幕：<b>${formatCount(v.stat?.danmaku)}</b></span>
    <span>时长：${formatDuration(v.duration)}</span>
    ${v.parts > 1 ? `<span>分P：共 ${v.parts}P，这里放第 1P</span>` : ''}
  </div>
</div>
<div class="ob-play-body">
  <div class="ob-player">
    <iframe src="${escapeHtml(playerUrl(v.bvid))}" title="${title}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>
    <div class="ob-countdown" hidden></div>
  </div>
  <div class="ob-play-side">
    <h3>UP主的其他老视频</h3>
    <ul class="ob-mini">${byUp.length ? byUp.map(miniItem).join('') : '<li class="ob-empty">收录里只有这一个。</li>'}</ul>
    <a class="ob-then" href="${then.url}" target="_blank" rel="noopener">${then.year} 年的 B 站首页 &gt;</a>
  </div>
</div>
<div class="ob-play-bar">
  <button class="ob-btn" type="button" data-action="next">下一个</button>
  <label class="ob-autoplay"><input type="checkbox" data-action="autoplay"${autoplay ? ' checked' : ''}>连播</label>
  ${playLength(v) ? '' : '<span class="ob-autoplay-note">（分P视频：放完第 1P 不会自己换，请点下一个）</span>'}
  <span class="ob-channel-name">频道：${escapeHtml(channel.name)}</span>
  <span class="ob-play-links">
    <a href="${videoUrl(v)}" target="_blank" data-out title="清晰度更高，也能发弹幕、看评论">去 B 站看</a>
    ${app ? '<a href="https://passport.bilibili.com/login" data-action="login" title="登录以后这里能看 720P">登录 B 站</a>' : ''}
    <a href="#" data-action="broken" title="以后不再出现这个视频">看不了？换一个</a>
  </span>
</div>
<div class="ob-box ob-play-more">
  <div class="ob-box-title"><h2>${v.year ?? ''} 年的${zoneName}</h2></div>
  <ul class="ob-grid">${sameYear.length ? sameYear.map(card).join('') : '<li class="ob-empty">这一年这个分区没有别的了。</li>'}</ul>
</div>`;
}

function miniItem(v) {
  const title = escapeHtml(v.title);
  return `<li><a class="ob-thumb" href="${videoUrl(v)}" target="_blank">${cover(v, 160, 120)}<span class="ob-dur">${formatDuration(v.duration)}</span></a>
  <a class="ob-title" href="${videoUrl(v)}" target="_blank" title="${title}">${title}</a>
  <div class="ob-meta">${v.year ?? ''} 年 · 播放:<b>${formatCount(v.stat?.view)}</b></div></li>`;
}

/** Lights up the chosen era among a set of era buttons. */
function markEra(box, era) {
  for (const b of box.querySelectorAll('[data-era]')) b.classList.toggle('ob-on', b.dataset.era === era);
}

function eraButtons() {
  return [{ key: '', label: '全部' }, ...ERAS]
    .map((e, i) => `<button type="button" data-era="${e.key}"${i === 0 ? ' class="ob-on"' : ''}>${e.label}</button>`).join('');
}

function zoneBlock(tab, play) {
  return `<div class="ob-box ob-zone" id="ob-zone-${tab.key}" data-zone="${tab.key}">
    <div class="ob-box-title">
      <h2>${tab.name}<span class="ob-en">${tab.en}</span></h2>
      <span class="ob-eras">${eraButtons()}</span>
      ${play ? '<a class="ob-more ob-channel" href="#" data-action="channel" title="一个接一个地放下去">连播</a>' : ''}
      <a class="ob-more" href="#${tab.key}">更多</a>
    </div>
    <div class="ob-zone-body">
      <ul class="ob-zone-grid"></ul>
      <div class="ob-zone-side">
        <div class="ob-zone-tabs"><button type="button" data-order="views" class="ob-on">播放最多</button><button type="button" data-order="earliest">最早投稿</button></div>
        <ol class="ob-rank ob-zone-list"></ol>
      </div>
    </div>
  </div>`;
}

/** The 强力推荐 slides: one at a time, the next every few seconds unless the pointer rests on them. */
function startSlides(box) {
  const items = [...box.querySelectorAll('.ob-slide')];
  const nums = [...box.querySelectorAll('.ob-slide-nums button')];
  let current = 0;
  let paused = false;
  const show = (i) => {
    current = (i + items.length) % items.length;
    items.forEach((el, j) => el.classList.toggle('ob-on', j === current));
    nums.forEach((el, j) => el.classList.toggle('ob-on', j === current));
  };
  box.addEventListener('mouseenter', () => { paused = true; });
  box.addEventListener('mouseleave', () => { paused = false; });
  if (items.length > 1) {
    setInterval(() => {
      if (!paused && !document.hidden) show(current + 1);
    }, 5000);
  }
  return { show };
}

/** The notice bar shows one notice at a time and moves on to the next one in time every few seconds. */
function startNotices(el, start) {
  if (NOTICES.length < 2) return;
  let i = start;
  setInterval(() => {
    if (document.hidden || el.matches(':hover')) return;
    i = (i + 1) % NOTICES.length;
    el.innerHTML = noticeHtml(NOTICES[i]);
  }, 6000);
}

/** The side links light up the section the page is scrolled to. */
function startJumpHighlight(root) {
  const links = [...root.querySelectorAll('.ob-jump [data-jump]')];
  let queued = false;
  const update = () => {
    queued = false;
    let active = null;
    for (const a of links) {
      const section = root.querySelector(`#${a.dataset.jump}`);
      if (section && section.getBoundingClientRect().top <= 140) active = a;
    }
    for (const a of links) a.classList.toggle('ob-on', a === active);
  };
  window.addEventListener('scroll', () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  update();
}

function noticeHtml({ date, text, url }) {
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" title="网页时光机里的存档"><span class="ob-notice-date">[${escapeHtml(date)}]</span>${escapeHtml(text)}</a>`;
}

function videoUrl(v) {
  return `https://www.bilibili.com/video/${v.bvid}`;
}

function cover(v, width, height) {
  return `<img src="${escapeHtml(coverUrl(v.cover, width, height))}" data-fallback="${escapeHtml(v.cover)}" alt="" decoding="async" referrerpolicy="no-referrer">`;
}

function card(v) {
  const title = escapeHtml(v.title);
  return `<li class="ob-card" data-bvid="${v.bvid}" data-year="${v.year ?? ''}" data-zone="${zoneOf(v)}">
  <a class="ob-thumb" href="${videoUrl(v)}" target="_blank">
    ${cover(v, 320, 240)}
    <span class="ob-dur">${formatDuration(v.duration)}</span>
  </a>
  <a class="ob-title" href="${videoUrl(v)}" target="_blank" title="${title}">${title}</a>
  <div class="ob-meta">UP: <a href="https://space.bilibili.com/${v.owner.mid}" target="_blank">${escapeHtml(v.owner.name)}</a></div>
  <div class="ob-meta">播放:<b>${formatCount(v.stat?.view)}</b> 弹幕:<b>${formatCount(v.stat?.danmaku)}</b></div>
  <div class="ob-meta">${dateLabel(v)}</div>
</li>`;
}

function slide(v, i) {
  return `<a class="ob-slide${i === 0 ? ' ob-on' : ''}" href="${videoUrl(v)}" target="_blank" data-bvid="${v.bvid}">
  ${cover(v, 480, 360)}
  <span class="ob-ribbon">精选</span>
  <span class="ob-slide-title">${escapeHtml(v.title)}</span>
</a>`;
}

function todayItem({ video: v, yearsAgo, days }) {
  const title = escapeHtml(v.title);
  const uploaded = new Date(v.pubdate * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' }).formatToParts(uploaded);
  const get = (type) => parts.find((p) => p.type === type).value;
  const when = days === 0 ? '的今天' : `的${get('month')}月${get('day')}日`;
  return `<li class="ob-card" data-bvid="${v.bvid}">
  <a class="ob-thumb" href="${videoUrl(v)}" target="_blank">${cover(v, 160, 120)}<span class="ob-dur">${formatDuration(v.duration)}</span></a>
  <a class="ob-title" href="${videoUrl(v)}" target="_blank" title="${title}">${title}</a>
  <div class="ob-meta ob-ago"><b>${yearsAgo}</b> 年前${when}</div>
  <div class="ob-meta">UP: <a href="https://space.bilibili.com/${v.owner.mid}" target="_blank">${escapeHtml(v.owner.name)}</a></div>
</li>`;
}

function rankItem(v, i) {
  return `<li><i>${i + 1}</i><div>
  <a href="${videoUrl(v)}" target="_blank" title="${escapeHtml(v.title)}">${escapeHtml(v.title)}</a>
  <span>播放:${formatCount(v.stat?.view)}</span>
</div></li>`;
}

function listItem(v, i, order) {
  const uploaded = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(v.pubdate * 1000));
  return `<li data-bvid="${v.bvid}"><i>${i + 1}</i><div>
  <a href="${videoUrl(v)}" target="_blank" title="${escapeHtml(v.title)}">${escapeHtml(v.title)}</a>
  <span>${order === 'earliest' ? `投稿:${uploaded}` : `播放:${formatCount(v.stat?.view)}`}</span>
</div></li>`;
}

function uploader(up) {
  return `<li><a href="https://space.bilibili.com/${up.mid}" target="_blank">${escapeHtml(up.name)}</a><span>(${up.count})</span></li>`;
}
