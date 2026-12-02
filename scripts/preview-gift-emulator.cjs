/* Local, emulator-only gift preview. Uses the installed app's shared player;
 * never sends gifts, changes account state, or calls the production API.
 * Replay stays available until the app WebView restarts or Close is pressed.
 * Usage: node scripts/preview-gift-emulator.cjs emulator-5554 [path/to/file.gif|webp]
 */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const serial = process.argv[2];
assert.match(serial || '', /^emulator-\d+$/, 'Specify an Android emulator serial; physical devices are refused.');
const source = path.resolve(process.argv.slice(3).find(value => !value.startsWith('--')) || path.join(root, '../../Golden_Rose_3.gif'));
const capture = !process.argv.includes('--no-capture');
const bytes = fs.readFileSync(source);
const contentType = ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString()) ? 'image/gif'
  : bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
assert.ok(contentType, 'The source must be a real animated GIF or WebP.');
assert.ok(bytes.length > 0 && bytes.length <= 64 * 1024 * 1024, 'GIF exceeds the app player limit.');
const expectedHash = createHash('sha256').update(bytes).digest('hex');
const transparent = path.basename(source).includes('_transparent');
const output = path.join(root, transparent ? 'artifacts/golden-rose-transparent-emulator' : 'artifacts/golden-rose-emulator');
fs.mkdirSync(output, { recursive: true });
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], { windowsHide: true, maxBuffer: 24 * 1024 * 1024 });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

