// The old-bilibili homepage: its markup and what its links and buttons do.
// The userscript draws it over Bilibili's homepage and the website draws it
// on a page of its own; they pass in different top bars and share the rest.
//
// Every video links to its page on Bilibili; nothing is played here. Covers
// come from Bilibili's image servers, requested without a Referer so they
// load on any site.
import {
  createPicker, yearTabs, topByViews, topUploaders,
  formatCount, formatDuration, dateLabel, escapeHtml, coverUrl,
} from './core.js';

const SEEN_KEY = 'old-bilibili:seen';
const BATCH = 20;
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

/** Links to the parts of Bilibili a viewer reaches from the top bar. */
export function bilibiliLinks() {
  return `<a href="https://t.bilibili.com/" target="_blank">动态</a>|
    <a href="https://message.bilibili.com/" target="_blank">消息</a>|
    <a href="https://www.bilibili.com/history" target="_blank">历史</a>|
    <a href="https://member.bilibili.com/platform/upload/video/frame" target="_blank">投稿</a>`;
}

/**
 * The page's markup, to go inside <body>. `topLeft` and `topRight` are HTML
 * for the two ends of the top bar; `logo` is the logo's SVG markup.
 */
export function pageHtml(pool, { logo, topLeft, topRight }) {
  const tabLinks = yearTabs(pool).map((t) => `<a href="#${t.key}" data-tab="${t.key}">${t.label}</a>`).join('');
  return `
<div class="ob-topbar"><div class="ob-wrap"><span>${topLeft}</span><span>${topRight}</span></div></div>
<div class="ob-header"><div class="ob-wrap">
  <a class="ob-logo" href="#" title="old bilibili">${logo}</a>
  <form class="ob-search" action="https://search.bilibili.com/all" method="get" target="_blank" role="search">
    <input name="keyword" autocomplete="off" aria-label="搜索 B 站"><button type="submit">搜索</button>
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
      <ol class="ob-rank">${topByViews(pool, 10).map(rankItem).join('')}</ol>
    </div>
    <div class="ob-box">
      <div class="ob-box-title"><h2>UP主</h2></div>
      <ul class="ob-ups">${topUploaders(pool, 16).map(uploader).join('')}</ul>
    </div>
  </div>
</div>
<div class="ob-footer"><div class="ob-wrap">
  <p>非官方页面，与哔哩哔哩无关。视频都在 B 站播放，版权归原作者。</p>
  <p>old bilibili · <a href="${REPO}" target="_blank">GitHub</a> · <a href="${REPO}/issues/new" target="_blank">申请下架</a> · <a href="#" data-action="top">返回顶部</a></p>
</div></div>`;
}

/** Fills the grid and wires up the tabs and buttons of a page drawn by pageHtml. */
export function startPage(root, pool) {
  const tabs = yearTabs(pool);
  const loadSeen = () => {
    try {
      const list = JSON.parse(storageGet(localStorage, SEEN_KEY) ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  const picker = createPicker(pool, {
    seen: loadSeen(),
    onSeen: (list) => storageSet(localStorage, SEEN_KEY, JSON.stringify(list)),
  });

  const grid = root.querySelector('.ob-grid');
  const heading = root.querySelector('.ob-content h2');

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
    for (const a of root.querySelectorAll('.ob-nav a')) {
      a.classList.toggle('ob-on', (a.dataset.tab ?? null) === (tab?.key ?? null));
    }
    showBatch();
  }

  root.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'more') {
      e.preventDefault();
      showBatch();
      root.querySelector('.ob-content').scrollIntoView({ block: 'start' });
    } else if (action === 'top') {
      e.preventDefault();
      window.scrollTo(0, 0);
    }
  });
  // A cover that fails at the resized size falls back to the original image;
  // if that fails too, the frame shows a "no cover" placeholder instead.
  root.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.closest('.ob-thumb')) return;
    if (img.dataset.fallback && img.src !== img.dataset.fallback) {
      img.src = img.dataset.fallback;
    } else {
      img.closest('.ob-thumb').classList.add('ob-nocover');
    }
  }, true);
  window.addEventListener('hashchange', showView);
  showView();
}

function videoUrl(v) {
  return `https://www.bilibili.com/video/${v.bvid}`;
}

function card(v) {
  const title = escapeHtml(v.title);
  return `<li class="ob-card" data-bvid="${v.bvid}" data-year="${v.year ?? ''}">
  <a class="ob-thumb" href="${videoUrl(v)}" target="_blank">
    <img src="${escapeHtml(coverUrl(v.cover, 320, 240))}" data-fallback="${escapeHtml(v.cover)}" alt="" decoding="async" referrerpolicy="no-referrer">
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
