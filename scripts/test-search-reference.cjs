/* Search reference layout and real, session-scoped recent profile navigation. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const owner='507f1f77bcf86cd799439011',otherOwner='507f1f77bcf86cd799439012';
const session=id=>({user:{id,name:'Signed in user',role:'sender',serverRole:'user',hostStatus:'none',isPhoneVerified:true},verification:'none',requiresOnboarding:false});
const names=['Aisha','Riya','Sana','Kavya','Meera','Ananya','Ishita','Neha','Maya','Tara'];
const profiles=names.map((name,index)=>({id:(index+100).toString(16).padStart(24,'0'),name,role:index%2?'sender':'host',serverRole:index%2?'user':'host',verified:index%2===0,online:index%3!==1,availableForCall:true}));
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.route('https://**/*',r=>r.abort());
  await page.addInitScript(()=>{window.__sent=[];window.ReactNativeWebView={postMessage:raw=>__sent.push(JSON.parse(raw))}});
  await page.goto(pathToFileURL(path.join(root,'assets/aurora.html')).href);
  const receive=(type,data={})=>page.evaluate(message=>Native.receive(message),{type,data});
  const result=(rows=profiles,q='',filter='all')=>receive('data.search',{hosts:rows,total:rows.length,page:1,q,filter});
  const openSearch=async()=>{await page.evaluate(()=>go('search'));await result()};
  await receive('session',session(owner));await openSearch();
  assert.equal(await page.getByRole('heading',{name:'Recent',exact:true}).count(),0,'No fabricated recent profiles on first visit');
  assert.equal(await page.getByRole('button',{name:'View Aisha profile',exact:true}).getAttribute('aria-description'),'Online','Presence stays available to screen readers without a visible tag');
  assert.equal(await page.locator('.zh-user-row small,.zh-user-id,.zh-user-status').count(),0,'Rows show no account ID or Online/Offline tag');
  assert.equal((await page.locator('.zh-user-row').allInnerTexts()).some(text=>profiles.some(profile=>text.includes(profile.id))||/\b(?:ID|Online|Offline)\b/.test(text)),false,'No account ID or presence text in the result rows');
  await page.getByRole('button',{name:'View Aisha profile',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>({view:S.v,name:H.find(p=>p.id===S.h)?.n})),{view:'host',name:'Aisha'},'Profile navigation preserves the normalized identity');
  await openSearch();
  assert.deepEqual(await page.locator('#home-search-recent .zh-user-identity strong').allInnerTexts(),['Aisha']);
  await page.locator('#home-search-results').getByRole('button',{name:'View Riya profile',exact:true}).click();await openSearch();
  assert.deepEqual(await page.locator('#home-search-recent .zh-user-identity strong').allInnerTexts(),['Riya','Aisha'],'Most recently opened profile is first');
  await page.locator('#home-search-recent').getByRole('button',{name:'View Aisha profile',exact:true}).click();await openSearch();
  assert.deepEqual(await page.locator('#home-search-recent .zh-user-identity strong').allInnerTexts(),['Aisha','Riya'],'Retapping a recent profile moves it without duplication');
  const updated=profiles.map((profile,index)=>index?profile:{...profile,name:'Aisha Noor',online:false});await result(updated);
  assert.equal(await page.locator('#home-search-recent .zh-user-identity strong').first().innerText(),'Aisha Noor','Recent metadata follows fresh API results');
  assert.equal(await page.locator('#home-search-recent').getByRole('button',{name:'View Aisha Noor profile',exact:true}).getAttribute('aria-description'),'Offline','Recent presence follows fresh API results');
  assert.equal(await page.locator('#home-search-recent .zh-user-avatar i').count(),0,'Offline recent profiles show no online dot');
  await result();
  // Three real profile taps produce the reference's Recent section; the app
  // itself never seeds recent names, photos or identifiers.
  for(const name of ['Sana','Riya','Aisha']){await page.locator('#home-search-results').getByRole('button',{name:`View ${name} profile`,exact:true}).click();await openSearch()}
  assert.equal(await page.locator('.zh-user-avatar>.zi-icon[data-icon="person-fill"]').count(),await page.locator('.zh-user-avatar').count(),'Missing photos use the neutral person silhouette from the reference');
  fs.mkdirSync(path.join(root,'artifacts'),{recursive:true});
  for(const dark of [false,true])for(const width of [390,320]){
   await page.setViewportSize({width,height:844});await page.evaluate(value=>ZimiThemes.setDark(value),dark);
   const layout=await page.evaluate(()=>{
    const back=document.querySelector('.zh-search-header .zb-back'),field=document.querySelector('.zh-search-field'),row=document.querySelector('.zh-user-row'),avatar=row.querySelector('.zh-user-avatar'),filter=document.querySelector('[data-profile-filter="all"]>span'),online=document.querySelector('[data-profile-filter="online"]>span'),section=document.querySelector('.zh-search'),paint=getComputedStyle(field,'::before');
    return {overflow:document.documentElement.scrollWidth>innerWidth+1,backWidth:back.getBoundingClientRect().width,backBorder:getComputedStyle(back).borderTopWidth,fieldRadius:paint.borderRadius,fieldHeight:field.getBoundingClientRect().height-parseFloat(paint.top)-parseFloat(paint.bottom),fieldLeft:field.getBoundingClientRect().left,filterHeight:filter.getBoundingClientRect().height,filterWidth:filter.getBoundingClientRect().width,onlineWidth:online.getBoundingClientRect().width,filterRadius:getComputedStyle(filter).borderRadius,rowHeight:row.getBoundingClientRect().height,avatarWidth:avatar.getBoundingClientRect().width,avatarRadius:getComputedStyle(avatar).borderRadius,nameWeight:getComputedStyle(row.querySelector('strong')).fontWeight,gutter:section.getBoundingClientRect().left+parseFloat(getComputedStyle(section).paddingLeft),selectedInk:getComputedStyle(filter).backgroundColor===getComputedStyle(section).color,visibleTitle:document.querySelector('.zh-search h1').getBoundingClientRect().height>1,targets:[...document.querySelectorAll('.zh-profile-filters>button,.zh-user-person,.zh-search-field input')].every(el=>el.getBoundingClientRect().height>=44),identityOnly:[...document.querySelectorAll('.zh-user-identity')].every(el=>el.children.length===1&&el.firstElementChild.tagName==='STRONG')};
   });
   assert.deepEqual(layout,{overflow:false,backWidth:44,backBorder:'1px',fieldRadius:'11px',fieldHeight:36,fieldLeft:68,filterHeight:30,filterWidth:46,onlineWidth:77,filterRadius:'7px',rowHeight:62,avatarWidth:48,avatarRadius:'999px',nameWeight:'600',gutter:16,selectedInk:true,visibleTitle:false,targets:true,identityOnly:true},`Reference geometry at ${width}px ${dark?'dark':'light'}`);
   assert.deepEqual(await page.evaluate(()=>({input:getComputedStyle(document.querySelector('.zh-search-header input')).fontSize,filter:getComputedStyle(document.querySelector('.zh-profile-filters>button>span')).fontSize})),{input:'15px',filter:'14px'},'Search input and compact filter labels match the reference typography');
   const fallback=await page.locator('.zh-user-avatar').first().evaluate(el=>{const svg=el.querySelector('svg'),head=svg.querySelector('circle'),body=svg.querySelector('path');return {width:svg.getBoundingClientRect().width,head:head.getBoundingClientRect().width,body:body.getBoundingClientRect().width,reach:body.getBoundingClientRect().bottom>=el.getBoundingClientRect().bottom,stroke:getComputedStyle(svg).stroke,dot:getComputedStyle(document.querySelector('.zh-profile-filter-dot')).backgroundColor,online:getComputedStyle(document.querySelector('.zh-user-avatar>i.is-online')).backgroundColor}});
   assert.deepEqual(fallback,{width:48,head:19,body:36,reach:true,stroke:'none',dot:'rgb(34, 197, 94)',online:'rgb(34, 197, 94)'},'The default profile fills its circle, its shoulders run into the circle edge, and both presence markers use the same green');
   await page.screenshot({path:path.join(root,`artifacts/search-reference-${width}-${dark?'dark':'light'}.png`)});
  }
  await page.getByRole('searchbox').fill('Aisha');
  assert.equal(await page.getByRole('heading',{name:'Recent',exact:true}).count(),0,'A typed query hides unrelated recent profiles');
  await page.waitForFunction(()=>__sent.some(message=>message.type==='profiles.search'&&message.data.q==='Aisha'));
  await result([profiles[0]],'Aisha');
  await page.getByRole('button',{name:'Online',exact:true}).click();
  assert.equal(await page.locator('[data-profile-filter="online"] .zh-profile-filter-dot').count(),1);
  assert.equal(await page.getByRole('heading',{name:'Online users',exact:true}).count(),1);
  await result([profiles[0]],'Aisha','online');
  await receive('session',session(otherOwner));await openSearch();
  assert.equal(await page.getByRole('searchbox').inputValue(),'','Account switches clear previous queries');
  assert.equal(await page.getByRole('button',{name:'All',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('heading',{name:'Recent',exact:true}).count(),0,'Account switches retire the previous account recent profiles');
  for(const profile of profiles){await page.locator('#home-search-results').getByRole('button',{name:`View ${profile.name} profile`,exact:true}).click();await openSearch()}
  assert.equal(await page.locator('#home-search-recent .zh-user-row').count(),8,'Recent history is bounded even after many real profile taps');
  assert.deepEqual(await page.locator('#home-search-recent .zh-user-identity strong').allInnerTexts(),names.slice(-8).reverse());
  await receive('session.none');await receive('session',session(otherOwner));await openSearch();
  assert.equal(await page.getByRole('heading',{name:'Recent',exact:true}).count(),0,'Signing back into the same account does not restore retired history');
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS Search reference: 320/390 light/dark geometry, real recent profile taps, current metadata, bounded history, role navigation, account/logout isolation, query/Online controls; saved four screenshots');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
