/* Exercise the shipped WebView with the supplied green-screen MP4 and mock
   receipts. No real account, gift or balance is changed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const clip = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../Gifts/Pink_rose_bouquet.mp4'));
const cover = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=', 'base64');
const origin = 'https://gift-video.fixture.test';
const id = value => value.toString(16).padStart(24, '0');
const member = { id: id(1), name: 'Member', role: 'sender', serverRole: 'user', isPhoneVerified: true };
const host = { id: id(2), name: 'Host', role: 'host', serverRole: 'host', hostStatus: 'approved', isPhoneVerified: true, isVerifiedHost: true, verified: true, online: true, availableForCall: true };
const gift = { id: id(3), name: 'Pink Rose Bouquet', emoji: '🌹', coins: 5, mediaUrl: origin + '/rose.mp4', coverUrl: origin + '/cover.png', durationMs: 8000 };
const callId = id(4);
const receive = (page, type, data) => page.evaluate(message => Native.receive(message), { type, data });
const pageErrors = [];

async function open(browser, account, reducedMotion = 'no-preference', options = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion });
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route(/^https?:\/\//, route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/unavailable.mp4') return route.abort('blockedbyresponse');
    const video = url.pathname.endsWith('.mp4');
    return route.fulfill({
      contentType: video ? 'video/mp4' : 'image/png',
      headers: { 'access-control-allow-origin': '*' },
      body: video ? clip : cover,
    });
  });
  await page.addInitScript(options => {
    window.__sent = [];
    window.__giftVideoStats = [];
    window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) };
    if (options.rafOnly) {
      Object.defineProperty(HTMLVideoElement.prototype, 'requestVideoFrameCallback', { configurable: true, value: undefined });
      Object.defineProperty(HTMLVideoElement.prototype, 'cancelVideoFrameCallback', { configurable: true, value: undefined });
    }
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (options.noWebGL && this.dataset.mediaUrl && /webgl/.test(type)) return null;
      return getContext.call(this, type, ...args);
    };
    const upload = WebGLRenderingContext.prototype.texImage2D;
    WebGLRenderingContext.prototype.texImage2D = function(...args) {
      const result = upload.apply(this, args), video = args.at(-1);
      if (this.canvas.dataset.mediaUrl && video instanceof HTMLVideoElement) {
        let stats = window.__giftVideoStats.find(item => item.canvas === this.canvas);
        if (!stats) {
          stats = { canvas: this.canvas, video, uploads: [], draws: 0 };
          window.__giftVideoStats.push(stats);
        }
        stats.uploads.push({ decoded: video.getVideoPlaybackQuality?.().totalVideoFrames ?? video.webkitDecodedFrameCount, time: video.currentTime });
      }
      return result;
    };
    const draw = WebGLRenderingContext.prototype.drawArrays;
    WebGLRenderingContext.prototype.drawArrays = function(...args) {
      draw.apply(this, args);
      if (!this.canvas.dataset.mediaUrl) return;
      const stats = window.__giftVideoStats.find(item => item.canvas === this.canvas);
      if (stats) stats.draws++;
      // One pixel probe verifies the matte without synchronously reading every
      // video frame back to the CPU during the upload-scheduling checks.
      if (stats?.draws > 1) return;
      const corner = new Uint8Array(4), center = new Uint8Array(4);
      this.readPixels(8, 8, 1, 1, this.RGBA, this.UNSIGNED_BYTE, corner);
      this.readPixels(this.canvas.width / 2, this.canvas.height / 2, 1, 1, this.RGBA, this.UNSIGNED_BYTE, center);
      window.__giftPixels = { corner: [...corner], center: [...center] };
    };
  }, options);
  await page.goto(pathToFileURL(path.join(__dirname, '../assets/aurora.html')).href);
  await receive(page, 'session', { user: account, verification: account === host ? 'verified' : 'none', requiresOnboarding: false });
  await receive(page, 'data.home', { hosts: [host], stage: [], featured: null, total: 1, page: 1 });
  await receive(page, 'wallet.balance', { coins: 100, earningsPaise: 0, diamondUnits: 0, diamondScale: 1000000 });
  await receive(page, 'data.catalog', { gifts: [gift], packs: [] });
  return page;
}

async function expectKeyedVideo(page, stage, transferId) {
  const canvas = page.locator(`#${stage}[data-state="playing"] canvas[data-transfer-id="${transferId}"]`);
  await canvas.waitFor();
  assert.equal(await canvas.evaluate(el => getComputedStyle(el).objectFit), 'contain');
  const geometry = await canvas.evaluate(el => {
    const video = window.__giftVideoStats.find(item => item.canvas === el)?.video;
    const stage = el.closest('[data-state="playing"]'), overlay = getComputedStyle(stage);
    return { canvas: [el.width, el.height], video: [video?.videoWidth, video?.videoHeight], rate:video?.playbackRate,loop:video?.loop,
      pointerEvents: overlay.pointerEvents, backgroundColor: overlay.backgroundColor, backgroundImage: overlay.backgroundImage };
  });
  assert.ok(geometry.video.every(size => size > 0), 'The original MP4 has decoded native dimensions');
  assert.deepEqual(geometry.canvas, geometry.video, 'The compositor keeps the actual video resolution');
  assert.equal(geometry.rate,1.25,'Legacy MP4 plays 25 percent faster');assert.equal(geometry.loop,false,'Legacy MP4 never repeats');
  assert.equal(geometry.pointerEvents, 'none', 'Gift playback never captures call or chat controls');
  // Playing gifts lightly dim the screen behind them (web/gift-art.css, 2026-12-01).
  assert.ok(['rgba(0, 0, 0, 0)', 'transparent', 'rgba(0, 0, 0, 0.22)'].includes(geometry.backgroundColor), 'The overlay has no opaque background: ' + geometry.backgroundColor);
  assert.equal(geometry.backgroundImage, 'none', 'The overlay adds no backdrop');
  await page.waitForFunction(() => __giftPixels?.corner[3] === 0 && __giftPixels.center[3] > 200 && __giftPixels.center[0] > __giftPixels.center[1]);
}

async function enqueueFixture(page, transferId) {
  await page.evaluate(({ gift, transferId }) => {
    window.__fallback = ZimiGiftPlayback.create({ id: 'zc-gift-playback', imageClass: 'zc-gift-playback-art', available: () => true });
    __fallback.enqueue({ transferId, media: gift.mediaUrl, poster: gift.coverUrl });
  }, { gift, transferId });
}

async function expectStillFallback(page) {
  await page.locator(`#zc-gift-playback[data-state="playing"] img[src="${gift.coverUrl}"]`).waitFor();
  assert.equal(await page.locator('#zc-gift-playback canvas, #zc-gift-playback video').count(), 0, 'A failed compositor leaves only the still cover');
  await page.evaluate(() => { __fallback.clear(); __fallback.clear(); });
  assert.equal(await page.locator('#zc-gift-playback').count(), 0, 'Repeated cleanup removes the fallback safely');
}

async function expectRafFrameDeduplication(browser) {
  const page = await open(browser, member, 'no-preference', { rafOnly: true });
  await enqueueFixture(page, 'raf-only');
  await expectKeyedVideo(page, 'zc-gift-playback', 'raf-only');
  assert.equal(await page.evaluate(() => typeof __giftVideoStats[0].video.requestVideoFrameCallback), 'undefined');
  await page.waitForFunction(() => __giftVideoStats[0]?.uploads.length >= 4);
  const baseline = await page.evaluate(() => {
    const stats = __giftVideoStats[0], decoded = stats.video.getVideoPlaybackQuality().totalVideoFrames;
    return { uploads: stats.uploads.length, draws: stats.draws, decoded };
  });
  await page.waitForFunction(baseline => {
    const stats = __giftVideoStats[0];
    return stats.video.getVideoPlaybackQuality().totalVideoFrames >= baseline.decoded + 12 && stats.uploads.length >= baseline.uploads + 3;
  }, baseline);
  const playback = await page.evaluate(baseline => {
    const stats = __giftVideoStats[0];
    return { uploads: stats.uploads.slice(baseline.uploads), draws: stats.draws - baseline.draws,
      decoded: stats.video.getVideoPlaybackQuality().totalVideoFrames - baseline.decoded };
  }, baseline);
  assert.ok(playback.uploads.length >= 3, 'The rAF fallback presents new decoded MP4 frames');
  assert.equal(playback.draws, playback.uploads.length, 'Each texture upload has exactly one draw');
  assert.ok(playback.uploads.length <= playback.decoded + 1, 'Uploads follow decoded frames instead of every display refresh');
  assert.ok(playback.uploads.length <= new Set(playback.uploads.map(item => item.decoded)).size + 1, 'The rAF fallback does not repeatedly upload the same decoded frame');
  const paused = await page.evaluate(async () => {
    const stats = __giftVideoStats[0];
    const displayTicks = async count => { for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame); };
    stats.video.pause();
    await displayTicks(4);
    const uploads = stats.uploads.length, draws = stats.draws, decoded = stats.video.getVideoPlaybackQuality().totalVideoFrames;
    await displayTicks(12);
    return { uploads: stats.uploads.length - uploads, draws: stats.draws - draws,
      decoded: stats.video.getVideoPlaybackQuality().totalVideoFrames - decoded };
  });
  assert.equal(paused.decoded, 0, 'The paused fixture has no new decoded frames');
  assert.equal(paused.uploads, 0, 'Display refreshes do not re-upload a paused video frame');
  assert.equal(paused.draws, 0, 'Display refreshes do not redraw a paused video frame');
  await page.evaluate(() => { __fallback.clear(); __fallback.clear(); });
  assert.equal(await page.locator('#zc-gift-playback').count(), 0);
  assert.equal(await page.evaluate(() => __giftVideoStats.every(item => item.video.paused && !item.video.getAttribute('src'))), true, 'Cleanup stops decoding and releases video sources');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  try {
    const sender = await open(browser, member);
    const recipient = await open(browser, host);
    const peer = { ...host, ratePerMin: 0 };
    await receive(sender, 'data.chats', { chats: [{ id: id(5), user: peer, canSend: true }], total: 1, page: 1 });
    await sender.evaluate(peer => zcOpen(peer), host.id);
    await receive(sender, 'data.thread', { with: host.id, canSend: true, messages: [] });
    await sender.evaluate(peer => homeGifts(peer), host.id);
    await receive(sender, 'data.catalog', { gifts: [gift], packs: [] });
    await receive(sender, 'wallet.balance', { coins: 100 });
    await sender.evaluate(giftId => homeSelectGift(giftId), gift.id);
    await sender.locator(`.zg-art img[src="${gift.coverUrl}"]`).waitFor();
    assert.equal(await sender.locator('img[src*=".mp4"], video[src*=".mp4"], #zc-gift-playback').count(), 0);
    await sender.evaluate(() => homeSendGift());
    const attempt = await sender.evaluate(() => __sent.findLast(message => message.type === 'gift.send')?.data);
    assert.ok(attempt?.idempotencyKey);
    assert.equal(await sender.locator('#zc-gift-playback').count(), 0, 'Pending MP4 send keeps the still until confirmation');
    const transferId = id(6);
    const sent = { ...attempt, id: transferId, coins: gift.coins, scope: 'chat', giftDetails: { ...gift, transferId, quantity: 1 } };
    await receive(sender, 'gift.sent', sent);
    await expectKeyedVideo(sender, 'zc-gift-playback', transferId);
    await sender.locator(`.zc-gift-icon img[src="${gift.coverUrl}"]`).waitFor();
    await receive(sender, 'gift.sent', sent);
    assert.equal(await sender.locator('#zc-gift-playback canvas').count(), 1);
    await sender.locator('#zc-gift-playback').waitFor({ state: 'detached', timeout: 11000 });

    await recipient.evaluate(({ member, callId }) => {
      S.callId = callId;
      S.caller = { id: member.id, n: member.name, callId, voice: false };
      go('hcall');
      Home.mediaStatus = 'Connected';
      r();
    }, { member, callId });
    const receipt = { id: id(7), callId, scope: 'call', senderId: member.id, senderName: member.name, giftName: gift.name,
      coins: gift.coins, mediaUrl: gift.mediaUrl, coverUrl: gift.coverUrl, durationMs: gift.durationMs, createdAt: new Date().toISOString() };
    await receive(recipient, 'gift.received', receipt);
    await expectKeyedVideo(recipient, 'zr-gift-playback', receipt.id);
    await recipient.evaluate(() => go('home'));
    assert.equal(await recipient.locator('#zr-gift-playback').count(), 0);

    await sender.evaluate(({ origin, gift }) => {
      window.__fallback = ZimiGiftPlayback.create({ id: 'zc-gift-playback', imageClass: 'zc-gift-playback-art', available: () => true });
      __fallback.enqueue({ transferId: 'load-failure', media: origin + '/unavailable.mp4', poster: gift.coverUrl });
    }, { origin, gift });
    await sender.locator(`#zc-gift-playback[data-state="playing"] img[src="${gift.coverUrl}"]`).waitFor();
    assert.equal(await sender.locator('#zc-gift-playback canvas, #zc-gift-playback video').count(), 0);
    await sender.evaluate(() => __fallback.clear());
    await sender.emulateMedia({ reducedMotion: 'reduce' });
    await sender.evaluate(gift => __fallback.enqueue({ transferId: 'reduced-motion', media: gift.mediaUrl, poster: gift.coverUrl }), gift);
    await sender.locator(`#zc-gift-playback[data-state="playing"] img[src="${gift.coverUrl}"]`).waitFor();
    assert.equal(await sender.locator('#zc-gift-playback canvas').count(), 0);
    await sender.evaluate(() => __fallback.clear());

    const unavailable = await open(browser, member, 'no-preference', { noWebGL: true });
    await enqueueFixture(unavailable, 'webgl-unavailable');
    await expectStillFallback(unavailable);
    assert.equal(await unavailable.evaluate(() => __giftVideoStats.length), 0, 'Unavailable WebGL never uploads the MP4');
    await unavailable.close();

    const lost = await open(browser, member);
    await enqueueFixture(lost, 'context-lost');
    await expectKeyedVideo(lost, 'zc-gift-playback', 'context-lost');
    const contextLost = await lost.locator('#zc-gift-playback canvas').evaluate(canvas => {
      const extension = canvas.getContext('webgl').getExtension('WEBGL_lose_context');
      if (!extension) return false;
      extension.loseContext();
      return true;
    });
    assert.equal(contextLost, true, 'The test browser can simulate a lost WebGL context');
    await lost.locator('#zc-gift-playback').waitFor({state:'detached'});
    assert.equal(await lost.locator('#zc-gift-playback img').count(),0,'A failure after animation starts never replays a still fallback cycle');
    assert.equal(await lost.evaluate(() => __giftVideoStats.every(item => item.video.paused && !item.video.getAttribute('src'))), true, 'Context loss stops and releases the video decoder');
    await lost.close();

    await expectRafFrameDeduplication(browser);

    await sender.emulateMedia({ reducedMotion: 'no-preference' });
    await sender.evaluate(peer => { go('host', peer); homeGifts(peer); }, host.id);
    await receive(sender, 'data.catalog', { gifts: [gift], packs: [] });
    await receive(sender, 'wallet.balance', { coins: 100 });
    await sender.evaluate(giftId => { homeSelectGift(giftId); homeSendGift(); }, gift.id);
    const profileAttempt = await sender.evaluate(() => __sent.findLast(message => message.type === 'gift.send')?.data);
    assert.notEqual(profileAttempt.idempotencyKey, attempt.idempotencyKey);
    assert.equal(await sender.locator('#zc-gift-playback').count(), 0);
    await receive(sender, 'gift.sent', { ...sent, ...profileAttempt, id: id(8) });
    await expectKeyedVideo(sender, 'zc-gift-playback', id(8));
    assert.deepEqual(pageErrors, [], 'Playback and repeated cleanup produce no page errors');
    console.log('PASS actual MP4: native-resolution transparent nonblocking chat/call playback, static covers, no duplicate, decoded-frame rAF updates, and still fallbacks for unavailable video/WebGL, context loss and reduced motion');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
