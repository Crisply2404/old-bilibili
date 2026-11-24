// Runs on the Bilibili homepage at document-start. It stops the page from
// loading and draws a homepage of its own in the style of an early-2010s
// video site, filled from the bundled pool of old videos.
//
// Because Bilibili's homepage code never loads, the page makes no requests to
// Bilibili's APIs at all; the only things fetched are the video covers, from
// Bilibili's image servers, as on any Bilibili page.
import {
  createPicker, yearTabs, topByViews, topUploaders,
  formatCount, formatDuration, dateLabel, escapeHtml, coverUrl,
} from './core.js';

/* global POOL, STYLE, LOGO, FAVICON */
const SEEN_KEY = 'old-bilibili:seen';
const BYPASS_KEY = 'old-bilibili:bypass-until';
const BATCH = 20;
const REPO = 'https://github.com/Crisply2404/old-bilibili';

function storageGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null; // storage blocked (private mode, site data off)
  }
}

function storageSet(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // Without storage the page still works; it just may repeat videos.
  }
}

function takeOver() {
  // Stop Bilibili's homepage from loading and put a document of our own in
  // its place.
  window.stop();
  const tabs = yearTabs(POOL);
  const html = document.documentElement ?? document.appendChild(document.createElement('html'));
  html.innerHTML = `<head><meta charset="utf-8"><title>old bilibili</title>
<link rel="icon" href="${FAVICON}"><style>${STYLE}</style></head><body>${layout(tabs)}</body>`;
  html.lang = 'zh-CN';
  const body = document.body;

  const loadSeen = () => {
    try {
      const list = JSON.parse(storageGet(localStorage, SEEN_KEY) ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  const picker = createPicker(POOL, {
    seen: loadSeen(),
    onSeen: (list) => storageSet(localStorage, SEEN_KEY, JSON.stringify(list)),
  });

  const grid = body.querySelector('.ob-grid');
  const heading = body.querySelector('.ob-content h2');

  // The selected year tab lives in the URL (#2011, #early), so the back
  // button and bookmarks work the way they did on old sites.
  const currentTab = () => tabs.find((t) => t.key === location.hash.slice(1)) ?? null;

  function showBatch() {
    const tab = currentTab();
    const videos = picker.next(BATCH, tab ? (v) => tab.years.includes(v.year) : undefined);
    grid.innerHTML = videos.map(card).join('');
  }

  function showView() {
    const tab = currentTab();
    heading.textContent = !tab ? '推荐视频' : tab.key === 'early' ? '更早的视频' : `${tab.label}年的视频`;
    for (const a of body.querySelectorAll('.ob-nav a')) {
      a.classList.toggle('ob-on', (a.dataset.tab ?? null) === (tab?.key ?? null));
    }
    showBatch();
  }

  body.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'more') {
      e.preventDefault();
      showBatch();
      body.querySelector('.ob-content').scrollIntoView({ block: 'start' });
    } else if (action === 'modern') {
      e.preventDefault();
      storageSet(sessionStorage, BYPASS_KEY, String(Date.now() + 15000));
      location.reload();
    }
  });
  // If a resized cover fails to load, fall back to the original image.
  body.addEventListener('error', (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.dataset.fallback && img.src !== img.dataset.fallback) {
      img.src = img.dataset.fallback;
    }
  }, true);
  window.addEventListener('hashchange', showView);
  showView();
}

/** The logged-in user's id, read locally from Bilibili's own cookie. */
function userId() {
  return /(?:^|;\s*)DedeUserID=(\d+)/.exec(document.cookie)?.[1] ?? null;
}

