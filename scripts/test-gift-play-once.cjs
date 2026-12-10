/* A gift plays exactly once. Real Chromium playback of animated WebP/GIF
   originals whose files ask to loop forever:
   - a cached original holds its last frame instead of starting again, and its
     bytes differ from the upload only in the loop field;
   - a gift without a duration ends with its own file timeline;
   - a streamed (still downloading) original plays from its first painted frame
     and ends one timeline later, or as soon as its late frames complete,
     never with a second cycle after the download. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=require('pngjs');
const fixtures=require('./gift-animation-fixtures.cjs');
const root=path.resolve(__dirname,'..');
const RED=[255,0,0],BLUE=[0,0,255],GREEN=[0,255,0],CYCLE=1500;
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+server.address().port)));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(test,label,timeout=5000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const result=await test();if(result)return result;await wait(20)}throw Error(label)}
async function pixel(page){const image=PNG.sync.read(await page.screenshot({clip:{x:50,y:90,width:1,height:1}}));return [...image.data.subarray(0,3)]}
const same=(a,b)=>a.every((value,index)=>Math.abs(value-b[index])<=8);
// The only bytes playback may change: the WebP ANIM loop count, or the GIF loop
// extension's identifier. Every frame byte stays the uploaded original.
function loopField(format,bytes){
 if(format==='webp'){const at=bytes.indexOf('ANIM')+12;return {at,length:2,expected:Buffer.from([1,0])}}
 return {at:bytes.indexOf('NETSCAPE2.0'),length:11,expected:Buffer.from('PLAYONCE1.0')}
}
(async()=>{
 const servers=[],open=new Set(),resources=new Map(),errors=[];
 let browser;
 try{
  const app=http.createServer((request,response)=>{response.writeHead(200,{'content-type':'text/html'});response.end('<!doctype html><style>html,body{margin:0;background:white}.app{height:200px;width:100px}</style><div class="app"></div>')});servers.push(app);const appOrigin=await listen(app);
  const media=http.createServer(async(request,response)=>{
   const resource=resources.get(new URL(request.url,'http://fixture').pathname);if(!resource){response.writeHead(404);return response.end()}
   resource.requests++;open.add(response);response.on('close',()=>open.delete(response));
   const bytes=fixtures[resource.format].bytes;
   response.writeHead(200,{'content-type':'image/'+resource.format,'content-length':bytes.length,'cache-control':'public,max-age=3600','access-control-allow-origin':appOrigin,'vary':'Origin'});
   // A held resource sends its first two frames, then waits for the test.
   const split=resource.hold?fixtures[resource.format].ends[1]:bytes.length;
   response.write(bytes.subarray(0,split));
   await resource.tail;
   if(!response.destroyed)response.end(bytes.subarray(split));
  });servers.push(media);const mediaOrigin=await listen(media);
  function resource(name,format,hold=false){let release;const data={format,hold,requests:0,tail:new Promise(resolve=>{release=resolve}),release:()=>release()};if(!hold)data.release();resources.set(name,data);return {...data,url:mediaOrigin+name,release:data.release,get requests(){return data.requests}}}
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
  const page=await browser.newPage({viewport:{width:100,height:200},reducedMotion:'no-preference'});page.on('pageerror',error=>errors.push(error.message));await page.goto(appOrigin);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'web/gift-art.css'),'utf8')});
  await page.evaluate(()=>{window.Native={on(){}}});
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'web/gift-playback.js'),'utf8')});
  await page.evaluate(()=>{window.player=ZimiGiftPlayback.create({id:'zc-gift-playback',imageClass:'zc-gift-playback-art',available:()=>true})});
  const started=()=>page.evaluate(()=>player.active?.state==='playing'?player.active.at:0);
  const ended=async label=>{await page.waitForFunction(()=>!player.active,null,{timeout:9000}).catch(()=>{throw Error(label)});return Date.now()};

  for(const format of ['webp','gif']){
   // 1. Cached original with a display longer than its 1.5 s animation: the
   //    last frame holds, never the first frame of a second cycle.
   const warm=resource('/warm.'+format,format);
   await page.evaluate(media=>ZimiGiftPlayback.preload(media),warm.url);
   await page.evaluate(media=>player.enqueue({transferId:'warm-'+media,media,durationMs:2700}),warm.url);
   const at=await until(started,format+' cached gift did not start');
   const proof=await page.evaluate(async()=>{const image=player.active.image;return {url:image.src,bytes:[...new Uint8Array(await(await fetch(image.src)).arrayBuffer())]}});
   assert.match(proof.url,/^blob:/,format+' cached gift plays from its stored original');
   const original=fixtures[format].bytes,played=Buffer.from(proof.bytes),field=loopField(format,original);
   assert.equal(played.length,original.length,format+' playback keeps the original size');
   assert.deepEqual(played.subarray(field.at,field.at+field.length),field.expected,format+' loop field asks for one play');
   assert.deepEqual(Buffer.concat([played.subarray(0,field.at),played.subarray(field.at+field.length)]),Buffer.concat([original.subarray(0,field.at),original.subarray(field.at+field.length)]),format+' frames keep their original bytes');
   await wait(Math.max(0,at+CYCLE+250-Date.now()));
   const held=[];while(Date.now()<at+2450){held.push(await pixel(page));await wait(60)}
   assert.ok(held.length>=4&&held.every(color=>same(color,GREEN)),format+' holds its last frame after one cycle instead of replaying: '+JSON.stringify(held));
   await ended(format+' cached gift never finished');

   // 2. No duration on the gift: its own file timeline ends it, not 6.4 s.
   await page.evaluate(media=>player.enqueue({transferId:'timeline-'+media,media}),warm.url);
   const timelineAt=await until(started,format+' gift without a duration did not start');
   const timelineEnd=await ended(format+' gift without a duration never finished');
   assert.ok(timelineEnd-timelineAt>=CYCLE-150&&timelineEnd-timelineAt<CYCLE+900,format+' gift without a duration plays its file timeline once: '+(timelineEnd-timelineAt)+' ms');
   assert.equal(warm.requests,1,format+' replays reuse the stored original');

   // 3. Streamed and slower than its animation: it plays from its first frame
   //    and ends when its last frames arrive, without a second cycle.
   const slow=resource('/slow.'+format,format,true);
   await page.evaluate(media=>player.enqueue({transferId:'slow-'+media,media,durationMs:600}),slow.url);
   await until(async()=>same(await pixel(page),RED),format+' stream did not paint its first frame');
   const slowState=await page.evaluate(()=>({state:player.active.state,started:!!player.active.at,complete:player.active.image.complete}));
   assert.deepEqual(slowState,{state:'playing',started:true,complete:false},format+' streamed frames are the gift playing');
   await wait(800);
   assert.equal(await page.evaluate(()=>player.active?.state),'playing',format+' a stream still waiting for frames has not finished its cycle');
   const releasedAt=Date.now();slow.release();
   const slowEnd=await ended(format+' slow stream never finished');
   assert.ok(slowEnd-releasedAt<400,format+' the completed download ends the one play instead of starting another timeline: '+(slowEnd-releasedAt)+' ms');

   // 4. Streamed and faster than its animation: one timeline from the first
   //    painted frame, not one timeline after the download completed.
   const fast=resource('/fast.'+format,format,true);
   await page.evaluate(media=>player.enqueue({transferId:'fast-'+media,media,durationMs:1500}),fast.url);
   const fastAt=await until(started,format+' fast stream did not start');
   await wait(700);fast.release();
   await page.waitForFunction(()=>player.active?.image?.complete,null,{timeout:3000});
   await wait(Math.max(0,fastAt+CYCLE-250-Date.now()));
   assert.ok(same(await pixel(page),GREEN),format+' stream reaches its last frame within its timeline');
   const fastEnd=await ended(format+' fast stream never finished');
   assert.ok(fastEnd-fastAt<CYCLE+350,format+' a stream ends one timeline after its first frame, not after its download: '+(fastEnd-fastAt)+' ms');

   // 5. Streamed without a duration: the completed bytes supply its timeline.
   const unknown=resource('/unknown.'+format,format,true);
   await page.evaluate(media=>player.enqueue({transferId:'unknown-'+media,media}),unknown.url);
   const unknownAt=await until(started,format+' stream without a duration did not start');
   await wait(200);unknown.release();
   const unknownEnd=await ended(format+' stream without a duration never finished');
   assert.ok(unknownEnd-unknownAt<CYCLE+900,format+' a stream without a duration ends with its file timeline: '+(unknownEnd-unknownAt)+' ms');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS gift play-once: cached WebP/GIF hold their last frame (only the loop field changes), file timelines replace missing durations, streamed gifts play from their first frame and never start a second cycle');
 }finally{for(const data of resources.values())data.release();for(const response of open)response.destroy();if(browser)await browser.close();await Promise.all(servers.map(server=>new Promise(resolve=>server.close(resolve))))}
})().catch(error=>{console.error(error);process.exitCode=1});
