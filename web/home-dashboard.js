/* Photo-led Home discovery; colors follow the selected theme. */
function homeDashboardIsLive(h){return window.ZIMI_LIVE_STREAMING_ENABLED&&!!h.stream&&(!h.stream.status||h.stream.status==='live')}
function homeDashboardCanCall(h){return !!h.available&&(h.on||homeDashboardIsLive(h))}
function homeDashboardHosts(){
  const hosts=new Map(Home.hosts.map(h=>[h.id,h]));
  Home.stage.filter(homeDashboardIsLive).forEach(h=>{if(!hosts.has(h.id))hosts.set(h.id,h)});
  // Production Following is filtered on the server before pagination. Only the
  // design preview uses its local follow fixtures.
  const shown=[...hosts.values()].filter(h=>!DEMO||Home.dashboardFilter!=='following'||S.following[h.id]||h.fol);
  return {all:shown,live:shown.filter(homeDashboardIsLive),online:shown.filter(h=>!homeDashboardIsLive(h))};
}
function homeDashboardChat(id){
  // Messages wait for offline hosts, so chat never depends on being online.
  if(!g(id))return;
  zcOpen(id);
}
function homeDashboardHostOpen(){
  if(!window.ZimiHostAccess.guard())return;
  go(S.online?'waiting':'setup');
}
// Only an approved host account sees its own availability: a floating button over Home,
// where the reference places its LIVE button. It opens the 1:1 call setup.
function homeDashboardHostEntry(){
  if(!isApprovedHost()&&!(window.ZimiHostAccess?.checking()&&S.role==='host'))return '';
  const online=!!S.online;
  return `<button type="button" class="zh-host-status ${online?'is-online':''}" onclick="homeDashboardHostOpen()" aria-label="${online?'Manage your call availability':'Get ready to go online'}">${hi('vid',20)}<span>${online?'Online':'Go online'}</span>${online?'<i aria-hidden="true"></i>':''}</button>`;
}
function homeDashboardStories(hosts,pending,error,more){
  if(!window.ZIMI_LIVE_STREAMING_ENABLED)return '';
  const rows=[...hosts.live].sort((a,b)=>Number(b.id===Home.featured?.id)-Number(a.id===Home.featured?.id)).slice(0,12);
  if(!rows.length||error)return '';
  const create=isApprovedHost()?`<button type="button" class="zh-live-shortcut zh-live-create" aria-label="Start your live" onclick="homeGoLive()"><span class="zh-live-ring">${hi('plus',25)}</span><span>You</span></button>`:'';
  const loading=`<div class="zh-skeleton zh-story-loading" role="status" aria-label="Loading live creators" aria-busy="true"><div class="zh-live-rail" aria-hidden="true">${Array.from({length:4},()=>`<span class="zh-live-shortcut"><span class="zh-live-ring zh-skeleton-shape"></span>${skeletonLine('38px',10)}</span>`).join('')}</div></div>`;
  const rail=rows.map(h=>`<button type="button" class="zh-live-shortcut" aria-label="Join ${esc(h.n)} live" onclick="homeOpen('${domId(h.id)}')"><span class="zh-live-ring">${homeCover(h)}</span><span>${esc(first(h.n))}</span></button>`).join('');
  return `<section class="zh-live-section" aria-label="Live hosts"><div class="zh-section-title"><h2><i class="zh-heading-dot"></i>Live now</h2><div class="zh-live-tools">${!pending?`<span>${n(rows.length)} live</span>`:''}</div></div>${pending?loading:`<div class="zh-live-rail">${create}${rail}</div>`}</section>`;
}
function homeDashboardCall(id){
  const h=g(id);
  if(!h||!homeDashboardCanCall(h)||isHost()||Home.dashboardCall||Home.streamBusy||Home.preparingCall)return;
  if(Home.pendingClose)return appNotice(Home.closeError||'Finishing the previous live session…');
  // Review cost and balance before joining a room, requesting a call or capture.
  Home.dashboardSetup={hostId:id,streamId:window.ZIMI_LIVE_STREAMING_ENABLED?h.stream?.id||null:null};
  S.pcerr='';
  homeCall(id);
}
function homeDashboardConfirmCall(){
  if(!window.ZIMI_LIVE_STREAMING_ENABLED)return;
  const setup=Home.dashboardSetup,h=g(S.h);
  if(S.v!=='precall'||!setup||setup.hostId!==S.h||Home.dashboardCall||Home.streamBusy||Home.preparingCall||isHost())return;
  if(!h?.available||h.stream?.id!==setup.streamId){S.pcerr='This live session is no longer available. Please choose a creator from Home.';r();return}
  if(Home.pendingClose)return appNotice(Home.closeError||'Finishing the previous live session…');
  if(!homeCallFundsReady(h))return;
  // A broadcaster accepts through the room queue, only after explicit approval
  // of the price and a matching membership acknowledgement from the server.
  Home.dashboardCall={hostId:setup.hostId,streamId:setup.streamId};
  homeOpen(setup.hostId);
  if(DEMO)homeDashboardRequestCall(Home.stream);
}
function homeDashboardRequestCall(stream){
  if(!window.ZIMI_LIVE_STREAMING_ENABLED)return;
  const pending=Home.dashboardCall;
  if(!pending||stream?.id!==pending.streamId||S.v!=='live'||S.h!==pending.hostId||Home.hosting)return;
  Home.dashboardCall=null;
  if(isHost())return;
  zrRequest();zrOpen('queue');
}
Native.on('stream.opened',d=>{if(!d.hosting)homeDashboardRequestCall(d.stream)});
Native.on('operation.error',d=>{if(d.action==='stream.join')Home.dashboardCall=null});
document.addEventListener('aurora:navigate',()=>{
  const setup=Home.dashboardSetup;
  if(setup&&(S.v!=='precall'||S.h!==setup.hostId))Home.dashboardSetup=null;
  const pending=Home.dashboardCall;
  if(pending&&(S.v!=='live'||Home.stream?.id!==pending.streamId||S.h!==pending.hostId))Home.dashboardCall=null;
});
function homeDashboardSkeleton(label='Loading creators',count=4){return contentSkeleton('cards',label,count)}
function homeCoinPill(){
  const member=DEMO?!isHost():S.loggedIn&&S.user?.serverRole==='user'&&!isHostWallet();
  if(!member)return '';
  const wallet=S.walletSnapshot?.owner===S.user?.id?S.walletSnapshot?.data:null;
  const coins=DEMO?S.bal:wallet?.coins;
  const known=Number.isSafeInteger(coins)&&coins>=0;
  const balance=known?`${n(coins)} coins`:'Balance unavailable';
  const visible=known?(coins<=99999?n(coins):`${(coins/1000).toFixed(1).replace(/\.0$/,'')}K`):'—';
  const loading=!known&&contentPending('wallet')&&!ContentLoading.wallet.error;
  return `<div class="zh-home-coins" role="group" aria-label="Coin balance">
    ${coinIcon(18)}${loading?'<span class="zh-home-coin-count" role="status" aria-label="Loading balance" aria-busy="true">'+skeletonLine('42px',13)+'</span>':`<span class="zh-home-coin-count" title="${balance}"><span aria-hidden="true">${visible}</span><span class="zh-home-coin-exact">${balance}</span></span>`}
    <button id="home-add-coins" class="zh-home-coin-add" type="button" aria-label="Add coins" onclick="go('coins')">${hi('plus',17)}</button>
  </div>`;
}
function homeDashboardToolbar(){
  const regions=homeRegionChips(),coins=homeCoinPill();
  return regions||coins?`<div class="zh-home-toolbar">${regions?`<div class="zh-home-discovery">${regions}</div>`:''}${coins}</div>`:'';
}
function homeDashboardEmpty(){
  const following=Home.dashboardFilter==='following',region=homeRegionShown()&&Home.region;
  const title=following?'No followed creators yet':region?`No creators from ${esc(region)} right now`:'No hosts to show right now';
  const description=following?'Follow a creator from Explore to see them here.':region?'Pull down to refresh, or see creators from every country.':'Pull down to refresh or browse all creator profiles.';
  const primary=following?`<button type="button" class="zh-empty-primary" onclick="homeDashboardFilter('popular')">${hi('explore',18)} Explore creators</button>`:region?`<button type="button" class="zh-empty-primary" onclick="homeRegion('')">${hi('explore',18)} Show Popular</button>`:`<button type="button" class="zh-empty-primary" onclick="go('all-creators')">${hi('explore',18)} All creators</button>`;
  return `<div class="zh-host-empty">
    <div class="zh-home-empty-scene" aria-hidden="true"><span class="zh-empty-orbit"></span><span class="zh-empty-stage zh-empty-photo"><img src="${OB_MEDIA[1]}" alt="" decoding="async"></span><span class="zh-empty-satellite zh-empty-chat">${hi('chat',21)}</span><span class="zh-empty-satellite zh-empty-music">${hi('music',20)}</span><span class="zh-empty-satellite zh-empty-spark">${hi('star',15)}</span><i class="zh-empty-dot"></i><i class="zh-empty-dot"></i></div>
    <span class="zh-empty-eyebrow">Good company is worth the wait</span><h3>${title}</h3><p>${description}</p>
    <div class="zh-empty-actions">${primary}</div>
  </div><div class="zh-empty-links" aria-label="More ways to connect"><button type="button" onclick="go('chats')"><span class="zh-empty-link-icon">${hi('chat',22)}</span><strong>Your chats</strong><span>Keep the conversation going</span>${hi('arrow',16)}</button><button type="button" aria-label="Find a creator" onclick="go('search')"><span class="zh-empty-link-icon">${hi('srch',22)}</span><strong>Find your people</strong><span>Search for a creator you love</span>${hi('arrow',16)}</button></div>`;
}
// Hosts and members share the same discovery feed; approved hosts also go online.
function homeDashboard(){
  const pending=homeContentPending(),more=!DEMO&&Home.loadingMore&&(Home.loading||contentPending('home'));
  const failure=!pending&&!more&&homeContentError(),moreError=ContentLoading.home.page>1?failure:'',error=moreError?'':failure;
  const hosts=homeDashboardHosts(),all=hosts.all,feed=HOME_FEEDS.find(([key])=>key===Home.dashboardFilter)||HOME_FEEDS[1];
  const grid=pending?homeDashboardSkeleton('Loading creators',6):error?'':all.length?`<div id="home-host-grid" class="zh-grid">${homeGridWithAd(all.map(homeTile),'home')}</div>`:homeDashboardEmpty()+(window.ZimiAds?.campaigns('home')||'')+(window.ZimiAds?.card('home')||'');
  return `<div id="home-feed-panel" class="zh-home zh-dashboard" role="tabpanel" aria-labelledby="home-tab-${feed[0]}"><h1 class="zh-home-title">${feed[1]}</h1>${homeDashboardToolbar()}${homeDashboardStories(hosts,pending,error,more)}${error?`<div class="zh-error" role="alert">${esc(error)}<button type="button" onclick="homeLoad()">Retry</button></div>`:''}<section class="zh-discover" aria-label="${feed[1]} creators">${grid}</section>${homeRefreshNotice()}${more?homeDashboardSkeleton('Loading more hosts',2):moreError?`<div class="zh-error" role="alert">${esc(moreError)}<button onclick="homeLoad(true)">Retry loading more hosts</button></div>`:!DEMO&&!pending&&!error&&Home.hasMore?'<div id="home-feed-next" class="zh-feed-next" aria-hidden="true"></div>':''}${DEMO?'<p class="zh-preview-note">Design preview &middot; sample hosts'+MODEL_NOTE+'</p>':''}${homeDashboardHostEntry()}</div>${homeGiftSheet()}`;
}

