/* The page side of native VAP gift playback, in a real browser: the shared
   queue asks the app to play catalog VAP gifts, follows its started/ended
   events, mirrors the playback box and falls back to the page's own copy when
   the app cannot play. The app is a recorded fake; nothing is purchased. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://gift-native.fixture.test';
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960"><circle cx="270" cy="480" r="100" fill="#ea4baf"/></svg>';
const sha = letter => letter.repeat(64);
const animation = { type: 'vap', version: 1, width: 720, height: 1280, fps: 24, frames: 120, durationMs: 5000, variants: [
  { quality: 'standard', url: 'https://cdn.fixture.test/gift-animations/' + 'b'.repeat(32) + '.mp4', bytes: 4000000, sha256: sha('b'), width: 720, height: 1280, videoWidth: 1456, videoHeight: 1280, fps: 24, frames: 120, durationMs: 5000 },
] };

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [], requests = [];
  let holdWebm = false;
  const waitingWebm = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on('pageerror', error => errors.push(error.message));
    await page.route(origin + '/**', route => {
      const name = new URL(route.request().url()).pathname;
      if (name === '/app') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width"><style>html,body{margin:0}.app{width:100vw;height:100dvh}</style><div class="app"></div>' });
      requests.push(name);
      if (name.endsWith('.webm')) {
        if (holdWebm) { waitingWebm.push(route); return; }
        return route.fulfill({ status: 404, body: '' });
      }
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'image/svg+xml', body: svg });
    });
    await page.goto(origin + '/app');
    await page.addStyleTag({ content: fs.readFileSync(path.join(root, 'web/gift-art.css'), 'utf8') });
    await page.evaluate(({ origin, animation }) => {
      const handlers = {};
      window.__sent = [];
      window.Native = { on(type, fn) { (handlers[type] ||= []).push(fn); }, send(type, data) { __sent.push({ type, data: JSON.parse(JSON.stringify(data)) }); }, receive(type, data) { (handlers[type] || []).forEach(fn => fn(data)); } };
      window.ZIMI_NATIVE_GIFTS = true;
      window.giftSourceUrl = raw => { try { return new URL(raw).href; } catch { return ''; } };
      window.Home = { gifts: [
        { id: 'g1', name: 'Rose', coins: 10, mediaUrl: origin + '/rose.webm', animation },
        { id: 'g2', name: 'Kiss', coins: 5, mediaUrl: origin + '/kiss.svg' },
      ] };
      window.__events = []; window.__obstructed = false;
    }, { origin, animation });
    await page.addScriptTag({ content: fs.readFileSync(path.join(root, 'web/gift-video.js'), 'utf8') });
    await page.addScriptTag({ content: fs.readFileSync(path.join(root, 'web/gift-playback.js'), 'utf8') });
    await page.evaluate(origin => {
      const list = document.createElement('div');
      list.id = 'gift-list';
      list.style.cssText = 'display:flex;gap:12px;padding:12px';
      list.innerHTML = ['rose', 'kiss'].map(name => '<span id="gift-row-' + name + '" style="position:relative;display:block;width:80px;height:80px">'
        + '<img src="' + origin + '/' + name + '-cover.svg" width="80" height="80">'
        + ZimiGiftPlayback.loadingIndicator(origin + '/' + name + (name === 'rose' ? '.webm' : '.svg')) + '</span>').join('');
      document.querySelector('.app').appendChild(list);
    }, origin);
    await page.evaluate(() => {
      window.__player = ZimiGiftPlayback.create({ id: 'zr-gift-playback', className: 'zr-gift-celebration', artClass: 'zr-gift-stage-art', context: 'call', maxQueued: 3,
        available: () => true, obstructed: () => __obstructed,
        onStart: item => __events.push({ type: 'start', id: item.transferId, at: item.at, durationMs: item.durationMs }),
        onFinish: item => __events.push({ type: 'finish', id: item.transferId }) });
    });
    const sent = type => page.evaluate(type => __sent.filter(message => message.type === type), type);
    const receive = (data) => page.evaluate(data => Native.receive('gift.playback', data), data);
    const roseLoading = page.locator('#gift-row-rose [data-gift-loading]');
    const kissLoading = page.locator('#gift-row-kiss [data-gift-loading]');
    assert.equal(await roseLoading.count(), 1, 'The list uses the shared loading-indicator markup');
    assert.equal(await roseLoading.getAttribute('data-gift-loading-media'), origin + '/rose.webm');
    assert.equal(await roseLoading.isVisible(), false, 'An idle listed gift has no spinner');
    assert.equal(await kissLoading.isVisible(), false);

    // 1. A catalog VAP gift is handed to the app with the portal's box; the page downloads nothing.
    await page.evaluate(origin => __player.enqueue({ transferId: 't1', media: origin + '/rose.webm', poster: origin + '/rose-cover.svg', durationMs: 4000 }), origin);
    let [play] = await sent('gift.play');
    assert.ok(play, 'The queue asks the app to play the VAP version');
    assert.deepEqual({ ...play.data, playId: 'id' }, { playId: 'id', mediaUrl: origin + '/rose.webm', rect: { x: 0, y: 0, width: 390, height: 844 }, viewport: { width: 390, height: 844 }, hidden: false, context: 'call' });
    assert.equal(requests.includes('/rose.webm'), false, 'The page never downloads the WebM while the app plays the VAP');
    assert.deepEqual(await page.evaluate(() => ({ state: __player.active.state, portal: __player.element.dataset.state, renderer: __player.element.dataset.renderer,
      loading: !!__player.element.querySelector('[data-gift-loading]'), poster: !!__player.element.querySelector('img'), visibility: getComputedStyle(__player.element).visibility })),
      { state: 'loading', portal: 'loading', renderer: 'native', loading: false, poster: false, visibility: 'hidden' }, 'Preparing a gift adds no fullscreen poster or loading ring');
    assert.equal(await roseLoading.isVisible(), true, 'The matching listed gift shows the small spinner');
    assert.equal(await kissLoading.isVisible(), false, 'An unrelated gift remains idle');
    await page.waitForTimeout(100);
    assert.equal(await roseLoading.isVisible(), true, 'The listed spinner stays until a native first frame, not merely until the request is sent');
    await page.evaluate(() => __player.sync());
    const initialLayout = (await sent('gift.layout')).at(-1);
    if (initialLayout) assert.equal(initialLayout.data.hidden, false, 'Invisible loading UI does not obstruct the native surface');

    // 2. Native first frame: the page starts its timeline and banner at the same moment.
    await receive({ playId: play.data.playId, type: 'started', quality: 'standard', firstFrameMs: 48, durationMs: 5000 });
    assert.deepEqual(await page.evaluate(() => ({ state: __player.active.state, portal: __player.element.dataset.state, quality: __player.element.dataset.quality, loading: !!__player.element.querySelector('[data-gift-loading]'), started: __events.filter(event => event.type === 'start').length, durationMs: __player.active.durationMs })),
      { state: 'playing', portal: 'playing', quality: 'standard', loading: false, started: 1, durationMs: 5000 });
    assert.equal(await roseLoading.isVisible(), false, 'The first native frame clears the listed spinner');
    assert.equal(await page.evaluate(() => getComputedStyle(__player.element).visibility), 'visible');

    // 3. A sheet over the call hides the native layer without stopping its timeline.
    await page.evaluate(() => { __obstructed = true; __player.sync(); });
    let layouts = await sent('gift.layout');
    assert.equal(layouts.at(-1).data.hidden, true, 'An obstruction hides the native animation');
    assert.equal(await page.evaluate(() => __player.active.state), 'playing');
    await page.evaluate(() => { __obstructed = false; __player.sync(); });
    layouts = await sent('gift.layout');
    assert.equal(layouts.at(-1).data.hidden, false);
    const layoutCount = layouts.length;
    await page.evaluate(() => __player.sync());
    assert.equal((await sent('gift.layout')).length, layoutCount, 'Unchanged boxes are not sent again');

    // 4. The app's end event finishes the gift once, without a stop echo.
    await receive({ playId: play.data.playId, type: 'ended', frames: 120, dropped: 0, playedMs: 5010 });
    assert.equal(await page.evaluate(() => __player.active), null);
    assert.equal(await page.locator('#zr-gift-playback').count(), 0, 'The portal is removed');
    assert.equal(await roseLoading.isVisible(), false, 'Completion leaves no listed spinner');
    assert.equal((await sent('gift.stop')).length, 0, 'An ended play needs no stop');
    await receive({ playId: play.data.playId, type: 'ended', frames: 120, dropped: 0, playedMs: 5010 });
    assert.equal(await page.evaluate(() => __events.filter(event => event.type === 'finish').length), 1, 'A repeated native event never finishes twice');

    // 5a. In a call, a native file still downloading after the app's wait is not
    // fetched again as the larger WebM on the call's connection.
    await page.evaluate(origin => __player.enqueue({ transferId: 't-slow', media: origin + '/rose.webm', poster: origin + '/rose-cover.svg', durationMs: 4000 }), origin);
    play = (await sent('gift.play')).at(-1);
    await receive({ playId: play.data.playId, type: 'error', code: 'download-timeout', started: false });
    await page.waitForFunction(() => !__player.active);
    await page.waitForTimeout(100);
    assert.equal(requests.includes('/rose.webm'), false, 'A slow call download does not start the WebM copy');
    assert.equal(await roseLoading.isVisible(), false, 'Giving up clears the listed spinner');
    assert.equal(await page.locator('#zr-gift-playback').count(), 0);

    // 5b. A native failure before the first frame falls back to the page's own copy.
    await page.evaluate(origin => __player.enqueue({ transferId: 't2', media: origin + '/rose.webm', poster: origin + '/rose-cover.svg', durationMs: 4000 }), origin);
    play = (await sent('gift.play')).at(-1);
    assert.equal(requests.includes('/rose.webm'), false);
    holdWebm = true;
    await receive({ playId: play.data.playId, type: 'error', code: 'download-failed', started: false });
    await page.waitForFunction(() => __player.element?.dataset.renderer === 'web');
    await page.waitForFunction(() => document.querySelector('#gift-row-rose [data-gift-loading]')?.hidden === false);
    assert.equal(await roseLoading.isVisible(), true, 'A native failure keeps feedback on the listed gift while its fallback loads');
    await page.waitForTimeout(100);
    assert.ok(requests.includes('/rose.webm'), 'The page loads its WebM copy after the native failure');
    holdWebm = false;
    await Promise.all(waitingWebm.splice(0).map(route => route.fulfill({ status: 404, body: '' })));
    await page.waitForFunction(() => __player.active?.state === 'playing' || !__player.active, null, { timeout: 15000 });
    assert.equal(await roseLoading.isVisible(), false, 'Fallback success or terminal failure clears loading feedback');
    await page.evaluate(() => __player.clear());

    // Cancelling before a first frame removes list feedback and ignores late native events.
    await page.evaluate(origin => __player.enqueue({ transferId: 'cancel-loading', media: origin + '/rose.webm', durationMs: 4000 }), origin);
    const cancelled = (await sent('gift.play')).at(-1);
    assert.equal(await roseLoading.isVisible(), true);
    await page.evaluate(() => __player.clear());
    assert.equal(await roseLoading.isVisible(), false, 'Cancelling a preparing gift clears its list spinner');
    await receive({ playId: cancelled.data.playId, type: 'started', quality: 'standard', firstFrameMs: 20, durationMs: 5000 });
    assert.equal(await roseLoading.isVisible(), false, 'A stale start cannot restore cancelled feedback');
    assert.equal(await page.locator('#zr-gift-playback').count(), 0);

    // 6. Clearing during native playback stops the app's animation.
    await page.evaluate(origin => __player.enqueue({ transferId: 't3', media: origin + '/rose.webm', durationMs: 4000 }), origin);
    play = (await sent('gift.play')).at(-1);
    await receive({ playId: play.data.playId, type: 'started', quality: 'standard', firstFrameMs: 20, durationMs: 5000 });
    await page.evaluate(() => __player.clear());
    assert.equal(await roseLoading.isVisible(), false);
    assert.deepEqual((await sent('gift.stop')).at(-1).data, { playId: play.data.playId }, 'Leaving the call stops the native animation');
    await receive({ playId: play.data.playId, type: 'ended', frames: 1, dropped: 0, playedMs: 1 });
    assert.equal(await page.evaluate(() => __player.active), null);

    // 7. A newer committed call gift replaces the playing one on the native layer too.
    await page.evaluate(origin => __player.enqueue({ transferId: 't4', media: origin + '/rose.webm', durationMs: 4000 }), origin);
    const first = (await sent('gift.play')).at(-1);
    await receive({ playId: first.data.playId, type: 'started', quality: 'standard', firstFrameMs: 20, durationMs: 5000 });
    await page.evaluate(origin => __player.enqueue({ transferId: 't5', media: origin + '/rose.webm', durationMs: 4000, priority: true }), origin);
    const second = (await sent('gift.play')).at(-1);
    assert.notEqual(second.data.playId, first.data.playId);
    assert.equal(await roseLoading.isVisible(), true, 'A replacement gift shows fresh preparation feedback');
    assert.ok((await sent('gift.stop')).some(message => message.data.playId === first.data.playId), 'The replaced animation is stopped first');
    await receive({ playId: first.data.playId, type: 'ended', frames: 1, dropped: 0, playedMs: 1 });
    assert.equal(await page.evaluate(() => __player.active.transferId), 't5', 'Events of the replaced play cannot end the new one');
    await page.evaluate(() => __player.clear());
    assert.equal(await roseLoading.isVisible(), false, 'Clearing a replacement releases its loading indicator');

    // 8. Gifts without a VAP, and reduced motion, keep page playback; preloading names only media.
    const plays = (await sent('gift.play')).length;
    await page.evaluate(origin => __player.enqueue({ transferId: 't6', media: origin + '/kiss.svg', durationMs: 300 }), origin);
    await page.waitForFunction(() => __player.active?.state === 'playing');
    assert.equal((await sent('gift.play')).length, plays, 'Artwork without a VAP version plays in the page');
    await page.evaluate(() => __player.clear());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(origin => __player.enqueue({ transferId: 't7', media: origin + '/rose.webm', poster: origin + '/rose-cover.svg', durationMs: 300 }), origin);
    assert.equal((await sent('gift.play')).length, plays, 'Reduced motion never starts a native animation');
    await page.evaluate(() => __player.clear());
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const before = requests.length;
    assert.equal(await page.evaluate(origin => ZimiGiftPlayback.preload(origin + '/rose.webm'), origin), true);
    assert.deepEqual((await sent('gift.preload')).at(-1).data, { mediaUrl: origin + '/rose.webm' });
    assert.equal(requests.length, before, 'Selecting a VAP gift preloads only the native file');

    // 9. Flood protection keeps the newest waiting animations and never touches receipts.
    await page.evaluate(origin => { for (let i = 0; i < 8; i++) __player.enqueue({ transferId: 'flood-' + i, media: origin + '/rose.webm', durationMs: 4000 }); }, origin);
    assert.equal(await page.evaluate(() => __player.queued), 3, 'At most three animations wait behind the playing one');
    await page.evaluate(() => __player.clear());
    assert.deepEqual(errors, []);
    console.log('PASS native gift web path: listed-gift loading spinner through first frame, invisible preparation portal with valid native geometry, loading cleanup on failure/end/cancel/replacement, no WebM download during native play, native timing, obstruction, fallback, reduced motion, preload and flood cap');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
