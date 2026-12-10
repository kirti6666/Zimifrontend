/* Animated files must be complete before their loop and timing headers can be
   safely rewritten. Exercise real HTTP downloads, not mocked Image events. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=require('pngjs');
const fixtures=require('./gift-animation-fixtures.cjs'),{playOnceBytes}=fixtures;
const root=path.resolve(__dirname,'..'),CYCLE=1200;
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+server.address().port)));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(test,label,timeout=4000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const result=await test();if(result)return result;await wait(20)}throw Error(label)}
async function pixel(page){const image=PNG.sync.read(await page.screenshot({clip:{x:50,y:90,width:1,height:1}}));return [...image.data.subarray(0,3)]}
(async()=>{
 const servers=[],open=new Set(),resources=new Map(),errors=[];
 let browser;
 try{
  const app=http.createServer((request,response)=>{response.writeHead(200,{'content-type':'text/html'});response.end('<!doctype html><style>html,body{margin:0;background:white}.app{height:200px;width:100px}#test-gift-list{display:flex;gap:4px;position:absolute;left:4px;top:4px}.test-gift-art{position:relative;display:block;width:40px;height:40px}.test-gift-art>img{width:40px;height:40px}</style><div class="app"><div id="test-gift-list"></div></div>')});servers.push(app);const appOrigin=await listen(app);
  const media=http.createServer(async(request,response)=>{
   const url=new URL(request.url,'http://fixture');
   if(url.pathname==='/poster.svg'){response.writeHead(200,{'content-type':'image/svg+xml','cache-control':'public,max-age=3600'});return response.end('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="128"><rect width="64" height="128" fill="#ea4baf"/></svg>')}
   const resource=resources.get(url.pathname);if(!resource){response.writeHead(404);return response.end()}
   const record={url:request.url,dest:request.headers['sec-fetch-dest'],mode:request.headers['sec-fetch-mode'],bytes:0,complete:false,aborted:false};resource.requests.push(record);open.add(response);
   response.on('close',()=>{open.delete(response);if(!response.writableEnded)record.aborted=true});
   const headers={'content-type':'image/'+resource.format,'content-length':resource.fixture.bytes.length,'cache-control':'public,max-age=3600','vary':'Origin'};
   if(resource.cors)headers['access-control-allow-origin']=appOrigin;
   response.writeHead(200,headers);await resource.head;
   if(response.destroyed)return;
   response.write(resource.fixture.bytes.subarray(0,resource.fixture.ends[1]));record.bytes=resource.fixture.ends[1];
   await resource.tail;
   if(!response.destroyed){response.end(resource.fixture.bytes.subarray(resource.fixture.ends[1]));record.bytes=resource.fixture.bytes.length;record.complete=true}
  });servers.push(media);const mediaOrigin=await listen(media),poster=mediaOrigin+'/poster.svg';
  function resource(name,format='webp',cors=true,holdHeaders=false){let release,releaseHeader;const head=new Promise(resolve=>{releaseHeader=resolve});if(!holdHeaders)releaseHeader();const data={format,cors,fixture:fixtures[format],requests:[],head,releaseHeader,tail:new Promise(resolve=>{release=resolve}),release:()=>{releaseHeader();release()}};resources.set(name,data);return data}
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
  const page=await browser.newPage({viewport:{width:100,height:200}});page.on('pageerror',error=>errors.push(error.message));await page.goto(appOrigin);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'web/gift-art.css'),'utf8')});
  await page.evaluate(()=>{window.Native={on(){}};window.__starts=[];window.__ends=[]});
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'web/gift-playback.js'),'utf8')});
  await page.evaluate(poster=>{
   window.drawGiftList=media=>{
    const tile=(label,url)=>'<span class="zg-art test-gift-art" data-test-gift="'+label+'"><img src="'+poster+'" alt="Gift">'+ZimiGiftPlayback.loadingIndicator(url)+'</span>';
    document.getElementById('test-gift-list').innerHTML=tile('active',media)+tile('unrelated',media+'-unrelated');
   };
   window.loadingState=()=>{
    const tile=document.querySelector('[data-test-gift="active"]'),spinner=tile?.querySelector('[data-gift-loading]'),other=document.querySelector('[data-test-gift="unrelated"] [data-gift-loading]');
    const visible=node=>!!node&&!node.hidden&&node.getBoundingClientRect().width>0&&getComputedStyle(node).visibility!=='hidden'&&getComputedStyle(node).display!=='none';
    const rect=spinner?.getBoundingClientRect(),art=tile?.getBoundingClientRect();
    return {visible:visible(spinner),otherVisible:visible(other),width:rect?.width,height:rect?.height,inside:!!rect&&rect.left>=art.left&&rect.right<=art.right&&rect.top>=art.top&&rect.bottom<=art.bottom,
     portalVisibility:player.element?getComputedStyle(player.element).visibility:null,portalBackground:player.element?getComputedStyle(player.element).backgroundImage:null,portalLoader:!!player.element?.querySelector('[data-gift-loading]')};
   };
   window.player=ZimiGiftPlayback.create({id:'zc-gift-playback',imageClass:'zc-gift-playback-art',available:()=>true,onStart:item=>__starts.push(item.transferId||item.requestId),onFinish:item=>__ends.push({id:item.transferId||item.requestId,elapsed:Date.now()-item.at})});
  },poster);
  for(const [index,format,signed,alias] of [[0,'gif',false],[1,'webp',false],[2,'webp',true,'/asset'],[3,'gif',false,'/packed.asset']]){
   const name=alias||'/cold-'+index+'.'+format,query=signed?'?id=gift-original&token=fixture&expires=9999999999':'',data=resource(name,format,true,index===0),canonical=mediaOrigin+name+query;
   await page.evaluate(({canonical,index,poster})=>{drawGiftList(canonical);player.enqueue({requestId:'cold-'+index,provisional:true,media:canonical,poster,durationMs:450})},{canonical,index,poster});
   await until(()=>data.requests.length===1,'The cold animation did not request its original');
   const loading=await page.evaluate(()=>loadingState());
   assert.equal(loading.visible,true,'The list artwork shows its small download indicator');assert.equal(loading.otherVisible,false,'A different list gift remains idle');
   assert.ok(loading.inside&&loading.width>0&&loading.width<=24&&loading.height>0&&loading.height<=24,'The indicator stays small and inside the list artwork');
   assert.deepEqual({visibility:loading.portalVisibility,background:loading.portalBackground,loader:loading.portalLoader},{visibility:'hidden',background:'none',loader:false},'Loading never paints a full-screen gift, poster, or spinner');
   assert.deepEqual(await pixel(page),[255,255,255],'The full-screen content remains visible while the gift is downloading');
   if(index===0){assert.equal(data.requests[0].bytes,0);data.releaseHeader()}
   await until(()=>data.requests[0].bytes===data.fixture.ends[1],'The first two encoded frames did not arrive');
   await wait(300);
   assert.deepEqual(await page.evaluate(()=>({state:player.active.state,started:!!player.active.at,source:player.active.image.getAttribute('src'),starts:__starts.length})),{state:'loading',started:false,source:null,starts:index*2},'Partial animated bytes never begin an uncontrolled original loop');
   await page.evaluate(canonical=>drawGiftList(canonical),canonical);
   assert.equal(await page.evaluate(()=>loadingState().visible),true,'A list redraw restores the same pending gift indicator');
   assert.equal(data.requests[0].dest,'empty');assert.equal(data.requests[0].mode,'cors');
   assert.equal(data.requests[0].url,name+(signed?query:'?binzoGiftCache=2'),'Signed queries stay exact and ordinary originals share the stable cache version');
   await page.evaluate(index=>player.confirm('cold-'+index,'confirmed-'+index),index);
   const released=Date.now();data.release();
   await page.waitForFunction(()=>player.active?.state==='playing');
   assert.deepEqual(await page.evaluate(()=>({spinner:loadingState().visible,portal:loadingState().portalVisibility,loader:loadingState().portalLoader})),{spinner:false,portal:'visible',loader:false},'The tiny indicator disappears when the animation becomes ready, and only then does its full-screen surface appear');
   const proof=await page.evaluate(async()=>{const image=player.active.image,bytes=await(await fetch(image.src)).arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',bytes);return {url:image.src,natural:[image.naturalWidth,image.naturalHeight],duration:player.active.durationMs,at:player.active.at,bytes:bytes.byteLength,hash:[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')}});
   assert.ok(proof.at>=released,'Loading time never consumes the one complete animation');assert.match(proof.url,/^blob:/);assert.deepEqual(proof.natural,[64,128]);assert.equal(proof.duration,CYCLE,'Actual file timeline overrides stale/short catalog timing at 1.25x');
   assert.equal(proof.bytes,data.fixture.bytes.length);assert.equal(proof.hash,crypto.createHash('sha256').update(playOnceBytes(data.fixture.bytes)).digest('hex'),'Playback preserves every encoded frame and changes only loop/timing metadata');
   await page.evaluate(index=>player.confirm('cold-'+index,'confirmed-'+index),index);
   assert.equal(await page.evaluate(()=>player.active.image.src),proof.url,'A repeated confirmation never restarts the one play');
   assert.equal(await page.evaluate(({canonical,index})=>player.enqueue({transferId:'confirmed-'+index,media:canonical}),{canonical,index}),false,'A duplicate receipt never queues another cycle');
   await page.waitForFunction(()=>!player.active);
   const end=await page.evaluate(()=>__ends.at(-1));assert.ok(end.elapsed>=CYCLE-80&&end.elapsed<CYCLE+650,'The complete animation finishes once at the faster timeline');
   assert.equal(data.requests.length,1,'A cold animation uses one complete original transfer');
   await page.evaluate(({canonical,index})=>player.enqueue({transferId:'cached-'+index,media:canonical,durationMs:9000}),{canonical,index});await page.waitForFunction(()=>player.active?.state==='playing');
   assert.equal(await page.evaluate(()=>player.active.durationMs),CYCLE,'A cached animation also finishes with its complete fast timeline, ignoring excessive catalog duration');
   await page.waitForFunction(()=>!player.active);assert.equal(data.requests.length,1,'A later distinct gift reuses the completed original');
  }

  const cancel=resource('/cancel.webp');await page.evaluate(media=>{drawGiftList(media);player.enqueue({requestId:'cancel-download',media})},mediaOrigin+'/cancel.webp');await until(()=>cancel.requests.length===1,'Cancellable download did not start');
  assert.equal(await page.evaluate(()=>loadingState().visible),true);
  await page.evaluate(()=>player.cancel('cancel-download'));await until(()=>cancel.requests[0].aborted,'Cancelling an unconsumed animated download did not abort its HTTP response');cancel.release();assert.equal(await page.locator('#zc-gift-playback').count(),0);
  assert.equal(await page.evaluate(()=>loadingState().visible),false,'Cancellation clears the list gift indicator');

  const selected=resource('/selected.webp'),selectedUrl=mediaOrigin+'/selected.webp';
  await page.evaluate(media=>{drawGiftList(media);window.__selected=ZimiGiftPlayback.preload(media)},selectedUrl);await until(()=>selected.requests.length===1,'Selected warmup did not start');
  assert.equal(await page.evaluate(()=>loadingState().visible),true,'Selecting a gift shows its tiny download indicator before Send');
  assert.equal(await page.locator('#zc-gift-playback').count(),0,'Selection preloading never mounts a full-screen presentation');
  await page.evaluate(({media,poster})=>player.enqueue({requestId:'selected-send',provisional:true,media,poster,durationMs:250}),{media:selectedUrl,poster});
  await wait(250);assert.equal(await page.evaluate(()=>player.active.state),'loading');assert.equal(selected.requests.length,1,'Sending adopts the existing warmup without a competing download');assert.equal(selected.requests[0].aborted,false);
  selected.release();assert.equal(await page.evaluate(()=>__selected),true,'The selected warmup remains useful to its active playback consumer');await page.waitForFunction(()=>player.active?.state==='playing');
  assert.equal(await page.evaluate(()=>loadingState().visible),false,'Ready playback clears both selection and active-loading indicator ownership');
  assert.equal(selected.requests.filter(request=>request.complete).length,1,'Exactly one complete body supplies selection and sending');await page.waitForFunction(()=>!player.active);

  const opaque=resource('/opaque.webp','webp',false);await page.evaluate(({media,poster})=>player.enqueue({transferId:'opaque',media,poster,durationMs:250}),{media:mediaOrigin+'/opaque.webp',poster});
  await page.waitForFunction(()=>player.active?.state==='playing');
  await until(async()=>{const p=await pixel(page);return p[0]===234&&p[1]===75&&p[2]===175},'An image-only animation host did not fall back to the static poster');
  assert.equal(await page.evaluate(()=>player.active.image.src),poster,'Unreadable animation bytes never enter an uncontrolled raw-image playback path');
  assert.equal(opaque.requests.length,1);assert.equal(opaque.requests[0].mode,'cors');assert.equal(opaque.requests[0].dest,'empty');opaque.release();await page.waitForFunction(()=>!player.active);
  assert.equal(opaque.requests.length,1,'A CORS failure never retries the looping animation as a non-CORS image');
  assert.deepEqual(errors,[]);
  console.log('PASS bounded gift downloads: tiny per-gift list indicator with redraw/cancellation/preload cleanup, no full-screen loading/poster, complete GIF/WebP including extensionless URLs, intact one-cycle 1.25x frames, exact signed URLs, shared download, duplicate suppression and static CORS fallback');
 }finally{for(const data of resources.values())data.release();for(const response of open)response.destroy();if(browser)await browser.close();await Promise.all(servers.map(server=>new Promise(resolve=>server.close(resolve))))}
})().catch(error=>{console.error(error);process.exitCode=1});
