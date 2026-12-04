/* "Allow these so you never miss a call": the generated production UI with a
   stubbed native bridge. Both roles keep a warning until every step is done.
   No account, backend or phone is used. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const sourceMode = process.env.CALL_ALERTS_USE_SOURCE === '1';
let sourcePage;
if (sourceMode) {
  const base = fs.readFileSync(path.join(root, 'assets/aurora.html'), 'utf8');
  const start = base.indexOf('/* Calls when BinzoLive is closed or the phone is locked.');
  const end = base.indexOf('\n})();', start) + '\n})();'.length;
  assert.ok(start >= 0 && end > start, 'Generated call-alert source boundaries are available');
  sourcePage = base.slice(0, start) + fs.readFileSync(path.join(root, 'web/call-alerts.js'), 'utf8') + base.slice(end);
}
const hostId = '507f1f77bcf86cd799439017', memberId = '507f1f77bcf86cd799439011';
const host = { user: { id: hostId, name: 'Alert Host', role: 'host', serverRole: 'host', hostStatus: 'approved', isVerifiedHost: true, isPhoneVerified: true }, verification: 'verified', requiresOnboarding: false };
const member = { user: { id: memberId, name: 'Alert Member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true }, verification: 'none', requiresOnboarding: false };
const phone = (change = {}) => ({ supported: true, status: { notifications: true, callChannel: true, fullScreen: false, fullScreenSetting: true, battery: false, backgroundRestricted: false,
  autostart: true, popups: true, popupsState: 'blocked', camera: 'granted', microphone: 'denied', notificationPermission: 'granted', manufacturer: 'xiaomi', sdk: 34, ...change } });
const allowed = { fullScreen: true, battery: true, popupsState: 'allowed', microphone: 'granted' };
const settings = calls => ({ profile: { id: hostId, name: 'Alert Host', bio: '', city: '', languages: [], maskedPhone: '', countryCode: '+91', isPhoneVerified: true, createdAt: '2026-01-01T00:00:00.000Z' },
  stats: { fans: 0, following: 0, giftsSent: 0, giftsReceived: 0, coinsSent: 0, coinsReceived: 0 }, standing: { level: 0, crown: false },
  preferences: { pushNotifications: true, notificationPreferences: { calls, messages: true, likes: true, comments: true, follows: true, gifts: true, appUpdates: true, liveAlerts: true, earningsAlerts: false,
    quietHours: { enabled: false, startHour: 22, endHour: 8, timeZone: 'Asia/Kolkata' } }, matchCategory: null, appearance: 'light' },
  privacy: {}, categories: [], capabilities: { pushNotifications: true, nativePushRegistered: true, nativePushStatus: 'registered', liveAlerts: true, interfaceLanguages: ['en'], currency: 'INR' } });
const home = { hosts: [], stage: [], total: 0, page: 1, categories: [], unreadCount: 0 };
const receive = (page, type, data) => page.evaluate(message => Native.receive(message), { type, data });
/* The phone changes (or answers a read): later reads return the same state. */
const setPhone = (page, data) => page.evaluate(data => { window.__phone = data; Native.receive({ type: 'data.callAlerts', data }); }, data);
const sent = (page, type) => page.evaluate(type => __sent.filter(message => message.type === type).map(message => message.data), type);
const banner = page => page.evaluate(() => { const node = document.getElementById('zca-banner'); return node && !node.hidden ? node.textContent.replace(/\s+/g, ' ').trim() : null; });
const sheet = page => page.evaluate(() => !!document.querySelector('#zca-root .zca-sheet'));
const row = (page, title) => page.evaluate(title => {
  const item = [...document.querySelectorAll('.zca-row')].find(node => node.querySelector('b')?.textContent === title);
  return item ? item.querySelector('.zca-state, .zca-fix').textContent.trim() : null;
}, title);
const tap = (page, title) => page.evaluate(title => {
  [...document.querySelectorAll('.zca-row')].find(node => node.querySelector('b')?.textContent === title).querySelector('.zca-fix').click();
}, title);

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  async function open(context, account, event = 'session') {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://**/*', route => sourceMode && route.request().url() === 'https://call-alerts.test/app'
      ? route.fulfill({ contentType: 'text/html', body: sourcePage }) : route.abort());
    await page.addInitScript(() => {
      // Like the bridge: every read answers with the phone's current state.
      window.__sent = []; window.__phone = null;
      window.ReactNativeWebView = { postMessage: raw => {
        const message = JSON.parse(raw); __sent.push(message);
        if (message.type === 'callAlerts.load' && __phone) queueMicrotask(() => Native.receive({ type: 'data.callAlerts', data: __phone }));
      } };
    });
    await page.goto(sourceMode ? 'https://call-alerts.test/app' : pathToFileURL(path.join(root, 'assets/aurora.html')).href);
    if (event === 'auth.ok') await page.evaluate(() => { S.v = 'login'; S.auth = { step: 'otp', mode: 'login', busy: 'auth.verifyOtp', requestId: 901 }; r(); });
    await receive(page, event, account);
    return page;
  }
  try {
    const hostContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const page = await open(hostContext, host);
    assert.equal((await sent(page, 'callAlerts.load')).length, 1, 'Signing in reads the phone at once, before Home settles');
    assert.equal(await banner(page), null, 'No warning before the phone answers');

    await setPhone(page, phone());
    const first = await banner(page);
    assert.match(first, /You may miss calls/);
    assert.match(first, /5 settings need attention/, 'Full-screen, MIUI lock-screen pop-ups, battery, unconfirmed auto-launch and the microphone');
    await receive(page, 'data.profileSettings', settings(false));
    assert.match(await banner(page), /6 settings need attention/, "The account's own call switch counts too");
    assert.equal(await sheet(page), false, 'The banner alone never opens the sheet');

    // Home settles: a host is asked on every app start.
    await receive(page, 'data.home', home);
    await page.waitForFunction(() => !!document.querySelector('#zca-root .zca-sheet'), null, { timeout: 5000 });
    assert.ok((await sent(page, 'callAlerts.load')).length >= 2);
    assert.equal(await row(page, 'Notifications'), 'On');
    assert.equal(await row(page, 'Call alerts in BinzoLive'), 'Turn on');
    assert.equal(await row(page, 'Full-screen calls'), 'Allow');
    assert.equal(await row(page, 'Lock screen & pop-ups'), 'Allow');
    assert.equal(await row(page, 'Auto-launch'), 'Open');
    assert.equal(await row(page, 'Camera & microphone'), 'Allow');

    // A state the ROM reports is never marked done by opening its screen.
    await tap(page, 'Lock screen & pop-ups');
    assert.deepEqual((await sent(page, 'callAlerts.open')).at(-1), { kind: 'popups' });
    assert.equal(await row(page, 'Lock screen & pop-ups'), 'Allow');
    // Opening an unreadable manufacturer setting is not a grant.
    await tap(page, 'Auto-launch');
    assert.deepEqual((await sent(page, 'callAlerts.open')).at(-1), { kind: 'autostart' });
    assert.equal(await row(page, 'Auto-launch'), 'Open');
    assert.equal(await page.locator('.zca-confirm').count(), 0, 'Confirmation waits until a read on return from Settings');
    await setPhone(page, { ...phone(), unavailable: 'autostart' });
    assert.equal(await page.locator('.zca-confirm').count(), 0, 'A failed Settings launch cannot be confirmed');
    await tap(page, 'Auto-launch');
    await setPhone(page, phone());
    assert.match(await banner(page), /6 settings need attention/, 'Returning without granting does not dismiss the warning');
    await page.getByRole('button', { name: 'I enabled Auto-launch', exact: true }).click();
    assert.equal(await row(page, 'Auto-launch'), 'Open again');
    assert.equal(await page.getByText('Confirmed by you', { exact: true }).count(), 1);
    await tap(page, 'Auto-launch');
    assert.equal(await row(page, 'Auto-launch'), 'Open', 'Opening an OEM switch again retires the old confirmation before it can be revoked');
    await setPhone(page, phone());
    assert.equal(await row(page, 'Auto-launch'), 'Open', 'Returning from the OEM screen does not re-use a previous grant claim');
    await page.getByRole('button', { name: 'I enabled Auto-launch', exact: true }).click();

    await tap(page, 'Call alerts in BinzoLive');
    const save = (await sent(page, 'profile.settings.save')).at(-1);
    assert.deepEqual({ ...save, requestId: undefined }, { pushNotifications: true, notificationPreferences: { calls: true }, requestId: undefined });
    assert.ok(save.requestId >= 1e9, 'Its request number cannot collide with Notification preferences');
    await receive(page, 'profile.settings.saved', { settings: settings(true), requestId: save.requestId });
    assert.equal(await row(page, 'Call alerts in BinzoLive'), 'On');

    await tap(page, 'Camera & microphone');
    const request = (await sent(page, 'permissions.request')).at(-1);
    assert.ok(request.requestId >= 1e9);
    await receive(page, 'permissions.status', { requestId: request.requestId + 1, permissions: { camera: 'granted', microphone: 'granted', notifications: 'granted' } });
    assert.equal(await row(page, 'Camera & microphone'), '…', 'Another request result is ignored');
    await page.evaluate(() => { __phone.status.microphone = 'granted'; });
    await receive(page, 'permissions.status', { requestId: request.requestId, permissions: { camera: 'granted', microphone: 'granted', notifications: 'granted' } });
    assert.equal(await row(page, 'Camera & microphone'), 'On');

    await page.evaluate(() => ZimiCallAlerts.close());
    assert.match(await banner(page), /3 settings need attention/, 'Later keeps the warning on screen');
    await page.evaluate(() => go('chats'));
    assert.match(await banner(page), /3 settings need attention/, 'The warning follows the main screens');
    await receive(page, 'call.incoming', { callId: 'alerts-ring', from: { id: memberId, name: 'Alert Member' }, voice: false, fromHost: false, rate: 0 });
    await page.waitForFunction(() => S.v === 'ring');
    assert.equal(await banner(page), null, 'Never over a ringing call');
    await page.evaluate(() => { S.caller = null; go('home'); });
    assert.match(await banner(page), /3 settings need attention/);

    // Back from the phone settings: the bridge re-reads the phone.
    await page.evaluate(() => document.querySelector('.zca-banner-fix').click());
    await setPhone(page, phone({ fullScreen: true, battery: true, microphone: 'granted' }));
    assert.equal(await sheet(page), true, 'Fix now opens the sheet');
    assert.match(await banner(page) || '', /1 setting needs attention/);
    await setPhone(page, phone(allowed));
    assert.equal(await banner(page), null, 'Every step done: the warning disappears');
    assert.match(await page.textContent('#zca-title'), /ready for calls/);
    await page.evaluate(() => ZimiCallAlerts.close());

    // A camera-only gap names itself; a new app start asks the host again.
    await setPhone(page, phone({ ...allowed, camera: 'blocked' }));
    assert.match(await banner(page), /Allow your camera and microphone/);
    const restart = await open(hostContext, host);
    await setPhone(restart, phone({ ...allowed, camera: 'blocked' }));
    await receive(restart, 'data.home', home);
    await restart.waitForFunction(() => !!document.querySelector('#zca-root .zca-sheet'), null, { timeout: 5000 });
    assert.equal(await row(restart, 'Auto-launch'), 'Open again', 'A confirmed manufacturer step stays checked on this phone');
    assert.equal(await row(restart, 'Camera & microphone'), 'Open', 'A blocked permission opens app settings');
    await tap(restart, 'Camera & microphone');
    assert.equal((await sent(restart, 'permissions.settings')).length, 1);
    await restart.evaluate(() => ZimiCallAlerts.close());
    await receive(restart, 'session.expired', {});
    assert.equal(await banner(restart), null, 'Signing out clears the warning');

    // Members keep the same warning and get a checklist on each app start.
    const memberContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const user = await open(memberContext, member);
    await setPhone(user, phone());
    assert.match(await banner(user), /5 settings need attention/, 'Members retain the permission warning too');
    await receive(user, 'data.home', home);
    await user.waitForFunction(() => !!document.querySelector('#zca-root .zca-sheet'), null, { timeout: 5000 });
    assert.match(await user.textContent('.zca-lead'), /^Calls may not ring/);
    await user.evaluate(() => ZimiCallAlerts.close());
    assert.match(await banner(user), /You may miss calls/, 'Later cannot dismiss the member warning');
    const again = await open(memberContext, member);
    await setPhone(again, phone());
    await receive(again, 'data.home', home);
    await again.waitForFunction(() => !!document.querySelector('#zca-root .zca-sheet'), null, { timeout: 5000 });
    assert.equal(await sheet(again), true, 'A member is asked again on the next app start while permissions are missing');

    // An unreadable status is never treated as granted, including a fresh login.
    const unknown = await open(memberContext, member);
    await setPhone(unknown, { supported: true, status: null });
    assert.match(await banner(unknown), /could not be checked/);
    await setPhone(unknown, phone({ ...allowed, autostart: false, camera: 'unavailable', microphone: 'unavailable' }));
    assert.match(await banner(unknown), /Allow your camera and microphone/);
    await unknown.evaluate(() => ZimiCallAlerts.prompt('banner'));
    assert.equal(await row(unknown, 'Camera & microphone'), 'Open');
    await tap(unknown, 'Camera & microphone');
    assert.equal((await sent(unknown, 'permissions.settings')).length, 1);
    await receive(unknown, 'call.incoming', { callId: 'alerts-permission-priority', from: { id: hostId, name: 'Alert Host' }, voice: false, fromHost: true, rate: 10 });
    assert.equal(await sheet(unknown), false, 'An incoming call closes permission setup');
    assert.equal((await sent(unknown, 'permissions.cancel')).length, 1, 'An incoming call retires any remaining OS permission prompts');

    // Notifications request the actual runtime permission; blocked access opens Settings.
    await setPhone(again, phone({ ...allowed, autostart: false, notifications: false, notificationPermission: 'denied' }));
    await tap(again, 'Notifications');
    const notificationRequest = (await sent(again, 'permissions.request')).at(-1);
    assert.ok(notificationRequest.requestId >= 1e9);
    await again.evaluate(() => { __phone.status.notifications = true; __phone.status.notificationPermission = 'granted'; });
    await receive(again, 'permissions.status', { requestId: notificationRequest.requestId, permissions: { camera: 'granted', microphone: 'granted', notifications: 'granted' } });
    assert.equal(await banner(again), null, 'Granting every required permission removes the member warning');
    const disconnected = settings(true); disconnected.capabilities.nativePushRegistered = false; disconnected.capabilities.nativePushStatus = 'unavailable';
    await receive(again, 'data.profileSettings', disconnected);
    assert.match(await banner(again), /phone is not connected to call delivery/, 'Notification permission alone does not prove push delivery is registered');
    await tap(again, 'Call delivery');
    assert.equal((await sent(again, 'push.enable')).length, 1);
    await receive(again, 'data.profileSettings', settings(true));
    assert.equal(await banner(again), null, 'Push registration recovery clears the delivery warning');
    const unavailableDelivery = settings(true); unavailableDelivery.capabilities.pushNotifications = false;
    await receive(again, 'data.profileSettings', unavailableDelivery);
    assert.match(await banner(again), /Call delivery is unavailable/, 'A registered phone cannot report readiness when the server has no push capability');
    assert.equal(await row(again, 'Call delivery'), 'Retry');
    await tap(again, 'Call delivery');
    assert.equal((await sent(again, 'push.enable')).length, 2, 'Retry checks delivery even while the server capability is unavailable');
    await receive(again, 'data.profileSettings', unavailableDelivery);
    assert.equal(await row(again, 'Call delivery'), 'Retry', 'A still-unavailable retry settles without reporting permission success');
    assert.match(await again.textContent('.zca-note.is-error'), /Call delivery is unavailable/);
    await receive(again, 'data.profileSettings', settings(true));
    assert.equal(await banner(again), null, 'Recovered server capability and registration are required together');
    assert.equal(await again.locator('.zca-note.is-error').count(), 0, 'Recovery clears the stale delivery error');
    await setPhone(again, { supported: true, status: null });
    assert.match(await banner(again), /could not be checked/, 'A later read failure cannot silently report readiness');
    assert.equal(await again.textContent('#zca-title'), 'Check call permissions');
    await setPhone(again, phone({ ...allowed, autostart: false, notifications: false, notificationPermission: 'blocked' }));
    await tap(again, 'Notifications');
    assert.equal((await sent(again, 'permissions.settings')).length, 1, 'Blocked notifications open Settings instead of repeatedly prompting');

    for (const [width, height, dark] of [[390, 844, false], [320, 640, true]]) {
      await user.setViewportSize({ width, height });
      await user.evaluate(dark => { ZimiThemes.setDark(dark); ZimiCallAlerts.prompt('settings'); }, dark);
      await setPhone(user, phone());
      assert.equal(await user.evaluate(() => {
        const sheet = document.querySelector('.zca-sheet');
        return sheet.scrollWidth <= sheet.clientWidth && document.documentElement.scrollWidth <= innerWidth;
      }), true, 'The complete permission checklist fits a narrow phone without horizontal overflow');
      const suffix = `${width}-${dark ? 'dark' : 'light'}`;
      await user.screenshot({ path: path.join(root, `artifacts/call-permissions-${suffix}.png`) });
      await user.evaluate(() => ZimiCallAlerts.close());
      await user.screenshot({ path: path.join(root, `artifacts/call-permissions-banner-${suffix}.png`) });
      await setPhone(user, phone());
      await receive(user, 'data.home', home);
      await user.evaluate(() => ZimiCallAlerts.prompt('home'));
      assert.equal(await sheet(user), false, 'Denied settings retain the banner without repeatedly queueing a modal in the same app session');
    }

    // A fresh OTP login emits auth.ok, not session; both account roles must
    // get the same warning and checklist without having to restart the app.
    for (const account of [host, member]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      const login = await open(context, account, 'auth.ok');
      assert.equal((await sent(login, 'callAlerts.load')).length, 1, 'Fresh OTP login reads call permissions immediately');
      await setPhone(login, phone());
      assert.match(await banner(login), /You may miss calls/);
      await receive(login, 'data.home', home);
      await login.waitForFunction(() => !!document.querySelector('#zca-root .zca-sheet'), null, { timeout: 5000 });
      await context.close();
    }
    // Home can finish loading before a new member completes the optional
    // registration permission intro. That early event must not consume the
    // automatic checklist or require a second login to start the warning.
    const signupContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const signup = await open(signupContext, { ...member, requiresOnboarding: true }, 'auth.ok');
    assert.equal((await sent(signup, 'callAlerts.load')).length, 0, 'Profile completion keeps its own permission flow');
    await receive(signup, 'data.home', home);
    await signup.evaluate(() => { Object.assign(S.auth, { step: 'profile', mode: 'signup', verified: true, busy: 'profile.save', requestId: 902, name: 'Alert Member', email: 'member@example.test', gender: 'female', creatorIntent: false }); r(); });
    await receive(signup, 'profile.saved', { onboarding: true, account: member, requestId: 902 });
    assert.equal((await sent(signup, 'callAlerts.load')).length, 1, 'Finishing registration activates call checks');
    await setPhone(signup, phone());
    assert.equal(await banner(signup), null, 'The registration permission intro is not covered by another warning');
    const intro = (await sent(signup, 'permissions.load')).at(-1);
    await receive(signup, 'permissions.status', { requestId: intro.requestId, permissions: { camera: 'denied', microphone: 'denied', notifications: 'denied' } });
    await signup.getByRole('button', { name: 'Not now', exact: true }).click();
    assert.match(await banner(signup), /You may miss calls/, 'Skipping the intro retains a persistent warning immediately');
    await signup.waitForFunction(() => !!document.querySelector('#zca-root .zca-sheet'), null, { timeout: 5000 });
    await signupContext.close();

    // Every native resume read can revoke a previous all-ready result. Keep
    // the warning on ordinary screens without repeatedly opening a modal.
    const resumeContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const resumed = await open(resumeContext, member);
    const ready = { ...allowed, autostart: false };
    await setPhone(resumed, phone(ready));
    await receive(resumed, 'data.profileSettings', settings(true));
    assert.equal(await banner(resumed), null);
    for (const revoked of [
      { notifications: false, notificationPermission: 'denied' }, { camera: 'denied' }, { microphone: 'blocked' },
      { fullScreen: false }, { callChannel: false }, { battery: false, backgroundRestricted: true }, { popupsState: 'blocked' },
    ]) {
      await setPhone(resumed, phone({ ...ready, ...revoked }));
      assert.match(await banner(resumed), /You may miss calls/, `Revoked access returns the warning: ${JSON.stringify(revoked)}`);
      assert.equal(await sheet(resumed), false, 'A status update does not stack another modal');
      await setPhone(resumed, phone(ready));
      assert.equal(await banner(resumed), null, 'Granting the current missing access clears the warning');
    }
    await setPhone(resumed, phone({ ...ready, notifications: false, notificationPermission: 'granted' }));
    for (const view of ['home', 'chats', 'settings', 'wallet', 'coins', 'search']) {
      await resumed.evaluate(view => go(view), view);
      assert.match(await banner(resumed), /You may miss calls/, `The warning persists on ${view}`);
    }
    await resumed.evaluate(() => ZimiCallAlerts.prompt('banner'));
    await tap(resumed, 'Notifications');
    assert.equal((await sent(resumed, 'permissions.settings')).length, 1, 'Disabled native app alerts open Settings even if the runtime permission reports granted');
    await resumeContext.close();

    assert.deepEqual(errors, [], 'No production browser exceptions');
    console.log('PASS call alerts: persistent host/member warning, fresh OTP/signup activation, settings confirmation, permission requests, delivery retry, read-failure recovery and incoming-call priority.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
