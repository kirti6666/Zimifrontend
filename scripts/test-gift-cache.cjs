/* Real browser checks for catalog warming, persistent original bytes and
   offline playback after the WebView document has restarted. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),origin='https://gift-cache.fixture.test';
const art='<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960"><circle cx="270" cy="480" r="120" fill="#ea4baf"/></svg>';
const pageHtml='<!doctype html><meta name="viewport" content="width=device-width"><style>html,body{margin:0}.app{width:100vw;height:100dvh}</style><div class="app"></div>';

(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
  const errors=[],requests=[];let failOnce=true,keepFailing=true;
  try{
    const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(origin+'/**',route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/app')return route.fulfill({contentType:'text/html',body:pageHtml});
      requests.push(url.href);
      if(url.pathname==='/retry.svg'&&failOnce){failOnce=false;return route.fulfill({status:503,body:''})}
      if(url.pathname==='/recover.svg'&&keepFailing)return route.fulfill({status:503,body:''});
      return route.fulfill({contentType:'image/svg+xml',body:art});
    });
    async function initialize(){
      await page.evaluate(()=>{
        const handlers={};window.Native={on(type,fn){(handlers[type]||=[]).push(fn)},send(){},receive(type,data={}){for(const fn of handlers[type]||[])fn(data)}};
        window.giftMotionUrl=(name,media)=>media;window.giftStillResource=(name,media,cover)=>cover||media;
        window.giftSourceUrl=raw=>raw;window.Home={gifts:[]};window.ZIMI_NATIVE_GIFTS=true;
      });
      for(const name of ['gift-video.js','gift-cache.js','gift-playback.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,'web',name),'utf8')});
      await page.addStyleTag({content:fs.readFileSync(path.join(root,'web/gift-art.css'),'utf8')});
      await page.evaluate(()=>{window.player=ZimiGiftPlayback.create({id:'zc-gift-playback',imageClass:'zc-gift-playback-art',available:()=>true})});
    }
    const settle=()=>page.waitForFunction(()=>{const s=ZimiGiftCache.stats();return !s.downloading&&!s.queued});
    const catalog=Array.from({length:7},(_,i)=>({name:'Gift '+i,mediaUrl:origin+'/gift-'+i+'.svg',coverUrl:origin+'/cover.svg'}));
    catalog.push({name:'Premium',mediaUrl:origin+'/native.webm',coverUrl:origin+'/native-cover.svg',animation:{type:'vap'}});
    await page.goto(origin+'/app');await initialize();
    await page.evaluate(gifts=>Native.receive('data.catalog',{gifts}),catalog);await settle();
    assert.equal(requests.length,9,'All seven originals and two unique covers warm, without the native VAP fallback');
    assert.equal(requests.some(url=>url.includes('native.webm')),false);
    assert.equal(await page.evaluate(()=>ZimiGiftCache.stats().entries),9,'Disk retention is independent of the three-Blob presentation limit');
    const count=requests.length;
    await page.evaluate(gifts=>Native.receive('data.catalog',{gifts}),catalog);await settle();
    assert.equal(requests.length,count,'Repeated catalog delivery does not redownload completed originals');

    // A fresh document has lost the entire in-memory playback cache.
    await page.reload();await initialize();await context.setOffline(true);
    await page.evaluate(origin=>player.enqueue({transferId:'offline-first-play',media:origin+'/gift-6.svg',durationMs:350}),origin);
    await page.waitForFunction(()=>player.active?.state==='playing');
    assert.deepEqual(await page.evaluate(()=>({width:player.active.image.naturalWidth,height:player.active.image.naturalHeight,local:player.active.image.src.startsWith('blob:')})),{width:540,height:960,local:true},'Offline first playback reads the intact persistent original');
    assert.equal(requests.length,count,'Offline playback performs no artwork network request');
    await page.waitForFunction(()=>!player.active);await context.setOffline(false);

    await page.evaluate(()=>Native.receive('call.connected',{callId:'call-a'}));
    const pausedCatalog=[{name:'Paused',mediaUrl:origin+'/paused.svg'}];
    await page.evaluate(gifts=>Native.receive('data.catalog',{gifts}),pausedCatalog);await page.waitForTimeout(350);
    assert.equal(requests.some(url=>url.includes('/paused.svg')),false,'Call setup/connected playback pauses catalog downloads');
    await page.evaluate(()=>Native.receive('call.ended',{callId:'different-call'}));await page.waitForTimeout(200);
    assert.equal(requests.some(url=>url.includes('/paused.svg')),false,'An unrelated call end cannot restart downloads over the active call');
    await page.evaluate(()=>Native.receive('call.failed'));await page.waitForTimeout(200);
    assert.equal(requests.some(url=>url.includes('/paused.svg')),false,'A failed pending call cannot clear a different connected call');
    await page.evaluate(()=>Native.receive('call.ended',{callId:'call-a'}));await settle();
    assert.equal(requests.filter(url=>url.includes('/paused.svg')).length,1);

    await page.evaluate(()=>Native.receive('app.background'));
    await page.evaluate(origin=>Native.receive('data.catalog',{gifts:[{name:'Retry',mediaUrl:origin+'/retry.svg'}]}),origin);await page.waitForTimeout(250);
    assert.equal(requests.some(url=>url.includes('/retry.svg')),false,'App background prevents catalog transfers');
    await page.evaluate(()=>Native.receive('app.foreground'));await settle();
    assert.equal(requests.filter(url=>url.includes('/retry.svg')).length,2,'Transient download failures retry without blocking later startup work');
    assert.equal(await page.evaluate(()=>ZimiGiftCache.stats().entries),1,'A refreshed catalog removes superseded original URLs');

    const signed=origin+'/signed.svg?signature=fixture&expires=9999999999';
    await page.evaluate(media=>Promise.all([ZimiGiftCache.load(media),ZimiGiftCache.load(media)]),signed);
    assert.equal(requests.filter(url=>url===signed).length,1,'Concurrent callers share one transfer and signed URLs stay unchanged');
    const restarted=await page.evaluate(async origin=>{
      const controller=new AbortController(),first=ZimiGiftCache.load(origin+'/abort-race.svg',{signal:controller.signal});
      controller.abort();const next=ZimiGiftCache.load(origin+'/abort-race.svg');
      const values=await Promise.allSettled([first,next]);return values.map(value=>value.status==='fulfilled'?value.value.size:value.reason.name);
    },origin);
    assert.deepEqual(restarted,['AbortError',Buffer.byteLength(art)],'A fresh consumer replaces an aborted pending transfer before its old promise settles');

    await page.evaluate(origin=>Native.receive('data.catalog',{gifts:[{name:'Recover',mediaUrl:origin+'/recover.svg'}]}),origin);await settle();
    assert.equal(requests.filter(url=>url.includes('/recover.svg')).length,3,'A persistently failing asset has bounded retries');
    keepFailing=false;
    await page.evaluate(()=>{Native.receive('connection.status',{connected:false});Native.receive('connection.status',{connected:true})});await settle();
    assert.equal(requests.filter(url=>url.includes('/recover.svg')).length,4,'Connectivity recovery gives a previously exhausted asset another opportunity');
    await page.evaluate(()=>{Native.receive('session.none');Native.receive('app.foreground')});await settle();
    assert.equal(await page.evaluate(async origin=>(await ZimiGiftCache.read(origin+'/recover.svg'))?.size,origin),Buffer.byteLength(art),'Session reset cancels scheduling without deleting public cached originals');

    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(origin=>Native.receive('data.catalog',{gifts:[{name:'Reduced',mediaUrl:origin+'/reduced.gif',coverUrl:origin+'/reduced-cover.svg'}]}),origin);await settle();
    assert.equal(requests.some(url=>url.includes('/reduced.gif')),false,'Reduced motion warms the still without downloading its animation');
    assert.ok(requests.some(url=>url.includes('/reduced-cover.svg')));
    assert.deepEqual(errors,[]);
    console.log('PASS persistent gift cache: entire catalog, VAP fallback exclusion, original offline replay after document restart, URL invalidation, call/background pause, retries, request dedup and reduced motion');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
