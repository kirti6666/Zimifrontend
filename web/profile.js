/* Account settings use server summaries; sample identities exist only in preview. */
const ZProfile={data:null,requested:false,error:'',dialog:'',detailStack:[],detailReturn:'settings',draft:{},saving:false,saveError:'',requestId:0,privacyBusy:false,blocked:[],blockedTotal:0,blockedPage:1,blockBusy:'',wallet:null};
const zpIcons={
  stats:'<path d="M4 3v18h17M8 17v-5M13 17V8M18 17V4"/>',
  qr:'<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM20 13v3M13 20h3v-2M19 19h2v2h-2zM12 3v2M3 12h3M9 12h4v3M12 8v2M17 12h4"/>',
  edit:'<path d="m16 3 5 5M4 15 16 3l5 5L9 20l-6 1zM4 15l5 5"/>',
  camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M17 5a3 3 0 0 1 0 6M19 15a5 5 0 0 1 3 5"/>',
  follow:'<circle cx="9" cy="7" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M19 8v8M15 12h8"/>',
  wallet:'<path d="M3 5h17v16H3zM3 5V3h14v2M15 10h7v6h-7zM18 13h1"/>',
  cash:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 9v6M19 9v6"/>',
  language:'<path d="M2 5h12M8 2v3M4 5c0 6 7 10 9 11M12 5c0 5-5 10-10 12M13 22l5-13 5 13M15 18h6"/>',
  location:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  shield:'<path d="m12 2 9 4-1 8c-1 4-8 8-8 8s-7-4-8-8L3 6zM12 3v17"/>',
  badge:'<rect x="4" y="5" width="16" height="17" rx="2"/><path d="M9 2h6v6H9zM8 13h8M8 17h5"/>',
  moon:'<path d="M20 15A9 9 0 0 1 9 4 9 9 0 1 0 20 15Z"/>',
  help:'<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 8a3 3 0 1 1 4 3c-1 1-1 2-1 3M12 18h.01"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  logout:'<path d="M10 3H3v18h7M8 12h14m-5-5 5 5-5 5"/>',
  mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 5 10 8 10-8"/>',
  trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
};
function zi(name,size=20){return zpIcons[name]?`<svg class="zi-icon" data-icon="${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${zpIcons[name]}</svg>`:hi(name,size)}
function zpNumber(value){return new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(Math.max(0,Number(value)||0))}
function zpMoney(value){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2}).format((Number(value)||0)/100)}
function zpActive(){return ['profile','settings','settings-detail'].includes(S.v)}
function zpPending(){return !DEMO&&contentPending('profileSettings')}
function zpLoad(){if(DEMO)return;ZProfile.requested=true;ZProfile.error='';contentStart('profileSettings');Native.send('profile.settings.load');if(S.v==='settings-detail')zpPaintDialog();else if(zpActive())r()}
ZimiPullRefresh.register('settings',{refresh:()=>{zpLoad();contentRetry('wallet')},busy:()=>zpPending()||contentPending('wallet')});
function zpRow(icon,title,action,extra=''){return `<button type="button" class="zp-row" onclick="${action}"><span class="zp-row-icon">${zi(icon,18)}</span><span class="zp-row-text"><b>${title}</b></span>${extra}<span class="zp-chevron" aria-hidden="true">›</span></button>`}
function zpIdentity(){
  const data=ZProfile.data,p=data?.profile||{},stats=data?.stats||{},standing=data?.standing||{},name=p.name||S.user?.name||me.n||'Your profile',bio=p.bio??S.user?.about??me.about,city=p.city??S.user?.city??me.c,id=S.user?.id||p.id||'',avatar=S.avatarData||(DEMO?OB_MEDIA[0]:''),approved=isApprovedHost();
  return `<section class="zp-identity" aria-label="Your profile">
    <div class="zp-cover"><span class="zp-card-label">${hi('sparkle',14)} YOUR BINZOLIVE SPACE</span><span class="zp-account-type">${approved?hi('verified',13):zi('people',13)} ${approved?'Verified creator':'Personal account'}</span></div>
    <div class="zp-identity-body"><div class="zp-person"><button class="zp-avatar" onclick="zpGo('editprofile')" aria-label="Change profile photo">${imageSrc(avatar)?`<img class="zh-photo-pending" src="${imageSrc(avatar)}" alt="${esc(name)}" data-face="${faceKind(me)}">`:face(me)}${approved?`<span class="zp-verified" aria-label="Verified Host">${hi('verified',15)}</span>`:''}<span class="zp-camera">${zi('camera',14)}</span></button><div class="zp-person-text"><h2>${esc(name)}</h2><p class="zp-id">${id?'ID · '+esc(id.slice(-8)):'Your BinzoLive account'}${standing.level?` · Level ${zpNumber(standing.level)}`:''}${standing.crown?` · <span class="zp-crown">${ci('crown',12)}Crown</span>`:''}</p><p>${zi('location',12)} ${esc(city||'Add your location')}</p></div></div>
    <div class="zp-bio">${esc(bio||'A little about you goes a long way. Add your introduction in Edit profile.')}</div>
    <div class="zp-stats">${[['people','Fans',stats.fans],['follow','Following',stats.following],['gift','Gifts sent',stats.giftsSent],['gift','Gifts received',stats.giftsReceived]].map(([icon,label,value])=>`<div>${zi(icon,14)}<b>${zpPending()?skeletonLine('34px',18):ZProfile.error?'—':zpNumber(value)}</b><span>${label}</span></div>`).join('')}</div>
    <button type="button" class="zp-edit-profile" onclick="zpGo('editprofile')">${zi('edit',16)} Edit profile ${hi('arrow',16)}</button>
    <button type="button" class="zp-edit-profile zp-public-view" onclick="zpViewPublic()">${hi('eye',16)} View as others see it ${hi('arrow',16)}</button></div></section>`;
}
function zpWallet(){
  if(isHostWallet()){
    const wallet=diamondOwnWallet(),checking=!!window.ZimiHostAccess?.checking(),error=ContentLoading.wallet.error,
      loading=checking||contentPending('wallet')||(!wallet&&!error),ready=!loading&&!error&&diamondReady(wallet),
      units=Number.isSafeInteger(wallet?.profileDiamondUnits)&&wallet.profileDiamondUnits>=0?wallet.profileDiamondUnits:wallet?.diamondUnits;
    const amount=loading?`<span class="zh-skeleton" role="status" aria-label="Loading diamond balance" aria-busy="true">${skeletonLine('110px',24)}</span>`:ready?diamondFormat(units):'—';
    return `<section class="zp-wallet" aria-label="Wallet balance"><div class="zp-wallet-top"><span class="zp-wallet-icon">${zpGemIcon(36)}</span><div class="zp-wallet-copy"><h2>Diamond balance</h2><div class="zp-balance"><strong>${amount}</strong></div></div>${isApprovedHost()?`<button type="button" class="zp-topup" onclick="zpGo('payout')"><span><i aria-hidden="true">&#8377;</i>Withdraw</span></button>`:''}</div>${!loading&&!ready?`<p class="zp-wallet-note" ${error?'role="alert"':''}>${esc(error||'Diamond balance unavailable.')} <button type="button" onclick="contentRetry('wallet')">Retry</button></p>`:''}</section>`;
  }
  return `<section class="zp-wallet" aria-label="Wallet balance"><div class="zp-wallet-top"><span class="zp-wallet-icon">${coinIcon(36)}</span><div class="zp-wallet-copy"><h2>Coin balance</h2><div class="zp-balance"><strong>${contentBalance()}</strong></div></div><button type="button" class="zp-topup" onclick="zpGo('coins')"><span>${hi('plus',15)}Add coins</span></button></div></section>`;
}
/* The faceted gem from the user's Settings reference: the pavilion is the theme
   accent, with lighter crown, table and centre facets. */
