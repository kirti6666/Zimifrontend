/* Public profiles use server identity and relationship data. Preview fixtures stay in DEMO. */
P.arrow = P.arrow || '<path d="M4 12h16m-6-6 6 6-6 6"/>';
const Zu = { id:'', profile:null, loading:false, error:'', requestId:0, sequence:0,
  tab:'posts', mvpPeriod:'week', posts:[], total:0, page:0, limit:20, postsLoading:false, postsError:'', postsRequestId:0,
  mvpSupporters:[],mvpLoading:false,mvpLoaded:false,mvpError:'',mvpRequestId:0,mvpRequestPeriod:'',
  followBusy:false, followRequestId:0, followError:'', blockBusy:false, blockRequestId:0,
  back:{view:'home'}, dialog:'', dialogFocus:null, gallery:0 };
const zuPendingFollows=new Map(),zuPendingBlocks=new Map();
let zuAvatarPressTimer=0,zuAvatarPressConsumed=false;
/* Followers/following of whichever profile is open: everyone's lists are public. */
const ZuRelationships={owner:'',name:'',self:false,kind:'followers',users:[],total:0,page:0,limit:20,loading:false,error:'',followError:'',requestId:0,requestedPage:1};
/* People opened from a list whose profile is private to you (they turned off
   discovery). Their page shows only the name and photo the list already showed. */
