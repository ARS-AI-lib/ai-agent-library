// Screenshot helper for the user guide (2026-12-01). Drives a headless Chrome over the DevTools
// protocol (Node's built-in WebSocket; no npm dependency) against the LOCAL app + emulators.
//
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
//     --remote-debugging-port=9333 --user-data-dir=/tmp/guide-chrome about:blank &
//   node -e "require('./scripts/guide-shoot.cjs').connect().then(async (s) => { ... })"
//
// shot() writes docs/user-guide/img/<id>.webp and upserts docs/user-guide/shots.json. Callout
// positions are measured from the real elements (percent of the image), so they never drift.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'docs', 'user-guide');
const IMG = path.join(__dirname, '..', 'public', 'guide-static', 'img');
const MANIFEST = path.join(ROOT, 'shots.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(port = 9333) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    }
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  // Finds the smallest visible element matching `sel` whose text contains `text`.
  const FIND = `(sel, text, nth) => {
    const els = [...document.querySelectorAll(sel || '*')].filter((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      if (text == null) return true;
      return (e.innerText || e.getAttribute('aria-label') || e.value || '').trim().includes(text);
    });
    const leaf = els.filter((e) => !els.some((o) => o !== e && e.contains(o)));
    return leaf[nth || 0] || null;
  }`;
  const rectOf = async (sel, text, nth = 0) => ev(`(() => { const f = ${FIND}; const e = f(${JSON.stringify(sel)}, ${JSON.stringify(text ?? null)}, ${nth}); if (!e) return null; e.scrollIntoView({block:'nearest'}); const r = e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; })()`);

  const api = {
    send, ev, sleep, rectOf,
    async goto(url) { await send('Page.navigate', { url }); await sleep(1500); },
    async waitFor(sel, text, ms = 15000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (await rectOf(sel, text)) return true; await sleep(250); }
      throw new Error(`timeout waiting for ${sel} ${text ?? ''}`);
    },
    async click(sel, text, nth = 0) {
      const r = await rectOf(sel, text, nth);
      if (!r) throw new Error(`click: not found ${sel} ${text ?? ''}`);
      const x = r.x + r.w / 2, y = r.y + r.h / 2;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(400);
    },
    async clickRect(r) {
      const x = r.x + r.w / 2, y = r.y + r.h / 2;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(250);
    },
    async hover(sel, text) {
      const r = await rectOf(sel, text);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + r.w / 2, y: r.y + r.h / 2 });
      await sleep(300);
    },
    async type(sel, text, value) {
      await api.click(sel, text);
      await send('Input.insertText', { text: value });
      await sleep(300);
    },
    async key(key) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
      await sleep(300);
    },
    // clip: {x,y,w,h} in CSS px, or a [sel, text] pair for an element, or null for the whole viewport.
    // callouts: [{ n, text, at: [sel, text, nth?], corner?: 'tl'|'c'|'tr' }]
    async shot(id, section, alt, { clip = null, pad = 0, callouts = [] } = {}) {
      let c = { x: 0, y: 0, w: 1440, h: 900 };
      if (clip && clip.js) {
        c = await ev(clip.js);
        if (!c) throw new Error(`shot ${id}: clip.js returned nothing`);
      } else if (Array.isArray(clip)) {
        const r = await rectOf(clip[0], clip[1]);
        if (!r) throw new Error(`shot ${id}: clip target not found`);
        c = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), w: r.w + pad * 2, h: r.h + pad * 2 };
      } else if (clip) c = clip;
      const out = [];
      for (const k of callouts) {
        const r = k.at.js ? await ev(k.at.js) : await rectOf(k.at[0], k.at[1], k.at[2] || 0);
        if (!r) throw new Error(`shot ${id}: callout target not found ${JSON.stringify(k.at)}`);
        const corner = k.corner || 'c';
        const px = corner === 'tl' ? r.x : corner === 'tr' ? r.x + r.w : r.x + r.w / 2;
        const py = corner === 'c' ? r.y + r.h / 2 : r.y;
        out.push({ n: k.n, x: +(((px - c.x) / c.w) * 100).toFixed(1), y: +(((py - c.y) / c.h) * 100).toFixed(1), text: k.text });
      }
      // captureScreenshot clips in PAGE coordinates; measurements above are viewport coordinates.
      const sc = await ev('({x: scrollX, y: scrollY})');
      const r = await send('Page.captureScreenshot', { format: 'webp', quality: 88, clip: { x: c.x + sc.x, y: c.y + sc.y, width: c.w, height: c.h, scale: 1 } });
      fs.mkdirSync(IMG, { recursive: true });
      fs.writeFileSync(path.join(IMG, `${id}.webp`), Buffer.from(r.data, 'base64'));
      const list = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : [];
      const entry = { id, section, file: `img/${id}.webp`, alt, callouts: out };
      const i = list.findIndex((s) => s.id === id);
      if (i > -1) list[i] = entry; else list.push(entry);
      fs.writeFileSync(MANIFEST, JSON.stringify(list, null, 2));
      return entry;
    },
    close() { ws.close(); },
  };
  return api;
}

module.exports = { connect };
