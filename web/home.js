/* Home surfaces use the same authenticated bridge as the rest of the app.
   Preview people, activity and balances exist only in the DEMO build. */
const Home = {
  loaded: DEMO, loading: false, loadingMore: false, error: '', filter: 'popular', dashboardFilter: 'popular', region: '', page: 1, firstPageIds:[], queryKey:'popular||',
  searchLoading:false, searchMore:false, searchError:'', searchMoreError:'', searchRequestPage:0, searchRequestKey:'', searchHasMore:false, searchPaginationStopped:false, searchRows:[], searchPage:1, searchTotal:0, searchQuery:'', searchResultFilter:'all', searchFilter:'all',
  hosts: [], stage: [], featured: null, total: 0, pageLimit: 20, hasMore: false, paginationStopped: false, categories: ['Music','Talk','Gaming','Dance','Comedy','Fitness','Astrology'],
  broadcasterCount: 0, availableCount: 0, speedMatchEnabled: true, bonus: null,
  notifications: [], unreadCount: 0, gifts: [], packs: [], paymentsAvailable: false,
  matching: false, giftTo: null, giftBusy: false, claiming: false,
  stream: null, hosting: false, streamBusy: false, dashboardCall: null, dashboardSetup: null, messages: [], mediaStatus: '',
  preparingCall: false, preparingVoice: false,
  checkout: null, checkoutBusy: false, packId: '', notifyLoading: false
};
const homeIcons = {
  // Default profile: the shoulders run past the bottom so the round avatar
  // clips them into its edge, never a flat-cut bust.
  'person-fill':'<circle cx="12" cy="9.5" r="4.75"/><path d="M3 25c0-5.5 4-8.5 9-8.5s9 3 9 8.5z"/>',
  signal:'<path d="M4 20v-3"/><path d="M9 20v-7"/><path d="M14 20V9"/><path d="M19 20V4"/>',
  tune:'<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  pause:'<path d="M8 5v14M16 5v14"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  minus:'<path d="M5 12h14"/>',
  checks:'<path d="m2 12 5 5L18 6M10 15l2 2L23 6"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  house:'<path d="M4 10.2a2 2 0 0 1 .72-1.54l6-5.06a2 2 0 0 1 2.56 0l6 5.06a2 2 0 0 1 .72 1.54V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M9.5 21v-5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V21"/>',
  explore:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>',
  bolt:'<path d="m13 2-8 12h6l-1 8 9-13h-6z"/>',
  music:'<path d="M9 17V5l11-2v12M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
  bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 21h4M12 2v2"/>',
  play:'<path d="m9 5 10 7-10 7z"/>',
  verified:'<path d="m12 2 3 3 4 .4.6 4L22 12l-2.4 2.6-.6 4-4 .4-3 3-3-3-4-.4-.6-4L2 12l2.4-2.6.6-4L9 5z"/><path d="m8 12 3 3 5-6"/>',
  rings:'<circle cx="14" cy="12" r="7"/><path d="M6 5a8 8 0 0 0 0 14"/>',
  gift:'<path d="M3 9h18v5H3zM5 14v7h14v-7M12 9v12M12 9C3 9 5 1 9 4l3 5Zm0 0c9 0 7-8 3-5z"/>',
  pulse:'<circle cx="12" cy="12" r="9"/><path d="M16 17a6 6 0 1 1 2-5c0 4-5 4-5 1V9m0 0a3 3 0 1 0 0 5"/>',
  broadcast:'<rect x="2" y="5" width="14" height="15" rx="2"/><path d="m16 10 6-4v13l-6-4M9 8v9M5 12.5h8"/>',
  trophy:'<path fill="currentColor" d="M7 3.5h10V9a5 5 0 0 1-10 0z"/><path d="M7 5.5H4.5V7a3 3 0 0 0 3 3M17 5.5h2.5V7a3 3 0 0 1-3 3M12 14v4.5M8.5 20.5h7"/>',
  crown:'<path fill="currentColor" stroke="none" d="M3.2 7.4a1 1 0 0 1 1.5-.9l3.8 2.7 2.6-5a1 1 0 0 1 1.8 0l2.6 5 3.8-2.7a1 1 0 0 1 1.5.9l-1.3 9.1h-15zM5 18h14v2H5z"/>',
  // Solid glyphs for the Notifications reference's system rows.
  'wallet-fill':'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M5.5 6h13A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-9A2.5 2.5 0 0 1 5.5 6Zm11 4.5a2.5 2.5 0 0 0 0 5H21v-5z"/><path fill="currentColor" stroke="none" d="M6.5 3.5h9A1.5 1.5 0 0 1 17 5H5a1.5 1.5 0 0 1 1.5-1.5Z"/><circle fill="currentColor" stroke="none" cx="16.75" cy="13" r="1.1"/>',
  'bell-fill':'<path fill="currentColor" stroke="none" d="M12 2.8a6.2 6.2 0 0 0-6.2 6.2v3.2c0 .6-.2 1.2-.6 1.6l-1.1 1.4A1 1 0 0 0 4.9 17h14.2a1 1 0 0 0 .8-1.6l-1.1-1.4c-.4-.4-.6-1-.6-1.6V9A6.2 6.2 0 0 0 12 2.8Zm-2.8 15.7a2.9 2.9 0 0 0 5.6 0z"/>',
  'update-fill':'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19Zm-1 4.75v5.6l-2.2-2.2-1.4 1.4 4.6 4.6 4.6-4.6-1.4-1.4-2.2 2.2v-5.6z"/>'
};
function hi(name,size=20){if(['coin','rings'].includes(name))return coinIcon(size);return `<svg class="zi-icon" data-icon="${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${homeIcons[name]||P[name]||P.star}</svg>`}
function homeCompact(value){const x=Math.max(0,Number(value)||0);return x>=1000?(x/1000).toFixed(x>=10000?0:1).replace(/\.0$/,'')+'k':n(x)}
function homeCreator(p){const h=hostFrom(p);return {...h,...('previewVideoUrl' in p?{video:videoSrc(p.previewVideoUrl)}:{}),verified:!!p.verified,about:p.about||'',stream:window.ZIMI_LIVE_STREAMING_ENABLED?p.stream||null:null,viewers:window.ZIMI_LIVE_STREAMING_ENABLED?p.stream?.viewers||0:0}}
function homeRemember(p){const h=homeCreator(p),old=H.find(x=>x.id===h.id);if(old)Object.assign(old,h);else H.push(h);return h}
function homeCover(h,priority=false){const src=imageSrc(h.coverUrl||h.avatarUrl);return src?`<img class="zh-photo zh-photo-pending" src="${src}" alt="${esc(h.n)}" data-face="${faceKind(h)}" data-face-wrap="zh-fallback" loading="${priority?'eager':'lazy'}" decoding="async">`:`<div class="zh-fallback">${face(h)}</div>`}
function homeCardCover(h){return homeCover({...h,coverUrl:h.creatorCardUrl||h.avatarUrl})}
/* A slot over the photo; card-video.js fills it with the host's video once the card is in view. */
function homeCardVideo(h){return h.video?`<span class="zh-card-video" data-video="${h.video}" aria-hidden="true"></span>`:''}
function homeVerified(h){return h.verified?`<span class="zh-verified" aria-label="Verified creator">${hi('verified',16)}</span>`:''}
function homeCountry(h){const country=typeof h.country==='string'?h.country.trim():'';return country.length<=100&&!/[\u0000-\u001f\u007f]/.test(country)?country:''}
// Country names to ISO codes, by the sign-in country list's English and device-language names and aliases.
let homeCountryCodes=null;
function homeCountryIso(country){
  if(!homeCountryCodes){homeCountryCodes=new Map();for(const {iso} of OB_COUNTRIES)for(const name of [iso,obCountryName(iso),obCountryName(iso,obEnglishNames),...(OB_COUNTRY_ALIASES[iso]||'').split(',')])if(name)homeCountryCodes.set(obFold(name),iso)}
  return homeCountryCodes.get(obFold(country))||'';
}
/* A rectangular flag, never a circle: India is drawn in CSS, so it looks the same on every device; other
   countries use the system flag. A country the list doesn't know shows its name instead. */