const zuPrivatePeople=new Set();
const zuPrivateKey=id=>zuSelfId()+':'+id;
const ZuCover={owner:'',photo:'',preparing:false,saving:false,error:'',run:0,requestId:0};
const zuProfileView = view => ['host','user','profile'].includes(view);
const zuOwnerDetail = view => ['editprofile','create-post','themes','settings-detail','agency'].includes(view);
const zuActive = () => zuProfileView(S.v);
const zuSelfId = () => S.user?.id || (DEMO?ZProfile.data?.profile?.id:'');
const zuId = () => S.v === 'profile' ? zuSelfId() : S.v === 'user' ? S.u : S.h;
const zuKnown = id => g(id) || PEOPLE[id] || (DEMO ? sender(id) : null);
const zuCurrent = () => Zu.id === zuId();
const zuMatches = (d, posts=false) => d.id === Zu.id && d.requestId === (posts ? Zu.postsRequestId : Zu.requestId);
const zuApproved = p => p?.verified === true && p?.serverRole === 'host';
const zuGalleryAllowed = p => zuApproved(p) || p?.serverRole === 'user';
const zuMember = () => DEMO ? !isHost() : zcSelfRole() === 'user';
const zuHostViewer = () => DEMO ? isHost() : zcSelfRole() === 'host' && isApprovedHost();
const zuIsMember = p => p?.serverRole === 'user';
/* An approved host looking at a member: they may follow back and call within the member's permissions. */
const zuHostToMember = p => !!p && zuHostViewer() && zuIsMember(p) && !zuSelf();
// The Profile tab shares this layout, with owner controls instead of social actions.
const zuSelf = () => !!zuSelfId() && zuId() === zuSelfId();
const zuOffline = () => !!window.ZimiOffline?.isOffline();
function zuPaint(){
  if(!zuActive())return;
  const focused=document.activeElement?.id;
  r();
  if(focused?.startsWith('zu-'))document.getElementById(focused)?.focus({preventScroll:true});
}
function zuPaintLocation(p){
  const meta=document.querySelector('.zu-page .zu-meta'),page=document.querySelector('.zu-page');if(!meta)return;
  const location=personLocation(p);let node=meta.querySelector('.zu-meta-city');
  if(!location){node?.remove();page?.classList.remove('zu-has-city');return}
  if(!node){node=document.createElement('span');node.className='zu-meta-city';node.innerHTML=zi('location',14)+'<span></span>';meta.prepend(node)}
  node.querySelector('span').textContent=location;node.setAttribute('aria-label','Location: '+location);page?.classList.add('zu-has-city');
}
function zuDate(value,yearOnly=false){
  if(!value)return '';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'':date.toLocaleDateString('en-IN',yearOnly?{year:'numeric'}:{month:'long',year:'numeric'});
}
function zuPeer(){
  if(zuCurrent()&&Zu.profile)return Zu.profile;
  if(zuSelf())return zuOwnPeer();
  const h=zuKnown(zuId());
  if(!h)return null;
  // Cached discovery/conversation identity may enable messaging while details load.
  return {id:h.id,name:h.n,avatarUrl:h.avatarUrl,coverUrl:h.coverUrl,gender:h.gender,city:h.c,country:h.country,
    role:h.role,serverRole:h.serverRole,verified:h.verified===true,about:h.about||'',category:h.cat,
    online:!!h.on,availableForCall:!!h.available,ratePerMin:h.rate,stream:h.stream||null};
}
function zuOwnPeer(){
  const user=S.user||{},demo=DEMO?ZProfile.data:null,profile=demo?.profile||{};
  return {id:zuSelfId(),name:user.name||profile.name||me.n,avatarUrl:S.avatarData||user.avatarUrl||(DEMO?OB_MEDIA[0]:''),coverUrl:S.coverData||user.coverUrl||'',
    gender:user.gender||me.gender,city:user.city??profile.city??me.c,country:user.country??profile.country??me.country??'',about:user.about??profile.bio??me.about,
    role:user.role||S.role,serverRole:isHostWallet()?'host':'user',verified:isApprovedHost(),languages:user.languages||profile.languages||[],
    online:!!S.online,availableForCall:!!ZProfile.data?.privacy?.allowRequests,followers:demo?.stats?.fans,followingCount:demo?.stats?.following,joined:user.createdAt};
}
function zuRemember(profile){
  const raw=homeRemember(profile);
  raw.host=zuApproved(profile)?1:0;
  raw.lang=(profile.languages||[]).join(', ');
  raw.fol=profile.following?1:0;
  S.following[profile.id]=!!profile.following;
  if(!zuApproved(profile))PEOPLE[profile.id]={...raw,host:0};
}
function zuLoad({tab='posts',mvpPeriod='week'}={}){
  const id=zuId();if(!id)return;
  Object.assign(Zu,{id,profile:null,loading:!DEMO,error:'',requestId:++Zu.sequence,tab,mvpPeriod,
    posts:[],total:0,page:0,limit:20,postsLoading:false,postsError:'',postsRequestId:++Zu.sequence,
    mvpSupporters:[],mvpLoading:false,mvpLoaded:false,mvpError:'',mvpRequestId:++Zu.sequence,mvpRequestPeriod:'',
    followBusy:zuPendingFollows.has(id),followRequestId:zuPendingFollows.get(id)||0,followError:'',
    blockBusy:zuPendingBlocks.has(id),blockRequestId:zuPendingBlocks.get(id)||0});
  if(!zuSelf()&&zuPrivatePeople.has(zuPrivateKey(id))){
    // The server would refuse this profile; show the list's identity instead of an error.
    const known=zuKnown(id);
    Zu.profile={id,name:known?.n||'BinzoLive user',avatarUrl:known?.avatarUrl||'',serverRole:'user',role:'sender',verified:false,private:true};
    Zu.loading=false;return;
  }
  if(DEMO){
    if(zuSelf()){
      Zu.profile=zuOwnPeer();Zu.profile.joined||='2025-04-12T00:00:00Z';
      if(zuGalleryAllowed(Zu.profile)){Zu.posts=(S.postData||[]).map((mediaUrl,index)=>({id:'preview-self-'+index,kind:'photo',mediaUrl,caption:''}));Zu.total=Zu.posts.length;Zu.page=1}
      return;
    }
    const h=zuKnown(id);if(!h){Zu.error='This profile is no longer available.';return}
    const host=!!h.verified||S.v==='host'&&h.host!==0;
    Zu.profile={id,name:h.n,role:host?'host':'sender',serverRole:host?'host':'user',verified:host,
      avatarUrl:h.avatarUrl,coverUrl:h.coverUrl,gender:h.gender,city:h.c||'Mumbai',
      about:host?'A little music, a little conversation, and a space to be yourself. Come say hello.':'Here for good conversations and discovering new favourites.',
      category:host?h.cat||'Music':'',languages:['English','Hindi'],interests:host?['Music','Travel','Good conversations']:['Music','Photography'],
      online:!!h.on,availableForCall:host&&!!h.available,ratePerMin:h.rate||0,stream:h.stream||null,
      followers:host?12800:128,followingCount:host?186:42,following:!!S.following[id],joined:'2025-04-12T00:00:00Z',level:host?18:4,crown:false};
    if(host){Zu.posts=[0,1,2].map((index)=>({id:'preview-post-'+index,kind:'photo',mediaUrl:OB_MEDIA[index+3],caption:['Good company. Better conversations.','A little glimpse of my everyday.','Looking forward to our next conversation.'][index]}));Zu.total=Zu.posts.length;Zu.page=1}
    zuRemember(Zu.profile);
  }else Native.send('profile.load',{id,requestId:Zu.requestId});
}
function zuRetry(){zuLoad(Zu);zuPaint()}
ZimiPullRefresh.register(['profile','host','user'],{refresh:()=>zuRetry(),busy:()=>Zu.loading});
function zuLoadPosts(more=false){
  if(DEMO||Zu.postsLoading||!zuGalleryAllowed(Zu.profile))return;
  Zu.postsLoading=true;Zu.postsError='';Zu.postsRequestId=++Zu.sequence;
  Native.send('profile.posts.load',{id:Zu.id,page:more?Zu.page+1:1,requestId:Zu.postsRequestId});
  zuPaint();
}
function zuLoadMvps(force=false){
  const period=Zu.mvpPeriod;
  if(DEMO||!zuApproved(Zu.profile))return;
  if(!force&&Zu.mvpRequestPeriod===period&&(Zu.mvpLoading||Zu.mvpLoaded&&!Zu.mvpError))return;
  Object.assign(Zu,{mvpSupporters:[],mvpLoading:true,mvpLoaded:false,mvpError:'',mvpRequestId:++Zu.sequence,mvpRequestPeriod:period});
  Native.send('profile.mvps.load',{id:Zu.id,period,requestId:Zu.mvpRequestId});
}
function zuRetryMvps(){zuLoadMvps(true);zuPaint()}
function zuRefreshMvpsAfterGift(affected){
  if(!affected||!zuApproved(Zu.profile))return;
  Zu.mvpLoaded=false;Zu.mvpError='';Zu.mvpRequestPeriod='';
  if(Zu.tab==='mvp')zuLoadMvps(true);
}
function zuBack(){
  if(Zu.dialog){zuCloseDialog();return}
  const returnRoute=Zu.back;
  go(returnRoute.view,returnRoute.id,{returnRoute});
}
function zuReturnRoute(){
  const from=S.v;
  const origin={view:from};
  if(from==='user')origin.id=S.u;
  if(from==='host'||from==='thread')origin.id=S.h;
  if(from==='search')origin.query=S.sq;
  if(zuActive()||zuOwnerDetail(from))origin.parent=Zu.back;
  if(zuActive())Object.assign(origin,{tab:Zu.tab,mvpPeriod:Zu.mvpPeriod});
  // A profile opened from a followers/following list returns to that list.
  if(zuActive()&&Zu.dialog==='relationships'&&ZuRelationships.owner===zuId())origin.relationships=ZuRelationships.kind;
  return origin;
}
function zuSaveReturn(view,id,returnRoute){
  if(returnRoute){Zu.back=returnRoute.parent||{view:'home'};return}
  const from=S.v;
  if(!zuProfileView(view)){
    // Keep the owner's origin while moving through their profile tools.
    if(!zuOwnerDetail(view)||!(zuOwnerDetail(from)||zuActive()&&zuSelf()))Zu.back={view:'home'};
    return;
  }
  if(zuActive()&&(view==='profile'?zuSelfId():id)===zuId())return;
  if(view==='profile'&&!zuActive()&&from!=='settings')return;
  Zu.back=zuReturnRoute();
}
function zuEditMedia(kind){
  if(kind==='cover')return zuChooseCover();
  if(!zuSelf()||zuOffline())return;
  if(kind==='photos')return window.ZimiPostCreate.open();
  const target=kind;
  go('editprofile');
  const input=[...document.querySelectorAll('.editwrap input[type=file]')].find(el=>el.getAttribute('onchange')?.includes("'"+target+"'"));
  input?.closest(target==='posts'?'.editgroup':'.editmedia')?.scrollIntoView({block:'center',behavior:'instant'});
  input?.click();
}
function zuTab(tab){if(!['posts','mvp'].includes(tab))return;Zu.tab=tab;if(tab==='mvp')zuLoadMvps();zuPaint()}
function zuTabKeys(event){
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();zuTab(event.key==='Home'?'posts':event.key==='End'?'mvp':Zu.tab==='posts'?'mvp':'posts');
  document.getElementById('zu-tab-'+Zu.tab)?.focus();
}
function zuMvpPeriod(period){
  if(!['week','all'].includes(period)||Zu.mvpPeriod===period)return;
  Zu.mvpPeriod=period;if(zuApproved(Zu.profile))zuLoadMvps();zuPaint();
}
function zuFollow(){
  const p=Zu.profile;if(!p||!((zuApproved(p)&&zuMember())||zuHostToMember(p))||Zu.loading||Zu.followBusy||zuOffline())return;
  Zu.followBusy=true;Zu.followError='';Zu.followRequestId=++Zu.sequence;
  zuPendingFollows.set(p.id,Zu.followRequestId);
  const data={id:p.id,on:!p.following,requestId:Zu.followRequestId};
  if(DEMO){zuFollowSaved(data);return}
  Native.send('follow.set',data);zuPaint();
}
function zuFollowSaved(d){
  if(d.requestId!==undefined&&zuPendingFollows.get(d.id)!==d.requestId)return;
  zuPendingFollows.delete(d.id);
  S.following[d.id]=!!d.on;
  const known=zuKnown(d.id);if(known)known.fol=d.on?1:0;
  zuRelationshipFollowed(d);
  if(d.id!==Zu.id||d.requestId!==Zu.followRequestId)return;
  if(Zu.profile){const p=Zu.profile,changed=p.following!==!!d.on;p.following=!!d.on;if(changed)p.followers=Math.max(0,(p.followers||0)+(d.on?1:-1))}
  Zu.followBusy=false;Zu.followError='';zuPaint();
}
function zuHostCall(voice){
  const p=Zu.profile;if(!zuHostToMember(p)||Zu.loading||Zu.error||zuOffline())return;
  hostCallMember(p.id,voice,{name:p.name,avatarUrl:p.avatarUrl,city:p.city,gender:p.gender});
}
function zuMessage(){const p=zuPeer();if(p&&!Zu.error&&!zuOffline()&&zcCanChat(p.id))go('thread',p.id)}
function zuCall(){const p=Zu.profile;if(p&&!Zu.loading&&!Zu.error&&zuMember()&&zuApproved(p)&&!zuOffline())homeCall(p.id)}
function zuGift(){const p=Zu.profile;if(p&&!Zu.loading&&zuMember()&&zuApproved(p)&&!zuOffline())homeGifts(p.id)}
function zuWatch(){const p=Zu.profile;if(window.ZIMI_LIVE_STREAMING_ENABLED&&p?.stream&&!Zu.loading&&!zuOffline())homeOpen(p.id)}
function zuAvatarPressEnd(){clearTimeout(zuAvatarPressTimer);zuAvatarPressTimer=0}
function zuAvatarPressStart(event){
  if(event.pointerType==='mouse'&&event.button!==0)return;
  zuAvatarPressEnd();zuAvatarPressConsumed=false;
  const id=zuId(),target=event.currentTarget;
  zuAvatarPressTimer=setTimeout(()=>{
    zuAvatarPressTimer=0;
    if(!target.isConnected||!zuActive()||zuId()!==id)return;
    zuAvatarPressConsumed=true;zuOpenAvatarPreview();
  },450);
}
function zuAvatarTap(event){
  if(zuAvatarPressConsumed){event?.preventDefault();zuAvatarPressConsumed=false;return}
  if(zuSelf())zuEditMedia('avatar');
}
function zuAvatarKey(event){
  if(!['Enter',' '].includes(event.key)||event.repeat)return;
  event.preventDefault();zuAvatarPressEnd();zuAvatarPressConsumed=false;
  if(zuSelf()){zuEditMedia('avatar');return}
  zuOpenAvatarPreview();
}
function zuShare(){
  const p=zuPeer();if(!zuSelf()||!p?.id)return;
  if(DEMO){appNotice('Design preview · this opens your phone’s share sheet.');return}
  Native.send('profile.share',{id:p.id,name:p.name||'BinzoLive user'});
}

