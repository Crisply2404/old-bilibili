// Build the userscript and the website from src/ and a pool file.
//
// Usage: node scripts/build.mjs [--pool pool/local/pool.json] [--dist dist]
//
// Writes <dist>/old-bilibili.user.js and the static site in <dist>/site/.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    pool: { type: 'string', default: 'pool/local/pool.json' },
    dist: { type: 'string', default: 'dist' },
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

const read = (file) => readFileSync(file, 'utf8');
// The sources are ES modules so the tests can import them; in the bundles
// they become plain code inside one function scope.
const strip = (file) =>
  read(file)
    .replace(/^import[\s\S]*?from\s+'[^']+';$/gm, '')
    .replace(/^export /gm, '');
const constant = (name, value) => `const ${name} = ${JSON.stringify(value)};`;
const POOL = constant('POOL', pool);
const LOGO = constant('LOGO', read('src/logo.svg').trim());
const TV = constant('TV', read('src/tv.svg').trim());

mkdirSync(values.dist, { recursive: true });

// The userscript.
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
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/en/video/*
// @run-at       document-start
// @grant        none
// @sandbox      raw
// @inject-into  page
// ==/UserScript==
`;
const userscript = `(() => {
'use strict';
${POOL}
${constant('STYLE', read('src/style.css'))}
${constant('VIDEO_STYLE', read('src/video.css'))}
${LOGO}
${TV}
${constant('FAVICON', `data:image/svg+xml,${encodeURIComponent(read('src/favicon.svg').trim())}`)}
${strip('src/core.js')}
// The @match lines are broad enough to reach a few pages that are neither the
// homepage nor a video page (/zh-Hans/video/..., for one); do nothing there.
if (!isHomePage(location.href) && !videoPageOf(location.href)) return;
// Run once per page. Writing the new document can make some injectors run
// the script again in the same window, which would stop that document too.
if (window.__oldBilibili) return;
window.__oldBilibili = true;
${strip('src/words.js')}
${strip('src/page.js')}
${strip('src/video.js')}
${strip('src/userscript.js')}
})();
`;
const scriptOut = join(values.dist, 'old-bilibili.user.js');
writeFileSync(scriptOut, header + userscript);
console.log(`wrote ${scriptOut} with ${pool.length} videos`);

// The website: a static folder that works from any path, so it can be served
// from a project page such as https://<user>.github.io/old-bilibili/.
const site = join(values.dist, 'site');
rmSync(site, { recursive: true, force: true });
mkdirSync(join(site, 'icons'), { recursive: true });
writeFileSync(join(site, 'app.js'), `(() => {
'use strict';
${POOL}
${LOGO}
${TV}
${strip('src/core.js')}
${strip('src/words.js')}
${strip('src/page.js')}
${strip('src/site/app.js')}
})();
`);
cpSync('src/style.css', join(site, 'style.css'));
cpSync('src/favicon.svg', join(site, 'favicon.svg'));
cpSync('src/site/index.html', join(site, 'index.html'));
cpSync('src/site/manifest.webmanifest', join(site, 'manifest.webmanifest'));
cpSync('src/site/icons', join(site, 'icons'), { recursive: true });

// The service worker stores every file of this build under a name taken from
// their contents, so a new build replaces the stored copy as a whole.
const files = ['index.html', 'app.js', 'style.css', 'favicon.svg', 'manifest.webmanifest',
  ...readdirSync(join(site, 'icons')).map((f) => `icons/${f}`)];
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(site, f)));
const version = hash.digest('hex').slice(0, 12);
const sw = read('src/site/sw.js')
  .replace("const VERSION = 'dev';", constant('VERSION', version))
  .replace('const FILES = [];', constant('FILES', ['./', ...files]));
if (!sw.includes(version) || sw.includes('const FILES = [];')) {
  throw new Error('src/site/sw.js no longer has the VERSION and FILES lines the build fills in');
}
writeFileSync(join(site, 'sw.js'), sw);
console.log(`wrote ${site}/ (version ${version})`);
