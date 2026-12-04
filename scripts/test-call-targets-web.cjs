/* Real bundled call/sheet UI. Only authenticated bridge responses are fixtures;
   no API, wallet mutation or remote call is made. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const host = { id: '507f1f77bcf86cd799439011', name: 'Target host', role: 'host', serverRole: 'host', hostStatus: 'approved', isVerifiedHost: true, isPhoneVerified: true };
const member = { id: '507f1f77bcf86cd799439012', name: 'Target member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true };
const rose = { id: '507f1f77bcf86cd799439021', name: 'Rose', coins: 99, emoji: '🌹' };
const free = { id: '507f1f77bcf86cd799439022', name: 'Wave', coins: 0, emoji: '👋', free: true };
const receive = (page, type, data) => page.evaluate(message => Native.receive(message), { type, data });
const snapshot = (change = {}) => ({ callId: 'target-call', gift: rose, giftCount: 10, giftProgress: 2, goalCoins: 1000, earnedCoins: 198, progressSource: 'receipts', revision: 10, ...change });

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    async function open(user) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(5000); page.on('pageerror', error => errors.push(error.message));
      await page.route('https://**/*', route => route.abort());
      await page.addInitScript(() => {
        window.ZIMI_NATIVE_MEDIA = true; window.__sent = [];
        window.ReactNativeWebView = { postMessage(raw) {
          const event = JSON.parse(raw); __sent.push(event);
          if (event.type === 'native.media') queueMicrotask(() => window.zimiReceive?.({ type: 'native.media.result', data: { requestId: event.data.requestId, result: { hasVideo: false } } }));
        } };
      });
      await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
      await receive(page, 'session', { user, verification: user.role === 'host' ? 'verified' : 'none', requiresOnboarding: false });
      await receive(page, 'data.catalog', { gifts: [rose, free], packs: [], paymentsAvailable: false });
      await receive(page, 'data.home', { hosts: [{ ...host, ratePerMin: 10, availableForCall: true, online: true }], stage: [], featured: null, total: 1, page: 1, categories: [], availableCount: 1 });
      await page.evaluate(({ host, member, isHost }) => {
        S.callId = 'target-call'; S.callRate = 10; S.cam = S.scam = S.mic = 1;
        if (isHost) { S.caller = { ...member, n: member.name, callId: S.callId, voice: false }; go('hcall'); }
        else go('call', host.id);
      }, { host, member, isHost: user.role === 'host' });
      return page;
    }
    const hostPage = await open(host), memberPage = await open(member);
    async function deliver(data) {
      for (const page of [hostPage, memberPage]) {
        await receive(page, 'call.targets', data);
        await receive(page, 'call.targets.result', { callId: data.callId, action: 'load', targets: data });
      }
    }
    await deliver(snapshot());
    assert.match(await hostPage.locator('.zr-call-stats').innerText(), /GIFT TARGET\s*2\/10[\s\S]*198/);
    assert.match(await memberPage.locator('.ct-call-targets').innerText(), /GIFT TARGET\s*2\/10[\s\S]*19%/);
    await hostPage.getByRole('button', { name: 'Edit gift target', exact: true }).click();
    await receive(hostPage, 'data.catalog', { gifts: [rose, free], packs: [], paymentsAvailable: false });
    assert.match(await hostPage.locator('.hs-summary-copy small').innerText(), /2 of 10 received/);
    await hostPage.evaluate(() => { window.__sheet = document.querySelector('.hs-sheet'); window.__callVideo = document.querySelector('video[data-zimi-local]'); });
    await deliver(snapshot({ revision: 11, giftProgress: 3, earnedCoins: 297 }));
    assert.equal(await hostPage.locator('.hs-summary-copy small').innerText(), '3 of 10 received', 'A received gift updates the open selected-gift summary');
    assert.equal(await hostPage.evaluate(() => __sheet === document.querySelector('.hs-sheet') && __callVideo === document.querySelector('video[data-zimi-local]')), true, 'Progress snapshots keep the open sheet and camera mounted');
    await receive(hostPage, 'gift.received', { id: 'already-counted', callId: 'target-call', scope: 'call', from: member.id, giftId: rose.id, giftName: rose.name, coins: 99 });
    assert.equal(await hostPage.evaluate(() => HostStudio.receivedCoins), 297, 'Receipt playback cannot count an authoritative gift twice');
    assert.equal(await hostPage.evaluate(() => __callVideo === document.querySelector('video[data-zimi-local]')), true, 'Receipt artwork keeps the camera mounted');
    await hostPage.getByRole('button', { name: 'Done', exact: true }).click();
    await hostPage.getByRole('button', { name: 'Edit mission target', exact: true }).click();
    const input = hostPage.getByRole('textbox', { name: 'Goal in coins', exact: true });
    await input.focus();
    await hostPage.evaluate(() => { window.__goalInput = document.activeElement; __goalInput.setSelectionRange(1, 1); });
    await deliver(snapshot({ revision: 12, giftProgress: 4, earnedCoins: 396 }));
    assert.match(await hostPage.locator('.hs-mission-card').innerText(), /396[\s\S]*39\.6%/);
    assert.equal(await hostPage.evaluate(() => document.activeElement === __goalInput && __goalInput.selectionStart === 1), true, 'Mission receipt updates preserve input focus/caret');
    await hostPage.keyboard.press('Escape');
    await hostPage.evaluate(() => callMinimize());
    await deliver(snapshot({ revision: 13, giftProgress: 5, earnedCoins: 495 }));
    await hostPage.getByRole('button', { name: /Return to your call/ }).click();
    assert.match(await hostPage.locator('.zr-call-stats').innerText(), /5\/10[\s\S]*495/);
    await deliver(snapshot({ revision: 9, giftProgress: 0, earnedCoins: 0 }));
    assert.match(await memberPage.locator('.ct-call-targets').innerText(), /5\/10[\s\S]*49%/, 'Older target loads cannot move progress backwards');
    await deliver(snapshot({ gift: free, revision: 14, giftCount: 5, giftProgress: 2, earnedCoins: 495 }));
    assert.match(await hostPage.locator('.zr-call-stats').innerText(), /2\/5[\s\S]*495/);
    await deliver(snapshot({ gift: free, revision: 15, giftCount: 5, giftProgress: 5, earnedCoins: 495 }));
    assert.match(await memberPage.locator('.ct-call-targets').innerText(), /5\/5[\s\S]*49%/, 'Free gift quantity advances its target without adding mission Coins');
    assert.equal(await hostPage.evaluate(() => __sent.filter(event => event.type === 'call.targets.set').length), 0, 'Hydration/progress changes never echo counter writes');
    assert.deepEqual(errors, []);
    console.log('PASS call targets: both roles, authoritative progress, open gift/mission sheets, input/media stability, minimized restore, stale revisions and zero-Coin gifts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