function homeFlag(country,className='',decorative=false){
  const iso=homeCountryIso(country);if(!iso)return '';
  const label=decorative?'aria-hidden="true"':`role="img" aria-label="${esc(obCountryName(iso,obEnglishNames))}"`;
  return iso==='IN'?`<span class="zh-flag zh-flag-in ${className}" ${label}></span>`:`<span class="zh-flag-emoji ${className}" ${label}>${obFlag(iso)}</span>`;
}
function homeCountryLabel(h){const country=homeCountry(h),flag=homeFlag(country);return country?`<span class="zh-creator-country ${flag?'has-flag':''}" data-creator-country title="${esc(country)}">${flag||esc(country)}</span>`:''}
function homeRate(h){return h.rate>0?`${hi('rings',13)} ${n(h.rate)} / min`:'Free'}
function homeBadge(h){return h.stream?'<span class="zh-badge zh-live"><i></i> LIVE</span>':h.available?`<span class="zh-badge zh-ready">${hi('bolt',11)} Ready 1:1</span>`:h.on?'<span class="zh-badge zh-offline zh-online"><i></i> Online</span>':'<span class="zh-badge zh-offline">Offline</span>'}
/* The Home header feeds, filtered and ordered on the server before pagination: Following
   lists saved follows, For You the creators not followed yet and New the latest creators. */
const HOME_FEEDS=[['following','Following'],['popular','Explore'],['foryou','For You'],['new','New']];
// The country chips. India is the only country for now; Popular shows every creator.
const HOME_REGIONS=[['','Popular'],['India','India']];
function homeRegionShown(){return Home.dashboardFilter!=='following'}
function homeFeedQuery(){
  if(S.v!=='home')return {mode:'popular'};
  const mode=HOME_FEEDS.some(([key])=>key===Home.dashboardFilter)?Home.dashboardFilter:'popular';
  return {mode,...(Home.region&&homeRegionShown()?{country:Home.region}:{})};
}
function homeFeedKey(query=homeFeedQuery()){return query.mode+'|'+(query.category||'')+'|'+(query.country||'')}
function homeLoad(more=false){
  if(!DEMO&&(Home.loading||contentPending('home'))&&more)return;
  Home.error='';Home.loadingMore=more;Home.loading=!DEMO;
  if(DEMO){Home.loaded=true;Home.loadingMore=false;r();return}
  const page=more?Home.page+1:1;
  contentStart('home',{page});
  const data={page,...homeFeedQuery()};Home.queryKey=homeFeedKey(data);
  Native.send('home.reload',data);r();
}
function homeContentPending(){return !DEMO&&(Home.loading||contentPending('home'))&&!Home.loadingMore&&!ContentLoading.home.background}
function homeContentError(){return !DEMO&&!ContentLoading.home.background&&(Home.error||ContentLoading.home.error)}
function homeRefreshNotice(){const error=ContentLoading.home.background&&ContentLoading.home.error;return error?`<div class="zh-error" role="status">${esc(error)}<button type="button" onclick="homeLoad()">Retry updates</button></div>`:''}

function homeFilter(value){Home.filter=value;homeLoad()}
function homeDashboardFilter(value){if(!HOME_FEEDS.some(([key])=>key===value)||value===Home.dashboardFilter)return;Home.dashboardFilter=value;homeLoad()}
function homeRegion(value){if(!HOME_REGIONS.some(([key])=>key===value)||value===Home.region)return;Home.region=value;homeLoad()}
function homeList(){return Home.hosts}
function homeFeedTabKey(event){
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const keys=HOME_FEEDS.map(([key])=>key),at=keys.indexOf(Home.dashboardFilter);
  const next=event.key==='Home'?keys[0]:event.key==='End'?keys.at(-1):keys[(at+(event.key==='ArrowRight'?1:-1)+keys.length)%keys.length];
  homeDashboardFilter(next);document.getElementById('home-tab-'+next)?.focus();
}
function homeHeader(){
  const tabs=HOME_FEEDS.map(([key,label])=>{
    const on=Home.dashboardFilter===key;
    return `<button type="button" id="home-tab-${key}" role="tab" aria-selected="${on}" aria-controls="home-feed-panel" tabindex="${on?'0':'-1'}" onclick="homeDashboardFilter('${key}')">${label}</button>`;
  }).join('');
  const trophy=window.ZIMI_CREATOR_LEADERBOARD_ENABLED
    ? `<button type="button" class="zh-icon zh-trophy" onclick="go('board')" aria-label="Leaderboard">${hi('trophy',27)}</button>` : '';
  return `<header class="zh-header zh-home-header">
    <div class="zh-feed-tabs" role="tablist" aria-label="Home feed" onkeydown="homeFeedTabKey(event)">${tabs}</div>
    <div class="zh-header-actions">
      <button type="button" class="zh-icon" onclick="go('search')" aria-label="${isApprovedHost()?'Search users':'Search creators'}">${hi('srch',25)}</button>
      ${trophy}<button type="button" class="zh-icon zh-bell" onclick="homeNotifications()" aria-label="Notifications">${hi('bell',25)}${Home.unreadCount?'<i aria-hidden="true"></i>':''}</button>
    </div>
  </header>`;
}
function homeRegionChips(){if(!homeRegionShown())return '';return `<div class="zh-region-chips" role="group" aria-label="Country">${HOME_REGIONS.map(([key,label])=>`<button type="button" aria-pressed="${Home.region===key}" onclick="homeRegion('${key}')">${key?homeFlag(key,'zh-flag-chip',true):''}<span>${label}</span></button>`).join('')}</div>`}
function homeNav(){
  const el=document.getElementById('nav');
  // Detail pages have their own Back action instead of the primary tabs.
  if(['notifications','themes','settings-detail','all-creators','board','refer','support','support-new','support-chat','official-chat'].includes(S.v)){el.style.display='none';el.replaceChildren();el.classList.remove('zh-nav');el.removeAttribute('role');el.removeAttribute('aria-label');return true}
  if(!['home','chats','profile','settings'].includes(S.v))return false;
  el.style.display='grid';el.classList.add('zh-nav');el.setAttribute('role','navigation');el.setAttribute('aria-label','Main navigation');
  const item=(v,label,icon)=>`<button type="button" data-tab="${v}" class="${S.v===v?'on':''}" ${S.v===v?'aria-current="page"':''} onclick="go('${v}')">${hi(icon,23)}<span>${label}</span>${v==='chats'&&(window.ZimiChats?window.ZimiChats.unread()>0:CH.some(c=>c[3]>0))?'<i class="zh-nav-dot"></i>':''}</button>`;
  const html=item('home','Home','house')+item('chats','Chat','chat')+item('profile','Profile','user')+item('settings','Settings','set');
  if(S.v==='home'&&window.ZimiHomeRender)window.ZimiHomeRender.render(el,html);else el.innerHTML=html;return true;
}
function homeStage(){if(!window.ZIMI_LIVE_STREAMING_ENABLED)return '';const rows=Home.stage.slice(0,12),pending=homeContentPending(),error=homeContentError();return `<section class="zh-stage" aria-label="Live creators"><div class="zh-section-title"><h2><i></i>Stage &amp; Live Calls</h2><span>${pending?skeletonLine('94px',10):error?'':homeCompact(Home.broadcasterCount)+' BROADCASTERS'}</span></div><div class="zh-stories">${isApprovedHost()?`<button class="zh-story zh-story-create" onclick="homeGoLive()"><span class="zh-story-ring">${hi('plus',24)}<i>${hi('vid',10)}</i></span><span>Go Live</span></button>`:''}${pending?contentSkeleton('stories','Loading live creators',4):error?'':rows.map(h=>`<button class="zh-story" onclick="homeOpen('${domId(h.id)}')" aria-label="${h.stream?'Watch':'Call'} ${esc(h.n)}"><span class="zh-story-ring ${h.stream?'':'zh-story-call'}">${homeCover(h)}<b>${h.stream?'LIVE':hi('ph',9)+' 1:1'}</b></span><span>${esc(first(h.n))}</span></button>`).join('')}${!pending&&!error&&!rows.length?'<span class="zh-stage-empty">Your next favourite creator is on the way.</span>':''}</div></section>`}

function homeFilters(){return ''}
function homeMatch(){if(homeContentPending())return `<div class="zh-match">${contentSkeleton('match','Loading video matches')}</div>`;if(homeContentError())return '';if(!Home.speedMatchEnabled)return '';return `<section class="zh-match"><div><h2>${hi('pulse',20)} Speed Video Pulse</h2><p>Find your next conversation.</p><div class="zh-available"><span class="zh-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>${homeCompact(Home.availableCount)} Available</div></div><button class="zh-primary" onclick="homeMatchNow()" ${Home.matching||!Home.availableCount?'disabled':''}>${hi('bolt',19)} ${Home.matching?'Finding…':'Match'}</button></section>`}
/* One square photo card for Home, All Creators and Search, like the reference: the status
   tag over the photo, then name and country flag, with the round video call button that is
   always active. Tapping the photo opens the profile; chat belongs on the profile. */