/* Observe the actual app scroller. Keep one listener/observer, even when live
   wallet or presence messages patch Home repeatedly. Older WebViews use the
   same bounded check from a passive scroll listener. */
const HomeInfinite=(()=>{
  const margin=240;
  let root=null,target=null,observer=null,frame=0,generation=0,query='',foreground=true;
  const scope=()=>!DEMO&&S.loggedIn&&S.v==='home';
  function ready(){return scope()&&foreground&&!document.hidden&&!window.ZimiOffline?.isOffline()&&Home.loaded&&Home.hasMore&&Home.page<1000&&Home.hosts.length<Home.total&&Home.queryKey===homeFeedKey()&&!Home.loading&&!contentPending('home')&&!Home.error&&!ContentLoading.home.error}
  function check(){
    frame=0;
    if(!ready()||!root?.isConnected||!target?.isConnected||query!==Home.queryKey||target!==document.getElementById('home-feed-next'))return;
    const viewport=root.getBoundingClientRect(),footer=target.getBoundingClientRect();
    if(root.clientHeight>0&&footer.top<=viewport.bottom+margin&&footer.bottom>=viewport.top)homeLoad(true);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(check)}
  function reset(){
    generation++;observer?.disconnect();observer=null;
    root?.removeEventListener('scroll',schedule);
    if(frame)cancelAnimationFrame(frame);
    frame=0;root=null;target=null;query='';
  }
  function attach(){
    const nextRoot=document.getElementById('scroll-root'),next=scope()&&foreground&&!document.hidden&&document.getElementById('home-feed-next');
    if(!next||!nextRoot){reset();return}
    if(root!==nextRoot||target!==next||query!==Home.queryKey){
      reset();root=nextRoot;target=next;query=Home.queryKey;
      const own=generation;
      root.addEventListener('scroll',schedule,{passive:true});
      if(typeof IntersectionObserver==='function'){
        observer=new IntersectionObserver(entries=>{if(own===generation&&entries.some(entry=>entry.target===target&&entry.isIntersecting))schedule()},{root,rootMargin:`0px 0px ${margin}px 0px`});
        observer.observe(target);
      }
    }
    schedule();
  }
  const previous=ZimiHome.afterRender;
  ZimiHome.afterRender=()=>{previous();attach()};
  window.addEventListener('resize',schedule,{passive:true});
  document.addEventListener('visibilitychange',attach);
  document.addEventListener('aurora:navigate',attach);
  window.addEventListener('pagehide',reset);
  window.addEventListener('pageshow',attach);
  Native.on('app.background',()=>{foreground=false;reset()});
  Native.on('app.foreground',()=>{foreground=true;attach()});
  Native.on('connection.status',schedule);
  Native.on('session.none',reset);Native.on('session.expired',reset);
  return {reset};
})();

