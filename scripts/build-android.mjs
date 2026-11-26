// Build the Android app: the website from dist/site/ inside the small WebView
// shell in android/. Calls the Android SDK's command-line tools directly, with
// no Gradle, so it needs only a JDK and two SDK packages.
//
// Usage: node scripts/build-android.mjs [--site dist/site] [--out dist/old-bilibili.apk] [--debuggable]
//
// --debuggable builds a copy for trying on a phone over adb: Android marks it
// debuggable, and the app then lets Chrome's DevTools (chrome://inspect, or
// adb forward) look into its page. Never for a release.
//
// Run `npm run build` first. Needs a JDK 17 or newer (JAVA_HOME) and an
// Android SDK (ANDROID_HOME) with "platforms;android-35" and
// "build-tools;35.0.0". Homebrew's openjdk@21 and android-commandlinetools
// are found without setting either.
//
// Signs with the keystore in ANDROID_KEYSTORE, whose password is read from
// ANDROID_KEYSTORE_PASS. Without one it signs with a debug key kept in
// dist/android-debug.p12: fine for trying the app, not for releases, because
// Android only installs an update signed with the same key as the app it
// replaces.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    site: { type: 'string', default: 'dist/site' },
    out: { type: 'string' },
    debuggable: { type: 'boolean', default: false },
  },
});
values.out ??= values.debuggable ? 'dist/old-bilibili-debuggable.apk' : 'dist/old-bilibili.apk';

const firstExisting = (...paths) => paths.find((p) => p && existsSync(p));
const JAVA_HOME = firstExisting(process.env.JAVA_HOME, '/opt/homebrew/opt/openjdk@21', '/opt/homebrew/opt/openjdk');
const SDK = firstExisting(process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, '/opt/homebrew/share/android-commandlinetools');
if (!JAVA_HOME) throw new Error('No JDK found; set JAVA_HOME');
if (!SDK) throw new Error('No Android SDK found; set ANDROID_HOME');
const TOOLS = join(SDK, 'build-tools', '35.0.0');
const ANDROID_JAR = join(SDK, 'platforms', 'android-35', 'android.jar');
for (const p of [TOOLS, ANDROID_JAR]) {
  if (!existsSync(p)) throw new Error(`${p} is missing; install it with sdkmanager "platforms;android-35" "build-tools;35.0.0"`);
}
if (!existsSync(join(values.site, 'index.html'))) throw new Error(`${values.site} has no site; run npm run build first`);

const env = { ...process.env, JAVA_HOME, PATH: `${join(JAVA_HOME, 'bin')}:${process.env.PATH}` };
const run = (cmd, args) => execFileSync(cmd, args, { env, stdio: ['ignore', 'inherit', 'inherit'] });
const tool = (name) => join(TOOLS, name);
const jdk = (name) => join(JAVA_HOME, 'bin', name);

// 0.3.0 → 300, 1.2.3 → 10203: Android needs a number that grows with each release.
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const [major, minor, patch] = version.split('.').map(Number);
const versionCode = major * 10000 + minor * 100 + patch;

const work = 'dist/android-build';
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, 'classes'), { recursive: true });
mkdirSync(join(work, 'dex'), { recursive: true });
cpSync(values.site, join(work, 'assets', 'site'), { recursive: true });

// Resources and manifest, with the site as assets.
run(tool('aapt2'), ['compile', '--dir', 'android/res', '-o', join(work, 'res.zip')]);
run(tool('aapt2'), [
  'link', '-o', join(work, 'unsigned.apk'), '-I', ANDROID_JAR,
  '--manifest', 'android/AndroidManifest.xml', '-A', join(work, 'assets'),
  '--min-sdk-version', '24', '--target-sdk-version', '35',
  '--version-code', String(versionCode), '--version-name', version,
  ...(values.debuggable ? ['--debug-mode'] : []),
  join(work, 'res.zip'),
]);

// Code.
const sources = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (p.endsWith('.java')) sources.push(p);
  }
};
walk('android/src');
run(jdk('javac'), ['--release', '11', '-classpath', ANDROID_JAR, '-d', join(work, 'classes'), ...sources]);
const classes = [];
const walkClasses = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walkClasses(p);
    else if (p.endsWith('.class')) classes.push(p);
  }
};
walkClasses(join(work, 'classes'));
run(tool('d8'), ['--release', '--min-api', '24', '--lib', ANDROID_JAR, '--output', join(work, 'dex'), ...classes]);
execFileSync('zip', ['-q', '-j', resolve(work, 'unsigned.apk'), resolve(work, 'dex', 'classes.dex')]);

// Align and sign.
run(tool('zipalign'), ['-P', '16', '-f', '4', join(work, 'unsigned.apk'), join(work, 'aligned.apk')]);
let keystore = process.env.ANDROID_KEYSTORE;
let pass = 'env:ANDROID_KEYSTORE_PASS';
if (!keystore) {
  keystore = 'dist/android-debug.p12';
  pass = 'pass:android';
  if (!existsSync(keystore)) {
    run(jdk('keytool'), [
      '-genkeypair', '-keystore', keystore, '-storetype', 'PKCS12', '-storepass', 'android',
      '-alias', 'debug', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
      '-dname', 'CN=old bilibili debug',
    ]);
  }
  console.log('signing with the debug key (set ANDROID_KEYSTORE for a release)');
}
run(tool('apksigner'), ['sign', '--ks', keystore, '--ks-pass', pass, '--out', values.out, join(work, 'aligned.apk')]);
run(tool('apksigner'), ['verify', values.out]);
console.log(`wrote ${values.out} (version ${version}, code ${versionCode})`);