function zuSkeleton(kind='profile'){
  const shape=(width,height)=>skeletonLine(width,height);
  if(kind==='posts')return `<div class="zu-gallery zu-skeleton-gallery" role="status" aria-label="Loading profile photos" aria-busy="true">${Array.from({length:3},()=>'<div class="zu-photo zh-skeleton-shape" aria-hidden="true"></div>').join('')}</div>`;
  return `<div class="zu-profile-skeleton" role="status" aria-label="Loading profile details" aria-busy="true"><div aria-hidden="true"><div class="zu-skeleton-name">${shape('67%',28)}${shape('38%',13)}</div><div class="zu-skeleton-stats">${[1,2,3].map(()=>`<div>${shape('44px',24)}${shape('58px',10)}</div>`).join('')}</div>${shape('94%',13)}${shape('77%',13)}<div class="zu-skeleton-tags">${shape('85px',28)}${shape('95px',28)}</div></div></div>`;
}
function zuStatus(p){
  if(Zu.loading||Zu.error||p.private)return '';
  if(window.ZIMI_LIVE_STREAMING_ENABLED&&p.stream)return `<button id="zu-peer-presence" class="zu-presence is-live" onclick="zuWatch()"><i></i> Live now ${hi('arrow',13)}</button>`;
  const fallback=isHostPayload(p)?hostShownOnline(p):typeof p.online==='boolean'?p.online:null;
  const online=window.ZimiPeerPresence?window.ZimiPeerPresence.status(p.id,fallback):fallback;
  return `<span id="zu-peer-presence" class="zu-presence ${online?'is-online':''}" ${online===null?'hidden':''}><i></i>${online?'Online':'Currently offline'}</span>`;
}
function zuPaintPresence(){const badge=document.getElementById('zu-peer-presence'),p=zuPeer();if(zuActive()&&badge&&p)badge.outerHTML=zuStatus(p)}
function zuAvatar(p){
  const source=imageSrc(p?.avatarUrl);
  return source?`<img class="zh-photo-pending" src="${source}" alt="${esc(p.name||'Profile photo')}" data-face="${faceKind(p||{})}" decoding="async">`:face(p||{});
}
function zuOpenAvatarPreview(){
  const p=zuPeer();if(!p||Zu.loading||Zu.error)return;
  const source=imageSrc(p.avatarUrl),fallback=`<span class="zu-avatar zu-avatar-fallback"${source?' hidden':''}>${face(p)}</span>`;
  const media=source?`<img src="${source}" alt="${esc((p.name||'User')+' profile photo')}" draggable="false" decoding="async" onerror="this.hidden=true;this.nextElementSibling.hidden=false">${fallback}`:fallback;
  zuDialog(`${esc(p.name||'Profile')} · Profile photo`,`<div class="zu-avatar-preview-stage"><div class="zu-avatar-preview-media">${media}</div></div>`,'avatar');
}
function zuIdentity(p){
  const ready=!!Zu.profile&&!Zu.loading&&!Zu.error,host=zuApproved(p),canFollow=ready&&host&&zuMember()&&!zuSelf();
  const owner=zuSelf(),followBack=ready&&zuHostToMember(p),showFollow=canFollow||followBack;
  const memberOwner=owner&&!isHostWallet();
  const followLabel=Zu.followBusy?'Updating…':p.following?'Following':followBack&&p.followsYou?'Follow back':'Follow';
  const bio=`<p class="zu-bio">${esc(p.about||(owner?'':'A new face. A new connection. Say hello when you’re ready.'))}</p>`;
  const publicDiamonds=diamondFormat(DEMO?0:p.lifetimeGiftDiamondUnits);
  const leadStat=owner
    ?`<div><strong>${isHostWallet()?diamondProfileValue():contentBalance()}</strong><span>${isHostWallet()?'Diamonds':'Coins'}</span></div>`
    :host
      ?`<div role="group" aria-label="Lifetime Diamonds earned from gifts" title="Lifetime Diamonds earned from gifts"><strong${publicDiamonds==='—'?' aria-label="Diamond total unavailable"':''}>${publicDiamonds}</strong><span>Diamonds</span></div>`
      :`<div><strong>${Zu.postsLoading&&!Zu.page?skeletonLine('25px',19):Zu.postsError&&!Zu.page?'—':n(Zu.total)}</strong><span>Posts</span></div>`;
  const relationshipStats=['followers','following'].map(kind=>{const count=kind==='followers'?p.followers:p.followingCount,title=kind==='followers'?'Followers':'Following';return `<div><button type="button" class="zu-stat-button" aria-label="${owner?'View your '+kind:'View '+esc(p.name||'this user')+'’s '+kind}" onclick="zuOpenRelationships('${kind}')"><strong>${n(count||0)}</strong><span>${title}</span></button></div>`}).join('');
  const stats=`<div class="zu-stats" aria-label="Profile statistics">${leadStat}${relationshipStats}</div>`;
  const avatarEvents=`onpointerdown="zuAvatarPressStart(event)" onpointerup="zuAvatarPressEnd()" onpointercancel="zuAvatarPressEnd()" onpointerleave="zuAvatarPressEnd()" oncontextmenu="event.preventDefault()" onkeydown="zuAvatarKey(event)" onclick="zuAvatarTap(event)"`;
  // A private profile shows its name and photo only: no stats, bio, Follow or calls.
  if(p.private&&ready)return `<aside class="zu-overview"><div class="zu-identity-top"><button type="button" class="zu-avatar zu-avatar-previewable" ${avatarEvents} aria-label="View ${esc(p.name||'user')} profile photo" aria-description="Press and hold to view full screen">${zuAvatar(p)}</button></div><div class="zu-identity"><h1>${esc(p.name)}</h1></div></aside>`;
  return `<aside class="zu-overview"><div class="zu-identity-top">${owner?`<button type="button" class="zu-avatar zu-owner-avatar zu-avatar-previewable" ${avatarEvents} aria-label="Change profile photo" aria-description="Press and hold to view full screen">${zuAvatar(p)}<span class="zu-owner-camera">${zi('camera',14)}</span></button>`:`<button type="button" class="zu-avatar zu-avatar-previewable" ${avatarEvents} aria-label="View ${esc(p.name||'user')} profile photo" aria-description="Press and hold to view full screen">${zuAvatar(p)}${ready&&host?`<span class="zu-verified" aria-label="Verified creator">${hi('verified',19)}</span>`:''}</button>`}
    ${owner?`<button type="button" id="zu-edit-self" class="zu-owner-edit" aria-label="Edit profile" onclick="go('editprofile')">${zi('edit',14)}<span>Edit profile</span></button>`:showFollow?`<button id="zu-follow" class="zu-follow ${p.following?'is-following':''}" onclick="zuFollow()" aria-pressed="${!!p.following}" ${Zu.followBusy||zuOffline()?'disabled':''}>${hi(p.following?'check':'plus',16)}${followLabel}</button>`:''}</div>
    ${Zu.loading?zuSkeleton():Zu.error?`<div class="zu-error" role="alert"><h1>Profile unavailable</h1><p>${esc(Zu.error)}</p><button class="zu-secondary" onclick="zuRetry()">Try again</button></div>`:`
    <div class="zu-identity"><h1>${esc(p.name)}</h1>${ready&&!owner&&p.followsYou?'<span class="zu-follows-you">Follows you</span>':''}
    <div class="zu-meta">${personLocation(p)?`<span class="zu-meta-city" aria-label="Location: ${esc(personLocation(p))}">${zi('location',14)}<span>${esc(personLocation(p))}</span></span>`:''}${p.languages?.length?`<span class="zu-meta-language">${zi('language',14)}${esc(p.languages[0])}</span>`:''}${host&&p.category?`<span class="zu-category">${ci('sparkle',13)}${esc(p.category)}</span>`:''}</div>
    ${Zu.followError?`<p class="zu-inline-error" role="alert">${esc(Zu.followError)}</p>`:''}
    ${bio}${stats}
    ${owner?`<button type="button" class="zu-agency-link" onclick="ZimiAgency.open('profile')">${zi('people',18)} ${memberOwner||isApprovedHost()?'My agency':'Become a Host'} ${hi('arrow',16)}</button>`:''}
    ${!owner&&p.languages?.length?`<div class="zu-languages">${zi('language',15)}<span>${p.languages.map(esc).join(' · ')}</span></div>`:''}
    ${canFollow?`<button class="zu-gift" onclick="zuGift()" aria-label="Send a gift" ${zuOffline()?'disabled':''}><span class="zu-gift-icon">${hi('gift',22)}</span><span><b>Send a gift</b><small>Choose a gift to send</small></span>${hi('arrow',17)}</button>`:''}
    </div>`}</aside>`;
}
function zuMvpAvatar(supporter,index){
  const words=String(supporter.name||'').trim().split(/\s+/).filter(Boolean);
  const initials=(words.length?[words[0],...(words.length>1?[words.at(-1)]:[])].map(word=>Array.from(word)[0]).join(''):'?').toLocaleUpperCase();
  const src=imageSrc(supporter.avatarUrl);
  return `<span class="av zu-mvp-avatar zu-mvp-avatar-${index%6}" aria-hidden="true"><span>${esc(initials)}</span>${src?`<img src="${src}" alt="" loading="lazy" decoding="async">`:''}</span>`;
}
function zuMvpOpen(id){
  const supporter=Zu.mvpSupporters.find(row=>row.id===id);if(!supporter)return;
  const host=supporter.serverRole==='host'&&supporter.verified===true;
  const peer={id:supporter.id,name:supporter.name,avatarUrl:supporter.avatarUrl,role:host?'host':'sender',serverRole:host?'host':'user',verified:host};
  if(host)knowHost(peer);else personFrom(peer);
  go(host?'host':'user',supporter.id);
}
function zuMvpRows(){
  const leaders=Zu.mvpSupporters.slice(0,3),others=Zu.mvpSupporters.slice(3);
  const leaderRows=leaders.length?`<ol class="zu-mvp-podium" data-count="${leaders.length}" aria-label="Top three supporters">${leaders.map((supporter,index)=>`<li class="zu-mvp-place is-rank-${index+1}"><button type="button" class="zu-mvp-row zu-mvp-leader" data-supporter-id="${esc(supporter.id)}" aria-label="View ${esc(supporter.name)}'s profile, rank ${index+1}, ${n(supporter.coins)} coins" onclick="zuMvpOpen('${domId(supporter.id)}')"><span class="zu-mvp-rank">${index===0?hi('crown',15):index+1}</span>${zuMvpAvatar(supporter,index)}<span class="zu-mvp-name"><strong>${esc(supporter.name)}</strong></span><span class="zu-mvp-coins">${coinIcon(12)}<strong>${n(supporter.coins)}</strong><small>coins</small></span></button></li>`).join('')}</ol>`:'';
  const otherRows=others.length?`<ol class="zu-mvp-list" start="4" aria-label="More top supporters">${others.map((supporter,offset)=>{const index=offset+3;return `<li><button type="button" class="zu-mvp-row" data-supporter-id="${esc(supporter.id)}" aria-label="View ${esc(supporter.name)}'s profile, rank ${index+1}, ${n(supporter.coins)} coins" onclick="zuMvpOpen('${domId(supporter.id)}')"><span class="zu-mvp-rank">${index+1}</span>${zuMvpAvatar(supporter,index)}<span class="zu-mvp-name"><strong>${esc(supporter.name)}</strong><small>Rank ${index+1}</small></span><span class="zu-mvp-coins">${coinIcon(15)}<strong>${n(supporter.coins)}</strong><small>coins</small></span>${hi('arrow',15)}</button></li>`}).join('')}</ol>`:'';
  return leaderRows+otherRows;
}
function zuMvp(){
  const approved=zuApproved(Zu.profile);
  const body=!approved||DEMO?`<div class="zu-mvp-empty" role="status"><span aria-hidden="true">${hi('crown',24)}</span><h3>No MVP</h3></div>`
    :Zu.mvpLoading?`<div class="zu-mvp-loading" role="status" aria-label="Loading top supporters" aria-busy="true"><span class="zh-skeleton-shape" aria-hidden="true"></span><span class="zh-skeleton-shape" aria-hidden="true"></span><span class="zh-skeleton-shape" aria-hidden="true"></span></div>`
    :Zu.mvpError?`<div class="zu-mvp-error" role="alert"><p>${esc(Zu.mvpError)}</p><button type="button" class="zu-secondary" onclick="zuRetryMvps()">Try again</button></div>`
    :Zu.mvpLoaded&&Zu.mvpSupporters.length?zuMvpRows()
    :`<div class="zu-mvp-empty" role="status"><span aria-hidden="true">${hi('crown',24)}</span><h3>No MVP</h3></div>`;
  return `<section class="zu-mvp-board" aria-labelledby="zu-mvp-title"><header class="zu-mvp-heading"><h2 id="zu-mvp-title">Top supporters</h2><div class="zu-mvp-periods" role="group" aria-label="Top supporter period">${[['week','This week'],['all','All time']].map(([period,label])=>`<button type="button" aria-pressed="${Zu.mvpPeriod===period}" onclick="zuMvpPeriod('${period}')">${label}</button>`).join('')}</div></header>${body}</section>`;
}
function zuMedia(post,index){
  const src=imageSrc(post.mediaUrl),video=post.kind==='video';
  return `<button class="zu-photo ${src?'':'is-unavailable'}" aria-label="Open ${video?'video':'photo'} ${index+1}${post.caption?': '+esc(post.caption):''}" onclick="zuOpenPhoto(${index})" ${src?'':'disabled'}>
    ${src?(video?`<video src="${src}" muted playsinline preload="metadata" aria-hidden="true"></video>`:`<img class="zh-photo-pending" src="${src}" alt="${esc(post.caption||'Photo shared by '+Zu.profile.name)}" loading="lazy" decoding="async" onerror="this.hidden=true;this.parentElement.classList.add('is-unavailable')">`):''}
    <span class="zu-media-unavailable">${ci('image',23)}<span>Media unavailable</span></span><span class="zu-photo-shade"></span>${video?`<span class="zu-play">${hi('play',19)}</span>`:''}<span class="zu-photo-expand">${hi('arrow',16)}</span></button>`;
}
function zuPosts(p){
  if(!zuGalleryAllowed(p))return `<div class="zu-empty">${ci('image',30)}<h2>No photos yet</h2><p>This account has no shared posts.</p></div>`;
  if(Zu.postsLoading&&!Zu.page)return zuSkeleton('posts');
  return `${Zu.posts.length?`<div class="zu-gallery">${Zu.posts.map(zuMedia).join('')}</div>`:!Zu.postsError?`<div class="zu-empty">${ci('image',30)}<h2>No photos yet</h2><p>${zuSelf()?'Your uploaded photos appear here.':'Photos and updates from '+esc(first(p.name))+' will appear here.'}</p>${zuSelf()?'<button class="zu-text-button" onclick="zuEditMedia(\'photos\')">'+zi('camera',17)+' Upload a photo</button>':''}</div>`:''}
    ${Zu.postsError?`<div class="zu-error zu-post-error" role="alert"><p>${esc(Zu.postsError)}</p><button class="zu-secondary" onclick="zuLoadPosts(${!!Zu.page})">Retry photos</button></div>`:''}
    ${Zu.postsLoading?zuSkeleton('posts'):Zu.page*Zu.limit<Zu.total?'<button class="zu-load-more" onclick="zuLoadPosts(true)">Load more posts</button>':''}`;
}
function zuContent(p){
  if(Zu.loading)return `<div class="zu-content">${zuSkeleton('posts')}</div>`;
  if(Zu.error||!p)return '';
  if(p.private)return `<div class="zu-content"><div class="zu-empty zu-private" role="status">${I('lock',28)}<h2>This profile is private</h2><p>${esc(first(p.name||'')||'This member')} keeps their profile private.</p></div></div>`;
  return `<div class="zu-content">${window.ZIMI_LIVE_STREAMING_ENABLED&&p.stream?`<section class="zu-live-card"><div class="zu-live-symbol">${hi('broadcast',24)}</div><div><span><i></i> LIVE RIGHT NOW</span><h2>${esc(p.stream.title||'Come join the conversation')}</h2><p>${n(p.stream.viewers||0)} watching · Drop in and say hello</p></div><button onclick="zuWatch()" ${zuOffline()?'disabled':''}>Join live ${hi('arrow',16)}</button></section>`:''}
    <div class="zu-content-header"><div class="zu-tabs" role="tablist" aria-label="Profile content" onkeydown="zuTabKeys(event)">${['posts','mvp'].map(tab=>`<button id="zu-tab-${tab}" role="tab" aria-selected="${Zu.tab===tab}" aria-controls="zu-panel" tabindex="${Zu.tab===tab?0:-1}" onclick="zuTab('${tab}')">${hi(tab==='posts'?'grid':'crown',17)}${tab==='posts'?'Posts':'MVP'}${tab==='posts'&&zuGalleryAllowed(p)?`<span>${Zu.postsLoading&&!Zu.page?'…':Zu.total}</span>`:''}</button>`).join('')}</div>${zuSelf()?`<button type="button" id="zu-upload-self" class="zu-add-photo" aria-label="Upload photos" onclick="zuEditMedia('photos')" ${zuOffline()?'disabled':''}>${hi('plus',18)}</button>`:''}</div>
    <div id="zu-panel" class="zu-panel" role="tabpanel" aria-labelledby="zu-tab-${Zu.tab}" tabindex="0">${Zu.tab==='mvp'?zuMvp():zuPosts(p)}</div></div>`;
}
function zuActions(p){
  if(!p||Zu.error||p.private)return '';
  if(zuSelf())return '';
  const ready=!!Zu.profile&&!Zu.loading,host=zuApproved(p),canCall=ready&&host&&zuMember()&&!zuOffline();
  const messageBlocked=zuOffline()||!zcCanChat(p.id),hostCalls=ready&&zuHostToMember(p);
  return `<div class="zu-actionbar"><div class="zu-actionbar-inner">${host&&zuMember()?`<div class="zu-call-info"><span>Video call rate</span><strong>${Zu.loading?'Checking call rate…':Number.isFinite(p.ratePerMin)?p.ratePerMin>0?`${hi('rings',15)} ${n(p.ratePerMin)} <small>coins / min</small>`:'Free calls':'Call rate unavailable'}</strong></div>`:''}
    <div class="zu-action-buttons ${hostCalls?'has-host-calls':''}"><button id="zu-message" class="zu-message" aria-label="Message" onclick="zuMessage()" ${messageBlocked?'disabled':''}>${hi('chat',20)}<span>Message</span></button>${host&&zuMember()?`<button id="zu-call" class="zu-call" onclick="zuCall()" ${canCall?'':'disabled'}>${hi('vid',21)}<span>Start video call</span></button>`:''}${hostCalls?`<button id="zu-voice-call" class="zu-call zu-call-voice" aria-label="Voice call" onclick="zuHostCall(true)" ${zuOffline()?'disabled':''}>${hi('ph',20)}<span>Voice</span></button><button id="zu-video-call" class="zu-call" aria-label="Video call" onclick="zuHostCall(false)" ${zuOffline()?'disabled':''}>${hi('vid',21)}<span>Video</span></button>`:''}</div></div></div>`;
}
function zuScreen(){
  const p=zuPeer(),cover=imageSrc(p?.coverUrl),owner=zuSelf();
  const pageClass=`zu-reference-page ${owner?'zu-own-page':'zu-public-page'} ${zuApproved(p)?'zu-host-page':'zu-user-page'}${p?.private?' zu-private-page':''}${owner&&!isHostWallet()?' zu-member-page':''}${personLocation(p)?' zu-has-city':''}${p?.languages?.length?' zu-has-language':''}`;
  return `<section class="zu-page ${pageClass}" aria-label="${owner?'Your profile':'User profile'}"><div class="zu-cover ${cover?'has-photo':''}">${cover?`<img class="zu-cover-photo zh-photo-pending" src="${cover}" alt="${esc(p.name)}’s cover" onerror="this.hidden=true;this.parentElement.classList.remove('has-photo')">`:`<div class="zu-cover-art" aria-hidden="true"><i></i><i></i><i></i><span>${ci('image',22)}</span></div>`}<div class="zu-cover-shade"></div>
    <header class="zu-toolbar">${backButton('zuBack()',{media:true})}<span>Profile</span>${owner?`<button class="zu-toolbar-more" aria-label="Share profile" onclick="zuShare()" ${!p||Zu.error?'disabled':''}>${hi('share',20)}</button>`:`<button class="zu-toolbar-more" aria-label="More profile options" onclick="zuOpenOptions()" ${!p||Zu.error?'disabled':''}>${ci('more',21)}</button>`}</header>${owner?`<input id="zu-cover-input" type="file" accept="image/*" aria-label="Choose cover photo" onchange="zuPickCover(event)" hidden><button type="button" class="zu-cover-upload" aria-label="Change cover photo" onclick="zuEditMedia('cover')" ${zuOffline()||ZuCover.preparing||ZuCover.saving||Zu.loading||!Zu.profile?'disabled':''}>${ci('image',18)} ${ZuCover.preparing?'Preparing…':ZuCover.saving?'Saving…':'Change cover'}</button>`:''}${p?zuStatus(p):''}</div>
    <div class="zu-layout">${zuIdentity(p||{})}${zuContent(p)}</div>${zuActions(p)}${homeGiftSheet()}</section>`;
}

