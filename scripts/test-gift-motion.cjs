// Production gift receipts drive a finite visual effect without replaying on redraw.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const host = { id: '507f1f77bcf86cd799439017', name: 'Host', role: 'host', hostStatus: 'approved', isVerifiedHost: true };
const artwork = '<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960"><rect x="4" y="4" width="532" height="952" fill="#8752df55" stroke="#ffd900" stroke-width="8"/></svg>';
const transparentArtwork = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="240"><circle cx="60" cy="120" r="40" fill="#ea4baf"/></svg>';
const stage = page => page.locator('.zr-gift-celebration');
async function playing(page, transfer) {
  await page.waitForFunction(id => { const node=document.querySelector('.zr-gift-celebration');return node?.dataset.state==='playing'&&(!id||node.dataset.transferId===id); }, transfer);
}

// Uploaded expensive gifts used a more specific rule with negative margins.
// Exercise both call layouts and every artwork shape at actual screen bounds.
async function checkFullscreenGift(page, label) {
  await page.locator('.zr-gift-stage-art>img').evaluate(image => image.decode());
  const geometry = await page.locator('.zr-gift-stage-art').evaluate(art => {
    const room = document.querySelector('.zr-room'), overlay = art.parentElement, image = art.querySelector('img');
    const box = element => { const r=element.getBoundingClientRect(); return {left:r.left,top:r.top,width:r.width,height:r.height,right:r.right,bottom:r.bottom}; };
    const style = getComputedStyle(image), a = getComputedStyle(art);
    const source=box(room),v=visualViewport,r={left:Math.max(source.left,v?.offsetLeft||0),top:Math.max(source.top,v?.offsetTop||0),right:Math.min(source.right,(v?.offsetLeft||0)+(v?.width||innerWidth)),bottom:Math.min(source.bottom,(v?.offsetTop||0)+(v?.height||innerHeight))};
    const i = box(image), scale = Math.min(i.width/image.naturalWidth,i.height/image.naturalHeight);
    const width=image.naturalWidth*scale,height=image.naturalHeight*scale;
    const painted={left:i.left+(i.width-width)/2,top:i.top+(i.height-height)/2,right:i.left+(i.width+width)/2,bottom:i.top+(i.height+height)/2};
    const control=room.querySelector('.zr-hangup'),c=control.getBoundingClientRect();
    return {room:r,art:box(art),overlay:box(overlay),image:i,painted,fit:style.objectFit,position:style.objectPosition,margin:a.margin,transform:a.transform,pointer:getComputedStyle(overlay).pointerEvents,control:document.elementFromPoint(c.left+c.width/2,c.top+c.height/2)?.closest('button')===control,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  for (const layer of ['overlay','art','image']) for (const edge of ['left','top','right','bottom'])
    assert.ok(Math.abs(geometry[layer][edge]-geometry.room[edge])<1, `${label}: ${layer} fills the call ${edge}`);
  assert.equal(geometry.fit,'contain',`${label}: the complete animation fits without crop`);
  assert.equal(geometry.position,'50% 50%');
  assert.equal(geometry.margin,'0px',`${label}: expensive gifts have no leftover negative margins`);
  assert.equal(geometry.transform,'none');
  assert.equal(geometry.pointer,'none');
  assert.equal(geometry.control,true,`${label}: hang-up stays tappable under the animation`);
  assert.equal(geometry.overflow,false);
  assert.ok(geometry.painted.left>=geometry.room.left-1 && geometry.painted.right<=geometry.room.right+1 && geometry.painted.top>=geometry.room.top-1 && geometry.painted.bottom<=geometry.room.bottom+1,`${label}: all artwork edges stay visible`);
}

// Transparent exports keep their source alpha above the full-surface dimming
// backdrop. An opaque fixture cannot catch an added matte on the artwork.
async function checkTransparentGift(page, label) {
  await checkFullscreenGift(page, label);
  const rendered = await stage(page).evaluate(async overlay => {
    const art=overlay.querySelector('.zr-gift-stage-art'),image=art.querySelector('img');
    const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
    const context=canvas.getContext('2d');context.drawImage(image,0,0);
    const pixel=(x,y)=>Array.from(context.getImageData(x,y,1,1).data);
    return {source:await (await fetch(image.src)).text(),
      corners:[[0,0],[119,0],[0,239],[119,239]].map(([x,y])=>pixel(x,y)[3]),center:pixel(60,120),
      layers:[overlay,art,image].map(node=>{
        const s=getComputedStyle(node);
        return {background:s.backgroundColor,backgroundImage:s.backgroundImage,border:s.borderWidth,
          shadow:s.boxShadow,filter:s.filter,mask:s.maskImage,clip:s.clipPath,blend:s.mixBlendMode};
      })};
  });
  assert.equal(rendered.source,transparentArtwork,`${label}: playback preserves the supplied artwork bytes`);
  assert.deepEqual(rendered.corners,[0,0,0,0],`${label}: transparent canvas edges survive loading and playback`);
  assert.deepEqual(rendered.center,[234,75,175,255],`${label}: solid artwork retains its original color and alpha`);
  for(const [index,layer] of rendered.layers.entries())assert.deepEqual(layer,{background:index===0?'rgba(0, 0, 0, 0.22)':'rgba(0, 0, 0, 0)',backgroundImage:'none',border:'0px',shadow:'none',filter:'none',mask:'none',clip:'none',blend:'normal'},`${label}: only the screen backdrop dims; artwork has no matte, mask or color processing`);
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://**/*', route => route.request().url().startsWith('https://gift-motion.fixture.test/')?route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:artwork}):route.abort());
    await page.addInitScript(() => { window.__sent=[];window.ReactNativeWebView = { postMessage(raw) { __sent.push(JSON.parse(raw)); } }; });
    await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href + '?role=host');
    assert.deepEqual(await page.evaluate(()=>GIFT_STICKERS.map(sticker=>{
      const still=giftStillUrl(sticker.name);
      return {usesCover:still===sticker.cover,allocatedMotion:!!sticker.motionUrl};
    })),Array.from({length:3},()=>({usesCover:true,allocatedMotion:false})),'Bundled thumbnails use still covers without allocating animation resources');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.evaluate(()=>GIFT_STICKERS.every(sticker=>giftMotionUrl(sticker.name)===sticker.cover&&!sticker.motionUrl)),true,'Reduced motion uses bundled covers without decoding animation');
    assert.deepEqual(await page.evaluate(()=>{
      const uploaded='https://gift-motion.fixture.test/original.webp?version=1';
      return [giftStillUrl('Heart',uploaded),giftMotionUrl('Heart',uploaded)];
    }),['https://gift-motion.fixture.test/original.webp?version=1','https://gift-motion.fixture.test/original.webp?version=1'],'Uploaded artwork remains authoritative even when its name matches a bundled gift');
    await page.emulateMedia({reducedMotion:'no-preference'});
    const receive = (type, data) => page.evaluate(message => Native.receive(message), { type, data });
    await receive('session', { user: host, verification: 'verified', requiresOnboarding: false });
    await page.evaluate(() => {
      S.callId = 'gift-motion-call'; S.callRate = 0;
      S.caller = { id: 'caller', n: 'Imran', callId: S.callId, voice: false };
      go('hcall'); Home.mediaStatus = 'Connected'; r();
    });
    const gift = { id: 'receipt-1', callId: 'gift-motion-call', senderId: 'caller', senderName: 'Imran', giftName: 'Berry', emoji: '🍓', coins: 299, diamondUnits: 41000000, diamondScale: 1000000, mediaUrl:'https://gift-motion.fixture.test/berry.svg',durationMs:2400 };
    assert.equal(await page.locator('.zr-gift-celebration').count(), 0, 'No celebration before a real receipt');
    await receive('gift.received', gift);
    await playing(page,gift.id);
    await stage(page).locator('img').evaluate(image=>{window.__giftImage=image});
    const start = await page.evaluate(() => Room.giftMotion.at);
    assert.match(await page.locator('.zr-gift-alert').innerText(), /Imran[\s\S]*Berry[\s\S]*41 diamonds received/, 'Host gift earnings use the confirmed exact Diamond receipt');
    assert.doesNotMatch(await page.locator('.zr-gift-alert').innerText(), /299|coins/i, 'Member gift cost is never shown as host earnings');
    assert.equal(await page.locator('.zr-gift-celebration').locator('.zr-gift-halo,.zr-gift-wave,.zr-gift-sparks,.zr-gift-caption').count(),0,'The supplied animation has no added layers');
    assert.deepEqual(await page.locator('.zr-gift-stage-art').evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.backgroundImage,s.boxShadow,s.filter,s.animationName]}),['rgba(0, 0, 0, 0)','none','none','none','none'],'The file owns the animation and transparency');
    assert.equal(await page.evaluate(() => S.recvN), 1);
    await receive('gift.received', gift);
    assert.equal(await page.evaluate(() => S.recvN), 1, 'Duplicate receipts neither count nor replay');
    assert.equal(await page.evaluate(() => Room.giftMotion.at), start);
    await page.getByRole('button', { name: 'Open call chat', exact: true }).click();
    assert.equal(await page.evaluate(() => Room.giftMotion.at), start, 'Opening chat preserves the animation start');
    await page.evaluate(()=>r());
    assert.equal(await stage(page).locator('img').evaluate(image=>image===window.__giftImage),true,'Opening chat and redrawing preserve the running animation image');
    assert.equal(await stage(page).evaluate(node=>!document.getElementById('screen').contains(node)),true,'The playback portal lives outside the redrawable call screen');
    assert.equal(await page.locator('.zr-gift-celebration').evaluate(el => getComputedStyle(el).pointerEvents), 'none', 'Celebrations never block controls');
    const layoutReads=await page.evaluate(async()=>{
      const room=document.querySelector('.zr-room'),bounds=room.getBoundingClientRect;
      let reads=0;room.getBoundingClientRect=function(){reads++;return bounds.call(this)};
      try{
        // Model clock/billing text and live chat arriving in separate tasks.
        for(let i=0;i<20;i++){
          document.getElementById('ck').textContent='00:'+String(i).padStart(2,'0');
          const message=document.createElement('div');message.textContent='Call chat '+i;
          document.getElementById('rfeed').append(message);
          await new Promise(resolve=>setTimeout(resolve,0));
        }
        return reads;
      }finally{room.getBoundingClientRect=bounds}
    });
    assert.equal(layoutReads,0,'Clock and chat updates never force gift bounds layout during a video call');
    await page.evaluate(()=>{const dialog=document.createElement('dialog');dialog.id='gift-pacing-dialog';dialog.open=true;document.body.append(dialog)});
    await page.waitForFunction(()=>document.getElementById('zr-gift-playback')?.hidden);
    await page.evaluate(()=>document.getElementById('gift-pacing-dialog').remove());
    await page.waitForFunction(()=>document.getElementById('zr-gift-playback')?.hidden===false);
    assert.equal(await stage(page).locator('img').evaluate(image=>image===window.__giftImage),true,'Dialog removal resumes the same playing image');
    await page.waitForTimeout(300);
    fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
    await page.screenshot({ path: path.join(root, 'artifacts', 'host-gift-motion.png') });
    await page.waitForFunction(() => !Room.giftMotion, { timeout: 5000 });
    assert.equal(await page.locator('.zr-gift-celebration,.zr-gift-alert').count(), 0, 'Effect and banner expire together');
    await page.evaluate(() => r());
    assert.equal(await page.locator('.zr-gift-celebration').count(), 0, 'An expired gift does not return after redraw');
    await receive('gift.received', { ...gift, id: 'wrong-call', callId: 'old-call' });
    assert.equal(await page.locator('.zr-gift-celebration').count(), 0, 'A receipt from another call cannot animate here');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await receive('gift.received', { ...gift, id: 'receipt-2', diamondUnits: undefined, diamondScale: undefined, giftName: '<img src=x onerror=alert(1)>', mediaUrl: 'javascript:alert(1)' });
    await playing(page,'receipt-2');
    assert.equal(await page.locator('.zr-gift-stage-art img').count(), 0, 'Unsafe media falls back to the gift emoji');
    assert.equal(await page.locator('.zr-gift-alert strong img').count(), 0, 'Gift names are escaped');
    assert.match(await page.locator('.zr-gift-alert').innerText(), /confirmed diamonds in Wallet/, 'Older receipts defer to Wallet rather than converting Coins');
    assert.doesNotMatch(await page.locator('.zr-gift-alert').innerText(), /299|coins/i);
    const animations = await page.locator('.zr-gift-celebration').evaluate(el => [el, ...el.querySelectorAll('*')].map(node => getComputedStyle(node).animationName));
    assert.ok(animations.every(name => name === 'none'), 'Gift artwork has no additional CSS movement');
    await page.evaluate(() => go('home'));
    assert.deepEqual(await page.evaluate(() => [Room.giftMotion, Room.giftTimer, Room.gift]), [null, null, null], 'Leaving the call clears visual state and its timer');
    await page.evaluate(() => { S.callId = 'next-call'; go('hcall'); });
    assert.equal(await page.locator('.zr-gift-celebration').count(), 0, 'A subsequent call starts without the previous gift');
    await receive('gift.received', { ...gift, id: 'receipt-3', callId: 'next-call' });
    await receive('session.expired', {});
    assert.deepEqual(await page.evaluate(() => [Room.giftMotion, Room.giftTimer]), [null, null], 'Session expiry cancels a running celebration');

    await page.route('https://gift-layout.fixture.test/**', route => {
      const shape=new URL(route.request().url()).pathname.slice(1),[width,height]=({portrait:[540,960],landscape:[960,540],square:[640,640]})[shape];
      const body=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#8752df" fill-opacity=".35"/><path d="M8 8H${width-8}V${height-8}H8Z" fill="none" stroke="#ffd900" stroke-width="16"/><text x="50%" y="50%" text-anchor="middle" fill="white" font-size="48">Complete ${shape} gift</text></svg>`;
      return route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body});
    });
    await page.route('https://gift-transparent.fixture.test/**', route => route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:transparentArtwork}));
    let receipt=20;
    for(const view of ['hcall','call','voice']) {
      const user=view==='hcall'?host:{id:'gift-layout-member',name:'Member',role:'sender',serverRole:'user',hostStatus:'none',isVerifiedHost:false};
      await receive('session',{user,verification:view==='hcall'?'verified':'none',requiresOnboarding:false});
      await receive('data.home',{hosts:[{id:host.id,name:host.name,role:'host',verified:true,ratePerMin:0,entryFee:0}],total:1,page:1});
      await page.evaluate(({view,hostId})=>{S.callId='fullscreen-gift-'+view;S.caller={id:'caller',n:'Imran',callId:S.callId,voice:false};go(view,view==='hcall'?undefined:hostId)}, {view,hostId:host.id});
      const scopedGift={...gift,senderId:view==='hcall'?'caller':'you',senderName:view==='hcall'?'Imran':'You'};
      for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:768,height:1024}]) {
        await page.setViewportSize(viewport);
        for(const shape of ['portrait','landscape','square']) {
          await page.evaluate(()=>zrClearGiftMotion());
          const transfer='fullscreen-'+receipt++;
          await receive('gift.received',{...scopedGift,id:transfer,callId:'fullscreen-gift-'+view,giftName:'Uploaded '+shape,coins:25000,durationMs:600000,mediaUrl:'https://gift-layout.fixture.test/'+shape});
          await playing(page,transfer);
          await checkFullscreenGift(page,`${view} ${viewport.width}x${viewport.height} ${shape}`);
          await stage(page).locator('img').evaluate(image=>{window.__shapeGift=image});
          await page.evaluate(()=>r());
          assert.equal(await stage(page).locator('img').evaluate(image=>image===window.__shapeGift),true,'A full-size gift keeps the same decoding image across redraw');
          if(view==='hcall'&&viewport.width===320&&shape==='landscape')await page.screenshot({path:path.join(root,'artifacts','host-gift-fullscreen-landscape.png')});
          if(view==='call'&&viewport.width===390&&shape==='portrait')await page.screenshot({path:path.join(root,'artifacts','member-gift-fullscreen-portrait.png')});
        }
      }
      if(view!=='voice'){
        await page.evaluate(()=>zrClearGiftMotion());
        const transfer='transparent-'+view;
        await receive('gift.received',{...scopedGift,id:transfer,callId:'fullscreen-gift-'+view,durationMs:600000,mediaUrl:'https://gift-transparent.fixture.test/original.svg'});
        await playing(page,transfer);
        await checkTransparentGift(page,view+' transparent gift');
      }
    }

    // Load latency must not consume the duration. Legacy unscoped receipts keep
    // their ordered queue while new committed call-scoped gifts replace promptly.
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>zrClearGiftMotion());
    let releaseSlow,signalSlow;
    const slowReleased=new Promise(resolve=>{releaseSlow=resolve}),slowRequested=new Promise(resolve=>{signalSlow=resolve});
    await page.route('https://gift-motion.fixture.test/slow.svg*',async route=>{
      if(route.request().resourceType()==='image'){signalSlow();await slowReleased}
      await route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:artwork});
    });
    const callId=await page.evaluate(()=>S.callId);
    const callGift={...gift,senderId:'you',senderName:'You',callId};
    await receive('gift.received',{...callGift,id:'slow-call-gift',durationMs:500,mediaUrl:'https://gift-motion.fixture.test/slow.svg'});
    await slowRequested;
    await stage(page).waitFor({state:'attached'});
    assert.equal(await stage(page).getAttribute('data-state'),'loading');
    assert.equal(await stage(page).isVisible(),false,'The cold motion surface stays hidden until its first frame is ready');
    assert.equal(await stage(page).locator('[data-gift-loading]').count(),0,'Loading feedback never covers the call');
    assert.equal(await stage(page).getAttribute('data-started-at'),null,'Preparation leaves the motion clock stopped');
    await page.waitForTimeout(650);
    assert.equal(await page.evaluate(()=>Room.giftMotion),null,'A slow artwork load does not start or exhaust its display clock');
    releaseSlow();await playing(page,'slow-call-gift');
    const loadedAt=await page.evaluate(()=>Room.giftMotion.at);
    await page.waitForFunction(()=>!Room.giftMotion,{timeout:2000});
    assert.ok(Date.now()-loadedAt>=450,'The supplied display duration runs after artwork becomes playable');
    await receive('gift.received',{...callGift,id:'queue-call-1',durationMs:500});await playing(page,'queue-call-1');
    const firstUrl=await stage(page).locator('img').getAttribute('src');
    await receive('gift.received',{...callGift,id:'queue-call-2',durationMs:500});
    await receive('gift.received',{...callGift,id:'queue-call-1',durationMs:500});
    assert.equal(await stage(page).getAttribute('data-transfer-id'),'queue-call-1','Later and duplicate gifts cannot interrupt the current gift');
    await playing(page,'queue-call-2');
    assert.notEqual(await stage(page).locator('img').getAttribute('src'),firstUrl,'The next transfer starts a fresh animation resource');
    await page.waitForFunction(()=>!Room.giftMotion,{timeout:2000});

    // Call participants use the same committed timeline. Sending feedback and
    // prewarming are immediate, while animation/accounting wait for the receipt.
    await page.evaluate(hostId=>{S.callId='sent-gift-call';go('call',hostId)},host.id);
    await receive('wallet.balance',{coins:5000});
    const sentGift={id:'sent-gift',name:'Sent artwork',coins:25,emoji:'🎁',mediaUrl:'https://gift-transparent.fixture.test/original.svg',durationMs:5000};
    await page.evaluate(hostId=>homeGifts(hostId),host.id);
    await receive('data.catalog',{gifts:[sentGift],packs:[],paymentsAvailable:false});
    const beforePending=await page.evaluate(()=>({balance:S.bal,count:S.giftN,coins:S.gifted,messages:S.rmsgs.length}));
    await page.evaluate(id=>{homeSelectGift(id);homeSendGift()},sentGift.id);
    const request=await page.evaluate(()=>__sent.filter(message=>message.type==='gift.send').at(-1)?.data);
    assert.ok(request?.idempotencyKey,'The send uses a correlated gift request');
    assert.equal(request.callId,'sent-gift-call','Retry identity retains the exact originating call');
    assert.equal(await stage(page).count(),0,'The sender cannot start the call animation before the recipient committed event');
    assert.match(await page.locator('#app-notice').innerText(),/Sending gift/);
    assert.deepEqual(await page.evaluate(()=>({balance:S.bal,count:S.giftN,coins:S.gifted,messages:S.rmsgs.length})),beforePending,'Provisional artwork cannot change balance, gift counts or confirmed chat');
    assert.equal(await page.locator('.zr-gift-alert').count(),0,'Pending artwork has no sent-success banner');
    assert.deepEqual(await page.evaluate(()=>[Room.gift,Room.giftMotion]),[null,null],'Pending presentation cannot become a confirmed gift');
    await receive('operation.error',{action:'gift.send',...request,status:503,code:'UNAVAILABLE',message:'Fixture delivery is uncertain'});
    await page.evaluate(()=>homeRetryGift());
    const retry=await page.evaluate(()=>__sent.filter(message=>message.type==='gift.send').at(-1)?.data);
    assert.deepEqual(retry,request,'Uncertain delivery retries the same gift request');
    assert.equal(await stage(page).count(),0,'Checking an uncertain send cannot run an uncommitted call animation');
    await receive('gift.sent',{...request,id:'sent-call-transfer',coins:25});
    await playing(page,'sent-call-transfer');
    assert.equal(await stage(page).getAttribute('data-provisional'),'false');
    await stage(page).locator('img').evaluate(image=>{window.__committedGift={image,url:image.src,at:document.getElementById('zr-gift-playback').dataset.startedAt}});
    assert.deepEqual(await page.evaluate(()=>[S.giftN,S.gifted]),[beforePending.count+1,beforePending.coins+25],'Confirmed accounting happens once');
    await receive('gift.sent',{...request,id:'sent-call-transfer',coins:25});
    assert.equal(await stage(page).locator('img').evaluate(image=>image===__committedGift.image&&image.src===__committedGift.url&&document.getElementById('zr-gift-playback').dataset.startedAt===__committedGift.at),true,'Repeated committed delivery preserves the image and timeline');
    assert.deepEqual(await page.evaluate(()=>[S.giftN,S.gifted]),[beforePending.count+1,beforePending.coins+25],'A repeated acknowledgment cannot count twice');
    await checkTransparentGift(page,'confirmed sender gift');
    await receive('app.background',{});
    assert.equal(await stage(page).count(),0,'Backgrounding clears active playback and queued gifts');
    assert.deepEqual(errors, [], 'No browser errors');
    console.log('PASS gift motion: immediate sending feedback with committed-only call timelines, exact call identity, confirmed accounting, no duplicate replay, cold streaming, ordered queue, post-load duration and background cleanup; uncropped full-surface artwork');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
