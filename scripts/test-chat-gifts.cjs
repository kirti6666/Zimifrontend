/* Production chat-gift UI regression. Every account, catalog, wallet and receipt
   is supplied at the native bridge boundary; no live gift/payment API is used. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'artifacts', 'chat-gifts');
const realArtPath = process.env.CHAT_GIFT_ART_PATH || (fs.existsSync(path.join(root, '..', 'Gifts', 'Rose_buqa.webp')) ? path.join(root, '..', 'Gifts', 'Rose_buqa.webp') : path.join(root, 'artifacts', 'chat-gift-playback', 'rose-original.webp'));
const realArt = fs.existsSync(realArtPath) ? fs.readFileSync(realArtPath) : null;
const id = n => Number(n).toString(16).padStart(24, '0');
const at = n => new Date(Date.UTC(2026, 9, 30, 8, n)).toISOString();
const member = { user: { id: id(1), name: 'Aarav Gift QA', role: 'sender', serverRole: 'user', hostStatus: 'none', isVerifiedHost: false, isPhoneVerified: true }, verification: 'none', requiresOnboarding: false };
const hostAccount = { user: { id: id(2), name: 'Mira Gift QA', role: 'host', serverRole: 'host', hostStatus: 'approved', isVerifiedHost: true, isPhoneVerified: true }, verification: 'verified', requiresOnboarding: false };
const host = { id: id(2), name: 'Mira Gift QA', role: 'host', serverRole: 'host', hostStatus: 'approved', verified: true, online: true, availableForCall: true, ratePerMin: 0 };
const fan = { id: id(1), name: member.user.name, role: 'sender', serverRole: 'user', online: true, verified: false };
const names = ['Orbit Rose', 'Coral Heart', 'Comet Party', 'Amber Crown', 'Cloud Hug', 'Lemon Bloom', 'Velvet Wave', 'Solar Wish'];
const prices = [37, 83, 149, 277, 421, 607, 809, 1301];
const emojis = ['🌹', '💗', '🎉', '👑', '🧸', '🌼', '🌊', '✨'];
const gifts = names.map((name, index) => ({ id: id(100 + index), name, emoji: emojis[index], coins: prices[index], mediaUrl: `https://media.fixture.test/gifts/${index}.png` }));
const catalog = { gifts, packs: [{ id: id(500), name: 'Fixture coins', coins: 200, pricePaise: 9900 }], paymentsAvailable: true };
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const sent = (page, type) => page.evaluate(type => __sent.filter(message => message.type === type).map(message => message.data), type);
const last = async (page, type) => (await sent(page, type)).at(-1);
const sheet = page => page.getByRole('dialog', { name: 'Send a gift', exact: true });
const strip = page => page.getByRole('group', { name: 'Quick gifts', exact: true });
const hostStrip = page => page.getByRole('list', { name: 'Gifts members can send', exact: true });
const hostSheet = page => page.getByRole('dialog', { name: 'All gifts', exact: true });
const tile = (page, gift) => sheet(page).locator('.zw-gifts>button').filter({ has: page.locator('b').filter({ hasText: new RegExp('^' + gift.name + '$') }) });
const quick = (page, gift) => strip(page).getByRole('button', { name: `Send ${gift.name}, ${gift.coins.toLocaleString('en-IN')} coins`, exact: true });
const openPicker = async (page, gift) => {
  await page.getByRole('button', { name: 'Gift', exact: true }).click();
  await receive(page, 'data.catalog', catalog);
  await sheet(page).waitFor();
  await tile(page, gift).click();
};
const receipt = (n, transfer, gift = gifts[0], mine = true, sequence = 2) => ({ id: id(n), sequence, mine, text: '', kind: 'gift', status: 'sent', createdAt: at(sequence), gift: { giftId: gift.id, transferId: id(transfer), name: gift.name, emoji: gift.emoji, mediaUrl: gift.mediaUrl, coins: gift.coins, quantity: 1 } });
const baseHistory = [{ id: id(900), sequence: 1, mine: false, text: 'Choose a gift when you feel like it.', createdAt: at(1) }];
const previewShapes = [['portrait', 360, 640], ['landscape', 1200, 450], ['square', 800, 800]].map(([name, width, height]) => ({
  name, width, height, url: `https://media.fixture.test/receipt-${name}.svg`,
  artwork: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect x="4" y="4" width="${width - 8}" height="${height - 8}" rx="12" fill="#a8268433" stroke="#db2878" stroke-width="8"/><path d="M16 16L${width - 16} ${height - 16}M${width - 16} 16L16 ${height - 16}" stroke="#e8ad36" stroke-width="8"/><text x="50%" y="50%" text-anchor="middle" fill="#a82684" font-size="34">${name} gift</text></svg>`
}));

async function makePage(browser, errors, account = member, peer = host, history = baseHistory, settleCatalog = true) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=', 'base64');
  await page.route(/^https?:\/\//, route => {
    const source=new URL(route.request().url());source.searchParams.delete('binzoGiftCache');
    const shape = previewShapes.find(item => item.url === source.href);
    if (shape) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: shape.artwork });
    const fixtureGift = /^\/gifts\/(\d+)\.png$/.exec(source.pathname);
    if (source.hostname === 'media.fixture.test' && fixtureGift && gifts[Number(fixtureGift[1])]) {
      if (realArt && Number(fixtureGift[1]) === 0) return route.fulfill({ status: 200, contentType: 'image/webp', body: realArt });
      // Visible catalog fixtures make screenshots useful without fetching any
      // production artwork or replacing real catalog data inside the app.
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><text x="40" y="63" text-anchor="middle" font-size="60">${emojis[Number(fixtureGift[1])]}</text></svg>` });
    }
    return route.request().url().startsWith('https://media.fixture.test/')
      ? route.fulfill({ status: 200, contentType: realArt && source.pathname.endsWith('/0.png') ? 'image/webp' : 'image/png', body: realArt && source.pathname.endsWith('/0.png') ? realArt : png }) : route.abort();
  });
  await page.addInitScript(() => { window.__sent = []; window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) }; });
  await page.goto(pathToFileURL(path.join(root, 'assets', 'aurora.html')).href);
  await receive(page, 'session', account);
  await receive(page, 'wallet.balance', { coins: 10000, earningsPaise: 0, reservedPaise: 0 });
  await receive(page, 'data.home', { hosts: [host], stage: [], featured: null, total: 1, page: 1 });
  await receive(page, 'data.chats', { chats: [{ id: id(800), user: peer, last: 'Conversation fixture', lastAt: at(1), unread: 0, canSend: true }], total: 1, page: 1, unreadCount: 0, unreadConversations: 0 });
  await page.evaluate(peer => zcOpen(peer), peer.id);
  await receive(page, 'data.thread', { with: peer.id, canSend: true, messages: history });
  if (settleCatalog) await receive(page, 'data.catalog', catalog);
  await page.locator('#ti').waitFor();
  return page;
}

async function geometry(page, width, dark) {
  await page.setViewportSize({ width, height: width >= 1000 ? 900 : 844 });
  await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
  const row = strip(page);
  await row.waitFor();
  const metrics = await page.evaluate(() => {
    const box = element => { const r = element.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; };
    const row = document.querySelector('.zc-gift-strip'), input = document.getElementById('ti'), button = document.querySelector('.zc-gift-button');
    const buttons = [...row.querySelectorAll('button')];
    return { overflow: document.documentElement.scrollWidth > innerWidth + 1, row: box(row), input: box(input), button: box(button), viewport: innerHeight,
      art: buttons.map(node => box(node.querySelector('.zc-quick-gift-art'))), borders: buttons.map(node => { const style = getComputedStyle(node); return { width: parseFloat(style.borderTopWidth), style: style.borderTopStyle, color: style.borderTopColor }; }), artContent: buttons.map(node => ({ image: node.querySelector('img') ? box(node.querySelector('img')) : null, art: box(node.querySelector('.zc-quick-gift-art')), price: box(node.querySelector(':scope > b')) })), buttonLabel: button.getAttribute('aria-label'), buttonIconVisible: button.querySelector('svg').getBoundingClientRect().width > 0, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches };
  });
  assert.equal(metrics.overflow, false, `${width}px ${dark ? 'dark' : 'light'} has no horizontal page overflow`);
  assert.ok(metrics.row.bottom <= metrics.input.top + 1, 'Quick gifts sit above the message input');
  assert.ok(metrics.button.bottom <= metrics.viewport + 1, 'Gift action stays inside the viewport');
  assert.ok(metrics.button.left >= metrics.input.right, 'Visible Gift action is separate from the message field');
  assert.equal(metrics.buttonLabel, 'Gift', 'The icon-only Gift action retains its accessible name');
  assert.equal(metrics.buttonIconVisible, true, 'The full gift picker has a visible gift icon');
  assert.ok(metrics.art.every(art => art.width > 0 && art.width <= 80 && art.height <= 80), 'Gift artwork stays compact');
  assert.ok(metrics.borders.every(border => border.width === 0), 'Quick gifts remain open artwork and prices without tile borders');
  assert.ok(metrics.artContent.every(item => !item.image || item.image.bottom <= item.price.top + 1 && item.image.bottom <= item.art.bottom + 1), 'Portrait animation stays inside its artwork slot and never overlaps its visible price');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), dark ? 'dark' : 'light');
  await page.locator('#ti').fill('Keep this draft while choosing gifts');
  const before = (await sent(page, 'gift.send')).length;
  await openPicker(page, gifts[0]);
  await sheet(page).waitFor();
  assert.equal(await tile(page, gifts[0]).getAttribute('aria-pressed'), 'true', 'The modal keeps the chosen gift selected');
  const selectedBorder = await tile(page, gifts[0]).evaluate(node => { const style = getComputedStyle(node); return { width: parseFloat(style.borderTopWidth), style: style.borderTopStyle, color: style.borderTopColor }; });
  const unselectedBorder = await tile(page, gifts[1]).evaluate(node => getComputedStyle(node).borderTopColor);
  assert.ok(selectedBorder.width >= 1 && selectedBorder.style === 'solid' && !['transparent', 'rgba(0, 0, 0, 0)'].includes(selectedBorder.color), 'The selected modal gift has a visible border');
  assert.notEqual(selectedBorder.color, unselectedBorder, 'The selected gift border differs from unselected gifts');
  assert.equal(await sheet(page).locator('.zw-gifts>button').count(), gifts.length, 'Full picker retains the whole server catalog');
  assert.equal((await sent(page, 'gift.send')).length, before, 'Opening or selecting a modal gift waits for explicit Send');
  if (width === 390) await page.screenshot({ path: path.join(out, `selected-gift-${dark ? 'dark' : 'light'}-390.png`) });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#ti').inputValue(), 'Keep this draft while choosing gifts');
  await page.getByRole('button', { name: 'Gift', exact: true }).click();
  await receive(page, 'data.catalog', catalog);
  await sheet(page).waitFor();
  assert.equal((await sent(page, 'gift.send')).length, before, 'Separate Gift button only opens the full picker');
  await sheet(page).getByRole('button', { name: 'Close gifts', exact: true }).click();
  await page.locator('#ti').evaluate(input => input.blur());
  await page.screenshot({ path: path.join(out, `thread-${dark ? 'dark' : 'light'}-${width}.png`) });
  return { width, dark, ...metrics };
}

async function hostShelfFlow(page) {
  const expected = gifts, shelf = hostStrip(page), items = shelf.getByRole('listitem');
  await shelf.waitFor();
  assert.equal(await items.count(), expected.length, 'Host shelf includes the complete catalog, beyond the first seven gifts');
  assert.deepEqual(await items.evaluateAll(nodes => nodes.map(node => node.dataset.giftId)), expected.map(gift => gift.id));
  for (const [index, gift] of expected.entries()) {
    assert.equal(await items.nth(index).locator('img').getAttribute('src'), gift.mediaUrl, 'Host shelf uses real catalog artwork');
    assert.match(await items.nth(index).innerText(), new RegExp(gift.coins.toLocaleString('en-IN')), 'Host shelf retains each real Coin price');
    assert.equal(await items.nth(index).locator('.zc-quick-gift-name').textContent(), gift.name);
  }
  assert.equal(await shelf.locator('button,[role="button"],[onclick],[tabindex]').count(), 0, 'Read-only gifts never masquerade as disabled or actionable send controls');
  assert.equal(await page.getByRole('button', { name: 'All gifts', exact: true }).isVisible(), true, 'Host composer opens the full read-only catalog');
  await page.locator('#ti').fill('Host draft stays while browsing the gift shelf.');
  const balance = await page.evaluate(() => S.bal), rows = await page.locator('.zc-gift-card').count();
  await items.first().click();
  await page.evaluate(gift => { zcQuickGift(gift.id); zcOpenGifts(); homeGifts(S.h, gift.id); homeSendGift(gift.id, S.h); }, gifts[0]);
  for (const type of ['gift.send', 'wallet.checkout']) assert.equal((await sent(page, type)).length, 0, `Host shelf cannot issue ${type}`);
  assert.equal(await sheet(page).count(), 0);
  assert.equal(await page.getByRole('dialog', { name: /Add coins|Recharge to continue/ }).count(), 0);
  if (await hostSheet(page).count()) await hostSheet(page).getByRole('button', { name: 'Close gifts', exact: true }).click();
  await receive(page, 'data.catalog', catalog);
  assert.equal(await page.evaluate(() => S.bal), balance, 'Browsing host artwork never changes wallet state');
  assert.equal(await page.locator('.zc-gift-card').count(), rows, 'Browsing never invents a received gift');
  await page.getByText('Gifts are sent from user accounts. Hosts receive diamonds.', { exact: true }).waitFor({ state: 'hidden' });
  const layouts = [];
  for (const width of [320, 390]) for (const dark of [false, true]) {
    await page.setViewportSize({ width, height: 844 }); await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
    await items.first().locator('img').evaluate(image => image.decode());
    const metrics = await shelf.evaluate(element => {
      const box = node => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; };
      return { shelf: box(element), composer: box(document.querySelector('.zc-composer')), input: box(document.getElementById('ti')), overflow: document.documentElement.scrollWidth > innerWidth + 1,
        items: [...element.children].map(node => ({ box: box(node), art: box(node.querySelector('.zc-quick-gift-art')), image: box(node.querySelector('img')), price: box(node.querySelector(':scope > b')), border: parseFloat(getComputedStyle(node).borderTopWidth), cursor: getComputedStyle(node).cursor })) };
    });
    assert.equal(metrics.overflow, false, `Host ${width}px ${dark ? 'dark' : 'light'} has no page overflow`);
    assert.ok(metrics.shelf.bottom <= metrics.composer.top + 1, 'Host gift shelf remains above the composer');
    assert.ok(metrics.composer.bottom <= 845 && metrics.input.height >= 40, 'Host composer stays accessible below the shelf');
    assert.ok(metrics.items.every(item => item.box.width > 0 && item.box.width <= 80 && item.art.height > 0 && item.art.height <= 80 && item.image.bottom <= item.price.top + 1 && item.border === 0 && item.cursor !== 'pointer'), 'Host gifts use compact, unboxed, noninteractive artwork with unobscured prices');
    assert.equal(await page.locator('#ti').inputValue(), 'Host draft stays while browsing the gift shelf.');
    await page.screenshot({ path: path.join(out, `host-shelf-${dark ? 'dark' : 'light'}-${width}.png`) });
    layouts.push({ width, dark, ...metrics });
  }
  await page.setViewportSize({ width: 320, height: 420 }); await receive(page, 'keyboard', { open: true });
  assert.equal(await shelf.isVisible(), false, 'Host shelf yields space to the compact keyboard, like the member shelf');
  assert.equal(await page.locator('#ti').inputValue(), 'Host draft stays while browsing the gift shelf.');
  await page.setViewportSize({ width: 390, height: 844 }); await receive(page, 'keyboard', { open: false });
  assert.equal(await shelf.isVisible(), true, 'Host shelf returns when keyboard closes');
  await receive(page, 'data.catalog', { ...catalog, gifts: [] });
  assert.equal(await shelf.count(), 0, 'An empty catalog never leaves invented host gifts');
  assert.equal(await page.locator('.zc-gift-card').count(), rows, 'Catalog removal preserves existing received receipts');
  assert.equal(await page.locator('#ti').inputValue(), 'Host draft stays while browsing the gift shelf.');
  await receive(page, 'data.catalog', catalog);
  assert.equal(await items.count(), expected.length, 'Late catalog recovery restores the host shelf');
  return layouts;
}

async function hostShelfAuthority(browser, errors) {
  const page = await makePage(browser, errors, hostAccount, fan, baseHistory, false);
  assert.equal(await page.getByRole('status', { name: 'Loading gifts', exact: true }).count(), 1, 'Host waits on the real catalog');
  await page.locator('#ti').fill('Keep the host draft during catalog loading.');
  await page.evaluate(() => {
    window.__catalogInput = document.getElementById('ti'); window.__catalogHistory = document.getElementById('tf'); window.__catalogMessage = document.querySelector('.zc-msg');
    __catalogInput.focus(); __catalogInput.setSelectionRange(5, 9);
  });
  const stable = async label => {
    assert.deepEqual(await page.evaluate(() => ({ input: __catalogInput === document.getElementById('ti'), history: __catalogHistory === document.getElementById('tf'), message: !!__catalogMessage && __catalogMessage === document.querySelector('.zc-msg'), focused: document.activeElement === __catalogInput, start: __catalogInput.selectionStart, end: __catalogInput.selectionEnd })), { input: true, history: true, message: true, focused: true, start: 5, end: 9 }, label);
    assert.equal(await page.locator('#ti').inputValue(), 'Keep the host draft during catalog loading.');
  };
  await receive(page, 'data.loading', { resource: 'catalog', loading: false, error: 'Fixture catalog unavailable.' });
  const unavailable = page.getByRole('group', { name: 'Gifts unavailable', exact: true });
  assert.equal(await unavailable.isVisible(), true, 'Catalog failure replaces the host skeleton with an actionable error');
  assert.equal(await page.getByRole('status', { name: 'Loading gifts', exact: true }).count(), 0);
  await stable('Catalog errors preserve the composer node, focus/caret and history nodes');
  const beforeRetry = (await sent(page, 'catalog.load')).length;
  await unavailable.getByRole('button', { name: 'Try again', exact: true }).click();
  assert.equal((await sent(page, 'catalog.load')).length, beforeRetry + 1, 'Host retry reloads the actual catalog');
  assert.equal(await page.getByRole('status', { name: 'Loading gifts', exact: true }).count(), 1);
  await page.locator('#ti').focus();
  await stable('Retry patches only the shelf and retains the original editable draft');
  await receive(page, 'operation.error', { action: 'catalog.load', message: 'Fixture retry interrupted.' });
  assert.equal(await unavailable.isVisible(), true, 'Legacy catalog errors also settle the loading shelf');
  await stable('Legacy catalog failure never rebuilds the chat or textarea');
  await receive(page, 'data.catalog', catalog);
  assert.equal(await hostStrip(page).getByRole('listitem').count(), gifts.length, 'The complete host shelf appears when bootstrap catalog arrives');
  await stable('Successful catalog arrival preserves the composer node, focus/caret and history nodes');
  const pending = { ...hostAccount, user: { ...hostAccount.user, hostStatus: 'pending', isVerifiedHost: false }, verification: 'pending', hostAccess: { serverRole: 'host', hostStatus: 'pending', approved: false } };
  await receive(page, 'session', pending);
  assert.equal(await page.locator('.zc-gift-strip').count(), 0, 'Pending hosts do not receive approved host chat capabilities');
  await page.evaluate(gift => { zcQuickGift(gift); zcOpenGifts(); }, gifts[0].id);
  assert.equal((await sent(page, 'gift.send')).length, 0);
  await page.close();

  const hostPeer = { ...host, id: id(3), name: 'Another approved host' };
  const peerPage = await makePage(browser, errors, hostAccount, hostPeer, []);
  assert.equal(await peerPage.locator('.zc-gift-strip').count(), 0, 'Host-to-host threads do not advertise member gifts');
  await peerPage.evaluate(() => zcOpen('bingo-live-official'));
  assert.equal(await peerPage.locator('.zc-gift-strip,.zc-gift-button').count(), 0, 'Official Team Chat remains outside private gift controls');
  assert.equal((await sent(peerPage, 'gift.send')).length, 0);
  await peerPage.close();

  const rolePage = await makePage(browser, errors);
  assert.equal(await strip(rolePage).isVisible(), true);
  const changed = { ...hostAccount, user: { ...hostAccount.user, id: member.user.id }, hostAccess: { serverRole: 'host', hostStatus: 'approved', approved: true } };
  await receive(rolePage, 'session', changed);
  assert.equal(await rolePage.locator('.zc-gift-button').count(), 0, 'Role changes immediately retire member gifting controls');
  assert.equal(await strip(rolePage).count(), 0, 'A promoted host never keeps the member sending shelf');
  const otherFan = { ...fan, id: id(4), name: 'Another member' };
  await receive(rolePage, 'data.chats', { chats: [{ id: id(804), user: otherFan, last: '', lastAt: at(1), unread: 0, canSend: true }], total: 1, page: 1, unreadCount: 0, unreadConversations: 0 });
  await rolePage.evaluate(peer => zcOpen(peer), otherFan.id);
  await receive(rolePage, 'data.thread', { with: otherFan.id, canSend: true, messages: [] });
  await receive(rolePage, 'data.catalog', catalog);
  assert.equal(await hostStrip(rolePage).getByRole('listitem').count(), gifts.length, 'The new host role receives the complete read-only shelf in a member conversation');
  await rolePage.evaluate(gift => { zcQuickGift(gift); zcOpenGifts(); homeSendGift(gift, S.h); }, gifts[0].id);
  assert.equal((await sent(rolePage, 'gift.send')).length, 0, 'Prior member status never authorizes a host send');
  await rolePage.close();
}

async function hostCatalogFlow(browser, errors) {
  const page = await makePage(browser, errors, hostAccount, fan);
  const opener = page.getByRole('button', { name: 'All gifts', exact: true }), dialog = hostSheet(page);
  await page.locator('#ti').fill('Keep this host draft while viewing every gift.');
  const balance = await page.evaluate(() => S.bal), requests = (await sent(page, 'catalog.load')).length;
  await opener.click();
  await dialog.waitFor();
  assert.equal((await sent(page, 'catalog.load')).length, requests + 1, 'Opening the host catalog refreshes gifts from the server');
  assert.equal(await dialog.getByRole('status', { name: 'Loading gifts', exact: true }).count(), 1);
  await receive(page, 'data.catalog', catalog);
  const items = dialog.locator('.zw-gifts [role="listitem"]');
  assert.equal(await items.count(), gifts.length);
  for (const gift of gifts) {
    const item = dialog.locator(`[data-gift-id="${gift.id}"]`);
    assert.equal(await item.locator('b').textContent(), gift.name);
    assert.equal(await item.locator('img').getAttribute('src'), gift.mediaUrl);
    assert.match(await item.locator('.zg-price').innerText(), new RegExp(gift.coins.toLocaleString('en-IN')));
  }
  assert.equal(await dialog.locator('.zw-gifts button,[onclick^="homeSendGift"],[onclick^="homeGiftTopup"],.zg-balance,.zw-gift-footer').count(), 0, 'Catalog browsing exposes no send, balance, or purchase actions');
  await items.last().click();
  await page.evaluate(gift => { zcQuickGift(gift); homeSendGift(gift, S.h); homeRetryGift(); homeGiftTopup(); }, gifts.at(-1).id);
  for (const type of ['gift.send', 'wallet.checkout']) assert.equal((await sent(page, type)).length, 0, `Host catalog cannot initiate ${type}`);
  assert.equal(await page.evaluate(() => S.bal), balance);
  assert.equal(await page.locator('.zc-gift-card').count(), 0, 'Looking at a gift never invents a sent/received receipt');
  const longCatalog = [...gifts, ...Array.from({ length: 24 }, (_, index) => ({ ...gifts[index % gifts.length], id: id(2100 + index), name: `Catalog gift ${index + 9}` }))];
  await receive(page, 'data.catalog', { ...catalog, gifts: longCatalog });
  assert.equal(await items.count(), longCatalog.length, 'Every item in a long catalog is rendered, beyond the first visible rows');
  const scrollRegion = dialog.getByRole('region', { name: 'Gift catalog', exact: true });
  await scrollRegion.focus(); await page.keyboard.press('End');
  await page.waitForFunction(() => document.querySelector('#zc-gift-browser .zg-catalog').scrollTop > 0);
  await page.keyboard.press('Tab');
  assert.equal(await dialog.getByRole('button', { name: 'Close gifts', exact: true }).evaluate(node => node === document.activeElement), true, 'Keyboard navigation stays within the catalog dialog');
  for (const width of [320, 390]) for (const dark of [false, true]) {
    await page.setViewportSize({ width, height: 844 }); await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
    await dialog.locator(`[data-gift-id="${longCatalog.at(-1).id}"]`).scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'All gifts stay within the narrow screen');
    await page.screenshot({ path: path.join(out, `host-all-gifts-${dark ? 'dark' : 'light'}-${width}.png`) });
  }
  await receive(page, 'data.catalog', { ...catalog, gifts: gifts.map(gift => ({ ...gift, coins: gift.coins + 7 })) });
  assert.match(await dialog.locator(`[data-gift-id="${gifts.at(-1).id}"] .zg-price`).innerText(), /1,308/, 'An open catalog receives current server prices');
  await receive(page, 'data.loading', { resource: 'catalog', loading: false, error: 'Gift catalog unavailable.' });
  await dialog.getByRole('alert').waitFor();
  const beforeRetry = (await sent(page, 'catalog.load')).length;
  await dialog.getByRole('button', { name: 'Retry', exact: true }).click();
  assert.equal((await sent(page, 'catalog.load')).length, beforeRetry + 1);
  await receive(page, 'data.catalog', { ...catalog, gifts: [] });
  assert.equal(await items.count(), 0);
  await dialog.getByText('No gifts are available right now.', { exact: true }).waitFor();
  await receive(page, 'data.catalog', catalog);
  assert.equal(await items.count(), gifts.length);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0, 'Escape closes the catalog');
  assert.equal(await opener.evaluate(node => node === document.activeElement), true, 'Closing restores focus to All gifts');
  assert.equal(await page.locator('#ti').inputValue(), 'Keep this host draft while viewing every gift.');
  await opener.click(); await receive(page, 'data.catalog', catalog);
  await receive(page, 'app.back');
  assert.equal(await dialog.count(), 0, 'Android Back closes the catalog first');
  assert.equal(await page.evaluate(() => S.v), 'thread');
  await opener.click(); await receive(page, 'data.catalog', catalog);
  const pending = { ...hostAccount, user: { ...hostAccount.user, hostStatus: 'pending', isVerifiedHost: false }, verification: 'pending', hostAccess: { serverRole: 'host', hostStatus: 'pending', approved: false } };
  await receive(page, 'session', pending);
  assert.equal(await dialog.count(), 0, 'Losing host approval retires the open catalog');
  assert.equal(await opener.count(), 0);
  assert.equal((await sent(page, 'gift.send')).length, 0);
  await page.close();
}

async function directQuickGiftFlow(browser, errors) {
  const page = await makePage(browser, errors);
  await page.locator('#ti').fill('Keep my direct-send draft');
  await quick(page, gifts[0]).click();
  const attempt = await last(page, 'gift.send');
  assert.equal((await sent(page, 'gift.send')).length, 1, 'A quick-gift tap sends directly');
  assert.equal(attempt.to, host.id); assert.equal(attempt.gift, gifts[0].id); assert.equal(attempt.coins, gifts[0].coins); assert.ok(attempt.idempotencyKey);
  assert.equal(await sheet(page).count(), 0, 'Direct quick sending does not open the gift modal');
  assert.equal(await quick(page, gifts[0]).isDisabled(), true, 'Quick tiles are disabled while delivery is pending');
  await receive(page, 'data.catalog', catalog);
  assert.equal(await quick(page, gifts[0]).isDisabled(), true, 'Refreshing the shared shelf cannot re-enable a pending member gift');
  assert.equal(await quick(page, gifts[0]).getAttribute('aria-busy'), 'true', 'Shelf replacement preserves accessible pending feedback');
  assert.equal(await quick(page, gifts[0]).evaluate(element => element.classList.contains('is-sending')), true, 'Shelf replacement preserves the active send indicator');
  assert.equal(await page.locator('.zc-gift-card').count(), 0, 'A quick send waits for an authoritative receipt');
  assert.equal(await page.evaluate(() => S.bal), 10000, 'A quick tap does not invent a wallet debit');
  assert.equal(await page.locator('#ti').inputValue(), 'Keep my direct-send draft');
  await page.evaluate(ids => { zcQuickGift(ids[0]); zcQuickGift(ids[1]); }, [gifts[0].id, gifts[1].id]);
  assert.equal((await sent(page, 'gift.send')).length, 1, 'Repeated or different quick taps cannot duplicate a pending gift');

  await receive(page, 'operation.error', { action: 'gift.send', ...attempt, status: 500, message: 'Quick gift delivery could not be confirmed' });
  await sheet(page).waitFor();
  await sheet(page).getByRole('button', { name: 'Send gift', exact: true }).click();
  const retried = await last(page, 'gift.send');
  assert.equal((await sent(page, 'gift.send')).length, 2);
  assert.equal(retried.idempotencyKey, attempt.idempotencyKey, 'A quick-gift retry preserves the original transfer identity');
  assert.equal(retried.coins, attempt.coins); assert.equal(retried.gift, attempt.gift);
  const canonical = receipt(1801, 1800);
  const ack = { to: host.id, gift: gifts[0].id, idempotencyKey: attempt.idempotencyKey, id: id(1800), coins: gifts[0].coins, message: canonical, createdAt: at(2) };
  await receive(page, 'gift.sent', ack);
  await receive(page, 'gift.sent', ack);
  assert.equal(await page.locator('.zc-gift-card').count(), 1, 'Repeated quick-send acknowledgments produce one receipt');
  assert.equal(await sheet(page).count(), 0);

  await receive(page, 'wallet.balance', { coins: 0 });
  const beforeRecharge = (await sent(page, 'gift.send')).length;
  await quick(page, gifts[1]).click();
  const recharge = page.getByRole('dialog', { name: 'Recharge to continue', exact: true });
  await recharge.waitFor();
  assert.equal((await sent(page, 'gift.send')).length, beforeRecharge, 'Insufficient quick-send balance offers recharge without a gift request');
  await recharge.getByRole('button', { name: 'Not now', exact: true }).click();
  if (await sheet(page).count()) await sheet(page).getByRole('button', { name: 'Close gifts', exact: true }).click();
  await page.evaluate(() => { Object.assign(ContentLoading.wallet, { loading: true, error: 'Wallet unavailable' }); coinPaint(); });
  await quick(page, gifts[1]).click();
  await sheet(page).waitFor();
  assert.equal((await sent(page, 'gift.send')).length, beforeRecharge, 'A paid quick gift with an unavailable wallet opens the picker without sending');
  await sheet(page).getByRole('button', { name: 'Close gifts', exact: true }).click();
  await receive(page, 'data.catalog', catalog);
  await receive(page, 'wallet.balance', { coins: 10000 });
  await receive(page, 'data.thread', { with: host.id, canSend: false, messages: [canonical] });
  assert.equal(await quick(page, gifts[0]).isDisabled(), true, 'A blocked conversation disables quick-gift tiles');
  await page.evaluate(giftId => zcQuickGift(giftId), gifts[0].id);
  assert.equal((await sent(page, 'gift.send')).length, beforeRecharge, 'The direct handler also enforces conversation restrictions');
  assert.equal(await page.locator('#ti').inputValue(), 'Keep my direct-send draft');
  await page.close();
}

async function receiptPreviewLayouts(browser, errors) {
  const results = [];
  let next = 2000;
  for (const mine of [true, false]) {
    const peer = mine ? host : fan, page = await makePage(browser, errors, mine ? member : hostAccount, peer, []);
    for (const dark of [false, true]) for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(dark => ZimiThemes.setDark(dark), dark);
      for (const shape of previewShapes) {
        const item = receipt(next++, next++, { ...gifts[0], name: `${shape.name} gift`, mediaUrl: shape.url }, mine);
        await receive(page, 'data.thread', { with: peer.id, canSend: true, messages: [item] });
        const card = page.locator(`#zc-m-${item.id} .zc-gift-card`);
        await card.locator('img').evaluate(image => image.decode());
        const layout = await card.evaluate(card => {
          const box = element => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }; };
          const image = card.querySelector('img'), style = getComputedStyle(card), row = card.closest('.zc-msg');
          return { card: box(card), art: box(card.querySelector('.zc-gift-icon')), image: box(image), title: box(card.querySelector('h3')), row: box(row), stack: box(card.parentElement), natural: { width: image.naturalWidth, height: image.naturalHeight }, padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft], margin: [style.marginLeft, style.marginRight], border: { width: style.borderTopWidth, style: style.borderTopStyle, color: style.borderTopColor }, overflow: document.documentElement.scrollWidth > innerWidth + 1, cardOverflow: card.scrollWidth > card.clientWidth + 1 };
        });
        const label = `${mine ? 'sent' : 'received'} ${shape.name} ${width}px ${dark ? 'dark' : 'light'}`;
        assert.deepEqual([layout.padding[3], layout.padding[1]], ['0px', '0px'], `${label}: no card side padding`);
        assert.deepEqual(layout.margin, ['0px', '0px'], `${label}: no card side margin`);
        assert.equal(layout.border.width, '0px', `${label}: gift receipt remains unboxed`);
        assert.equal(layout.overflow || layout.cardOverflow, false, `${label}: preview and metadata stay within the screen`);
        assert.equal(await card.getAttribute('aria-label'), `Gift ${mine ? 'sent' : 'received'}: ${shape.name} gift, 37 coins`, `${label}: gift details remain accessible`);
        assert.equal(await card.locator('h3').innerText(), `${shape.name} gift`);
        assert.match(await card.locator('.zc-gift-value').innerText(), /37/, `${label}: receipt shows its saved price`);
        assert.match(await card.locator('.zc-gift-receipt').innerText(), new RegExp(mine ? 'Sent' : 'Received'), `${label}: receipt shows its delivery direction below the artwork`);
        assert.equal(await card.locator('.zc-gift-receipt time').getAttribute('datetime'), item.createdAt, `${label}: receipt retains its server time`);
        assert.equal(await card.locator('button').count(), 0, `${label}: artwork has no added action buttons`);
        assert.deepEqual(layout.natural, { width: shape.width, height: shape.height });
        assert.ok(Math.abs(layout.image.width / layout.image.height - shape.width / shape.height) < .01, `${label}: original aspect ratio has no letterboxed image slot`);
        for (const edge of ['left', 'right']) {
          assert.ok(layout.image[edge] >= layout.art.left - 1 && layout.image[edge] <= layout.art.right + 1, `${label}: artwork stays inside its compact preview`);
          assert.ok(Math.abs(layout.art[edge] - layout.card[edge]) < 1, `${label}: artwork has no extra side gutter`);
        }
        assert.ok(Math.abs((layout.image.left + layout.image.right) / 2 - (layout.art.left + layout.art.right) / 2) < 1, `${label}: portrait artwork is centered`);
        assert.ok(layout.card.width <= 180 && layout.image.width > 40 && layout.image.width <= 178 && layout.image.height <= 144, `${label}: gift preview stays compact and visible`);
        assert.ok(layout.image.bottom <= layout.title.top + 1, `${label}: name and coins stay beneath the artwork`);
        assert.ok(Math.abs(layout.card[mine ? 'right' : 'left'] - layout.stack[mine ? 'right' : 'left']) < 1, `${label}: message keeps its sender/recipient alignment`);
        if (mine) assert.ok(Math.abs(layout.card.right - layout.row.right) < 1, `${label}: sent gift stays on the right`);
        if (!dark && width === 390) {
          await card.scrollIntoViewIfNeeded();
          await page.screenshot({ path: path.join(out, `receipt-${mine ? 'sent' : 'received'}-${shape.name}-390.png`) });
        }
        results.push({ mine, dark, width, shape: shape.name, ...layout });
      }
    }
    await page.close();
  }
  return results;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [], layouts = [];
  try {
    const page = await makePage(browser, errors);
    assert.equal(await strip(page).locator('button').count() > 0, true);
    assert.equal(await quick(page, gifts[0]).locator('img').getAttribute('src'), gifts[0].mediaUrl, 'Quick row uses catalog artwork from the server');
    if (realArt) {
      await quick(page, gifts[0]).locator('img').evaluate(image => image.decode());
      assert.deepEqual(await quick(page, gifts[0]).locator('img').evaluate(image => [image.naturalWidth, image.naturalHeight]), [360, 640], 'Real 192-frame transparent Rose animation renders at its original canvas dimensions');
    }
    const decoration = await quick(page, gifts[0]).locator('.zc-quick-gift-art').evaluate(node => { const style = getComputedStyle(node); return { background: style.backgroundImage, color: style.backgroundColor, border: style.borderTopWidth, shadow: style.boxShadow, filter: style.filter }; });
    assert.equal(decoration.background, 'none'); assert.equal(decoration.border, '0px'); assert.equal(decoration.shadow, 'none'); assert.equal(decoration.filter, 'none'); assert.ok(['rgba(0, 0, 0, 0)', 'transparent'].includes(decoration.color), 'Quick artwork has no added background');
    assert.match(await quick(page, gifts[0]).innerText(), /37/, 'Quick row uses the real catalog price');
    assert.equal(await strip(page).getByText('99', { exact: true }).count(), 0, 'Reference demo prices are never fabricated');
    for (const dark of [false, true]) for (const width of [320, 390, 1280]) layouts.push(await geometry(page, width, dark));
    await directQuickGiftFlow(browser, errors);

    // An uncertain native/server failure keeps one retry identity and creates no receipt.
    await openPicker(page, gifts[1]);
    await sheet(page).getByRole('button', { name: 'Send gift', exact: true }).click();
    const attempt = await last(page, 'gift.send');
    assert.equal(attempt.to, host.id); assert.equal(attempt.gift, gifts[1].id); assert.equal(attempt.coins, gifts[1].coins); assert.ok(attempt.idempotencyKey);
    assert.equal(await sheet(page).count(),0,'Send closes the picker for immediate conversation playback');
    await page.locator('#zc-gift-playback[data-provisional="true"]').waitFor({state:'visible'});
    await page.evaluate(id=>homeSendGift(id),gifts[1].id);
    assert.equal((await sent(page,'gift.send')).length,1,'Repeated Send cannot submit another pending purchase');
    assert.equal(await page.evaluate(()=>S.bal),10000,'Provisional playback cannot debit the wallet');
    assert.equal(await page.locator('.zc-gift-card').count(), 0, 'Sending waits for a server receipt');
    await receive(page, 'operation.error', { action: 'gift.send', ...attempt, status: 500, message: 'Fixture delivery could not be confirmed' });
    await sheet(page).getByRole('button', { name: 'Send gift', exact: true }).click();
    assert.equal((await last(page, 'gift.send')).idempotencyKey, attempt.idempotencyKey, 'Uncertain retry preserves the gift request identity');
    await receive(page, 'operation.error', { action: 'gift.send', ...attempt, code: 'INSUFFICIENT_COINS', status: 402, message: 'Fixture balance is too low' });
    assert.equal(await page.locator('#zc-gift-playback').count(),0,'A definitive rejection cancels pending playback');
    assert.equal(await page.locator('.zc-gift-card').count(), 0, 'Failed wallet request does not create a delivered gift receipt');
    assert.equal(await page.evaluate(() => S.bal), 10000, 'Only authoritative wallet events change balance');
    await receive(page, 'wallet.balance', { coins: 0 });
    await receive(page, 'data.catalog', catalog);
    const recharge = page.getByRole('dialog', { name: 'Recharge to continue', exact: true });
    await recharge.waitFor();
    await recharge.getByRole('button', { name: 'Not now', exact: true }).click();
    const beforeRecharge = (await sent(page, 'gift.send')).length;
    assert.equal(await sheet(page).getByRole('button', { name: 'Send gift', exact: true }).isEnabled(), true, 'Insufficient balance offers recharge');
    await sheet(page).getByRole('button', { name: 'Send gift', exact: true }).click();
    await recharge.waitFor();
    assert.equal((await sent(page, 'gift.send')).length, beforeRecharge, 'The local balance guard opens recharge without another gift send');
    await recharge.getByRole('button', { name: 'Not now', exact: true }).click();
    await sheet(page).getByRole('button', { name: 'Close gifts', exact: true }).click();
    await receive(page, 'wallet.balance', { coins: 10000 });

    // Legacy send acknowledgment followed by canonical history must reconcile one transfer.
    await openPicker(page, gifts[0]);
    await sheet(page).getByRole('button', { name: 'Send gift', exact: true }).click();
    const successful = await last(page, 'gift.send');
    const ack = { to: host.id, gift: gifts[0].id, idempotencyKey: successful.idempotencyKey, id: id(700), coins: gifts[0].coins, createdAt: at(2) };
    await receive(page, 'gift.sent', ack);
    await receive(page, 'gift.sent', ack);
    assert.equal(await page.locator('.zc-gift-card').count(), 1, 'Repeated send confirmation creates one gift receipt');
    const canonical = receipt(701, 700);
    await receive(page, 'data.thread', { with: host.id, canSend: true, messages: [...baseHistory, canonical] });
    assert.equal(await page.locator('.zc-gift-card').count(), 1, 'Persisted canonical receipt replaces its legacy acknowledgment by transfer ID');
    const card = page.locator(`#zc-m-${canonical.id} .zc-gift-card`);
    await card.waitFor();
    assert.equal(await card.getAttribute('aria-label'), 'Gift sent: Orbit Rose, 37 coins');
    assert.match(await card.locator('.zc-gift-receipt').innerText(), /Sent/); assert.match(await card.innerText(), /Orbit Rose/); assert.match(await card.innerText(), /37/);
    assert.equal(await card.locator('button').count(), 0, 'Sent gifts have no added action buttons');
    assert.equal(await card.locator('img').getAttribute('src'), gifts[0].mediaUrl);
    assert.equal(await card.locator('.zc-gift-icon>i').count(), 0, 'Receipt artwork has no crown overlay');
    assert.equal(await card.evaluate(node => node.querySelector('img').getBoundingClientRect().bottom <= node.querySelector('h3').getBoundingClientRect().top + 1), true, 'Portrait receipt artwork stays above its name and price');
    const cardDecoration = await card.evaluate(node => { const style = getComputedStyle(node); return { background: style.backgroundImage, color: style.backgroundColor, border: style.borderTopWidth, shadow: style.boxShadow, filter: style.filter }; });
    assert.equal(cardDecoration.background, 'none'); assert.equal(cardDecoration.border, '0px'); assert.equal(cardDecoration.shadow, 'none'); assert.equal(cardDecoration.filter, 'none'); assert.ok(['rgba(0, 0, 0, 0)', 'transparent'].includes(cardDecoration.color), 'Gift receipt has no added artwork backdrop');
    await receive(page, 'data.catalog', { ...catalog, gifts: gifts.map(gift => ({ ...gift, coins: gift.coins + 500, name: gift.name + ' new catalog' })) });
    await receive(page, 'data.thread', { with: host.id, canSend: true, messages: [...baseHistory, canonical] });
    assert.match(await card.innerText(), /Orbit Rose/); assert.doesNotMatch(await card.innerText(), /new catalog/, 'Historical receipts keep their saved catalog snapshot');
    assert.equal(await card.getAttribute('aria-label'), 'Gift sent: Orbit Rose, 37 coins', 'Historical receipt accessibility details keep their saved catalog snapshot');
    assert.equal(await page.locator('#ti').inputValue(), 'Keep this draft while choosing gifts');
    assert.equal(await page.evaluate(() => S.bal), 10000, 'Gift acknowledgment does not invent a wallet debit');
    await page.screenshot({ path: path.join(out, 'sent-canonical-receipt.png') });

    // A fresh WebView reads persisted receipts without any earlier gift.sent event.
    const restored = await makePage(browser, errors, member, host, [...baseHistory, canonical]);
    await restored.locator(`#zc-m-${canonical.id} .zc-gift-card`).waitFor();
    assert.equal(await restored.locator('.zc-gift-card').count(), 1, 'Gift receipt survives a fresh app document/history read');
    assert.equal((await sent(restored, 'gift.send')).length, 0);
    await restored.locator(`#zc-m-${canonical.id} .zc-gift-card img`).evaluate(image => image.decode());
    await restored.screenshot({ path: path.join(out, 'sent-canonical-receipt-390.png') });
    assert.equal(await restored.locator('.zc-gift-card h3').innerText(), 'Orbit Rose', 'Restored receipts keep their saved gift name');
    assert.match(await restored.locator('.zc-gift-receipt').innerText(), /Sent/, 'Restored receipts keep their delivery direction');
    assert.equal(await restored.locator('.zc-gift-card button').count(), 0);
    await receive(restored, 'data.catalog', { ...catalog, gifts: [] });
    assert.equal(await strip(restored).locator('button').count(), 0, 'An empty server catalog never invents quick gifts');
    assert.equal(await restored.getByRole('button', { name: 'Gift', exact: true }).isVisible(), true, 'Full gift action remains discoverable for an empty catalog');
    assert.equal(await restored.locator('.zc-gift-card').getAttribute('aria-label'), 'Gift sent: Orbit Rose, 37 coins', 'Removing a gift from the catalog preserves its receipt accessibility details');

    // Hosts share the real gift shelf and incoming receipts, without member sending controls.
    const incoming = receipt(711, 710, gifts[2], false, 2);
    incoming.gift.quantity = 2;
    const hostPage = await makePage(browser, errors, hostAccount, fan, [incoming]);
    const incomingCard = hostPage.locator(`#zc-m-${incoming.id} .zc-gift-card`);
    await incomingCard.waitFor();
    assert.equal(await incomingCard.getAttribute('aria-label'), 'Gift received: Comet Party, quantity 2, 149 coins');
    assert.match(await incomingCard.locator('.zc-gift-quantity').innerText(), /2/, 'A multi-gift receipt keeps its recorded quantity visible');
    assert.match(await incomingCard.locator('.zc-gift-value').innerText(), /149/, 'The receipt displays the saved total without multiplying it again');
    assert.match(await incomingCard.locator('.zc-gift-receipt').innerText(), /Received/); assert.match(await incomingCard.innerText(), /Comet Party/);
    const hostLayouts = await hostShelfFlow(hostPage);
    assert.equal(await hostPage.getByRole('button', { name: 'All gifts', exact: true }).isVisible(), true, 'Host reception keeps the full catalog accessible');
    assert.equal(await incomingCard.locator('button').count(), 0, 'Received gifts add no host gifting actions');
    await hostPage.evaluate(giftId => zcQuickGift(giftId), gifts[0].id);
    assert.equal((await sent(hostPage, 'gift.send')).length, 0, 'Direct quick sending cannot bypass host gift restrictions');
    const realtime = { ...receipt(713, 712, gifts[3], false, 3), from: fan.id, name: fan.name };
    await receive(hostPage, 'chat.message', realtime);
    await receive(hostPage, 'gift.received', { id: id(712), from: fan.id, gift: gifts[3].name, giftId: gifts[3].id, giftName: gifts[3].name, coins: gifts[3].coins, emoji: gifts[3].emoji, mediaUrl: gifts[3].mediaUrl });
    await receive(hostPage, 'chat.message', realtime);
    await receive(hostPage, 'data.thread', { with: fan.id, canSend: true, messages: [incoming, realtime] });
    assert.equal(await hostPage.locator('.zc-gift-card').count(), 2, 'Realtime receipt, gift notification and history converge without duplicates');
    assert.equal((await sent(hostPage, 'gift.send')).length, 0);
    await hostPage.screenshot({ path: path.join(out, 'host-received-receipts.png') });
    await hostShelfAuthority(browser, errors);
    await hostCatalogFlow(browser, errors);
    const receiptLayouts = await receiptPreviewLayouts(browser, errors);
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ actualArtwork: realArt ? { path: realArtPath, bytes: realArt.length, width: 360, height: 640 } : null, layouts, hostLayouts, receiptLayouts, checks: ['production bundle', 'native-edge fixtures only', '320/390/1280 light/dark', 'server artwork and prices', 'unboxed quick gifts and selected modal gift', 'direct quick send and explicit modal Send', 'wallet failure and retry identity', 'pending/blocked/host direct-send guards', 'persisted accessible receipt snapshots', 'transfer deduplication', 'host real catalog shelf, drafts and keyboard', 'host pending/peer/official/role-change isolation', 'host reception', 'unboxed sent/received natural-aspect previews and inline server time'], pageErrors: errors }, null, 2));
    console.log('PASS chat gifts: complete host shelf and scrollable All gifts catalog at 320/390px light/dark, read-only role guards, draft/keyboard/Back/catalog recovery, member direct sends, retry/deduplication, and saved sent/received receipts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
