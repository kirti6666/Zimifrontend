/* Route-sensitive inbox regressions against the production bundle. All peers,
   acknowledgments and calls are local bridge fixtures; no service is contacted. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const id = n => Number(n).toString(16).padStart(24, '0');
const origin = Date.now() - 3_600_000;
const at = n => new Date(origin + n * 1000).toISOString();
const member = { id: id(1), name: 'Preview member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true };
const host = { id: id(2), name: 'Preview creator', role: 'host', serverRole: 'host', hostStatus: 'approved', isPhoneVerified: true, verified: true, isVerifiedHost: true, online: true, availableForCall: true, ratePerMin: 0 };
const other = { ...host, id: id(3), name: 'Other creator' };
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const sent = (page, type) => page.evaluate(type => __sent.filter(message => message.type === type).map(message => message.data), type);
const summary = (page, peer) => page.evaluate(peer => {
  const row = Chats.rows.find(row => row.user.id === peer);
  return { id: row.lastId, sequence: row.lastSequence, kind: row.lastKind, text: row.last, mine: row.lastMine, unread: row.unread };
}, peer.id);
const row = (page, peer) => page.locator(`.zc-row[data-conversation-peer="${peer.id}"]`);

async function makePage(browser, errors, user = member) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:\/\//, route => route.abort());
  await page.addInitScript(() => {
    window.__sent = [];
    window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) };
  });
  await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
  await receive(page, 'session', { user, verification: user === host ? 'verified' : 'none', requiresOnboarding: false });
  await receive(page, 'wallet.balance', { coins: 5000 });
  await receive(page, 'data.home', { hosts: [host, other], stage: [], featured: null, total: 2, page: 1 });
  await receive(page, 'data.catalog', { gifts: [], packs: [], paymentsAvailable: false });
  const peer = user === host ? member : host;
  await receive(page, 'data.chats', { chats: [peer, other].map((user, n) => ({
    id: id(90 + n), user, last: 'Previous conversation', lastId: id(100 + n), lastSequence: 10,
    lastAt: at(10 + n), lastKind: 'text', lastMine: false, lastStatus: 'sent', unread: 0, canSend: true,
  })), total: 2, page: 1, unreadCount: 0, unreadConversations: 0 });
  return { page, peer };
}

async function openThread(page, peer) {
  await page.evaluate(peer => zcOpen(peer), peer.id);
  await receive(page, 'data.thread', { with: peer.id, canSend: true, messages: [] });
  await page.locator('#ti').waitFor();
}

async function lateAcknowledgments(browser, errors) {
  const { page, peer } = await makePage(browser, errors);
  try {
    await openThread(page, peer);
    await page.locator('#ti').fill('Sent before leaving the conversation');
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    const pending = (await sent(page, 'chat.send')).at(-1);
    assert.ok(pending?.clientId, 'The text fixture starts a real pending send');
    await page.evaluate(() => go('chats'));
    const opens = (await sent(page, 'chat.open')).length;
    const text = { to: peer.id, id: id(201), clientId: pending.clientId, sent: pending.text, text: pending.text, sequence: 11, createdAt: at(100) };
    await receive(page, 'chat.sent', text);
    assert.equal(await row(page, peer).locator('.zc-message > span').innerText(), pending.text, 'Late text confirmation updates the visible inbox');
    assert.deepEqual(await summary(page, peer), { id: text.id, sequence: 11, kind: 'text', text: pending.text, mine: true, unread: 0 });
    assert.equal((await sent(page, 'chat.open')).length, opens, 'Late text confirmation does not reload history');

    // Media picker/recorder behavior has separate suites. Model their pending
    // requests here, then leave before the native upload acknowledgment arrives.
    for (const [kind, event, sequence, label] of [
      ['image', 'chat.photoSent', 12, 'Photo'], ['voice', 'chat.voiceSent', 13, 'Voice message'],
    ]) {
      await openThread(page, peer);
      const clientId = `pending-${kind}`;
      await page.evaluate(({ kind, clientId }) => {
        S.msgs.push({ mine: true, local: true, kind, clientId, status: 'sending', text: '' });
      }, { kind, clientId });
      await page.evaluate(() => go('chats'));
      const opens = (await sent(page, 'chat.open')).length;
      const message = { id: id(200 + sequence), kind, mine: true, text: '', clientId, sequence, createdAt: at(100 + sequence), status: 'sent' };
      await receive(page, event, kind === 'voice'
        ? { to: peer.id, clientId, message: { ...message, audioUrl: 'https://fixture.invalid/voice.m4a', durationMs: 2500 } }
        : { to: peer.id, ...message, reply: null });
      assert.equal(await row(page, peer).locator('.zc-message > span').innerText(), label, `Late ${kind} confirmation updates the visible inbox`);
      assert.deepEqual(await summary(page, peer), { id: message.id, sequence, kind, text: '', mine: true, unread: 0 });
      assert.equal(await page.evaluate(() => S.v), 'chats', 'A late acknowledgment never reopens its conversation');
      assert.equal(await page.locator('.zc-row[data-conversation-peer]').first().getAttribute('data-conversation-peer'), peer.id);
      assert.equal((await sent(page, 'chat.open')).length, opens, 'A late media acknowledgment does not reload history');
    }
  } finally { await page.close(); }
}

async function activeCallEvents(browser, errors) {
  const { page, peer } = await makePage(browser, errors);
  try {
    await page.evaluate(({ peer, callId }) => {
      S.callId = callId; S.callRate = 0;
      go('call', peer.id);
      Home.mediaStatus = 'Connected'; r();
      S.rmsgs = [['me', 'Me', 'Existing call conversation']]; paintFeed();
      window.__callNodes = { surface: document.querySelector('.zr-call'), feed: document.getElementById('rfeed'), videos: [...document.querySelectorAll('video')] };
    }, { peer, callId: id(300) });
    await page.locator('#rfeed').waitFor();
    assert.equal(await page.evaluate(() => !!__callNodes.surface), true, 'The fixture renders the call surface');
    const before = await summary(page, peer);
    for (const inCall of [true, false]) {
      await receive(page, 'chat.message', { from: peer.id, id: id(inCall ? 400 : 401), sequence: 90, createdAt: at(900), text: 'Automated call greeting', automated: true, inCall });
      assert.deepEqual(await summary(page, peer), before, 'Suppressed automated call messages cannot overwrite the inbox');
      assert.equal(await page.evaluate(() => S.rmsgs.length), 1, 'Suppressed automated call messages cannot enter the live feed');
    }
    for (const [kind, sequence] of [['text', 11], ['image', 12], ['voice', 13]]) {
      const message = { from: peer.id, id: id(500 + sequence), sequence, createdAt: at(200 + sequence), kind,
        text: kind === 'text' ? 'Ordinary message during a call' : '', automated: false, inCall: true, callId: id(300),
        ...(kind === 'image' ? { imageUrl: 'https://fixture.invalid/photo.jpg' } : {}),
        ...(kind === 'voice' ? { audioUrl: 'https://fixture.invalid/voice.m4a', durationMs: 2500 } : {}) };
      await receive(page, 'chat.message', message);
      assert.deepEqual(await summary(page, peer), before, `An incoming in-call ${kind} stays out of the inbox preview and unread count`);
      assert.equal(await page.locator('#rfeed').innerText().then(text => text.includes('Existing call conversation')), true, 'Incoming messages retain the existing call feed');
      assert.equal(await page.evaluate(() => S.v === 'call' && __callNodes.surface === document.querySelector('.zr-call') &&
        __callNodes.feed === document.getElementById('rfeed') && __callNodes.videos.every(video => video.isConnected)), true,
      'Call messages preserve the active route, call surface, feed container and video elements');
    }
    assert.equal(await page.locator('#rfeed').innerText().then(text => text.includes('Ordinary message during a call')), true, 'In-call text reaches the live call feed');
    await receive(page, 'chat.message', { from: peer.id, id: id(600), sequence: 2, createdAt: at(260), kind: 'gift', text: '', automated: false, giftCallId: id(300),
      gift: { name: 'Rose', emoji: '🌹', coins: 10, quantity: 1, mediaUrl: 'https://fixture.invalid/rose.webp' } });
    assert.deepEqual(await summary(page, peer), before, 'A call gift receipt stays out of the inbox preview');
    // A message written in the chat thread (not the call) is real chat history.
    await receive(page, 'chat.message', { from: peer.id, id: id(610), sequence: 20, createdAt: at(270), kind: 'text', text: 'Sent from the chat thread', automated: false });
    const current = await summary(page, peer);
    assert.equal(current.id, id(610), 'A message sent outside the call advances the inbox');
    assert.equal(current.text, 'Sent from the chat thread'); assert.equal(current.mine, false);
    await page.evaluate(() => { callMinimize(); go('chats'); });
    assert.equal(await row(page, peer).locator('.zc-message > span').innerText(), 'Sent from the chat thread', 'The inbox shows only messages sent outside the call');
    await receive(page, 'chat.message', { from: peer.id, id: id(620), sequence: 21, createdAt: at(280), kind: 'text', text: 'Another call message', automated: false, inCall: true, callId: id(300) });
    assert.equal((await summary(page, peer)).id, id(610), 'A call message received while the call is minimized stays out of the inbox');
    assert.equal(await page.evaluate(() => S.rmsgs.some(row => row[2] === 'Another call message')), true, 'It is kept for the call feed instead');
    assert.equal(await page.evaluate(() => !!S.bgCall), true, 'Inspecting the inbox keeps the call active');
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    await lateAcknowledgments(browser, errors);
    await activeCallEvents(browser, errors);
    assert.deepEqual(errors, []);
    console.log('PASS chat preview events: late text/photo/voice acknowledgments after navigation, call messages and gifts kept out of the inbox (also while minimized), ordinary messages still advance it, preserved call feed, and automated call-message suppression');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