class Cdp {
  constructor(url) {
    this.id = 0; this.pending = new Map(); this.errors = [];
    this.socket = new WebSocket(url);
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', () => reject(new Error('Cannot connect to the emulator WebView.')), { once: true });
    });
    this.socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.exceptionThrown') this.errors.push(message.params.exceptionDetails.text);
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id); clearTimeout(pending.timer);
      message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result);
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} timed out`)); }, 30000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  close() { this.socket.close(); }
}

function installPanel(contentType, transparent) {
  if (!window.ZimiGiftPlayback?.create) throw new Error('The installed app has no shared gift player.');
  window.__binzoGifTest?.close();
  const blob = new Blob(window.__binzoGifChunks, { type: contentType });
  delete window.__binzoGifChunks;
  const media = URL.createObjectURL(blob);
  const style = document.createElement('style');
  style.id = 'binzo-local-gif-style';
  style.textContent = `
    #binzo-local-gif-test{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#151218;color:#fff;font:14px system-ui;isolation:isolate}
    #binzo-local-gif-test[data-background=light]{background:#fff;color:#19151e}
    #binzo-local-gif-test header{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;gap:12px;flex-shrink:0}
    #binzo-local-gif-test strong{font-size:18px;display:block;font-weight:600}
    #binzo-local-gif-test small{display:block;font-size:12px;margin-top:4px;opacity:.7}
    #binzo-local-gif-stage{flex:1;min-height:0;position:relative;display:grid;place-items:center;overflow:visible}
    #binzo-local-gif-stage>img{width:100%;height:100%;min-width:0;min-height:0;object-fit:contain;position:absolute;inset:0}
    #binzo-local-gif-test footer{padding:12px 18px 18px;flex-shrink:0}
    #binzo-local-gif-test button{font:600 14px system-ui;min-height:44px;padding:10px 16px;border:1px solid #8886;border-radius:10px;background:transparent;color:inherit;cursor:pointer}
    #binzo-local-gif-controls{display:flex;gap:10px}
    #binzo-local-gif-controls button{flex:1}
    #binzo-local-gif-test button[data-action=replay]{background:#bf0c72;border-color:#bf0c72;color:white}
    #binzo-local-gif-status{margin:0 0 10px;font-size:12px;min-height:18px;opacity:.8}
    #binzo-local-gif-player{position:fixed;inset:auto;z-index:2147483001;display:flex;align-items:center;justify-content:center;overflow:visible;pointer-events:none!important;background:transparent!important;border:0;border-radius:0;animation:none;filter:none;box-shadow:none;padding:0}
    #binzo-local-gif-player[hidden]{display:none}
    #binzo-local-gif-player>img{display:block;width:100%;height:100%;min-width:0;min-height:0;max-width:none;max-height:none;object-fit:contain;object-position:center;background:transparent;border:0;border-radius:0;animation:none;filter:none;box-shadow:none;opacity:1}
  `;
  document.head.appendChild(style);
  const panel = document.createElement('section');
  panel.id = 'binzo-local-gif-test'; panel.dataset.background = 'dark';
  panel.setAttribute('aria-label', 'Golden Rose local gift test');
  panel.innerHTML = '<header><div><strong>Golden Rose</strong><small>Local gift test · 4.04 seconds</small></div><button type="button" data-action="close">Close</button></header><div id="binzo-local-gif-stage"></div><footer><p id="binzo-local-gif-status" aria-live="polite">Ready to play the original GIF</p><div id="binzo-local-gif-controls"><button type="button" data-action="replay">Replay gift</button><button type="button" data-action="theme">Light background</button></div></footer>';
  if (transparent) panel.querySelector('small').textContent = 'Transparent background · 4.04 seconds';
  document.body.appendChild(panel);
  const stage = panel.querySelector('#binzo-local-gif-stage'), status = panel.querySelector('#binzo-local-gif-status');
  const events = [], samples = [];
  let sequence = 0, closed = false, frameTick = null, lastFrame = 0, currentSample;
  const stopMeasure = () => { if (frameTick !== null) cancelAnimationFrame(frameTick); frameTick = null; };
  const measure = timestamp => {
    if (lastFrame && currentSample) currentSample.frameGaps.push(timestamp - lastFrame);
    lastFrame = timestamp; frameTick = requestAnimationFrame(measure);
  };
  const poster = new Image(); poster.alt = 'Golden Rose'; poster.hidden = true;
  stage.appendChild(poster);
  const player = window.ZimiGiftPlayback.create({
    id: 'binzo-local-gif-player', imageClass: 'binzo-local-gif-art',
    bounds: () => stage.getBoundingClientRect(),
    available: () => !closed && panel.isConnected && !document.hidden,
    onLoading: item => { poster.hidden = true; status.textContent = 'Loading gift…'; events.push({ type: 'loading', id: item.transferId, at: performance.now() }); },
    onStart: item => {
      stopMeasure(); lastFrame = 0;
      currentSample = { id: item.transferId, started: performance.now(), frameGaps: [] }; samples.push(currentSample);
      frameTick = requestAnimationFrame(measure);
      status.textContent = transparent ? 'Playing transparent animation' : 'Playing original GIF';
      events.push({ type: 'start', id: item.transferId, at: performance.now(), width: item.image.naturalWidth, height: item.image.naturalHeight });
      // Retain a still after playback so the test stays visible for the user.
      try { const canvas = document.createElement('canvas'); canvas.width = 360; canvas.height = 640; canvas.getContext('2d').drawImage(item.image, 0, 0, 360, 640); poster.src = canvas.toDataURL('image/png'); } catch {}
    },
    onFinish: item => {
      stopMeasure();
      if (currentSample?.id === item.transferId) currentSample.finished = performance.now();
      poster.hidden = !poster.src;
      status.textContent = 'Finished · tap Replay gift to play again';
      events.push({ type: 'finish', id: item.transferId, at: performance.now() });
    },
    onClear: () => stopMeasure(),
  });
  function replay() {
    player.clear(); poster.hidden = true;
    const id = `emulator-gif-${++sequence}`;
    player.enqueue({ media, durationMs: 4040, transferId: id, emoji: '🌹' });
    return id;
  }
  function setTheme(theme) {
    panel.dataset.background = theme === 'light' ? 'light' : 'dark';
    panel.querySelector('[data-action=theme]').textContent = panel.dataset.background === 'dark' ? 'Light background' : 'Dark background';
  }
  function close() { closed = true; player.clear(true); URL.revokeObjectURL(media); panel.remove(); style.remove(); delete window.__binzoGifTest; }
  panel.querySelector('[data-action=replay]').addEventListener('click', replay);
  panel.querySelector('[data-action=theme]').addEventListener('click', () => setTheme(panel.dataset.background === 'dark' ? 'light' : 'dark'));
  panel.querySelector('[data-action=close]').addEventListener('click', close);
  document.addEventListener('visibilitychange', () => { if (closed) return; if (document.hidden) { player.clear(); poster.hidden = false; status.textContent = 'Paused · tap Replay gift'; } });
  window.__binzoGifTest = { player, events, samples, replay, setTheme, close, bytes: blob.size, blob };
  return { bytes: blob.size, width: stage.clientWidth, height: stage.clientHeight };
}

(async () => {
  assert.equal(adb('shell', 'getprop', 'ro.kernel.qemu').toString().trim(), '1', 'Target must be an emulator.');
  const pid = adb('shell', 'pidof', 'com.aurora.liveapp').toString().trim();
  assert.match(pid, /^\d+$/, 'Launch the BinzoLive debug app in the emulator first.');
  const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`).toString().trim();
  let client;
  try {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const target = pages.find(item => item.type === 'page' && item.webSocketDebuggerUrl);
    assert.ok(target, 'No debuggable app WebView found.');
    client = new Cdp(target.webSocketDebuggerUrl); await client.send('Runtime.enable');
    const environment = await client.evaluate(`({player:typeof window.ZimiGiftPlayback?.create,visible:!document.hidden,activeCall:typeof S!=='undefined'&&Boolean(S.bgCall||['call','hcall','voice','dial','dialback','ring','incoming','switch'].includes(S.v)),userAgent:navigator.userAgent})`);
    assert.equal(environment.player, 'function'); assert.equal(environment.visible, true);
    assert.equal(environment.activeCall, false, 'An active call must finish before opening this full-screen local test.');
    const installed = adb('shell', 'dumpsys', 'package', 'com.aurora.liveapp').toString();
    const versionName = installed.match(/versionName=([^\s]+)/)?.[1];
    const versionCode = Number(installed.match(/versionCode=(\d+)/)?.[1]);
    adb('shell', 'mkdir', '-p', '/sdcard/Download/BinzoGiftTest');
    adb('push', source, '/sdcard/Download/BinzoGiftTest/' + (transparent ? 'Golden_Rose_3_transparent' : 'Golden_Rose_3') + (contentType === 'image/gif' ? '.gif' : '.webp'));
    const existingHash = await client.evaluate(`(async()=>window.__binzoGifTest?.blob?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await __binzoGifTest.blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join(''):null)()`);
    if (existingHash === expectedHash) {
      await client.evaluate(`__binzoGifTest.player.clear(true); __binzoGifTest.events.length=0; __binzoGifTest.samples.length=0; true`);
    } else {
      await client.evaluate('window.__binzoGifChunks=[]; true');
      for (let offset = 0; offset < bytes.length; offset += 384 * 1024) {
        const chunk = bytes.subarray(offset, offset + 384 * 1024).toString('base64');
        await client.evaluate(`window.__binzoGifChunks.push(Uint8Array.from(atob(${JSON.stringify(chunk)}),c=>c.charCodeAt(0))); true`);
      }
      const panel = await client.evaluate(`(${installPanel.toString()})(${JSON.stringify(contentType)},${transparent})`);
      assert.equal(panel.bytes, bytes.length);
    }
    const actualHash = await client.evaluate(`(async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await __binzoGifTest.blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join(''))()`);
    assert.equal(actualHash, expectedHash, 'The app must receive the exact original GIF bytes.');
    console.log(JSON.stringify({ installed: true, serial, versionName, versionCode, bytes: bytes.length, sha256: actualHash }));
    async function waitFor(expression, timeout = 15000) {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) { if (await client.evaluate(expression)) return; await sleep(80); }
      throw new Error('Emulator GIF playback did not reach the expected state.');
    }
    const screenshots = [], frameChanges = [];
    // A local preview must get out of the way if a real call arrives.
    await client.evaluate(`(()=>{const test=__binzoGifTest;if(!test.guard){test.guard=setInterval(()=>{if(window.__binzoGifTest!==test||!document.getElementById('binzo-local-gif-test')){clearInterval(test.guard);return}if(typeof S!=='undefined'&&(S.bgCall||['call','hcall','voice','dial','dialback','ring','incoming','switch'].includes(S.v))){clearInterval(test.guard);test.close()}},250)}return true})()`);
    for (const theme of ['dark', 'light', 'dark']) {
      await client.evaluate(`__binzoGifTest.setTheme(${JSON.stringify(theme)}); __binzoGifTest.replay()`);
      await waitFor(`__binzoGifTest.player.active?.state==='playing'`);
      await sleep(650);
      if (capture) {
        const index = frameChanges.length + 1;
        const early = Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
        const earlyName = `${theme}-${index}-early.png`;
        fs.writeFileSync(path.join(output, earlyName), early); screenshots.push(earlyName);
        await sleep(1200);
        const late = Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
        const lateName = `${theme}-${index}-late.png`;
        fs.writeFileSync(path.join(output, lateName), late); screenshots.push(lateName);
        frameChanges.push({ theme, changed: !early.equals(late) });
      }
      await waitFor(`!__binzoGifTest.player.active`, 10000);
    }
    const result = await client.evaluate(`(()=>{const q=__binzoGifTest;return {events:q.events,samples:q.samples.map(s=>{const gaps=[...s.frameGaps].sort((a,b)=>a-b);return{id:s.id,durationMs:s.finished-s.started,displayTicks:gaps.length,p95DisplayGapMs:gaps[Math.floor(gaps.length*.95)]||0,maxDisplayGapMs:gaps.at(-1)||0}}),portalCleaned:!document.getElementById('binzo-local-gif-player'),replayVisible:!!document.querySelector('#binzo-local-gif-test [data-action=replay]')}})()`);
    assert.equal(result.events.filter(event => event.type === 'start').length, 3);
    assert.equal(result.events.filter(event => event.type === 'finish').length, 3);
    for (const sample of result.samples) assert.ok(sample.durationMs >= 3900 && sample.durationMs < 5500, 'Keep the full gift duration without duplicate playback.');
    assert.equal(result.portalCleaned, true); assert.equal(result.replayVisible, true);
    assert.ok(frameChanges.every(frame => frame.changed), 'Visible gift frames must change during each playback.');
    const report = { serial, versionName, versionCode, environment, source, contentType, transparent, bytes: bytes.length, sha256: actualHash, dimensions: [720, 1280], authoredDurationMs: 4040, ...result, screenshots, frameChanges, runtimeErrors: client.errors, screenshotMethod: capture ? 'App WebView CDP capture; Android private-screen protection remains enabled.' : 'No screenshots during timing measurement.', scope: 'Local supplied-animation playback in installed app; no catalog upload or financial action. Display ticks are UI responsiveness, not decoded animation FPS.' };
    fs.writeFileSync(path.join(output, capture ? 'result.json' : 'timing-without-capture.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    await client.evaluate(`__binzoGifTest.setTheme('dark'); __binzoGifTest.replay()`);
  } finally {
    client?.close();
    adb('forward', '--remove', `tcp:${port}`);
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
