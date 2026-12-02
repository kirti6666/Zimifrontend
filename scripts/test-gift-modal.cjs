/* Reference gift sheet against the production WebView bundle. Catalog, wallet
   and delivery responses are isolated fixtures; no coins or accounts are used. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const id=n=>Number(n).toString(16).padStart(24,'0');
const member={user:{id:id(1),name:'Gift modal member',role:'sender',serverRole:'user',hostStatus:'none',isVerifiedHost:false,isPhoneVerified:true},verification:'none',requiresOnboarding:false};
const creator={id:id(2),name:'Gift modal host',role:'host',serverRole:'host',verified:true,online:true,availableForCall:true,ratePerMin:0};
const entries=[['Rose Waterfall','🌹',9999],['Rose','🌹',123],['Kiss','💋',199],['Berry','🍓',299],['Bear','🐻',399],['Cheers','🥂',499],['Party','🎉',699],['Tulip','🌷',899],['Bunny','🐰',999],['Blossom','🌸',1299],['Bouquet','💐',1599],['Hibiscus','🌺',1999]];
const gifts=entries.map(([name,emoji,coins],i)=>({id:id(100+i),name,emoji,coins,mediaUrl:''}));
const catalog={gifts:[...gifts].reverse(),packs:[{id:id(500),name:'Starter',coins:200,pricePaise:9900}],paymentsAvailable:true};
const receive=(page,type,data={})=>page.evaluate(message=>Native.receive(message),{type,data});
const last=(page,type)=>page.evaluate(type=>__sent.filter(message=>message.type===type).at(-1)?.data,type);
const dialog=page=>page.getByRole('dialog',{name:'Send a gift',exact:true});
const giftButton=(page,name)=>dialog(page).locator('.zw-gifts>button').filter({has:page.locator('b').filter({hasText:new RegExp('^'+name+'$')})});
const themeState=page=>page.evaluate(()=>({view:S.v,theme:document.documentElement.dataset.theme,themeId:document.documentElement.dataset.themeId,dark:localStorage.getItem('zimi.darkMode')}));

async function checkSelectedBorder(page,name,label){
  const button=giftButton(page,name);
  assert.equal(await button.getAttribute('aria-pressed'),'true',`${label}: the bordered gift is selected`);
  const borders=await button.evaluate(node=>{
    const style=getComputedStyle(node);
    return ['Top','Right','Bottom','Left'].map(side=>({width:parseFloat(style['border'+side+'Width']),
      style:style['border'+side+'Style'],color:style['border'+side+'Color']}));
  });
  assert.ok(borders.every(border=>border.width>=1&&border.style==='solid'&&
    !['transparent','rgba(0, 0, 0, 0)'].includes(border.color)),`${label}: selected gift has a visible solid border on every side: ${JSON.stringify(borders)}`);
}

async function openGifts(page){
  await page.setViewportSize({width:320,height:740});
  await page.evaluate(target=>homeGifts(target),creator.id);
  const loading=dialog(page).getByRole('status',{name:'Loading gifts',exact:true});
  await loading.waitFor();
  assert.equal(await loading.locator('.zh-skeleton-catalog>div').count(),12,'Catalog loading keeps the same twelve-cell gift geometry');
  assert.equal(await loading.locator('.zh-skeleton-catalog').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),4,'Gift skeletons keep four columns');
  await receive(page,'data.catalog',catalog);
  await dialog(page).waitFor();
}
async function checkLayout(page,label){
  const sheet=dialog(page);
  assert.equal(await sheet.locator('.zg-reference').count(),0,'The dialog itself owns the scoped reference class');
  assert.equal(await sheet.evaluate(node=>node.classList.contains('zg-reference')),true);
  await sheet.getByRole('heading',{name:'Send a gift',exact:true}).waitFor();
  assert.equal(await sheet.getByText('Hosts earn diamonds from gifts',{exact:true}).count(),1);
  assert.match(await sheet.locator('.zg-balance').innerText(),/12,345/);
  assert.equal(await sheet.getByRole('button',{name:'Add coins',exact:true}).count(),1);
  assert.equal(await sheet.getByRole('button',{name:'Close gifts',exact:true}).count(),1);
  const metrics=await sheet.evaluate(node=>{
    const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,bottom:r.bottom,width:r.width,height:r.height}};
    const grid=node.querySelector('.zw-gifts'),cells=[...grid.children],style=getComputedStyle(node),first=getComputedStyle(cells[0]),price=getComputedStyle(cells[0].querySelector('small'));
    return {columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,rows:[...new Set(cells.map(cell=>Math.round(cell.getBoundingClientRect().top)))].length,count:cells.length,
      sheet:box(node),title:box(node.querySelector('h2')),balance:box(node.querySelector('.zg-balance')),close:box(node.querySelector('[aria-label="Close gifts"]')),last:box(cells.at(-1)),
      background:style.backgroundImage+' '+style.backgroundColor,radius:style.borderTopLeftRadius,cellBackground:first.backgroundColor,cellBorder:first.borderTopWidth,cellBorderColor:first.borderTopColor,cellShadow:first.boxShadow,price:price.color,
      overflow:document.documentElement.scrollWidth>innerWidth+1,viewport:innerHeight};
  });
  assert.equal(metrics.columns,4,`${label}: four gift columns`);
  assert.equal(metrics.rows,3,`${label}: twelve catalog gifts form three rows`);
  assert.equal(metrics.count,12);
  assert.equal(metrics.overflow,false,`${label}: no document overflow`);
  assert.ok(metrics.sheet.y>=0&&metrics.sheet.bottom<=metrics.viewport+1,`${label}: sheet stays within viewport`);
  assert.ok(metrics.last.bottom<=metrics.viewport+1,`${label}: third gift row remains visible: ${JSON.stringify(metrics)}`);
  assert.ok(parseFloat(metrics.radius)>=20,`${label}: reference sheet has rounded upper corners`);
  assert.ok(metrics.balance.x>metrics.title.x&&metrics.close.x>metrics.balance.x,`${label}: balance and close stay beside the heading`);
  assert.equal(metrics.cellBackground,'rgba(0, 0, 0, 0)',`${label}: gifts use an open grid`);
  assert.ok(metrics.cellBorder==='0px'||metrics.cellBorderColor==='rgba(0, 0, 0, 0)',`${label}: unselected gifts have no visible card border`);assert.equal(metrics.cellShadow,'none');
  const gold=metrics.price.match(/[\d.]+/g).map(Number);assert.ok(gold[0]>170&&gold[1]>100&&gold[2]<150,`${label}: prices use gold`);
  assert.ok(metrics.background.includes('gradient'),`${label}: dark sheet keeps the subtle reference glow`);
  assert.deepEqual(await sheet.locator('.zw-gifts>button>b').allInnerTexts(),entries.map(row=>row[0]),'Only real catalog records are ordered into the reference grid');
  assert.match(await giftButton(page,'Rose').locator('small').innerText(),/123/,'The displayed price comes from the catalog, not the visual reference');
  assert.equal(await sheet.locator('.zg-tier').count(),0,'No extra badge or layer is added to gift artwork');
  const still=await giftButton(page,'Rose Waterfall').locator('.zg-art img').getAttribute('src');
  assert.equal(still,await page.evaluate(()=>giftSticker('Rose Waterfall').cover),'Picker uses the bundled still cover without decoding another animation');
  assert.equal(still,await page.evaluate(()=>giftMotionUrl('Rose Waterfall')),'Reduced motion keeps the bundled celebration static');
  assert.equal(await giftButton(page,'Rose Waterfall').locator('.zg-art').evaluate(node=>getComputedStyle(node,'::before').content),'none','No glow behind transparent artwork');
  assert.equal(await sheet.locator('.zw-gift-footer').count(),0,'An unselected gift sheet has no extra footer');
}

(async()=>{
  const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'],...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
  const errors=[];
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(7000);page.on('pageerror',error=>errors.push(error.message));
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=','base64');
    await page.route('https://**/*',route=>route.request().url().startsWith('https://media.fixture.test/')?route.fulfill({status:200,contentType:'image/png',body:png}):route.abort());
    await page.addInitScript(()=>{window.__sent=[];window.ReactNativeWebView={postMessage:raw=>__sent.push(JSON.parse(raw))}});
    await page.goto(pathToFileURL(path.join(root,'assets/aurora.html')).href);
    await receive(page,'session',member);await receive(page,'wallet.balance',{coins:12345});
    await receive(page,'data.home',{hosts:[creator],stage:[],featured:creator,total:1,page:1,categories:[],availableCount:1});
    const directory=path.join(root,'artifacts','gift-modal');fs.mkdirSync(directory,{recursive:true});
    for(const view of ['host','thread','call','voice']){
      await page.evaluate(({view,target})=>{S.callId=['call','voice'].includes(view)?'gift-modal-call':null;go(view,target)}, {view,target:creator.id});
      if(view==='host'){const request=await last(page,'profile.load');await receive(page,'data.publicProfile',{...request,profile:{...creator,followers:0,followingCount:0,following:false,interests:[],joined:'2026-01-01T00:00:00Z'}})}
      if(view==='thread')await receive(page,'data.thread',{with:creator.id,canSend:true,messages:[]});
      const before=await themeState(page);await openGifts(page);
      for(const viewport of [{width:320,height:740},{width:390,height:844},{width:768,height:844}]){
        await page.setViewportSize(viewport);await checkLayout(page,`${view} ${viewport.width}px`);
      }
      assert.deepEqual(await themeState(page),before,'Opening a reference gift sheet never changes account theme or route');
      if(view==='thread'||view==='call'){await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.activeElement?.blur());await page.screenshot({path:path.join(directory,`${view}-390.png`)})}
      await page.keyboard.press('Escape');assert.equal(await dialog(page).count(),0,'Escape dismisses every shared surface');
    }
    await page.emulateMedia({reducedMotion:'no-preference'});
    await openGifts(page);
    assert.equal(await giftButton(page,'Rose Waterfall').locator('.zg-art img').getAttribute('src'),await page.evaluate(()=>giftSticker('Rose Waterfall').cover),'An ordinary call gift picker also uses still covers with motion enabled');
    assert.equal(await page.evaluate(()=>GIFT_STICKERS.every(sticker=>!sticker.motionUrl)),true,'Browsing gifts allocates no bundled animation resources');
    await dialog(page).getByRole('button',{name:'Close gifts',exact:true}).click();
    await page.evaluate(target=>go('thread',target),creator.id);await receive(page,'data.thread',{with:creator.id,canSend:true,messages:[]});
    await page.locator('#ti').fill('Keep my draft');await openGifts(page);
    await giftButton(page,'Rose').click();assert.equal(await giftButton(page,'Rose').getAttribute('aria-pressed'),'true');
    for(const viewport of [{width:320,height:740},{width:390,height:844},{width:768,height:844}]){
      await page.setViewportSize(viewport);await checkSelectedBorder(page,'Rose',`${viewport.width}px gift picker`);
    }
    await giftButton(page,'Kiss').click();await checkSelectedBorder(page,'Kiss','Changed selection');
    assert.equal(await giftButton(page,'Rose').getAttribute('aria-pressed'),'false','Changing the selected gift clears its previous selection');
    assert.equal(await dialog(page).locator('.zw-gifts>button[aria-pressed="true"]').count(),1,'The picker marks exactly one gift as selected');
    await giftButton(page,'Rose').click();await checkSelectedBorder(page,'Rose','Restored selection');
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:path.join(directory,'selected-gift-390.png')});
    await page.setViewportSize({width:320,height:740});
    const send=dialog(page).getByRole('button',{name:'Send gift',exact:true});assert.equal(await send.isEnabled(),true);
    await send.click();const attempt=await last(page,'gift.send');assert.equal(attempt.gift,gifts[1].id);assert.equal(attempt.coins,123);
    assert.equal(await dialog(page).count(),0,'Explicit Send closes the picker for immediate presentation');
    await page.locator('#zc-gift-playback[data-provisional="true"]').waitFor({state:'visible'});
    assert.equal(await page.locator('.zc-gift-card').count(),0,'The pending visual does not create a receipt');
    assert.equal(await page.evaluate(()=>S.bal),12345,'The pending visual does not debit coins');
    await receive(page,'operation.error',{action:'gift.send',to:creator.id,gift:attempt.gift,idempotencyKey:attempt.idempotencyKey,message:'Confirm delivery before retrying'});
    await dialog(page).getByRole('button',{name:'Send gift',exact:true}).click();
    assert.equal((await last(page,'gift.send')).idempotencyKey,attempt.idempotencyKey,'Uncertain delivery retries retain identity');
    await receive(page,'gift.sent',{to:creator.id,gift:attempt.gift,idempotencyKey:attempt.idempotencyKey,id:'fixture-delivery',coins:123});
    assert.equal(await dialog(page).count(),0);assert.equal(await page.evaluate(()=>S.bal),12345,'Only authoritative wallet updates change balance');
    assert.equal(await page.locator('#ti').inputValue(),'Keep my draft');
    await openGifts(page);await dialog(page).getByRole('button',{name:'Add coins',exact:true}).click();
    const topup=page.getByRole('dialog',{name:'Add coins',exact:true});await topup.waitFor();
    assert.equal(await topup.evaluate(node=>node.classList.contains('zg-reference')),false,'Embedded top-up retains its own theme-aware layout');
    await topup.getByRole('button',{name:'Back to gifts',exact:true}).click();await dialog(page).waitFor();
    const extra=Array.from({length:12},(_,i)=>({id:id(800+i),name:'Custom gift '+i,emoji:'🎁',coins:50+i}));
    await receive(page,'data.catalog',{...catalog,gifts:[...catalog.gifts,...extra]});
    await giftButton(page,'Custom gift 11').click();
    assert.ok(await dialog(page).locator('.zg-catalog').evaluate(node=>node.scrollTop)>0,'Selecting an additional catalog gift preserves the scrolled grid position');
    await receive(page,'data.catalog',{...catalog,gifts:[gifts[1]]});
    assert.equal(await dialog(page).locator('.zw-gifts>button').count(),1,'Absent reference gifts are never invented');
    assert.equal(await giftButton(page,'Rose').count(),1);
    await dialog(page).getByRole('button',{name:'Close gifts',exact:true}).click();

    const giftSends=await page.evaluate(()=>__sent.filter(message=>message.type==='gift.send').length);
    await page.setViewportSize({width:320,height:568});
    await receive(page,'session',{user:{...creator,hostStatus:'approved',isVerifiedHost:true,isPhoneVerified:true},verification:'verified',requiresOnboarding:false});
    await page.evaluate(()=>go('home'));
    await page.getByRole('button',{name:'Get ready to go online',exact:true}).click();
    await receive(page,'data.loading',{resource:'catalog',loading:true});
    const opener=page.getByRole('button',{name:'Gift target',exact:true});
    await opener.click();
    const target=page.getByRole('dialog',{name:'Gift target',exact:true});
    const loading=target.getByRole('status',{name:'Loading gift targets',exact:true});
    assert.equal(await loading.locator('.zh-skeleton-catalog>div').count(),12);
    await receive(page,'operation.error',{action:'catalog.load',message:'Gift catalog unavailable'});
    await target.getByRole('button',{name:'Retry gift targets',exact:true}).click();
    assert.equal(await loading.count(),1,'Retry restores the grid-shaped loading state');
    await receive(page,'data.catalog',{...catalog,gifts:[...catalog.gifts,...extra]});
    const grid=target.locator('.hs-gift-grid');
    assert.equal(await grid.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),3,'Gift target follows its reference: three columns of gift cards');
    const targetStyle=await target.evaluate(sheet=>({background:getComputedStyle(sheet).backgroundColor,price:getComputedStyle(sheet.querySelector('.hs-gift-price')).color}));
    assert.deepEqual(targetStyle,{background:'rgb(30, 27, 35)',price:'rgb(255, 214, 10)'},'Host Gift target keeps the reference dark sheet and gold prices');
    assert.deepEqual((await grid.locator('b').allInnerTexts()).slice(0,12),entries.map(row=>row[0]));
    assert.equal(await target.getByRole('button',{name:/Add coins|Send gift/}).count(),0);
    await page.evaluate(()=>{window.__targetSheet=document.querySelector('.hs-sheet-gift-target');window.__hostPreview=document.querySelector('.hc-stage video')});
    const custom=target.getByRole('button',{name:'Custom gift 11, 61 coins',exact:true});
    await custom.click();
    assert.equal(await custom.getAttribute('aria-pressed'),'true');
    assert.equal(await custom.evaluate(node=>node===document.activeElement),true);
    assert.ok(await target.locator('.hs-gift-scroll').evaluate(node=>node.scrollTop)>0,'The selected gift stays in view after the grid updates');
    const count=target.getByRole('button',{name:'20×',exact:true});
    await count.click();
    assert.equal(await count.getAttribute('aria-pressed'),'true');
    assert.match(await target.locator('.hs-gift-summary').innerText(),/Custom gift 11 × 20\s+0 of 20 received\s+1,220\s+coins total/);
    await target.getByRole('button',{name:'More gifts',exact:true}).click();
    assert.equal(await target.locator('.hs-stepper output').innerText(),'21','Plus adds one gift to the target');
    assert.equal(await count.getAttribute('aria-pressed'),'false','A stepped quantity leaves the quick choices');
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'More gifts','Focus stays on the stepper');
    await target.getByRole('button',{name:'Fewer gifts',exact:true}).click();
    assert.equal(await count.getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>document.querySelector('.hs-sheet-gift-target')===__targetSheet && document.querySelector('.hc-stage video')===__hostPreview),true,'Gift and quantity changes leave the modal and camera mounted');
    const done=target.getByRole('button',{name:'Done',exact:true}), doneBounds=await done.boundingBox();
    assert.ok(doneBounds.y>=0 && doneBounds.y+doneBounds.height<=568,'Done stays visible on a short phone');
    await done.click();
    assert.equal(await target.count(),0);
    assert.equal(await opener.evaluate(node=>node===document.activeElement),true);
    const loadsBeforeReopen=(await page.evaluate(()=>__sent.filter(m=>m.type==='catalog.load').length));
    await opener.click();
    assert.equal(await page.evaluate(()=>__sent.filter(m=>m.type==='catalog.load').length),loadsBeforeReopen+1,'Reopening Gift target reads the live catalog');
    await receive(page,'data.catalog',{...catalog,gifts:[...catalog.gifts,...extra]});
    assert.equal(await custom.getAttribute('aria-pressed'),'true','Reopening preserves the chosen gift');
    assert.equal(await count.getAttribute('aria-pressed'),'true','Reopening preserves the target quantity');
    await receive(page,'app.back');
    assert.equal(await target.count(),0,'Android Back dismisses Gift target first');
    assert.equal(await page.evaluate(()=>S.v),'setup');
    assert.equal(await page.evaluate(()=>__sent.filter(message=>message.type==='gift.send').length),giftSends,'Setting a target never sends a gift');
    assert.deepEqual(errors,[]);console.log('PASS gift modals: Chat four-column catalog with a visible selected border, host Gift target reference sheet (three columns, stepper, summary), artwork, real prices, retry, scroll and focus, target quantity and Back');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
