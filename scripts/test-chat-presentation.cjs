/* Conversation presentation against the production bundle. Accounts, messages,
   receipts and time are isolated fixtures; no network service is contacted. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const artifacts = path.join(root, 'artifacts', 'chat-presentation');
const id = n => Number(n).toString(16).padStart(24, '0');
const now = Date.UTC(2026, 10, 30, 12, 0, 0);
const at = offset => new Date(now + offset).toISOString();
const member = { user: { id: id(1), name: 'Presentation member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true }, verification: 'none', requiresOnboarding: false };
const peer = { id: id(2), name: 'Mira', role: 'host', serverRole: 'host', hostStatus: 'approved', online: true, verified: true, availableForCall: true };
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const message = (n, text, mine = false, extra = {}) => ({ id: id(n), sequence: n, mine, text, createdAt: at(-3_600_000 + n * 1000), status: 'sent', ...extra });

async function makePage(browser, errors, messages, clock = false) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:\/\//, route => route.abort());
  await page.addInitScript(() => {
    window.__sent = [];
    window.ReactNativeWebView = { postMessage: raw => {
      const request = JSON.parse(raw); __sent.push(request);
      if (request.type === 'chat.read') queueMicrotask(() => Native.receive({ type: 'chat.readSaved', data: {
        with: request.data.with, messageIds: request.data.messageIds, readAt: new Date().toISOString(),
      } }));
    } };
  });
  if (clock) await page.clock.install({ time: new Date(now - 5000) });
  await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
  await receive(page, 'session', member);
  await receive(page, 'wallet.balance', { coins: 5000 });
  await receive(page, 'data.home', { hosts: [peer], stage: [], featured: null, total: 1, page: 1 });
  await receive(page, 'data.catalog', { gifts: [], packs: [], paymentsAvailable: false });
  await receive(page, 'data.chats', { chats: [{ id: id(90), user: peer, last: 'A conversation', lastAt: at(-1000), unread: 0, canSend: true }], total: 1, page: 1, unreadCount: 0, unreadConversations: 0 });
  await page.evaluate(peerId => zcOpen(peerId), peer.id);
  await page.waitForFunction(() => __sent.some(request => request.type === 'chat.open'));
  await receive(page, 'data.thread', { with: peer.id, canSend: true, messages });
  await page.locator('#ti').waitFor(); await settle(page);
  if (clock) { await page.clock.pauseAt(new Date(now)); await page.clock.runFor(30); }
  return page;
}

async function bubbleStyles(page, messageId) {
  return page.locator(`#zc-m-${messageId}`).evaluate(node => {
    const bubble = node.querySelector('.zc-text-bubble'), style = getComputedStyle(bubble);
    return { classes: node.className, text: bubble.querySelector('.zc-text-content').textContent,
      corners: [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius],
      background: style.backgroundColor, border: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
      shadow: style.boxShadow, fontSize: style.fontSize };
  });
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  fs.mkdirSync(artifacts, { recursive: true });
  try {
    const groups = [
      [101, 'Are you joining tonight?', false, 'start', [18, 18, 18, 4]],
      [102, 'I saved you a spot.', false, 'middle', [4, 18, 18, 4]],
      [103, 'See you at eight!', false, 'end', [4, 18, 18, 18]],
      [104, 'Yes, I will be there.', true, 'start', [18, 18, 4, 18]],
      [105, 'Just finishing work.', true, 'middle', [18, 4, 4, 18]],
      [106, 'See you soon.', true, 'end', [18, 4, 18, 18]],
      [107, 'Perfect!', false, 'single', [18, 18, 18, 18]],
      [108, 'Looking forward to it.', true, 'single', [18, 18, 18, 18]],
    ];
    const grouped = await makePage(browser, errors, groups.map(([n, text, mine]) => message(n, text, mine)));
    for (const dark of [false, true]) for (const width of [390, 320]) {
      await grouped.setViewportSize({ width, height: 844 });
      await grouped.evaluate(value => ZimiThemes.setDark(value), dark); await settle(grouped);
      for (const [n, , mine, part, corners] of groups) {
        const actual = await bubbleStyles(grouped, id(n));
        assert.ok(actual.classes.split(' ').includes(`zc-group-${part}`), `${mine ? 'Outgoing' : 'Incoming'} message ${n} has its actual ${part} grouping`);
        assert.deepEqual(actual.corners, corners.map(value => `${value}px`), `${dark ? 'Dark' : 'Light'} ${width}px ${mine ? 'outgoing' : 'incoming'} ${part} corners`);
        const timestamp = grouped.locator(`#zc-m-${id(n)} .zc-text-bubble time.zc-message-time`);
        assert.equal(await timestamp.count(), 1, 'Each text bubble shows its own timestamp');
        assert.equal(await timestamp.getAttribute('datetime'), at(-3_600_000 + n * 1000), 'Inline time retains the original server timestamp');
      }
      await grouped.locator('#tf').evaluate(node => { node.scrollTop = 0; });
      await grouped.screenshot({ path: path.join(artifacts, `groups-${dark ? 'dark' : 'light'}-${width}.png`) });
    }
    await grouped.close();

    const emojiCases = [
      ['😊', true], ['👍🏽', true], ['👩🏽‍💻', true], ['👨‍👩‍👧‍👦', true], ['🇮🇳', true], ['1️⃣', true],
      ['❤️', true], ['🏳️‍🌈', true], ['👍🏿 👨‍🚀', true], ['😀\n🔥', true],
      ['Hello 😊', false], ['123', false], ['1', false], ['#', false], ['*', false], ['👍🏽 ok', false], ['🙂!', false], ['好😊', false],
    ];
    const emoji = await makePage(browser, errors, emojiCases.map(([text], n) => message(201 + n, text, n % 2 === 0)));
    for (const dark of [false, true]) for (const width of [390, 320]) {
      await emoji.setViewportSize({ width, height: 844 });
      await emoji.evaluate(value => ZimiThemes.setDark(value), dark); await settle(emoji);
      for (const [[text, only], n] of emojiCases.map((entry, n) => [entry, n])) {
        const actual = await bubbleStyles(emoji, id(201 + n));
        assert.equal(actual.classes.split(' ').includes('zc-emoji-only'), only, `${JSON.stringify(text)} emoji-only classification`);
        assert.equal(actual.text.replace(/\s+/g, ' '), text.replace(/\s+/g, ' '), 'Emoji and text content remain intact');
        if (only) {
          assert.equal(actual.background, 'rgba(0, 0, 0, 0)', `Emoji-only ${JSON.stringify(text)} has no bubble background`);
          assert.deepEqual(actual.border, ['0px', '0px', '0px', '0px']);
          assert.equal(actual.shadow, 'none'); assert.equal(actual.fontSize, '32px');
          assert.ok(actual.classes.split(' ').includes('zc-group-single'), 'Emoji-only rows do not connect adjacent text bubbles');
        } else assert.notEqual(actual.background, 'rgba(0, 0, 0, 0)', `Mixed text or numeral ${JSON.stringify(text)} keeps its normal bubble`);
      }
      await emoji.locator('#tf').evaluate(node => { node.scrollTop = 0; });
      await emoji.screenshot({ path: path.join(artifacts, `emoji-${dark ? 'dark' : 'light'}-${width}.png`) });
    }
    await emoji.close();

    const seenId = id(999), clockMessages = Array.from({ length: 32 }, (_, n) => message(800 + n, `Earlier conversation message ${n + 1}`, n % 2 === 0, { status: 'read' }));
    clockMessages.push(message(999, 'See you soon.', true, { status: 'read', readAt: at(-10_000), createdAt: at(-120_000) }));
    const seen = await makePage(browser, errors, clockMessages, true);
    const label = seen.locator(`.zc-seen[data-message-id="${seenId}"]`);
    assert.equal(await label.textContent(), 'Seen just now');
    const before = await seen.evaluate(firstId => {
      const history = document.getElementById('tf'), input = document.getElementById('ti');
      history.scrollTop = 0;
      input.value = 'Keep this draft and caret'; input.focus({ preventScroll: true }); input.setSelectionRange(5, 12);
      window.__keptSeen = document.querySelector('.zc-seen'); window.__keptComposer = input;
      window.__keptMessage = document.getElementById(`zc-m-${firstId}`); window.__keptText = window.__keptMessage.querySelector('.zc-text-content').firstChild;
      return history.scrollTop;
    }, id(800));
    await seen.clock.fastForward(60_000);
    assert.equal(await label.textContent(), 'Seen 1 min ago', 'An open conversation updates its receipt without another server event');
    await seen.clock.fastForward(60_000);
    assert.equal(await label.textContent(), 'Seen 2 min ago');
    assert.deepEqual(await seen.evaluate(firstId => {
      const input = document.getElementById('ti'), message = document.getElementById(`zc-m-${firstId}`);
      return { sameSeen: window.__keptSeen === document.querySelector('.zc-seen'), sameComposer: window.__keptComposer === input,
        sameMessage: window.__keptMessage === message, sameText: window.__keptText === message.querySelector('.zc-text-content').firstChild,
        focused: input === document.activeElement, text: input.value, start: input.selectionStart, end: input.selectionEnd, scroll: document.getElementById('tf').scrollTop };
    }, id(800)), { sameSeen: true, sameComposer: true, sameMessage: true, sameText: true, focused: true, text: 'Keep this draft and caret', start: 5, end: 12, scroll: before });
    for (const dark of [false, true]) for (const width of [390, 320]) {
      await seen.setViewportSize({ width, height: 844 });
      await seen.evaluate(value => ZimiThemes.setDark(value), dark); await seen.clock.runFor(50);
      await seen.locator('#tf').evaluate(node => { node.scrollTop = node.scrollHeight; });
      await seen.screenshot({ path: path.join(artifacts, `seen-${dark ? 'dark' : 'light'}-${width}.png`) });
    }
    await receive(seen, 'app.background'); await seen.clock.fastForward(120_000);
    assert.equal(await label.textContent(), 'Seen 2 min ago', 'The receipt clock pauses while the app is backgrounded');
    await receive(seen, 'app.foreground'); await seen.clock.runFor(100);
    assert.equal(await label.textContent(), 'Seen 4 min ago', 'Foregrounding refreshes the age from the original read timestamp');
    await seen.evaluate(() => go('home')); await seen.clock.fastForward(60_000);
    assert.equal(await seen.locator('.zc-seen').count(), 0, 'Leaving the thread retires its receipt UI');
    await seen.close();

    for (const [readAt, expected] of [[undefined, 'Seen'], ['invalid-timestamp', 'Seen'], [at(60_000), 'Seen just now'],
      [at(-3_600_000), 'Seen 1 hr ago'], [at(-86_400_000), 'Seen 1 day ago'], [at(-172_800_000), 'Seen 2 days ago']]) {
      const page = await makePage(browser, errors, [message(901, 'A real read receipt', true, { status: 'read', readAt })], true);
      assert.equal(await page.locator('.zc-seen').textContent(), expected, `Read timestamp ${String(readAt)} renders ${expected}`);
      if (readAt === undefined || readAt === 'invalid-timestamp') {
        await page.clock.fastForward(120_000);
        assert.equal(await page.locator('.zc-seen').textContent(), 'Seen', 'Missing or malformed read time never acquires an invented relative age');
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS chat presentation: grouped incoming/outgoing corners in both themes at 320/390px, complex emoji-only transparency, authentic relative Seen times, advancing/background clock, and preserved DOM/draft/caret/scroll');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
