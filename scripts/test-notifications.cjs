/* Notification inbox regression contracts. All accounts, requests and results
   are local fixtures; this suite never contacts or changes a real account. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '..');
const artifacts = path.join(root, 'artifacts');
const sourceMode = process.env.NOTIFICATIONS_USE_SOURCE === '1';
async function openBundle(page, preview = false) {
  const file = path.join(root, preview ? 'dist/index.html' : 'assets/aurora.html');
  if (!sourceMode) return page.goto(pathToFileURL(file).href + '?role=sender');
  let html = fs.readFileSync(file, 'utf8');
  for (const [current, next] of [['notifications.js', 'navigation.js'], ['notifications.css', 'payouts.css'], ['flat.css', 'all-creators.css']]) {
    const source = fs.readFileSync(path.join(root, 'web', current), 'utf8');
    const marker = source.split(/\r?\n/)[0], nextMarker = fs.readFileSync(path.join(root, 'web', next), 'utf8').split(/\r?\n/)[0];
    const start = html.indexOf(marker), end = html.indexOf(nextMarker, start + marker.length);
    assert.ok(start >= 0 && end > start, `${current} bundle boundaries exist`);
    html = html.slice(0, start) + source + '\n' + html.slice(end);
  }
  const url = `https://notifications-source.test/${preview ? 'preview' : 'app'}`;
  await page.route(url + '**', route => route.fulfill({ contentType: 'text/html', body: html }));
  return page.goto(url + '?role=sender');
}
const account = { user: { id: '507f1f77bcf86cd799439001', name: 'Mira North', role: 'sender', serverRole: 'user', hostStatus: 'none', isVerifiedHost: false, languages: ['English'] }, verification: 'none', requiresOnboarding: false };
const now = Date.now();
const notices = [
  { id: '507f1f77bcf86cd799439011', title: 'Your profile is looking good', body: 'Your latest profile changes are saved. Keep making connections that feel like you.', read: false, createdAt: new Date(now - 12 * 60000).toISOString(), audience: 'personal', category: 'likes' },
  { id: '507f1f77bcf86cd799439012', title: 'A little more to discover', body: 'Explore live conversations, music and new creators in the community.', read: false, createdAt: new Date(now - 2 * 3600000).toISOString(), audience: 'announcements', category: 'appUpdates' },
  { id: '507f1f77bcf86cd799439013', title: 'Welcome to your BinzoLive community', body: 'Your account is ready. Find your people, follow your favorites and start a conversation.', read: true, createdAt: new Date(now - 26 * 3600000).toISOString(), audience: 'personal', category: 'gifts' },
];
const moreNotice = { id: '507f1f77bcf86cd799439014', title: 'Make the most of your next visit', body: 'Your updates stay together here so you can catch up at your own pace.', read: true, createdAt: new Date(now - 3 * 86400000).toISOString(), audience: 'announcements' };
const hiddenChatNotice = { id: '507f1f77bcf86cd799439016', title: 'A private chat message', body: 'Chat content belongs in the conversation only.', read: false, createdAt: new Date(now - 5 * 60000).toISOString(), audience: 'personal', category: 'messages', recipientId: account.user.id };
const hiddenForeignNotice = { id: '507f1f77bcf86cd799439017', title: 'Another account update', body: 'This must never cross account boundaries.', read: false, createdAt: new Date(now - 6 * 60000).toISOString(), audience: 'personal', category: 'follows', recipientId: '507f1f77bcf86cd799439099' };
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const sent = (page, type) => page.evaluate(value => __sent.filter(message => message.type === value).map(message => message.data), type);
const last = async (page, type) => (await sent(page, type)).at(-1);
const button = (page, name) => page.getByRole('button', { name, exact: true });
// Pulls the page down from the top the way a finger does, then releases.
const pullToRefresh = page => page.evaluate(() => {
  window.zimiScrollTo(0);
  const target = document.getElementById('screen'), touch = y => new Touch({ identifier: 1, target, clientX: 180, clientY: y });
  const fire = (type, y) => { const active = type === 'touchend' ? [] : [touch(y)]; target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: active, targetTouches: active, changedTouches: [touch(y)] })); };
  fire('touchstart', 120); for (const y of [150, 190, 230, 270, 300]) fire('touchmove', y); fire('touchend', 300);
});
const search = page => page.getByLabel('Search notifications', { exact: true });
const rows = page => page.locator('article.zh-notification[data-notification-id]');
const row = (page, notice) => page.locator(`article.zh-notification[data-notification-id="${notice.id}"]`);
const status = (page, name) => page.locator('.zn-status').getByRole('button', { name: new RegExp(`^${name}(?:\\s|$)`) });
const audience = (page, name) => page.locator('.zn-audience').getByRole('button', { name, exact: true });
const selected = (page, notice) => page.getByRole('checkbox', { name: `Select notification: ${notice.title}`, exact: true });
const detail = page => page.getByRole('dialog', { name: 'Notification details', exact: true });
const isSelected = async (page, notice) => await selected(page, notice).count() > 0 && await selected(page, notice).isChecked();
async function showFilters(page) {
  if (!await search(page).isVisible()) await toggleLegacyFilters(page);
}
// Retain coverage of the existing query/read-state machinery without restoring
// the overflow menu the user removed from the production header.
const toggleLegacyFilters = page => page.evaluate(() => znToggleFilters());
async function startSelecting(page) {
  if (await button(page, 'Select notifications').isVisible()) await button(page, 'Select notifications').click();
}
async function stopSelecting(page) {
  if (await button(page, 'Done selecting').isVisible()) await button(page, 'Done selecting').click();
}
async function selectNotice(page, notice) {
  await startSelecting(page);
  await selected(page, notice).check();
}

async function requestAfter(page, type, action) {
  const count = (await sent(page, type)).length;
  await action();
  await page.waitForFunction(({ type, count }) => __sent.filter(message => message.type === type).length > count, { type, count });
  return last(page, type);
}
const loadAfter = (page, action) => requestAfter(page, 'notifications.load', action);
const loads = async page => (await sent(page, 'notifications.load')).length;
const scrollToEnd = page => page.locator('#scroll-root').evaluate(el => el.scrollTo(0, el.scrollHeight));
const noticeId = number => `507f1f77bcf86cd799${String(number).padStart(6, '0')}`;

async function result(page, request, items = notices, extra = {}) {
  const data = { items, total: items.length, totalCount: items.length, unreadCount: items.filter(item => !item.read).length, page: request.page || 1, limit: 20, requestId: request.requestId, ...extra };
  await receive(page, 'data.notifications', data);
  await receive(page, 'data.loading', { resource: 'notifications', loading: false, page: data.page, requestId: request.requestId });
}

async function failLoad(page, request, message) {
  await receive(page, 'notifications.error', { action: 'notifications.load', requestId: request.requestId, message });
  await receive(page, 'data.loading', { resource: 'notifications', loading: false, page: request.page, requestId: request.requestId, error: message });
}

async function save(page, request, read, ids, items, extra = {}) {
  const refresh = await loadAfter(page, () => receive(page, 'notifications.saved', { ...(ids ? { ids } : { all: true }), read, unreadCount: items.filter(item => !item.read).length, totalCount: items.length, count: ids?.length || items.length, requestId: request.requestId }));
  await result(page, refresh, items, extra);
  return refresh;
}

async function layout(page, label) {
  const actual = await page.locator('.zn-page').evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
    return {
      documentOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      pageOverflow: element.scrollWidth > element.clientWidth + 1,
      clippedControls: [...element.querySelectorAll('button,input,select')].filter(visible).filter(node => {
        // The reference category rail intentionally scrolls at narrow widths.
        if(node.closest('.zn-categories'))return false;
        const box = node.getBoundingClientRect();
        return box.left < bounds.left - 1 || box.right > bounds.right + 1;
      }).map(node => node.getAttribute('aria-label') || node.textContent.trim()),
      animations: element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length,
    };
  });
  assert.equal(actual.documentOverflow, false, `${label}: no document overflow`);
  assert.equal(actual.pageOverflow, false, `${label}: no notification page overflow`);
  assert.deepEqual(actual.clippedControls, [], `${label}: all notification controls fit the page`);
  assert.equal(actual.animations, 0, `${label}: reduced motion disables animation`);
  assert.equal(await page.locator('.zh-header').count(), 0, `${label}: the Home header stays off the notification page`);
  assert.equal(await page.locator('#top').getByRole('heading', { name: 'Notifications', exact: true }).isVisible(), true, `${label}: the notification title remains visible`);
  assert.equal(await button(page.locator('#top'), 'Back to home').isVisible(), true, `${label}: notifications retains its own Back action`);
  assert.equal(await page.locator('.zn-header button').count(), 1, `${label}: the header contains only Back, with no three-dot or replacement menu`);
  assert.equal(await page.locator('#nav').isVisible(), false, `${label}: notification details do not show primary footer tabs`);
  assert.equal(await page.locator('#nav').innerHTML(), '', `${label}: hidden footer has no stale tab controls`);
}

async function filters(page, initial) {
  assert.equal(initial.page, 1);
  assert.equal(initial.limit, 20);
  assert.equal(initial.status, 'all');
  assert.equal(initial.audience, 'all');
  assert.equal(initial.sort, 'newest');
  assert.ok(initial.requestId != null, 'Every inbox request is identified');
  assert.equal(await rows(page).count(), 0, 'Initial loading never displays cached or invented notifications');
  await page.getByRole('status', { name: 'Loading notifications', exact: true }).waitFor();
  await result(page, initial, [...notices, hiddenChatNotice, hiddenForeignNotice]);
  assert.deepEqual(await rows(page).locator('h3').allTextContents(), notices.map(item => item.title));
  assert.equal(await page.evaluate(() => Home.unreadCount), 2, 'Chat and foreign-account rows never affect the notification badge');
  assert.deepEqual(await page.evaluate(() => ({ total: ZNotices.total, totalCount: ZNotices.totalCount })), { total: 3, totalCount: 3 }, 'Hidden rows never affect inbox totals or paging');

  const query = 'profile';
  const searchRequest = await loadAfter(page, () => search(page).fill(query));
  assert.equal(searchRequest.q, query);
  assert.equal(searchRequest.page, 1);
  assert.equal(await rows(page).count(), 0, 'Changing search hides results for the old query');
  await result(page, initial, [moreNotice]);
  assert.equal(await rows(page).count(), 0, 'A late response cannot replace the active search');
  await result(page, searchRequest, [notices[0]], { totalCount: 3, unreadCount: 2 });
  assert.deepEqual(await rows(page).locator('h3').allTextContents(), [notices[0].title]);
  assert.equal(await search(page).evaluate(node => document.activeElement === node), true, 'Search retains keyboard focus after server results');

  await selectNotice(page, notices[0]);
  const unreadRequest = await loadAfter(page, () => status(page, 'Unread').click());
  assert.equal(unreadRequest.status, 'unread');
  assert.equal(unreadRequest.q, query, 'Status and text filters combine');
  await result(page, unreadRequest, [notices[0]], { totalCount: 3, unreadCount: 2 });
  assert.equal(await isSelected(page, notices[0]), false, 'Changing filters clears selection');
  const personalRequest = await loadAfter(page, () => audience(page, 'For you').click());
  assert.equal(personalRequest.audience, 'personal');
  assert.equal(personalRequest.status, 'unread');
  await result(page, personalRequest, [notices[0]], { totalCount: 3, unreadCount: 2 });

  for (const period of ['today', 'week', 'month', 'all']) {
    const timeRequest = await loadAfter(page, () => page.getByLabel('Time period', { exact: true }).selectOption(period));
    if (period === 'all') assert.ok(!timeRequest.since, 'All time omits the lower date bound');
    else {
      assert.ok(Number.isFinite(Date.parse(timeRequest.since)), `${period} sends a valid lower date bound`);
      assert.ok(Date.parse(timeRequest.since) <= Date.now(), 'A time filter never starts in the future');
    }
    assert.equal(timeRequest.audience, 'personal');
    assert.equal(timeRequest.status, 'unread');
    assert.equal(timeRequest.q, query);
    await result(page, timeRequest, [notices[0]], { totalCount: 3, unreadCount: 2 });
  }
  const oldestRequest = await loadAfter(page, () => page.getByLabel('Sort notifications', { exact: true }).selectOption('oldest'));
  assert.equal(oldestRequest.sort, 'oldest');
  await result(page, oldestRequest, [notices[0]], { totalCount: 3, unreadCount: 2 });
  const announcementRequest = await loadAfter(page, () => audience(page, 'Announcements').click());
  assert.equal(announcementRequest.audience, 'announcements');
  await result(page, announcementRequest, [], { totalCount: 3, unreadCount: 2 });
  await page.getByRole('heading', { name: 'No matching notifications', exact: true }).waitFor();
  const resetRequest = await loadAfter(page, () => button(page.locator('#zn-results'), 'Reset filters').click());
  assert.equal(resetRequest.q, '');
  assert.equal(resetRequest.status, 'all');
  assert.equal(resetRequest.audience, 'all');
  assert.equal(resetRequest.sort, 'newest');
  assert.ok(!resetRequest.since);
  await result(page, resetRequest);

  const readRequest = await loadAfter(page, () => status(page, 'Read').click());
  assert.equal(readRequest.status, 'read');
  await result(page, readRequest, [notices[2]], { totalCount: 3, unreadCount: 2 });
  const allRequest = await loadAfter(page, () => status(page, 'All').click());
  await result(page, allRequest);
  const focusedRequest = await loadAfter(page, () => search(page).fill(query));
  await search(page).evaluate(node => node.setSelectionRange(1, 4));
  await result(page, focusedRequest, [notices[0]], { totalCount: 3, unreadCount: 2 });
  assert.deepEqual(await search(page).evaluate(node => ({ focused: document.activeElement === node, start: node.selectionStart, end: node.selectionEnd })), { focused: true, start: 1, end: 4 }, 'Native refresh preserves search focus and cursor selection');
  const refresh = await loadAfter(page, () => pullToRefresh(page));
  assert.equal(refresh.q, query, 'Explicit refresh retains the query');
  assert.equal(refresh.page, 1);
  assert.equal(await rows(page).count(), 0, 'A first-page refresh hides stale results until it settles');
  await result(page, refresh, [notices[0]], { totalCount: 3, unreadCount: 2 });
  const clear = await loadAfter(page, () => search(page).fill(''));
  await result(page, clear);
  console.log('PASS notifications: server search/status/audience/date/sort filters, stale results, empty/reset, selection reset and focus preservation');
}

async function pagination(page) {
  // Page in the production layout: the test-only legacy filter panel stays closed.
  if (await search(page).isVisible()) await toggleLegacyFilters(page);
  let request = await loadAfter(page, () => pullToRefresh(page));
  // A short page leaves the end of the list on screen, so the next page loads by itself.
  request = await loadAfter(page, () => result(page, request, notices, { total: 5, totalCount: 5 }));
  assert.equal(request.page, 2, 'The end of a short inbox loads the next page without any button');
  assert.equal(await button(page, 'Load more notifications').count(), 0, 'There is no Load more button');
  assert.equal(await rows(page).count(), 3, 'Pagination keeps the existing notifications visible');
  assert.equal(await page.getByRole('status', { name: 'Loading more notifications', exact: true }).count(), 1, 'The next page shows a loading placeholder');
  request = await loadAfter(page, () => result(page, request, [notices[2], moreNotice], { total: 5, totalCount: 5 }));
  assert.equal(await rows(page).count(), 4, 'Overlapping result pages are deduplicated by notification ID');
  assert.equal(request.page, 3);
  await failLoad(page, request, 'The next updates could not be loaded.');
  assert.equal(await rows(page).count(), 4, 'A pagination failure preserves the loaded inbox');
  assert.match(await page.locator('.zn-page').innerText(), /The next updates could not be loaded/);
  const failed = await loads(page);
  await scrollToEnd(page); await page.waitForTimeout(200);
  assert.equal(await loads(page), failed, 'A failed page waits for Retry instead of retrying on scroll');
  const retry = await loadAfter(page, () => button(page, 'Retry loading more').click());
  assert.equal(retry.page, 3, 'Retry requests the failed page, without skipping ahead');
  const finalNotice = { ...moreNotice, id: '507f1f77bcf86cd799439015', title: 'All your updates, together' };
  await result(page, retry, [finalNotice], { total: 5, totalCount: 5 });
  assert.equal(await rows(page).count(), 5);
  await scrollToEnd(page); await page.waitForTimeout(200);
  assert.equal(await loads(page), failed + 1, 'Pagination stops at the server total');
  assert.equal(await page.locator('#zn-next').count(), 0, 'The last page removes the scroll trigger');

  request = await loadAfter(page, () => pullToRefresh(page));
  await failLoad(page, request, 'Notifications are temporarily unavailable.');
  assert.equal(await rows(page).count(), 0, 'Failed first-page requests do not show stale notifications');
  const firstRetry = await loadAfter(page, () => button(page, 'Retry').click());
  assert.equal(firstRetry.page, 1);
  await result(page, firstRetry, []);
  await page.getByRole('heading', { name: "You're all caught up", exact: true }).waitFor();
  request = await loadAfter(page, () => pullToRefresh(page));
  await result(page, request);
  console.log('PASS notifications: automatic next pages, retained pagination, overlap deduplication, failed-page retry, initial failure/retry and true empty inbox');
}

async function scrollPaging(page) {
  const notice = number => ({ id: noticeId(number), title: `Inbox update ${number}`, body: 'A longer inbox loads more updates as you scroll.', read: true, createdAt: new Date(now - number * 600000).toISOString(), audience: 'personal' });
  const first = Array.from({ length: 25 }, (_, index) => notice(100 + index)), second = Array.from({ length: 10 }, (_, index) => notice(200 + index));
  let request = await loadAfter(page, () => pullToRefresh(page));
  await result(page, request, first, { total: 35, totalCount: 35 });
  const settled = await loads(page);
  await page.waitForTimeout(200);
  assert.equal(await loads(page), settled, 'A screenful of notifications waits for scrolling before loading more');
  assert.equal(await page.locator('#zn-next').count(), 1);
  request = await loadAfter(page, () => scrollToEnd(page));
  assert.equal(request.page, 2, 'Scrolling near the end loads the next page automatically');
  await page.locator('#scroll-root').evaluate(el => { el.scrollTo(0, 0); el.scrollTo(0, el.scrollHeight) }); await page.waitForTimeout(200);
  assert.equal(await loads(page), settled + 1, 'Only one page request is in flight');
  await result(page, request, second, { total: 35, totalCount: 35 });
  assert.equal(await rows(page).count(), 35, 'The next page is appended below the loaded notifications');
  assert.equal(await page.locator('#zn-next').count(), 0, 'The last page removes the scroll trigger');

  request = await loadAfter(page, () => pullToRefresh(page));
  await result(page, request, first, { total: 60, totalCount: 60, hasMore: true });
  request = await loadAfter(page, () => scrollToEnd(page));
  await result(page, request, first, { total: 60, totalCount: 60, hasMore: true });
  const repeated = await loads(page);
  await scrollToEnd(page); await page.waitForTimeout(200);
  assert.equal(await loads(page), repeated, 'A page without new notifications stops automatic paging');
  assert.equal(await page.locator('#zn-next').count(), 0);
  await page.locator('#scroll-root').evaluate(el => el.scrollTo(0, 0));
  request = await loadAfter(page, () => pullToRefresh(page));
  await result(page, request);
  console.log('PASS notifications: a long inbox loads its next page only near the end, one request at a time, and stops on a repeated page');
}

async function dateChips(page) {
  for (const label of ['Today', 'Yesterday', 'Earlier', 'All']) {
    const request = await loadAfter(page, () => page.locator('.zn-period-tabs').getByRole('button', { name: label, exact: true }).click());
    if (label === 'Today' || label === 'Yesterday') assert.ok(Number.isFinite(Date.parse(request.since)), `${label} sends a valid lower date bound`);
    else assert.ok(!request.since, `${label} has no lower date bound`);
    if (label === 'Yesterday' || label === 'Earlier') assert.ok(Number.isFinite(Date.parse(request.before)), `${label} sends a valid exclusive upper date bound`);
    else assert.ok(!request.before, `${label} has no upper date bound`);
    if (label === 'Yesterday') assert.ok(Date.parse(request.since) < Date.parse(request.before), 'Yesterday has ordered nonempty date bounds');
    assert.equal(await page.getByLabel('Time period', { exact: true }).inputValue(), label.toLowerCase(), 'Compact date chips and advanced time filter stay in sync');
    await result(page, request);
  }
  console.log('PASS notifications: compact All/Today/Yesterday/Earlier date chips send correct exclusive date bounds');
}

async function debounceAndRealtime(page) {
  await showFilters(page);
  let request = await loadAfter(page, () => audience(page, 'For you').click());
  await result(page, request, [notices[0], notices[2]], { totalCount: 3, unreadCount: 2 });
  const previous = request;
  request = await loadAfter(page, async () => {
    await search(page).focus();
    await page.evaluate(oldRequest => {
      const input = document.getElementById('zn-search');
      input.value = 'profile';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      // Both late events arrive in the same turn, before the debounce can fire.
      Native.receive({ type: 'data.loading', data: { resource: 'notifications', loading: false, page: 1, requestId: oldRequest.requestId, error: 'Stale failure must stay hidden' } });
      Native.receive({ type: 'data.notifications', data: { items: [{ id: 'stale-debounce', title: 'A stale result' }], total: 1, totalCount: 1, unreadCount: 0, page: 1, requestId: oldRequest.requestId } });
    }, previous);
    assert.equal(await rows(page).count(), 0, 'Search retires old results immediately, before its debounce sends the next request');
    assert.equal(await page.getByText('Stale failure must stay hidden', { exact: true }).count(), 0, 'A stale identified loading failure is ignored during debounce');
  });
  assert.equal(request.q, 'profile');
  assert.equal(request.audience, 'personal');
  await result(page, request, [notices[0]], { totalCount: 3, unreadCount: 2 });
  await search(page).evaluate(input => input.setSelectionRange(1, 4));
  let loads = (await sent(page, 'notifications.load')).length;
  await receive(page, 'notifications.changed');
  assert.equal((await sent(page, 'notifications.load')).length, loads, 'Realtime updates do not interrupt typing with an automatic reload');
  await page.getByText('New updates available', { exact: true }).waitFor();
  assert.deepEqual(await search(page).evaluate(input => ({ focused: document.activeElement === input, start: input.selectionStart, end: input.selectionEnd })), { focused: true, start: 1, end: 4 }, 'Realtime banners preserve search focus and selection');
  request = await loadAfter(page, () => button(page, 'Show updates').click());
  assert.equal(request.q, 'profile');
  assert.equal(request.audience, 'personal', 'Show updates refreshes the current filter combination');
  await result(page, request, [notices[0]], { totalCount: 3, unreadCount: 2 });

  await selectNotice(page, notices[0]);
  loads = (await sent(page, 'notifications.load')).length;
  await receive(page, 'notifications.changed');
  assert.equal((await sent(page, 'notifications.load')).length, loads, 'Realtime updates do not reorder the inbox during bulk selection');
  assert.equal(await isSelected(page, notices[0]), true);
  await page.getByText('New updates available', { exact: true }).waitFor();
  request = await loadAfter(page, () => button(page, 'Show updates').click());
  assert.equal(request.q, 'profile');
  assert.equal(request.audience, 'personal');
  await result(page, request, [notices[0]], { totalCount: 3, unreadCount: 2 });
  assert.equal(await isSelected(page, notices[0]), false, 'An explicit realtime refresh clears the old selection');
  request = await loadAfter(page, () => button(page, 'Clear notification filters').click());
  await result(page, request);
  console.log('PASS notifications: immediate stale-event retirement during debounce and realtime banners that preserve typing, selection and filters');
}

async function mutations(page) {
  let updated = notices.map(item => ({ ...item }));
  await startSelecting(page);
  await button(page, 'Select all').click();
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), notices.length, 'Select all selects the loaded notifications');
  await button(page, 'Deselect all').click();
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0, 'Deselect all clears the loaded selection');
  await stopSelecting(page);
  let mutation = await requestAfter(page, 'notifications.read', () => button(page, `Open notification: ${notices[0].title}`).click());
  await detail(page).waitFor();
  assert.deepEqual(mutation.ids, [notices[0].id]);
  assert.ok(mutation.requestId != null);
  assert.match(await row(page, notices[0]).getAttribute('class'), /\bunread\b/, 'Read state waits for the server acknowledgment');
  await receive(page, 'notifications.error', { requestId: mutation.requestId, message: 'This update was not saved.' });
  assert.match(await row(page, notices[0]).getAttribute('class'), /\bunread\b/, 'A failed write leaves the previous read state intact');
  mutation = await requestAfter(page, 'notifications.read', () => button(detail(page), 'Retry update').click());
  updated[0].read = true;
  await save(page, mutation, true, [notices[0].id], updated);
  assert.doesNotMatch(await row(page, notices[0]).getAttribute('class'), /\bunread\b/);

  mutation = await requestAfter(page, 'notifications.unread', () => button(detail(page), `Mark as unread: ${notices[0].title}`).click());
  assert.deepEqual(mutation.ids, [notices[0].id]);
  assert.doesNotMatch(await row(page, notices[0]).getAttribute('class'), /\bunread\b/, 'Unread state also waits for acknowledgment');
  await receive(page, 'notifications.error', { requestId: mutation.requestId, message: 'This update was not saved.' });
  await button(page, 'Close notification').click();
  await button(page, `Open notification: ${notices[2].title}`).click();
  assert.equal(await button(detail(page), 'Retry update').isVisible(), false, 'Another notification does not show the failed write');
  assert.equal(await detail(page).getByRole('status').textContent(), 'Read');
  await button(page, 'Close notification').click();
  await button(page, `Open notification: ${notices[0].title}`).click();
  mutation = await requestAfter(page, 'notifications.unread', () => button(detail(page), 'Retry update').click());
  assert.deepEqual(mutation.ids, [notices[0].id], 'The retry still targets the notification with the failed write');
  updated[0].read = false;
  await save(page, mutation, false, [notices[0].id], updated);
  assert.match(await row(page, notices[0]).getAttribute('class'), /\bunread\b/);
  await button(page, 'Close notification').click();

  await selectNotice(page, notices[0]);
  await selectNotice(page, notices[1]);
  await button(page, 'Clear selection').click();
  assert.equal(await isSelected(page, notices[0]), false);
  assert.equal(await isSelected(page, notices[1]), false);
  await selectNotice(page, notices[0]);
  await selectNotice(page, notices[1]);
  mutation = await requestAfter(page, 'notifications.read', () => button(page, 'Mark selected read').click());
  assert.deepEqual([...mutation.ids].sort(), notices.slice(0, 2).map(item => item.id).sort());
  updated = updated.map(item => ({ ...item, read: true }));
  await save(page, mutation, true, notices.slice(0, 2).map(item => item.id), updated);
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0, 'A completed bulk write clears selection');
  await selectNotice(page, notices[0]);
  await selectNotice(page, notices[1]);
  mutation = await requestAfter(page, 'notifications.unread', () => button(page, 'Mark selected unread').click());
  assert.deepEqual([...mutation.ids].sort(), notices.slice(0, 2).map(item => item.id).sort());
  updated = updated.map((item, index) => ({ ...item, read: index > 1 }));
  await save(page, mutation, false, notices.slice(0, 2).map(item => item.id), updated);

  const filtered = await loadAfter(page, () => audience(page, 'For you').click());
  await result(page, filtered, [updated[0], updated[2]], { totalCount: 3, unreadCount: 2 });
  mutation = await requestAfter(page, 'notifications.readAll', () => button(page, 'Mark all read').click());
  assert.ok(mutation.requestId != null, 'Mark all read is an identified server-wide operation');
  updated = updated.map(item => ({ ...item, read: true }));
  const reload = await save(page, mutation, true, null, [updated[0], updated[2]], { totalCount: 3, unreadCount: 0 });
  assert.equal(reload.audience, 'personal', 'Mutation acknowledgment reloads the currently filtered inbox');
  const all = await loadAfter(page, () => audience(page, 'All updates').click());
  await result(page, all, notices);
  await stopSelecting(page);
  console.log('PASS notifications: acknowledgment-only read/unread, retryable writes, selection controls, bulk updates and server-wide mark all read');
}

async function detailAndSafety(page) {
  const mutation = await requestAfter(page, 'notifications.read', () => button(page, `Open notification: ${notices[0].title}`).click());
  const dialog = page.getByRole('dialog', { name: 'Notification details', exact: true });
  await dialog.waitFor();
  assert.match(await dialog.innerText(), new RegExp(notices[0].title));
  assert.ok((await dialog.innerText()).includes(notices[0].body), 'Details show the complete notification body');
  assert.deepEqual(mutation.ids, [notices[0].id]);
  const updated = notices.map((item, index) => ({ ...item, read: index === 0 || item.read }));
  await save(page, mutation, true, [notices[0].id], updated);
  await receive(page, 'app.back');
  assert.equal(await page.getByRole('dialog').count(), 0, 'Android Back closes notification details');
  assert.equal(await page.evaluate(() => S.v), 'notifications', 'Closing details keeps the inbox open');
  assert.equal((await sent(page, 'app.exit.request')).length, 0, 'Back from notification details never requests an app exit');
  const readWrites = (await sent(page, 'notifications.read')).length;
  await button(page, `Open notification: ${notices[0].title}`).click();
  await dialog.waitFor();
  assert.equal((await sent(page, 'notifications.read')).length, readWrites, 'Opening an already-read notification does not write again');
  await button(page, 'Close notification').click();
  assert.equal(await page.getByRole('dialog').count(), 0);

  await button(page, 'Notification preferences').click();
  const preferences=page.locator('.zp-settings-detail-page');
  await preferences.getByRole('heading', { name: 'Notification preferences', exact: true }).waitFor();
  assert.equal(await page.locator('#zp-dialog').count(),0,'Notification preferences opens as a full page');
  assert.equal(await page.locator('#nav').isVisible(),false,'Notification preferences hides bottom navigation');
  assert.ok((await sent(page, 'profile.settings.load')).length > 0, 'Preferences load the real account settings');
  await button(page, 'Back to notifications').click();
  assert.equal(await page.evaluate(() => S.v), 'notifications');

  const unsafe = { ...notices[0], title: '<img src=x onerror="window.__notificationXss=1">', body: '<script>window.__notificationXss=2</script> & "quoted" content', read: true };
  let request = await loadAfter(page, () => pullToRefresh(page));
  await result(page, request, [unsafe]);
  assert.equal(await rows(page).locator('h3').textContent(), unsafe.title, 'Notification titles are rendered as text');
  await button(page, `Open notification: ${unsafe.title}`).click();
  assert.ok((await dialog.innerText()).includes(unsafe.body), 'Notification details escape server text');
  assert.equal(await page.locator('.zn-page [onerror],.zn-page script,[role="dialog"] [onerror],[role="dialog"] script').count(), 0);
  assert.equal(await page.evaluate(() => window.__notificationXss), undefined);
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0, 'Details also close with Escape');
  request = await loadAfter(page, () => search(page).fill('<img src=x onerror=window.__notificationXss=3>'));
  await result(page, request, []);
  assert.equal(await page.evaluate(() => window.__notificationXss), undefined, 'Search queries never become executable markup');
  request = await loadAfter(page, () => button(page.locator('#zn-results'), 'Reset filters').click());
  await result(page, request);
  await receive(page, 'app.back');
  assert.equal(await page.evaluate(() => S.v), 'home', 'Back from the notification inbox returns Home');
  assert.equal(await page.locator('.zh-header').isVisible(), true, 'Home restores its branded header');
  assert.equal(await page.locator('#nav').isVisible(), true, 'Home restores the primary footer');
  assert.equal(await page.locator('.zh-nav button').count(), 4);
  assert.equal((await sent(page, 'app.exit.request')).length, 0, 'Back from notifications does not request an app exit');
  request = await loadAfter(page, () => page.evaluate(() => homeNotifications()));
  await result(page, request);
  await showFilters(page);
  console.log('PASS notifications: full details, native Back/Escape, account preferences and notification/search markup escaping');
}

async function accountIsolation(page) {
  const oldRequest = await loadAfter(page, () => search(page).fill('private previous account'));
  await result(page, oldRequest, [notices[0]]);
  await selectNotice(page, notices[0]);
  const pendingOld = await loadAfter(page, () => pullToRefresh(page));
  await receive(page, 'session.none');
  await receive(page, 'session', { ...account, user: { ...account.user, id: '507f1f77bcf86cd799439099', name: 'Another Member' } });
  const newRequest = await loadAfter(page, () => page.evaluate(() => homeNotifications()));
  await showFilters(page);
  assert.equal(await search(page).inputValue(), '', 'A new account starts with a clean notification query');
  assert.equal(await rows(page).count(), 0, 'Notifications from the previous account are cleared');
  await result(page, pendingOld, [notices[0]]);
  assert.equal(await rows(page).count(), 0, 'A late result from the previous account is ignored');
  await result(page, newRequest, []);
  await page.getByRole('heading', { name: "You're all caught up", exact: true }).waitFor();
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0);
  console.log('PASS notifications: sign-out/account changes clear results, filters and selection and reject stale account requests');
}

async function realLogoutIsolation(page) {
  let request = await loadAfter(page, () => pullToRefresh(page));
  await result(page, request);
  request = await loadAfter(page, () => status(page, 'Unread').click());
  await result(page, request, notices.slice(0, 2), { totalCount: 3, unreadCount: 2 });
  const oldLoad = await loadAfter(page, () => search(page).fill('private old account'));
  await result(page, oldLoad, [notices[0]], { totalCount: 3, unreadCount: 2 });
  await selectNotice(page, notices[0]);
  const oldMutation = await requestAfter(page, 'notifications.read', () => button(page, 'Mark selected read').click());
  assert.equal(await search(page).isEnabled(), false, 'A pending write locks the old account controls');
  await requestAfter(page, 'auth.logout', () => page.evaluate(() => logout()));
  assert.equal(await page.evaluate(() => S.v), 'welcome');

  // Follow the real returning-account flow: logout sends no session.none event.
  await page.locator('button[onclick="obStart(\'login\')"]').click();
  await page.locator('#ph').fill('9876543210');
  const otp = await requestAfter(page, 'auth.sendOtp', () => page.locator('button[onclick*="obSendOtp("]').first().click());
  await receive(page, 'auth.otpSent', { phone: '+919876543210', requestId: otp.requestId });
  const verifying = await requestAfter(page, 'auth.verifyOtp', () => page.locator('#o0').evaluate(input => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => '123456' } });
    input.dispatchEvent(event);
  }));
  await receive(page, 'auth.ok', { ...account, user: { ...account.user, id: '507f1f77bcf86cd799439088', name: 'Returning Member' }, isNew: false, requestId: verifying.requestId });
  await page.waitForFunction(() => S.v === 'home');
  const fresh = await loadAfter(page, () => page.evaluate(() => homeNotifications()));
  await showFilters(page);
  assert.equal(fresh.q, '', 'Actual logout followed by auth.ok resets private search text');
  assert.equal(fresh.status, 'all', 'Actual logout resets the previous account filters');
  assert.equal(await search(page).isEnabled(), true, 'An old pending mutation cannot lock the new account inbox');
  assert.equal(await rows(page).count(), 0);
  await result(page, oldLoad, [notices[0]]);
  assert.equal(await rows(page).count(), 0, 'Old account load results stay retired after auth.ok');
  const loads = (await sent(page, 'notifications.load')).length;
  await receive(page, 'notifications.saved', { ids: oldMutation.ids, read: true, unreadCount: 0, totalCount: 3, count: 1, requestId: oldMutation.requestId });
  assert.equal((await sent(page, 'notifications.load')).length, loads, 'An old acknowledgment cannot trigger a new account refresh');
  const ownNotice = { ...notices[0], id: '507f1f77bcf86cd799439087', title: 'A new account update' };
  await result(page, fresh, [ownNotice]);
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0);
  const ownMutation = await requestAfter(page, 'notifications.read', () => button(page, `Open notification: ${ownNotice.title}`).click());
  await save(page, ownMutation, true, [ownNotice.id], [{ ...ownNotice, read: true }]);
  assert.doesNotMatch(await row(page, ownNotice).getAttribute('class'), /\bunread\b/, 'The newly signed-in account can update its own notifications');
  await button(page, 'Close notification').click();
  console.log('PASS notifications: real logout/OTP/auth.ok clears pending writes and private filters and rejects old-account acknowledgments');
}

async function visualChecks(page) {
  const request = await loadAfter(page, () => page.locator('.zn-period-tabs').getByRole('button', { name: 'All', exact: true }).click());
  const longNotice = { ...moreNotice, title: 'An announcement with a longer message', body: ('A longer announcement should stay readable on small screens.\n\n').repeat(30) + 'End of announcement.', targetType: 'appUpdate' };
  await result(page, request, [...notices, longNotice]);
  await stopSelecting(page);
  await toggleLegacyFilters(page);
  fs.mkdirSync(artifacts, { recursive: true });
  for (const mode of ['dark', 'light']) {
    const themes = await page.evaluate(value => ({ items: [ZThemeOriginal, ZThemeRose], selectedThemeId: value === 'dark' ? ZThemeOriginal.id : ZThemeRose.id, premium: { active: false } }), mode);
    await receive(page, 'data.themes', themes);
    await page.evaluate(dark => window.ZimiThemes.setDark(dark), mode === 'dark');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), mode, 'Dark Mode decides the canvas');
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: width === 1280 ? 1000 : 844 });
      await layout(page, `${mode} notifications at ${width}px`);
      await page.locator('#scroll-root').evaluate(element => { element.scrollTop = 0; });
      if (width === 390) await page.screenshot({ path: path.join(artifacts, `notifications-mobile-${mode}.png`), fullPage: true });
      if (width === 1280 && mode === 'dark') await page.screenshot({ path: path.join(artifacts, 'notifications-desktop.png'), fullPage: true });
      await showFilters(page);
      await layout(page, `${mode} expanded notification filters at ${width}px`);
      await toggleLegacyFilters(page);
      const openNotice = button(page, `Open notification: ${longNotice.title}`);
      await openNotice.click();
      const dialog = detail(page);
      const geometry = await dialog.evaluate(el => {
        const box = el.getBoundingClientRect(), body = el.querySelector('.zn-detail-content');
        const close = el.querySelector('header button'), action = el.querySelector('.zn-detail-open');
        const closeTop = close.getBoundingClientRect().top, actionTop = action.getBoundingClientRect().top;
        body.scrollTop = body.scrollHeight;
        const actionBottom = action.getBoundingClientRect().bottom;
        return {
          centered: Math.abs(box.left + box.width / 2 - innerWidth / 2) < 1 && Math.abs(box.top + box.height / 2 - innerHeight / 2) < 1,
          insideViewport: box.left >= 15 && box.top >= 15 && box.right <= innerWidth - 15 && box.bottom <= innerHeight - 15,
          scrolls: body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 1,
          controlsPinned: close.getBoundingClientRect().top === closeTop && action.getBoundingClientRect().top === actionTop,
          actionVisible: actionBottom <= box.bottom,
          noHorizontalOverflow: body.scrollWidth <= body.clientWidth,
        };
      });
      assert.deepEqual(geometry, { centered: true, insideViewport: true, scrolls: true, controlsPinned: true, actionVisible: true, noHorizontalOverflow: true }, `${mode} notification details at ${width}px`);
      await page.mouse.click(2, 2);
      assert.equal(await dialog.count(), 0, 'A tap on the backdrop dismisses notification details');
      assert.equal(await openNotice.evaluate(el => el === document.activeElement), true, 'Dismiss returns focus to the notification');
    }
  }
  console.log('PASS notifications: 320/390/1280px light/dark layouts, reduced motion and screenshot artifacts');
}

async function activityCategories(page) {
  const self = await page.evaluate(() => S.user.id), actorId = '507f1f77bcf86cd799439091';
  await showFilters(page);
  let request = await loadAfter(page, () => button(page, 'Clear notification filters').click());
  const dates = await page.evaluate(() => { const day=new Date();day.setHours(0,0,0,0);const before=days=>{const date=new Date(day);date.setDate(date.getDate()-days);date.setHours(12);return date.toISOString()};return {now:new Date(Date.now()-60000).toISOString(),today:new Date(day.getTime()+1000).toISOString(),yesterday:before(1),week:before(3),older:before(10)} });
  const base = { read:true, audience:'personal', recipientId:self, actorId, targetType:'creator', targetId:actorId, actor:{id:actorId,name:'Asha',avatarUrl:'https://inbox-fixtures.test/avatar.svg'} };
  const activity = [
    {...base,id:'507f1f77bcf86cd799439061',category:'gifts',event:'gift.received',title:'Asha sent you a gift',body:'Asha sent 2 × Rose worth 50 coins. Say thanks!',createdAt:dates.now,read:false,gift:{name:'Rose',quantity:2,coins:50,emoji:'🌹',coverUrl:'https://inbox-fixtures.test/rose.svg'}},
    {...base,id:'507f1f77bcf86cd799439062',category:'follows',event:'follow.new',title:'Asha followed you',body:'Open their profile to see who connected with you.',createdAt:dates.today},
    {...base,id:'507f1f77bcf86cd799439063',category:'calls',event:'call.missed',title:'Missed call',body:'Asha tried to call you.',createdAt:dates.yesterday},
    {...base,id:'507f1f77bcf86cd799439064',category:'gifts',event:'gift.received',title:'Asha sent you a gift',body:'Asha sent a Star worth 25 coins.',createdAt:dates.week,actor:undefined,gift:undefined},
    {id:'507f1f77bcf86cd799439065',category:'appUpdates',title:'A new app update is ready',body:'Update for the latest improvements.',audience:'announcements',createdAt:dates.older,read:false},
  ];
  await page.route('https://inbox-fixtures.test/**', route => route.fulfill({contentType:'image/svg+xml',body:route.request().url().includes('avatar')?'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#9e7579"/><circle cx="32" cy="24" r="12" fill="#f5d7c6"/><ellipse cx="32" cy="60" rx="24" ry="22" fill="#403a52"/></svg>':'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path d="M32 55V25m0 21L19 35m13 6 12-11" stroke="#80a865" stroke-width="4"/><circle cx="32" cy="20" r="14" fill="#dd5777"/><circle cx="32" cy="20" r="7" fill="#a83257"/></svg>'}));
  await result(page,request,activity,{filterCategory:'all',hasMore:false});
  assert.deepEqual(await page.locator('.zn-activity-group>h2').allTextContents(),['Today','Yesterday','Last Week'],'Only the three reference activity labels are used');
  const groupOf=item=>row(page,item).evaluate(el=>el.closest('.zn-activity-group').getAttribute('aria-label'));
  assert.deepEqual([await groupOf(activity[1]),await groupOf(activity[2]),await groupOf(activity[3]),await groupOf(activity[4])],['Today','Yesterday','Last Week','Last Week'],'Unread items are not promoted to a separate group, and everything before yesterday is Last Week');
  assert.equal(await page.locator('.zh-notification .zn-unread-dot, .zh-notification .zn-notice-meta>span').count(),0,'Unread notifications carry no pink mark');
  assert.match(await row(page,activity[0]).locator('h3').textContent(),/Asha sent you Rose ×2 · 50 coins/);
  assert.equal(await row(page,activity[0]).locator('h3 strong').textContent(),'Asha');
  assert.match(await row(page,activity[2]).locator('h3').textContent(),/^Asha tried to call you$/,'A missed call reads as a sentence; its kind is shown only when the server supplies it');
  assert.match(await row(page,activity[3]).locator('p').textContent(),/Star worth 25 coins/,'Older servers retain meaningful gift details');
  assert.equal(await row(page,activity[4]).locator('.zn-system-avatar').count(),1);
  await toggleLegacyFilters(page);
  for(const mode of ['dark','light']){
    await page.evaluate(dark=>window.ZimiThemes.setDark(dark),mode==='dark');
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});await layout(page,`${mode} reference activity ${width}`);
      await page.locator('#scroll-root').evaluate(el=>el.scrollTop=0);
      await page.waitForFunction(()=>[...document.querySelectorAll('.zn-avatar img,.zn-gift-art img')].every(img=>img.complete&&img.naturalWidth>0));
      const geometry=await page.evaluate(()=>{const heading=document.querySelector('.zn-header h1'),title=heading.getBoundingClientRect(),avatar=document.querySelector('.zn-avatar'),pill=document.querySelector('.zn-categories .on>span'),back=document.querySelector('.zn-header .zb-back'),copy=document.querySelector('.zn-notice-content h3'),time=document.querySelector('.zn-notice-content time');return {centered:Math.abs(title.x+title.width/2-innerWidth/2)<1,title:parseFloat(getComputedStyle(heading).fontSize),avatar:avatar.getBoundingClientRect().width,round:parseFloat(getComputedStyle(avatar).borderRadius)>=20,pill:parseFloat(getComputedStyle(pill).borderRadius),pillHeight:pill.getBoundingClientRect().height,copy:parseFloat(getComputedStyle(copy).fontSize),time:parseFloat(getComputedStyle(time).fontSize),inlineTime:getComputedStyle(time.parentElement).display==='inline',bareBack:parseFloat(getComputedStyle(back).borderWidth)===0,backTarget:back.getBoundingClientRect().width,group:parseFloat(getComputedStyle(document.querySelector('.zn-activity-group>h2')).fontSize),row:document.querySelector('.zn-notice-main').getBoundingClientRect().height,gift:document.querySelector('.zn-gift-art').getBoundingClientRect().width,stop:getComputedStyle(document.querySelector('.zn-notice-content h3.zn-stop'),'::after').content,body:getComputedStyle(document.querySelector('.zn-notice-content p')).color===getComputedStyle(document.querySelector('.zn-notice-content h3')).color,systemIcon:getComputedStyle(document.querySelector('.zn-system-avatar')).color===getComputedStyle(document.querySelector('.zn-notice-content h3')).color}});
      assert.deepEqual(geometry,{centered:true,title:16,avatar:44,round:true,pill:8,pillHeight:30,copy:14,time:12,inlineTime:true,bareBack:false,backTarget:44,group:16,row:60,gift:44,stop:'"."',body:true,systemIcon:true},'Reference rows: 44px avatars and gift tiles, 60px rows, 16px group headings, sentence stops, ink body copy and system icons; Back stays the shared bordered circle');
      assert.deepEqual(await page.evaluate(()=>{const title=document.querySelector('.zn-header h1').getBoundingClientRect(),pill=document.querySelector('.zn-categories button>span');return {headerCenter:Number((title.y+title.height/2).toFixed(1)),pillTop:pill.getBoundingClientRect().top,pillFont:parseFloat(getComputedStyle(pill).fontSize),groupTop:document.querySelector('.zn-activity-group>h2').getBoundingClientRect().top}}),{headerCenter:31.5,pillTop:61,pillFont:14,groupTop:114},'The compact rail moves up without moving the header title');
      await page.screenshot({path:path.join(artifacts,`notifications-activity-${width}-${mode}.png`),fullPage:true});
    }
  }
  await showFilters(page);
  request=await loadAfter(page,()=>page.getByLabel('Sort notifications',{exact:true}).selectOption('oldest'));
  const unreadYesterday={...activity[2],id:'507f1f77bcf86cd799439067',read:false,createdAt:new Date(new Date(dates.yesterday).setHours(23,59,59)).toISOString()};
  const oldest=[...activity,unreadYesterday].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
  await result(page,request,oldest,{filterCategory:'all',hasMore:false});
  assert.deepEqual(await page.locator('.zn-activity-group>h2').allTextContents(),['Last Week','Yesterday','Today'],'Oldest first uses the same three date groups in chronological order');
  assert.deepEqual(await rows(page).evaluateAll(elements=>elements.map(el=>el.dataset.notificationId)),oldest.map(item=>item.id),'Oldest sorting stays chronological across unread yesterday and read today');
  request=await loadAfter(page,()=>page.getByLabel('Sort notifications',{exact:true}).selectOption('newest'));await result(page,request,activity,{filterCategory:'all',hasMore:false});
  await toggleLegacyFilters(page);
  const category=name=>page.getByRole('group',{name:'Notification categories',exact:true}).getByRole('button',{name,exact:true});
  request=await loadAfter(page,()=>category('Gifts').click());assert.equal(request.category,'gifts');
  const stale=request;
  const before=(await sent(page,'notifications.load')).length;
  request=await loadAfter(page,()=>result(page,request,[activity[2]],{total:60,totalCount:60,hasMore:true}));
  assert.equal(await page.evaluate(()=>document.activeElement.id),'zn-category-gifts','Keyboard focus survives the category result render');
  assert.equal(await rows(page).count(),0);
  assert.equal(request.page,2);assert.equal(request.category,'gifts');assert.equal((await sent(page,'notifications.load')).length,before+1,'An unmatched older page checks the next one automatically, one bounded request at a time');
  assert.equal(await page.getByRole('heading',{name:'No matching notifications',exact:true}).count(),0,'An unchecked older page never implies a truly empty category');
  assert.equal(await page.getByRole('status',{name:'Loading more notifications',exact:true}).count(),1,'The legacy scan shows its loading placeholder');
  request=await loadAfter(page,()=>result(page,request,[activity[0]],{total:60,totalCount:60,hasMore:true}));
  assert.equal(await rows(page).count(),1);assert.equal(request.page,3);
  await result(page,request,[],{total:60,totalCount:60,hasMore:false});assert.equal(await rows(page).count(),1);assert.equal(await page.locator('#zn-next').count(),0);
  await showFilters(page);assert.match(await page.locator('.zn-summary').textContent(),/1 loaded/);assert.doesNotMatch(await page.locator('.zn-summary').textContent(),/60 matching/);
  request=await loadAfter(page,()=>category('Payments').click());assert.equal(request.category,'payments');assert.equal(request.page,1);
  await result(page,stale,[activity[0]],{filterCategory:'gifts'});assert.equal(await rows(page).count(),0,'A retired category response stays hidden');
  request=await loadAfter(page,()=>result(page,request,[{...activity[0],category:'earningsAlerts',event:'earnings.inspiration'}],{total:2,hasMore:true}));
  assert.equal(await rows(page).count(),0,'Earning inspiration is not a payment');assert.equal(request.page,2);
  const payment={...activity[4],id:'507f1f77bcf86cd799439066',category:'earningsAlerts',event:'payment.completed',title:'Payment completed'};
  await result(page,request,[payment],{total:2,hasMore:false});assert.equal(await rows(page).count(),1);assert.equal(await rows(page).locator('h3').textContent(),'Payment completed');
  request=await loadAfter(page,()=>category('Followers').click());assert.equal(request.category,'follows');
  await result(page,request,[activity[1]],{filterCategory:'follows',hasMore:false});assert.equal(await rows(page).count(),1);
  request=await loadAfter(page,()=>receive(page,'notifications.changed'));
  assert.equal(request.category,'follows','Realtime refresh retains the actual selected category');await result(page,request,[activity[1]],{filterCategory:'follows'});
  request=await loadAfter(page,()=>category('Calls').click());await result(page,request,[],{filterCategory:'calls',hasMore:false});
  assert.equal(await page.getByRole('heading',{name:'No matching notifications',exact:true}).isVisible(),true,'A server-filtered exhausted category shows a true empty state');
  request=await loadAfter(page,()=>category('All').click());await result(page,request,notices,{filterCategory:'all'});
  console.log('PASS notifications: real category queries, bounded legacy scan/cursor, stale category retirement, exact payment events, safe gift/avatar metadata, date groups and 320/390 light/dark reference screenshots');
}

async function personTargets(page) {
  await showFilters(page);
  const self = await page.evaluate(() => S.user.id), sender = '507f1f77bcf86cd799439091';
  const gift = { id: '507f1f77bcf86cd799439092', title: 'Asha sent you a gift', body: 'Asha sent Rose. Say thanks!', read: false, createdAt: new Date(now).toISOString(), audience: 'personal', category: 'gifts', targetType: 'thread', targetId: sender, actorId: sender, recipientId: self };
  const request = await loadAfter(page, () => page.locator('.zn-period-tabs').getByRole('button', { name: 'All', exact: true }).click());
  await result(page, request, [gift, moreNotice]);
  const read = await requestAfter(page, 'notifications.read', () => button(page, `Open profile: ${gift.title}`).click());
  assert.deepEqual(read.ids, [gift.id], 'Opening a person notification marks it read');
  assert.equal(await detail(page).count(), 0, 'A person notification skips the details dialog');
  const opened = (await sent(page, 'notifications.open')).at(-1);
  assert.deepEqual([opened.targetType, opened.actorId], ['thread', sender], 'The bridge receives the notification target');
  await receive(page, 'push.opened', { targetType: 'creator', targetId: sender, recipientId: self, category: 'gifts', profile: { id: sender, name: 'Asha', role: 'host', serverRole: 'host', verified: true } });
  assert.deepEqual(await page.evaluate(() => [S.v, S.h]), ['host', sender], 'The gift sender profile opens');
  await page.evaluate(() => go('home'));
  await receive(page, 'push.opened', { targetType: 'thread', targetId: sender, actorId: sender, recipientId: self, category: 'messages' });
  assert.deepEqual(await page.evaluate(() => [S.v, S.h]), ['host', sender], 'A message notification opens the sender profile');
  await page.evaluate(() => go('home'));
  await receive(page, 'push.opened', { targetType: 'call', targetId: '507f1f77bcf86cd799439093', actorId: '507f1f77bcf86cd799439094', recipientId: self, category: 'calls', expiresAt: new Date(now - 60000).toISOString() });
  assert.deepEqual(await page.evaluate(() => [S.v, S.u]), ['user', '507f1f77bcf86cd799439094'], 'An ended call opens an unknown caller as a member profile');
  await page.evaluate(() => go('home'));
  await receive(page, 'push.opened', { targetType: 'creator', targetId: self, recipientId: self, category: 'follows' });
  assert.notEqual(await page.evaluate(() => S.v), 'user', 'A notice about the account itself never opens it as another person');
  console.log('PASS notifications: gift, message and call taps open the sender profile; inbox person rows skip details');
}

async function activityActions(page) {
  const self=await page.evaluate(()=>S.user.id),follower='507f1f77bcf86cd799439080',caller='507f1f77bcf86cd799439081';
  const base={read:true,audience:'personal',recipientId:self,targetType:'creator',createdAt:new Date(Date.now()-120000).toISOString()};
  const follow={...base,id:'507f1f77bcf86cd799439082',category:'follows',event:'profile.followed',actorId:follower,targetId:follower,title:'Nisha started following you.',body:'',actor:{id:follower,name:'Nisha',avatarUrl:'https://inbox-fixtures.test/avatar.svg'},actions:{followBack:true}};
  // The real inbox also retains call.incoming notices after their referenced
  // call ends. Only the server's verified terminal-call action enables retry.
  const call={...base,id:'507f1f77bcf86cd799439083',category:'calls',event:'call.incoming',actorId:caller,targetType:'call',targetId:'507f1f77bcf86cd799439090',expiresAt:new Date(Date.now()-90000).toISOString(),title:'Incoming voice call',body:'',actor:{id:caller,name:'Asha',avatarUrl:'https://inbox-fixtures.test/avatar.svg'},actions:{callBack:true,callKind:'audio'}};
  const noHints={...follow,id:'507f1f77bcf86cd799439084',actorId:'507f1f77bcf86cd799439085',targetId:'507f1f77bcf86cd799439085',title:'An earlier follower',actor:undefined,actions:undefined};
  const ringing={...call,id:'507f1f77bcf86cd799439091',expiresAt:new Date(Date.now()+30000).toISOString(),title:'Another incoming call',actions:undefined};
  const fresh=async()=>{const request=await loadAfter(page,()=>page.evaluate(()=>homeNotifications()));await result(page,request,[follow,call,noHints,ringing],{filterCategory:'all'});};
  await fresh();
  if(await search(page).isVisible())await toggleLegacyFilters(page);
  assert.equal(await row(page,noHints).locator('.zn-row-action').count(),0,'Legacy/missing eligibility never invents a follow button');
  assert.equal(await row(page,call).locator('.zn-row-action').count(),1,'A verified ended incoming-call notification has Call back');
  assert.equal(await row(page,ringing).locator('.zn-row-action').count(),0,'An incoming call without terminal-call proof never invents Call back');
  assert.deepEqual(await page.evaluate(items=>items.map(item=>{const row=znActivity(item);return row.heading.replace(/<[^>]+>/g,'')+(row.stop?'.':'')}),[follow,call,{...call,event:'call.missed',title:'Missed call',actions:{callBack:true,callKind:'video'}},{...call,event:'call.missed',title:'Missed call',actions:undefined},ringing]),
    ['Nisha started following you.','Asha voice called you.','Asha tried to video call you.','Asha tried to call you.','Asha called you.'],'Person rows read as the reference sentences and name the call kind only when it is known');
  assert.deepEqual(await page.evaluate(items=>items.map(znActionKind),[
    {...call,event:'call.missed'},
    {...call,actions:undefined},
    {...call,actions:{callBack:false,callKind:'audio'}},
    {...call,actions:{callBack:true}},
    {...call,category:'gifts'},
    {...call,recipientId:'507f1f77bcf86cd799439099'},
  ]),['call','','','','',''],'Missed calls retain support, while absent/denied/unknown-kind/foreign metadata cannot enable callback');
  for(const mode of ['dark','light']){
    await page.evaluate(dark=>ZimiThemes.setDark(dark),mode==='dark');
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});await layout(page,`${mode} notification actions ${width}`);
      assert.deepEqual(await row(page,call).locator('.zn-row-action').evaluate(el=>{const pill=el.firstElementChild,box=pill.getBoundingClientRect();return{width:box.width,height:box.height,radius:parseFloat(getComputedStyle(pill).borderRadius),target:el.getBoundingClientRect().height}}),{width:width===320?92:102,height:30,radius:7,target:44});
      await page.screenshot({path:path.join(artifacts,`notifications-actions-${width}-${mode}.png`),fullPage:true});
    }
  }
  const first=await requestAfter(page,'follow.set',()=>button(page,'Follow back Nisha').click());
  assert.deepEqual([first.id,first.on],[follower,true]);
  assert.notEqual(await page.evaluate(id=>S.following[id],follower),true,'Followback waits for server confirmation');
  await receive(page,'follow.error',{...first,requestId:first.requestId+1,message:'Retired failure'});
  assert.equal(await row(page,follow).locator('.zn-row-error').count(),0);
  await receive(page,'follow.error',{...first,message:'Could not follow. Try again.'});
  assert.match(await row(page,follow).locator('.zn-row-error').textContent(),/Could not follow/);
  const retry=await requestAfter(page,'follow.set',()=>button(page,'Follow back Nisha').click());
  await receive(page,'follow.saved',first);
  assert.equal(await button(page,'Follow back Nisha').isDisabled(),true,'A stale follow acknowledgment cannot settle the retry');
  await receive(page,'follow.saved',retry);
  assert.equal(await button(page,'Follow back Nisha').count(),0);
  assert.equal(await page.evaluate(id=>S.following[id],follower),true);
  const pending=await requestAfter(page,'profile.load',()=>button(page,'Call back Asha').click());
  const profile={id:caller,name:'Asha',serverRole:'host',role:'host',verified:true,online:false,availableForCall:true,ratePerMin:12,entryFee:0,following:false,avatarUrl:'https://inbox-fixtures.test/avatar.svg'};
  await receive(page,'data.publicProfile',{...pending,requestId:pending.requestId+1,profile});
  assert.equal(await page.evaluate(()=>S.v),'notifications');
  await receive(page,'data.publicProfile',{...pending,profile:{...profile,availableForCall:false}});
  assert.match(await row(page,call).locator('.zn-row-error').textContent(),/not available/);
  const leaving=await requestAfter(page,'profile.load',()=>button(page,'Call back Asha').click());
  await page.evaluate(()=>go('home'));await receive(page,'data.publicProfile',{...leaving,profile});
  assert.equal(await page.evaluate(()=>S.v),'home','A profile response after navigation never starts a callback');
  await fresh();
  const retired=await requestAfter(page,'profile.load',()=>button(page,'Call back Asha').click());
  await receive(page,'session',{...account,user:{...account.user,id:'507f1f77bcf86cd799439086'}});
  await receive(page,'data.publicProfile',{...retired,profile});
  assert.notEqual(await page.evaluate(()=>S.v),'precall','Account change retires callback intent');
  assert.equal(await page.evaluate(()=>ZNotices.rowAction),null);
  await receive(page,'session',{...account,user:{...account.user,id:self}});await fresh();
  const final=await requestAfter(page,'profile.load',()=>button(page,'Call back Asha').click());
  await receive(page,'data.publicProfile',{...final,profile});
  assert.deepEqual(await page.evaluate(()=>[S.v,S.h,CallSetup.mode]),['precall',caller,'voice'],'A validated missed voice callback enters the existing priced preflight');
  assert.equal((await sent(page,'call.start')).length,0,'Opening callback preflight does not place or charge a call');
  await page.evaluate(()=>go('home'));await fresh();
  await page.evaluate(()=>{S.bgCall={callId:'507f1f77bcf86cd799439087',view:'voice',h:'507f1f77bcf86cd799439088'};r()});
  assert.equal(await button(page,'Call back Asha').isDisabled(),true,'An ongoing call cannot be replaced by a callback');
  await page.evaluate(()=>{S.bgCall=null;r()});
  const hostId='507f1f77bcf86cd799439089';
  await receive(page,'session',{...account,user:{...account.user,id:hostId,role:'host',serverRole:'host',hostStatus:'approved',isVerifiedHost:true},verification:'verified'});
  await receive(page,'host.access',{approved:true,role:'host',serverRole:'host',hostStatus:'approved',verified:true,checking:false});
  const hostLoad=await loadAfter(page,()=>page.evaluate(()=>homeNotifications()));
  await result(page,hostLoad,[{...call,recipientId:hostId}],{filterCategory:'all'});
  await page.evaluate(()=>{window.__hostCallbackArgs=[];window.__noticeOriginalHostCall=hostCallMember;hostCallMember=(...args)=>__hostCallbackArgs.push(args)});
  const hostRequest=await requestAfter(page,'profile.load',()=>button(page,'Call back Asha').click());
  const memberProfile={...profile,serverRole:'user',role:'sender',verified:false,availableForCall:false};
  await receive(page,'data.publicProfile',{...hostRequest,profile:memberProfile});
  assert.deepEqual(await page.evaluate(()=>__hostCallbackArgs),[],'Fresh unavailable member status prevents starting host capture or dialing');
  assert.match(await row(page,call).locator('.zn-row-error').textContent(),/not available/);
  const availableRequest=await requestAfter(page,'profile.load',()=>button(page,'Call back Asha').click());
  await receive(page,'data.publicProfile',{...availableRequest,profile:{...memberProfile,availableForCall:true}});
  await receive(page,'data.publicProfile',{...availableRequest,profile:{...memberProfile,availableForCall:true}});
  assert.deepEqual(await page.evaluate(()=>__hostCallbackArgs.map(args=>args.slice(0,2))),[[caller,true]],'An approved host invokes the existing member voice-call flow exactly once');
  await page.evaluate(()=>{hostCallMember=__noticeOriginalHostCall;delete window.__noticeOriginalHostCall;delete window.__hostCallbackArgs});
  await receive(page,'session',{...account,user:{...account.user,id:self}});await fresh();
  console.log('PASS notifications: authorized follow/callback controls, acknowledgment-only follow+retry, real profile preflight, stale navigation/account results and active-call preservation');
}

async function previewChecks(browser, errors) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:\/\//, route => route.abort());
  await page.addInitScript(() => {
    window.__sent = [];
    window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) };
  });
  await openBundle(page, true);
  await page.evaluate(() => homeNotifications());
  await page.locator('.zn-page').waitFor();
  assert.equal(await rows(page).count(), 5, 'The browser preview has its own sample inbox');
  for (const mode of ['dark', 'light']) {
    const themes = await page.evaluate(value => ({ items: [ZThemeOriginal, ZThemeRose], selectedThemeId: value === 'dark' ? ZThemeOriginal.id : ZThemeRose.id, premium: { active: false } }), mode);
    await receive(page, 'data.themes', themes);
    await page.evaluate(dark => window.ZimiThemes.setDark(dark), mode === 'dark');
    await layout(page, `${mode} sample inbox at 390px`);
    await page.screenshot({ path: path.join(artifacts, `notifications-preview-mobile-${mode}.png`), fullPage: true });
  }
  await showFilters(page);
  await search(page).fill('profile');
  await page.waitForFunction(() => document.querySelectorAll('article.zh-notification').length === 1);
  assert.equal(await rows(page).locator('h3').textContent(), 'Make your profile your own');
  await audience(page, 'Announcements').click();
  await page.getByRole('heading', { name: 'No matching notifications', exact: true }).waitFor();
  await button(page.locator('#zn-results'), 'Reset filters').click();
  assert.equal(await rows(page).count(), 5);
  await button(page, 'Mark all read').click();
  assert.equal(await page.locator('article.zh-notification.unread').count(), 0, 'The preview also supports mark all read');
  assert.equal((await sent(page, 'notifications.load')).length, 0, 'Preview filters never request a real account inbox');
  console.log('PASS notifications: interactive sample inbox, preview search/audience/reset/read-all and light/dark mobile screenshots');
  await page.close();
}

async function run() {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && !/^Failed to load resource: net::ERR_/.test(message.text())) errors.push(message.text()); });
    await page.route(/^https?:\/\//, route => route.abort());
    await page.addInitScript(() => {
      window.__sent = [];
      window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) };
    });
    await openBundle(page);
    await receive(page, 'session', account);
    const initial = await loadAfter(page, () => page.evaluate(() => homeNotifications()));
    await page.locator('.zn-page').waitFor();
    await page.getByRole('heading', { name: 'Notifications', exact: true }).waitFor();
    await showFilters(page);
    await filters(page, initial);
    await dateChips(page);
    await pagination(page);
    await scrollPaging(page);
    await debounceAndRealtime(page);
    await mutations(page);
    await detailAndSafety(page);
    await accountIsolation(page);
    await realLogoutIsolation(page);
    await visualChecks(page);
    await activityCategories(page);
    await activityActions(page);
    await personTargets(page);
    await previewChecks(browser, errors);
    assert.deepEqual(errors, [], 'The notification inbox has no uncaught or caught native handler errors');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
