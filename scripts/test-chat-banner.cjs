/* Incoming-message banner regressions against the shipped WebView bundle.
   Sessions, hosts, messages, call states and time are local fixtures only. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const artifacts = path.join(root, 'artifacts', 'chat-banner');
const id = value => Number(value).toString(16).padStart(24, '0');
const member = { user: { id: id(1), name: 'Banner member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true }, balance: 1000, verification: 'none', requiresOnboarding: false };
const hosts = Array.from({ length: 12 }, (_, index) => ({ id: id(20 + index), name: ['Mira North', 'Asha Sen', 'Leena Roy', 'Nina Park', 'Riya Shah', 'Sana Ali'][index] || 'Creator ' + (index + 1), role: 'host', serverRole: 'host', hostStatus: 'approved', online: index % 2 === 0, verified: true, availableForCall: true }));
const banner = page => page.locator('#zc-message-banner');
const open = page => page.locator('#zc-message-banner .zc-banner-open');
const reply = page => page.locator('#zc-message-banner .zc-banner-reply');
const dismiss = page => page.locator('#zc-message-banner .zc-banner-dismiss');
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const requests = (page, type) => page.evaluate(kind => __sent.filter(item => item.type === kind).map(item => item.data), type);
async function incoming(page, number, host = hosts[0], extra = {}) {
  const createdAt = await page.evaluate(() => new Date().toISOString());
  const message = { id: id(number), from: host.id, name: host.name, kind: 'text', text: 'Hello, how is your day going?', createdAt, automated: false, ...extra };
  await receive(page, 'chat.message', message); return message;
}
async function makePage(browser, errors, { session = member, clock = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:\/\//, route => route.abort());
  await page.addInitScript(() => {
    window.__sent = []; window.__bannerXss = 0; window.__mediaRequests = 0;
    window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { __mediaRequests++; throw new Error('Banner tests never start media capture'); } } });
  });
  const time = Date.UTC(2026, 10, 30, 12, 0, 0);
  if (clock) await page.clock.install({ time: new Date(time - 5000) });
  await page.goto(pathToFileURL(path.join(root, 'assets', 'aurora.html')).href);
  await page.waitForFunction(() => !!window.ZimiChatBanner);
  if (session) {
    await receive(page, 'session', session);
    await receive(page, 'data.home', { hosts, stage: [], featured: null, total: hosts.length, page: 1 });
    await receive(page, 'data.catalog', { gifts: [], packs: [], paymentsAvailable: false });
    await receive(page, 'data.chats', { chats: hosts.map((host, index) => ({ id: id(90 + index), user: host, last: 'A conversation', lastAt: new Date().toISOString(), unread: 0, canSend: true })), total: hosts.length, page: 1, unreadCount: 0, unreadConversations: 0 });
    await page.evaluate(() => go('home')); await settle(page);
  }
  if (clock) { await page.clock.pauseAt(new Date(time)); await page.clock.runFor(30); }
  return page;
}
async function absent(page, label) { assert.equal(await banner(page).isVisible(), false, label); }
async function dismissCurrent(page) { await dismiss(page).click(); await settle(page); }

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [], checks = [];
  fs.mkdirSync(artifacts, { recursive: true });
  try {
    const page = await makePage(browser, errors);
    await incoming(page, 100, hosts[0], { automated: false });
    assert.equal(await banner(page).isVisible(), true, 'A human host message appears above Home');
    assert.match(await open(page).innerText(), /Mira North/);
    await dismissCurrent(page);
    await receive(page, 'data.thread', { with: hosts[0].id, messages: [{ id: id(101), mine: false, kind: 'text', text: 'Historical welcome', createdAt: new Date().toISOString(), automated: true }], canSend: true });
    await absent(page, 'History snapshots never create a banner');
    const auto = await incoming(page, 102, hosts[1], { text: 'Hello from an offline creator.', automated: true });
    await banner(page).waitFor({ state: 'visible' });
    assert.match(await open(page).innerText(), /Asha Sen/);
    assert.match(await open(page).innerText(), /Hello from an offline creator\./);
    assert.equal((await requests(page, 'chat.read')).length, 0, 'Showing a banner does not mark its message read');
    assert.equal((await requests(page, 'chat.open')).length, 0, 'Showing a banner does not open a conversation');
    await page.evaluate(() => go('settings')); await settle(page);
    assert.equal(await banner(page).isVisible(), true, 'A visible banner survives ordinary screen navigation');
    await incoming(page, 105, hosts[1], { text: 'A human message while Settings is open.' });
    assert.match(await open(page).innerText(), /A human message while Settings is open/);
    await open(page).click();
    assert.equal(await page.evaluate(() => S.v), 'host');
    assert.equal(await page.evaluate(() => S.h), hosts[1].id, 'Tapping the body opens the exact sender profile');
    assert.equal((await requests(page, 'chat.open')).length, 0, 'Profile navigation never opens or reads the conversation');
    await absent(page, 'Opening the message dismisses its banner');
    assert.equal(await page.locator('#ti').count(), 0, 'The body tap does not create a conversation composer');
    await page.evaluate(peer=>zcOpen(peer),hosts[1].id);
    await receive(page, 'data.thread', { with: hosts[1].id, messages: [], canSend: true });
    await incoming(page, 103, hosts[1]); await absent(page, 'The foreground matching conversation suppresses its banner');
    await incoming(page, 104, hosts[2]); assert.equal(await banner(page).isVisible(), true, 'Another peer can notify while a different conversation is open');
    await dismissCurrent(page);
    await page.evaluate(() => go('home')); await receive(page, 'chat.message', auto);
    await absent(page, 'Replaying an already shown message cannot recreate it');
    checks.push('human and automated live messages on Home/Settings/other thread, offline identity, no premature read, body opening and dedupe');
    await page.close();

    const queue = await makePage(browser, errors);
    await incoming(queue, 200, hosts[0], { text: 'Mira first' });
    await incoming(queue, 201, hosts[0], { text: 'Mira newest' });
    assert.match(await open(queue).innerText(), /Mira newest/, 'Another message from the active peer updates the existing banner');
    assert.equal(await banner(queue).count(), 1, 'Only one banner mounts at a time');
    await incoming(queue, 202, hosts[1], { text: 'Asha first' });
    await incoming(queue, 203, hosts[1], { text: 'Asha newest' });
    await incoming(queue, 204, hosts[2], { text: 'Leena next' });
    await dismissCurrent(queue);
    assert.match(await open(queue).innerText(), /Asha newest/, 'Queued messages from one host coalesce to its newest message');
    await dismissCurrent(queue);
    assert.match(await open(queue).innerText(), /Leena next/, 'The next host remains available after coalescing');
    await dismissCurrent(queue); await absent(queue, 'Coalescing never leaves duplicate banners behind');
    for (let index = 0; index < hosts.length; index++) await incoming(queue, 220 + index, hosts[index], { text: 'Distinct host ' + index });
    const delivered = [];
    while (await banner(queue).isVisible() && delivered.length < 14) { delivered.push(await banner(queue).getAttribute('data-peer')); await dismissCurrent(queue); }
    assert.equal(delivered.length, 9, 'At most eight distinct hosts queue behind the active banner');
    assert.equal(new Set(delivered).size, 9, 'A bounded queue never duplicates a host');
    await incoming(queue, 250); const swipeBox = await banner(queue).boundingBox();
    const swipe = { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: swipeBox.x + 80, clientY: swipeBox.y + 60 };
    await banner(queue).dispatchEvent('pointerdown', swipe);
    await banner(queue).dispatchEvent('pointerup', { ...swipe, clientY: swipe.clientY - 40 });
    await absent(queue, 'An upward swipe dismisses without opening the message');
    assert.equal(await queue.evaluate(() => S.v), 'home');
    await incoming(queue, 251); await open(queue).focus(); await queue.keyboard.press('Escape'); await absent(queue, 'Escape dismisses the focused banner');
    await incoming(queue, 260, hosts[0]); await incoming(queue, 261, hosts[1]);
    await open(queue).click();
    assert.equal(await queue.evaluate(() => S.h), hosts[0].id);
    assert.equal(await banner(queue).getAttribute('data-peer'), hosts[1].id, 'Opening one host retains another queued host notification');
    await incoming(queue, 262, hosts[0]);
    assert.equal(await banner(queue).getAttribute('data-peer'), hosts[1].id, 'A profile-open action does not interrupt another queued preview');
    await dismissCurrent(queue);
    checks.push('one active banner, bounded per-host coalescing, swipe/Escape and retained other-peer queue after opening');
    await queue.close();

    const safe = await makePage(browser, errors);
    const unsafeText = '<img src=x onerror="window.__bannerXss=1"> Hi & welcome';
    await incoming(safe, 300, hosts[0], { name: '<b>Mira</b> & friend', text: unsafeText });
    assert.ok((await open(safe).textContent()).includes(unsafeText), 'Message HTML remains literal text');
    assert.equal(await banner(safe).locator('img[onerror],script,.zc-banner-name b').count(), 0, 'Untrusted message/name markup is never inserted');
    assert.equal(await safe.evaluate(() => __bannerXss), 0);
    const avatarUrl = 'https://banner-avatar.fixture.test/host.svg?key=x&token=y';
    const avatarRequests = [];
    await safe.route('https://banner-avatar.fixture.test/**', route => { avatarRequests.push(route.request().url()); return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84"><rect width="84" height="84" fill="#e2e8f0"/><circle cx="42" cy="31" r="15" fill="#64748b"/><path d="M13 84v-9a29 29 0 0 1 58 0v9" fill="#64748b"/></svg>' }); });
    await incoming(safe, 302, hosts[0], { text: 'Hi! How is your day going?', avatarUrl });
    const avatar = banner(safe).locator('.zc-banner-avatar img');
    await avatar.waitFor(); await safe.waitForFunction(() => document.querySelector('.zc-banner-avatar img')?.naturalWidth > 0);
    assert.equal(await avatar.evaluate(node => node.src), avatarUrl, 'Signed avatar query parameters stay intact in DOM src');
    assert.ok(avatarRequests.includes(avatarUrl), 'The image request retains its exact URL without HTML-escaped query separators');
    for (const dark of [false, true]) for (const width of [390, 320]) {
      await safe.setViewportSize({ width, height: 844 }); await safe.evaluate(value => ZimiThemes.setDark(value), dark); await settle(safe);
      const geometry = await banner(safe).evaluate(node => {
        const css = getComputedStyle(node), box = node.getBoundingClientRect(), open = node.querySelector('.zc-banner-open').getBoundingClientRect(), close = node.querySelector('.zc-banner-dismiss').getBoundingClientRect(), reply = node.querySelector('.zc-banner-reply').getBoundingClientRect();
        const probe = document.createElement('span'); probe.style.color = 'var(--ink)'; probe.style.backgroundColor = 'var(--raised)'; document.body.appendChild(probe);
        const token = getComputedStyle(probe), result = { x: box.x, right: box.right, bottom: box.bottom, height:box.height, radius: css.borderRadius, shadow: css.boxShadow, textShadow: css.textShadow, color: css.color, ink: token.color, background: css.backgroundColor, surface: token.backgroundColor, animation: css.animationName, transition: css.transitionDuration, closeWidth: close.width, closeHeight: close.height, replyWidth: reply.width, replyHeight: reply.height, overlap: open.right > Math.min(close.x, reply.x) + 1, actionsOverlap: close.x < reply.right && close.right > reply.x && close.y < reply.bottom && close.bottom > reply.y, overflow: document.documentElement.scrollWidth > innerWidth + 1 }; probe.remove(); return result;
      });
      assert.ok(geometry.x >= 0 && geometry.right <= width && geometry.bottom < 160, 'The compact top banner remains within the narrow viewport');
      assert.equal(geometry.radius, '18px'); assert.equal(geometry.height,64); assert.equal(geometry.x,8); assert.equal(geometry.right,width-8); assert.equal(geometry.shadow, 'none'); assert.equal(geometry.textShadow, 'none');
      assert.equal(geometry.color, geometry.ink); assert.equal(geometry.background, geometry.surface);
      assert.equal(geometry.animation, 'none', 'Reduced motion disables banner animation');
      assert.ok(geometry.transition.split(',').every(value => parseFloat(value) === 0), 'Reduced motion disables banner transitions');
      assert.ok(geometry.closeWidth >= 40 && geometry.closeHeight >= 40, 'Dismiss remains a usable touch target');
      assert.equal(geometry.replyWidth, 44); assert.equal(geometry.replyHeight, 44);
      assert.equal(geometry.overlap, false); assert.equal(geometry.actionsOverlap, false); assert.equal(geometry.overflow, false);
      assert.equal(await reply(safe).getAttribute('aria-label'), 'Reply to Mira North');
      assert.equal(await reply(safe).locator('svg').count(), 1, 'Reply is a clear icon action');
      assert.equal((await banner(safe).innerText()).includes('Open chat'), false, 'The visible Open chat label is replaced with the reply action');
      await safe.screenshot({ path: path.join(artifacts, `banner-${dark ? 'dark' : 'light'}-${width}.png`) });
    }
    await dismiss(safe).focus(); await safe.keyboard.press('Enter'); await absent(safe, 'Keyboard activation dismisses the banner');
    await incoming(safe, 301, hosts[0]);
    await open(safe).focus(); await safe.keyboard.press('Enter');
    assert.equal(await safe.evaluate(() => S.h), hosts[0].id, 'Keyboard activation opens the host conversation');
    checks.push('plain text escaping, exact avatar URL, 320/390px themes, flat styling, reduced motion and keyboard actions');
    await safe.close();

    const media = await makePage(browser, errors);
    for (const [number, payload, preview] of [
      [320, { kind: 'image', text: '', imageUrl: 'https://media.fixture.test/photo.jpg' }, 'Photo'],
      [321, { kind: 'voice', text: '', audioUrl: 'https://media.fixture.test/voice.m4a', durationMs: 12000 }, 'Voice message'],
      [322, { kind: 'gift', text: '', gift: { giftId: id(80), name: 'Rose', coins: 99, quantity: 1 } }, 'Sent you Rose'],
    ]) {
      await incoming(media, number, hosts[0], payload);
      assert.match(await banner(media).locator('.zc-banner-text').innerText(), new RegExp('^' + preview), 'Empty media body still has a readable preview');
      assert.equal((await requests(media, 'chat.read')).length, 0, 'Media previews never mark messages read');
      await dismissCurrent(media);
    }
    await incoming(media, 323, hosts[0], { text: '   ' }); await absent(media, 'An empty text event does not create a blank banner');
    await incoming(media, 324, { id: member.user.id, name: member.user.name }); await absent(media, 'Self echoes never create an incoming banner');
    checks.push('photo/voice/gift previews without a text body, no preview reads and no self echo');
    await media.close();

    const social = await makePage(browser, errors);
    const socialNotice = (number, patch={}) => ({ id:id(number), recipientId:member.user.id, audience:'personal', actorId:hosts[0].id, category:'follows', targetType:'creator', targetId:hosts[0].id, title:'Mira North followed you', body:'Open their profile to see who connected with you.', createdAt:new Date().toISOString(), ...patch });
    const loadsBefore=(await requests(social,'notifications.load')).length;
    await receive(social,'data.notifications',{items:[socialNotice(700)],total:1,unreadCount:1,totalCount:1,page:1});
    await absent(social,'Inbox history never creates a foreground popup');
    await receive(social,'notification.received',socialNotice(701));
    assert.equal(await banner(social).getAttribute('data-kind'),'follows');
    assert.equal(await banner(social).locator('.zc-banner-text').innerText(),'Followed you','A known name retains the real social action beneath it');
    assert.equal(await reply(social).isVisible(),false,'A follow is not a message reply');
    assert.equal(await banner(social).getByRole('button',{name:'Follow back',exact:true}).count(),0,'No follow action is invented without authoritative relationship state');
    for(const dark of [false,true]){await social.evaluate(value=>ZimiThemes.setDark(value),dark);await settle(social);await social.screenshot({path:path.join(artifacts,`follow-${dark?'dark':'light'}-390.png`)})}
    await open(social).click(); assert.equal(await social.evaluate(()=>S.h),hosts[0].id);
    assert.equal((await requests(social,'notifications.read')).length,0,'Opening a popup does not mark inbox rows read');
    await social.evaluate(()=>go('home'));
    const unknown=id(799);
    await receive(social,'notification.received',socialNotice(702,{actorId:unknown,targetId:unknown,title:'Someone followed you'}));
    assert.equal(await banner(social).locator('.zc-banner-name').innerText(),'Someone followed you');
    assert.equal(await banner(social).locator('.zc-banner-initial').count(),0,'Notice copy never becomes a fabricated person or initials');
    assert.equal(await banner(social).locator('.zc-banner-avatar svg').count(),1,'Unavailable identity uses a neutral notification icon');
    await dismissCurrent(social);
    for(const patch of [{recipientId:id(2)},{audience:'announcements'},{category:'calls',targetType:'call'},{category:'messages'},{createdAt:new Date(Date.now()-125000).toISOString()},{expiresAt:new Date(Date.now()-1000).toISOString()}]){
      await receive(social,'notification.received',socialNotice(703,patch));await absent(social,'Invalid, stale, broadcast and call notifications do not create overlays');
    }
    await social.evaluate(account=>{ZProfile.data={profile:{id:account},preferences:{pushNotifications:true,notificationPreferences:{follows:false}}}},member.user.id);
    await receive(social,'notification.received',socialNotice(704));await absent(social,'Saved category preferences suppress live previews');
    await social.evaluate(()=>{ZProfile.data.preferences.notificationPreferences.follows=true;ZProfile.data.preferences.pushNotifications=false});
    await receive(social,'notification.received',socialNotice(705));await absent(social,'Saved master notification preference suppresses previews');
    await social.evaluate(()=>{const hour=Number(new Intl.DateTimeFormat('en',{timeZone:'UTC',hour:'numeric',hourCycle:'h23'}).format(new Date()));ZProfile.data.preferences={pushNotifications:true,notificationPreferences:{quietHours:{enabled:true,startHour:hour,endHour:(hour+1)%24,timeZone:'UTC'}}}});
    await receive(social,'notification.received',socialNotice(706));await absent(social,'Current account quiet hours suppress previews');
    await social.evaluate(()=>{ZProfile.data=null});
    await receive(social,'app.background');await receive(social,'notification.received',socialNotice(707));await receive(social,'app.foreground');await receive(social,'notification.received',socialNotice(707));await absent(social,'Background social events never replay after foreground');
    await social.evaluate(()=>{S.bgCall={}});await receive(social,'notification.received',socialNotice(708));await absent(social,'A parked incoming or active call suppresses social overlays');await social.evaluate(()=>{S.bgCall=null});
    assert.equal((await requests(social,'notifications.load')).length,loadsBefore,'A live popup never fetches notification history');
    checks.push('live social profile routing, no fabricated follow authority, no inbox-history replay or reads/fetches, owner/age/category/preferences/background/call suppression');
    await social.close();

    const gifts = await makePage(browser, errors);
    const giftCover='https://banner-gift.fixture.test/cheers.svg?key=real&version=1';
    await gifts.route('https://banner-gift.fixture.test/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><path d="M11 8h17v19a9 9 0 0 1-17 0zM36 8h17v19a9 9 0 0 1-17 0z" fill="#edbd4c"/><path d="M19 36v18m-8 2h16m17-20v18m-8 2h16" stroke="#edbd4c" stroke-width="4"/></svg>'}));
    const giftPayload=(number)=>({id:id(number),from:hosts[0].id,scope:'chat',createdAt:new Date().toISOString(),senderName:hosts[0].name,gift:'Cheers',giftName:'Cheers',coins:80,quantity:1,emoji:'🥂',mediaUrl:giftCover,coverUrl:giftCover});
    const deliverGift=async(number,order)=>{
      const payload=giftPayload(number),notice=socialNotice(number+20,{category:'gifts',targetType:'thread',sourceId:payload.id,title:'Mira North sent you a gift',body:'Mira North sent Cheers worth 80 coins. Say thanks!'});
      const event=()=>receive(gifts,'gift.received',payload),chat=()=>incoming(gifts,number+40,hosts[0],{kind:'gift',text:'Gift: Cheers',gift:{transferId:payload.id,giftId:id(80),name:'Cheers',coins:80,quantity:1,mediaUrl:giftCover,coverUrl:giftCover,emoji:'🥂'}}),notification=()=>receive(gifts,'notification.received',notice);
      const send={event,chat,notification};for(const channel of order)await send[channel]();
      return send;
    };
    let giftNumber=800;
    for(const order of [['notification','event','chat'],['event','chat','notification'],['chat','notification','event']]){
      const send=await deliverGift(giftNumber,order);giftNumber+=100;
      assert.equal(await banner(gifts).count(),1);assert.equal(await banner(gifts).locator('.zc-banner-text').innerText(),'Sent you Cheers · 80 coins');
      assert.equal(await reply(gifts).isVisible(),false);await gifts.waitForFunction(()=>document.querySelector('.zc-banner-gift img')?.naturalWidth>0);
      assert.equal(await banner(gifts).locator('.zc-banner-gift img').evaluate(node=>node.src),giftCover);
      if(order[0]==='notification')for(const dark of [false,true])for(const width of [390,320]){
        await gifts.setViewportSize({width,height:844});await gifts.evaluate(value=>ZimiThemes.setDark(value),dark);await settle(gifts);
        const box=await banner(gifts).boundingBox();assert.equal(box.height,64);assert.equal(box.width,width-16);
        assert.equal(await gifts.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        await gifts.screenshot({path:path.join(artifacts,`gift-${dark?'dark':'light'}-${width}.png`)});
      }
      await dismissCurrent(gifts);for(const channel of order)await send[channel]();await absent(gifts,'All three copies of a dismissed committed gift stay deduped');
    }
    await receive(gifts,'gift.received',{...giftPayload(1200),callId:id(1234),scope:'call'});await absent(gifts,'Call-scoped gifts never duplicate the call UI');
    await receive(gifts,'gift.received',{...giftPayload(1201),streamId:id(1235),scope:'stream'});await absent(gifts,'Stream gifts never leak into private notifications');
    await receive(gifts,'gift.received',{...giftPayload(1202),mediaUrl:'javascript:alert(1)',coverUrl:'javascript:alert(2)'});
    assert.equal(await banner(gifts).locator('.zc-banner-gift img').count(),0,'Unsafe gift artwork cannot enter image sources');
    assert.equal(await banner(gifts).locator('.zc-banner-gift').innerText(),'🥂');
    await receive(gifts,'session',{...member,user:{...member.user,id:id(2)}});await absent(gifts,'Switching account retires gift popups');
    checks.push('gift transfer dedupe across notification/message/reliable-event arrival orders, truthful artwork/price, 320/390px light/dark gift screenshots and safe fallback');
    await gifts.close();

    const replying = await makePage(browser, errors);
    const unseen = { id: id(71), name: 'Nisha Kapoor' }, unseenAvatar = 'https://reply-avatar.fixture.test/unseen.svg?key=x&token=y';
    await replying.route('https://reply-avatar.fixture.test/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#cbd5e1"/><circle cx="20" cy="15" r="8" fill="#64748b"/><path d="M5 40v-7a15 15 0 0 1 30 0v7" fill="#64748b"/></svg>' }));
    assert.equal(await replying.evaluate(peer => !!g(peer) || Chats.rows.some(row => row.user.id === peer), unseen.id), false, 'The reply identity fixture was never loaded through Home or chats');
    const unseenMessage = await incoming(replying, 330, unseen, { text: 'Are you around for a chat?', avatarUrl: unseenAvatar });
    assert.equal(await banner(replying).locator('.zc-banner-name').innerText(), unseen.name, 'An unseen sender uses the event real name');
    await banner(replying).locator('.zc-banner-avatar img').waitFor();
    assert.equal(await banner(replying).locator('.zc-banner-avatar img').evaluate(node => node.src), unseenAvatar, 'An unseen sender uses the event profile photo');
    assert.equal(await reply(replying).getAttribute('aria-label'), 'Reply to ' + unseen.name);
    assert.equal((await requests(replying, 'chat.read')).length, 0);
    const sendsBeforeReply = (await requests(replying, 'chat.send')).length;
    await reply(replying).click();
    await replying.locator('#ti').waitFor();
    assert.equal(await replying.evaluate(() => S.h), unseen.id, 'The reply icon opens its exact sender');
    await replying.waitForFunction(() => document.activeElement?.id === 'ti');
    assert.equal(await replying.locator('#ti').inputValue(), '', 'First-time reply starts with an empty existing composer');
    assert.equal((await requests(replying, 'chat.read')).length, 0, 'Opening the loading thread has not marked an unseen message read');
    assert.equal((await requests(replying, 'chat.send')).length, sendsBeforeReply, 'Reply never sends a message automatically');
    await replying.waitForFunction(peer => __sent.some(request => request.type === 'chat.open' && request.data.with === peer), unseen.id);
    await receive(replying, 'data.thread', { with: unseen.id, canSend: true, messages: [{ ...unseenMessage, mine: false, status: 'sent' }] });
    await settle(replying);
    assert.equal(await replying.locator('#ti').evaluate(node => node === document.activeElement), true, 'Reply focus survives history arriving');
    assert.match(await replying.locator('.zc-thread-title').innerText(), /Nisha Kapoor/, 'The loaded thread retains the real unseen sender name');
    assert.equal(await replying.locator('.zc-thread-person .zc-avatar img').evaluate(node => node.src), unseenAvatar, 'The opened thread retains the event profile photo');
    assert.equal(await replying.locator('.zc-thread-presence.online').count(), 0, 'A message never fabricates online presence for an unseen sender');
    assert.doesNotMatch(await replying.locator('#zc-thread-status').innerText(), /online|offline/i, 'Unknown presence stays unspecified until the server supplies it');
    assert.equal(await replying.evaluate(() => Chats.reply), null, 'The reply icon does not silently quote the notification');
    await replying.waitForFunction(messageId => __sent.some(request => request.type === 'chat.read' && request.data.messageIds.includes(messageId)), unseenMessage.id);

    const draft = 'Keep my draft\nwith <words> & punctuation';
    await replying.locator('#ti').fill(draft); await replying.evaluate(() => go('settings'));
    await incoming(replying, 331, unseen, { text: 'Another message while you are away.', avatarUrl: unseenAvatar });
    await reply(replying).focus(); await replying.keyboard.press('Enter');
    await replying.waitForFunction(() => document.activeElement?.id === 'ti');
    assert.equal(await replying.locator('#ti').inputValue(), draft, 'Keyboard reply preserves the saved per-peer multiline draft');
    await receive(replying, 'data.thread', { with: unseen.id, canSend: true, messages: [{ ...unseenMessage, mine: false, status: 'read' }] }); await settle(replying);
    assert.equal(await replying.locator('#ti').inputValue(), draft, 'History loading never replaces the existing draft');
    assert.equal(await replying.locator('#ti').evaluate(node => node === document.activeElement), true, 'Loaded draft stays focused for a reply');
    assert.equal((await requests(replying, 'chat.send')).length, sendsBeforeReply, 'Replying with a saved draft still requires explicit Send');
    assert.equal(await replying.evaluate(() => Chats.reply), null);
    checks.push('unseen real name/photo without invented presence, reply icon/loading focus, preserved multiline draft and no quoted reply or automatic send');
    await replying.close();

    const lifecycle = await makePage(browser, errors);
    await incoming(lifecycle, 400); await incoming(lifecycle, 401, hosts[1]);
    await receive(lifecycle, 'app.background'); await absent(lifecycle, 'Backgrounding clears the visible banner');
    await incoming(lifecycle, 402, hosts[2]); await receive(lifecycle, 'app.foreground');
    await absent(lifecycle, 'Returning foreground does not replay background or queued notifications');
    await incoming(lifecycle, 409);
    await lifecycle.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await absent(lifecycle, 'A hidden document clears the visible banner');
    await incoming(lifecycle, 410);
    await lifecycle.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
    await absent(lifecycle, 'Hidden-document messages do not reappear when the document becomes visible');
    await incoming(lifecycle, 403); await receive(lifecycle, 'session.none'); await absent(lifecycle, 'Session removal clears the banner and queue');
    await incoming(lifecycle, 404); await absent(lifecycle, 'Unauthenticated events cannot show a banner');
    await receive(lifecycle, 'session', member); await lifecycle.evaluate(() => go('home'));
    await incoming(lifecycle, 405); await receive(lifecycle, 'session.expired', { message: 'Fixture expiry' }); await absent(lifecycle, 'Session expiry clears the banner');
    await receive(lifecycle, 'session', member); await lifecycle.evaluate(() => go('home'));
    await incoming(lifecycle, 406); await incoming(lifecycle, 407, hosts[1]);
    await receive(lifecycle, 'session', { ...member, user: { ...member.user, id: id(2), name: 'Other member' } });
    await absent(lifecycle, 'Switching authenticated account clears previous-account messages');
    await receive(lifecycle, 'session', { ...member, user: { ...member.user, role: 'host', serverRole: 'host', hostStatus: 'approved' } });
    await lifecycle.evaluate(() => go('home'));
    await incoming(lifecycle, 408, { id: id(70), name: 'Ishan Mehta' });
    assert.equal(await banner(lifecycle).isVisible(), true, 'Approved hosts receive human messages from members');
    assert.equal(await banner(lifecycle).locator('.zc-banner-name').textContent(), 'Ishan Mehta');
    await dismissCurrent(lifecycle);
    await receive(lifecycle, 'session', member); await lifecycle.evaluate(() => go('home'));
    await incoming(lifecycle, 411); await incoming(lifecycle, 412, hosts[1]);
    await lifecycle.evaluate(() => logout()); await absent(lifecycle, 'Logging out clears active and queued banners');
    await incoming(lifecycle, 413); await absent(lifecycle, 'Messages arriving after logout stay hidden');
    assert.equal(await lifecycle.evaluate(() => __mediaRequests), 0);
    checks.push('background/hidden document, logout, session removal/expiry, account switch and member/host account delivery');
    await lifecycle.close();

    const guards = await makePage(browser, errors);
    const callStates = ['dial', 'dialback', 'ring', 'incoming', 'call', 'hcall', 'voice'];
    let guardId = 500;
    for (const view of callStates) {
      await guards.evaluate(value => { S.v = value; }, view);
      await incoming(guards, guardId++, hosts[0], { automated: true }); await absent(guards, view + ' suppresses automated banners');
      await guards.evaluate(() => { S.v = 'home'; });
    }
    for (const flag of ['connecting', 'memberRing', 'inc', 'queuedInc', 'bgCall']) {
      await guards.evaluate(key => { S[key] = {}; }, flag);
      await incoming(guards, guardId++); await absent(guards, flag + ' suppresses automated banners');
      await guards.evaluate(key => { S[key] = null; }, flag);
    }
    for (const flag of ['preparingCall', 'verification', 'transition']) {
      await guards.evaluate(value => { if (value === 'preparingCall') Home.preparingCall = true; else if (value === 'verification') ZVerify.state = 'ringing'; else Room.transition = 'banner-fixture-call'; }, flag);
      await incoming(guards, guardId++); await absent(guards, flag + ' suppresses automated banners');
      await guards.evaluate(value => { if (value === 'preparingCall') Home.preparingCall = false; else if (value === 'verification') ZVerify.state = ''; else Room.transition = null; }, flag);
    }
    await incoming(guards, 550, hosts[0], { inCall: true }); await absent(guards, 'Call-scoped messages never create a top banner');
    await incoming(guards, 557, hosts[0], { kind: 'gift', text: '', giftCallId: 'fixture-call', gift: { name: 'Rose' } }); await absent(guards, 'Call-scoped gifts never create a top banner');
    await incoming(guards, 551, hosts[0], { createdAt: new Date(Date.now() - 125000).toISOString() }); await absent(guards, 'Stale events older than120seconds never resurface');
    await incoming(guards, 552, hosts[0], { id: 'malformed' }); await absent(guards, 'Invalid message IDs cannot enter dedupe or navigation');
    await incoming(guards, 553, hosts[0], { from: 'not-a-host-id' }); await absent(guards, 'Invalid host IDs cannot enter navigation');
    await incoming(guards, 554, hosts[0], { createdAt: 'not-a-date' }); await absent(guards, 'Invalid timestamps cannot bypass expiry');
    await incoming(guards, 555); assert.equal(await banner(guards).isVisible(), true, 'Normal delivery resumes after all call guards clear');
    await guards.evaluate(() => { S.bgCall = {}; ZimiChatBanner.sync(); }); await absent(guards, 'Entering a backgrounded call clears an already visible banner');
    await incoming(guards, 556, hosts[1]); await absent(guards, 'Human messages also stay suppressed during a backgrounded call');
    await guards.evaluate(() => { S.bgCall = null; ZimiChatBanner.sync(); });
    await receive(guards, 'chat.message', { id: id(500), from: hosts[0].id, name: hosts[0].name, text: 'Suppressed call replay', automated: true, createdAt: new Date().toISOString() });
    await absent(guards, 'Suppressed message IDs stay deduped after a call ends');
    checks.push('ringing/connecting/active/backgrounded/verification/transition call guards, stale/invalid events and suppressed replay');
    await guards.close();

    const timed = await makePage(browser, errors, { clock: true });
    await incoming(timed, 600); await timed.clock.runFor(5800);
    assert.equal(await banner(timed).isVisible(), true, 'A fresh banner remains available before its6second deadline');
    await timed.clock.runFor(300); await absent(timed, 'A fresh banner expires after6seconds without input');
    await incoming(timed, 601); await timed.clock.runFor(5000);
    await incoming(timed, 602, hosts[0], { text: 'A later message from the same host' });
    await timed.clock.runFor(5000);
    await incoming(timed, 603, hosts[0], { text: 'A third message cannot extend residence forever' });
    await timed.clock.runFor(2100); await absent(timed, 'Coalescing never extends one host beyond12seconds of active residence');
    await incoming(timed, 604); await incoming(timed, 605, hosts[1]);
    await timed.clock.fastForward(61000); await absent(timed, 'A stalled clock does not replay queued messages after their60second expiry');
    await incoming(timed, 606); await timed.clock.runFor(3000);
    await open(timed).focus(); await timed.clock.runFor(6500);
    assert.equal(await banner(timed).isVisible(), true, 'Keyboard focus pauses expiry long enough to read or choose an action');
    await open(timed).evaluate(node => node.blur()); await timed.clock.runFor(3100); await absent(timed, 'Leaving keyboard focus resumes the remaining expiry time');
    checks.push('6second dismissal,12second coalescing bound,60second queued expiry and focused reading pause');
    await timed.close();

    assert.deepEqual(errors, [], 'Banner interactions have no uncaught browser exceptions');
    console.log('PASS chat banners: ' + checks.join('; '));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
