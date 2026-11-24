// Drives a throwaway headless Chrome over the DevTools protocol, for the
// end-to-end checks and for drawing the app icons. Uses Node's built-in
// WebSocket, so nothing needs installing. Set CHROME to the browser binary if
// it is not at the macOS default path.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts Chrome with an empty profile and connects to its first tab.
 * Returns { send, evaluate, on, close }: `send` calls a protocol method,
 * `evaluate` runs an expression in the page and returns its value, and `on`
 * listens for a protocol event.
 */
export async function launch({ width = 1280, height = 900 } = {}) {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), 'old-bilibili-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--lang=zh-CN', `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });
  const close = async () => {
    chrome.kill();
    await sleep(500);
    rmSync(profile, { recursive: true, force: true });
  };

  let targets;
  for (let i = 0; i < 150 && !targets; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    } catch {
      await sleep(200);
    }
  }
  if (!targets) {
    await close();
    throw new Error(`Chrome did not start (${CHROME})`);
  }

  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method) {
      for (const fn of listeners.get(m.method) ?? []) fn(m.params);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const on = (method, fn) => listeners.set(method, [...(listeners.get(method) ?? []), fn]);

  return {
    send, evaluate, on,
    close: async () => {
      ws.close();
      await close();
    },
  };
}

/** Collects pass/fail lines for a check script. */
export function checker() {
  const failures = [];
  return {
    check(ok, message) {
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
      if (!ok) failures.push(message);
    },
    finish() {
      if (failures.length) {
        console.error(`${failures.length} check(s) failed`);
        process.exit(1);
      }
    },
  };
}

/** Ends the process if a check hangs, for example on a page that never paints. */
export function watchdog(ms, onTimeout) {
  setTimeout(async () => {
    console.error(`FAIL the check did not finish within ${ms / 1000} seconds`);
    await onTimeout?.();
    process.exit(1);
  }, ms).unref();
}
