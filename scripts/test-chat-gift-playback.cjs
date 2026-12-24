/* Confirmed chat-gift playback against the production WebView bundle. All
   receipts are native-edge fixtures; no accounts, gifts or payments are sent. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {playOnceBytes}=require('./gift-animation-fixtures.cjs');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'artifacts', 'chat-gift-playback');
const artPath = process.env.CHAT_GIFT_ART_PATH || (fs.existsSync(path.resolve(root, '..', 'Gifts', 'Rose_buqa.webp')) ? path.resolve(root, '..', 'Gifts', 'Rose_buqa.webp') : path.join(out, 'rose-original.webp'));
const actualArt = fs.existsSync(artPath) ? fs.readFileSync(artPath) : null;
const actualArtHash = actualArt ? createHash('sha256').update(playOnceBytes(actualArt)).digest('hex') : null;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=', 'base64');
const id = value => Number(value).toString(16).padStart(24, '0');
const at = value => new Date(Date.now() - 60000 + value * 100).toISOString();
const member = { user: { id: id(1), name: 'Gift playback member', role: 'sender', serverRole: 'user', hostStatus: 'none', isVerifiedHost: false, isPhoneVerified: true }, verification: 'none', requiresOnboarding: false };
const host = { id: id(2), name: 'Gift playback host', role: 'host', serverRole: 'host', hostStatus: 'approved', verified: true, online: true, availableForCall: true };
const hostAccount = { user: { id: id(2), name: 'Gift playback host', role: 'host', serverRole: 'host', hostStatus: 'approved', isVerifiedHost: true, isPhoneVerified: true }, verification: 'verified', requiresOnboarding: false };
const fan = { id: id(1), name: member.user.name, role: 'sender', serverRole: 'user', online: true, verified: false };
const otherHost = { ...host, id: id(3), name: 'Another host' };
const artUrl = 'https://media.fixture.test/original-rose.webp';
const shapeArtwork = new Map([
  ['portrait', [300, 900]], ['landscape', [1200, 450]], ['square', [800, 800]],
].map(([name, [width, height]]) => [`https://media.fixture.test/${name}.svg`, {
  width, height, body: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect x="2" y="2" width="${width - 4}" height="${height - 4}" fill="#ef078533" stroke="#ef0785" stroke-width="4"/><path d="M0 0L${width} ${height}M${width} 0L0 ${height}" stroke="#42a5f5" stroke-width="3"/></svg>`),
}]));
const gift = { id: id(100), name: 'Original Rose', emoji: '🌹', mediaUrl: artUrl, coins: 37, durationMs: 700 };
const receive = (page, type, data = {}) => page.evaluate(message => Native.receive(message), { type, data });
const stage = page => page.locator('#zc-gift-playback');
const receipt = (n, transfer = n, options = {}) => ({
  id: id(1000 + n), sequence: 100 + n, mine: true, text: '', status: 'sent', kind: 'gift', createdAt: at(n),
  gift: { giftId: gift.id, transferId: id(2000 + transfer), name: gift.name, emoji: gift.emoji, mediaUrl: artUrl, coins: gift.coins, quantity: 1, durationMs: 700 }, ...options,
});
const ack = message => ({ to: host.id, gift: message.gift.giftId, id: message.gift.transferId, coins: message.gift.coins, idempotencyKey: `fixture-${message.id}`, message });
const incoming = (message, peer = host) => ({ ...message, mine: false, from: peer.id, name: peer.name });
const history = Array.from({ length: 32 }, (_, index) => ({ id: id(500 + index), sequence: index + 1, mine: index % 2 === 0, text: `Conversation ${index + 1}. Keep this message readable while people exchange gifts.`, createdAt: at(index) }));

async function makePage(browser, errors, messages = history, account = member, peer = host) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  page._giftFetches = [];
  await page.route(/^https?:\/\//, route => {
    if (!route.request().url().startsWith('https://media.fixture.test/')) return route.abort();
    if (route.request().resourceType() === 'fetch') page._giftFetches.push(route.request().url());
    const source=new URL(route.request().url());source.searchParams.delete('binzoGiftCache');
    const shape=shapeArtwork.get(source.href);
    if(shape)return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:shape.body});
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: actualArt ? 'image/webp' : 'image/png', body: actualArt || png });
  });
  await page.addInitScript(() => { window.__sent = []; window.ReactNativeWebView = { postMessage: raw => __sent.push(JSON.parse(raw)) }; });
  await page.goto(pathToFileURL(path.join(root, 'assets', 'aurora.html')).href);
  await receive(page, 'session', account);
  await receive(page, 'wallet.balance', { coins: 5000 });
  await receive(page, 'data.home', { hosts: [host, otherHost], stage: [], featured: null, total: 2, page: 1 });
  await receive(page, 'data.chats', { chats: [{ id: id(900), user: peer, last: 'A real conversation', lastAt: at(32), unread: 0, canSend: true }], total: 1, page: 1, unreadCount: 0, unreadConversations: 0 });
  await page.evaluate(peer => zcOpen(peer), peer.id);
  await receive(page, 'data.thread', { with: peer.id, canSend: true, messages });
  await receive(page, 'data.catalog', { gifts: [gift], packs: [], paymentsAvailable: false });
  await page.locator('#ti').waitFor();
  return page;
}

async function expectFullStage(page) {
  const geometry=await stage(page).evaluate(node=>{
    const rect=element=>{const box=element.getBoundingClientRect();return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,width:box.width,height:box.height}};
    const image=node.querySelector('img'),viewport=window.visualViewport,app=rect(document.querySelector('.app')),style=getComputedStyle(image),stageStyle=getComputedStyle(node);
    return {stage:rect(node),app,image:rect(image),padding:{left:parseFloat(stageStyle.paddingLeft),right:parseFloat(stageStyle.paddingRight)},viewport:{left:viewport?.offsetLeft||0,top:viewport?.offsetTop||0,width:viewport?.width||innerWidth,height:viewport?.height||innerHeight},natural:{width:image.naturalWidth,height:image.naturalHeight},fit:style.objectFit,position:style.objectPosition,transform:style.transform,clip:style.clipPath,overflow:getComputedStyle(node).overflow};
  });
  const expected={left:Math.max(geometry.app.left,geometry.viewport.left),top:Math.max(geometry.app.top,geometry.viewport.top),right:Math.min(geometry.app.right,geometry.viewport.left+geometry.viewport.width),bottom:Math.min(geometry.app.bottom,geometry.viewport.top+geometry.viewport.height)};
  for(const edge of ['left','top','right','bottom']){
    assert.ok(Math.abs(geometry.stage[edge]-expected[edge])<1,`Playback fills the visible app ${edge} edge`);
    const inset=edge==='left'?geometry.padding.left:edge==='right'?-geometry.padding.right:0;
    assert.ok(Math.abs(geometry.image[edge]-geometry.stage[edge]-inset)<1,`Original artwork respects the preview ${edge} spacing`);
  }
  assert.equal(geometry.padding.left,0,'Gift playback has no added left padding');
  assert.equal(geometry.padding.right,0,'Gift playback has no added right padding');
  assert.equal(geometry.fit,'contain','Portrait, landscape and square gifts keep the entire source frame');
  assert.equal(geometry.position,'50% 50%','Letterboxed artwork stays centered');
  assert.equal(geometry.transform,'none','Artwork has no zoom or translation that could cut off its sides');
  assert.equal(geometry.clip,'none');assert.equal(geometry.overflow,'visible','The playback portal adds no clipping box');
  assert.ok(geometry.natural.width>0&&geometry.natural.height>0);
  const scale=Math.min(geometry.image.width/geometry.natural.width,geometry.image.height/geometry.natural.height);
  const rendered={width:geometry.natural.width*scale,height:geometry.natural.height*scale};
  assert.ok(rendered.width<=geometry.image.width+1&&rendered.height<=geometry.image.height+1,'The complete original frame fits inside the preview');
  assert.ok(Math.abs(rendered.width-geometry.image.width)<1||Math.abs(rendered.height-geometry.image.height)<1,'Artwork expands to the available width or height');
  return {...geometry,rendered};
}
async function expectPlaying(page, transfer, mediaUrl=artUrl) {
  await stage(page).waitFor({ state: 'visible' });
  await page.waitForFunction(transfer => document.querySelector('#zc-gift-playback img')?.dataset.transferId === transfer && document.querySelector('#zc-gift-playback')?.dataset.state === 'playing', id(2000 + transfer));
  assert.equal(await page.locator('#zc-gift-playback:visible').count(), 1, 'Only one center animation plays at a time');
  assert.equal(await stage(page).locator('img').getAttribute('data-media-url'), mediaUrl, 'Center playback uses the original server media');
  const source=await stage(page).locator('img').getAttribute('src');
  if(!source.startsWith('blob:')){
    const original=new URL(mediaUrl);if(!original.search)original.searchParams.set('binzoGiftCache','2');
    const network=new URL(source);assert.match(network.hash,/^#binzoGiftPlayback=/,'Cold playback identity is a fragment');network.hash='';original.hash='';
    assert.equal(network.href,original.href,'Cold playback streams the exact original through its stable HTTP cache URL');
  }
  await expectFullStage(page);
  assert.equal(await stage(page).getAttribute('aria-hidden'), 'true');
}
async function expectIdle(page, label) {
  await stage(page).waitFor({ state: 'hidden' });
  assert.equal(await stage(page).isVisible(), false, label);
}
async function keepComposer(page) {
  await page.locator('#ti').fill('Keep typing this real conversation draft');
  return page.evaluate(() => {
    const input = document.getElementById('ti'), frame = document.getElementById('tf');
    input.focus(); input.setSelectionRange(5, 12); frame.scrollTop = 260;
    const top = frame.getBoundingClientRect().top;
    const anchor = [...frame.querySelectorAll('.zc-msg')].find(node => node.getBoundingClientRect().bottom > top);
    return { value: input.value, start: input.selectionStart, end: input.selectionEnd, anchor: anchor?.id, offset: anchor?.getBoundingClientRect().top };
  });
}
async function assertComposer(page, before) {
  const current = await page.evaluate(anchor => ({ value: ti.value, start: ti.selectionStart, end: ti.selectionEnd, focused: document.activeElement === ti, offset: document.getElementById(anchor)?.getBoundingClientRect().top }), before.anchor);
  assert.equal(current.value, before.value, 'Gift playback preserves the draft');
  assert.equal(current.focused, true, 'Gift playback never steals composer focus');
  assert.deepEqual([current.start, current.end], [before.start, before.end], 'Gift playback preserves the selection');
  assert.ok(Math.abs(current.offset - before.offset) < 2, 'Gift playback and the receipt preserve the visible history anchor');
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [], checks = [], geometryChecks=[];
  try {
    const old = {...receipt(1),clientId:'historical-other-device-request'};
    const page = await makePage(browser, errors, [...history, old]);
    assert.equal(await stage(page).isVisible(), false, 'Loading gift history never starts center playback');
    await receive(page, 'chat.updated', { with: host.id, message: old });
    assert.equal(await stage(page).isVisible(), false, 'A historical/other-device clientId echo never replays without a local pending send');
    await receive(page, 'operation.error', { action: 'gift.send', to: host.id, gift: gift.id, idempotencyKey: 'failed', status: 402, code: 'INSUFFICIENT_COINS', message: 'Fixture send failed' });
    assert.equal(await stage(page).isVisible(), false, 'Failed gift sends never play');
    await page.getByRole('dialog',{name:'Recharge to continue',exact:true}).getByRole('button',{name:'Not now',exact:true}).click();
    checks.push('history and failures do not play');

    const before = await keepComposer(page), sent = receipt(2);
    // The sender socket echo may beat the HTTP send acknowledgement.
    await receive(page, 'chat.updated', { with: host.id, message: sent });
    assert.equal(await stage(page).isVisible(), false, 'Sender socket echo only merges the persisted receipt');
    await receive(page, 'gift.sent', ack(sent));
    await expectPlaying(page, 2);
    const firstUrl = await stage(page).locator('img').getAttribute('src');
    const blobProof = await stage(page).locator('img').evaluate(async image => { const bytes=await (await fetch(image.src)).arrayBuffer(); const digest=await crypto.subtle.digest('SHA-256',bytes); return {bytes:bytes.byteLength,sha256:[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')}; });
    if(actualArt){assert.equal(blobProof.bytes,actualArt.length);assert.equal(blobProof.sha256,actualArtHash,'Fresh animation Blob preserves every original frame with only loop/timing metadata retimed');}
    await stage(page).locator('img').evaluate(image => { window.__playingImage = image; });
    await receive(page, 'gift.sent', ack(sent));
    await receive(page, 'chat.updated', { with: host.id, message: sent });
    assert.equal(await stage(page).locator('img').evaluate(image => image === window.__playingImage), true, 'Echo and acknowledgment share one playback node');
    await assertComposer(page, before);
    const effects = await stage(page).evaluate(node => {
      const style = element => { const s = getComputedStyle(element); return { background: s.backgroundImage, color: s.backgroundColor, border: s.borderTopWidth, shadow: s.boxShadow, filter: s.filter, pointer: s.pointerEvents, animation: s.animationName }; };
      return { stage: style(node), image: style(node.querySelector('img')), children: node.querySelectorAll('*').length };
    });
    assert.equal(effects.stage.color, 'rgba(0, 0, 0, 0.22)', 'Only the screen behind the gift is dimmed');
    assert.equal(effects.image.color, 'rgba(0, 0, 0, 0)', 'Gift artwork keeps its transparent background');
    for (const effect of [effects.stage, effects.image]) {
      assert.equal(effect.background, 'none');
      assert.equal(effect.border, '0px'); assert.equal(effect.shadow, 'none'); assert.equal(effect.filter, 'none'); assert.equal(effect.pointer, 'none');
    }
    assert.equal(await page.evaluate(() => { const r = ti.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === ti; }), true, 'Large gift artwork cannot intercept composer touches');
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => r());
      assert.equal(await stage(page).locator('img').evaluate(image => image === window.__playingImage), true, 'Resize and ordinary redraw do not restart the animation image');
    }
    await expectIdle(page, 'A confirmed gift ends after its supplied duration');
    if(firstUrl.startsWith('blob:'))assert.equal(await page.evaluate(async url=>{try{await fetch(url);return true}catch{return false}},firstUrl),false,'Finished playback revokes its Blob URL');
    else assert.equal(await stage(page).count(),0,'The completed cold network image is removed');
    await receive(page, 'gift.sent', ack(sent));
    await receive(page, 'chat.updated', { with: host.id, message: sent });
    assert.equal(await stage(page).isVisible(), false, 'Late duplicate events do not replay an expired transfer');
    assert.equal(await page.locator(`#zc-m-${sent.id} .zc-gift-card`).count(), 1, 'Center playback leaves one persisted sender receipt');
    checks.push('echo/ack dedupe', 'draft focus selection anchor', 'no artwork decorations or pointer interception', 'stable node across redraw and resize');

    const first = receipt(3), second = receipt(4),fetchesBeforeQueue=page._giftFetches.length;
    await receive(page, 'gift.sent', ack(first)); await expectPlaying(page, 3);
    const queueFirstUrl=await stage(page).locator('img').getAttribute('src');
    await receive(page, 'gift.sent', ack(second)); await receive(page, 'gift.sent', ack(first));
    assert.equal(await stage(page).locator('img').getAttribute('data-transfer-id'), first.gift.transferId, 'A second transfer queues behind the currently playing one');
    await expectPlaying(page, 4);
    const queueSecondUrl=await stage(page).locator('img').getAttribute('src');
    assert.notEqual(queueFirstUrl,queueSecondUrl,'Distinct gifts restart the original animation with fresh Blob URLs');
    assert.equal(page._giftFetches.length,fetchesBeforeQueue,'Queued plays reuse the completed original-byte cache without another fetch');
    await expectIdle(page, 'The playback queue drains after both distinct gifts');
    checks.push('ordered distinct-transfer queue');

    // An animation's duration belongs to playable artwork, not network latency.
    let releaseSlow,signalSlow;
    const slowReleased=new Promise(resolve=>{releaseSlow=resolve}),slowRequested=new Promise(resolve=>{signalSlow=resolve});
    const slowUrl='https://media.fixture.test/delayed-artwork.svg';
    await page.route(slowUrl+'*',async route=>{
      if(route.request().resourceType()==='image'){signalSlow();await slowReleased}
      await route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:shapeArtwork.values().next().value.body});
    });
    const delayed=receipt(14);delayed.gift.mediaUrl=slowUrl;delayed.gift.durationMs=500;
    await receive(page,'gift.sent',ack(delayed));await slowRequested;
    await stage(page).waitFor({state:'attached'});
    assert.equal(await stage(page).isVisible(),false,'A cold remote original does not show a fullscreen loading surface');
    assert.equal(await stage(page).getAttribute('data-started-at'),null,'Preparation does not spend motion time before load');
    await page.waitForTimeout(650);
    assert.equal(await stage(page).getAttribute('data-state'),'loading','The slow asset retains its pending transfer instead of timing out its display');
    releaseSlow();await expectPlaying(page,14,slowUrl);
    const delayedStart=Number(await stage(page).getAttribute('data-started-at'));
    await expectIdle(page,'The slow gift plays its full supplied duration after loading');
    assert.ok(Date.now()-delayedStart>=450,'Loading time is excluded from the display duration');
    checks.push('post-load display duration');

    // Opening a picker during loading must not use up an invisible animation.
    let releaseSheetArt,signalSheetArt;
    const sheetArtReleased=new Promise(resolve=>{releaseSheetArt=resolve}),sheetArtRequested=new Promise(resolve=>{signalSheetArt=resolve});
    const sheetArtUrl='https://media.fixture.test/sheet-delayed-artwork.svg';
    await page.route(sheetArtUrl+'*',async route=>{
      if(route.request().resourceType()==='image'){signalSheetArt();await sheetArtReleased}
      await route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:shapeArtwork.values().next().value.body});
    });
    const sheetDelayed=receipt(15);sheetDelayed.gift.mediaUrl=sheetArtUrl;sheetDelayed.gift.durationMs=500;
    await receive(page,'gift.sent',ack(sheetDelayed));await sheetArtRequested;
    await page.evaluate(()=>homeGifts(S.h));
    const giftSheet=page.getByRole('dialog',{name:'Send a gift',exact:true});await giftSheet.waitFor();
    releaseSheetArt();
    await page.waitForFunction(()=>{const image=document.querySelector('#zc-gift-playback img');return image?.complete&&image.naturalWidth>0});
    await page.waitForTimeout(650);
    assert.equal(await stage(page).getAttribute('data-state'),'loading','Ready artwork waits behind the sheet instead of starting its display clock');
    assert.equal(await stage(page).getAttribute('data-started-at'),null);
    await giftSheet.getByRole('button',{name:'Close gifts',exact:true}).click();
    await expectPlaying(page,15,sheetArtUrl);
    const sheetDelayedStart=Number(await stage(page).getAttribute('data-started-at'));
    await expectIdle(page,'Closing the sheet plays the waiting gift for its full duration');
    assert.ok(Date.now()-sheetDelayedStart>=450,'Time hidden behind the sheet does not consume playback');
    checks.push('loading interrupted by sheet waits before playback');

    // Recharge closes its native dialog without redrawing the conversation.
    // Queued gifts must resume from that DOM-only dismissal as well.
    await receive(page,'operation.error',{action:'gift.send',code:'INSUFFICIENT_COINS',status:402,message:'Fixture requires recharge'});
    const recharge=page.getByRole('dialog',{name:'Recharge to continue',exact:true});await recharge.waitFor();
    await receive(page,'gift.sent',ack(receipt(16)));
    assert.equal(await stage(page).isVisible(),false,'A gift waits behind the recharge dialog');
    await recharge.getByRole('button',{name:'Not now',exact:true}).click();
    await expectPlaying(page,16);
    await expectIdle(page,'A queued gift starts automatically after DOM-only dialog dismissal');
    checks.push('DOM-only recharge dismissal resumes queued playback');

    const receiver = await makePage(browser, errors, history, hostAccount, fan);
    const incomingGift = receipt(5, 5, { mine: false });
    await receive(receiver, 'chat.message', incoming(incomingGift, fan)); await expectPlaying(receiver, 5);
    await receive(receiver, 'gift.received', { id: incomingGift.gift.transferId, from: fan.id, gift: gift.name, giftId: gift.id, giftName: gift.name, mediaUrl: artUrl, coins: gift.coins });
    await receive(receiver, 'chat.message', incoming(incomingGift, fan));
    await expectIdle(receiver, 'Incoming gift finishes once despite transport duplicates');
    assert.equal(await receiver.locator(`#zc-m-${incomingGift.id} .zc-gift-card`).count(), 1);
    const callReceipt=receipt(42,42,{mine:false});
    await receive(receiver,'chat.message',{...incoming(callReceipt,fan),giftCallId:'another-call'});
    await receive(receiver,'gift.received',{id:callReceipt.gift.transferId,callId:'another-call',scope:'call',from:fan.id,giftName:gift.name,mediaUrl:artUrl,coins:gift.coins});
    assert.equal(await stage(receiver).count(),0,'A call gift does not animate in another surface');
    assert.equal(await receiver.locator(`#zc-m-${callReceipt.id} .zc-gift-card`).count(),0,'A gift sent during a call stays out of the conversation history');
    checks.push('incoming canonical receipt plays once');

    // A real catalog gift may have only an emoji. The sender's existing
    // preview already handles that; hosts must see the committed fallback too.
    const emojiGift={id:id(101),name:'Fixture Emoji Gift',emoji:'\u{1f490}',mediaUrl:'',coins:0,durationMs:1000};
    await receive(receiver,'data.catalog',{gifts:[gift,emojiGift],packs:[],paymentsAvailable:false});
    const emojiMessage=receipt(43,43,{mine:false,gift:{giftId:emojiGift.id,transferId:id(2043),name:emojiGift.name,
      emoji:emojiGift.emoji,mediaUrl:'',coins:0,quantity:1}});
    const emojiReceipt={id:emojiMessage.gift.transferId,from:fan.id,giftId:emojiGift.id,giftName:emojiGift.name,
      emoji:emojiGift.emoji,mediaUrl:'',coins:0,scope:'chat'};
    const emojiBefore=await receiver.evaluate(()=>({balance:S.bal,sends:__sent.filter(message=>message.type==='gift.send').length}));
    const receiptsBeforeEmoji=await receiver.locator('.zc-gift-card').count();
    await receive(receiver,'gift.received',emojiReceipt);
    await stage(receiver).waitFor({state:'visible'});
    assert.equal(await stage(receiver).textContent(),emojiGift.emoji,'Host playback preserves the server emoji without inventing artwork');
    assert.equal(await stage(receiver).locator('img,video,canvas').count(),0,'An emoji-only gift does not load unsafe or fabricated artwork');
    assert.equal(await stage(receiver).getAttribute('data-provisional'),'false','Received fallback follows a committed gift');
    assert.equal(await receiver.locator('.zc-gift-card').count(),receiptsBeforeEmoji,'Visual receipt does not fabricate a chat bubble');
    await stage(receiver).evaluate(node=>{window.__emojiGiftNode=node});
    await receive(receiver,'chat.message',incoming(emojiMessage,fan));
    await receive(receiver,'gift.received',emojiReceipt);
    assert.equal(await stage(receiver).evaluate(node=>node===window.__emojiGiftNode),true,'Canonical message and reliable receipt share one emoji playback');
    assert.equal(await receiver.locator(`#zc-m-${emojiMessage.id} .zc-gift-card`).count(),1);
    assert.deepEqual(await receiver.evaluate(()=>({balance:S.bal,sends:__sent.filter(message=>message.type==='gift.send').length})),emojiBefore,
      'Receiving an emoji effect cannot spend coins or send another gift');
    await stage(receiver).waitFor({state:'hidden',timeout:1700});
    // The receipt omits duration: its forwarded giftId must resolve the catalog
    // duration (1000ms), not the shared player's 2400ms emoji default.
    await receive(receiver,'gift.received',emojiReceipt);
    assert.equal(await stage(receiver).count(),0,'A late emoji duplicate cannot restart its effect');
    await receive(receiver,'app.background');
    await receive(receiver,'gift.received',{...emojiReceipt,id:id(2044)});
    await receive(receiver,'app.foreground');
    await receive(receiver,'gift.received',{...emojiReceipt,id:id(2044)});
    assert.equal(await stage(receiver).count(),0,'Background emoji gifts stay consumed after foregrounding');
    await receive(receiver,'gift.received',{...emojiReceipt,id:id(2045),scope:'call',callId:'another-call'});
    assert.equal(await stage(receiver).count(),0,'Call-scoped emoji gifts never leak into private chat playback');
    checks.push('host emoji-only received fallback', 'emoji receipt/canonical dedupe and catalog timing', 'emoji lifecycle and call-scope suppression');

    await receive(page, 'gift.sent', ack(receipt(6))); await expectPlaying(page, 6);
    await receive(page, 'gift.sent', ack(receipt(7)));
    await page.evaluate(() => go('chats')); await expectIdle(page, 'Navigation cancels active playback and its queue');
    await page.evaluate(peer => zcOpen(peer), host.id);
    await receive(page, 'data.thread', { with: host.id, canSend: true, messages: [...history, receipt(6), receipt(7)] });
    assert.equal(await stage(page).isVisible(), false, 'Returning through history does not revive cancelled gifts');
    checks.push('navigation clears playback');

    await receive(receiver, 'chat.message', incoming(receipt(12, 12, { mine: false }), fan)); await expectPlaying(receiver,12);
    await receive(receiver, 'app.background'); await expectIdle(receiver,'Backgrounding clears the actively playing gift');
    await receive(receiver, 'chat.message', incoming(receipt(8, 8, { mine: false }), fan));
    assert.equal(await stage(receiver).isVisible(), false, 'Background arrivals do not start playback');
    await receive(receiver, 'app.foreground');
    assert.equal(await stage(receiver).isVisible(), false, 'Foregrounding does not replay gifts received while backgrounded');
    await receiver.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await receive(receiver, 'chat.message', incoming(receipt(9, 9, { mine: false }), fan));
    await receiver.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(await stage(receiver).isVisible(), false, 'Hidden-document arrivals stay consumed when visibility returns');
    await receive(page, 'gift.sent', { ...ack(receipt(10)), to: otherHost.id });
    assert.equal(await stage(page).isVisible(), false, 'A receipt for another thread never plays here');
    checks.push('background/hidden/wrong-thread suppression');
    await receiver.close();

    // Exercise the real Send action with its response deliberately withheld.
    // The provisional image is presentation only; acknowledgment must reuse it
    // while adding exactly one server-backed persisted receipt.
    const pendingPage=await makePage(browser,errors);
    const pendingGift={...gift,durationMs:5000};
    await pendingPage.evaluate(peer=>homeGifts(peer),host.id);
    await receive(pendingPage,'data.catalog',{gifts:[pendingGift],packs:[],paymentsAvailable:false});
    const pendingBalance=await pendingPage.evaluate(()=>S.bal);
    await pendingPage.evaluate(id=>{homeSelectGift(id);homeSendGift()},gift.id);
    const request=await pendingPage.evaluate(()=>__sent.filter(message=>message.type==='gift.send').at(-1)?.data);
    assert.ok(request?.idempotencyKey,'Sending uses the actual correlated native request');
    await pendingPage.waitForFunction(key=>{const node=document.getElementById('zc-gift-playback');return node?.dataset.state==='playing'&&node.dataset.transferId==='request:'+key},request.idempotencyKey);
    assert.equal(await stage(pendingPage).getAttribute('data-provisional'),'true');
    assert.equal(await pendingPage.evaluate(()=>S.bal),pendingBalance,'Pending presentation does not debit coins');
    assert.equal(await pendingPage.locator('.zc-gift-card').count(),0,'A local preview cannot fabricate a chat receipt');
    await stage(pendingPage).locator('img').evaluate(image=>{window.__pendingChatGift={image,url:image.src,at:document.getElementById('zc-gift-playback').dataset.startedAt}});
    await receive(pendingPage,'operation.error',{action:'gift.send',...request,status:503,code:'UNAVAILABLE',message:'Fixture confirmation is uncertain'});
    await pendingPage.evaluate(()=>homeRetryGift());
    assert.deepEqual(await pendingPage.evaluate(()=>__sent.filter(message=>message.type==='gift.send').at(-1)?.data),request,'An uncertain Send retains its idempotency identity');
    assert.equal(await stage(pendingPage).locator('img').evaluate(image=>image===__pendingChatGift.image&&image.src===__pendingChatGift.url),true,'Retrying does not replay pending artwork');
    const canonical=receipt(40);canonical.clientId=request.idempotencyKey;canonical.gift.durationMs=5000;
    const confirmed={...ack(canonical),idempotencyKey:request.idempotencyKey};
    await pendingPage.evaluate(()=>homeCloseGifts());
    await receive(pendingPage,'chat.updated',{with:host.id,message:canonical});await expectPlaying(pendingPage,40);
    assert.equal(await stage(pendingPage).getAttribute('data-provisional'),'false','An early sender socket clientId confirms the matching local preview before HTTP');
    assert.equal(await stage(pendingPage).locator('img').evaluate(image=>image===__pendingChatGift.image&&image.src===__pendingChatGift.url&&document.getElementById('zc-gift-playback').dataset.startedAt===__pendingChatGift.at),true,'Early socket confirmation retains the original image and clock');
    assert.equal(await pendingPage.locator('.zc-gift-card').count(),1,'The canonical sender socket adds its one real persisted receipt');
    assert.equal(await pendingPage.evaluate(()=>S.bal),pendingBalance,'An early gift receipt cannot fabricate a wallet debit');
    await receive(pendingPage,'gift.sent',confirmed);await expectPlaying(pendingPage,40);
    assert.equal(await stage(pendingPage).getAttribute('data-provisional'),'false');
    assert.equal(await stage(pendingPage).locator('img').evaluate(image=>image===__pendingChatGift.image&&image.src===__pendingChatGift.url&&document.getElementById('zc-gift-playback').dataset.startedAt===__pendingChatGift.at),true,'The server receipt promotes the same original image and playback clock');
    await receive(pendingPage,'gift.sent',confirmed);await receive(pendingPage,'chat.updated',{with:host.id,message:canonical});
    assert.equal(await pendingPage.locator('.zc-gift-card').count(),1,'Repeated acknowledgments and socket echoes leave one persisted receipt');
    await pendingPage.evaluate(()=>ZimiChatGifts.reset());
    await pendingPage.evaluate(peer=>homeGifts(peer),host.id);
    await receive(pendingPage,'data.catalog',{gifts:[pendingGift],packs:[],paymentsAvailable:false});
    await pendingPage.evaluate(id=>{homeSelectGift(id);homeSendGift()},gift.id);
    const rejected=await pendingPage.evaluate(()=>__sent.filter(message=>message.type==='gift.send').at(-1)?.data);
    await stage(pendingPage).waitFor({state:'visible'});
    await receive(pendingPage,'operation.error',{action:'gift.send',...rejected,status:400,code:'INVALID_GIFT',message:'Fixture gift is unavailable'});
    assert.equal(await stage(pendingPage).count(),0,'A definitive failure cancels its provisional presentation');
    assert.equal(await pendingPage.locator('.zc-gift-card').count(),1,'A rejected preview adds no receipt');
    await pendingPage.close();
    checks.push('instant pending Send, confirmed-only receipt, retry and acknowledgment preserve original image, terminal failure cancels preview');

    const signedPage=await makePage(browser,errors);
    const signedMotion='https://media.fixture.test/signed-original.svg?token=fixture&expires=9999999999';
    const signedCover='https://media.fixture.test/signed-cover.svg?width=360&version=poster';
    let releaseSigned,requestedSigned;
    const signedReleased=new Promise(resolve=>{releaseSigned=resolve}),signedRequested=new Promise(resolve=>{requestedSigned=resolve}),signedFetches=[];
    await signedPage.route(signedMotion,async route=>{signedFetches.push(route.request().url());if(route.request().resourceType()==='image'){requestedSigned();await signedReleased}await route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:shapeArtwork.get('https://media.fixture.test/square.svg').body})});
    await signedPage.route(signedCover,route=>route.fulfill({contentType:'image/svg+xml',body:shapeArtwork.get('https://media.fixture.test/portrait.svg').body}));
    assert.deepEqual(await signedPage.evaluate(({motion,cover})=>[giftMotionUrl('Signed original',motion),giftStillResource('Signed original',motion,cover)],{motion:signedMotion,cover:signedCover}),[signedMotion,signedCover],'Programmatic artwork helpers preserve both query parameters without HTML escaping');
    const signedReceipt=receipt(41);Object.assign(signedReceipt.gift,{mediaUrl:signedMotion,coverUrl:signedCover,durationMs:500});
    await receive(signedPage,'gift.sent',ack(signedReceipt));await signedRequested;
    assert.equal(await stage(signedPage).evaluate(node=>getComputedStyle(node).backgroundImage),'none','Cold playback does not enlarge its supplied cover into a fullscreen poster');
    assert.equal(await stage(signedPage).isVisible(),false,'Only listed artwork is visible while the signed original loads');
    assert.equal(await signedPage.locator(`#zc-m-${signedReceipt.id} .zc-gift-icon img`).getAttribute('src'),signedCover,'The persisted receipt decodes its HTML cover attribute to the same exact URL');
    assert.equal(await stage(signedPage).getAttribute('data-state'),'loading');
    releaseSigned();await expectPlaying(signedPage,41,signedMotion);
    assert.ok(signedFetches.length>=1&&signedFetches.every(url=>url===signedMotion),'The signed stream and completed cache fill preserve the exact supplied query');
    await expectIdle(signedPage,'The signed original completes normally');await signedPage.close();
    checks.push('signed original query parameters and exact supplied cover URL through loading, receipt and playback');

    const geometryPage=await makePage(browser,errors,history.slice(0,2));
    let transfer=20;
    for(const [media,shape] of shapeArtwork){
      await geometryPage.evaluate(()=>ZimiChatGifts.reset());
      const shaped=receipt(transfer);shaped.gift.mediaUrl=media;shaped.gift.durationMs=600000;
      await receive(geometryPage,'gift.sent',ack(shaped));await expectPlaying(geometryPage,transfer,media);
      await stage(geometryPage).locator('img').evaluate(image=>{window.__shapeImage=image});
      for(const viewport of [{width:320,height:844},{width:390,height:844},{width:844,height:390},{width:768,height:1024}]){
        await geometryPage.setViewportSize(viewport);await geometryPage.evaluate(()=>r());
        const geometry=await expectFullStage(geometryPage);
        assert.deepEqual(geometry.natural,{width:shape.width,height:shape.height},'The uploaded source aspect ratio is preserved');
        assert.equal(await stage(geometryPage).locator('img').evaluate(image=>image===window.__shapeImage),true,'Orientation changes preserve the running image');
        geometryChecks.push({media,viewport,...geometry});
      }
      transfer++;
    }
    await geometryPage.setViewportSize({width:390,height:844});
    await geometryPage.evaluate(()=>{
      window.__originalVisualViewport=window.visualViewport;
      Object.defineProperty(window,'visualViewport',{configurable:true,value:{offsetLeft:0,offsetTop:120,width:390,height:420}});
      window.dispatchEvent(new Event('resize'));
    });
    geometryChecks.push({keyboardViewport:true,...await expectFullStage(geometryPage)});
    await geometryPage.evaluate(()=>{
      Object.defineProperty(window,'visualViewport',{configurable:true,value:window.__originalVisualViewport});
      window.dispatchEvent(new Event('resize'));
    });
    await geometryPage.close();
    checks.push('full visible app portrait/landscape/square geometry at phone/landscape/tablet sizes','keyboard visual viewport intersection');

    // Capture the supplied transparent animation separately at its real duration.
    const visualPage = await makePage(browser,errors,history.slice(0,2));
    await visualPage.locator('#ti').fill('Keep chatting while the original gift plays');
    // Keep this logout case specifically on the warmed-Blob path so revocation
    // remains covered; the first page and streaming HTTP suite exercise cold IMG.
    await visualPage.evaluate(media=>ZimiGiftPlayback.preload(media),artUrl);
    const visual = receipt(11); visual.gift.durationMs = 6400;
    await receive(visualPage, 'gift.sent', ack(visual)); await expectPlaying(visualPage, 11);
    await stage(visualPage).locator('img').evaluate(image => image.decode());
    for (const dark of [false, true]) {
      await visualPage.evaluate(dark => ZimiThemes.setDark(dark), dark);
      await visualPage.setViewportSize({ width: 390, height: 844 });
      await visualPage.screenshot({ path: path.join(out, `original-rose-${dark ? 'dark' : 'light'}-390.png`) });
    }
    const visualUrl=await stage(visualPage).locator('img').getAttribute('src');
    assert.match(visualUrl,/^blob:/,'The logout scenario holds a real warmed playback Blob');
    await receive(visualPage, 'gift.sent', ack(receipt(13)));
    await receive(visualPage, 'session.none'); await expectIdle(visualPage, 'Logout cancels active artwork and queued timers');
    assert.equal(await visualPage.evaluate(async url=>{try{await fetch(url);return true}catch{return false}},visualUrl),false,'Logout revokes active playback Blob URL');
    checks.push('original Rose animation screenshot', 'logout clears playback');
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ actualArtwork: actualArt ? { path: artPath, bytes: actualArt.length } : null, checks, effects, blobProof, geometryChecks, originalMediaFetches:page._giftFetches.length, pageErrors: errors }, null, 2));
    console.log('PASS chat gift playback: full-screen uncropped portrait/landscape/square artwork, confirmed once, ordered queue, history/failure suppression, stable media node, typing/anchor preservation, navigation/logout/background cleanup, transparent original artwork.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
