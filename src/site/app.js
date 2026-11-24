// The website's entry point. It draws the same page as the userscript, with
// a top bar that links into Bilibili, and registers a service worker so the
// site can be added to a phone's home screen and opens without a network.
import { pageHtml, startPage, bilibiliLinks } from '../page.js';

/* global POOL, LOGO, TV */
document.body.innerHTML = pageHtml(POOL, {
  logo: LOGO,
  tv: TV,
  topLeft: '<a href="https://www.bilibili.com/" target="_blank">哔哩哔哩主站</a>',
  topRight: bilibiliLinks(),
});
startPage(document.body, POOL);

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // The page works the same without it; it just needs the network.
  });
}
