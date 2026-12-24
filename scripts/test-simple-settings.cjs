/* Exercise the simplified reference-style Settings page against the generated
   production WebView bundle. Native account, wallet and payment traffic is local. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { ROUND, STRAIGHT, REFERENCE_CORNERS } = require('./flat-corners.cjs');
const root = path.resolve(__dirname, '..');
const member = {
  user: { id:'507f1f77bcf86cd799439001', name:'Asha Sharma', role:'sender', serverRole:'user', hostStatus:'none', isVerifiedHost:false, isPhoneVerified:true, city:'Pune' },
  verification:'none', requiresOnboarding:false
};
const summary = {
  profile:{ ...member.user, bio:'Here for good conversations.', languages:['Hindi','English'], maskedPhone:'+91 *******3210' },
  stats:{ fans:17, following:5, giftsSent:4, giftsReceived:9 }, standing:{},
  preferences:{ pushNotifications:false, matchCategory:null },
  privacy:{ discoverable:true, showActivity:true, allowRequests:false },
  categories:['Music','Talk'], capabilities:{ pushNotifications:false }
};
const primary = ['Account','Payments','Privacy & Terms','General'];
const receive = (page,type,data={}) => page.evaluate(message=>Native.receive(message),{type,data});
const navigate = (page,view) => page.evaluate(view=>go(view),view);
const detail = (page,name) => page.locator('.zp-settings-detail-page').filter({has:page.getByRole('heading',{name,exact:true})});
const button = (page,name) => page.getByRole('button',{name,exact:true});
/* The user's Settings reference card: a 36px currency icon leads the label and
   the ink-coloured balance; the golden pill has a leading sign before its text. */
const walletLayout = page => page.locator('.zp-wallet').evaluate(card=>{
  const rect=el=>el.getBoundingClientRect(),c=rect(card),icon=card.querySelector('.zp-wallet-icon>svg'),i=rect(icon),label=rect(card.querySelector('h2')),value=card.querySelector('.zp-balance strong'),v=rect(value);
  const pill=card.querySelector('.zp-topup>span'),p=pill&&rect(pill),lead=pill?.firstElementChild,l=lead&&rect(lead),range=document.createRange();
  if(pill){range.setStart(pill.lastChild,0);range.setEnd(pill.lastChild,pill.lastChild.length)}
  const text=pill&&range.getBoundingClientRect(),probe=document.createElement('i');probe.style.color='var(--ink)';card.append(probe);const ink=getComputedStyle(probe).color;probe.remove();
  const middle=box=>box.top+box.height/2,centered=box=>Math.abs(middle(box)-middle(c))<=1;
  return {icon:icon.dataset.icon,iconSize:[i.width,i.height],iconLeads:Math.round(i.left-c.left)===16&&centered(i),gap:Math.round(label.left-i.right),stacked:label.bottom<=v.top+1,inkBalance:getComputedStyle(value).color===ink,
    pill:pill&&{height:p.height,centered:centered(p),rightInset:Math.round(c.right-p.right),lead:lead.tagName.toLowerCase()==='svg'?lead.dataset.icon:lead.textContent,leadFirst:l.right<=text.left,leadHidden:lead.getAttribute('aria-hidden')}};
});
async function assertDetailPage(page,name,backTo) {
  const screen=detail(page,name);
  await screen.waitFor();
  assert.equal(await page.evaluate(()=>S.v),'settings-detail',`${name} is a dedicated app page`);
  assert.equal(await page.locator('#zp-dialog').count(),0,`${name} does not create the legacy Settings dialog`);
  assert.equal(await page.getByRole('dialog',{name,exact:true}).count(),0,`${name} is not exposed as a modal`);
  assert.equal(await page.locator('#nav button').count(),0,`${name} hides the primary tabs`);
  assert.equal(await screen.getByRole('button',{name:`Back to ${backTo}`,exact:true}).count(),1,`${name} has a real Back action`);
  return screen;
}