function zuCloseDialog(force=false){
  if(Zu.dialog==='cover'&&ZuCover.saving&&!force)return;
  if(Zu.dialog==='cover'&&!ZuCover.saving){ZuCover.run++;Object.assign(ZuCover,{photo:'',error:'',preparing:false})}
  if(Zu.dialog==='relationships'){ZuRelationships.requestId=++Zu.sequence;ZuRelationships.loading=false}
  const dialog=document.getElementById('zu-dialog');
  if(dialog){dialog.querySelector('video')?.pause();dialog.close();dialog.remove()}
  Zu.dialog='';
}
function zuDialog(title,body,kind){
  const originFocus=document.getElementById('zu-dialog')?Zu.dialogFocus:document.activeElement;
  zuCloseDialog();Zu.dialogFocus=originFocus;Zu.dialog=kind;
  const dialog=document.createElement('dialog');dialog.id='zu-dialog';dialog.className='zu-dialog'+(kind==='photo'?' zu-photo-dialog':kind==='relationships'?' zu-relationships-dialog':kind==='avatar'?' zu-avatar-dialog zu-avatar-preview':'');dialog.setAttribute('aria-labelledby','zu-dialog-title');if(kind==='avatar')dialog.setAttribute('role','dialog');
  const heading=kind==='relationships'?`${backButton('zuCloseDialog()',{label:'Back to profile'})}<h2 id="zu-dialog-title">${title}</h2>`:`<h2 id="zu-dialog-title">${title}</h2><button class="zu-icon-button" aria-label="${kind==='avatar'?'Close profile photo':'Close'}" onclick="zuCloseDialog()">${hi('close',20)}</button>`;
  dialog.innerHTML=`<header>${heading}</header>${body}`;
  dialog.addEventListener('close',()=>{dialog.querySelector('video')?.pause();dialog.remove();if(document.getElementById('zu-dialog'))return;Zu.dialog='';if(originFocus?.isConnected)originFocus.focus({preventScroll:true})});
  dialog.addEventListener('cancel',event=>{if(kind==='avatar'){event.preventDefault();zuCloseDialog();return}if(kind==='cover'){event.preventDefault();if(!ZuCover.saving)zuCloseDialog()}});
  dialog.addEventListener('click',event=>{if(event.target!==dialog||kind==='cover'&&ZuCover.saving)return;if(kind==='avatar'){zuCloseDialog();return}const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)zuCloseDialog()});
  document.body.append(dialog);dialog.showModal();return dialog;
}
function zuOpenOptions(){
  const p=zuPeer();if(!p||Zu.error)return;
  zuDialog('Profile options',`<p class="zu-dialog-intro">${esc(p.name||'BinzoLive user')}</p><label class="zu-id-field">Account ID<input id="zu-copy-field" readonly value="${esc(p.id)}" aria-label="Account ID"></label><button class="zu-option" onclick="zuCopyId()">${hi('copy',18)} Copy account ID</button><button class="zu-option zu-danger-text" onclick="window.ZimiReport.open({targetType:'user',targetId:'${domId(p.id)}',name:'${esc(first(p.name||'this user')).replace(/'/g,'&#39;')}'})">${hi('info',18)} Report user</button><button class="zu-option zu-danger-text" onclick="zuConfirmBlock()">${zi('shield',18)} Block user</button><p class="zu-dialog-status" role="status"></p>`,'options');
}

