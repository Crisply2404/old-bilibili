// The website's entry point. It draws the same page as the userscript, with
// a top bar that links into Bilibili, plays videos on a page of its own, and
// registers a service worker so the site can be added to a phone's home
// screen and opens without a network. The Android app shows this same site
// and says so in its user agent.
import { pageHtml, startPage, bilibiliLinks, playablePool } from '../page.js';

/* global POOL, LOGO, TV */
const pool = playablePool(POOL);
document.body.innerHTML = pageHtml(pool, {
  logo: LOGO,
  tv: TV,
  topLeft: '<a href="https://www.bilibili.com/" target="_blank">哔哩哔哩主站</a>',
  topRight: bilibiliLinks(),
  play: true,
});
startPage(document.body, pool, { play: true, app: / OldBilibiliApp\//.test(navigator.userAgent) });

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // The page works the same without it; it just needs the network.
  });
}