/* Search is one server-paginated directory for both public User and Host profiles.
   Availability is a filter, never a role category. */
const PROFILE_SEARCH_FILTERS=[['all','All'],['online','Online']];
const PROFILE_SEARCH_RECENT_LIMIT=8;
let profileSearchOwner='',profileSearchRecent=[];
// Recents contain only profiles this account actually opened during this session.
// Keep them in memory: logout/account changes retire names, photos and queries.
function profileSearchReset(){profileSearchOwner='';profileSearchRecent=[];homeSearchReset()}
function profileSearchScope(){
  const owner=DEMO?'demo':String(S.user?.id||'');
  if(owner!==profileSearchOwner){profileSearchOwner=owner;profileSearchRecent=[];S.sq='';homeSearchReset()}
  return owner;
}
function profileSearchRefreshRecent(rows){profileSearchRecent=profileSearchRecent.map(previous=>rows.find(row=>row.id===previous.id)||previous)}
function profileSearchRecentView(){
  profileSearchScope();if(!profileSearchRecent.length||(S.sq||'').trim()||Home.searchFilter!=='all')return '';
  return `<section class="zh-search-section" aria-labelledby="search-recent-title"><h2 id="search-recent-title">Recent</h2>${profileSearchList(profileSearchRecent)}</section>`;
}
function profileSearchFilters(){return `<div class="zh-profile-filters" role="group" aria-label="Availability">${PROFILE_SEARCH_FILTERS.map(([key,label])=>`<button type="button" data-profile-filter="${key}" aria-pressed="${Home.searchFilter===key}" onclick="profileSearchSetFilter('${key}')"><span>${key==='online'?'<i class="zh-profile-filter-dot" aria-hidden="true"></i>':''}${label}</span></button>`).join('')}</div>`}
function profileSearchSetFilter(value){
  if(!PROFILE_SEARCH_FILTERS.some(([key])=>key===value)||Home.searchFilter===value)return;
  Home.searchFilter=value;Home.searchRows=[];Home.searchTotal=0;Home.searchPage=1;Home.searchQuery='';
  document.querySelectorAll('[data-profile-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.profileFilter===value)));
  homeSearchRequest();
}
function profileSearchOpen(id){
  const owner=profileSearchScope(),profile=Home.searchRows.find(row=>row.id===id)||profileSearchRecent.find(row=>row.id===id);if(!profile)return;
  if(owner)profileSearchRecent=[{...profile},...profileSearchRecent.filter(row=>row.id!==id)].slice(0,PROFILE_SEARCH_RECENT_LIMIT);
  // These rows are already normalized; normalizing twice loses name/presence.
  const remembered=H.find(row=>row.id===id);if(remembered)Object.assign(remembered,profile);else H.push({...profile});
  go(profile.serverRole==='host'?'host':'user',domId(id));
}
function profileSearchAvatar(profile){
  const src=imageSrc(profile.avatarUrl);
  return `<span class="zh-user-avatar" aria-hidden="true">${hi('person-fill',48)}${src?`<img src="${src}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`:''}${profile.on?'<i class="is-online"></i>':''}</span>`;
}
function profileSearchRow(profile){
  const id=domId(profile.id),name=esc(profile.n);
  return `<article class="zh-user-row" data-user-id="${esc(profile.id)}" data-profile-role="${profile.serverRole==='host'?'host':'user'}"><button type="button" class="zh-user-person" onclick="profileSearchOpen('${id}')" aria-label="View ${name} profile" aria-description="ID ${esc(profile.id)} · ${profile.on?'Online':'Offline'}">${profileSearchAvatar(profile)}<span class="zh-user-identity"><strong>${name}</strong><small><span class="zh-user-id" title="${esc(profile.id)}">ID ${esc(profile.id)}</span><span class="zh-user-status"> · ${profile.on?'Online':'Offline'}</span></small></span></button></article>`;
}
function profileSearchList(rows){return `<div class="zh-user-list" aria-label="Users and hosts">${rows.map(profileSearchRow).join('')}</div>`}
Native.on('session',()=>profileSearchScope());Native.on('auth.ok',()=>profileSearchScope());
Native.on('session.none',profileSearchReset);Native.on('session.expired',profileSearchReset);

/* Search has its own sentinel: Home's observer must never request directory
   pages, and a changed query/filter retires callbacks from the old list. */
window.ZimiSearchInfinite=(()=>{
  const margin=240;
  let root=null,target=null,observer=null,frame=0,generation=0,query='',foreground=true;
  const scope=()=>!DEMO&&S.loggedIn&&S.v==='search';
  function ready(){return scope()&&foreground&&!document.hidden&&!window.ZimiOffline?.isOffline()&&Home.searchHasMore&&!Home.searchPaginationStopped&&Home.searchPage<10000&&Home.searchQuery===(S.sq||'').trim()&&Home.searchResultFilter===Home.searchFilter&&!Home.searchLoading&&!contentPending('search')&&!Home.searchRequestPage&&!Home.searchError&&!Home.searchMoreError}
  function check(){
    frame=0;
    if(!ready()||!root?.isConnected||!target?.isConnected||query!==homeSearchKey()||target!==document.getElementById('profile-search-next'))return;
    const viewport=root.getBoundingClientRect(),footer=target.getBoundingClientRect();
    if(root.clientHeight>0&&footer.top<=viewport.bottom+margin&&footer.bottom>=viewport.top)homeSearchRequest(true);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(check)}
  function reset(){
    generation++;observer?.disconnect();observer=null;root?.removeEventListener('scroll',schedule);
    if(frame)cancelAnimationFrame(frame);
    frame=0;root=null;target=null;query='';
  }
  function attach(){
    const nextRoot=document.getElementById('scroll-root'),next=scope()&&foreground&&!document.hidden&&document.getElementById('profile-search-next');
    if(!nextRoot||!next){reset();return}
    if(root!==nextRoot||target!==next||query!==homeSearchKey()){
      reset();root=nextRoot;target=next;query=homeSearchKey();const own=generation;
      root.addEventListener('scroll',schedule,{passive:true});
      if(typeof IntersectionObserver==='function'){
        observer=new IntersectionObserver(entries=>{if(own===generation&&entries.some(entry=>entry.target===target&&entry.isIntersecting))schedule()},{root,rootMargin:`0px 0px ${margin}px 0px`});
        observer.observe(target);
      }
    }
    schedule();
  }
  const previous=ZimiHome.afterRender;ZimiHome.afterRender=()=>{previous();attach()};
  document.addEventListener('aurora:navigate',()=>{if(S.v!=='search'){clearTimeout(homeSearchTimer);homeSearchTimer=0}attach()});
  document.addEventListener('visibilitychange',attach);
  window.addEventListener('resize',schedule,{passive:true});window.addEventListener('pagehide',reset);window.addEventListener('pageshow',attach);
  Native.on('app.background',()=>{foreground=false;reset()});Native.on('app.foreground',()=>{foreground=true;attach()});
  Native.on('connection.status',schedule);Native.on('session.none',reset);Native.on('session.expired',reset);
  return {attach,reset};
})();