function zuChooseCover(){
  if(!zuSelf()||!Zu.profile||Zu.loading||Zu.error||zuOffline()||ZuCover.preparing||ZuCover.saving||S.mediaPreparing||S.profileSaving)return;
  (document.getElementById('zu-cover-dialog-input')||document.getElementById('zu-cover-input'))?.click();
}
async function zuPickCover(event){
  const file=event.target.files?.[0];event.target.value='';
  if(!file||!zuSelf()||ZuCover.preparing||ZuCover.saving||zuOffline())return;
  const owner=zuSelfId(),run=++ZuCover.run;
  Object.assign(ZuCover,{owner,preparing:true,error:''});zuPaint();zuPaintCover();
  const current=()=>run===ZuCover.run&&owner===zuSelfId()&&zuSelf()&&Zu.id===owner;
  try{
    const photo=await obReadPhoto(file);
    if(!current())return;
    if(photo.length>2*1024*1024)throw new Error('This photo is still too large. Choose a smaller image.');
    ZuCover.photo=photo;
  }catch(error){if(current())ZuCover.error=error.message||'This image could not be prepared. Choose another photo.'}
  finally{
    if(current()){
      ZuCover.preparing=false;zuPaint();
      if(Zu.dialog!=='cover')zuDialog('Change cover','<div id="zu-cover-editor"></div>','cover');
      zuPaintCover();
    }
  }
}
function zuPaintCover(){
  const target=document.getElementById('zu-cover-editor');if(!target||Zu.dialog!=='cover')return;
  const busy=ZuCover.saving||ZuCover.preparing;
  const preview=imageSrc(ZuCover.photo||Zu.profile?.coverUrl);
  target.setAttribute('aria-busy',String(busy));
  target.innerHTML=`${preview?`<img class="zu-cover-preview" src="${preview}" alt="New cover preview">`:''}<input id="zu-cover-dialog-input" type="file" accept="image/*" onchange="zuPickCover(event)" hidden><button type="button" class="zu-text-button" onclick="zuChooseCover()" ${busy||zuOffline()?'disabled':''}>Choose another photo</button>${busy?`<p class="zu-cover-progress" role="status">${ZuCover.preparing?'Preparing photo…':'Saving cover…'}</p>`:''}${ZuCover.error?`<p class="zu-dialog-status" role="alert">${esc(ZuCover.error)}</p>`:''}<div class="zu-dialog-actions"><button type="button" class="zu-secondary" onclick="zuCloseDialog()" ${ZuCover.saving?'disabled':''}>Cancel</button><button type="button" class="zu-cover-save" onclick="zuSaveCover()" ${busy||!ZuCover.photo||zuOffline()?'disabled':''}>${ZuCover.saving?'Saving…':'Save cover'}</button></div>`;
  const close=document.querySelector('#zu-dialog header button');if(close)close.disabled=ZuCover.saving;
}
function zuSaveCover(){
  if(!zuSelf()||ZuCover.owner!==zuSelfId()||!ZuCover.photo||ZuCover.preparing||ZuCover.saving||zuOffline())return;
  ZuCover.saving=true;ZuCover.error='';ZuCover.requestId=++Zu.sequence;zuPaintCover();zuPaint();
  if(DEMO){zuCoverSaved({requestId:ZuCover.requestId,account:{user:{...S.user,id:zuSelfId(),coverUrl:ZuCover.photo}}});return}
  Native.send('profile.cover.save',{photo:ZuCover.photo,requestId:ZuCover.requestId});
}
function zuCoverSaved(data){
  if(!ZuCover.saving||data.requestId!==ZuCover.requestId||ZuCover.owner!==zuSelfId()||data.account?.user?.id!==zuSelfId())return;
  const user=data.account.user;S.coverData=user.coverUrl||'';
  S.user={...S.user,coverUrl:user.coverUrl,coverKey:user.coverKey};
  if(S.mediaDirty)delete S.mediaDirty.cover;
  if(Zu.id===zuSelfId()&&Zu.profile){Zu.profile.coverUrl=S.coverData;Zu.loading=false;Zu.error='';Zu.requestId=++Zu.sequence}
  ZuCover.saving=false;
  if(Zu.dialog==='cover')zuCloseDialog();
  Object.assign(ZuCover,{photo:'',error:'',preparing:false});zuPaint();appNotice('Cover photo updated.');obHaptic('success');
}
Native.on('profile.cover.saved',zuCoverSaved);
Native.on('profile.cover.error',data=>{
  if(!ZuCover.saving||data.requestId!==ZuCover.requestId||ZuCover.owner!==zuSelfId())return;
  ZuCover.saving=false;ZuCover.error=data.message||'Could not save your cover. Please try again.';
  if(Zu.dialog==='cover')zuPaintCover();else Object.assign(ZuCover,{photo:'',error:''});zuPaint();
});
for(const type of ['session','auth.ok'])Native.on(type,data=>{
  if(!ZuCover.owner||ZuCover.owner===data.user?.id)return;
  if(Zu.dialog==='cover')zuCloseDialog(true);
  Object.assign(ZuCover,{owner:'',photo:'',preparing:false,saving:false,error:'',run:ZuCover.run+1,requestId:++Zu.sequence});
});