function homeTile(h){
  // The status tag shows real presence from the server, everywhere.
  const id=domId(h.id),live=S.v!=='home'&&!!h.stream,online=!!h.on;
  return `<article class="zh-creator-card" data-host-id="${esc(h.id)}">${homeCardCover(h)}${homeCardVideo(h)}<div class="zh-creator-shade"></div><button type="button" class="zh-creator-hit" aria-label="View ${esc(h.n)} profile" onclick="go('host','${id}')"></button><span class="zh-creator-status ${live?'is-live':''}">${live?'<i></i>LIVE':online?'<i></i>Online':'Offline'}</span><div class="zh-creator-bottom"><h3 class="zh-creator-name"><span>${esc(h.n)}</span>${homeCountryLabel(h)}</h3><button type="button" class="zh-creator-call" aria-label="Video call ${esc(h.n)}" onclick="homeCall('${id}')">${hi('vid',17)}</button></div></article>`;
}
function homeBonus(){if(!isApprovedHost())return '';if(homeContentPending())return contentSkeleton('rows','Loading creator rewards',1);if(homeContentError())return '';const b=Home.bonus;if(!b)return '';return `<aside class="zh-bonus"><span class="zh-bonus-icon">${hi('gift',20)}</span><div><h3>${esc(b.title)}</h3><p>${b.claimed?'Reward claimed':`+${n(b.rewardCoins)} coins · ${esc(b.description||`${Math.min(b.progress,b.target)} / ${b.target} completed`)}`}</p></div><button onclick="homeClaim()" ${b.claimed||Home.claiming?'disabled':''}>${b.claimed?'Claimed':Home.claiming?'…':b.progress>=b.target?'Claim':'View'}</button></aside>`}
// Like the reference, campaign banners rotate after the first two rows of hosts; a sponsored
// card sits further down, after ten hosts. A short grid keeps both below its hosts, never above.
const HOME_CAMPAIGN_AFTER=4,HOME_AD_AFTER=10;
function homeGridWithAd(cards,placement){
  const rows=[...cards],ad=window.ZimiAds?.card(placement)||'',campaigns=window.ZimiAds?.campaigns(placement)||'';
  if(ad)rows.splice(Math.min(HOME_AD_AFTER,cards.length),0,ad);
  if(campaigns)rows.splice(Math.min(HOME_CAMPAIGN_AFTER,cards.length),0,campaigns);
  return rows.join('');
}
function homeEmpty(){return `<div class="zh-empty">${hi('broadcast',34)}<h3>A little quiet right now</h3><p>${Home.filter==='instant'?'No creators are available for a call right now. Pull down to refresh.':'Try another category or come back for a conversation.'}</p></div>`}

function homeScreen(){return homeDashboard()}

function homeOpen(id){if(!window.ZIMI_LIVE_STREAMING_ENABLED){const h=g(id);if(!h)return;return h.available&&!isHost()?homeCall(id):go('host',id)}if(Home.pendingClose)return appNotice(Home.closeError||'Finishing the previous live session…');const h=g(id);if(!h)return;if(h.stream){Home.streamBusy=true;Home.stream=h.stream;Home.hosting=false;Home.messages=[];Home.mediaStatus='Joining live session…';S.h=id;go('live');if(DEMO){Home.streamBusy=false;Home.mediaStatus='Design preview';r()}else Native.send('stream.join',{streamId:h.stream.id})}else if(h.available)homeCall(id);else go('host',id)}
function homeCall(id,voice=false){const h=g(id);if(!h)return;if(!h.available&&!DEMO)return appNotice('This creator is not available for a call right now.');if(isHostWallet())return appNotice('Calls can be started from a user account.');if(typeof CallSetup!=='undefined'){CallSetup.peerId=id;CallSetup.mode=voice?'voice':'video';CallSetup.intent={peerId:id,mode:CallSetup.mode}}go('precall',id)}
function homeMatchNow(){if(Home.matching||!Home.availableCount)return;if(isHostWallet())return appNotice('Switch to a user account to match with a creator.');Home.matching=true;r();if(DEMO){const h=homeList().find(h=>h.available);Home.matching=false;if(h)homeCall(h.id);return}Native.send('call.match',Home.categories.includes(Home.filter)?{category:Home.filter}:{})}
function homeGoLive(){if(!window.ZIMI_LIVE_STREAMING_ENABLED)return appNotice('Live streaming is temporarily unavailable. Go online for 1:1 calls from your creator settings.');if(!isApprovedHost()){window.ZimiHostAccess.guard();return}if(Home.pendingClose)return appNotice(Home.closeError||'Finishing the previous live session…');go('broadcast')}
function homeClaim(){if(isHostWallet()){appNotice('Host call rewards are credited as diamonds. View your progress in Withdraw.');return}if(!isApprovedHost()){window.ZimiHostAccess.guard();return}const b=Home.bonus;if(!b||b.claimed||Home.claiming)return;if(b.progress<b.target){appNotice(`${b.description||b.title} · ${n(b.progress)} / ${n(b.target)} completed`);return}Home.claiming=true;r();if(DEMO){b.claimed=true;Home.claiming=false;S.bal+=b.rewardCoins;r();return}Native.send('awards.claim',{task:b.id})}
function homeNotifications(){return window.ZimiNotifications.open()}

function homeMarkRead(id){znUpdate(true,id?[id]:null,!id)}
function homeNotificationsView(){return znView()}

