/* Android Back is delivered through the native bridge, not browser history.
   All accounts, media and outbound requests in these regressions stay local. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const artifacts = path.join(require('node:os').tmpdir(), 'binzo-back-layout-qa');
const member = {
  user: { id: '507f1f77bcf86cd799439001', name: 'Test Member', role: 'sender', serverRole: 'user', hostStatus: 'none', isVerifiedHost: false, isPhoneVerified: true },
  balance: 1250, verification: 'none', requiresOnboarding: false,
};
const creator = { id: '507f1f77bcf86cd799439011', name: 'Test Creator', role: 'host', category: 'Music', online: true, verified: true, availableForCall: true, ratePerMin: 0, entryFee: 0 };
const host = { ...member, user: { ...member.user, id: creator.id, name: creator.name, role: 'host', serverRole: 'host', hostStatus: 'approved', isVerifiedHost: true }, verification: 'verified' };
const home = { hosts: [creator], stage: [], featured: creator, total: 1, page: 1, categories: ['Music'], availableCount: 1, broadcasterCount: 0, speedMatchEnabled: true, bonus: null, unreadCount: 0 };
const photoUrl = 'https://back.fixture.test/photo.png';
const messages = [
  { id: '507f1f77bcf86cd799439051', mine: true, text: 'Keep this conversation open', status: 'read', createdAt: new Date().toISOString() },
  { id: '507f1f77bcf86cd799439052', mine: false, kind: 'image', text: '', imageUrl: photoUrl, createdAt: new Date().toISOString() },
];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=', 'base64');
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const back = page => receive(page, 'app.back');
const current = page => page.evaluate(() => S.v);
const sent = (page, type) => page.evaluate(value => __sent.filter(message => message.type === value).map(message => message.data), type);
const navigate = (page, view, id) => page.evaluate(value => go(value.view, value.id), { view, id });

async function open(browser, errors) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/^Failed to load resource: net::ERR_/.test(message.text())) errors.push(message.text()); });
  await page.route(/^https?:\/\//, route => route.request().url() === photoUrl ? route.fulfill({ contentType: 'image/png', body: png }) : route.abort());
  await page.addInitScript(() => {
    window.__sent = [];
    window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) };
  });
  await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
  await page.evaluate(() => {
    window.__mediaStops = 0;
    window.ZimiMedia.attach = () => {};
    window.ZimiMedia.stop = () => { __mediaStops += 1; };
    window.ZimiMedia.prepare = async () => {};
  });
  return page;
}

async function seed(page, account = member) {
  await receive(page, 'session', account);
  await receive(page, 'data.home', home);
  await receive(page, 'wallet.balance', { coins: 1250, earningsPaise: 0 });
  await receive(page, 'data.chats', { chats: [], page: 1, total: 0, unreadCount: 0, unreadConversations: 0 });
  await receive(page, 'data.calls', { calls: [] });
  await navigate(page, 'home');
}

async function openThread(page) {
  await page.evaluate(id => zcOpen(id), creator.id);
  await receive(page, 'data.thread', { with: creator.id, canSend: true, messages });
  await page.locator('#ti').waitFor();
}

async function backLayoutChecks(browser, errors) {
  const page = await open(browser, errors);
  let icon;
  fs.mkdirSync(artifacts, { recursive: true });
  const check = async (label, selector = '.zb-back:visible') => {
    const button = page.locator(selector);
    assert.equal(await button.count(), 1, `${label}: one visible shared Back control`);
    const actual = await button.evaluate(button => {
      const rect = element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; };
      const bounds = rect(button), svg = button.querySelector('svg'), glyph = rect(svg), style = getComputedStyle(button);
      const probe = document.createElement('span');
      probe.style.cssText = 'position:fixed;visibility:hidden;background:var(--surface);color:var(--ink);border:1px solid var(--line)';
      document.body.append(probe);
      const theme = getComputedStyle(probe), expected = { background: theme.backgroundColor, color: theme.color, border: theme.borderTopColor };
      probe.remove();
      const clipped = [];
      for (let parent = button.parentElement; parent; parent = parent.parentElement) {
        const overflow = getComputedStyle(parent), box = rect(parent);
        if ((/(hidden|clip|auto|scroll)/.test(overflow.overflowX) && (bounds.x < box.x - 1 || bounds.right > box.right + 1)) ||
            (/(hidden|clip|auto|scroll)/.test(overflow.overflowY) && (bounds.y < box.y - 1 || bounds.bottom > box.bottom + 1))) clipped.push(parent.id || parent.className || parent.tagName);
      }
      return { bounds, glyph, expected, clipped, viewport: { width: innerWidth, height: innerHeight },
        type: button.type, label: button.getAttribute('aria-label'), icon: svg.innerHTML,
        background: style.backgroundColor, color: style.color, border: style.borderTopColor,
        borders: ['Top', 'Right', 'Bottom', 'Left'].map(side => [style[`border${side}Width`], style[`border${side}Style`]]),
        radii: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(corner => style[`border${corner}Radius`]),
        padding: style.padding, boxShadow: style.boxShadow,
        hit: document.elementsFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2).some(node => node === button || button.contains(node)) };
    });
    const near = (a, b, detail) => assert.ok(Math.abs(a - b) <= 0.75, `${label}: ${detail}, ${a} vs ${b}`);
    near(actual.bounds.width, 44, 'touch-target width'); near(actual.bounds.height, 44, 'touch-target height');
    near(actual.glyph.width, 21, 'arrow width'); near(actual.glyph.height, 21, 'arrow height');
    near(actual.glyph.x + actual.glyph.width / 2, actual.bounds.x + 22, 'chevron horizontal center');
    near(actual.glyph.y + actual.glyph.height / 2, actual.bounds.y + 22, 'chevron vertical center');
    assert.deepEqual(actual.borders, Array(4).fill(['1px', 'solid']), `${label}: shared hairline border`);
    assert.ok(actual.radii.every(radius => radius === '50%' || parseFloat(radius) >= 22), `${label}: circular corners`);
    assert.deepEqual({ background: actual.background, color: actual.color, border: actual.border }, actual.expected, `${label}: theme surface, ink and border match on every route`);
    assert.equal(actual.padding, '0px', `${label}: no route-specific inset`);
    assert.equal(actual.boxShadow, 'none', `${label}: no route-specific button shadow`);
    assert.equal(actual.type, 'button'); assert.ok(actual.label, `${label}: accessible Back action`);
    if (icon) assert.equal(actual.icon, icon, `${label}: identical chevron artwork`); else icon = actual.icon;
    assert.deepEqual(actual.clipped, [], `${label}: the whole touch target fits clipping ancestors`);
    assert.ok(actual.bounds.x >= 0 && actual.bounds.right <= actual.viewport.width && actual.bounds.y >= 0 && actual.bounds.bottom <= actual.viewport.height, `${label}: control fits the viewport`);
    assert.equal(actual.hit, true, `${label}: the button remains reachable above the screen content`);
  };
  const snapshot = async (name, dark, width) => {
    if (width === (dark ? 390 : 320)) await page.screenshot({ path: path.join(artifacts, `${name}-${dark ? 'dark' : 'light'}-${width}.png`) });
  };
  try {
    for (const dark of [false, true]) for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
      const context = `${dark ? 'dark' : 'light'} ${width}px`;
      await receive(page, 'session.none');
      await page.evaluate(() => { S.auth.busy = false; S.auth.step = 'phone'; go('login'); });
      await check(`onboarding ${context}`);
      await seed(page);
      for (const view of ['search', 'all-creators', 'notifications', 'coins', 'editprofile']) {
        await navigate(page, view); await check(`${view} ${context}`);
        if (view === 'search' || view === 'notifications') await snapshot(view, dark, width);
      }
      await navigate(page, 'settings'); await page.evaluate(() => zpOpen('account'));
      await check(`settings detail ${context}`);
      await openThread(page); await check(`chat ${context}`); await snapshot('chat', dark, width);
      await page.evaluate(() => ZimiOfficialChat.open('chats')); await check(`official chat ${context}`);
      for (const view of ['host', 'profile']) {
        await navigate(page, view, view === 'host' ? creator.id : undefined);
        await check(`${view} profile ${context}`);
      }
      await openThread(page);
      await page.evaluate(id => { homeGifts(id); homeGiftTopup(); }, creator.id);
      await check(`gift top-up ${context}`, '.zw-topup-heading .zb-back');
      await page.evaluate(() => homeCloseGifts());
      await navigate(page, 'precall', creator.id); await check(`call preparation ${context}`);
      await seed(page, host); await navigate(page, 'setup'); await check(`host setup ${context}`);
      await seed(page);
      await page.evaluate(id => { S.callId = 'layout-call'; S.callRate = 0; go('call', id); }, creator.id);
      await check(`media call ${context}`); await snapshot('call', dark, width);
      await page.evaluate(() => { S.callId = null; go('home'); });
    }
  } finally { await page.close(); }
}

async function navigationChecks(page) {
  await seed(page);
  for (const view of ['profile', 'settings', 'all-creators', 'chats']) {
    await navigate(page, view);
    if(view==='settings')assert.equal(await page.locator('.zp-settings-page header,.zp-settings-page .zb-back').count(),0,'Settings has no visual Back/header; Android Back still returns Home');
    await back(page);
    assert.equal(await current(page), 'home', `${view} returns Home instead of exiting`);
  }
  await navigate(page, 'profile');
  await page.evaluate(() => zpOpen('identity'));
  assert.equal(await current(page), 'settings-detail');
  assert.equal(await page.getByRole('heading', { name: 'Your BinzoLive ID', exact: true }).count(), 1);
  assert.equal(await page.locator('#zp-dialog').count(), 0, 'Profile settings details never create a modal');
  assert.equal(await page.locator('#nav button').count(), 0, 'A settings detail page hides primary tabs');
  await back(page);
  assert.equal(await current(page), 'profile', 'Profile ID returns to its dynamic caller');

  await navigate(page, 'settings');
  await page.evaluate(() => { zpOpen('account'); zpOpen('identity'); });
  assert.equal(await page.getByRole('heading', { name: 'Your BinzoLive ID', exact: true }).count(), 1);
  await back(page);
  assert.equal(await current(page), 'settings-detail');
  assert.equal(await page.getByRole('heading', { name: 'Account', exact: true }).count(), 1, 'Identity returns to Account first');
  assert.equal(await page.getByRole('button',{name:'Back to settings',exact:true}).count(),1,'Settings detail pages retain their visible Back action');
  await back(page);
  assert.equal(await current(page), 'settings', 'Account returns to Settings next');
  await back(page);
  assert.equal(await current(page), 'home', 'Settings then returns Home without exiting');

  for (const [menu, child, parentTitle, childTitle] of [
    ['privacy-menu', 'privacy', 'Privacy & Terms', 'Privacy & Blocked Users'],
    ['general', 'language', 'General', 'Language & Region'],
  ]) {
    await navigate(page, 'settings');
    await page.evaluate(({ menu, child }) => { zpOpen(menu); zpOpen(child); }, { menu, child });
    assert.equal(await page.getByRole('heading', { name: childTitle, exact: true }).count(), 1);
    await back(page);
    assert.equal(await current(page), 'settings-detail');
    assert.equal(await page.getByRole('heading', { name: parentTitle, exact: true }).count(), 1, `${childTitle} returns to ${parentTitle}`);
    await back(page);
    assert.equal(await current(page), 'settings', `${parentTitle} returns to Settings`);
  }

  for (const origin of ['profile', 'settings']) {
    await navigate(page, origin);
    await page.evaluate(() => ztOpen());
    assert.equal(await current(page), 'themes', 'Appearance is a full page');
    assert.equal(await page.getByRole('dialog').count(), 0, 'Appearance does not leave a settings modal open');
    await back(page);
    assert.equal(await current(page), origin, 'Native Back returns from Appearance to its caller');
    await navigate(page, 'editprofile');
    await back(page);
    assert.equal(await current(page), origin, 'Edit profile returns to the page that opened it');
  }
  await navigate(page, 'chats');
  await navigate(page, 'host', creator.id);
  await back(page);
  assert.equal(await current(page), 'chats', 'Public profile uses its existing origin-aware Back action');

  await openThread(page);
  await page.locator('.zc-thread-person').click();
  const otherHostId = '507f1f77bcf86cd799439012';
  await navigate(page, 'host', otherHostId);
  await back(page);
  assert.deepEqual(await page.evaluate(() => [S.v, S.h]), ['host', creator.id], 'Back returns to the specific previous profile');
  const threadOpens = (await sent(page, 'chat.open')).length;
  await back(page);
  assert.deepEqual(await page.evaluate(() => [S.v, S.h]), ['thread', creator.id], 'Back from nested profiles restores the original chat peer');
  await page.waitForFunction(count => __sent.filter(message => message.type === 'chat.open').length > count, threadOpens);
  assert.equal((await sent(page, 'chat.open')).at(-1).with, creator.id);

  await navigate(page, 'settings');
  await page.getByRole('button', { name: 'Open your profile', exact: true }).click();
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await back(page);
  assert.equal(await current(page), 'profile');
  await back(page);
  assert.equal(await current(page), 'settings', 'Profile Back remembers Settings after visiting the edit screen');

  await navigate(page, 'chats');
  await navigate(page, 'host', creator.id);
  await navigate(page, 'settings');
  await navigate(page, 'editprofile');
  await page.getByRole('button', { name: 'Create a post', exact: true }).click();
  await back(page);
  assert.equal(await current(page), 'profile');
  await back(page);
  assert.equal(await current(page), 'home', 'Opening an owner tool without a profile origin cannot reopen an old conversation');

  await navigate(page, 'home');
  await navigate(page, 'search');
  await page.evaluate(() => { S.sq = 'Test Creator'; homeSearchRequest(); });
  await navigate(page, 'host', creator.id);
  await back(page);
  assert.deepEqual(await page.evaluate(() => [S.v, S.sq]), ['search', 'Test Creator'], 'Profile Back restores the original search');
  assert.equal((await sent(page, 'profiles.search')).at(-1).q, 'Test Creator');
  await back(page);
  assert.equal(await current(page), 'home');
  await navigate(page, 'wallet');
  await back(page);
  assert.equal(await current(page), 'settings');
  assert.deepEqual(await sent(page, 'app.exit.request'), [], 'No inner page asks Android to exit');
  await navigate(page, 'home');
  await back(page);
  assert.deepEqual(await sent(page, 'app.exit.request'), [{}], 'Only root Back asks the native shell to confirm exit');
}

async function profileInterruptionChecks(page) {
  await seed(page);
  await navigate(page, 'all-creators');
  await navigate(page, 'host', creator.id);
  await receive(page, 'call.incoming', { callId: 'incoming-member-test', fromHost: true, from: { ...creator, id: '507f1f77bcf86cd799439012' } });
  assert.equal(await current(page), 'incoming');
  await back(page);
  assert.deepEqual(await page.evaluate(() => [S.v, S.h]), ['host', creator.id], 'Declining an incoming call resumes the host profile');
  await back(page);
  assert.equal(await current(page), 'all-creators', 'The dismissed call does not replace the profile origin');

  await seed(page, host);
  await navigate(page, 'user', member.user.id);
  await receive(page, 'call.incoming', { callId: 'incoming-host-test', from: member.user });
  assert.equal(await current(page), 'ring');
  await receive(page, 'call.ended', { callId: 'incoming-host-test' });
  assert.deepEqual(await page.evaluate(() => [S.v, S.u]), ['user', member.user.id], 'A missed call restores the exact member profile');
  await back(page);
  assert.equal(await current(page), 'home', 'Back continues to Home after returning from the call');
}

async function chatChecks(page) {
  await openThread(page);
  await page.evaluate(id => ZimiChatPhoto.open(id), messages[1].id);
  await page.locator('#zc-photo-viewer').waitFor();
  const closesBefore = (await sent(page, 'chat.photoViewer')).filter(message => message.open === false).length;
  await back(page);
  assert.equal(await page.locator('#zc-photo-viewer').count(), 0);
  assert.equal(await current(page), 'thread', 'One Back closes only the photo, not its thread');
  assert.equal((await sent(page, 'chat.photoViewer')).filter(message => message.open === false).length, closesBefore + 1, 'Photo cleanup occurs once');
  assert.equal(await page.locator('main.app').evaluate(element => element.inert), false, 'Closing a photo restores the app interaction surface');
  await page.evaluate(id => homeGifts(id), creator.id);
  await page.evaluate(() => homeGiftTopup());
  await back(page);
  assert.equal(await page.evaluate(() => CoinUI.topup), false, 'Back from top-up returns to gifts');
  assert.equal(await page.evaluate(() => Home.giftTo), creator.id);
  await back(page);
  assert.equal(await page.evaluate(() => Home.giftTo), null);
  assert.equal(await current(page), 'thread', 'Closing gifts preserves the underlying conversation');
  await page.evaluate(id => zcMessageMenu(id), messages[0].id);
  await back(page);
  assert.equal(await page.locator('.zc-message-menu').count(), 0);
  for (const [openMenu, selector] of [['zcThreadMenu', '.zc-thread-menu'], ['zcThreadAttach', '#zc-attach'], ['zcThreadEmoji', '#zc-emoji']]) {
    await page.evaluate(name => window[name](true), openMenu);
    assert.equal(await page.locator(selector).isVisible(), true);
    await back(page);
    assert.equal(await page.locator(selector).isVisible(), false, `${openMenu} closes before navigation`);
    assert.equal(await current(page), 'thread');
  }
  await page.evaluate(id => zcStartReply(id), messages[0].id);
  await back(page);
  assert.equal(await page.evaluate(() => Chats.reply), null, 'Back cancels reply context');
  await page.evaluate(id => zcStartEdit(id), messages[0].id);
  await back(page);
  assert.equal(await page.evaluate(() => Chats.editing), null, 'Back cancels editing context');
  await page.evaluate(() => {
    window.__realVoiceActive = ZimiChatVoice.active;
    window.__realVoiceCancel = ZimiChatVoice.cancel;
    window.__voiceCancelled = 0;
    ZimiChatVoice.active = () => true;
    ZimiChatVoice.cancel = () => { __voiceCancelled += 1; };
  });
  await back(page);
  assert.equal(await current(page), 'thread', 'Back preserves an unfinished voice recording');
  assert.equal(await page.evaluate(() => __voiceCancelled), 0, 'Voice recording is not silently discarded');
  await page.evaluate(() => { ZimiChatVoice.active = __realVoiceActive; ZimiChatVoice.cancel = __realVoiceCancel; });
  await back(page);
  assert.equal(await current(page), 'chats');
  for (const field of ['filtersOpen', 'composeOpen']) {
    await page.evaluate(value => { Chats[value] = true; r(); }, field);
    await back(page);
    assert.equal(await page.evaluate(value => Chats[value], field), false);
    assert.equal(await current(page), 'chats', 'Chat dialog dismissal keeps the Chats tab open');
  }
}

async function mediaChecks(page) {
  await seed(page);
  await navigate(page, 'precall', creator.id);
  await page.evaluate(() => {
    ZimiMedia.prepare = () => new Promise(resolve => { window.__finishPreparation = resolve; });
    homeStartCall(false);
  });
  assert.equal(await page.evaluate(() => Home.preparingCall), true);
  const startsBefore = (await sent(page, 'call.start')).length;
  await back(page);
  assert.equal(await page.evaluate(() => Home.preparingCall), false);
  assert.equal(await current(page), 'precall', 'First Back cancels pending camera preparation');
  await page.evaluate(() => __finishPreparation());
  assert.equal((await sent(page, 'call.start')).length, startsBefore, 'Late camera permission cannot start the cancelled call');
  await back(page);
  assert.equal(await current(page), 'home');

  for (const view of ['call', 'voice', 'hcall']) {
    await seed(page, view === 'hcall' ? host : member);
    await page.evaluate(({ view, peer }) => {
      S.callId = 'test-' + view;
      S.caller = { id: peer, n: 'Test Member', seed: 1, callId: S.callId };
      go(view, peer);
    }, { view, peer: creator.id });
    const endedBefore = (await sent(page, 'call.end')).length;
    // Back keeps the call going behind other screens, like other calling apps.
    await back(page);
    assert.equal(await current(page), 'home', `${view}: Back minimizes the call`);
    assert.equal(await page.evaluate(() => S.bgCall?.view), view);
    assert.equal(await page.locator('#zimi-ongoing').count(), 1, 'Other screens show the ongoing call');
    assert.equal((await sent(page, 'call.end')).length, endedBefore, 'Minimizing never ends the call');
    await back(page);
    assert.equal(await current(page), view, 'Back on Home returns to the call instead of leaving the app');
    assert.equal(await page.locator('#zimi-ongoing').count(), 0);
    // Ending still asks first from the call controls; Back closes that sheet and keeps the call.
    await page.evaluate(() => zrExit());
    assert.equal(await page.evaluate(() => Room.sheet), 'exit', `${view} asks before ending`);
    await back(page);
    assert.equal(await page.evaluate(() => Room.sheet), '');
    assert.equal(await current(page), view, 'Back from the end-call sheet keeps the call active');
    await page.evaluate(() => zrExit());
    await page.locator('.zr-sheet .zr-danger').click();
    assert.equal(await current(page), 'summary');
    assert.equal((await sent(page, 'call.end')).length, endedBefore + 1, 'Only explicit confirmation ends the call');
    await back(page);
    assert.equal(await current(page), 'home');
    assert.equal(await page.evaluate(() => S.callId), null);
  }

  for (const account of [member, host]) {
    await seed(page, account);
    await page.evaluate(() => { go('live'); go('broadcast'); });
    assert.equal(await current(page),'home','Paused streaming routes preserve the current Home screen');
    assert.equal(await page.evaluate(()=>Room.sheet),'','Blocked routes do not leave a room sheet behind');
    assert.equal((await sent(page,'stream.join')).length+(await sent(page,'stream.start')).length,0);
  }

  for (const view of ['dial', 'dialback']) {
    await seed(page, view === 'dialback' ? host : member);
    await page.evaluate(({ view, peer }) => {
      S.caller = { id: peer, n: 'Test Member', seed: 1, callId: 'test-dialback' };
      S.allowPreparedCall = true;
      go(view, peer);
      S.allowPreparedCall = false;
    }, { view, peer: creator.id });
    const endsBefore = (await sent(page, 'call.end')).length;
    // Back minimizes a ringing call too; the bar's red button cancels it where the person is.
    await back(page);
    assert.equal(await current(page), 'home', `${view}: Back minimizes the ringing call`);
    assert.equal((await sent(page, 'call.end')).length, endsBefore, 'The call keeps ringing');
    assert.match(await page.locator('#zimi-ongoing').innerText(), /Calling/);
    await page.locator('#zimi-ongoing .voiceend').click();
    assert.equal(await current(page), 'home');
    assert.equal(await page.locator('#zimi-ongoing').count(), 0);
    assert.equal((await sent(page, 'call.end')).length, endsBefore + 1);
    assert.equal((await sent(page, 'call.end')).at(-1).reason, 'cancelled');
  }

  await seed(page, host);
  await receive(page, 'verify.incoming', { callId: 'local-verification' });
  const verificationEnds = (await sent(page, 'verify.end')).length;
  await back(page);
  assert.equal(await page.locator('#zv-call').count(), 1, 'Back preserves verification and its media until an explicit action');
  assert.equal((await sent(page, 'verify.end')).length, verificationEnds);
  await page.locator('.zv-decline').click();
  assert.equal(await page.locator('#zv-call').count(), 0);
}

async function onboardingChecks(page) {
  await receive(page, 'session.none');
  await page.evaluate(() => { S.auth.busy = false; S.auth.uploading = false; S.auth.step = 'otp'; S.auth.code = '123'; go('login'); });
  await back(page);
  assert.equal(await page.evaluate(() => S.auth.step), 'phone');
  assert.equal(await current(page), 'login');
  await page.evaluate(() => { S.auth.busy = 'auth.otp'; });
  await back(page);
  assert.equal(await current(page), 'login', 'Busy onboarding cannot fall through to an exit request');
  await page.evaluate(() => { S.auth.busy = false; });
  await back(page);
  assert.equal(await current(page), 'welcome');
  const requestsBefore = (await sent(page, 'app.exit.request')).length;
  await back(page);
  assert.equal((await sent(page, 'app.exit.request')).length, requestsBefore + 1);
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    await backLayoutChecks(browser, errors);
    const page = await open(browser, errors);
    await navigationChecks(page);
    await profileInterruptionChecks(page);
    await seed(page);
    await chatChecks(page);
    await mediaChecks(page);
    await onboardingChecks(page);
    assert.deepEqual(errors, [], 'Back handling has no browser runtime errors');
    console.log('PASS back navigation: native bridge routing, Settings pages and chat overlays, photo cleanup, recording protection, call minimizing and end confirmation, disabled streaming, preparation cancellation and minimized ringing calls, onboarding, and root-only exit requests.');
    console.log('PASS Back layout: shared 44px bordered circle and centered 21px Android-style arrow, theme colors and unclipped targets across onboarding, search, chat, profiles, account details, coins, notifications, host setup and media at 320/390px in both themes.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
