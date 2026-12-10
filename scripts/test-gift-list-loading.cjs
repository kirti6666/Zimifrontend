/* Production bundle smoke: loading stays on a listed gift in chat and calls,
   including the receiving host rail, and leaves controls and layout usable. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fixtures=require('./gift-animation-fixtures.cjs');
const root=path.resolve(__dirname,'..'),origin='https://gift-list.fixture.test';
const id=n=>n.toString(16).padStart(24,'0');
const member={id:id(1),name:'Member',role:'sender',serverRole:'user',isPhoneVerified:true};
const host={id:id(2),name:'Host',role:'host',serverRole:'host',hostStatus:'approved',isVerifiedHost:true,isPhoneVerified:true,verified:true,online:true,availableForCall:true};
const cover='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="128"><rect width="64" height="128" fill="#ea4baf"/></svg>';
const receive=(page,type,data={})=>page.evaluate(message=>Native.receive(message),{type,data});
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
 const errors=[],gates=[];
 try{
  async function setup(account,name){
   const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'no-preference'});page.on('pageerror',error=>errors.push(error.message));
   let release,requested;const wait=new Promise(resolve=>release=resolve),started=new Promise(resolve=>requested=resolve);gates.push(release);
   const gift={id:id(10),name:'Slow Gift',emoji:'🎁',coins:5,mediaUrl:origin+'/'+name+'.webp',coverUrl:origin+'/cover.svg'};
   await page.route(/^https?:\/\//,async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/cover.svg')return route.fulfill({contentType:'image/svg+xml',body:cover});
    requested();await wait;
    try{await route.fulfill({contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:fixtures.webp.bytes})}catch(error){if(!/closed|handled|intercept/i.test(String(error)))throw error}
   });
   await page.addInitScript(()=>{window.__sent=[];window.ReactNativeWebView={postMessage:raw=>__sent.push(JSON.parse(raw))}});
   await page.goto(pathToFileURL(path.join(root,'assets/aurora.html')).href);
   await receive(page,'session',{user:account,verification:account===host?'verified':'none',requiresOnboarding:false});
   await receive(page,'data.home',{hosts:[host],stage:[],featured:null,total:1,page:1});
   await receive(page,'wallet.balance',{coins:100,earningsPaise:0,diamondUnits:0,diamondScale:1000000});
   await receive(page,'data.catalog',{gifts:[gift],packs:[],paymentsAvailable:false});
   return {page,gift,release,started};
  }
  async function assertLoading(page,gift,slot,portal){
   const marker=page.locator(slot+' > [data-gift-loading-media]');await marker.waitFor({state:'visible'});
   const box=await marker.evaluate(node=>{const b=node.getBoundingClientRect(),p=node.parentElement.getBoundingClientRect();return {width:b.width,height:b.height,inside:b.left>=p.left-1&&b.right<=p.right+1&&b.top>=p.top-1&&b.bottom<=p.bottom+1,pointer:getComputedStyle(node).pointerEvents}});
   assert.ok(box.width<=24&&box.height<=24&&box.inside,'Loader is a tiny overlay contained in the listed gift artwork');assert.equal(box.pointer,'none');
   assert.equal(await page.locator(portal).isVisible(),false,'Preparing animation does not show a full-screen poster or ring');
   assert.equal(await page.locator(portal+' [data-gift-loading]').count(),0);
   await page.evaluate(()=>r());await marker.waitFor({state:'visible'});
   assert.equal(await marker.getAttribute('data-gift-loading-media'),gift.mediaUrl,'List redraw retains the same loading gift identity');
   return marker;
  }
  const chat=await setup(member,'chat');
  await receive(chat.page,'data.chats',{chats:[{id:id(3),user:host,canSend:true}],total:1,page:1});
  await chat.page.evaluate(peer=>zcOpen(peer),host.id);await receive(chat.page,'data.thread',{with:host.id,canSend:true,messages:[]});
  await chat.page.locator('#ti').fill('Keep this draft');
  await chat.page.locator('[data-quick-gift="'+chat.gift.id+'"]').click();await chat.started;
  const chatMarker=await assertLoading(chat.page,chat.gift,'.zc-quick-gift-art','#zc-gift-playback');
  assert.equal(await chat.page.locator('#ti').inputValue(),'Keep this draft');
  assert.equal(await chat.page.locator('#ti').evaluate(node=>{const b=node.getBoundingClientRect();return document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)===node}),true,'Chat composer remains tappable during download');
  await chat.page.evaluate(()=>homeGifts(S.h));
  await receive(chat.page,'data.catalog',{gifts:[chat.gift],packs:[],paymentsAvailable:false});
  const pickerMarker=chat.page.locator('.zg-art > [data-gift-loading-media]');await pickerMarker.waitFor({state:'visible'});
  chat.release();await pickerMarker.waitFor({state:'hidden'});
  assert.equal(await chat.page.locator('#zc-gift-playback').isVisible(),false,'Ready artwork stays behind the gift sheet after its listed loader clears');
  await chat.page.getByRole('dialog',{name:'Send a gift',exact:true}).getByRole('button',{name:'Close gifts',exact:true}).click();
  await chat.page.locator('#zc-gift-playback[data-state="playing"]').waitFor();await chatMarker.waitFor({state:'hidden'});await chat.page.locator('#zc-gift-playback').waitFor({state:'detached'});
  await chat.page.close();

  const call=await setup(host,'host-call'),callId=id(20);
  await call.page.evaluate(({member,callId})=>{S.callId=callId;S.caller={id:member.id,n:member.name,callId,voice:false};go('hcall');Home.mediaStatus='Connected';r()},{member,callId});
  await receive(call.page,'gift.received',{id:id(21),callId,scope:'call',from:member.id,senderId:member.id,senderName:member.name,giftId:call.gift.id,giftName:call.gift.name,mediaUrl:call.gift.mediaUrl,coverUrl:call.gift.coverUrl,coins:5,createdAt:new Date().toISOString()});await call.started;
  const callMarker=await assertLoading(call.page,call.gift,'.hs-gift-rail .hs-gift-art','#zr-gift-playback');
  assert.equal(await call.page.locator('.hs-target-art [data-gift-loading]').count(),0,'Mission target cards do not gain preparation controls');
  const control=call.page.locator('.zr-call-toolbar button').first();
  assert.equal(await control.evaluate(node=>{const b=node.getBoundingClientRect();return node.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))}),true,'Call toolbar remains tappable during download');
  call.release();await call.page.locator('#zr-gift-playback[data-state="playing"]').waitFor();await callMarker.waitFor({state:'hidden'});await call.page.locator('#zr-gift-playback').waitFor({state:'detached'});
  await call.page.close();
  assert.deepEqual(errors,[]);
  console.log('PASS production gift list loaders: tiny chat and host-call artwork overlays, no fullscreen loading, stable redraw/draft, tappable call/chat controls, clear on first playable frame');
 }finally{gates.forEach(release=>release());await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
