/* A real locally encoded VP9-alpha video exercises the production player and
   browser compositor. ffmpeg with libvpx-vp9 must be on PATH (or FFMPEG_PATH).
   All accounts, UI and media in this test are local fixtures. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const artifacts = path.join(root, 'artifacts/gift-webm');
const origin = 'https://gift-alpha.fixture.test';
const media = origin + '/processed.WEBM?signature=fixture';
const poster = origin + '/cover.svg';
const width = 160, height = 240, fps = 12, frames = 48;
const near = (actual, expected, tolerance, label) => actual.forEach((value, channel) =>
  assert.ok(Math.abs(value - expected[channel]) <= tolerance, `${label}: channel ${channel} is ${value}, expected ${expected[channel]} ± ${tolerance}`));

function createFixture() {
  fs.mkdirSync(artifacts, { recursive: true });
  const raw = Buffer.alloc(width * height * 4 * frames);
  for (let frame = 0; frame < frames; frame++) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      let rgba = [0, 0, 0, 0];
      if (y >= 70 && y < 130 && x >= 20 && x < 70) rgba = [230, 45, 130, 255];
      if (y >= 70 && y < 130 && x >= 90 && x < 140) rgba = [20, 220, 30, 255];
      if (y >= 145 && y < 180 && x >= 60 && x < 100) rgba = [255, 255, 255, 128];
      if (y >= 195 && y < 210 && x >= 20 + frame && x < 35 + frame) rgba = [240, 160, 20, 255];
      raw.set(rgba, ((frame * height + y) * width + x) * 4);
    }
  }
  const file = path.join(artifacts, 'native-alpha.webm');
  const result = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba',
    '-video_size', `${width}x${height}`, '-framerate', String(fps), '-i', 'pipe:0', '-an',
    '-c:v', 'libvpx-vp9', '-lossless', '1', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0',
    '-threads', '2', file,
  ], { input: raw, timeout: 30000, maxBuffer: 1024 * 1024, windowsHide: true });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `The real VP9-alpha fixture must encode: ${result.stderr}`);
  return fs.readFileSync(file);
}

(async () => {
  const clip = createFixture();
  const browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [], requests = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 640 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route(origin + '/**', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/app') return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
        <style>html,body{margin:0;background:#dfe4eb;color:#edf2fa;font:16px system-ui}.app{position:absolute;left:20px;top:40px;width:320px;height:480px;background:rgb(24,38,58)}header{padding:16px}button{position:absolute;left:100px;bottom:16px;width:120px;height:40px}</style>
        <main class="app"><header>Gift conversation</header><button id="control">Message</button></main>` });
      requests.push(route.request().url());
      if (url.pathname === '/broken.webm') return route.fulfill({ contentType: 'video/webm', body: 'invalid video fixture' });
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' },
        contentType: /\.webm$/i.test(url.pathname) ? 'video/webm' : 'image/svg+xml',
        body: /\.webm$/i.test(url.pathname) ? clip : '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"><circle cx="80" cy="120" r="35" fill="#e62d82"/></svg>' });
    });
    await page.goto(origin + '/app');
    await page.addStyleTag({ path: path.join(root, 'web/gift-art.css') });
    await page.evaluate(() => {
      window.Native = { on() {} };
      window.__glCalls = 0; window.__frameCallbacks = 0; window.__created = []; window.__revoked = []; window.__events = [];
      const context = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        if (/webgl/.test(type)) { __glCalls++; return null; }
        return context.call(this, type, ...args);
      };
      const callback = HTMLVideoElement.prototype.requestVideoFrameCallback;
      if (callback) HTMLVideoElement.prototype.requestVideoFrameCallback = function(...args) { __frameCallbacks++; return callback.apply(this, args); };
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = blob => { const url = create(blob); __created.push(url); return url; };
      URL.revokeObjectURL = url => { __revoked.push(url); revoke(url); };
      window.homeGiftUrl = raw => /^https:\/\//.test(raw) ? raw : '';
      window.esc = raw => raw;
    });
    await page.addScriptTag({ path: path.join(root, 'web/gift-video.js') });
    await page.addScriptTag({ path: path.join(root, 'web/gift-playback.js') });
    await page.addScriptTag({ path: path.join(root, 'web/gift-stickers.js') });
    assert.deepEqual(await page.evaluate(({ media, poster }) => ({
      video: giftIsVideo(media), cover: giftStillResource('Alpha gift', media, poster),
      missing: giftStillResource('Alpha gift', media, ''), motion: giftMotionUrl('Alpha gift', media),
    }), { media, poster }), { video: true, cover: poster, missing: '', motion: media }, 'Processed WebM remains motion-only and uses a separate still');
    await page.evaluate(({ media, poster }) => {
      window.__player = ZimiGiftPlayback.create({ id: 'zc-gift-playback', imageClass: 'zc-gift-playback-art', available: () => true,
        onFinish: item => __events.push({ id: item.transferId, at: performance.now() }) });
      __player.enqueue({ requestId: 'alpha-request', media, poster, durationMs: 100 });
    }, { media, poster });
    const video = page.locator('#zc-gift-playback[data-state="playing"] video');
    await video.waitFor();
    await page.waitForFunction(() => __player.active?.video?.currentTime > .25);
    const decoded = await video.evaluate(video => {
      window.__video = video; window.__source = video.src;
      const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d'); ctx.drawImage(video, 0, 0);
      const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
      const bounds = video.getBoundingClientRect(), control = document.getElementById('control').getBoundingClientRect();
      return { size: [video.videoWidth, video.videoHeight], duration: video.duration, rate:video.playbackRate, loop:video.loop, corner: pixel(8, 8), green: pixel(110, 100),
        pink: pixel(40, 100), partial: pixel(80, 160), fit: getComputedStyle(video).objectFit,
        bounds: [bounds.x, bounds.y, bounds.width, bounds.height], control: document.elementFromPoint(control.x + 5, control.y + 5).id,
        gl: __glCalls, callbacks: __frameCallbacks, canvas: __player.element.querySelectorAll('canvas').length };
    });
    assert.deepEqual(decoded.size, [width, height], 'Native video retains encoded dimensions');
    assert.ok(decoded.duration >= 3.9 && decoded.duration <= 4.1, 'The complete encoded timeline overrides stale receipt duration');
    assert.equal(decoded.rate,1.25,'Video plays 25 percent faster without modifying source frames');assert.equal(decoded.loop,false,'Native alpha video plays once');
    assert.equal(decoded.corner[3], 0, 'Actual decoded WebM pixels have transparent background');
    near(decoded.green, [20, 220, 30, 255], 5, 'Legitimate opaque green artwork survives without a second chroma key');
    near(decoded.pink, [230, 45, 130, 255], 5, 'Opaque artwork retains its colors');
    near(decoded.partial, [255, 255, 255, 128], 5, 'Partial alpha survives native decoding');
    assert.equal(decoded.fit, 'contain');
    assert.deepEqual(decoded.bounds, [20, 40, 320, 480], 'Transparent video fits the existing app portal');
    assert.equal(decoded.control, 'control', 'Video leaves underlying controls tappable');
    assert.equal(decoded.gl, 0, 'Processed video never requests WebGL, even when unavailable');
    assert.equal(decoded.callbacks, 0, 'Native presentation does not schedule JavaScript video frame callbacks');
    assert.equal(decoded.canvas, 0, 'Processed video creates no playback canvas');
    assert.equal(await page.locator('[data-gift-loading]').count(), 0);

    // Probe the screenshot itself: a canvas decode alone cannot prove that the
    // browser's native video layer composites its alpha over the existing UI.
    const screenshot = await page.screenshot({ path: path.join(artifacts, 'native-alpha-over-ui.png') });
    const composite = await page.evaluate(async bytes => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }));
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap, 0, 0); bitmap.close();
      const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
      return { background: pixel(36, 150), green: pixel(240, 240), partial: pixel(180, 360) };
    }, [...screenshot]);
    near(composite.background, [19, 30, 45, 255], 1, 'Transparent gift background exposes the real UI beneath the 22 percent screen dimming');
    near(composite.green, [20, 220, 30, 255], 5, 'Native video paints the opaque gift over UI');
    near(composite.partial, [137, 143, 150, 255], 6, 'Fractional alpha blends seamlessly over the dimmed UI');
    await page.evaluate(() => __player.confirm('alpha-request', 'alpha-confirmed'));
    assert.equal(await video.getAttribute('data-transfer-id'), 'alpha-confirmed');
    assert.equal(await page.evaluate(() => __player.active.video === __video && __video.src === __source), true, 'Confirmation preserves the same decoder and source');
    await page.evaluate(() => { __player.clear(); __player.clear(); });
    assert.deepEqual(await page.evaluate(() => ({ connected: __video.isConnected, paused: __video.paused, source: __video.getAttribute('src'),
      revoked: __revoked.filter(url => url === __source).length, portal: !!__player.element })),
      { connected: false, paused: true, source: null, revoked: 1, portal: false }, 'Repeated cleanup releases the native video and blob exactly once');

    await page.evaluate(({ media, poster }) => {
      window.__call = ZimiGiftPlayback.create({ id: 'zr-gift-playback', artClass: 'zr-gift-stage-art', available: () => true,
        onStart: item => { window.__callStarted = performance.now(); window.__callVideo = item.video; },
        onFinish: () => { window.__callElapsed = performance.now() - __callStarted; } });
      __call.enqueue({ transferId: 'call-alpha', media, poster, durationMs: 100 });
    }, { media, poster });
    await page.locator('#zr-gift-playback[data-state="playing"] .zr-gift-stage-art>video').waitFor();
    assert.deepEqual(await page.locator('#zr-gift-playback video').evaluate(video => {
      const box = video.getBoundingClientRect(); return [box.width, box.height, getComputedStyle(video).objectFit];
    }), [320, 480, 'contain'], 'Call playback uses the same full-surface native video placement');
    await page.locator('#zr-gift-playback').waitFor({ state: 'detached' });
    assert.ok(await page.evaluate(() => __callElapsed >= 3000 && __callElapsed < 4000), 'Playback reaches the actual video end at 1.25x despite a shorter receipt duration');
    assert.equal(await page.evaluate(() => !__callVideo.isConnected && __callVideo.paused && !__callVideo.getAttribute('src')), true);
    assert.equal(requests.filter(url => url === media).length, 1, 'Chat and call reuse original processed bytes and preserve signed queries');

    await page.evaluate(({ origin, poster }) => __player.enqueue({ transferId: 'decode-failure', media: origin + '/broken.webm', poster }), { origin, poster });
    await page.locator('#zc-gift-playback[data-state="playing"] img').waitFor();
    assert.equal(await page.locator('#zc-gift-playback video, #zc-gift-playback canvas').count(), 0, 'An undecodable processed file falls back to its still cover');
    assert.equal(await page.evaluate(() => __player.active.video), null, 'Decode failure releases the native video');
    await page.evaluate(() => __player.clear());

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(({ origin, poster }) => __player.enqueue({ transferId: 'reduced', media: origin + '/reduced.webm', poster }), { origin, poster });
    await page.locator('#zc-gift-playback[data-state="playing"] img').waitFor();
    assert.equal(await page.locator('#zc-gift-playback video, #zc-gift-playback canvas').count(), 0, 'Reduced motion displays only the still cover');
    assert.equal(requests.some(url => url.includes('/reduced.webm')), false, 'Reduced motion does not download or decode video');
    await page.evaluate(() => __player.clear());
    assert.deepEqual(errors, []);
    console.log('PASS real VP9-alpha WebM: decoded and UI-composited alpha, native resolution/timing, legitimate green preservation, zero WebGL/frame callbacks, chat/call placement, covers, reduced motion and decoder cleanup');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
