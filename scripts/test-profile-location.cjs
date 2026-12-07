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
      assert.equal(await page.locator('#zc-thread-location').isVisible(), false, 'Discovery phone-country fallback is not presented as a chat location');
      assert.equal(await page.locator('.zc-thread-title b').innerText(), peer.name, 'Location withholding preserves the cached identity');
      await page.evaluate(peer => { Zu.id=peer.id;Zu.profile={...peer,city:'',country:'India'};zcPaintPeerStatus(); }, peer);
      assert.equal(await page.locator('#zc-thread-location').innerText(), 'India', 'An explicitly shared profile country remains valid without a city');
      await page.evaluate(peer => { Zu.profile=null;personFrom({...peer,city:'Kochi',country:'India'});zcPaintPeerStatus(); }, peer);
      assert.equal(await page.locator('#zc-thread-location').innerText(), 'Kochi, India', 'A saved person location remains available before the chat row arrives');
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
      assert.equal(await page.locator('#zc-thread-location').innerText(), `${peer.city}, ${peer.country}`);
      for (const dark of [false, true]) {
        await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.screenshot({ path: path.join(artifacts, `chat-${peer.serverRole}-${dark?'dark':'light'}.png`) });
      }
      await page.locator('#ti').fill('Unsent draft');
      await page.evaluate(() => { window.__input = document.getElementById('ti'); __input.setSelectionRange(2, 5); window.__history = document.getElementById('tf'); __history.scrollTop = 30; window.__historyTop = __history.scrollTop; });
      await receive(page, 'chat.typing', { from: peer.id, typing: true, expiresAt: new Date(Date.now() + 10000).toISOString() });
      await receive(page, 'presence.peers', { ids: [peer.id], items: [{ id: peer.id, online: false }] });
      assert.match(await page.locator('#zc-thread-status').innerText(), /Typing/);
      assert.equal(await page.locator('#zc-thread-location').innerText(), `${peer.city}, ${peer.country}`, 'Typing and presence do not replace location');
      await receive(page, 'data.chats', chats({ ...peer, city: 'Jaipur', country: 'India' }));
      assert.equal(await page.locator('#zc-thread-location').innerText(), 'Jaipur, India');
      assert.deepEqual(await page.evaluate(() => [document.getElementById('ti') === __input, __input.value, __input.selectionStart, __input.selectionEnd, document.getElementById('tf') === __history, Math.abs(__history.scrollTop - __historyTop) < 2]), [true, 'Unsent draft', 2, 5, true, true], 'Location refresh preserves composer, draft, selection, history and scroll');
      await receive(page, 'data.chats', chats({ ...peer, city: hostile, country: '<b>Country</b>' }));
      assert.equal(await page.locator('#zc-thread-location').innerText(), `${hostile}, <b>Country</b>`);
      assert.equal(await page.locator('#zc-thread-location img,#zc-thread-location b').count(), 0);
      await receive(page, 'data.chats', chats({ ...peer, city: '', country: '' }));
      assert.equal(await page.locator('#zc-thread-location').isVisible(), false);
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
    console.log('PASS city/country location: host/member profiles and chats, narrow light/dark layouts, escaped and unknown values, typing/presence and draft stability, explicit retry and account isolation');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