function zpGemIcon(size=36){
  return `<svg class="zi-icon zp-gem" data-icon="diamond" width="${size}" height="${size}" viewBox="0 0 36 36" aria-hidden="true"><path d="M9 5h18l6 8.5L18 31 3 13.5z" fill="currentColor"/><path d="M9 5h18l6 8.5H3z" fill="#fff" fill-opacity=".28"/><path d="M10.5 5h15l-3 8.5h-9z" fill="#fff" fill-opacity=".3"/><path d="M14 13.5h8L18 31z" fill="#fff" fill-opacity=".22"/></svg>`;
}
function zpAccountSummary(){
  const p=ZProfile.data?.profile||{},name=p.name||S.user?.name||me.n||'Your profile',avatar=S.avatarData||(DEMO?OB_MEDIA[0]:''),stats=ZProfile.data?.stats||{};
  return `<button type="button" class="zp-account-summary" onclick="zpGo('profile')" aria-label="Open your profile"><span class="zp-summary-avatar">${zi('user',22)}${imageSrc(avatar)?`<img class="zh-photo-pending" src="${imageSrc(avatar)}" alt="" data-face="${faceKind(me)}" onerror="this.remove()">`:''}</span><span class="zp-summary-copy"><b>${esc(name)}</b><span class="zp-summary-stats">${zpPending()?skeletonLine('115px',12):ZProfile.error?'Account details unavailable':[['gift','Gifts received',stats.giftsReceived],['people','Fans',stats.fans],['follow','Following',stats.following]].map(([icon,label,value])=>`<span aria-label="${label}: ${zpNumber(value)}">${zi(icon,14)} ${zpNumber(value)}</span>`).join('')}</span></span>${hi('chev',20)}</button>`;
}
function zpSettingsRows(){
  // Refer a Friend leads the list; its page explains the code and the rewards.
  return `<section class="zp-simple-section" aria-label="Settings">${isHostWallet()?'':zpSimpleRow('gift','Refer a Friend &amp; Earn 1,000 Coins',"zpClose();window.ZimiReferral.open('settings')")}${zpSimpleRow('user','Account',"zpOpen('account')")}${zpSimpleRow('wallet','Payments',"zpOpen('payments')")}${zpSimpleRow('lock','Privacy & Terms',"zpOpen('privacy-menu')")}${zpSimpleRow('set','General',"zpOpen('general')")}${zpDarkModeRow()}${isApprovedHost()?zpSimpleRow('people','Creator tools',"zpOpen('creator')"):zpSimpleRow('badge','Become a Host',"zpClose();ZimiAgency.open('settings')")}${zpSimpleRow('help','Help & support',"zpClose();ZimiSupport.open('settings')")}${zpSimpleRow('info','About',"zpOpen('about')")}</section><button type="button" class="zp-simple-logout" onclick="zpOpen('logout')">Log out</button>`;
}
/* Dark Mode is a device setting: it switches the canvas and keeps the account theme's accent. */
function zpDarkModeRow(){const on=!!window.ZimiThemes?.dark();return `<button type="button" class="zp-simple-row zp-toggle-row" role="switch" aria-checked="${on}" onclick="zpDarkMode()"><span class="zp-simple-icon">${zi('moon',25)}</span><span>Dark Mode</span><span class="zp-switch ${on?'is-on':''}" aria-hidden="true"><i></i></span></button>`}
function zpDarkMode(){if(!window.ZimiThemes)return;window.ZimiThemes.setDark(!window.ZimiThemes.dark());r();document.querySelector('.zp-toggle-row')?.focus({preventScroll:true})}
function zpSimpleRow(icon,title,action){return `<button type="button" class="zp-simple-row" onclick="${action}"><span class="zp-simple-icon">${zi(icon,25)}</span><span>${title}</span></button>`}
function zpMenuRows(kind){
  const rows={
    account:()=>zpRow('user','Edit profile',"zpGo('editprofile')")+(isApprovedHost()?zpRow('stats','Statistics',"ZimiHostStatistics.open()"):'')+zpRow('shield','Phone & Email Security',"zpOpen('security')")+zpRow('qr','Account ID & QR code',"zpOpen('identity')")+zpRow('logout','Deactivate account',"zpOpen('deactivate')")+zpRow('trash','Delete account',"zpOpen('delete')"),
    payments:()=>(isApprovedHost()?zpRow('cash','Withdraw',"zpGo('payout')"):'')+(isHostWallet()?zpRow('shield','Payout verification',"zpClose();payoutKycOpen('settings')"):'')+zpRow('wallet','Wallet & Activity',"zpGo('wallet')")+zpRow('gift','Gift History',"zpOpen('gifts')")+(isHostWallet()?zpRow('cash','Withdrawal history',"zpGo('payout-history')"):''),
    'privacy-menu':()=>zpRow('lock','Privacy & Blocked Users',"zpOpen('privacy')")+zpRow('doc','Privacy Policy',"ZimiPrivacy.open()")+zpRow('shield','Community Guidelines',"zpOpen('guidelines')")+zpRow('doc','Terms of Service',"zlegal('terms')")+zpRow('shield','Child Safety Standards',"zlegal('child-safety')"),
    general:()=>zpRow('language','Language & Region',"zpOpen('language')")+zpRow('set','Appearance & Theme',"ztOpen()"),
    creator:()=>isApprovedHost()?zpRow('vid','1:1 Call Studio',"zpGo('setup')")+zpRow('people','My agency',"zpClose();ZimiAgency.open('settings')")+zpRow('badge','Creator Verification',"zpGo('kyc')"):'<p>Creator tools are available after your Host profile is activated.</p>'
  };
  return rows[kind]?`<div class="zp-settings-detail">${rows[kind]()}</div>`:'';
}
function zpScreen(){
  const unavailable=ZProfile.error||ContentLoading.profileSettings.error,settings=S.v==='settings';
  const profileContent=`${zpIdentity()}<div class="zp-profile-links">${zpRow('ph','Call history',"zpGo('calls')")}${zpRow('gift','Gift gallery',"zpOpen('gifts')")}</div><button type="button" class="zp-settings-link" onclick="zpGo('settings')">${hi('set',19)} Account settings ${hi('arrow',17)}</button>`;
  const settingsContent=`${zpAccountSummary()}${zpWallet()}${zpSettingsRows()}`;
  const heading=settings?`<h1 class="zp-sr-only">Settings</h1>`:`<div class="zp-heading"><div><h1>My profile</h1><p>A little more about you.</p></div><div class="zp-heading-actions"><button type="button" onclick="zpOpen('identity')" aria-label="Your BinzoLive QR code">${zi('qr',21)}</button></div></div>`;
  return `<div class="zp-page ${settings?'zp-settings-page zp-simple-settings':'zp-profile-page'}">${heading}${unavailable?`<div class="zh-error" role="alert">${esc(unavailable)}<button onclick="zpLoad()">Retry</button></div>`:''}${settings?settingsContent:profileContent}${settings?'':`<footer class="zp-footer"><span><img class="zp-footer-logo" src="${BRAND_LOGO}" alt="BinzoLive" width="61" height="24" decoding="async"></span><p>Made for connections · Version ${esc(window.ZIMI_APP_VERSION||'1.0.0')}</p>${DEMO?'<small>Design preview · Sample account</small>':''}</footer>`}</div>`
}
function zpGo(view){if(ZProfile.deactivating)return;zpClose();go(view)}
function zpPaymentsBack(){go('settings');zpOpen('payments')}
/* Opens your public profile, the same page other people see. */
function zpViewPublic(){const id=S.user?.id||ZProfile.data?.profile?.id;if(!id)return;zpClose();go(isApprovedHost()?'host':'user',id)}
// Asks Android again, or opens system settings once it stops asking.
function zpEnablePush(){if(!DEMO)Native.send('push.enable',{})}
function zpNotificationDraft(value){const p=value||{};return {calls:p.calls!==false,messages:p.messages!==false,likes:p.likes!==false,comments:p.comments!==false,gifts:p.gifts!==false,appUpdates:p.appUpdates!==false,liveAlerts:p.liveAlerts!==false,earningsAlerts:p.earningsAlerts===true,quietHours:{enabled:false,startHour:22,endHour:8,timeZone:'Asia/Kolkata',...p.quietHours}}}
function zpDraft(data){return {...data?.preferences,notificationPreferences:zpNotificationDraft(data?.preferences?.notificationPreferences),languages:[...(data?.profile?.languages||[])],city:data?.profile?.city||'',country:data?.profile?.country||'',...data?.privacy}}
function zpNotificationToggle(label,key){const p=ZProfile.draft.notificationPreferences;return zpToggle(label,`notificationPreferences.${key}`,p[key])}
function zpQuietHours(){const q=ZProfile.draft.notificationPreferences.quietHours,disabled=ZProfile.saving?'disabled':'',hours=selected=>Array.from({length:24},(_,hour)=>`<option value="${hour}" ${hour===selected?'selected':''}>${String(hour).padStart(2,'0')}:00</option>`).join('');let zones=['Asia/Kolkata','UTC'];try{zones=Intl.supportedValuesOf('timeZone')}catch{}zones=[...new Set([q.timeZone,...zones])];return `${zpToggle('Quiet hours (except calls)','notificationPreferences.quietHours.enabled',q.enabled)}<label class="zp-field">From<select aria-label="Quiet hours start" onchange="ZProfile.draft.notificationPreferences.quietHours.startHour=Number(this.value)" ${disabled}>${hours(q.startHour)}</select></label><label class="zp-field">Until<select aria-label="Quiet hours end" onchange="ZProfile.draft.notificationPreferences.quietHours.endHour=Number(this.value)" ${disabled}>${hours(q.endHour)}</select></label><label class="zp-field">Time zone<select aria-label="Quiet hours time zone" onchange="ZProfile.draft.notificationPreferences.quietHours.timeZone=this.value" ${disabled}>${zones.map(zone=>`<option value="${esc(zone)}" ${zone===q.timeZone?'selected':''}>${esc(zone.replaceAll('_',' '))}</option>`).join('')}</select></label>`}
function zpNotificationsContent(cap){const available=cap.pushNotifications===true&&cap.nativePushRegistered===true,blocked=cap.pushNotifications===true&&cap.nativePushStatus==='denied';return `${zpToggle('Push notifications','pushNotifications',ZProfile.draft.pushNotifications,!available)}${[['Calls','calls'],['Messages','messages'],['Likes','likes'],['Comments','comments'],['Gifts','gifts'],['App updates','appUpdates']].map(([label,key])=>zpNotificationToggle(label,key)).join('')}${!isApprovedHost()?zpNotificationToggle(window.ZIMI_LIVE_STREAMING_ENABLED?'Following creators going live':'Following creators coming online','liveAlerts'):''}${isApprovedHost()&&cap.earningsAlerts===true?zpNotificationToggle('Creator earning inspiration','earningsAlerts'):''}${zpQuietHours()}${zpSaveButton()}${available?'':blocked?'<p class="zp-note">Notifications are turned off for BinzoLive on this phone. Your updates are still in the notification inbox.</p><button class="zp-secondary" onclick="zpEnablePush()">Turn on notifications</button>':'<p class="zp-note">Push notifications are not available on this device yet. Your updates are available in the notification inbox.</p>'}<button class="zp-secondary" onclick="ZimiCallAlerts.prompt(\'settings\')">Calls when the app is closed</button><button class="zp-secondary" onclick="zpGo(\'notifications\')">Open notifications</button>`}
const zpTitles={account:'Account',payments:'Payments','privacy-menu':'Privacy & Terms','privacy-policy':'Privacy Policy',general:'General',creator:'Creator tools',about:'About',identity:'Your BinzoLive ID',language:'Language & Region',notifications:'Notification preferences',security:'Phone & Email Security',privacy:'Privacy & Blocked Users',gifts:'Gift History',earnings:'Your Earnings',help:'Help Center',guidelines:'Community Guidelines',logout:'Log Out',deactivate:'Deactivate account?',delete:'Delete account permanently?'};
function zpDetailTitle(kind=ZProfile.dialog){return zpTitles[kind]||'Your settings'}
function zpDetailTop(){if(window.zimiScrollTo)window.zimiScrollTo(0);else{const root=document.getElementById('scroll-root');if(root)root.scrollTop=0}}
function zpOpen(kind){
  if(ZProfile.deactivating)return;
  if(kind==='appearance'&&window.ZimiThemes)return window.ZimiThemes.open();
  const nested=S.v==='settings-detail'&&!!ZProfile.dialog;
  if(nested){if(ZProfile.dialog!==kind)ZProfile.detailStack.push(ZProfile.dialog)}
  else{ZProfile.detailReturn=S.v||'settings';ZProfile.detailStack=[]}
  ZProfile.dialog=kind;ZProfile.dialogLoading=!ZProfile.data||zpPending();ZProfile.saveError='';ZProfile.draft=zpDraft(ZProfile.data);
  if(S.v==='settings-detail')r();else go('settings-detail');zpDetailTop();
  if(['privacy','blocked'].includes(kind))zpBlockedLoad();
  if(kind==='gifts'&&!DEMO){contentStart('transactions');Native.send('data.reload');zpPaintDialog()}
}
function zpBack(){
  if(ZProfile.deactivating||ZProfile.saving||ZProfile.privacyBusy)return;
  const parent=ZProfile.detailStack.pop();
  if(parent){ZProfile.dialog=parent;ZProfile.dialogLoading=!ZProfile.data||zpPending();ZProfile.saveError='';ZProfile.draft=zpDraft(ZProfile.data);r();zpDetailTop();return}
  const target=ZProfile.detailReturn||'settings';zpClose();go(target)
}
function zpClose(force=false){if(ZProfile.deactivating&&!force)return;const el=document.getElementById('zp-dialog');if(el){el.close();el.remove()}ZProfile.dialog='';ZProfile.detailStack=[];ZProfile.detailReturn='settings';ZProfile.dialogLoading=false;ZProfile.saveError=''}
function zpToggle(label,key,on,disabled=false){return `<label class="zp-preference"><span>${label}</span><input type="checkbox" aria-label="${label}" ${on?'checked':''} ${disabled||ZProfile.saving||ZProfile.privacyBusy?'disabled':''} onchange="ZProfile.draft.${key}=this.checked"></label>`}
function zpSaveButton(action='zpSave()'){return `<button class="zp-save" onclick="${action}" ${ZProfile.saving||ZProfile.privacyBusy||zpPending()||!ZProfile.data?'disabled':''}>${ZProfile.saving||ZProfile.privacyBusy?'<span role="status" aria-label="Saving preferences">'+skeletonLine('100px',16)+'</span>':'Save preferences'}</button>`}
function zpDialogContent(kind){
  const d=ZProfile.data,p=d?.profile||{},draft=ZProfile.draft,cap=d?.capabilities||{};
  if(['account','payments','privacy-menu','general','creator'].includes(kind))return zpMenuRows(kind);
  if(kind==='privacy-policy')return ZimiPrivacy.render();
  if(kind==='about')return `<div class="zp-about"><img src="${BRAND_LOGO}" alt="BinzoLive" width="110"><h3>BinzoLive</h3><p>Video and voice calls.</p><span>Version ${esc(window.ZIMI_APP_VERSION||'1.0.0')}</span></div>`;
  if(['language','notifications','privacy','security'].includes(kind)&&(ZProfile.dialogLoading||!d))return ZProfile.error||ContentLoading.profileSettings.error?`<div class="zh-error" role="alert">${esc(ZProfile.error||ContentLoading.profileSettings.error)}<button onclick="zpLoad()">Retry</button></div>`:contentSkeleton('rows','Loading account settings',3);
  if(kind==='identity'){
    const id=S.user?.id||p.id||'',qr=id&&typeof qrcode==='function'?qrcode(0,'M'):null;if(qr){qr.addData('BinzoLive ID: '+id);qr.make()}
    return `${qr?`<div class="zp-qr" aria-label="QR code for your BinzoLive account ID">${qr.createSvgTag({cellSize:5,margin:20,scalable:true})}</div>`:''}<code class="zp-account-id">${esc(id||'Sign in to view your account ID')}</code><button class="zp-save" onclick="zpCopyId()" ${id?'':'disabled'}>Copy account ID</button>`;
  }
  if(kind==='language')return `<fieldset class="zp-languages"><legend>Spoken languages</legend>${[...new Set([...LANGS,...(p.languages||[])])].map((lang,index)=>`<label><input type="checkbox" data-zp-language="${index}" value="${esc(lang)}" ${draft.languages.includes(lang)?'checked':''} ${ZProfile.saving?'disabled':''} onchange="zpLanguage(this)"><span>${esc(lang)}</span></label>`).join('')}</fieldset><label class="zp-field">City / region<input maxlength="100" aria-label="City / region" value="${esc(draft.city)}" oninput="ZProfile.draft.city=this.value" ${ZProfile.saving?'disabled':''}></label><label class="zp-field">Country<input maxlength="100" autocomplete="country-name" aria-label="Country" value="${esc(draft.country)}" oninput="ZProfile.draft.country=this.value" ${ZProfile.saving?'disabled':''}></label>${zpSaveButton()}`;

  if(kind==='notifications')return zpNotificationsContent(cap);
  if(kind==='security')return `<div class="zp-detail"><span>Phone number</span><b>${esc(p.maskedPhone||'Not available')}</b><small>${p.isPhoneVerified?'Verified for sign-in':'Not verified'}</small></div><div class="zp-detail"><span>Contact email</span><b>${esc(S.user?.email||'Not added')}</b></div><p>Sign-in uses a one-time code sent to your registered phone. Never share your code with anyone.</p><button class="zp-secondary" onclick="zpOpen('logout')">Sign out of this device</button>`;
  if(kind==='privacy')return `${zpToggle('Discoverable profile','discoverable',draft.discoverable!==false)}${zpToggle('Show activity status','showActivity',draft.showActivity!==false)}${zpSaveButton('zpPrivacySave()')}<div class="zp-blocked-list" role="group" aria-label="Blocked accounts">${zpBlockedContent()}</div>`;
  if(kind==='gifts'){const surface=contentSurface('transactions','rows','Loading gift history');if(surface)return surface;const gifts=TXNS.filter(x=>x[3]==='gift');return gifts.length?`<div class="zp-history">${gifts.map(txRow).join('')}</div><button class="zp-secondary" onclick="zpGo('transactions')">All transactions</button>`:'<div class="zp-empty">'+hi('gift',34)+'<h3>No gifts yet</h3><p>Your gift transactions will appear here.</p></div>'}
  if(kind==='earnings'){if(!isApprovedHost())return '<p>Creator earnings are available after your Host profile is activated.</p>';return `<button class="zp-save" onclick="zpGo('payout')">View diamonds & withdraw</button><button class="zp-secondary" onclick="zpGo('transactions')">View earning history</button>`}
  if(kind==='help')return `<details open><summary>Getting started</summary><p>Explore creators and start a private 1:1 call with an available host.</p></details><details><summary>Coins & gifts</summary><p>Use Top Up to view current coin packs. Gift prices are shown before you send. Find completed payments and gifts in your transaction history.</p></details><details><summary>Becoming a creator</summary><p>Enter the personal one-time Host code shared by your Agency Owner. A valid code activates your Host profile after you confirm the agency. Users and approved Hosts can share photo posts.</p></details><details><summary>Staying safe</summary><p>Manage discovery, activity visibility and your blocked accounts in Privacy & Blocked Users.</p></details><button class="zp-secondary" onclick="zpOpen('privacy')">Privacy & blocked users</button>`;
  if(kind==='guidelines')return `<div class="zp-guidelines"><h3>Be kind. Be yourself.</h3><p>BinzoLive is for adults aged 18 and over. Respect other people’s boundaries and personal information.</p><h3>Keep connections safe</h3><p>Never share your sign-in code or payment details in a chat. Block or report accounts that make you uncomfortable: use Report on a profile, in a chat, on a post or comment, or after a call. Our safety team reviews every report.</p><h3>Never allowed</h3><p>Nudity or sexual content in public posts, any sexual content involving anyone under 18, harassment, hate, threats, scams and spam. We remove this content and may close accounts. Child sexual abuse material is reported to the authorities.</p><h3>Your creator account</h3><p>Agency Owner codes activate new Host profiles. Platform safety reviews and moderation decisions determine whether Host features remain available.</p></div>`;
  if(kind==='logout')return '<p>You’ll need a verification code to sign in again on this device.</p><button class="zp-save zp-danger" onclick="zpClose();logout()">Log out of this device</button><button class="zp-secondary" onclick="zpBack()">Stay signed in</button>';
  if(kind==='delete')return zdeleteContent();
  if(kind==='deactivate')return `<p>Your profile and posts will be hidden, active calls will end, and you’ll be signed out on all devices. Your wallet balance and account data are kept. Sign in again with a verification code to reactivate your account.</p><button type="button" class="zp-save zp-danger" onclick="zpDeactivate()" ${ZProfile.deactivating?'disabled':''}>${ZProfile.deactivating?'<span role="status" aria-label="Deactivating account">Deactivating…</span>':'Deactivate account'}</button><button type="button" class="zp-secondary" onclick="zpBack()" ${ZProfile.deactivating?'disabled':''}>Keep my account</button>`;
  return '';
}
function zpDetailBackLabel(){const parent=ZProfile.detailStack.at(-1),destinations={profile:'profile',settings:'settings',notifications:'notifications','official-chat':'Team Chat'};return `Back to ${parent?zpDetailTitle(parent):destinations[ZProfile.detailReturn]||'previous page'}`}
function zpDetailScreen(){
  if(!ZProfile.dialog){queueMicrotask(()=>{if(S.v==='settings-detail'&&!ZProfile.dialog)go(ZProfile.detailReturn||'settings')});return ''}
  const busy=ZProfile.deactivating||ZProfile.saving||ZProfile.privacyBusy;
  return `<section class="zp-page zp-settings-detail-page" id="zp-settings-detail" aria-labelledby="zp-detail-title" aria-busy="${busy}"><header class="zh-subheader zp-detail-header">${backButton('zpBack()',{label:zpDetailBackLabel(),attrs:busy?'disabled':''})}<h1 id="zp-detail-title">${zpDetailTitle()}</h1></header><div class="zp-detail-body" id="zp-settings-detail-body">${zpDialogContent(ZProfile.dialog)}${ZProfile.saveError?`<p class="zp-save-error" role="alert">${esc(ZProfile.saveError)}</p>`:''}</div></section>`
}
function zpPaintDialog(){
  const page=document.getElementById('zp-settings-detail'),body=document.getElementById('zp-settings-detail-body');if(!page||!body)return;
  const busy=ZProfile.deactivating||ZProfile.saving||ZProfile.privacyBusy;page.setAttribute('aria-busy',String(!!busy));
  const title=document.getElementById('zp-detail-title');if(title)title.textContent=zpDetailTitle();
  const back=page.querySelector('.zp-detail-header .zb-back');if(back){back.disabled=!!busy;back.setAttribute('aria-label',zpDetailBackLabel())}
  body.innerHTML=`${zpDialogContent(ZProfile.dialog)}${ZProfile.saveError?`<p class="zp-save-error" role="alert">${esc(ZProfile.saveError)}</p>`:''}`
}
function zpDeactivate(){
  if(ZProfile.deactivating)return;
  ZProfile.deactivating=true;ZProfile.saveError='';ZProfile.deactivateRequestId=++ZProfile.requestId;zpPaintDialog();
  if(DEMO){zpDeactivated({requestId:ZProfile.deactivateRequestId});return}
  Native.send('account.deactivate',{confirmed:true,requestId:ZProfile.deactivateRequestId});
}
function zpDeactivated(d){if(d.requestId!==ZProfile.deactivateRequestId)return;ZProfile.deactivating=false;zpReset();obResetSession('Your account is deactivated. Sign in to reactivate it.')}
Native.on('account.deactivated',zpDeactivated);
Native.on('account.deactivate.error',d=>{if(d.requestId!==ZProfile.deactivateRequestId)return;ZProfile.deactivating=false;ZProfile.saveError=d.message||'Could not deactivate your account. Please try again.';zpPaintDialog()});
function zpLanguage(input){const languages=ZProfile.draft.languages;if(input.checked){if(languages.length>=8){input.checked=false;appNotice('Choose up to 8 languages.');return}languages.push(input.value)}else ZProfile.draft.languages=languages.filter(x=>x!==input.value)}
function zpSave(){if(ZProfile.saving||!ZProfile.data)return;const d=ZProfile.draft,k=ZProfile.dialog,payload=k==='language'?{languages:d.languages,city:d.city.trim(),country:d.country.trim()}:k==='notifications'?{pushNotifications:!!d.pushNotifications,notificationPreferences:zpNotificationDraft(d.notificationPreferences)}:null;if(!payload)return;ZProfile.saveError='';ZProfile.saving=true;const requestId=++ZProfile.requestId;zpPaintDialog();if(DEMO){zpApply({...ZProfile.data,preferences:{...ZProfile.data.preferences,...payload},profile:{...ZProfile.data.profile,...(payload.languages?{languages:payload.languages,city:payload.city,country:payload.country}:{})}});ZProfile.saving=false;zpBack();appNotice('Preview preferences saved.');return}Native.send('profile.settings.save',{...payload,requestId})}
function zpPrivacySave(){if(ZProfile.privacyBusy)return;ZProfile.privacyBusy=true;ZProfile.saveError='';const data={discoverable:!!ZProfile.draft.discoverable,showActivity:!!ZProfile.draft.showActivity,requestId:++ZProfile.requestId};zpPaintDialog();if(DEMO){ZProfile.data.privacy={...ZProfile.data.privacy,...data};ZProfile.privacyBusy=false;zpBack();return}Native.send('privacy.save',data)}
function zpBlockedLoad(more=false){if(DEMO)return;const page=more?ZProfile.blockedPage+1:1;contentStart('blocked',{page});Native.send('blocked.load',{page});zpPaintDialog()}
function zpBlockedContent(){if(contentPending('blocked')&&ContentLoading.blocked.page===1)return contentSkeleton('rows','Loading blocked accounts',2);if(ContentLoading.blocked.error)return `<div class="zh-error" role="alert">${esc(ContentLoading.blocked.error)}<button onclick="zpBlockedLoad()">Retry</button></div>`;return `${ZProfile.blocked.length?`<div class="zp-blocked">${ZProfile.blocked.map(u=>`<div><span>${esc(u.name||'BinzoLive user')}</span><button onclick="zpUnblock('${domId(u.id)}')" ${ZProfile.blockBusy?'disabled':''}>${ZProfile.blockBusy===u.id?'Updating…':'Unblock'}</button></div>`).join('')}</div>`:'<p class="zp-note">No blocked accounts.</p>'}${contentPending('blocked')?contentSkeleton('rows','Loading more blocked accounts',1):ZProfile.blockedTotal>ZProfile.blocked.length?'<button class="zp-secondary" onclick="zpBlockedLoad(true)">Load more</button>':''}`}
function zpUnblock(id){if(ZProfile.blockBusy)return;ZProfile.blockBusy=id;ZProfile.saveError='';zpPaintDialog();if(DEMO){ZProfile.blocked=ZProfile.blocked.filter(u=>u.id!==id);ZProfile.blockBusy='';zpPaintDialog();return}Native.send('block.set',{id,blocked:false})}
async function zpCopyId(){const id=S.user?.id||ZProfile.data?.profile?.id;if(!id)return;try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(id);else{const field=document.createElement('textarea');field.value=id;document.getElementById('zp-settings-detail-body')?.append(field);field.select();const copied=document.execCommand('copy');field.remove();if(!copied)throw new Error('Copy unavailable')}appNotice('Account ID copied.')}catch{appNotice('Copy is unavailable. You can select the account ID above.')}}
function zpApply(data){
  ZProfile.data=data;
  if(S.user?.id===data.profile.id){
    Object.assign(S.user,{name:data.profile.name,about:data.profile.bio,city:data.profile.city,languages:[...data.profile.languages],...(typeof data.profile.country==='string'?{country:data.profile.country}:{})});
    Object.assign(me,{n:S.user.name,about:S.user.about,c:S.user.city,country:S.user.country||''});
    if(S.v!=='editprofile'){S.editName=me.n;S.editAbout=me.about;S.editCity=me.c;S.editCountry=me.country;}
  }
  ZProfile.error='';ZProfile.requested=true;Object.assign(ContentLoading.profileSettings,{loading:false,error:''});zpTheme()
}
let profileLocationOwner='';
function profileLocationPaint(){const button=document.getElementById('editdevice-location');if(!button)return;const busy=profileLocationOwner===S.user?.id;button.disabled=busy||!!S.profileSaving;button.setAttribute('aria-busy',String(busy));button.querySelector('span').textContent=busy?'Finding your city…':'Use device location'}
function profileLocationSync(){
  if(DEMO)return appNotice('Device location is available in the app.');
  if(!S.loggedIn||!S.user?.id||profileLocationOwner||S.profileSaving)return;
  profileLocationOwner=S.user.id;profileLocationPaint();Native.send('profile.location.sync',{});
}
Native.on('data.profileLocation',d=>{
  if(!S.loggedIn||d.userId!==S.user?.id)return;
  if(d.requested){profileLocationOwner='';profileLocationPaint()}
  if(d.status==='updated'&&typeof d.city==='string'&&typeof d.country==='string'){
    const updateCity=d.requested||S.v!=='editprofile'||(S.editCity||'')===(S.user.city||''),updateCountry=d.requested||S.v!=='editprofile'||(S.editCountry||'')===(S.user.country||'');
    Object.assign(S.user,{city:d.city,country:d.country});Object.assign(me,{c:d.city,country:d.country});
    if(ZProfile.data?.profile.id===d.userId)Object.assign(ZProfile.data.profile,{city:d.city,country:d.country});
    if(typeof Zu!=='undefined'&&Zu.id===d.userId&&Zu.profile)Object.assign(Zu.profile,{city:d.city,country:d.country});
    for(const [update,key,id,value]of [[updateCity,'editCity','editcity',d.city],[updateCountry,'editCountry','editcountry',d.country]])if(update){S[key]=value;const input=document.getElementById(id);if(input)input.value=value}
    if(typeof zuPaintLocation==='function'&&zuSelf())zuPaintLocation(zuPeer());
    if(d.requested)appNotice('City and country updated.');
  }else if(d.requested)appNotice(d.status==='denied'?'Allow location access in your device settings, then try again.':'Could not find your city. Please try again.');
});
for(const event of ['session.none','session.expired','session.restoring'])Native.on(event,()=>{profileLocationOwner=''});
for(const event of ['session','auth.ok'])Native.on(event,()=>{if(profileLocationOwner!==S.user?.id)profileLocationOwner=''});
function zpTheme(){if(window.ZimiThemes){window.ZimiThemes.apply();return}const mode=ZProfile.data?.preferences?.appearance||'dark',light=mode==='light'||(mode==='system'&&matchMedia('(prefers-color-scheme: light)').matches);document.documentElement.classList.toggle('zp-light',light);if(!['welcome','login'].includes(S.v)){document.documentElement.dataset.theme=light?'light':'dark';document.documentElement.dataset.canvas=light?'#fff5fa':'#210f1d'}}
window.ZimiProfile={render:zpScreen,theme:zpTheme};
window.ZimiHome.views.profile=zpScreen;window.ZimiHome.views.settings=zpScreen;window.ZimiHome.views['settings-detail']=zpDetailScreen;
const zpPreviousAfterRender=window.ZimiHome.afterRender;
window.ZimiHome.afterRender=()=>{zpPreviousAfterRender();profileLocationPaint();if(zpActive()&&ZProfile.dialog!=='privacy-policy'&&!ZProfile.requested&&!DEMO){ZProfile.requested=true;queueMicrotask(zpLoad)}};
document.addEventListener('aurora:navigate',()=>{if(S.v!=='settings-detail')zpClose()});
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',()=>{zpTheme()});
Native.on('data.profileSettings',data=>{zpApply(data);if(['profile','settings'].includes(S.v))r();if(ZProfile.dialog&&ZProfile.dialogLoading&&!ZProfile.saving&&!ZProfile.privacyBusy){ZProfile.dialogLoading=false;ZProfile.draft=zpDraft(data);zpPaintDialog()}else if(S.v==='settings-detail'&&!ZProfile.saving&&!ZProfile.privacyBusy&&!['language','privacy'].includes(ZProfile.dialog))zpPaintDialog()});
Native.on('profile.settings.saved',d=>{if(d.requestId!==ZProfile.requestId)return;const open=S.v==='settings-detail'&&!!ZProfile.dialog;zpApply(d.settings);ZProfile.saving=false;if(open)zpBack();appNotice('Preferences saved.')});
Native.on('profile.settings.error',d=>{if(d.requestId!==ZProfile.requestId)return;ZProfile.saving=false;ZProfile.saveError=d.message;zpPaintDialog()});
Native.on('privacy.saved',d=>{if(d.requestId!==ZProfile.requestId)return;const open=S.v==='settings-detail'&&ZProfile.dialog==='privacy';if(ZProfile.data)ZProfile.data.privacy=d.privacy;ZProfile.privacyBusy=false;if(open)zpBack();appNotice('Privacy settings saved.')});
Native.on('privacy.error',d=>{if(d.requestId!==ZProfile.requestId)return;ZProfile.privacyBusy=false;ZProfile.saveError=d.message;zpPaintDialog()});
Native.on('wallet.balance',d=>{ZProfile.wallet={...(ZProfile.wallet||{}),...d};if(ZProfile.dialog==='earnings')zpPaintDialog()});
Native.on('data.transactions',()=>{if(ZProfile.dialog==='gifts')zpPaintDialog()});
Native.on('data.blocked',d=>{ZProfile.blocked=d.page>1?[...ZProfile.blocked,...d.users.filter(u=>!ZProfile.blocked.some(x=>x.id===u.id))]:d.users;ZProfile.blockedTotal=d.total;ZProfile.blockedPage=d.page;Object.assign(ContentLoading.blocked,{loading:false,error:''});if(ZProfile.dialog==='privacy')zpPaintDialog()});
Native.on('block.error',d=>{if(ZProfile.blockBusy!==d.id)return;ZProfile.blockBusy='';ZProfile.saveError=d.message;zpPaintDialog()});
Native.on('block.saved',()=>{ZProfile.blockBusy='';zpBlockedLoad()});
Native.on('data.loading',d=>{if(d.resource==='transactions'&&ZProfile.dialog==='gifts')zpPaintDialog();if(['profileSettings','blocked'].includes(d.resource)){if(d.resource==='profileSettings'){ZProfile.requested=true;ZProfile.error=d.error||'';}if(['profile','settings'].includes(S.v))r();if(ZProfile.dialog&&!ZProfile.saving&&!ZProfile.privacyBusy&&(ZProfile.dialogLoading||d.resource==='blocked'))zpPaintDialog()}});
Native.on('operation.error',d=>{if(d.action==='block.set'){ZProfile.blockBusy='';ZProfile.saveError=d.message;zpPaintDialog()}if(d.action==='profile.settings.load'){ZProfile.error=d.message;Object.assign(ContentLoading.profileSettings,{loading:false,error:d.message});if(['profile','settings'].includes(S.v))r();zpPaintDialog()}});
function zpReset(){zpClose(true);Object.assign(ZProfile,{data:null,requested:false,error:'',dialog:'',detailStack:[],detailReturn:'settings',draft:{},saving:false,saveError:'',privacyBusy:false,deactivating:false,deactivateRequestId:null,blocked:[],blockedTotal:0,blockedPage:1,blockBusy:'',wallet:null});ZProfile.requestId++;zpTheme()}
Native.on('session.none',zpReset);Native.on('session.expired',zpReset);
Native.on('session',d=>{if(ZProfile.data?.profile.id!==d.user?.id)zpReset()});
Native.on('profile.account',d=>{if(ZProfile.data?.profile.id!==d.user?.id)return;const u=d.user;Object.assign(ZProfile.data.profile,{name:u.name,bio:u.about,city:u.city,country:u.country||'',languages:u.languages||[]});if(['profile','settings'].includes(S.v))r();else if(S.v==='settings-detail'&&!['language','privacy','notifications'].includes(ZProfile.dialog))zpPaintDialog()});
Native.on('profile.saved',d=>{if(!d.onboarding&&d.account){if(ZProfile.data)Object.assign(ZProfile.data.profile,{name:d.account.user.name,bio:d.account.user.about,city:d.account.user.city,country:d.account.user.country||'',languages:d.account.user.languages||[]});if(['profile','settings'].includes(S.v))r();else if(S.v==='settings-detail'&&!['language','privacy','notifications'].includes(ZProfile.dialog))zpPaintDialog()}});
window.addEventListener('zimi:host-access',()=>{if(!isApprovedHost()&&['earnings','creator'].includes(ZProfile.dialog)){if(S.v==='settings-detail')zpBack();else zpClose()}if(['profile','settings'].includes(S.v))r()});
if(DEMO){ZProfile.data={profile:{id:'demo-aditi-rao',name:'Aditi Rao',bio:'Old Hindi songs, long walks and longer conversations.',city:'Pune, Maharashtra',languages:['Hindi','English','Marathi'],maskedPhone:'+91 •••••• 0010',isPhoneVerified:true},stats:{fans:12400,following:458,giftsSent:24,giftsReceived:149},standing:{level:7,crown:true},preferences:{pushNotifications:true,matchCategory:'Music',appearance:'dark'},privacy:{discoverable:true,showActivity:true,allowRequests:true},categories:['Music','Talk','Gaming','Dance','Comedy','Fitness','Astrology'],capabilities:{pushNotifications:false,nativePushRegistered:false,nativePushStatus:'unavailable',liveAlerts:false,interfaceLanguages:['en'],currency:'INR'}};ZProfile.wallet={earningsPaise:184250,reservedPaise:0};ZProfile.requested=true;Object.assign(me,{n:'Aditi Rao',c:'Pune, Maharashtra',about:ZProfile.data.profile.bio});S.editName=me.n;S.editCity=me.c;S.editAbout=me.about;S.avatarData=OB_MEDIA[0]}
