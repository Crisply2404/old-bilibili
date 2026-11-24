// Draws the app icons in src/site/icons/ from src/site/icon.svg, and a PNG
// copy of the tab icon for browsers that cannot show src/favicon.svg. Headless
// Chrome does the drawing, so the icon's fonts come out as the browser shows
// them; the PNGs are kept in the repository so building needs no browser.
//
// Usage: node scripts/icons.mjs   (again whenever icon.svg or favicon.svg changes)
import { readFileSync, writeFileSync } from 'node:fs';
import { launch } from './lib/chrome.mjs';

const appIcon = readFileSync('src/site/icon.svg', 'utf8');
// "rounded" icons are for places that show the picture as it is (a desktop
// install, the browser's app list); the square ones are for phones, which
// cut icons to their own shape.
const icons = [
  { file: 'icon-192.png', size: 192, rounded: true },
  { file: 'icon-512.png', size: 512, rounded: true },
  { file: 'maskable-192.png', size: 192 },
  { file: 'maskable-512.png', size: 512 },
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'favicon-32.png', size: 32, svg: readFileSync('src/favicon.svg', 'utf8') },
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
    writeFileSync(`src/site/icons/${file}`, Buffer.from(data, 'base64'));
    console.log(`wrote src/site/icons/${file}`);
  }
} finally {
  await browser.close();
}
