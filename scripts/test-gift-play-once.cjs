/* Real-browser proof: complete original GIF/WebP frames play once at 1.25x.
   Only loop and timing metadata changes; stale catalog durations cannot truncate
   the final frame or hold the artwork for another cycle. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=require('pngjs');
const fixtures=require('./gift-animation-fixtures.cjs');
const root=path.resolve(__dirname,'..'),CYCLE=1200;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+server.address().port)));
async function pixel(page){const image=PNG.sync.read(await page.screenshot({clip:{x:50,y:90,width:1,height:1}}));return [...image.data.subarray(0,3)]}
const same=(a,b)=>a.every((value,index)=>Math.abs(value-b[index])<=8);
(async()=>{
 let browser,server;const errors=[],requests=new Map();
 try{
  server=http.createServer((request,response)=>{
   const name=new URL(request.url,'http://fixture').pathname,format=name.endsWith('.gif')?'gif':'webp';
   if(name==='/app'){response.writeHead(200,{'content-type':'text/html'});return response.end('<!doctype html><style>html,body{margin:0;background:white}.app{height:200px;width:100px}</style><div class="app"></div>')}
   requests.set(name,(requests.get(name)||0)+1);response.writeHead(200,{'content-type':'image/'+format,'cache-control':'public,max-age=3600'});response.end(fixtures[format].bytes);
  });const origin=await listen(server);
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
  const page=await browser.newPage({viewport:{width:100,height:200}});page.on('pageerror',error=>errors.push(error.message));await page.goto(origin+'/app');
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'web/gift-art.css'),'utf8')});
  await page.evaluate(()=>{window.Native={on(){}};window.starts=[]});
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'web/gift-playback.js'),'utf8')});
  await page.evaluate(()=>{window.player=ZimiGiftPlayback.create({id:'zc-gift-playback',imageClass:'zc-gift-playback-art',available:()=>true,onStart:item=>starts.push(item.transferId)})});
  for(const format of ['webp','gif']){
   const media=origin+'/original.'+format;
   await page.evaluate(media=>ZimiGiftPlayback.preload(media),media);
   for(const [name,durationMs] of [['long',2700],['short',300],['unknown',undefined]]){
    const transferId=format+'-'+name;
    assert.equal(await page.evaluate(data=>player.enqueue(data),{transferId,media,durationMs}),true);
    await page.waitForFunction(()=>player.active?.state==='playing');
    const at=await page.evaluate(()=>player.active.at);
    const proof=await page.evaluate(async()=>{window.proofBlob=await(await fetch(player.active.image.src)).blob();return {bytes:[...new Uint8Array(await proofBlob.arrayBuffer())],duration:player.active.durationMs,width:player.active.image.naturalWidth,height:player.active.image.naturalHeight}});
    assert.deepEqual(Buffer.from(proof.bytes),fixtures.playOnceBytes(fixtures[format].bytes),format+' changes only loop/timing metadata, retaining every compressed frame');
    assert.deepEqual([proof.duration,proof.width,proof.height],[1200,64,128],format+' complete retimed file timeline overrides '+name+' catalog duration');
    if(name==='long'){
     for(const [offset,color] of [[190,[255,0,0]],[590,[0,0,255]],[990,[0,255,0]]]){
      await wait(Math.max(0,at+offset-Date.now()));assert.ok(same(await pixel(page),color),format+' preserves its authored frame at '+offset+'ms');
     }
    }
    await page.waitForFunction(()=>!player.active);
    const elapsed=Date.now()-at;assert.ok(elapsed>=CYCLE-100&&elapsed<CYCLE+700,format+' completes one faster cycle: '+elapsed+'ms');
    assert.equal(await page.evaluate(data=>player.enqueue(data),{transferId,media,durationMs}),false,'A repeated transfer cannot start a second animation');
    assert.equal(await page.evaluate(id=>starts.filter(value=>value===id).length,transferId),1);
   }
   assert.equal(requests.get('/original.'+format),1,'Repeated gifts reuse the unchanged downloaded original');
   // Keep the patched image mounted beyond a full cycle to verify that its
   // own codec loop field stops replay, independently of the portal's timer.
   await page.evaluate(()=>{window.probe=document.createElement('img');probe.style='position:fixed;inset:0;width:100px;height:200px';window.probeUrl=URL.createObjectURL(proofBlob);probe.src=probeUrl;document.body.appendChild(probe)});
   await wait(CYCLE+200);assert.ok(same(await pixel(page),[0,255,0]),format+' holds its final frame after one cycle');
   await wait(450);assert.ok(same(await pixel(page),[0,255,0]),format+' never reaches the next cycle');
   await page.evaluate(()=>{probe.remove();URL.revokeObjectURL(probeUrl)});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS one faster gift play: GIF/WebP 1.25x full timelines, exact original compressed frames, no second codec loop, metadata duration override and transfer dedup');
 }finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);process.exitCode=1});
