/* Live conversation behavior against the production bundle. Every account,
   message and acknowledgment is a local bridge fixture; no service is used. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const id = n => Number(n).toString(16).padStart(24, '0');
const origin = Date.now() - 3_600_000;
const at = n => new Date(origin + n * 1000).toISOString();
const member = { user: { id: id(1), name: 'Live member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true }, verification: 'none', requiresOnboarding: false };
const peer = { id: id(2), name: 'Mira Live', role: 'host', serverRole: 'host', hostStatus: 'approved', online: true, verified: true, availableForCall: true };
const other = { ...peer, id: id(3), name: 'Another creator' };
const history = Array.from({ length: 60 }, (_, n) => ({ id: id(1000 + n), sequence: n + 1, mine: n % 4 === 0,
  text: `Message ${n + 1}: keep this conversation readable while new messages arrive.`, createdAt: at(n), status: 'sent',
  ...(n === 3 ? { text: '', kind: 'image', imageUrl: 'https://media.fixture.test/chat-photo.svg' } : {}),
  ...(n === 58 ? { text: '', deleted: true, deletedAt: at(n) } : {}) }));
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const sent = (page, type) => page.evaluate(type => __sent.filter(message => message.type === type).map(message => message.data), type);
const readIds = async page => (await sent(page, 'chat.read')).flatMap(request => request.messageIds);
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 1, `${label}: ${actual} vs ${expected}`);
const incoming = (n, sequence, from = peer.id) => ({ from, id: id(n), sequence, text: `Live incoming ${n}`, createdAt: at(100 + sequence) });

async function makePage(browser, errors, messages = history) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:\/\//, route => route.request().url() === 'https://media.fixture.test/chat-photo.svg'
    ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="144"><rect width="192" height="144" fill="#db7196"/><circle cx="96" cy="72" r="34" fill="#ffe0ac"/></svg>' })
    : route.abort());
  await page.addInitScript(() => {
    window.__sent = [];
    window.ReactNativeWebView = { postMessage: raw => {
      const message = JSON.parse(raw); __sent.push(message);
      if (message.type === 'chat.read') queueMicrotask(() => Native.receive({ type: 'chat.readSaved',
        data: { with: message.data.with, messageIds: message.data.messageIds, readAt: new Date().toISOString() } }));
    } };
  });
  await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
  await receive(page, 'session', member);
  await receive(page, 'wallet.balance', { coins: 5000 });
  await receive(page, 'data.home', { hosts: [peer, other], stage: [], featured: null, total: 2, page: 1 });
  await receive(page, 'data.catalog', { gifts: [], packs: [], paymentsAvailable: false });
  await receive(page, 'data.chats', { chats: [peer, other].map((user, n) => ({ id: id(90 + n), user, last: 'A conversation', lastAt: at(60), unread: 0, canSend: true })), total: 2, page: 1, unreadCount: 0, unreadConversations: 0 });
  await page.evaluate(peer => zcOpen(peer), peer.id);
  await page.waitForFunction(() => __sent.some(message => message.type === 'chat.open'));
  await receive(page, 'data.thread', { with: peer.id, canSend: true, messages });
  await page.locator('#ti').waitFor(); await settle(page);
  return page;
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    const page = await makePage(browser, errors);
    const initialReads = await readIds(page);
    assert.ok(initialReads.includes(id(1059)), 'The visible last incoming message is acknowledged');
    assert.equal(await page.locator(`#zc-m-${id(1058)} .zc-deleted`).isVisible(), true);
    assert.equal(initialReads.includes(id(1058)), false, 'A visible unread tombstone is never submitted for a read acknowledgment');
    assert.ok(!initialReads.includes(id(1001)) && initialReads.length < 20, 'Loading sixty messages does not read offscreen history');
    const visible = await page.evaluate(() => {
      const history = document.getElementById('tf'), bounds = history.getBoundingClientRect();
      return [...history.querySelectorAll('.zc-msg.theirs')].filter(node => {
        const box = node.getBoundingClientRect(); return box.bottom > bounds.top && box.top < bounds.bottom;
      }).map(node => node.id.slice(5));
    });
    assert.ok(initialReads.every(id => visible.includes(id)), 'Only messages intersecting the actual history viewport are read');
    assert.ok(visible.includes(id(1058)), 'The deleted-message regression fixture is actually inside the history viewport');
    assert.ok((await sent(page, 'chat.read')).every(request => request.with === peer.id && request.messageIds.length <= 100));

    await page.locator('#tf').evaluate(node => { node.scrollTop = 0; node.dispatchEvent(new Event('scroll')); });
    await settle(page);
    const input = page.locator('#ti'); await input.fill('Keep this draft and caret');
    await input.evaluate(node => { node.focus(); node.setSelectionRange(5, 12); window.__keptComposer = node; });
    const before = await page.evaluate(({ textId, photoId }) => {
      const history = document.getElementById('tf');
      window.__keptText = document.querySelector(`#zc-m-${textId} .zc-text-content`).firstChild;
      window.__keptPhoto = document.querySelector(`#zc-m-${photoId} img`);
      return { scroll: history.scrollTop, height: history.clientHeight };
    }, { textId: id(1001), photoId: id(1003) });
    const opened = (await sent(page, 'chat.open')).length;
    await receive(page, 'chat.message', incoming(5000, 61)); await settle(page);
    assert.equal((await sent(page, 'chat.open')).length, opened, 'A live message never triggers a history reload');
    assert.equal((await readIds(page)).includes(id(5000)), false, 'An arriving message below a scrolled-away viewport stays unread');
    near(await page.locator('#tf').evaluate(node => node.scrollTop), before.scroll, 'Incoming messages preserve the scrolled history position');
    assert.equal(await page.locator('.zc-jump-latest').isVisible(), true);
    assert.deepEqual(await input.evaluate(node => ({ same: node === window.__keptComposer, focused: node === document.activeElement,
      value: node.value, start: node.selectionStart, end: node.selectionEnd })),
    { same: true, focused: true, value: 'Keep this draft and caret', start: 5, end: 12 });
    assert.equal(await page.evaluate(({ textId, photoId }) => window.__keptText === document.querySelector(`#zc-m-${textId} .zc-text-content`).firstChild &&
      window.__keptPhoto === document.querySelector(`#zc-m-${photoId} img`), { textId: id(1001), photoId: id(1003) }), true,
    'Existing message text and photo DOM nodes survive live insertion');

    const selected = await page.evaluate(() => {
      const range = document.createRange(); range.setStart(window.__keptText, 4); range.setEnd(window.__keptText, 14);
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); return selection.toString();
    });
    await receive(page, 'chat.message', incoming(5001, 62)); await settle(page);
    assert.equal(await page.evaluate(() => getSelection().toString()), selected, 'Selecting message text survives a different incoming message');
    assert.equal((await readIds(page)).includes(id(5001)), false);

    await receive(page, 'chat.typing', { from: other.id, typing: true, expiresAt: new Date(Date.now() + 6000).toISOString() });
    assert.equal(await page.locator('#zc-typing-indicator').isVisible(), false, 'Another peer never creates a typing bubble');
    await receive(page, 'chat.typing', { from: peer.id, typing: true, expiresAt: new Date(Date.now() + 350).toISOString() });
    assert.equal(await page.locator('#zc-typing-indicator').isVisible(), true);
    assert.ok((await page.locator('#zc-typing-indicator i').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationName))).every(value => value === 'none'), 'Reduced motion shows static typing dots');
    near(await page.locator('#tf').evaluate(node => node.scrollTop), before.scroll, 'Typing does not pull a scrolled-away reader to the bottom');
    await page.waitForFunction(() => document.getElementById('zc-typing-indicator').hidden);
    assert.equal(await page.locator('#zc-thread-status').textContent(), 'Online', 'Expired typing returns to normal peer status');

    await page.locator('.zc-jump-latest').click(); await settle(page);
    assert.equal(await page.locator('.zc-jump-latest').isVisible(), false);
    assert.ok((await readIds(page)).includes(id(5000)) && (await readIds(page)).includes(id(5001)), 'Jumping to new messages acknowledges them after they become visible');
    await page.getByRole('button', { name: 'Gift', exact: true }).click();
    await page.getByRole('dialog', { name: 'Send a gift', exact: true }).waitFor();
    await receive(page, 'chat.message', incoming(7000, 63)); await settle(page);
    assert.equal((await readIds(page)).includes(id(7000)), false, 'A gift modal covering the conversation prevents messages beneath it being marked read');
    await page.getByRole('button', { name: 'Close gifts', exact: true }).click(); await settle(page);
    assert.ok((await readIds(page)).includes(id(7000)), 'Closing the modal acknowledges the newly revealed message');
    await receive(page, 'app.background'); const backgroundReads = (await sent(page, 'chat.read')).length;
    await receive(page, 'chat.message', incoming(5002, 64));
    await receive(page, 'chat.message', incoming(6000, 65, other.id)); await settle(page);
    assert.equal((await sent(page, 'chat.read')).length, backgroundReads, 'A backgrounded conversation never acknowledges arriving messages');
    assert.equal((await readIds(page)).includes(id(6000)), false);
    await receive(page, 'app.foreground');
    await receive(page, 'data.thread', { with: peer.id, canSend: true, messages: [{ ...incoming(5002, 64), mine: false }] }); await settle(page);
    assert.ok((await readIds(page)).includes(id(5002)), 'Foreground reconciliation acknowledges the now-visible message');
    await page.evaluate(() => go('home')); const leftReads = (await sent(page, 'chat.read')).length;
    await receive(page, 'chat.message', incoming(5003, 66)); await settle(page);
    assert.equal((await sent(page, 'chat.read')).length, leftReads, 'Leaving the thread prevents new read acknowledgments');
    assert.equal((await readIds(page)).includes(id(1058)), false, 'Repaints and repeated visibility changes never retry the rejected tombstone ID');
    await page.close();

    const early = await makePage(browser, errors, []);
    await early.locator('#ti').fill('Fast reply'); await early.getByRole('button', { name: 'Send message', exact: true }).click();
    const outgoing = (await sent(early, 'chat.send')).at(-1), canonical = id(7100);
    await receive(early, 'chat.read', { with: peer.id, conversationIds: [id(90)], messageIds: [canonical], readAt: new Date().toISOString() });
    await receive(early, 'chat.sent', { to: peer.id, id: canonical, clientId: outgoing.clientId, sent: 'Fast reply', text: 'Fast reply', createdAt: at(200), sequence: 1 });
    assert.equal(await early.locator(`.zc-seen[data-message-id="${canonical}"]`).count(), 1, 'A real read receipt arriving before send acknowledgment becomes Seen when its message is confirmed');
    await receive(early, 'data.thread', { with: peer.id, canSend: true, messages: [{ id: canonical, clientId: outgoing.clientId, mine: true, text: 'Fast reply', createdAt: at(200), sequence: 1, status: 'sent' }] });
    assert.equal(await early.locator(`.zc-seen[data-message-id="${canonical}"]`).count(), 1, 'A stale history response never regresses Seen');
    assert.deepEqual(errors, []);
    console.log('PASS live chat: visible-only reads, foreground/peer isolation, incremental photo/text DOM, draft/caret/selection/scroll preservation, jump-to-latest, typing expiry/reduced motion, and early Seen receipts');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
