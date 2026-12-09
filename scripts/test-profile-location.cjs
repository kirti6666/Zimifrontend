/* City/country sharing in both account directions, using only local bridge fixtures. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const artifacts = path.join(require('node:os').tmpdir(), 'binzo-profile-location-qa');
const id = n => n.toString(16).padStart(24, '0');
const member = { id: id(1), name: 'Member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true, city: 'Kochi', country: 'India' };
const host = { id: id(2), name: 'Creator', role: 'host', serverRole: 'host', hostStatus: 'approved', isPhoneVerified: true, isVerifiedHost: true, verified: true, online: true, city: 'Pune', country: 'India' };
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const last = (page, type) => page.evaluate(type => __sent.filter(message => message.type === type).at(-1)?.data, type);
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const chats = peer => ({ chats: [{ id: id(9), user: peer, last: 'Hello', lastAt: new Date().toISOString(), unread: 0, canSend: true }], page: 1, total: 1 });
(async () => {
  require('node:fs').mkdirSync(artifacts, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    for (const [self, peer] of [[member, host], [host, member]]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://**/*', route => route.abort());
      await page.addInitScript(() => { window.__sent = []; window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) }; });
      await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
      await receive(page, 'session', { user: self, verification: self.serverRole === 'host' ? 'verified' : 'none', requiresOnboarding: false });
      await receive(page, 'data.home', { hosts: peer.serverRole === 'host' ? [peer] : [], stage: [], page: 1, total: peer.serverRole === 'host' ? 1 : 0 });
      await page.evaluate(peer => { homeRemember({ ...peer, city: '', country: 'India' }); zcOpen(peer.id); }, peer);
      assert.equal(await page.locator('#zc-thread-location,.zc-thread-location-row').count(), 0, 'Chat uses one status slot under the name, without an extra location row');
      assert.doesNotMatch(await page.locator('#zc-thread-status').innerText(), /India/, 'Discovery phone-country fallback is not presented as a chat location');
      assert.equal(await page.locator('.zc-thread-title b').innerText(), peer.name, 'Location withholding preserves the cached identity');
      await page.evaluate(peer => { Zu.id=peer.id;Zu.profile={...peer,city:'',country:'India'};zcPaintPeerStatus(); }, peer);
      assert.equal(await page.locator('#zc-thread-status').innerText(), 'India', 'An explicitly shared profile country occupies the status slot without a city');
      await page.evaluate(peer => { Zu.profile=null;personFrom({...peer,city:'Kochi',country:'India'});zcPaintPeerStatus(); }, peer);
      assert.equal(await page.locator('#zc-thread-status').innerText(), 'Kochi, India', 'A saved person location remains available before the chat row arrives');
      await receive(page, 'data.chats', chats(peer));
      await page.evaluate(peer => { if (peer.serverRole === 'user') personFrom(peer); go(peer.serverRole === 'host' ? 'host' : 'user', peer.id); }, peer);
      const request = await last(page, 'profile.load');
      const profile = { ...peer, languages: ['English'], followers: 0, followingCount: 0 };
      const accept = value => receive(page, 'data.publicProfile', { ...request, profile: value });
      await accept(profile);
      assert.equal(await page.locator('.zu-meta-city').innerText(), `${peer.city}, ${peer.country}`);
      for (const dark of [false, true]) {
        await page.setViewportSize({ width: 320, height: 844 });
        await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
        assert.equal(await page.locator('.zu-meta-city').isVisible(), true, 'Location remains visible beside language in compact light/dark profiles');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.screenshot({ path: path.join(artifacts, `profile-${peer.serverRole}-${dark?'dark':'light'}.png`) });
      }
      await accept({ ...profile, city: '', country: '' });
      assert.equal(await page.locator('.zu-meta-city').count(), 0, 'Unknown location has no invented fallback');
      await accept({ ...profile, city: '', country: 'India' });
      assert.equal(await page.locator('.zu-meta-city').innerText(), 'India');
      const hostile = '<img src=x onerror="window.__locationXss=1">';
      await accept({ ...profile, city: hostile, country: '<b>Country</b>' });
      assert.equal(await page.locator('.zu-meta-city').innerText(), `${hostile}, <b>Country</b>`);
      assert.equal(await page.locator('.zu-meta-city img,.zu-meta-city b').count(), 0);

      await page.evaluate(id => zcOpen(id), peer.id);
      const messages = Array.from({ length: 35 }, (_, index) => ({ id: id(100 + index), mine: index % 2 === 0, text: `History message ${index} keeps the conversation scrollable.`, createdAt: new Date(Date.now() - (35 - index) * 1000).toISOString() }));
      await receive(page, 'data.thread', { with: peer.id, canSend: true, messages });
      await settle(page);
      assert.equal(await page.evaluate(() => S.v), 'thread', JSON.stringify(await page.evaluate(() => ({view:S.v,host:S.h,user:S.user,blocked:zcChatBlockReason(S.h)}))));
      const status = page.locator('#zc-thread-status');
      assert.equal(await status.innerText(), `${peer.city}, ${peer.country}`, 'A saved location replaces presence text in the single header slot');
      assert.equal(await page.locator('#zc-thread-location,.zc-thread-location-row').count(), 0);
      for (const dark of [false, true]) {
        await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.screenshot({ path: path.join(artifacts, `chat-${peer.serverRole}-${dark?'dark':'light'}.png`) });
      }
      await page.locator('#ti').fill('Unsent draft');
      await page.evaluate(() => {
        window.__input = document.getElementById('ti'); __input.setSelectionRange(2, 5);
        window.__history = document.getElementById('tf'); __history.scrollTop = 30; window.__historyTop = __history.scrollTop;
        window.__message = __history.querySelector('.zc-msg'); window.__status = document.getElementById('zc-thread-status');
        window.__headerHeight = document.querySelector('.zc-thread-header').getBoundingClientRect().height;
        window.__statusHeight = __status.getBoundingClientRect().height; window.__historyY = __history.getBoundingClientRect().top;
      });
      const assertStableHeader = async label => {
        const geometry = await page.evaluate(() => ({
          header: document.querySelector('.zc-thread-header').getBoundingClientRect().height - __headerHeight,
          status: __status.getBoundingClientRect().height - __statusHeight,
          history: __history.getBoundingClientRect().top - __historyY,
          underName: __status.getBoundingClientRect().top >= document.querySelector('.zc-thread-title b').getBoundingClientRect().bottom - 1,
        }));
        assert.ok(Math.abs(geometry.header) < 1 && Math.abs(geometry.status) < 1 && Math.abs(geometry.history) < 1 && geometry.underName, `${label}: one fixed-height status line stays below the name without shifting the conversation`);
        assert.deepEqual(await page.evaluate(() => [document.getElementById('ti') === __input, __input.value, __input.selectionStart, __input.selectionEnd, document.getElementById('tf') === __history, __history.querySelector('.zc-msg') === __message, document.getElementById('zc-thread-status') === __status, Math.abs(__history.scrollTop - __historyTop) < 2]), [true, 'Unsent draft', 2, 5, true, true, true, true], `${label}: composer, selection, message/history DOM and scroll stay intact`);
      };
      await receive(page, 'chat.typing', { from: peer.id, typing: true, expiresAt: new Date(Date.now() + 10000).toISOString() });
      await receive(page, 'presence.peers', { ids: [peer.id], items: [{ id: peer.id, online: false }] });
      assert.equal(await status.innerText(), 'Typing…', 'Typing has priority over saved location and presence');
      assert.equal(await status.evaluate(node => node.getAnimations().length), 0, 'Reduced motion does not animate status changes');
      await assertStableHeader('Typing starts');
      await receive(page, 'data.chats', chats({ ...peer, city: 'Jaipur', country: 'India' }));
      assert.equal(await status.innerText(), 'Typing…', 'A location refresh waits behind active typing');
      await assertStableHeader('Location arrives while typing');
      await receive(page, 'chat.typing', { from: peer.id, typing: false });
      assert.equal(await status.innerText(), 'Jaipur, India', 'Typing stop reveals the latest saved location');
      await assertStableHeader('Typing stops');
      await receive(page, 'chat.typing', { from: peer.id, typing: true, expiresAt: new Date(Date.now() + 250).toISOString() });
      await receive(page, 'data.chats', chats({ ...peer, city: 'Agra', country: 'India' }));
      assert.equal(await status.innerText(), 'Typing…');
      await page.waitForFunction(() => document.getElementById('zc-thread-status')?.textContent === 'Agra, India', null, { timeout: 3000 });
      await assertStableHeader('Typing expires');
      await receive(page, 'data.chats', chats({ ...peer, city: hostile, country: '<b>Country</b>' }));
      assert.equal(await status.innerText(), `${hostile}, <b>Country</b>`);
      assert.equal(await page.locator('#zc-thread-status img,#zc-thread-status b').count(), 0);
      await receive(page, 'data.chats', chats({ ...peer, city: '', country: '' }));
      assert.equal(await status.innerText(), 'Offline', 'Missing location falls back to actual offline presence');
      await assertStableHeader('Offline fallback');
      await receive(page, 'presence.peers', { ids: [peer.id], items: [{ id: peer.id, online: true }] });
      assert.equal(await status.innerText(), 'Online', 'Missing location tracks online presence');
      await receive(page, 'presence.peers', { ids: [peer.id], items: [] });
      assert.equal(await status.innerText(), '', 'Unknown presence and location do not invent a label');
      await assertStableHeader('Empty status');
      const longLocation = 'Thiruvananthapuram, United States of America';
      await receive(page, 'data.chats', chats({ ...peer, city: 'Thiruvananthapuram', country: 'United States of America' }));
      assert.equal(await status.innerText(), longLocation);
      assert.equal(await status.getAttribute('title'), longLocation, 'The full location remains available when the narrow label is truncated');
      assert.deepEqual(await status.evaluate(node => { const style = getComputedStyle(node); return [style.whiteSpace, style.textOverflow, node.scrollWidth > node.clientWidth]; }), ['nowrap', 'ellipsis', true], 'Long city/country stays on one line at 320px');
      await assertStableHeader('Long location');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const animation = await page.evaluate(peer => {
        Native.receive({ type: 'chat.typing', data: { from: peer.id, typing: true, expiresAt: new Date(Date.now() + 10000).toISOString() } });
        const status = document.getElementById('zc-thread-status'), animations = status.getAnimations(); window.__statusAnimation = animations[0];
        Native.receive({ type: 'presence.peers', data: { ids: [peer.id], items: [{ id: peer.id, online: false }] } });
        return { durations: animations.map(item => item.effect.getTiming().duration), same: status.getAnimations()[0] === __statusAnimation };
      }, peer);
      assert.ok(animation.durations.length > 0 && animation.durations.every(value => value > 0 && value <= 200), 'Normal motion uses a brief status-text transition');
      assert.equal(animation.same, true, 'Unchanged typing text does not restart its transition on presence refresh');
      await receive(page, 'chat.typing', { from: peer.id, typing: false });
      assert.equal(await status.innerText(), longLocation);
      await assertStableHeader('Animated status change');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await receive(page, 'data.chats', chats({ ...peer, city: 'Jaipur', country: 'India' }));
      assert.equal(await status.evaluate(node => node.getAnimations().length), 0, 'Reduced motion cancels an outstanding status transition');
      assert.equal(await page.evaluate(() => window.__locationXss), undefined);

      await page.evaluate(() => { go('profile'); go('editprofile'); });
      await page.locator('#editname').fill('My unsaved name');
      await page.locator('#editabout').fill('My unsaved biography');
      await page.locator('#editcity').fill('My draft city');
      await receive(page, 'data.profileLocation', { userId: self.id, requested: false, status: 'updated', city: 'Mumbai', country: 'India' });
      assert.equal(await page.locator('#editcity').inputValue(), 'My draft city', 'Automatic location updates do not overwrite a location draft');
      await page.getByRole('button', { name: 'Use device location', exact: true }).click();
      assert.deepEqual(await last(page, 'profile.location.sync'), {});
      assert.equal(await page.locator('#editdevice-location').isDisabled(), true);
      await receive(page, 'data.profileLocation', { userId: peer.id, requested: true, status: 'updated', city: 'Wrong account', country: 'Elsewhere' });
      assert.equal(await page.locator('#editcity').inputValue(), 'My draft city');
      await receive(page, 'data.profileLocation', { userId: self.id, requested: true, status: 'updated', city: 'Bengaluru', country: 'India' });
      assert.deepEqual(await page.evaluate(() => [S.user.city, S.user.country, S.editCity, S.editCountry]), ['Bengaluru', 'India', 'Bengaluru', 'India']);
      assert.equal(await page.locator('#editname').inputValue(), 'My unsaved name');
      assert.equal(await page.locator('#editabout').inputValue(), 'My unsaved biography');
      assert.equal(await page.locator('#editdevice-location').isDisabled(), false);
      await page.locator('#editdevice-location').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(artifacts, `edit-${self.serverRole}.png`) });
      await page.getByRole('button', { name: 'Use device location', exact: true }).click();
      await receive(page, 'data.profileLocation', { userId: self.id, requested: true, status: 'denied' });
      assert.equal(await page.locator('#editdevice-location').isDisabled(), false);
      assert.equal(await page.locator('#editcity').inputValue(), 'Bengaluru', 'Denied permission retains the existing city');
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS city/country location: host/member profiles, single stable chat status with typing/location/presence priority, typing stop/expiry, narrow light/dark layouts, escaped/unknown values, reduced motion, preserved draft/history/scroll, explicit retry and account isolation');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