function layout(tabs) {
  const uid = userId();
  const userLinks = uid
    ? `<a href="https://space.bilibili.com/${uid}" target="_blank">我的空间</a>|
       <a href="https://space.bilibili.com/${uid}/favlist" target="_blank">收藏</a>|`
    : `<a href="https://passport.bilibili.com/login" target="_blank">登录</a>|`;
  const tabLinks = tabs.map((t) => `<a href="#${t.key}" data-tab="${t.key}">${t.label}</a>`).join('');

  return `
<div class="ob-topbar"><div class="ob-wrap">
  <span><a href="#" data-action="modern">新版首页</a></span>
  <span>
    ${userLinks}
    <a href="https://t.bilibili.com/" target="_blank">动态</a>|
    <a href="https://message.bilibili.com/" target="_blank">消息</a>|
    <a href="https://www.bilibili.com/history" target="_blank">历史</a>|
    <a href="https://member.bilibili.com/platform/upload/video/frame" target="_blank">投稿</a>
  </span>
</div></div>
<div class="ob-header"><div class="ob-wrap">
  <a class="ob-logo" href="#" title="old bilibili">${LOGO}</a>
  <form class="ob-search" action="https://search.bilibili.com/all" method="get" target="_blank">
    <input name="keyword" autocomplete="off"><button type="submit">搜索</button>
  </form>
</div></div>
<div class="ob-nav"><div class="ob-wrap"><a href="#">首页</a>${tabLinks}</div></div>
<div class="ob-wrap ob-main">
  <div class="ob-content">
    <div class="ob-box">
      <div class="ob-box-title"><h2>推荐视频</h2><a href="#" data-action="more">换一批</a></div>
      <ul class="ob-grid"></ul>
      <div class="ob-more-row"><button class="ob-btn" type="button" data-action="more">换一批</button></div>
    </div>
  </div>
  <div class="ob-side">
    <div class="ob-box">
      <div class="ob-box-title"><h2>排行</h2></div>
      <ol class="ob-rank">${topByViews(POOL, 10).map(rankItem).join('')}</ol>
    </div>
    <div class="ob-box">
      <div class="ob-box-title"><h2>UP主</h2></div>
      <ul class="ob-ups">${topUploaders(POOL, 16).map(uploader).join('')}</ul>
    </div>
  </div>
</div>
<div class="ob-footer"><div class="ob-wrap">old bilibili · <a href="${REPO}" target="_blank">GitHub</a></div></div>`;
}

function videoUrl(v) {
  return `https://www.bilibili.com/video/${v.bvid}`;
}

function card(v) {
  const title = escapeHtml(v.title);
  return `<li class="ob-card" data-bvid="${v.bvid}" data-year="${v.year ?? ''}">
  <a class="ob-thumb" href="${videoUrl(v)}" target="_blank">
    <img src="${escapeHtml(coverUrl(v.cover, 320, 240))}" data-fallback="${escapeHtml(v.cover)}" alt="" decoding="async">
    <span class="ob-dur">${formatDuration(v.duration)}</span>
  </a>
  <a class="ob-title" href="${videoUrl(v)}" target="_blank" title="${title}">${title}</a>
  <div class="ob-meta">UP: <a href="https://space.bilibili.com/${v.owner.mid}" target="_blank">${escapeHtml(v.owner.name)}</a></div>
  <div class="ob-meta">播放:<b>${formatCount(v.stat?.view)}</b> 弹幕:<b>${formatCount(v.stat?.danmaku)}</b></div>
  <div class="ob-meta">${dateLabel(v)}</div>
</li>`;
}

function rankItem(v, i) {
  return `<li><i>${i + 1}</i><div>
  <a href="${videoUrl(v)}" target="_blank" title="${escapeHtml(v.title)}">${escapeHtml(v.title)}</a>
  <span>播放:${formatCount(v.stat?.view)}</span>
</div></li>`;
}

function uploader(up) {
  return `<li><a href="https://space.bilibili.com/${up.mid}" target="_blank">${escapeHtml(up.name)}</a><span>(${up.count})</span></li>`;
}

// "新版首页" lets the viewer see today's homepage once: it sets a short-lived
// flag and reloads, and the reload (plus any language redirect after it)
// leaves the page alone.
const bypassUntil = Number(storageGet(sessionStorage, BYPASS_KEY));
if (!(bypassUntil > Date.now())) takeOver();