function homeTime(value){const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-IN',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
function homeRequestStreamClose(streamId,hosting){if(DEMO)return;Home.pendingClose={streamId,hosting};Home.closeError='';Native.send(hosting?'stream.end':'stream.leave',{streamId})}
function homeRetryStreamClose(){const pending=Home.pendingClose;if(pending)homeRequestStreamClose(pending.streamId,pending.hosting)}
function homeShowCloseError(){const el=document.getElementById('screen');if(Home.closeError&&Home.pendingClose&&['home','all-creators'].includes(S.v)&&el&&!el.querySelector('.zh-close-retry'))el.insertAdjacentHTML('afterbegin',`<div class="zh-error zh-close-retry" role="alert">${esc(Home.closeError)}<button onclick="homeRetryStreamClose()">Retry ending session</button></div>`)}
function homeBroadcast(){return `<section class="zh-broadcast"><span class="zh-eyebrow">YOUR STAGE IS READY</span><h1>Make it a moment.</h1><p>Share your world. Start a live conversation.</p><div class="zh-camera-preview"><video data-zimi-local autoplay muted playsinline></video><span>${hi('vid',38)}<b>${esc(Home.mediaStatus||'Camera preview')}</b></span></div><label>Give your live a title<input id="live-title" maxlength="120" placeholder="What’s happening today?" value="${esc(Home.draftTitle||'')}" oninput="Home.draftTitle=this.value"></label><label>Category<select id="live-category" onchange="Home.draftCategory=this.value">${Home.categories.map(c=>`<option ${Home.draftCategory===c?'selected':''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label><button class="zh-primary zh-full" onclick="homeStartStream()" ${Home.streamBusy?'disabled':''}>${hi('broadcast',21)} ${Home.streamBusy?'Starting…':'Go Live'}</button><button class="zh-soft zh-full" onclick="go('setup')">${hi('ph',17)} Go online for 1-on-1 calls</button></section>`}
async function homeStartStream(){if(!window.ZIMI_LIVE_STREAMING_ENABLED)return homeGoLive();if(!isApprovedHost()){window.ZimiHostAccess.guard();return}if(Home.streamBusy)return;const title=(Home.draftTitle||'').trim();if(!title)return appNotice('Add a title for your live session.');Home.streamBusy=true;S.mic=1;S.cam=1;r();try{if(!DEMO)await window.ZimiMedia.prepare(true);if(S.v!=='broadcast'||!isApprovedHost()){window.ZimiMedia?.stop();Home.streamBusy=false;return}if(DEMO){Home.stream={id:'preview-live',title,category:Home.draftCategory||Home.categories[0],kind:'video',viewers:0};Home.hosting=true;Home.streamBusy=false;Home.mediaStatus='Design preview';go('live')}else Native.send('stream.start',{title,category:Home.draftCategory||Home.categories[0],kind:'video'})}catch(e){Home.streamBusy=false;Home.mediaStatus=e.message;r();appNotice(e.message)}}
function homeLive(){if(window.zrLive)return zrLive();const stream=Home.stream;if(!stream)return '<div class="zh-empty">This session has ended.</div>';const h=g(S.h);return `<section class="zh-room"><div class="zh-room-video">${h&&!Home.hosting?homeCover(h):''}<video ${Home.hosting?'data-zimi-local muted':'data-zimi-remote'} autoplay playsinline></video><div class="zh-room-shade"></div></div><div class="zh-room-top">${backButton("homeLeaveStream()",{label:Home.hosting?'End broadcast':'Leave live',media:true,slot:"zh-room-icon"})}<span class="zh-badge zh-live"><i></i> LIVE</span><span class="zh-viewers">${hi('eye',15)} ${homeCompact(stream.viewers)}</span><span class="zh-room-top-title">${esc(stream.title)}</span></div><p class="zh-media-status" role="status">${esc(Home.mediaStatus)}</p><div class="zh-room-bottom"><h2>${esc(Home.hosting?me.n:h?.n||'Live creator')} ${h?homeVerified(h):''}</h2><p>${esc(stream.title)}</p><div class="zh-room-messages" id="home-room-messages">${Home.messages.slice(-30).map(m=>`<p><b>${esc(m.name||'Viewer')}</b> ${esc(m.text)}</p>`).join('')}</div><form class="zh-room-chat" onsubmit="event.preventDefault();homeSendStreamMessage()"><input id="home-stream-message" maxlength="500" placeholder="Say something…" aria-label="Live chat message"><button aria-label="Send message">${hi('send',20)}</button>${!Home.hosting&&h?`<button type="button" class="zh-gift" onclick="homeGifts('${domId(h.id)}')" aria-label="Send a gift">${hi('gift',21)}</button>`:''}${Home.hosting?'<button type="button" onclick="homeLeaveStream()">End</button>':''}</form></div>${homeGiftSheet()}</section>`}
function homeSendStreamMessage(){const input=document.getElementById('home-stream-message'),text=input?.value.trim();if(!text||!Home.stream)return;if(DEMO){Home.messages.push({id:String(Date.now()),name:'You',text});r();return}Native.send('stream.message',{streamId:Home.stream.id,text});input.value=''}
function homeLeaveStream(){if(Home.stream)homeRequestStreamClose(Home.stream.id,Home.hosting);window.ZimiMedia?.stop();Home.stream=null;Home.streamBusy=false;Home.messages=[];Home.mediaStatus='';go('home');homeLoad()}
function homePrecall(){if(window.zpcScreen)return zpcScreen();const h=g(S.h);if(!h)return homeEmpty();return `<section class="zh-precall"><div class="zh-precall-photo">${homeCover(h,true)}<div class="zh-precall-shade"></div></div>${backButton("go('home')",{media:true,slot:"zh-precall-back"})}<div class="zh-precall-content"><div class="zh-precall-avatar">${homeCover(h)}</div><h1>${esc(h.n)} ${homeVerified(h)}</h1><p>${esc(h.tag||h.cat||'Creator')}</p><span class="zh-precall-status">${h.available||DEMO?'Online · Ready to connect':'Currently unavailable'}</span><div class="zh-precall-details"><span>Call rate <b>${homeRate(h)}</b></span>${h.fee?`<span>Entry fee <b>${n(h.fee)} coins</b></span>`:''}<span>Your balance <b>${contentBalance()} coins</b></span></div><p class="zh-precall-note">Your camera and microphone are used only when you start the call. You can turn them off at any time.</p>${S.pcerr?`<p class="zh-error" role="alert">${esc(S.pcerr)}</p>`:''}<button class="zh-primary zh-full" onclick="homeStartCall(false)" ${Home.preparingCall||(!h.available&&!DEMO)?'disabled':''}>${hi('vid',21)} ${Home.preparingCall?'Preparing camera…':'Start video call'}</button><button class="zh-soft zh-full" onclick="homeStartCall(true)" ${Home.preparingCall||(!h.available&&!DEMO)?'disabled':''}>${hi('ph',18)} Voice call</button></div></section>`}
// The pending object is an intent token: navigating away and returning to the
// same person never revives an earlier camera permission request.
let homeCallPreparation = null;
/* An approved host calls a member: voice once they follow each other, video once the member allows it.
   The server checks the permission again; the member pays the host's rate once they answer. */
function hostCallMember(id,voice,person={}){
  if(!isApprovedHost()){window.ZimiHostAccess?.guard();return}
  if(S.bgCall||Home.preparingCall||['dial','dialback','call','voice','hcall','ring','incoming'].includes(S.v))return appNotice('Finish your current call first.');
  S.caller=personFrom({id,name:person.name,avatarUrl:person.avatarUrl,city:person.city,gender:person.gender});
  S.nextCallVoice=!!voice;S.dialFrom={view:S.v,id:S.v==='user'?S.u:['thread','host'].includes(S.v)?S.h:undefined};
  if(DEMO)return go('dialback',id);
  homePrepareCall('dialback',id);
}
function homeCallUnavailable(id){return !g(id)||(!DEMO&&!g(id).available)}
function homeCallRequiredCoins(h){return Math.max((h?.rate||0)+(h?.fee||0),S.callFunds?.hostId===h?.id?S.callFunds.requiredCoins:0)}
function homeCallFundsReady(h){
  if(!h)return false;
  const need=homeCallRequiredCoins(h);
  if(need>0&&!coinWalletReady()){r();return false}
  if(need>0&&S.bal<need){coinRequireRecharge();return false}
  S.callFunds=null;
  return true;
}
function homeStartCall(voice=false){
  if(S.v!=='precall'||Home.preparingCall)return;
  if(S.bgCall)return appNotice('Finish your current call first.');
  if(S.automaticCall?.hostId===S.h)return window.ZimiCallInvitations.review();
  if(isHostWallet()){appNotice('Calls can be started from a user account.');return}
  if(homeCallUnavailable(S.h)){S.pcerr='This creator is not available for a call right now.';r();return}
  const setup=Home.dashboardSetup,h=g(S.h);
  if(window.ZIMI_LIVE_STREAMING_ENABLED&&setup?.hostId===S.h){
    if(setup.streamId)return homeDashboardConfirmCall();
    // If the creator went live while this review was open, show the changed
    // request flow before accepting confirmation. Do not ring a broadcaster.
    if(h.stream){setup.streamId=h.stream.id;S.pcerr='';r();return}
  }
  if(!homeCallFundsReady(g(S.h)))return;
  S.nextCallVoice=!!voice;S.callId=null;S.pcerr='';
  // A video call rings with the camera on, in the preview as in the app (homePrepareCall).
  if(!voice)S.scam=1;
  return go('dial',S.h);
}
function homeCancelPrepare(message='',paint=true){
  const pending=homeCallPreparation;
  if(!pending)return;
  homeCallPreparation=null;clearTimeout(pending.timer);
  Home.preparingCall=false;Home.preparingVoice=false;Home.mediaStatus=message;
  S.allowPreparedCall=false;S.pcerr=message;
  // stop() also invalidates getUserMedia promises; any late stream is released
  // by the media layer without interfering with a newer capture.
  window.ZimiMedia?.stop();window.ZimiRingback?.release();pending.cancel();
  if(paint&&S.v===pending.screen)r();
}
function homeValidatePreparingPeer(){
  const pending=homeCallPreparation;
  if(pending&&pending.view==='dial'&&homeCallUnavailable(pending.target))homeCancelPrepare('This creator is no longer available. Please try again later.');
}
async function homePrepareCall(view,id){
  if(Home.preparingCall)return;
  if(view==='dialback'&&!isApprovedHost()){window.ZimiHostAccess.guard();return}
  const target=view==='dialback'?S.caller?.id:(id||S.h);
  if(!target||(view==='dial'&&homeCallUnavailable(target))){S.pcerr='This creator is not available for a call right now.';r();return}
  if(view==='dial'&&isHostWallet()){appNotice('Calls can be started from a user account.');return}
  window.ZimiRingback?.prime();
  const voice=!!S.nextCallVoice;
  const pending={view,target,voice,screen:S.v,screenPeer:S.h,caller:S.caller?.id,timer:null,cancel:null};
  const cancelled=new Promise(resolve=>{pending.cancel=()=>resolve(false)});
  homeCallPreparation=pending;Home.preparingCall=true;Home.preparingVoice=voice;
  Home.mediaStatus=voice?'Waiting for microphone access…':'Waiting for camera and microphone access…';
  if(!voice)S.scam=1;
  S.pcerr='';r();
  pending.timer=setTimeout(()=>{
    if(homeCallPreparation===pending)homeCancelPrepare(voice?'Microphone access is taking too long. Allow microphone access in your device settings, then try again.':'Camera access is taking too long. Allow camera and microphone access in your device settings, then try again.');
  },30000);
  try{
    if(!window.ZimiMedia?.prepare)throw new Error('Calling is unavailable right now. Please reopen the app and try again.');
    const ready=await Promise.race([window.ZimiMedia.prepare(!voice).then(()=>true),cancelled]);
    if(!ready||homeCallPreparation!==pending)return;
    if(S.v!==pending.screen||S.h!==pending.screenPeer||(view==='dialback'&&(S.caller?.id!==pending.caller||!isApprovedHost()))){homeCancelPrepare('',false);return}
    if(view==='dial'&&(isHostWallet()||homeCallUnavailable(target))){homeCancelPrepare('This creator is no longer available. Please try again later.');return}
    clearTimeout(pending.timer);homeCallPreparation=null;
    Home.preparingCall=false;Home.preparingVoice=false;Home.mediaStatus='Connecting…';
    document.getElementById('app-notice')?.remove();
    S.nextCallVoice=voice;S.allowPreparedCall=true;
    try{go(view,target)}finally{S.allowPreparedCall=false}
  }catch(error){
    if(homeCallPreparation!==pending)return;
    const message=error?.message||'Your camera or microphone could not be started. Please try again.';
    homeCancelPrepare(message);appNotice(message);
  }
}
async function homeAcceptCall(){
 // Reconnect revalidation is not a revocation. Preserve this explicit answer
 // while native bridge/server approval checks settle, including during capture.
 const allowed=()=>isApprovedHost()||window.ZimiHostAccess?.checking();
 if(!allowed()){window.ZimiHostAccess.guard();return}
 if(S.acceptingCall)return;const callId=S.caller?.callId;if(!callId)return;
 return prepareIncomingAnswer(beginIncomingAnswer(true),()=>S.caller?.callId===callId&&allowed());
}
function homeCallView(host){if(window.zrCall)return zrCall(host);const p=host?S.caller:g(S.h),voice=host?S.caller?.voice:S.v==='voice';return `<section class="zh-room zh-call-room"><div class="zh-room-video">${voice?`<div class="zh-voice-person">${avc(p,110)}<h2>${esc(p.n)}</h2></div><video data-zimi-remote autoplay playsinline style="display:none"></video>`:`<video data-zimi-remote autoplay playsinline></video>`}<div class="zh-room-shade"></div></div><div class="zh-room-top">${backButton("endCall()",{label:"End call",media:true,slot:"zh-room-icon"})}<span class="zh-viewers"><i class="zh-online-dot"></i><span id="ck">${clock(S.sec)}</span></span><span class="zh-room-top-title">${esc(p.n)} · ${voice?'Voice':'Video'} call</span></div>${!voice?'<div class="zh-call-pip"><video data-zimi-local autoplay muted playsinline></video><span>You</span></div>':''}<p class="zh-media-status" role="status">${esc(Home.mediaStatus)}</p><div class="zh-room-bottom"><div class="zh-call-controls"><button onclick="S.mic=S.mic?0:1;r()" aria-label="${S.mic?'Mute':'Unmute'} microphone" aria-pressed="${!S.mic}">${hi(S.mic?'mic':'micoff',22)}<span>${S.mic?'Mute':'Unmute'}</span></button>${!voice?`<button onclick="toggleCam()" aria-label="${camOn()?'Turn camera off':'Turn camera on'}" aria-pressed="${!camOn()}">${hi(camOn()?'vid':'camoff',22)}<span>Camera</span></button>`:''}${!host?`<button onclick="homeGifts('${domId(p.id)}')" aria-label="Send a gift">${hi('gift',22)}<span>Gift</span></button>`:''}<button class="zh-end-call" onclick="endCall()" aria-label="End call">${hi('ph',23)}<span>End</span></button></div><p class="zh-free-call">${DEMO?'Design preview':S.callRate?`${n(S.callRate)} coins a minute · billed by the second`:'Free call · gifts are optional'}</p></div>${homeGiftSheet()}</section>`}
function homeCallSetup(){return hcSetupView()}
function homeSetPresence(online){if(online&&!isApprovedHost()){window.ZimiHostAccess.guard();return}if(Home.presenceBusy)return;Home.presenceBusy=true;Native.send('presence.set',{online,visible:true});if(DEMO){Native.receive({type:'presence.saved',data:{online,visible:true}});return}
  // Going online is when a closed app or locked phone must still ring: ask every time a step is missing.
  if(online)setTimeout(()=>window.ZimiCallAlerts?.prompt('online'),700);r()}
function homeWaiting(){return hcWaitingView()}
function homeCallSummary(){const s=S.sum,host=s?.k==='host',recharge=!!s?.outOfCoins&&!host;if(host)return hcSummaryView(s);return `<section class="zh-broadcast zh-summary"><div class="zh-ready-illustration">${hi('ph',42)}</div><h1>${recharge?'Your coins ran out.':'A moment well shared.'}</h1><p>${recharge?'The call ended when your balance reached zero. Recharge to call again.':s?.outOfCoins?'The call ended when the user ran out of coins.':'Your call has ended.'}</p><div class="zh-precall-details"><span>Duration <b>${clock(s?.sec||0)}</b></span><span>${host?'Coins earned':'Call charge'} <b>${s?.rate?`${n(s.coins||0)} coins`:'Free'}</b></span>${s?.entryFee?`<span>Entry fee <b>${n(s.entryFee)} coins</b></span>`:''}${!host&&s?.giftV?`<span>Gifts sent (${n(s.gifts||0)}) <b>${n(s.giftV)} coins</b></span>`:''}</div>${recharge?`<button class="zh-primary zh-full" onclick="S.callId=null;go('coins')">Buy coins</button>`:''}<button class="${recharge?'zh-soft':'zh-primary'} zh-full" onclick="S.callId=null;go('home');homeLoad()">Back to Home</button><button class="zh-soft zh-full" onclick="go('calls')">Call history</button>${!host&&S.callId&&!DEMO?`<button class="zh-soft zh-full" onclick="window.ZimiReport.open({targetType:'call',targetId:'${domId(S.callId)}',name:'this call'})">${hi('info',18)} Report a problem with this call</button>`:''}${window.ZimiAds?.card('call_summary')||''}</section>`}
let homeSearchTimer=0;
function homeSearchKey(){return JSON.stringify([(S.sq||'').trim(),Home.searchFilter])}
function homeSearchAccepts(d){return (d.q===undefined||d.q===(S.sq||'').trim())&&(d.filter===undefined||d.filter===Home.searchFilter)}
function homeSearchReset(){
  clearTimeout(homeSearchTimer);homeSearchTimer=0;window.ZimiSearchInfinite?.reset();
  Object.assign(Home,{searchRows:[],searchTotal:0,searchPage:1,searchQuery:'',searchFilter:'all',searchResultFilter:'all',searchError:'',searchMoreError:'',searchLoading:false,searchMore:false,searchRequestPage:0,searchRequestKey:'',searchHasMore:false,searchPaginationStopped:false});
}
function homeSearchInput(value){
  S.sq=String(value).slice(0,100);clearTimeout(homeSearchTimer);homeSearchTimer=0;
  if(DEMO)return homeSearchRequest();
  window.ZimiSearchInfinite?.reset();
  Object.assign(Home,{searchLoading:true,searchMore:false,searchError:'',searchMoreError:'',searchRequestPage:0,searchRequestKey:'',searchHasMore:false,searchPaginationStopped:false});
  contentStart('search',{page:1});homePaintSearch();
  homeSearchTimer=setTimeout(()=>{homeSearchTimer=0;if(S.v==='search'&&S.loggedIn)homeSearchRequest()},280);
}

function homeSearchRequest(more=false){
  const q=(S.sq||'').trim(),filter=Home.searchFilter,key=homeSearchKey();
  if(more&&(S.v!=='search'||Home.searchLoading||contentPending('search')||Home.searchRequestPage||!Home.searchHasMore||Home.searchPaginationStopped||Home.searchPage>=10000||Home.searchQuery!==q||Home.searchResultFilter!==filter))return;
  clearTimeout(homeSearchTimer);homeSearchTimer=0;
  const page=more?(Home.searchPage||1)+1:1;
  if(!more){window.ZimiSearchInfinite?.reset();Home.searchHasMore=false;Home.searchPaginationStopped=false}
  Object.assign(Home,{searchLoading:!DEMO,searchMore:more,searchError:'',searchMoreError:'',searchRequestPage:DEMO?0:page,searchRequestKey:key});
  if(DEMO){
    const rows=Home.hosts.filter(h=>(h.n+' '+h.cat).toLowerCase().includes(q.toLowerCase())&&(filter!=='online'||h.on));
    Object.assign(Home,{searchRows:rows,searchTotal:rows.length,searchPage:1,searchQuery:q,searchResultFilter:filter,searchLoading:false,searchMore:false});homePaintSearch();return;
  }
  contentStart('search',{page});homePaintSearch();Native.send('profiles.search',{q,page,filter});
}

function homeSearchResults(){
  const pending=!DEMO&&(Home.searchLoading||contentPending('search')),more=pending&&Home.searchMore,
    error=!pending&&Home.searchError,moreError=!pending&&Home.searchMoreError,q=(S.sq||'').trim(),
    list=Home.searchQuery===q&&Home.searchResultFilter===Home.searchFilter?Home.searchRows||[]:[];
  if(pending&&!more)return contentSkeleton('rows','Finding profiles',6);
  if(error)return `<div class="zh-error" role="alert">${esc(error)}<button onclick="homeSearchRequest()">Retry</button></div>`;
  const empty=Home.searchFilter==='online'?'<div class="zh-empty"><h3>No users online</h3><p>Try All or search another name or user ID.</p></div>':q?'<div class="zh-empty"><h3>No users found</h3><p>Try another name or user ID.</p></div>':'<div class="zh-empty"><h3>No users to show yet</h3><p>New profiles will appear here.</p></div>';
  return `${list.length?profileSearchList(list):!pending&&!moreError&&!Home.searchHasMore?empty:''}${more?contentSkeleton('rows','Loading more profiles',3):moreError?`<div class="zh-error" role="alert">${esc(moreError)}<button onclick="homeSearchRequest(true)">Retry loading more users</button></div>`:!DEMO&&!pending&&Home.searchHasMore?'<div id="profile-search-next" class="zh-feed-next" aria-hidden="true"></div>':''}`;
}

function homeSearchCaptureScroll(){
  const el=document.getElementById('home-search-results'),root=document.getElementById('scroll-root');
  if(S.v!=='search'||!el||!root||el.dataset.searchKey!==homeSearchKey()||el.dataset.searchOwner!==String(S.user?.id||''))return null;
  const edge=root.getBoundingClientRect().top,anchor=[...el.querySelectorAll('[data-user-id]')].find(row=>row.getBoundingClientRect().bottom>edge);
  return {top:root.scrollTop,key:homeSearchKey(),owner:String(S.user?.id||''),anchorId:anchor?.dataset.userId,offset:anchor?anchor.getBoundingClientRect().top-edge:0};
}
function homeSearchRestoreScroll(saved){
  if(!saved||S.v!=='search'||saved.key!==homeSearchKey()||saved.owner!==String(S.user?.id||''))return;
  const root=document.getElementById('scroll-root'),el=document.getElementById('home-search-results');if(!root||!el)return;
  root.scrollTop=saved.top;
  const next=saved.anchorId&&[...el.querySelectorAll('[data-user-id]')].find(row=>row.dataset.userId===saved.anchorId);
  if(next)root.scrollTop+=next.getBoundingClientRect().top-root.getBoundingClientRect().top-saved.offset;
}
function homePaintSearch(){
  // Keep the first visible result fixed when a footer or a new page is painted.
  const saved=homeSearchCaptureScroll(),el=document.getElementById('home-search-results');
  if(el){el.innerHTML=homeSearchResults();el.dataset.searchKey=homeSearchKey();el.dataset.searchOwner=String(S.user?.id||'')}
  const recent=document.getElementById('home-search-recent');if(recent)recent.innerHTML=profileSearchRecentView();
  const heading=document.getElementById('search-users-title');if(heading)heading.textContent=Home.searchFilter==='online'?'Online users':'All users';
  homeSearchRestoreScroll(saved);
  window.ZimiSearchInfinite?.attach();
}

function homeSearchFailure(message,page){
  const more=page>1;
  Object.assign(Home,{searchLoading:false,searchMore:false,searchRequestPage:0,searchError:more?'':message,searchMoreError:more?message:''});
  Object.assign(ContentLoading.search,{loading:false,error:message,page});homePaintSearch();
}
function homeSearchLoading(d){
  if(!homeSearchAccepts(d)||homeSearchTimer)return;
  const page=Number(d.page)||1,key=homeSearchKey();
  // A trailing page-one completion must not release a newly started next page.
  // Results already settle their own request; later completions cannot clear a
  // newer append error or restart pagination after it failed.
  if(!d.loading&&!Home.searchRequestPage)return;
  if(Home.searchRequestPage&&page!==Home.searchRequestPage)return;
  if(page>1&&Home.searchRequestPage!==page)return;
  if(!d.loading&&Home.searchRequestKey!==key)return;
  if(d.error){homeSearchFailure(d.error,page);return}
  Object.assign(ContentLoading.search,{loading:!!d.loading,error:'',page});
  Object.assign(Home,{searchLoading:!!d.loading,searchMore:!!d.loading&&page>1,searchError:'',searchMoreError:'',searchRequestPage:d.loading?page:0,searchRequestKey:key});
  homePaintSearch();
}
ZimiPullRefresh.register(['home','all-creators'],{refresh:()=>homeLoad(),busy:()=>Home.loading||contentPending('home')});
ZimiPullRefresh.register('search',{refresh:()=>homeSearchRequest(),busy:()=>Home.searchLoading||contentPending('search')});
function homeSearchView(){profileSearchScope();return `<section class="zh-home zh-search"><h1 class="zh-home-title">Search</h1>${profileSearchFilters()}<div id="home-search-recent">${profileSearchRecentView()}</div><section class="zh-search-section" aria-labelledby="search-users-title"><h2 id="search-users-title">${Home.searchFilter==='online'?'Online users':'All users'}</h2><div id="home-search-results" data-search-key="${esc(homeSearchKey())}" data-search-owner="${esc(String(S.user?.id||''))}" aria-live="polite">${homeSearchResults()}</div></section></section>`}
function homeTheme(){document.documentElement.classList.toggle('zc-app',S.v==='chats');document.documentElement.classList.toggle('zw-app',S.v==='coins');const active=!['welcome','login'].includes(S.v);document.documentElement.classList.toggle('zh-app',active);if(active&&!window.ZimiThemes){document.documentElement.dataset.theme='dark';document.documentElement.dataset.canvas='#210f1d'}document.getElementById('nav')?.classList.toggle('zh-nav',['home','chats','profile','settings'].includes(S.v));window.ZimiProfile?.theme()}
window.ZimiHome={render:()=>homeScreen(),coins:homeCoins,nav:homeNav,theme:homeTheme,views:{search:homeSearchView,notifications:homeNotificationsView,broadcast:homeBroadcast,live:homeLive},header:()=>{
  if(S.v==='home')return homeHeader();
  // Main tabs already provide their title and relevant actions in the page.
  if(['all-creators','chats','profile','settings','official-chat'].includes(S.v))return '';
  if(S.v==='themes')return window.ZimiThemes.header();
  if(S.v==='board')return window.ZimiLeaderboard.header();
  if(S.v==='refer')return window.ZimiReferral.header();
  if(S.v==='agency')return window.ZimiAgency.header();
  if(['support','support-new','support-chat'].includes(S.v))return window.ZimiSupport.header();
  if(S.v==='search')return `<header class="zh-search-header">${backButton("go('home')",{label:"Back to home"})}<div class="zh-search-field">${hi('srch',18)}<input id="sq" type="search" value="${esc(S.sq||'')}" maxlength="100" placeholder="Search by name or ID" aria-label="Search users and hosts by name or ID" oninput="homeSearchInput(this.value)"></div></header>`;
  if(S.v==='live')return '';
  if(S.v==='coins')return `<header class="zh-subheader zw-page-header">${backButton("go('home')",{label:"Back to home"})}<h1>Add coins</h1></header>`;
  if(S.v==='notifications')return znHeader();
  const title={broadcast:'Go Live'}[S.v];
  return title?`<header class="zh-subheader">${backButton("go('home')",{label:"Back to home"})}<h1>${title}</h1></header>`:null;
},afterRender:()=>{contentImagesReady();homeShowCloseError();window.ZimiCoins?.afterRender();const feed=document.getElementById('home-room-messages');if(feed)feed.scrollTop=feed.scrollHeight}};

Native.on('data.home',d=>{
  const retainPages=d.background&&Home.loaded&&Home.page>1,previousFirst=new Set(Home.firstPageIds),previousCount=Home.hosts.length;
  Home.loading=false;Home.loadingMore=false;Home.loaded=true;Home.error='';
  const list=(d.hosts||[]).map(homeRemember),ids=new Set(list.map(h=>h.id));
  Home.hosts=d.page>1?[...Home.hosts,...list.filter(h=>!Home.hosts.some(x=>x.id===h.id))]:retainPages?[...list,...Home.hosts.filter(h=>!previousFirst.has(h.id)&&!ids.has(h.id))].slice(0,d.total||0):list;
  if(!(d.page>1))Home.firstPageIds=[...ids];
  Home.stage=(d.stage||[]).map(homeRemember);Home.featured=d.featured?homeRemember(d.featured):null;Home.total=d.total||0;Home.page=retainPages?Home.page:d.page||1;Home.broadcasterCount=d.broadcasterCount||0;Home.availableCount=d.availableCount||0;Home.speedMatchEnabled=d.speedMatchEnabled!==false;Home.bonus=d.bonus||null;Home.unreadCount=d.unreadCount||0;if(d.categories?.length)Home.categories=d.categories;
  if(Number.isSafeInteger(d.limit)&&d.limit>0)Home.pageLimit=d.limit;
  const pagesRemain=Home.hosts.length<Home.total&&Home.page<1000&&Home.page*Home.pageLimit<Home.total;
  // Empty or repeated pages must not turn a visible footer into a request loop.
  // A foreground refresh resets the boundary; background presence reads retain it.
  if(!retainPages)Home.paginationStopped=!list.length||d.page>1&&Home.hosts.length<=previousCount;
  Home.hasMore=!Home.paginationStopped&&pagesRemain;
  homeValidatePreparingPeer();if(['home','all-creators','chats','precall'].includes(S.v))r();
});
Native.on('data.notifications',d=>window.ZimiNotifications.receive(d));
Native.on('data.hosts',()=>{homeValidatePreparingPeer();if(S.v==='precall')r()});
Native.on('data.search',d=>{
  if(d.q!==(S.sq||'').trim()||d.filter!==Home.searchFilter||homeSearchTimer)return;
  const page=Number(d.page)||1,key=homeSearchKey(),q=(S.sq||'').trim(),filter=Home.searchFilter;
  // Page one is an authoritative snapshot; later pages belong only to the
  // pending request for this directory query and availability filter.
  if(page>1&&(page!==Home.searchRequestPage||page!==Home.searchPage+1||Home.searchRequestKey!==key||Home.searchQuery!==q||Home.searchResultFilter!==filter))return;
  const previous=page>1?Home.searchRows:[],previousCount=previous.length,rows=(d.hosts||[]).map(homeCreator),byId=new Map(previous.map(row=>[row.id,row]));
  for(const row of rows)byId.set(row.id,row);
  const list=[...byId.values()],total=Math.max(0,Number(d.total)||0),limit=Number(d.limit),stopped=!rows.length||page>1&&list.length<=previousCount;
  const pagesRemain=typeof d.hasMore==='boolean'?d.hasMore:Number.isSafeInteger(limit)&&limit>0?page*limit<total:list.length<total;
  Object.assign(Home,{searchRows:list,searchQuery:q,searchResultFilter:filter,searchPage:page,searchTotal:total,searchLoading:false,searchMore:false,searchError:'',searchMoreError:'',searchRequestPage:0,searchRequestKey:key,searchPaginationStopped:stopped,searchHasMore:!stopped&&page<10000&&pagesRemain});
  Object.assign(ContentLoading.search,{loading:false,error:'',page,loaded:true});
  profileSearchRefreshRecent(rows);homePaintSearch();
});
Native.on('data.catalog',d=>{Home.gifts=d.gifts||[];Home.packs=d.packs||[];Home.paymentsAvailable=!!d.paymentsAvailable;const browsing=window.ZimiCoins?.paintGiftBrowser?.();if(S.v==='thread'&&(!Home.giftTo||browsing)&&typeof zcPaintThreadGifts==='function')zcPaintThreadGifts();else if(S.v==='coins'||S.v==='thread'||Home.giftTo)r()});
Native.on('call.matched',d=>{Home.matching=false;const h=homeRemember(d.host);homeCall(h.id)});
Native.on('awards.claimed',d=>{Home.claiming=false;if(Home.bonus?.id===d.task)Home.bonus.claimed=true;appNotice('Reward added to your wallet.');r()});
Native.on('presence.saved',d=>{const changed=Home.presenceBusy,knownHost=isApprovedHost()||window.ZimiHostAccess?.checking()&&S.role==='host';Home.presenceBusy=false;S.online=knownHost&&d.online?1:0;S.vis=knownHost&&d.visible?1:0;if(changed){go(d.online?'waiting':'home');homeLoad()}else if(['home','waiting'].includes(S.v))r()});
Native.on('call.created',d=>{S.callId=d.callId});
Native.on('stream.opened',d=>{if(!window.ZIMI_LIVE_STREAMING_ENABLED){Native.send(d.hosting?'stream.end':'stream.leave',{streamId:d.stream.id});return}if(Home.dashboardCall&&d.stream.id!==Home.dashboardCall.streamId){Native.send(d.hosting?'stream.end':'stream.leave',{streamId:d.stream.id});return}Home.streamBusy=false;if(d.hosting&&!isApprovedHost()){Native.send('stream.end',{streamId:d.stream.id});window.ZimiMedia?.stop();return}if(!['live','broadcast'].includes(S.v)){Native.send(d.hosting?'stream.end':'stream.leave',{streamId:d.stream.id});return}Home.stream=d.stream;Home.hosting=d.hosting;Home.messages=d.messages||[];Home.mediaStatus='Connecting video…';go('live');window.ZimiMedia?.openStream(d.stream,d.hosting)});
Native.on('stream.message',d=>{if(Home.stream?.id!==d.streamId)return;if(!Home.messages.some(x=>x.id===d.id))Home.messages.push(d);if(Home.messages.length>200)Home.messages.splice(0,Home.messages.length-200);if(S.v==='live'&&window.zrPaintMessages){zrPaintMessages();return}if(S.v==='live'){const input=document.getElementById('home-stream-message'),draft=input?.value;r();const next=document.getElementById('home-stream-message');if(next&&draft)next.value=draft}});
Native.on('stream.viewers',d=>{if(Home.stream?.id===d.streamId){Home.stream.viewers=d.count;if(S.v==='live'){const counter=document.querySelector('[data-room-viewers]');if(counter)counter.textContent=homeCompact(d.count);else r()}}const h=H.find(h=>h.stream?.id===d.streamId);if(h){h.viewers=d.count;h.stream.viewers=d.count}});
Native.on('stream.ended',d=>{if(Home.pendingClose?.streamId===d.streamId){Home.pendingClose=null;Home.closeError=''}if(Home.stream?.id===d.streamId){window.ZimiMedia?.stop();Home.stream=null;go('home');appNotice('This live session has ended.');homeLoad()}});
Native.on('stream.closed',d=>{if(Home.pendingClose?.streamId===d.streamId){Home.pendingClose=null;Home.closeError='';if(S.v==='home')r()}});
Native.on('operation.error',d=>{if(['stream.end','stream.leave'].includes(d.action)&&Home.pendingClose){Home.closeError=d.message;homeShowCloseError()}});
Native.on('operation.error',d=>{if(d.action==='home.reload'){Home.loading=false;Home.loadingMore=false;Home.error=d.message}if(d.action==='call.match')Home.matching=false;if(d.action==='awards.claim')Home.claiming=false;if(d.action==='notifications.load')Home.notifyLoading=false;if(d.action==='presence.set')Home.presenceBusy=false;if(d.action==='call.accept'){if(S.answering)failIncomingAnswer(d.message||"The call couldn't connect. Try again.");else{S.acceptingCall=false;window.ZimiMedia?.stop()}}if(d.action?.startsWith('stream.')){Home.streamBusy=false;Home.mediaStatus=d.message}if(isApprovedHost()&&['home','search'].includes(S.v)&&(['users.load','hosts.active.load'].includes(d.action)||S.v==='search'&&d.action==='home.reload'))return;if(['home','all-creators','chats','coins','notifications','live','broadcast','setup','waiting','ring'].includes(S.v))r()});
// Revocation immediately closes host surfaces; member calls and viewing remain available.
window.addEventListener('zimi:host-access',event=>{
  // A reconnect checks permission for new activity without interrupting an existing session.
  // Checking is not a revocation and must never erase the saved online choice.
  if(event.detail.checking)return;
  if(!event.detail.approved){
    if(homeCallPreparation?.view==='dialback')homeCancelPrepare('',false);
    const hostCall=['ring','hcall','dialback'].includes(S.v);
    const hostedStream=Home.hosting&&!!Home.stream;
    if(hostedStream){homeRequestStreamClose(Home.stream.id,true);Home.stream=null;Home.hosting=false;Home.messages=[]}
    if(hostCall){
      const callId=S.callId||S.caller?.callId;
      if(callId)Native.send(S.v==='ring'?'call.decline':'call.end',{callId,reason:'approval_removed'});
      if(S.answering)retireIncomingAnswer(true);
      S.callId=null;S.caller=null;
    }
    if(hostedStream||hostCall||S.v==='broadcast')window.ZimiMedia?.stop();
    S.online=0;S.vis=0;S.acceptingCall=false;Home.presenceBusy=false;Home.streamBusy=false;Home.claiming=false;Home.bonus=null;
    if(hostedStream||['broadcast','setup','waiting','ring','hcall','dialback','awards','payout'].includes(S.v)){go('home');return}
  }
  if(['home','all-creators','chats','profile','settings','notifications'].includes(S.v))r();
});
Native.on('session.expired',()=>homeReset());Native.on('session.none',()=>homeReset());
function homeReset(){S.answering=null;S.acceptingCall=false;window.ZimiNotifications?.reset();homeCancelPrepare('',false);S.allowPreparedCall=false;S.nextCallVoice=false;S.pcerr='';if(window.ZimiProfile)zpReset();window.ZimiNavigation?.reset();window.ZimiHostAccess?.reset();if(window.zcReset)zcReset();contentReset();window.ZimiCoins?.reset();homeSearchReset();Object.assign(Home,{hosts:[],stage:[],featured:null,total:0,pageLimit:20,hasMore:false,paginationStopped:false,broadcasterCount:0,availableCount:0,bonus:null,notifications:[],unreadCount:0,checkout:null,checkoutAttempt:null,checkoutBusy:false,stream:null,streamBusy:false,dashboardCall:null,dashboardSetup:null,pendingClose:null,closeError:'',hosting:false,messages:[],giftTo:null,giftAttempt:null,giftBusy:false,gifts:[],packs:[],paymentsAvailable:false,packId:'',notifyLoading:false,claiming:false,loaded:false,loading:false,loadingMore:false,error:'',speedMatchEnabled:true,matching:false,searchRows:[],searchQuery:'',searchResultFilter:'all',searchFilter:'all',searchPage:1,searchMore:false,searchTotal:0,searchError:'',searchLoading:false,preparingCall:false,preparingVoice:false,presenceBusy:false,mediaStatus:'',draftTitle:'',filter:'popular',dashboardFilter:'popular',region:'',page:1,firstPageIds:[],queryKey:'popular||'});window.ZimiMedia?.stop()}
Native.on('operation.error',d=>{
  if(!['hosts.search','profiles.search'].includes(d.action)||!homeSearchAccepts(d)||Home.searchRequestKey!==homeSearchKey()||homeSearchTimer)return;
  const failedPage=Home.searchMoreError?Home.searchPage+1:Home.searchError?1:0,page=Number(d.page)||Home.searchRequestPage||failedPage;
  if(!page||Home.searchRequestPage&&page!==Home.searchRequestPage||!Home.searchRequestPage&&page!==failedPage)return;
  // Older shells emit the same failure twice, without page metadata on the
  // operation event. Keep an already classified append error beneath its rows.
  if(page>1&&page!==Home.searchPage+1)return;
  homeSearchFailure(d.message||'Unable to load. Please try again.',page);
});
document.addEventListener('aurora:navigate',()=>{homeCancelPrepare();if(!DEMO&&['home','all-creators'].includes(S.v)&&Home.queryKey!==homeFeedKey())homeLoad();if(S.v==='search'){Home.searchRows=[];Home.searchTotal=0;homeSearchRequest()}if(S.v==='coins'&&!DEMO)Native.send('catalog.load')});
window.addEventListener('pagehide',()=>homeCancelPrepare('',false));

if(DEMO){
  const demo=[
    {id:'aanya',country:'India',name:'Ananya Iyer',category:'Music',tag:'Ghazals, guitar and late-night chai',avatarUrl:PREVIEW_HOSTS[0],coverUrl:PREVIEW_HOSTS[0],ratePerMin:50,entryFee:0,online:true,live:true,verified:true,availableForCall:true,stream:{id:'demo-ananya',title:'Ghazals, guitar and late-night chai',kind:'video',viewers:3400}},
    {id:'meher',country:'India',name:'Meher Kaur',category:'Music',tag:'Sufi songs and slow evenings',avatarUrl:PREVIEW_HOSTS[1],coverUrl:PREVIEW_HOSTS[1],ratePerMin:40,online:true,verified:true,availableForCall:true},
    {id:'ishaan',country:'India',name:'Ishita Rao',category:'Gaming',tag:'BGMI ranked and friendly banter',avatarUrl:PREVIEW_HOSTS[2],coverUrl:PREVIEW_HOSTS[2],online:true,live:true,verified:true,availableForCall:false,stream:{id:'demo-ishaan',title:'BGMI ranked and friendly banter',kind:'video',viewers:890}},
    {id:'noor',country:'India',name:'Noor Siddiqui',category:'Talk',tag:'Deep talks over chai',avatarUrl:PREVIEW_HOSTS[3],coverUrl:PREVIEW_HOSTS[3],ratePerMin:60,online:true,verified:false,availableForCall:true},
    {id:'kabir',country:'India',name:'Kavya Malhotra',category:'Music',tag:'Bollywood, unplugged',avatarUrl:PREVIEW_HOSTS[4],coverUrl:PREVIEW_HOSTS[4],online:true,live:true,verified:true,availableForCall:false,stream:{id:'demo-kabir',title:'Bollywood, unplugged',kind:'video',viewers:2100}}
  ];
  Home.hosts=demo.map(homeRemember);Home.featured=Home.hosts[0];Home.stage=[Home.hosts[0],Home.hosts[2],Home.hosts[1],Home.hosts[4]];Home.hosts=[Home.hosts[1],Home.hosts[2],Home.hosts[3],Home.hosts[4],Home.hosts[0]];
  Home.total=5;Home.broadcasterCount=1400;Home.availableCount=1420;S.bal=1250;
  Home.bonus={id:'demo-bonus',title:'Creator Bonus',description:'Connect in your first 1:1 call',rewardCoins:200,progress:0,target:1,claimed:false};
  Home.notifications=[{id:'demo-welcome',title:'Welcome to BinzoLive',body:'Find your people. Make your first connection.',createdAt:new Date().toISOString(),read:false}];Home.unreadCount=1;
  Home.gifts=[{id:'demo-rose',name:'Rose',emoji:'🌹',coins:99},{id:'demo-heart',name:'Love',emoji:'💗',coins:199},{id:'demo-party',name:'Party',emoji:'🎉',coins:499},{id:'demo-crown',name:'Crown',emoji:'👑',coins:999},{id:'demo-sticker-heart',name:'Heart',emoji:'💖',coins:999},{id:'demo-golden-rose',name:'Golden Rose',emoji:'🌹',coins:1999},{id:'demo-rose-waterfall',name:'Rose Waterfall',emoji:'🌹',coins:9999}];
  Home.packs=[{id:'demo-small',name:'Starter',coins:200,pricePaise:9799,bonusPercent:100},{id:'demo-medium',name:'Everyday',coins:625,pricePaise:24999,bonusPercent:150},{id:'demo-large',name:'More to share',coins:1125,pricePaise:49999,bonusPercent:125},{id:'demo-hot',name:'Creator fan',coins:2500,pricePaise:98999,bonusPercent:150,badge:'hot'},{id:'demo-extra',name:'Big moments',coins:3750,pricePaise:149999,bonusPercent:150},{id:'demo-popular',name:'Celebration',coins:5000,pricePaise:199999,bonusPercent:150,badge:'popular'}];Home.paymentsAvailable=true;
}
