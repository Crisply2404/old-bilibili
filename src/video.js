// The userscript's other half, on Bilibili's video pages. When the video is
// one of the pool's old videos, the page takes on the old look: old
// bilibili's header in place of Bilibili's, the old background and type, and
// in place of Bilibili's recommendations a box of old videos (the uploader's
// others and that year's from the same section) with 连播, which goes on to
// the next old video of the channel the viewer came from when this one ends.
// Bilibili's player, title, toolbar, description, comments and ads stay as
// they are, and so does every Bilibili logo.
//
// Bilibili changes videos without reloading the page, so the look comes and
// goes with the address. Old bilibili's own parts sit in shadow roots, so the
// homepage's styles and Bilibili's never reach each other's.
import {
  zoneTabs, zoneOf, createPicker, byUploader, sameZoneAndYear, homepageThen, videoPageOf, viewFromHash, channelFor,
  pickRandom, formatCount, formatDuration, escapeHtml, coverUrl,
} from './core.js';
import { headerHtml, storageGet, storageSet, loadList, SEEN_KEY, AUTOPLAY_KEY, CHANNEL_KEY } from './page.js';

const OLD_CLASS = 'ob-old-video';
const BOX_BY_UPLOADER = 6;
const BOX_SAME_YEAR = 8;
const CHECK_EVERY = 700;

const pageUrl = (v) => `https://www.bilibili.com/video/${v.bvid}/`;

/** Makes Bilibili's video pages of old videos look old, for as long as the page is open. */
export function startVideoPage(pool, { skin, style, logo, topRight }) {
  const byBvid = new Map(pool.map((v) => [v.bvid, v]));
  const byAid = new Map(pool.map((v) => [v.aid, v]));
  const tabs = zoneTabs(pool);
  const channel = channelFor(viewFromHash(storageGet(localStorage, CHANNEL_KEY) ?? '', tabs));
  const picker = createPicker(pool, {
    seen: loadList(SEEN_KEY),
    onSeen: (list) => storageSet(localStorage, SEEN_KEY, JSON.stringify(list)),
  });
  let autoplay = storageGet(localStorage, AUTOPLAY_KEY) === '1';
  let shown = null;

  const skinEl = document.createElement('style');
  skinEl.textContent = skin;
  const header = shadowHost('ob-old-header', style);
  const box = shadowHost('ob-old-box', style);

  const videoNow = () => {
    const id = videoPageOf(location.href);
    return id ? (id.bvid ? byBvid.get(id.bvid) : byAid.get(id.aid)) ?? null : null;
  };
  const pickNext = () => {
    const ok = (v) => v.bvid !== shown?.bvid;
    return picker.next(1, (v) => ok(v) && channel.include(v))[0] ?? picker.next(1, ok)[0];
  };

  function dress(v) {
    header.shadowRoot.querySelector('.ob-root').innerHTML = headerHtml(pool, {
      logo, topLeft: '<a href="https://www.bilibili.com/">old bilibili 首页</a>', topRight, home: 'https://www.bilibili.com/',
    });
    box.shadowRoot.querySelector('.ob-root').innerHTML = boxHtml(v, { pool, tabs, channel, autoplay });
    picker.see(v.bvid);
  }

  function undress() {
    document.documentElement?.classList.remove(OLD_CLASS);
    skinEl.remove();
    header.remove();
    box.remove();
  }

  /** Puts old bilibili's parts back where they go: Bilibili's page draws itself late and redraws often. */
  function place() {
    if (!document.documentElement) return;
    document.documentElement.classList.add(OLD_CLASS);
    if (!skinEl.isConnected) (document.head ?? document.documentElement).append(skinEl);
    if (!document.body) return;
    if (!header.isConnected) document.body.prepend(header);
    // Under the danmaku list, above anything else Bilibili has there (its
    // ads stay: hiding them would be taking something from Bilibili).
    if (!box.isConnected) {
      const danmaku = document.querySelector('.right-container #danmukuBox');
      const side = document.querySelector('.right-container-inner') ?? document.querySelector('.right-container');
      if (danmaku) danmaku.after(box);
      else side?.prepend(box);
    }
  }

  function update() {
    const v = videoNow();
    if (v?.bvid !== shown?.bvid) {
      shown = v;
      if (v) dress(v);
      else undress();
    }
    if (shown) place();
  }

  header.shadowRoot.addEventListener('click', (e) => {
    if (!e.target.closest('[data-action="lucky"]')) return;
    e.preventDefault();
    location.href = pageUrl(pickRandom(pool));
  });
  box.shadowRoot.addEventListener('click', (e) => {
    if (!e.target.closest('[data-action="next"]')) return;
    const next = pickNext();
    if (next) location.href = pageUrl(next);
  });
  box.shadowRoot.addEventListener('change', (e) => {
    if (e.target.dataset.action !== 'autoplay') return;
    autoplay = e.target.checked;
    storageSet(localStorage, AUTOPLAY_KEY, autoplay ? '1' : '0');
  });

  // 连播: when the video ends (its last part, for one in parts), go on to the
  // next old video. Media events do not bubble, so this listens on the way down.
  document.addEventListener('ended', (e) => {
    if (!autoplay || !shown || !(e.target instanceof HTMLMediaElement)) return;
    const parts = shown.parts ?? window.__INITIAL_STATE__?.videoData?.pages?.length ?? 1;
    const part = Number(new URL(location.href).searchParams.get('p') ?? 1);
    if (part < parts) return; // Bilibili goes on to the next part
    const next = pickNext();
    if (next) location.href = pageUrl(next);
  }, true);

  // The page is still loading at this point, perhaps without even its <html>
  // yet: put the background and type in as soon as there is somewhere to put
  // them, so Bilibili's own header never flashes up.
  setInterval(update, CHECK_EVERY);
  document.addEventListener('DOMContentLoaded', update);
  if (document.documentElement) {
    update();
  } else {
    const early = new MutationObserver(() => {
      if (!document.documentElement) return;
      early.disconnect();
      update();
    });
    early.observe(document, { childList: true });
  }
}