async function audit(page,label) {
  const state=await page.evaluate(({round,straight,reference})=>{
    const visible=[document.documentElement,...document.querySelectorAll('body,body *')].filter(el=>el.getClientRects().length);
    const wrong=visible.flatMap(el=>{
      const c=getComputedStyle(el),name=el.id||el.classList?.value||el.tagName;
      const exception=reference.find(([selector])=>el.matches(selector));
      const radiusOK=exception?['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].every((key,index)=>parseFloat(c[key])===exception[1][index]):c.borderRadius==='10px'||c.borderRadius==='999px'&&el.matches(round)||c.borderRadius==='0px'&&el.matches(straight);
      return [c.boxShadow!=='none'&&`${name}: shadow`,c.textShadow!=='none'&&`${name}: text shadow`,c.filter.includes('drop-shadow')&&`${name}: filter shadow`,!radiusOK&&`${name}: radius ${c.borderRadius}`].filter(Boolean);
    });
    return {wrong,mode:document.documentElement.dataset.theme,canvas:getComputedStyle(document.querySelector('.app')).backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth+1};
  },{round:ROUND,straight:STRAIGHT,reference:REFERENCE_CORNERS});
  assert.deepEqual(state.wrong,[],`${label}: shared corner contract including scoped reference geometry, and no shadows`);
  assert.equal(state.canvas,state.mode==='dark'?'rgb(0, 0, 0)':'rgb(255, 255, 255)',`${label}: canvas follows Dark Mode`);
  assert.equal(state.overflow,false,`${label}: no horizontal overflow`);
}
async function assertRootSettings(page) {
  assert.equal(await page.locator('.zp-settings-page header,.zp-settings-page .zb-back').count(),0,'Root Settings has no header or Back button');
  assert.equal(await button(page,'Back to home').count(),0,'Settings is a root tab, without a visual Back action');
  assert.equal(await page.locator('#top').innerHTML(),'','Settings reserves no unused top header');
  assert.equal(await page.getByRole('heading',{name:'Settings',exact:true}).count(),1,'Settings retains its accessible page heading');
  assert.equal(await page.getByRole('heading',{name:'Settings',exact:true}).evaluate(el=>{const box=el.getBoundingClientRect();return box.width<=1&&box.height<=1}),true,'The accessible heading does not add a visible title or space');
  assert.deepEqual(await page.locator('#nav [data-tab]').evaluateAll(nodes=>nodes.map(el=>el.dataset.tab)),['home','chats','profile','settings']);
  assert.equal(await page.locator('#nav [data-tab="settings"]').getAttribute('aria-current'),'page');
}

(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
  const errors=[];
  try {
    const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://**/*',route=>route.abort());
    await context.addInitScript(()=>{window.__sent=[];window.ReactNativeWebView={postMessage:raw=>__sent.push(JSON.parse(raw))}});
    await page.goto(pathToFileURL(path.join(root,'assets/aurora.html')).href+'?role=sender');
    await receive(page,'session',member);
    await receive(page,'data.home',{hosts:[],stage:[],total:0,page:1,categories:[],unreadCount:0});
    await navigate(page,'settings');
    assert.equal(await page.locator('.zp-wallet .zh-skeleton-shape').count()>0,true,'Unknown balance stays a loading state');
    assert.equal(await page.locator('.zp-balance strong').innerText(),'','No sample balance appears before the wallet response');
    await receive(page,'data.profileSettings',summary);
    await receive(page,'wallet.balance',{coins:3750,earningsPaise:0});

    const settings=page.locator('.zp-simple-settings');
    await settings.waitFor();
    for(const name of primary)assert.equal(await settings.getByRole('button',{name,exact:true}).count(),1,`${name} is one simple primary row`);
    assert.equal(await page.locator('#zp-search,.zp-filters,.zp-search-empty').count(),0,'Settings has no search or category controls');
    assert.equal(await page.getByRole('button',{name:'Your BinzoLive QR code',exact:true}).count(),0,'The simple header has no QR action');
    assert.equal(await page.locator('.zp-settings-page .zp-footer').count(),0,'Settings has no decorative branded footer');
    assert.equal(await settings.getByRole('button',{name:/view as others see it/i}).count(),0,'Settings does not include the public-profile preview action');
    await assertRootSettings(page);
    assert.deepEqual(await page.locator('#nav [data-tab]').evaluateAll(nodes=>nodes.map(el=>el.dataset.tab)),['home','chats','profile','settings']);
    assert.equal(await page.locator('#nav [data-tab="settings"] svg[data-icon="set"]').count(),1,'Navigation uses the shared gear icon helper');
    assert.equal(await page.locator('.zp-balance strong').innerText(),'3,750');
    await receive(page,'wallet.balance',{coins:52400,earningsPaise:0});
    assert.equal(await page.locator('.zp-balance strong').innerText(),'52,400','The card follows confirmed wallet updates');
    assert.deepEqual(await walletLayout(page),{icon:'coin',iconSize:[36,36],iconLeads:true,gap:12,stacked:true,inkBalance:true,pill:{height:38,centered:true,rightInset:16,lead:'plus',leadFirst:true,leadHidden:'true'}},'The 36px coin leads the Coin balance, and Add coins starts with a plus like the reference');

    const shots=path.join(root,'artifacts','simple-settings');
    fs.mkdirSync(shots,{recursive:true});
    for(const width of [320,390,768]) {
      await page.setViewportSize({width,height:844});
      await navigate(page,'settings');
      await assertRootSettings(page);
      await audit(page,`Settings ${width}px`);
      for(const name of primary) {
        const row=settings.getByRole('button',{name,exact:true});
        const detail=await row.evaluate(el=>{
          const c=getComputedStyle(el),rect=el.getBoundingClientRect(),icon=el.querySelector('svg');
          return {height:rect.height,width:rect.width,border:c.borderWidth,icon:icon?{color:getComputedStyle(icon).color,fill:icon.getAttribute('fill')}:null};
        });
        assert.ok(detail.height>=44&&detail.width>=44,`${name} ${width}px: touch target`);
        assert.equal(detail.border,'0px',`${name} ${width}px: an unboxed row`);
        assert.equal(detail.icon?.color,'rgb(24, 24, 27)',`${name} ${width}px: simple black outline icon`);
        assert.equal(detail.icon?.fill,'none',`${name} ${width}px: no filled icon artwork`);
      }
      await page.screenshot({path:path.join(shots,`settings-${width}.png`)});
      await button(page,'Account').click();
      await assertDetailPage(page,'Account','settings');
      await audit(page,`Account page ${width}px`);
      await button(page,'Back to settings').click();
    }

    await page.setViewportSize({width:390,height:844});
    await button(page,'Account').click();
    let screen=await assertDetailPage(page,'Account','settings');
    await audit(page,'Account drilldown');
    await screen.getByRole('button',{name:/^Edit profile/}).click();
    assert.equal(await page.evaluate(()=>S.v),'editprofile','Account keeps real profile editing reachable');
    await navigate(page,'settings');
    await button(page,'Account').click();
    screen=await assertDetailPage(page,'Account','settings');
    await screen.getByRole('button',{name:/Phone & Email Security/}).click();
    screen=await assertDetailPage(page,'Phone & Email Security','Account');
    assert.match(await screen.innerText(),/3210/);
    await button(page,'Back to Account').click();
    await assertDetailPage(page,'Account','settings');
    await button(page,'Back to settings').click();

    await button(page,'Payments').click();
    screen=await assertDetailPage(page,'Payments','settings');
    await screen.getByRole('button',{name:/Wallet & Activity/}).click();
    assert.equal(await page.evaluate(()=>S.v),'wallet','Payments keeps real wallet activity reachable');
    await navigate(page,'settings');
    await button(page,'Privacy & Terms').click();
    screen=await assertDetailPage(page,'Privacy & Terms','settings');
    await screen.getByRole('button',{name:/Privacy & Blocked Users/}).click();
    screen=await assertDetailPage(page,'Privacy & Blocked Users','Privacy & Terms');
    assert.equal(await page.getByRole('checkbox',{name:'Discoverable profile',exact:true}).isChecked(),true);
    await audit(page,'Privacy drilldown');
    await button(page,'Back to Privacy & Terms').click();
    await assertDetailPage(page,'Privacy & Terms','settings');
    await button(page,'Back to settings').click();

    await button(page,'General').click();
    screen=await assertDetailPage(page,'General','settings');
    await screen.getByRole('button',{name:/Language & Region/}).click();
    await assertDetailPage(page,'Language & Region','General');
    await button(page,'Back to General').click();
    await assertDetailPage(page,'General','settings');
    await button(page,'Back to settings').click();
    await button(page,'About').click();
    screen=await assertDetailPage(page,'About','settings');
    assert.match(await screen.innerText(),/BinzoLive/);
    const version=await page.evaluate(()=>window.ZIMI_APP_VERSION);
    assert.ok((await screen.innerText()).includes(version),'About shows the shipped app version');
    await button(page,'Back to settings').click();
    assert.equal(await page.getByRole('button',{name:/^Become a Host$/i}).count(),1,'Members retain their application entry');

    await button(page,'Add coins').click();
    assert.equal(await page.evaluate(()=>S.v),'coins','Add coins opens the existing pack flow');
    assert.equal(await page.evaluate(()=>__sent.some(message=>message.type==='wallet.checkout')),false,'Opening coin packs never starts payment');
    await navigate(page,'settings');
    await page.locator('#nav [data-tab="home"]').click();
    assert.equal(await page.evaluate(()=>S.v),'home');
    await navigate(page,'settings');
    await button(page,'Open your profile').click();
    assert.equal(await page.evaluate(()=>S.v),'profile');

    await navigate(page,'settings');
    const darkMode=()=>page.getByRole('switch',{name:'Dark Mode',exact:true});
    const canvas=target=>target.evaluate(()=>({mode:document.documentElement.dataset.theme,canvas:document.documentElement.dataset.canvas,body:getComputedStyle(document.body).backgroundColor,stored:localStorage.getItem('zimi.darkMode')}));
    assert.equal(await darkMode().getAttribute('aria-checked'),'false','Dark Mode starts off on a white canvas');
    await darkMode().click();
    assert.equal(await darkMode().getAttribute('aria-checked'),'true');
    assert.deepEqual(await canvas(page),{mode:'dark',canvas:'#000000',body:'rgb(0, 0, 0)',stored:'1'},'Dark Mode paints the canvas and the native chrome black, and is remembered');
    const accent=await page.evaluate(()=>{const probe=document.createElement('i');probe.style.color='var(--accent)';document.body.append(probe);const value=getComputedStyle(probe).color;probe.remove();return value});
    const golden=()=>page.locator('.zp-wallet .zp-topup>span').evaluate(el=>{const style=getComputedStyle(el);return {gradient:style.backgroundImage.startsWith('linear-gradient')&&['rgb(255, 210, 70)','rgb(246, 166, 3)'].every(stop=>style.backgroundImage.includes(stop)),ink:style.color,weight:style.fontWeight,border:style.borderTopWidth,shadow:style.boxShadow}});
    assert.notEqual(accent,'rgb(255, 210, 70)');
    assert.deepEqual(await golden(),{gradient:true,ink:'rgb(58, 38, 0)',weight:'700',border:'0px',shadow:'none'},'The wallet action is the reference golden pill with bold dark text in Dark Mode, without a border or shadow');
    const relaunched=await context.newPage();
    await relaunched.route('https://**/*',route=>route.abort());
    await relaunched.goto(pathToFileURL(path.join(root,'assets/aurora.html')).href+'?role=sender');
    assert.equal((await canvas(relaunched)).mode,'dark','The next launch opens in Dark Mode');
    await relaunched.close();
    await darkMode().click();
    assert.deepEqual(await canvas(page),{mode:'light',canvas:'#ffffff',body:'rgb(255, 255, 255)',stored:'0'},'Turning Dark Mode off restores the white canvas');
    const visualSettings=async role=>{
      const theme=await page.evaluate(()=>document.documentElement.dataset.themeId);
      for(const mode of ['light','dark'])for(const width of [320,390]){
        await page.setViewportSize({width,height:844});await page.evaluate(dark=>ZimiThemes.setDark(dark),mode==='dark');await navigate(page,'settings');
        await assertRootSettings(page);await audit(page,`${role} Settings ${mode} ${width}px`);
        assert.equal(await page.evaluate(()=>document.documentElement.dataset.themeId),theme,'Settings and Dark Mode preserve the account theme');
        assert.equal(await page.locator('.zp-simple-settings').evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'The Settings content fits a narrow screen');
        assert.deepEqual(await page.locator('.zp-wallet .zp-topup').evaluate(el=>({background:getComputedStyle(el).backgroundColor,hitHeight:el.getBoundingClientRect().height,pillHeight:el.firstElementChild.getBoundingClientRect().height})),{background:'rgba(0, 0, 0, 0)',hitHeight:44,pillHeight:38},'Only the 38px pill is painted; its larger touch target stays transparent');
        await page.locator('#scroll-root').evaluate(el=>el.scrollTop=0);
        await page.screenshot({path:path.join(shots,`settings-${role}-${width}-${mode}.png`)});
      }
    };
    await visualSettings('member');
    const host={...member,user:{...member.user,id:'507f1f77bcf86cd799439009',name:'Mira Creator',role:'host',serverRole:'host',hostStatus:'approved',isVerifiedHost:true},verification:'verified'};
    await receive(page,'session',host);
    await receive(page,'host.access',{approved:true,role:'host',serverRole:'host',hostStatus:'approved',verified:true,checking:false});
    await receive(page,'data.profileSettings',{...summary,profile:{...summary.profile,...host.user}});
    await receive(page,'wallet.balance',{coins:99999,currency:'diamonds',earningsPaise:123450,reservedPaise:5000,minimumWithdrawalPaise:50000,withdrawalsEnabled:true,diamondScale:1000000,diamondUnits:6172500000,reservedDiamondUnits:250000000});
    await navigate(page,'settings');
    assert.equal(await page.locator('.zp-wallet h2').innerText(),'Diamond balance');
    assert.equal(await page.locator('.zp-balance strong').innerText(),'6,172.5','Host Settings renders exact server diamond units, never Coins or an assumed conversion');
    assert.deepEqual(await walletLayout(page),{icon:'diamond',iconSize:[36,36],iconLeads:true,gap:12,stacked:true,inkBalance:true,pill:{height:38,centered:true,rightInset:16,lead:'\u20b9',leadFirst:true,leadHidden:'true'}},'The accent gem leads the Diamond balance, and Withdraw starts with a rupee sign like the reference');
    assert.equal(await page.locator('.zp-wallet-icon>svg').evaluate(gem=>{const probe=document.createElement('i');probe.style.color='var(--accent)';gem.parentElement.append(probe);const accent=getComputedStyle(probe).color;probe.remove();return getComputedStyle(gem).color===accent}),true,'The gem follows the account theme accent');
    assert.deepEqual(await golden(),{gradient:true,ink:'rgb(58, 38, 0)',weight:'700',border:'0px',shadow:'none'},'Withdraw uses the same golden action');
    assert.equal(await button(page,'Add coins').count(),0);
    assert.equal(await settings.getByRole('button',{name:/^Refer a Friend/}).count(),0,'Host Settings omits member Coin promotions');
    assert.equal(await button(page,'Withdraw').count(),1);
    await receive(page,'data.themes',await page.evaluate(()=>({items:[ZThemeOriginal,ZThemeRose],selectedThemeId:ZThemeRose.id,premium:{active:false}})));
    await visualSettings('host');
    await button(page,'Withdraw').click();
    assert.equal(await page.evaluate(()=>S.v),'payout','Withdraw opens the existing host payout flow');
    assert.equal(await page.evaluate(()=>__sent.some(message=>message.type==='payout.request')),false,'Opening Withdraw never submits a payout');
    assert.deepEqual(errors,[],'No browser or bridge errors');
    console.log('PASS simple Settings: no root Back/header, accessible title, retained detail Back/native tabs, unboxed rows, live member Coins/Add coins and host Diamonds/Withdraw, remembered Dark Mode, account themes and 320/390 light/dark screenshots');
  } finally { await browser.close() }
})().catch(error=>{console.error(error);process.exitCode=1});
