// Bundle src/ and a pool file into one userscript.
//
// Usage: node scripts/build.mjs [--pool pool/local/pool.json] [--out dist/old-bilibili.user.js]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    pool: { type: 'string', default: 'pool/local/pool.json' },
    out: { type: 'string', default: 'dist/old-bilibili.user.js' },
  },
});

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const pool = JSON.parse(readFileSync(values.pool, 'utf8'));
if (!Array.isArray(pool) || pool.length === 0) throw new Error(`${values.pool} holds no videos`);
for (const v of pool) {
  for (const key of ['bvid', 'aid', 'title', 'cover', 'duration', 'pubdate', 'owner']) {
    if (v[key] === undefined) throw new Error(`${values.pool}: ${v.bvid ?? '?'} lacks "${key}"`);
  }
  if (!(v.duration > 0) || !v.owner.name) throw new Error(`${values.pool}: ${v.bvid} has no length or uploader`);
}

// The sources are ES modules so the tests can import them; in the userscript
// they become plain code inside one function scope.
const strip = (file) =>
  readFileSync(file, 'utf8')
    .replace(/^import[\s\S]*?from\s+'[^']+';$/gm, '')
    .replace(/^export /gm, '');

const header = `// ==UserScript==
// @name         old bilibili
// @namespace    https://github.com/Crisply2404/old-bilibili
// @version      ${pkg.version}
// @match        https://www.bilibili.com/
// @match        https://www.bilibili.com/?*
// @match        https://www.bilibili.com/index.html*
// @match        https://www.bilibili.com/zh-Hans*
// @match        https://www.bilibili.com/zh-Hant*
// @match        https://www.bilibili.com/en
// @match        https://www.bilibili.com/en/
// @match        https://www.bilibili.com/en?*
// @match        https://www.bilibili.com/en/?*
// @run-at       document-start
// @grant        none
// @sandbox      raw
// @inject-into  page
// ==/UserScript==
`;

const body = `(() => {
'use strict';
const POOL = ${JSON.stringify(pool)};
const STYLE = ${JSON.stringify(readFileSync('src/style.css', 'utf8'))};
const LOGO = ${JSON.stringify(readFileSync('src/logo.svg', 'utf8').trim())};
const FAVICON = ${JSON.stringify(`data:image/svg+xml,${encodeURIComponent(readFileSync('src/favicon.svg', 'utf8').trim())}`)};
${strip('src/core.js')}
// The @match lines are broad enough to reach a few non-homepage paths
// (/zh-Hans/video/..., for one); do nothing there.
if (!isHomePage(location.href)) return;
// Run once per page. Writing the new document can make some injectors run
// the script again in the same window, which would stop that document too.
if (window.__oldBilibili) return;
window.__oldBilibili = true;
${strip('src/main.js')}
})();
`;

mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, header + body);
console.log(`wrote ${values.out} with ${pool.length} videos`);