/** An element whose contents live in a shadow root with old bilibili's styles. */
function shadowHost(id, style) {
  const host = document.createElement('div');
  host.id = id;
  host.attachShadow({ mode: 'open' }).innerHTML = `<style>${style}
:host { display: block; color: #333; font: 12px/1.6 Tahoma, "SimSun", "宋体", "Songti SC", "STSong", serif; text-align: left; }
</style><div class="ob-root"></div>`;
  return host;
}

function boxHtml(v, { pool, tabs, channel, autoplay }) {
  const zone = zoneOf(v);
  const tab = tabs.find((t) => t.zones.includes(zone));
  const zoneName = tab?.key === zone ? tab.name : '其他';
  const then = homepageThen(v.year);
  const byUp = byUploader(pool, v, BOX_BY_UPLOADER);
  const sameYear = sameZoneAndYear(pool, v, BOX_SAME_YEAR);
  const list = (videos, empty) => (videos.length ? videos.map(boxItem).join('') : `<li class="ob-empty">${empty}</li>`);
  return `<div class="ob-box ob-vbox">
  <div class="ob-box-title"><h2>老视频<span class="ob-en">old bilibili</span></h2><a class="ob-more" href="https://www.bilibili.com/">回首页</a></div>
  <div class="ob-vabout">${v.year ?? ''} 年的${zoneName}视频 · <a href="${then.url}" target="_blank" rel="noopener">${then.year} 年的 B 站首页</a></div>
  <div class="ob-vbar">
    <button class="ob-btn" type="button" data-action="next">下一个老视频</button>
    <label class="ob-autoplay" title="放完自动换下一个老视频"><input type="checkbox" data-action="autoplay"${autoplay ? ' checked' : ''}>连播</label>
  </div>
  <div class="ob-vchannel">频道：${escapeHtml(channel.name)}</div>
  <h3>UP主的其他老视频</h3>
  <ul class="ob-mini">${list(byUp, '收录里只有这一个。')}</ul>
  <h3>${v.year ?? ''} 年的${zoneName}</h3>
  <ul class="ob-mini">${list(sameYear, '这一年这个分区没有别的了。')}</ul>
</div>`;
}

function boxItem(v) {
  const title = escapeHtml(v.title);
  const img = `<img src="${escapeHtml(coverUrl(v.cover, 160, 120))}" alt="" decoding="async" referrerpolicy="no-referrer">`;
  return `<li><a class="ob-thumb" href="${pageUrl(v)}">${img}<span class="ob-dur">${formatDuration(v.duration)}</span></a>
  <a class="ob-title" href="${pageUrl(v)}" title="${title}">${title}</a>
  <div class="ob-meta">${v.year ?? ''} 年 · 播放:<b>${formatCount(v.stat?.view)}</b></div></li>`;
}
