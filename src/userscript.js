// Runs on the Bilibili homepage at document-start. It stops the page from
// loading and draws the old-bilibili page in its place, filled from the
// bundled pool of old videos.
//
// Because Bilibili's homepage code never loads, the page makes no requests to
// Bilibili's APIs at all; the only things fetched are the video covers, from
// Bilibili's image servers, as on any Bilibili page.
import { pageHtml, startPage, bilibiliLinks, storageGet, storageSet } from './page.js';

/* global POOL, STYLE, LOGO, TV, FAVICON */
const BYPASS_KEY = 'old-bilibili:bypass-until';

function takeOver() {
  // Stop Bilibili's homepage from loading and put a document of our own in
  // its place.
  window.stop();
  const uid = userId();
  const userLinks = uid
    ? `<a href="https://space.bilibili.com/${uid}" target="_blank">我的空间</a>|
       <a href="https://space.bilibili.com/${uid}/favlist" target="_blank">收藏</a>|`
    : `<a href="https://passport.bilibili.com/login" target="_blank">登录</a>|`;
  const body = pageHtml(POOL, {
    logo: LOGO,
    tv: TV,
    topLeft: '<a href="#" data-action="modern">新版首页</a>',
    topRight: userLinks + bilibiliLinks(),
  });
  const html = document.documentElement ?? document.appendChild(document.createElement('html'));
  html.innerHTML = `<head><meta charset="utf-8"><title>old bilibili</title>
<link rel="icon" href="${FAVICON}"><style>${STYLE}</style></head><body>${body}</body>`;
  html.lang = 'zh-CN';
  startPage(document.body, POOL);

  // "新版首页" lets the viewer see today's homepage once: it sets a
  // short-lived flag and reloads, and the reload (plus any language redirect
  // after it) leaves the page alone.
  document.body.addEventListener('click', (e) => {
    if (!e.target.closest('[data-action="modern"]')) return;
    e.preventDefault();
    storageSet(sessionStorage, BYPASS_KEY, String(Date.now() + 15000));
    location.reload();
  });
}

/** The logged-in user's id, read locally from Bilibili's own cookie. */
function userId() {
  return /(?:^|;\s*)DedeUserID=(\d+)/.exec(document.cookie)?.[1] ?? null;
}

const bypassUntil = Number(storageGet(sessionStorage, BYPASS_KEY));
if (!(bypassUntil > Date.now())) takeOver();