/* Opens even while the profile reloads, so Back from a listed person lands on the list again. */
function zuOpenRelationships(kind){
  const owner=zuId();
  if(!zuActive()||!owner||Zu.error||!['followers','following'].includes(kind))return;
  const self=zuSelf(),name=(Zu.id===owner&&Zu.profile?.name)||zuPeer()?.name||'';
  if(Zu.dialog!=='relationships'||ZuRelationships.owner!==owner)zuDialog(self?'Your connections':esc(name||'Connections'),'<div id="zu-relationships"></div>','relationships');
  Object.assign(ZuRelationships,{owner,name,self,kind,users:[],total:0,page:0,error:'',followError:'',loading:false});
  zuLoadRelationships();
}
function zuLoadRelationships(more=false){
  const state=ZuRelationships;
  if(Zu.dialog!=='relationships'||!state.owner||state.owner!==zuId()||state.loading)return;
  state.loading=true;state.error='';state.requestedPage=more?state.page+1:1;state.requestId=++Zu.sequence;
  if(!more){state.users=[];state.page=0}
  zuPaintRelationships();
  if(DEMO){state.loading=false;state.total=0;state.page=1;zuPaintRelationships();return}
  Native.send('relationships.load',{id:state.owner,kind:state.kind,page:state.requestedPage,requestId:state.requestId});
}
function zuRelationshipKeys(event){
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();const kind=event.key==='Home'?'followers':event.key==='End'?'following':ZuRelationships.kind==='followers'?'following':'followers';
  zuOpenRelationships(kind);document.getElementById('zu-relationships-'+kind)?.focus();
}
/* Every row opens that person's profile page; a private one shows name and photo only. */
function zuRelationshipOpen(id){
  const peer=ZuRelationships.users.find(person=>person.id===id);
  if(!peer)return;
  if(peer.serverRole==='host')knowHost(peer);else personFrom(peer);
  if(peer.canViewProfile)zuPrivatePeople.delete(zuPrivateKey(peer.id));else zuPrivatePeople.add(zuPrivateKey(peer.id));
  // go() records this list in the return route before it closes the list.
  go(peer.id===zuSelfId()?'profile':peer.serverRole==='host'?'host':'user',peer.id);
}
/* Follow / Follow back / Following, wherever the server allows this viewer to follow the row. */
function zuRelationshipFollowButton(peer){
  if(!peer.canFollow||peer.id===zuSelfId())return '';
  const id=domId(peer.id),busy=zuPendingFollows.has(peer.id),following=!!peer.following;
  const label=following?'Following':peer.followsYou?'Follow back':'Follow';
  return `<button type="button" id="zu-person-follow-${id}" class="zu-relationship-follow${following?' is-following':''}" aria-label="${esc(label+' '+peer.name)}" aria-pressed="${following}" aria-disabled="${busy||zuOffline()}"${busy?' aria-busy="true"':''} onclick="zuRelationshipFollow('${id}')">${label}</button>`;
}
function zuRelationshipFollow(id){
  const peer=ZuRelationships.users.find(person=>person.id===id);
  if(!peer?.canFollow||peer.id===zuSelfId()||zuPendingFollows.has(id)||zuOffline())return;
  const data={id,on:!peer.following,requestId:++Zu.sequence};
  zuPendingFollows.set(id,data.requestId);ZuRelationships.followError='';zuPaintRelationships();
  if(DEMO){zuFollowSaved(data);return}
  Native.send('follow.set',data);
}
function zuRelationshipFollowed(d){
  const peer=ZuRelationships.users.find(person=>person.id===d.id);if(!peer)return;
  const changed=!!peer.following!==!!d.on;peer.following=!!d.on;
  // Your own profile's Following count moves with every follow you make.
  if(changed&&Zu.profile&&Zu.id===zuSelfId()){Zu.profile.followingCount=Math.max(0,(Zu.profile.followingCount||0)+(d.on?1:-1));zuPaint()}
  zuPaintRelationships();
}
function zuRelationshipAvatar(peer,index){
  const words=String(peer.name||'').trim().split(/\s+/).filter(Boolean);
  const initials=(words.length?[words[0],...(words.length>1?[words.at(-1)]:[])].map(word=>Array.from(word)[0]).join(''):'?').toLocaleUpperCase();
  const src=imageSrc(peer.avatarUrl);
  return `<span class="av zu-relationship-avatar zu-relationship-color-${index%6}" aria-hidden="true"><span>${esc(initials)}</span>${src?`<img src="${src}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`:''}</span>`;
}
function zuPaintRelationships(){
  const target=document.getElementById('zu-relationships'),state=ZuRelationships;
  if(!target||Zu.dialog!=='relationships')return;
  const focusId=target.contains(document.activeElement)?document.activeElement?.id:'';
  const title=state.kind==='followers'?'followers':'following';
  const whose=state.self?'Your':(state.name||'This user')+'’s',who=first(state.name)||'This user';
  const empty=state.self
    ?state.kind==='followers'?['No followers yet','People who follow you will appear here.']:['You’re not following anyone yet','Creators you follow will appear here.']
    :state.kind==='followers'?['No followers yet',`People who follow ${who} will appear here.`]:[`${who} isn’t following anyone yet`,`Accounts ${who} follows will appear here.`];
  const rows=state.users.map((peer,index)=>{
    const id=domId(peer.id),follow=zuRelationshipFollowButton(peer);
    const subtitle=peer.id===zuSelfId()?'You':!peer.canViewProfile?'Private profile':peer.city||(peer.serverRole==='host'?'Creator':'User');
    // The row opens the profile; the Follow button sits beside it, never inside it.
    const body=`${zuRelationshipAvatar(peer,index)}<span class="zu-relationship-name"><strong>${esc(peer.name)}</strong><small>${esc(subtitle)}</small></span>${follow?'':hi('arrow',18)}`;
    return `<li class="zu-relationship-item"><button type="button" id="zu-person-${id}" class="zu-relationship-row" aria-label="View ${esc(peer.name)}'s profile" onclick="zuRelationshipOpen('${id}')">${body}</button>${follow}</li>`;
  }).join('');
  target.innerHTML=`<div class="zu-relationship-tabs" role="tablist" aria-label="${esc(whose)} connections" onkeydown="zuRelationshipKeys(event)">${['followers','following'].map(kind=>`<button type="button" role="tab" id="zu-relationships-${kind}" aria-selected="${state.kind===kind}" aria-controls="zu-relationship-panel" tabindex="${state.kind===kind?0:-1}" onclick="zuOpenRelationships('${kind}')">${kind==='followers'?'Followers':'Following'}</button>`).join('')}</div><div id="zu-relationship-panel" role="tabpanel" aria-labelledby="zu-relationships-${state.kind}">${state.followError?`<p class="zu-relationship-error" role="alert">${esc(state.followError)}</p>`:''}${rows?`<ul class="zu-relationship-list" aria-label="${esc(whose)} ${title}">${rows}</ul>`:''}${state.loading?contentSkeleton('rows','Loading '+title,state.page?2:5):state.error?`<div class="zu-error" role="alert"><p>${esc(state.error)}</p><button type="button" class="zu-secondary" onclick="zuLoadRelationships(${state.requestedPage>1})">Try again</button></div>`:!state.users.length?`<div class="zu-empty"><h2>${esc(empty[0])}</h2><p>${esc(empty[1])}</p></div>`:state.page*state.limit<state.total?'<button type="button" class="zu-secondary zu-relationship-more" onclick="zuLoadRelationships(true)">Load more</button>':''}</div>`;
  if(focusId)document.getElementById(focusId)?.focus({preventScroll:true});
}
function zuRelationshipsMatch(d){return Zu.dialog==='relationships'&&!!ZuRelationships.owner&&ZuRelationships.owner===zuId()&&d.id===ZuRelationships.owner&&d.requestId===ZuRelationships.requestId}
Native.on('data.relationships',d=>{
  if(!zuRelationshipsMatch(d)||d.kind!==ZuRelationships.kind)return;
  const state=ZuRelationships,rows=d.users||[];
  for(const peer of rows)if(peer.canViewProfile)zuPrivatePeople.delete(zuPrivateKey(peer.id));
  state.users=d.page>1?[...state.users,...rows.filter(peer=>!state.users.some(old=>old.id===peer.id))]:rows;
  Object.assign(state,{page:d.page,total:d.total,limit:d.limit,loading:false,error:''});
  if(Zu.id===state.owner&&Zu.profile)Zu.profile[state.kind==='followers'?'followers':'followingCount']=state.total;
  zuPaint();zuPaintRelationships();
});
Native.on('data.loading',d=>{
  if(d.resource!=='relationships'||!zuRelationshipsMatch(d))return;
  ZuRelationships.loading=!!d.loading;ZuRelationships.error=d.error||'';zuPaintRelationships();
});
async function zuCopyId(){
  const id=zuPeer()?.id;if(!id)return;
  try{
    if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(id);
    else{const input=document.createElement('textarea');input.value=id;input.className='zu-copy-helper';(document.getElementById('zu-dialog')||document.body).append(input);input.select();const copied=document.execCommand('copy');input.remove();if(!copied)throw new Error('unavailable')}
    appNotice('Account ID copied.');
  }catch{if(!document.getElementById('zu-copy-field'))zuOpenOptions();const field=document.getElementById('zu-copy-field');field?.focus();field?.select();const status=document.querySelector('.zu-dialog-status');if(status)status.textContent='Select and copy the account ID above.'}
}
function zuConfirmBlock(){
  const p=zuPeer();if(!p)return;
  zuDialog('Block '+esc(first(p.name))+'?',`<div class="zu-block-symbol">${zi('shield',26)}</div><p class="zu-dialog-intro">You won’t see each other in discovery or be able to start new chats or calls. You can unblock them in Profile & Settings.</p><p class="zu-dialog-status" role="alert"></p><div class="zu-dialog-actions"><button class="zu-secondary" onclick="zuCloseDialog()">Cancel</button><button class="zu-block-confirm" onclick="zuBlock()" ${Zu.blockBusy?'disabled':''}>${Zu.blockBusy?'Blocking…':'Block user'}</button></div>`,'block');
}
function zuBlock(){
  const p=zuPeer();if(!p||Zu.blockBusy||zuOffline())return;
  Zu.blockBusy=true;Zu.blockRequestId=++Zu.sequence;
  zuPendingBlocks.set(p.id,Zu.blockRequestId);
  const button=document.querySelector('.zu-block-confirm');if(button){button.disabled=true;button.textContent='Blocking…'}
  const status=document.querySelector('.zu-dialog-status');if(status)status.textContent='';
  const data={id:p.id,blocked:true,requestId:Zu.blockRequestId};
  if(DEMO){zuBlocked(data);return}Native.send('block.set',data);
}
function zuBlocked(d){
  if(zuPendingBlocks.get(d.id)!==d.requestId)return;
  zuPendingBlocks.delete(d.id);
  if(d.id!==Zu.id||d.requestId!==Zu.blockRequestId||!d.blocked)return;
  Zu.blockBusy=false;zuCloseDialog();if(zuActive()&&zuCurrent())go('home');appNotice('User blocked. You can manage blocked accounts in Settings.');
}
function zuConfirmDelete(){
  const post=Zu.posts[Zu.gallery];if(!zuSelf()||!post||Zu.deleting)return;
  Zu.deleteCandidate={...post,owner:Zu.id};
  zuDialog('Delete this post?',`<p class="zu-dialog-intro">This photo will be removed from your profile. This cannot be undone.</p><p class="zu-dialog-status" role="alert"></p><div class="zu-dialog-actions"><button class="zu-secondary" onclick="zuCloseDialog()">Cancel</button><button class="zu-block-confirm" onclick="zuDeletePost()">Delete post</button></div>`,'delete-post');
}
function zuDeletePost(){
  const post=Zu.deleteCandidate;if(!zuSelf()||post?.owner!==Zu.id||Zu.deleting||zuOffline())return;
  Zu.deleting={...post,requestId:++Zu.sequence};
  const button=document.querySelector('.zu-block-confirm');if(button){button.disabled=true;button.textContent='Deleting…'}
  const data={id:post.id,requestId:Zu.deleting.requestId};
  if(DEMO){zuPostDeleted(data);return}Native.send('media.post.delete',data);
}
function zuPostDeleted(d){
  const pending=Zu.deleting;if(!pending||pending.id!==d.id||pending.requestId!==d.requestId)return;
  Zu.deleting=null;Zu.deleteCandidate=null;
  S.postData=S.postData.filter(url=>url!==pending.mediaUrl);
  if(Zu.id===pending.owner){
    Zu.posts=Zu.posts.filter(post=>post.id!==d.id);Zu.total=Math.max(0,Zu.total-1);
    Zu.postsLoading=false;Zu.postsRequestId=++Zu.sequence;
    if(Zu.dialog==='delete-post')zuCloseDialog();
    if(zuActive()&&zuSelf()){zuLoadPosts();zuPaint()}
  }
  appNotice('Post deleted.');
}
Native.on('post.deleted',zuPostDeleted);
Native.on('post.delete.error',d=>{
  if(Zu.deleting?.id!==d.id||Zu.deleting.requestId!==d.requestId)return;
  Zu.deleting=null;
  if(Zu.dialog!=='delete-post')return;
  const status=document.querySelector('.zu-dialog-status');if(status)status.textContent=d.message||'Could not delete this post. Try again.';
  const button=document.querySelector('.zu-block-confirm');if(button){button.disabled=false;button.textContent='Delete post'}
});
Native.on('post.saved',()=>{if(zuActive()&&zuSelf()&&Zu.profile)zuLoadPosts()});

