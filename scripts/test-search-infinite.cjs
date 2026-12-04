/* Search auto-pagination against the packaged production UI and a local native
   bridge stub. External requests are blocked; no real account writes occur. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const id = n => n.toString(16).padStart(24, '0');
const account = (owner = 99, host = false) => ({ user: { id: id(owner), name: 'Search fixture', role: host ? 'host' : 'sender', serverRole: host ? 'host' : 'user', hostStatus: host ? 'approved' : 'none', isPhoneVerified: true, isVerifiedHost: host }, requiresOnboarding: false });
const profiles = Array.from({ length: 80 }, (_, i) => ({ id: id(1000 + i), name: `Profile ${String(i + 1).padStart(2, '0')}`, role: i % 2 ? 'sender' : 'host', serverRole: i % 2 ? 'user' : 'host', verified: i % 2 === 0, online: i % 3 !== 0, availableForCall: true }));
const result = (hosts, page = 1, total = 60, q = '', filter = 'all', limit = 20) => ({ hosts, page, total, q, filter, limit });
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const rows = page => page.locator('#home-search-results .zh-user-row');
const bottom = page => page.evaluate(() => { const scroll = document.getElementById('scroll-root'); scroll.scrollTop = scroll.scrollHeight; scroll.dispatchEvent(new Event('scroll')); });
const requests = page => page.evaluate(() => __sent.filter(message => message.type === 'profiles.search').map(message => message.data));
const pageCount = (page, number, q = '', filter = 'all') => page.evaluate(({ number, q, filter }) => __sent.filter(message => message.type === 'profiles.search' && message.data.page === number && message.data.q === q && message.data.filter === filter).length, { number, q, filter });
const waitPage = (page, number, count = 1, q = '', filter = 'all') => page.waitForFunction(({ number, count, q, filter }) => __sent.filter(message => message.type === 'profiles.search' && message.data.page === number && message.data.q === q && message.data.filter === filter).length === count, { number, count, q, filter }, { timeout: 5000 });

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  async function open(options = {}) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(5000); page.on('pageerror', error => errors.push(error.stack || error.message));
    await page.route('https://**/*', route => route.abort());
    await page.addInitScript(fallback => { window.__sent = []; window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) }; if (fallback) delete window.IntersectionObserver; }, !!options.fallback);
    await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
    const receive = (type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
    const deliver = async data => { await receive('data.search', data); await receive('data.loading', { resource: 'search', page: data.page, q: data.q, filter: data.filter, loading: false }); await settle(page); };
    await receive('session', account(99, !!options.host));
    await receive('data.home', { hosts: [], stage: [], featured: null, page: 1, total: 0, limit: 20, categories: [], unreadCount: 0 });
    await page.evaluate(() => go('search')); await deliver(result(profiles.slice(0, 20)));
    return { page, receive, deliver };
  }
  try {
    {
      const { page, receive, deliver } = await open();
      assert.equal(await page.getByRole('button', { name: 'Load more users', exact: true }).count(), 0);
      assert.equal(await pageCount(page, 2), 0, 'A long first page waits until the bottom approaches');
      await bottom(page); await waitPage(page, 2);
      const top = await page.evaluate(() => document.getElementById('scroll-root').scrollTop);
      assert.ok(top > 0); assert.equal(await rows(page).count(), 20);
      await page.getByRole('status', { name: 'Loading more profiles', exact: true }).waitFor();
      for (let i = 0; i < 5; i++) await page.evaluate(() => { r(); document.getElementById('scroll-root').dispatchEvent(new Event('scroll')); });
      await settle(page); assert.equal(await pageCount(page, 2), 1, 'Repeated callbacks do not issue parallel pages');
      assert.ok(Math.abs(await page.evaluate(() => document.getElementById('scroll-root').scrollTop) - top) < 3, 'Pending pagination preserves position');
      await deliver(result([profiles[19], ...profiles.slice(20, 39)], 2, 50));
      assert.equal(await rows(page).count(), 39, 'Overlapping profile IDs are deduplicated');
      assert.ok(Math.abs(await page.evaluate(() => document.getElementById('scroll-root').scrollTop) - top) < 3, 'Appending results preserves scroll');
      assert.equal(await pageCount(page, 3), 0, 'Content below the viewport is not eagerly fetched');
      await bottom(page); await waitPage(page, 3);
      await receive('data.loading', { resource: 'search', page: 3, q: '', filter: 'all', loading: false, error: 'More profiles are temporarily unavailable' });
      await receive('operation.error', { action: 'profiles.search', message: 'More profiles are temporarily unavailable' });
      await page.getByRole('alert').filter({ hasText: 'More profiles are temporarily unavailable' }).waitFor();
      assert.equal(await rows(page).count(), 39, 'Append errors leave the loaded directory usable');
      for (let i = 0; i < 4; i++) await bottom(page);
      await page.waitForTimeout(100); assert.equal(await pageCount(page, 3), 1, 'Errors wait for explicit retry');
      await page.getByRole('button', { name: 'Retry loading more users', exact: true }).click(); await waitPage(page, 3, 2);
      await deliver(result(profiles.slice(39, 50), 3, 50));
      assert.equal(await rows(page).count(), 50);
      await bottom(page); await settle(page); assert.equal(await pageCount(page, 4), 0, 'Final server total stops loading');
      await page.close();
    }
    for (const empty of [true, false]) {
      const { page, deliver } = await open(); await bottom(page); await waitPage(page, 2);
      await deliver(result(empty ? [] : profiles.slice(0, 20), 2, 100));
      for (let i = 0; i < 3; i++) await bottom(page);
      await settle(page); assert.equal(await rows(page).count(), 20);
      assert.equal(await pageCount(page, 3), 0, `${empty ? 'Empty' : 'Non-growing'} pages stop even with a stale total`);
      await page.close();
    }
    {
      const { page, deliver } = await open({ host: true });
      await deliver(result(profiles.slice(0, 2), 1, 3, '', 'all', 2)); await waitPage(page, 2);
      await deliver(result([profiles[2]], 2, 3, '', 'all', 2));
      assert.equal(await rows(page).count(), 3); assert.equal(await pageCount(page, 3), 0, 'A short viewport fills automatically for hosts');
      await page.close();
    }
    {
      const { page, receive, deliver } = await open();
      await bottom(page); await waitPage(page, 2);
      await page.getByRole('searchbox').fill('Current query'); await waitPage(page, 1, 1, 'Current query');
      await receive('data.search', result(profiles.slice(20, 40), 2, 60));
      assert.equal(await rows(page).count(), 0, 'Old-query append results cannot replace a pending new query');
      const current = profiles.slice(0, 20).map(row => ({ ...row, name: `Current query ${row.name}` }));
      await deliver(result(current, 1, 40, 'Current query'));
      await page.getByRole('button', { name: 'Online', exact: true }).click(); await waitPage(page, 1, 1, 'Current query', 'online');
      await receive('data.search', result(profiles.slice(20, 40), 2, 40, 'Current query', 'all'));
      assert.equal(await rows(page).count(), 0, 'Old All-filter pages cannot appear in Online');
      await deliver(result(current.map(row => ({ ...row, online: true })), 1, 40, 'Current query', 'online'));
      await bottom(page); await waitPage(page, 2, 1, 'Current query', 'online');
      await deliver(result(profiles.slice(20, 40).map(row => ({ ...row, name: `Current query ${row.name}`, online: true })), 2, 40, 'Current query', 'online'));
      assert.equal(await rows(page).count(), 40);
      await receive('session', account(98)); await page.evaluate(() => go('search'));
      assert.equal(await page.getByRole('searchbox').inputValue(), '');
      assert.equal(await rows(page).count(), 0, 'Account changes retire previously loaded directory pages');
      assert.equal(await page.getByRole('button', { name: 'All', exact: true }).getAttribute('aria-pressed'), 'true');
      await page.close();
    }
    {
      const { page, receive, deliver } = await open();
      await receive('app.background'); const background = await requests(page);
      await bottom(page); await settle(page); assert.deepEqual(await requests(page), background);
      await receive('app.foreground'); await waitPage(page, 2);
      await page.evaluate(() => go('chats')); await deliver(result(profiles.slice(20, 40), 2, 60));
      const away = await requests(page); await bottom(page); await settle(page);
      assert.deepEqual(await requests(page), away, 'Late pages cannot resume Search while viewing Chat');
      await receive('session.expired'); const expired = await requests(page);
      await receive('app.foreground'); await bottom(page); await settle(page);
      assert.deepEqual(await requests(page), expired, 'Expired sessions never continue the directory scan');
      await page.close();
    }
    {
      const { page, deliver } = await open({ fallback: true });
      await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, value: true }));
      await bottom(page); await settle(page); assert.equal(await pageCount(page, 2), 0);
      await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await waitPage(page, 2);
      await deliver(result(profiles.slice(20, 40), 2, 40));
      await bottom(page); await settle(page); assert.equal(await rows(page).count(), 40); assert.equal(await pageCount(page, 3), 0);
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS Search auto-pagination: scroll/singleflight, stable rows/position, dedup, retry, final/empty/non-growing stop, short viewport, host/member, query/filter/account isolation, foreground/route/session fences and scroll fallback');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
