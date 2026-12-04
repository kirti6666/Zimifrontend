/* Conversation auto-pagination in the packaged WebView UI. All data arrives
   through a local native stub; no real accounts/messages/API requests are used. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const id = n => n.toString(16).padStart(24, '0');
const member = { user: { id: id(99), name: 'Fixture Member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true }, requiresOnboarding: false };
const host = { ...member, user: { ...member.user, id: id(98), role: 'host', serverRole: 'host', hostStatus: 'approved', isVerifiedHost: true }, verification: 'verified' };
const conversations = Array.from({ length: 80 }, (_, i) => ({ id: id(2000 + i), user: { id: id(1000 + i), name: `Creator ${String(i + 1).padStart(2, '0')}`, role: 'host', serverRole: 'host', hostStatus: 'approved', online: true, availableForCall: true }, last: `Conversation ${i + 1}`, lastAt: new Date(Date.now() - i * 60000).toISOString(), lastKind: 'text', lastMine: false, lastStatus: 'sent', unread: i % 3 === 0 ? 1 : 0 }));
const chatData = (rows, page = 1, total = 60, limit = 20) => ({ chats: rows, total, page, limit, unreadCount: 20, unreadConversations: 20 });
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const rows = page => page.locator('#zc-list button.zc-row:not([data-official-chat])');
const scrollBottom = page => page.evaluate(() => { const scroll = document.getElementById('scroll-root'); scroll.scrollTop = scroll.scrollHeight; scroll.dispatchEvent(new Event('scroll')); });
const requests = page => page.evaluate(() => __sent.filter(message => message.type === 'chats.reload').map(message => message.data));
const countPage = (page, number) => page.evaluate(number => __sent.filter(message => message.type === 'chats.reload' && message.data.page === number).length, number);
const waitPage = (page, number, count = 1) => page.waitForFunction(({ number, count }) => __sent.filter(message => message.type === 'chats.reload' && message.data.page === number).length === count, { number, count }, { timeout: 5000 });
const tab = (page, name) => page.getByRole('tab', { name, exact: true });

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  async function open(options = {}) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.stack || error.message));
    await page.route('https://**/*', route => route.abort());
    await page.addInitScript(fallback => { window.__sent = []; window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) }; if (fallback) delete window.IntersectionObserver; }, !!options.fallback);
    await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
    const receive = (type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
    const deliver = async data => { await receive('data.chats', data); await receive('data.loading', { resource: 'chats', page: data.page, loading: false, ...(data.background ? { background: true } : {}) }); await settle(page); };
    await receive('session', options.host ? host : member);
    await receive('data.home', { hosts: [], stage: [], featured: null, total: 0, page: 1, limit: 20, categories: [], unreadCount: 0 });
    await page.evaluate(() => go('chats'));
    await deliver(chatData(conversations.slice(0, 20), 1, 60));
    return { page, receive, deliver };
  }
  try {
    // Real scroll geometry and actual pending UI, with a held page request.
    {
      const { page, receive, deliver } = await open();
      assert.equal(await page.getByRole('button', { name: 'Load more conversations', exact: true }).count(), 0);
      assert.equal(await countPage(page, 2), 0, 'Long lists wait for near-bottom scrolling');
      await scrollBottom(page); await waitPage(page, 2);
      const top = await page.evaluate(() => document.getElementById('scroll-root').scrollTop);
      assert.ok(top > 0);
      assert.equal(await rows(page).count(), 20, 'Loading another page keeps existing conversations visible');
      assert.ok(await page.locator('#zc-list .zc-skeleton-row').count() > 0, 'Next-page loading uses conversation-shaped placeholders');
      for (let i = 0; i < 5; i++) await page.evaluate(() => { r(); document.getElementById('scroll-root').dispatchEvent(new Event('scroll')); });
      await settle(page);
      assert.equal(await countPage(page, 2), 1, 'Redraws and repeated observer events share one in-flight request');
      assert.ok(Math.abs(await page.evaluate(() => document.getElementById('scroll-root').scrollTop) - top) < 3, 'Pagination pending preserves scroll');
      await deliver(chatData([conversations[19], ...conversations.slice(20, 39)], 2, 50));
      assert.equal(await rows(page).count(), 39, 'Overlapping pages do not duplicate conversation peers');
      assert.ok(Math.abs(await page.evaluate(() => document.getElementById('scroll-root').scrollTop) - top) < 3, 'Appending a page preserves scroll');
      assert.equal(await countPage(page, 3), 0, 'New rows below the viewport prevent eager full-inbox fetching');
      await scrollBottom(page); await waitPage(page, 3);
      await receive('data.loading', { resource: 'chats', page: 3, loading: false, error: 'More conversations temporarily unavailable' });
      await receive('operation.error', { action: 'chats.reload', message: 'More conversations temporarily unavailable' });
      await page.getByRole('alert').filter({ hasText: 'More conversations temporarily unavailable' }).waitFor();
      assert.equal(await rows(page).count(), 39, 'Failed pagination leaves current conversations readable');
      for (let i = 0; i < 4; i++) await scrollBottom(page);
      await page.waitForTimeout(160);
      assert.equal(await countPage(page, 3), 1, 'A visible failed boundary cannot retry itself in a loop');
      await page.getByRole('button', { name: /Retry.*conversations/i }).click(); await waitPage(page, 3, 2);
      await deliver(chatData(conversations.slice(39, 50), 3, 50));
      assert.equal(await rows(page).count(), 50);
      await scrollBottom(page); await settle(page);
      assert.equal(await countPage(page, 4), 0, 'Server total stops automatic loading');
      assert.equal(await page.locator('#zc-list .zc-skeleton-row').count(), 0);
      await page.close();
    }
    // An overestimated total cannot generate a request storm.
    for (const empty of [true, false]) {
      const { page, deliver } = await open();
      await scrollBottom(page); await waitPage(page, 2);
      await deliver(chatData(empty ? [] : conversations.slice(0, 20), 2, 100));
      for (let i = 0; i < 3; i++) await scrollBottom(page);
      await page.waitForTimeout(100);
      assert.equal(await rows(page).count(), 20);
      assert.equal(await countPage(page, 3), 0, `${empty ? 'Empty' : 'Non-growing'} pages stop despite a stale total`);
      await page.close();
    }
    // Client filters must be able to find matches beyond the first server page.
    for (const filter of ['search', 'unread']) {
      const { page, deliver } = await open({ host: filter === 'unread' });
      if (filter === 'search') await page.getByRole('textbox', { name: 'Search conversations', exact: true }).fill('Target host');
      else { await deliver(chatData(conversations.slice(0, 20).map(row => ({ ...row, unread: 0 })), 1, 40)); await tab(page, 'Unread').click(); }
      await waitPage(page, 2);
      await deliver(chatData(conversations.slice(20, 40).map((row, i) => ({ ...row, user: { ...row.user, name: filter === 'search' && i === 0 ? 'Target host' : row.user.name }, unread: i === 0 ? 1 : 0 })), 2, 40));
      assert.equal(await rows(page).count(), 1, 'A short filtered viewport auto-fills from later pages');
      assert.equal(await countPage(page, 3), 0);
      await page.close();
    }
    // Pagination is inactive off the conversation tabs or outside the foreground.
    {
      const { page, receive, deliver } = await open();
      for (const name of ['Calls', 'Missed calls']) {
        await tab(page, name).click(); const before = await requests(page);
        await scrollBottom(page); await settle(page);
        assert.deepEqual(await requests(page), before, `${name} is not the conversations paginator`);
      }
      await tab(page, 'All').click();
      await receive('app.background'); const before = await requests(page);
      await scrollBottom(page); await settle(page);
      assert.deepEqual(await requests(page), before, 'Backgrounded app never loads another page');
      await receive('app.foreground'); await waitPage(page, 2);
      await page.evaluate(() => go('profile'));
      await deliver(chatData(conversations.slice(20, 40), 2, 60));
      const away = await requests(page); await scrollBottom(page); await settle(page);
      assert.deepEqual(await requests(page), away, 'A late successful page cannot reattach a paginator on another screen');
      await page.evaluate(() => go('chats'));
      await receive('session.expired'); const expired = await requests(page);
      await receive('app.foreground'); await scrollBottom(page); await settle(page);
      assert.deepEqual(await requests(page), expired, 'Expired sessions do not keep an active paginator');
      assert.equal(await page.evaluate(() => Chats.rows.length), 0);
      await page.close();
    }
    // Older WebViews without IntersectionObserver use the actual scroll event.
    {
      const { page, deliver } = await open({ fallback: true });
      await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, value: true }));
      await scrollBottom(page); await settle(page);
      assert.equal(await countPage(page, 2), 0, 'A hidden document cannot prefetch through the scroll fallback');
      await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
      await waitPage(page, 2);
      await deliver(chatData(conversations.slice(20, 40), 2, 40));
      await scrollBottom(page); await settle(page);
      assert.equal(await rows(page).count(), 40); assert.equal(await countPage(page, 3), 0);
      await page.close();
    }
    assert.deepEqual(errors, [], 'Conversation pagination has no uncaught browser errors');
    console.log('PASS conversation auto-pagination: near-bottom loading, single flight, stable rows/scroll, dedup, explicit retry, final/empty/non-growing stop, filtered autofill, host/member, foreground/route/session fences, and older-WebView scroll fallback');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
