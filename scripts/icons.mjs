// Draws the icons from src/site/icon.svg: the website's app icons in
// src/site/icons/, a PNG copy of the tab icon for browsers that cannot show
// src/favicon.svg, and the Android launcher icon in android/res/. Headless
// Chrome does the drawing, so the icon's fonts come out as the browser shows
// them; the PNGs are kept in the repository so building needs no browser.
//
// Usage: node scripts/icons.mjs   (again whenever icon.svg or favicon.svg changes)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { launch } from './lib/chrome.mjs';

const appIcon = readFileSync('src/site/icon.svg', 'utf8');
// An Android launcher icon is two 108dp layers, of which the launcher shows
// the middle 72dp cut to its own shape. Drawing the 512px icon over the
// middle two thirds puts the picture in that window; the background layer
// runs past it (icon.svg draws its background beyond its edges for this).
const LAYER = 'viewBox="-128 -128 768 768"';
const androidLayer = (hide) => appIcon
  .replace('viewBox="0 0 512 512"', LAYER)
  .replace('<defs>', `<style>.${hide}{display:none}</style><defs>`);

// "rounded" icons are for places that show the picture as it is (a desktop
// install, the browser's app list, older Android); the square ones are for
// phones, which cut icons to their own shape.
const icons = [
  { file: 'src/site/icons/icon-192.png', size: 192, rounded: true },
  { file: 'src/site/icons/icon-512.png', size: 512, rounded: true },
  { file: 'src/site/icons/maskable-192.png', size: 192 },
  { file: 'src/site/icons/maskable-512.png', size: 512 },
  { file: 'src/site/icons/apple-touch-icon.png', size: 180 },
  { file: 'src/site/icons/favicon-32.png', size: 32, svg: readFileSync('src/favicon.svg', 'utf8') },
  { file: 'android/res/mipmap-xxxhdpi/ic_launcher.png', size: 192, rounded: true },
  { file: 'android/res/mipmap-xxxhdpi/ic_launcher_background.png', size: 432, svg: androidLayer('front') },
  { file: 'android/res/mipmap-xxxhdpi/ic_launcher_foreground.png', size: 432, svg: androidLayer('back') },
];

const browser = await launch({ width: 512, height: 512 });
try {
  const { send } = browser;
  await send('Page.enable');
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const { file, size, rounded, svg = appIcon } of icons) {
    await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    const html = `<!doctype html><body style="margin:0;background:transparent">
<div style="width:${size}px;height:${size}px;overflow:hidden;border-radius:${rounded ? '22%' : '0'}">
${svg.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</div>`;
    await send('Page.navigate', { url: `data:text/html;charset=utf-8,${encodeURIComponent(html)}` });
    await new Promise((r) => setTimeout(r, 400));
    const { data } = await send('Page.captureScreenshot', {
      format: 'png', clip: { x: 0, y: 0, width: size, height: size, scale: 1 },
    });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`wrote ${file}`);
  }
} finally {
  await browser.close();
}