/* Availability is server-owned. Permission to place a manual call does not
   make an offline host appear online. */
function zuShownPresence(p){if(p&&isHostPayload(p))Object.assign(p,{online:hostShownOnline(p),availableForCall:hostCallable(p)});return p}
Native.on('data.publicProfile',d=>{
  if(!zuMatches(d))return;
  Zu.profile=zuShownPresence(d.profile);Zu.loading=false;Zu.error='';zuRemember(d.profile);
  // A list reopened on Back may have been titled before the name arrived.
  if(Zu.dialog==='relationships'&&ZuRelationships.owner===d.id&&!ZuRelationships.self&&d.profile.name){
    ZuRelationships.name=d.profile.name;const heading=document.getElementById('zu-dialog-title');if(heading)heading.textContent=d.profile.name;zuPaintRelationships();
  }
  if(Zu.tab==='mvp')zuLoadMvps();
  if(zuGalleryAllowed(d.profile)&&!Zu.page&&!Zu.postsLoading)zuLoadPosts();
  zuPaint();
});
Native.on('profile.account',d=>{
  if(d.user?.id!==zuSelfId()||Zu.id!==zuSelfId()||!Zu.profile)return;
  const u=d.user;
  Object.assign(Zu.profile,{name:u.name,avatarUrl:u.avatarUrl,coverUrl:u.coverUrl,city:u.city,country:u.country||'',about:u.about,gender:u.gender,languages:u.languages||[]});
  Zu.requestId=++Zu.sequence;Zu.loading=false;Zu.error='';
  zuPaint();
});
Native.on('data.publicPosts',d=>{
  if(!zuMatches(d,true))return;
  const rows=(d.posts||[]).filter(post=>imageSrc(post.mediaUrl));
  Zu.posts=d.page>1?[...Zu.posts,...rows.filter(post=>!Zu.posts.some(old=>old.id===post.id))]:rows;
  Zu.total=d.total||0;Zu.page=d.page||1;Zu.limit=d.limit||20;Zu.postsLoading=false;Zu.postsError='';zuPaint();
  if(typeof zuFeedSync==='function')zuFeedSync();
});
function zuMvpMatches(d){return d.id===Zu.id&&d.period===Zu.mvpRequestPeriod&&d.requestId===Zu.mvpRequestId}
function zuMvpSupporter(row){
  const id=domId(row?.id),name=typeof row?.name==='string'?row.name.trim():'',coins=Number(row?.coins);
  if(!id||!name||!Number.isSafeInteger(coins)||coins<=0)return null;
  return {id,name,avatarUrl:typeof row.avatarUrl==='string'?row.avatarUrl:'',coins,serverRole:row.serverRole==='host'?'host':'user',verified:row.verified===true};
}
Native.on('data.profileMvps',d=>{
  if(!zuMvpMatches(d))return;
  const seen=new Set(),supporters=[];
  for(const raw of Array.isArray(d.supporters)?d.supporters:[]){const supporter=zuMvpSupporter(raw);if(!supporter||seen.has(supporter.id))continue;seen.add(supporter.id);supporters.push(supporter)}
  Object.assign(Zu,{mvpSupporters:supporters,mvpLoading:false,mvpLoaded:true,mvpError:''});zuPaint();
});
Native.on('data.loading',d=>{
  if(d.resource==='publicProfile'&&zuMatches(d)){Zu.loading=!!d.loading;Zu.error=d.error||'';zuPaint()}
  if(d.resource==='publicPosts'&&zuMatches(d,true)){Zu.postsLoading=!!d.loading;Zu.postsError=d.error||'';zuPaint();if(typeof zuFeedSync==='function')zuFeedSync()}
  if(d.resource==='profileMvps'&&zuMvpMatches(d)){Zu.mvpLoading=!!d.loading;Zu.mvpError=d.error||'';if(d.error)Zu.mvpLoaded=false;zuPaint()}
});
Native.on('data.home',d=>{
  if(!zuActive()||!Zu.profile||Zu.loading)return;
  const peer=[...(d.hosts||[]),...(d.stage||[]),d.featured].find(p=>p?.id===Zu.id);
  if(!peer)return;
  // Live discovery events may update availability without replacing profile
  // counts, a pending relationship write, or the current gallery selection.
  // An explicit presence snapshot can omit the manual availability override.
  if(typeof peer.online==='boolean'&&!Object.hasOwn(peer,'onlineForCalls'))delete Zu.profile.onlineForCalls;
  for(const key of ['online','onlineForCalls','availableForCall','verified','ratePerMin','stream'])if(Object.hasOwn(peer,key))Zu.profile[key]=peer[key];
  zuShownPresence(Zu.profile);zuPaint();
});
Native.on('follow.saved',zuFollowSaved);
Native.on('follow.error',d=>{
  if(zuPendingFollows.get(d.id)!==d.requestId)return;
  zuPendingFollows.delete(d.id);
  // A toast would sit under the full-page list, so the list shows its own alert.
  if(ZuRelationships.users.some(person=>person.id===d.id)){ZuRelationships.followError=d.message||'Could not update your follow. Please try again.';zuPaintRelationships()}
  if(d.id!==Zu.id||d.requestId!==Zu.followRequestId)return;
  Zu.followBusy=false;Zu.followError=d.message||'Could not update your follow. Please try again.';zuPaint();
});
Native.on('block.saved',zuBlocked);
Native.on('block.error',d=>{
  if(zuPendingBlocks.get(d.id)!==d.requestId)return;
  zuPendingBlocks.delete(d.id);
  if(d.id!==Zu.id||d.requestId!==Zu.blockRequestId)return;
  Zu.blockBusy=false;const status=document.querySelector('.zu-dialog-status');if(status)status.textContent=d.message||'Could not block this user. Try again.';
  const button=document.querySelector('.zu-block-confirm');if(button){button.disabled=false;button.textContent='Block user'}
});
// Catalog and gift outcomes otherwise repaint only the discovery screens.
for(const type of ['data.catalog','gift.sent','wallet.balance'])Native.on(type,()=>{if(zuActive()&&Home.giftTo)zuPaint()});
Native.on('gift.sent',d=>{if(!zuActive())return;zuRefreshMvpsAfterGift(d?.to===Zu.id);zuPaint()});
Native.on('gift.received',()=>{if(!zuActive())return;zuRefreshMvpsAfterGift(zuSelf());zuPaint()});
Native.on('operation.error',d=>{if(zuActive()&&d.action==='gift.send')zuPaint()});
Native.on('connection.status',d=>{if(!zuActive())return;if(d.connected&&!d.checking&&(Zu.error||Zu.postsError))zuRetry();else zuPaint()});
Native.on('app.background',zuAvatarPressEnd);
document.addEventListener('visibilitychange',()=>{if(document.hidden)zuAvatarPressEnd()});
for(const type of ['offline','online'])window.addEventListener(type,()=>{if(zuActive()){zuPaint();zuPaintRelationships()}});
for(const type of ['session.none','session.expired'])Native.on(type,()=>{zuCloseDialog(true);Object.assign(ZuCover,{owner:'',photo:'',preparing:false,saving:false,error:'',run:ZuCover.run+1,requestId:++Zu.sequence});Object.assign(ZuRelationships,{owner:'',users:[],total:0,page:0,loading:false,error:'',followError:'',requestId:++Zu.sequence});zuPrivatePeople.clear();zuPendingFollows.clear();zuPendingBlocks.clear();Zu.deleting=null;Zu.deleteCandidate=null;Zu.id='';Zu.profile=null;Zu.posts=[];Zu.mvpSupporters=[];Zu.mvpLoading=false;Zu.mvpLoaded=false;Zu.mvpError='';Zu.requestId=++Zu.sequence;Zu.postsRequestId=++Zu.sequence;Zu.mvpRequestId=++Zu.sequence;Zu.mvpRequestPeriod='';Zu.back={view:'home'}});
window.ZimiPublicProfile={
  render:zuScreen,
  returnRoute:zuReturnRoute,
  beforeNavigate(view,id,returnRoute){
    if(ZuCover.preparing){ZuCover.run++;Object.assign(ZuCover,{photo:'',error:'',preparing:false})}
    // Record the return route first: it remembers an open followers/following list.
    zuSaveReturn(view,id,returnRoute);
    zuCloseDialog(true);
  },
  afterNavigate(view,returnRoute){
    if(!zuProfileView(view))return;
    zuLoad(returnRoute);
    if(['followers','following'].includes(returnRoute?.relationships))zuOpenRelationships(returnRoute.relationships);
  },
};
ZimiHome.views.profile=zuScreen;
if(DEMO&&previewMode==='profile'){S.v='host';S.h='aanya';S.loggedIn=1;zuLoad()}
