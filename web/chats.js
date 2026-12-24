/* Inbox presentation. Production conversations and counts come from the bridge. */
const Chats={rows:[],query:'',filter:'all',sort:'recent',onlineOnly:false,filtersOpen:false,composeOpen:false,composeQuery:'',readBusy:false,readError:'',page:1,total:0,unreadCount:0,unreadConversations:0,loadingMore:false,requestPage:0,hasMore:false,paginationStopped:false,moreError:'',drafts:{},gifts:{},playing:'',threadPermission:null,revealed:{},menu:'',reply:null,editing:null,typingPeer:'',typingUntil:0,hidden:new Set(),readIds:new Set(),messageIds:new Set()};
const ZC_TYPING_IDLE_MS=1200,ZC_TYPING_RENEW_MS=3000;
const zcTypingOut={peer:'',active:false,version:0,idle:null,renew:null};
let zcTypingInTimer=null,zcTypingInVersion=0;
const zcSeenIds=new Map(),zcReadPending=new Map();
const zcSenderCards=new Map();
let zcSeenTimer=null,zcSeenForeground=true;
let zcReadFrame=0,zcReadRetry=null,zcReadDelay=1000;
let zcNewMessages=0;
function zcViewingThread(peer=S.h){return !!window.ZimiChatActivity?.isViewing(peer)}
function zcRememberSender(message){
 const id=String(message.from||'');if(!S.loggedIn||!/^[a-f\d]{24}$/i.test(id))return;
 const name=typeof message.name==='string'?message.name.trim().slice(0,100):'',avatar=obPhotoUrl(message.avatarUrl||'');
 if(!name&&!avatar)return;const key=String(S.user?.id||'')+':'+id,previous=zcSenderCards.get(key)||{};
 zcSenderCards.set(key,{...previous,id,...(name?{n:name}:{}),...(avatar?{avatarUrl:avatar}:{}),seed:seedOf(id),presenceKnown:false});
 if(zcSenderCards.size>200)zcSenderCards.delete(zcSenderCards.keys().next().value);
}
function zcRemember(set,id){set.add(String(id));if(set.size>1000)set.delete(set.values().next().value)}
function zcReadMoment(...values){const times=values.map(value=>ZimiChatOrder.readTimestamp(value)).filter(Number.isFinite);return times.length?new Date(Math.min(...times)).toISOString():undefined}
function zcRememberSeen(id,readAt){id=String(id);zcSeenIds.set(id,zcReadMoment(zcSeenIds.get(id),readAt));if(zcSeenIds.size>1000)zcSeenIds.delete(zcSeenIds.keys().next().value)}
function zcSeenLabel(readAt,now=Date.now()){
 const at=ZimiChatOrder.readTimestamp(readAt);if(!Number.isFinite(at))return 'Seen';
 const minutes=Math.floor(Math.max(0,now-at)/60000);if(minutes<1)return 'Seen just now';if(minutes<60)return `Seen ${minutes} min ago`;
 const hours=Math.floor(minutes/60);if(hours<24)return `Seen ${hours} hr ago`;
 const days=Math.floor(hours/24);return `Seen ${days} ${days===1?'day':'days'} ago`;
}
function zcStopSeenClock(){clearTimeout(zcSeenTimer);zcSeenTimer=null}
function zcRefreshSeenClock(){
 zcStopSeenClock();if(S.v!=='thread'||document.hidden||!zcSeenForeground||(!DEMO&&!S.loggedIn))return;
 const now=Date.now();let delay=Infinity;
 for(const node of document.querySelectorAll('.zc-seen[data-read-at]')){
  const at=ZimiChatOrder.readTimestamp(node.dataset.readAt);if(!Number.isFinite(at))continue;
  const label=zcSeenLabel(node.dataset.readAt,now);if(node.textContent!==label)node.textContent=label;
  const elapsed=Math.max(0,now-at),step=elapsed<3600000?60000:elapsed<86400000?3600000:86400000;
  delay=Math.min(delay,step-elapsed%step+20);
 }
 if(Number.isFinite(delay))zcSeenTimer=setTimeout(zcRefreshSeenClock,Math.max(250,delay));
}
function zcStopReads(){cancelAnimationFrame(zcReadFrame);zcReadFrame=0;clearTimeout(zcReadRetry);zcReadRetry=null;zcReadPending.clear();zcReadDelay=1000}
function zcScheduleRead(){if(DEMO||zcReadFrame||!zcViewingThread())return;zcReadFrame=requestAnimationFrame(()=>{zcReadFrame=0;zcReadVisible()})}
function zcReadVisible(){
 if(!zcViewingThread()||contentPending('thread')||ContentLoading.thread.error)return;
 if(document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])'))return;
 const history=document.getElementById('tf');if(!history)return;
 const bounds=history.getBoundingClientRect(),now=Date.now(),rows=new Map(S.msgs.map(row=>[String(row.id),row])),ids=[];
 for(const [id,pending]of zcReadPending)if(pending.until<=now)zcReadPending.delete(id);
 for(const node of history.querySelectorAll('.zc-msg.theirs')){
  const id=node.id.slice(5),row=rows.get(id);if(!/^[a-f\d]{24}$/i.test(id)||!row||row.local||row.inCall||row.deleted||row.deletedAt||row.status==='read'||Chats.readIds.has(id)||zcReadPending.has(id))continue;
  const box=node.getBoundingClientRect();if(box.bottom>bounds.top+4&&box.top<bounds.bottom-4)ids.push(id);
  if(ids.length===100)break;
 }
 if(!ids.length)return;
 for(const id of ids)zcReadPending.set(id,{peer:String(S.h),until:now+10000});
 Native.send('chat.read',{with:String(S.h),messageIds:ids});
 clearTimeout(zcReadRetry);zcReadRetry=setTimeout(zcScheduleRead,10020);
}
Native.on('chat.readSaved',d=>{
 for(const id of d.messageIds||[]){if(zcReadPending.get(String(id))?.peer===String(d.with))zcReadPending.delete(String(id));zcRemember(Chats.readIds,id)}
 if(String(d.with)===String(S.h))for(const row of S.msgs)if(!row.mine&&Chats.readIds.has(String(row.id)))row.status='read';
 zcReadDelay=1000;zcScheduleRead();
});
Native.on('operation.error',d=>{if(d.action!=='chat.read')return;for(const id of d.messageIds||[])zcReadPending.delete(String(id));if(!zcViewingThread(d.to))return;clearTimeout(zcReadRetry);zcReadRetry=setTimeout(zcScheduleRead,zcReadDelay);zcReadDelay=Math.min(15000,zcReadDelay*2)});
const chatIcons={
  image:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5.2-5.2a1.5 1.5 0 0 0-2.1 0L5 19"/>',
  compose:'<path d="M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 3l5 5M10 14l3-1L22 4l-5-5-9 9-1 6z"/>',
  checks:'<path d="m2 12 5 5L18 6M10 15l2 2L23 6"/>',
  sliders:'<path d="M3 6h11m4 0h3M3 12h3m4 0h11M3 18h11m4 0h3M14 3v6M6 9v6M14 15v6"/>',
  robot:'<rect x="4" y="7" width="16" height="14" rx="3"/><path d="M12 3v4M1 12v5M23 12v5M8 17h8"/><circle cx="8" cy="12" r="1"/><circle cx="16" cy="12" r="1"/><circle cx="12" cy="2" r="1"/>',
  more:'<circle cx="12" cy="5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="19" r="1.3" fill="currentColor"/>',
  add:'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  up:'<path d="M12 19V5M6 11l6-6 6 6"/>',
  send:'<path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" stroke="none"/>',
  download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
  zoomIn:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5M7 10.5h7M10.5 7v7"/>',
  zoomOut:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5M7 10.5h7"/>',
  expand:'<path d="M9 3H3v6M15 3h6v6M3 15v6h6M21 15v6h-6"/>',
  reply:'<path d="m9 5-6 6 6 6M3 11h10a7 7 0 0 1 7 7"/>',
  edit:'<path d="m16 3 5 5M4 20l5-1L21 7a2.1 2.1 0 0 0-5-5L4 14zM4 20h16"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  sparkle:'<path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6zM18 13l.9 2.1L21 16l-2.1.9L18 19l-.9-2.1L15 16l2.1-.9z"/>',
  crown:'<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z"/>',
  playFill:'<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause:'<path d="M8 5v14M16 5v14"/>',
  callOut:'<path d="M7 17 17 7M9 7h8v8"/>',
  callIn:'<path d="M17 7 7 17M15 17H7V9"/>'
};
function ci(name,size=20){return chatIcons[name]?`<svg class="zi-icon" data-icon="${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${chatIcons[name]}</svg>`:hi(name,size)}
function zcPending(){return !DEMO&&contentPending('chats')&&!Chats.loadingMore}
function zcPresencePerson(p){const state=window.ZimiPeerPresence?window.ZimiPeerPresence.status(p.id,p.presenceKnown===false?null:!!p.on):p.presenceKnown===false?null:!!p.on;return {...p,on:state===true?1:0,presenceKnown:state!==null}}
function zcPerson(c){const old=g(c.user.id)||{};return zcPresencePerson({...old,...homeCreator(c.user),role:c.user.role})}
function zcSelfRole(){return S.hostAccess?.serverRole||S.user?.serverRole||(isApprovedHost()?'host':'user')}
function zcChatBlockReason(id){
  if(DEMO)return '';
  if(!id||id===S.user?.id)return 'Choose another user.';
  const self=zcSelfRole(),row=Chats.rows.find(c=>c.user.id===id),peer=row?.user||g(id),role=peer?.serverRole||(peer?.role==='host'||peer?.verified?'host':peer?.role==='sender'?'user':undefined);
  if(window.ZimiHostAccess?.checking())return 'Checking your account. Try again in a moment.';
  if(self==='host'&&!isApprovedHost())return 'Your Host profile is not active, so it cannot start chats.';
  if(self==='host')return '';
  return self!=='user'||(role&&role!=='host')?'Users can message approved hosts only.':'';
}
function zcCanChat(id){return !zcChatBlockReason(id)}
function zcGuardChat(id){const reason=zcChatBlockReason(id);if(reason)appNotice(reason);return !reason}
function zcThreadBlocked(){if(DEMO)return '';return zcChatBlockReason(S.h)||(contentPending('thread')?'Loading this conversation. Please wait.':ContentLoading.thread.error)||((Chats.threadPermission?.with===S.h&&Chats.threadPermission.canSend===false)?Chats.threadPermission.reason||'You can\'t send messages in this conversation right now.':'')}
function zcUnread(){return (DEMO?Chats.rows.filter(c=>c.unread>0).length:Chats.unreadConversations)+(window.ZimiOfficialChat?.unread()>0?1:0)}
window.ZimiChats={unread:zcUnread,reset:zcReset};
function zcCaptureScroll(){
 const root=document.getElementById('scroll-root'),list=document.getElementById('zc-list');if(S.v!=='chats'||!root||!list)return null;
 const top=root.getBoundingClientRect().top,anchor=[...list.querySelectorAll('[data-conversation-peer]')].find(node=>node.getBoundingClientRect().bottom>top);
 return {owner:S.user?.id,top:root.scrollTop,peer:anchor?.dataset.conversationPeer,offset:anchor?anchor.getBoundingClientRect().top-top:0};
}
function zcRestoreScroll(saved){
 if(!saved||S.v!=='chats'||saved.owner!==S.user?.id)return;const root=document.getElementById('scroll-root');if(!root)return;
 root.scrollTop=saved.top;
 const anchor=[...document.querySelectorAll('#zc-list [data-conversation-peer]')].find(node=>node.dataset.conversationPeer===saved.peer);
 if(anchor)root.scrollTop+=anchor.getBoundingClientRect().top-root.getBoundingClientRect().top-saved.offset;
}
function zcCaptureFocus(){const el=document.activeElement,scroll=zcCaptureScroll(),focused=el&&['cq','zc-contact-query'].includes(el.id);return focused?{id:el.id,start:el.selectionStart,end:el.selectionEnd,scroll}:scroll?{scroll}:null}
function zcRestoreFocus(saved){if(!saved)return;const el=saved.id&&document.getElementById(saved.id);if(el){el.focus({preventScroll:true});el.setSelectionRange(saved.start,saved.end)}zcRestoreScroll(saved.scroll)}
function zcTime(c){if(c.displayTime)return c.displayTime;const at=new Date(c.lastAt);if(Number.isNaN(at.getTime()))return c.time||'';const age=Math.max(0,Date.now()-at.getTime()),minutes=Math.floor(age/60000);if(minutes<1)return 'Now';if(minutes<60)return minutes+'m ago';if(minutes<1440)return Math.floor(minutes/60)+'h ago';const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);return at.toDateString()===yesterday.toDateString()?'Yesterday':at.toLocaleDateString('en-IN',{month:'short',day:'numeric'})}
function zcPhoto(h,extra=''){return `<span class="zc-avatar ${extra}">${homeCover({...h,coverUrl:h.avatarUrl||h.coverUrl})}</span>`}
function zcRows(){const q=Chats.query.trim().toLowerCase();let rows=Chats.rows.filter(c=>{
  if(Chats.filter==='unread'&&!c.unread)return false;
  if(Chats.onlineOnly&&!zcPerson(c).on)return false;
  return !q||[c.user.name,c.user.category,c.user.tag,c.last].some(value=>String(value||'').toLowerCase().includes(q));
});return rows.sort((a,b)=>Chats.sort==='name'?a.user.name.localeCompare(b.user.name):Chats.sort==='unread'&&(a.unread||b.unread)?b.unread-a.unread:(Date.parse(b.lastAt)||0)-(Date.parse(a.lastAt)||0))}
function zcTabs(){const tabs=[['all','All'],['unread','Unread'],['calls','Calls'],['missed','Missed calls']];return `<div class="zc-tabs" role="tablist" aria-label="Conversation categories">${tabs.map(([key,label])=>`<button role="tab" aria-selected="${Chats.filter===key}" class="${Chats.filter===key?'selected':''}" onclick="zcSetFilter('${key}')">${label}</button>`).join('')}</div>`}
function zcSetFilter(value){Chats.filter=value;r()}
function zcRow(c){const h=zcPerson(c),bot=DEMO&&c.bot;return `<button data-conversation-peer="${domId(h.id)}" class="zc-row rowlink ${c.unread?'zc-unread':''}" onclick="${bot?'homeNotifications()':`zcOpen('${domId(h.id)}')`}" aria-label="${esc(h.n)}${c.unread?', '+c.unread+' unread messages':''}"><span class="zc-avatar-wrap">${bot?`<span class="zc-avatar zc-bot">${ci('robot',30)}</span><span class="zc-bot-label">BOT</span>`:zcPhoto(h)+`<i data-presence-peer="${domId(h.id)}" class="zc-presence ${h.on?'online':''}" aria-label="${h.on?'Online':'Offline'}" ${h.presenceKnown===false?'hidden':''}></i>`}</span><span class="zc-row-body"><span class="zc-row-heading"><span class="zc-name">${esc(h.n)}${bot?' '+hi('shield',17):''}</span><time datetime="${esc(c.lastAt||'')}">${esc(zcTime(c))}</time></span><span class="zc-row-preview"><span class="zc-message ${c.lastKind==='gift'?'zc-gift-message':''}">${c.lastKind==='gift'?hi('gift',17):c.lastKind==='voice'?hi('mic',17):c.lastKind==='image'?ci('image',17):c.lastKind==='call'?hi('ph',17):c.lastMine?ci(c.lastStatus==='read'?'checks':'check',17):''}<span>${c.lastAutomated&&!c.lastMine&&!c.lastDeleted?'Automated: ':''}${c.lastDeleted?'Message deleted':escChat(c.last||({image:'Photo',voice:'Voice message',gift:'Gift',call:'Call',system:'Message'})[c.lastKind]||(c.lastId?'Message':'Start a conversation'))}</span></span>${c.unread?`<span class="zc-unread-count">${c.unread>99?'99+':n(c.unread)}</span>`:''}</span></span></button>`}
function zcSkeleton(more=false){return `<div class="zc-inbox-skeleton" role="status" aria-label="${more?'Loading more conversations':'Loading conversations'}" aria-busy="true"><div aria-hidden="true">${Array.from({length:more?3:6},()=>`<div class="zc-row zc-skeleton-row"><span class="zh-skeleton-shape zc-avatar"></span><span class="zc-row-body"><span class="zc-row-heading">${skeletonLine('60%',17)}${skeletonLine('36px',10)}</span>${skeletonLine('90%',12)}</span></div>`).join('')}</div></div>`}
/* Calls and Missed calls are call history, not conversations. Their rows share the chat
   row geometry: a row opens the other person's profile; a missed call adds Call back. */
function zcOpenPerson(id){go(g(id)?'host':'user',id)}
function zcCallTime(call){return zcTime({lastAt:call.at,time:call.time||call.when})}
function zcCallMatches(p){const q=Chats.query.trim().toLowerCase();return !q||String(p.n||'').toLowerCase().includes(q)}
function zcCallAvatar(p,kind,missed){return `<span class="zc-avatar-wrap">${zcPhoto(p)}${missed?`<i class="zc-call-badge" aria-hidden="true">${hi(kind==='voice'?'ph':'vid',10)}</i>`:''}</span>`}
function zcCallMeta(icon,text,missed){return `<span class="zc-row-preview"><span class="zc-message zc-call-meta${missed?' is-missed':''}">${ci(icon,15)}<span>${esc(text)}</span></span></span>`}
function zcCallsEmpty(title,text){return `<div class="zc-empty">${hi('ph',34)}<h2>${title}</h2><p>${text}</p></div>`}
// How a call went, from this account's side: only an unanswered incoming call is missed.
function zcCallSummary(call){
  const kind=call.kind==='voice'?'voice':'video',talked=!!call.duration&&!/^0+:00$/.test(call.duration);
  if(call.direction==='incoming')return call.status==='missed'?{text:`Missed ${kind} call`,missed:true}:{text:call.status==='declined'?`Declined ${kind} call`:`Incoming ${kind} call${talked?' · '+call.duration:''}`};
  return {text:`Outgoing ${kind} call${talked?' · '+call.duration:['missed','declined'].includes(call.status)?' · Not answered':''}`};
}
function zcCallList(){
  const pending=window.contentSurface?.('calls','rows','Loading call history');if(pending)return pending;
  const rows=CALLS.map(call=>({...call,p:callPerson(call.id)})).filter(call=>call.p&&zcCallMatches(call.p));
  if(!rows.length)return Chats.query.trim()?zcCallsEmpty('No calls found','Try a different name.'):zcCallsEmpty('No calls yet','Calls you make and receive will show up here.');
  return rows.map(call=>{const summary=zcCallSummary(call),when=zcCallTime(call);return `<button type="button" class="zc-row rowlink zc-call-row" onclick="zcOpenPerson('${domId(call.id)}')" aria-label="${esc(call.p.n)}, ${esc(summary.text)}${when?', '+esc(when):''}. Open profile">${zcCallAvatar(call.p,call.kind,summary.missed)}<span class="zc-row-body"><span class="zc-row-heading"><span class="zc-name">${esc(call.p.n)}</span><time${call.at?` datetime="${esc(call.at)}"`:''}>${esc(when)}</time></span>${zcCallMeta(call.direction==='incoming'?'callIn':'callOut',summary.text,summary.missed)}</span></button>`}).join('');
}
function zcMissedList(){
  const pending=window.contentSurface?.('missed','rows','Loading missed calls');if(pending)return pending;
  const rows=missedRows().filter(call=>zcCallMatches(call.p));
  if(!rows.length)return Chats.query.trim()?zcCallsEmpty('No missed calls found','Try a different name.'):zcCallsEmpty('No missed calls','Calls you miss will show up here so you can call back.');
  return rows.map(call=>{const id=domId(call.id),kind=call.kind==='voice'?'voice':'video',when=zcCallTime(call);return `<div class="zc-row rowlink zc-call-row zc-missed-row"><button type="button" class="zc-call-open" onclick="zcOpenPerson('${id}')" aria-label="${esc(call.p.n)}, missed ${kind} call${when?', '+esc(when):''}. Open profile">${zcCallAvatar(call.p,kind,true)}<span class="zc-row-body"><span class="zc-row-heading"><span class="zc-name">${esc(call.p.n)}</span><time${call.at?` datetime="${esc(call.at)}"`:''}>${esc(when)}</time></span>${zcCallMeta('callIn',`Missed ${kind} call`,true)}</span></button><button type="button" class="zc-call-back" onclick="callBack('${id}')" aria-label="Call ${esc(call.p.n)} back">${hi(kind==='voice'?'ph':'vid',16)}<span>Call back</span></button></div>`}).join('');
}
function zcList(){
  if(Chats.filter==='calls')return zcCallList();
  if(Chats.filter==='missed')return zcMissedList();
  const official=window.ZimiOfficialChat?.row()||'';
  if(zcPending())return official+zcSkeleton();
  const moreError=!DEMO&&(Chats.moreError||(ContentLoading.chats.page>1&&ContentLoading.chats.error)),error=!DEMO&&!moreError&&ContentLoading.chats.error;
  if(error)return official+`<div class="zh-error" role="alert">${esc(error)}<button onclick="zcReload()">Retry</button></div>`;
  const rows=zcRows();return `${official}${rows.length?rows.map(zcRow).join(''):official||Chats.hasMore||Chats.loadingMore||moreError?'':`<div class="zc-empty">${Chats.query||Chats.filter!=='all'||Chats.onlineOnly?hi('chat',34):`<img class="zc-empty-photo" src="${OB_MEDIA[0]}" alt="" decoding="async">`}<h2>${Chats.query||Chats.filter!=='all'||Chats.onlineOnly?'No conversations found':'Your next connection starts here'}</h2><p>${Chats.query||Chats.filter!=='all'||Chats.onlineOnly?'Try a different search or adjust your filters.':'Meet a creator and send your first hello.'}</p><button class="zh-soft" onclick="${Chats.query||Chats.filter!=='all'||Chats.onlineOnly?'zcResetFilters()':'zcCompose()'}">${Chats.query||Chats.filter!=='all'||Chats.onlineOnly?'Clear filters':'New conversation'}</button></div>`}${Chats.loadingMore?zcSkeleton(true):moreError?`<div class="zh-error" role="alert">${esc(moreError)}<button type="button" onclick="zcReload(true)">Retry loading more conversations</button></div>`:!DEMO&&Chats.hasMore?'<div id="zc-inbox-next" class="zc-inbox-next" aria-hidden="true"></div>':''}`;
}
function zcPaintList(){const saved=zcCaptureScroll(),list=document.getElementById('zc-list');if(list)list.innerHTML=zcList();zcRestoreScroll(saved);contentImagesReady();window.ZimiPeerPresence?.watch();ZcInboxInfinite.attach()}
function zcReload(more=false){
 if(DEMO||more&&(Chats.requestPage||contentPending('chats')||Chats.loadingMore||!Chats.hasMore||Chats.page>=10000))return;
 const page=more?Chats.page+1:1;Chats.requestPage=page;Chats.loadingMore=more;Chats.moreError='';
 contentStart('chats',{page});Native.send('chats.reload',{page});r();
}
/* The inbox uses the app scroller, including WebViews without IntersectionObserver. */
const ZcInboxInfinite=(()=>{
 const margin=240;let root=null,target=null,observer=null,frame=0,generation=0,foreground=true;
 const scope=()=>!DEMO&&S.loggedIn&&S.v==='chats'&&['all','unread'].includes(Chats.filter);
 const ready=()=>scope()&&foreground&&!document.hidden&&!Chats.composeOpen&&!Chats.filtersOpen&&!window.ZimiOffline?.isOffline()&&Chats.hasMore&&!Chats.paginationStopped&&Chats.page<10000&&!Chats.requestPage&&!Chats.loadingMore&&!contentPending('chats')&&!Chats.moreError&&!ContentLoading.chats.error;
 function check(){frame=0;if(!ready()||!root?.isConnected||!target?.isConnected||target!==document.getElementById('zc-inbox-next'))return;const viewport=root.getBoundingClientRect(),footer=target.getBoundingClientRect();if(root.clientHeight>0&&footer.top<=viewport.bottom+margin&&footer.bottom>=viewport.top)zcReload(true)}
 function schedule(){if(!frame)frame=requestAnimationFrame(check)}
 function reset(){generation++;observer?.disconnect();observer=null;root?.removeEventListener('scroll',schedule);if(frame)cancelAnimationFrame(frame);frame=0;root=null;target=null}
 function attach(){
  const nextRoot=document.getElementById('scroll-root'),next=scope()&&foreground&&!document.hidden&&document.getElementById('zc-inbox-next');
  if(!nextRoot||!next){reset();return}
  if(root!==nextRoot||target!==next){reset();root=nextRoot;target=next;const own=generation;root.addEventListener('scroll',schedule,{passive:true});if(typeof IntersectionObserver==='function'){observer=new IntersectionObserver(entries=>{if(own===generation&&entries.some(entry=>entry.target===target&&entry.isIntersecting))schedule()},{root,rootMargin:`0px 0px ${margin}px 0px`});observer.observe(target)}}
  schedule();
 }
 window.addEventListener('resize',schedule,{passive:true});document.addEventListener('visibilitychange',attach);document.addEventListener('aurora:navigate',attach);
 window.addEventListener('pagehide',reset);window.addEventListener('pageshow',attach);
 Native.on('app.background',()=>{foreground=false;reset()});Native.on('app.foreground',()=>{foreground=true;attach()});Native.on('connection.status',schedule);
 return {attach,reset};
})();
// Pull to refresh reloads what the selected tab shows.
const zcResource=()=>({calls:'calls',missed:'missed'})[Chats.filter]||'chats';
ZimiPullRefresh.register('chats',{refresh:()=>zcResource()==='chats'?zcReload():contentRetry(zcResource()),busy:()=>contentPending(zcResource())});
function zcResetFilters(){Chats.query='';Chats.filter='all';Chats.onlineOnly=false;Chats.sort='recent';r()}
function zcReadAll(){if(Chats.readBusy||zcPending()||!zcUnread())return;window.ZimiOfficialChat?.markAll();Chats.readError='';if(DEMO){Chats.rows.forEach(c=>c.unread=0);CH.forEach(c=>c[3]=0);r();return}if(!Chats.unreadCount&&!Chats.unreadConversations){Chats.readBusy=false;r();return}Chats.readBusy=true;Native.send('chats.readAll');r()}
function zcOpen(id){if(id==='bingo-live-official')return window.ZimiOfficialChat?.open('chats');Chats.composeOpen=false;Chats.filtersOpen=false;Chats.revealed={};Chats.menu='';Chats.reply=null;Chats.editing=null;go('thread',id)}
function zcFilters(){if(!Chats.filtersOpen)return '';return `<div class="zc-overlay" onclick="zcCloseOverlay(event)"><section class="zc-dialog" role="dialog" aria-modal="true" aria-label="Conversation filters"><div class="zc-dialog-heading"><h2>Conversation filters</h2><button onclick="zcCloseDialogs()" aria-label="Close filters">×</button></div><label class="zc-toggle"><span>Online only</span><input type="checkbox" ${Chats.onlineOnly?'checked':''} onchange="Chats.onlineOnly=this.checked;zcPaintList()"></label><label class="zc-sort">Sort conversations<select aria-label="Sort conversations" onchange="Chats.sort=this.value;zcPaintList()">${[['recent','Most recent'],['unread','Unread first'],['name','Name']].map(([key,label])=>`<option value="${key}" ${Chats.sort===key?'selected':''}>${label}</option>`).join('')}</select></label><button class="zc-dialog-reset" onclick="zcResetFilters()">Reset filters</button><button class="zh-primary zh-full" onclick="zcCloseDialogs()">Show conversations</button></section></div>`}
function zcContacts(){const rows=[...Chats.rows.filter(c=>!c.bot).map(zcPerson),...Home.hosts,...H],seen=new Set(),q=Chats.composeQuery.trim().toLowerCase();return rows.filter(h=>{if(seen.has(h.id)||!h.id||!zcCanChat(h.id))return false;if(!DEMO&&zcSelfRole()==='host'&&Chats.rows.find(c=>c.user.id===h.id)?.canSend===false)return false;seen.add(h.id);return !q||(h.n+' '+(h.cat||'')).toLowerCase().includes(q)})}
function zcContactList(){if(!DEMO&&contentPending('chats')&&contentPending('home'))return contentSkeleton('rows','Loading contacts');const contacts=zcContacts();return contacts.length?contacts.map(h=>`<button class="zc-contact" onclick="zcOpen('${domId(h.id)}')">${zcPhoto(h)}<span><b>${esc(h.n)}</b><small>${esc(h.cat||'BinzoLive user')}</small></span>${hi('chat',20)}</button>`).join(''):'<p class="zc-empty-contact">No contacts match. Discover more creators to start a conversation.</p>'}
function zcCompose(){Chats.composeQuery='';Chats.composeOpen=true;Chats.filtersOpen=false;r()}
function zcPaintContacts(){const list=document.getElementById('zc-contacts');if(list)list.innerHTML=zcContactList();contentImagesReady()}
function zcComposeView(){if(!Chats.composeOpen)return '';return `<div class="zc-overlay" onclick="zcCloseOverlay(event)"><section class="zc-dialog zc-compose" role="dialog" aria-modal="true" aria-label="New conversation"><div class="zc-dialog-heading"><h2>New conversation</h2><button onclick="zcCloseDialogs()" aria-label="Close new conversation">×</button></div><label class="zc-compose-search">${hi('srch',19)}<input id="zc-contact-query" placeholder="Find a creator or contact" aria-label="Search contacts" value="${esc(Chats.composeQuery)}" oninput="Chats.composeQuery=this.value;zcPaintContacts()"></label><div id="zc-contacts">${zcContactList()}</div><button class="zh-soft zh-full" onclick="zcCloseDialogs();go('search')">Find more creators ${hi('explore',17)}</button></section></div>`}
function zcCloseDialogs(){Chats.composeOpen=false;Chats.filtersOpen=false;r();document.querySelector('.zc-compose-button')?.focus({preventScroll:true})}
function zcCloseOverlay(event){if(event.target===event.currentTarget)zcCloseDialogs()}
function zcScreen(){return `<div class="zc-chats"><div class="zc-heading"><h1>Chats</h1>${zcPending()?'<span class="zc-count-skeleton" aria-hidden="true">'+skeletonLine('46px',18)+'</span>':zcUnread()?`<span class="zc-new">${n(zcUnread())} new</span>`:''}<div class="zc-heading-actions"><button class="zc-mark-read" aria-label="Mark all as read" title="Mark all as read" aria-busy="${Chats.readBusy}" onclick="zcReadAll()" ${Chats.readBusy||zcPending()||!zcUnread()?'disabled':''}>${ci('checks',24)}</button><button class="zc-compose-button" aria-label="New chat" onclick="zcCompose()">${ci('compose',24)}</button></div></div><div class="zc-search">${hi('srch',21)}<input id="cq" aria-label="Search conversations" placeholder="Search chats" value="${esc(Chats.query)}" oninput="Chats.query=this.value;zcPaintList()"><button class="${Chats.onlineOnly||Chats.sort!=='recent'?'active':''}" onclick="Chats.filtersOpen=true;r()" aria-label="Conversation filters">${ci('sliders',21)}</button></div>${zcTabs()}<section class="zc-conversations" aria-label="${Chats.filter==='calls'?'Call history':Chats.filter==='missed'?'Missed calls':'Conversations'}">${Chats.readError?`<div class="zh-error" role="alert">${esc(Chats.readError)}<button onclick="zcReadAll()">Retry</button></div>`:''}${window.ZimiAds?.banner('chats')||''}<div id="zc-list" class="zc-list">${zcList()}</div></section>${DEMO?'<p class="zh-preview-note">Design preview · sample conversations'+MODEL_NOTE+'</p>':''}</div>${zcFilters()}${zcComposeView()}`}
window.ZimiHome.views.chats=zcScreen;
const chatsAfterRender=window.ZimiHome.afterRender;
window.ZimiHome.afterRender=()=>{chatsAfterRender();zcRefreshSeenClock();ZcInboxInfinite.attach();const dialog=document.querySelector('.zc-dialog');if(dialog&&!dialog.contains(document.activeElement))(dialog.querySelector('input[type="text"],input:not([type]),button'))?.focus({preventScroll:true})};
document.addEventListener('keydown',event=>{if(!Chats.composeOpen&&!Chats.filtersOpen)return;if(event.key==='Escape'){event.preventDefault();zcCloseDialogs();return}if(event.key==='Tab'){const nodes=[...document.querySelectorAll('.zc-dialog button:not(:disabled),.zc-dialog input,.zc-dialog select')],first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}}});
function zcLastCompare(a,b){return ZimiChatOrder.compare({id:a.lastId,sequence:a.lastSequence,orderAfterSequence:a.lastOrderAfterSequence,kind:a.lastKind,at:a.lastAt},{id:b.lastId,sequence:b.lastSequence,orderAfterSequence:b.lastOrderAfterSequence,kind:b.lastKind,at:b.lastAt})}
const zcSummaryKeys=['last','lastKind','lastId','lastSequence','lastOrderAfterSequence','lastAt','time','lastMine','lastAutomated','lastDeleted','lastDeletedAt','lastEdited','lastEditedAt','lastStatus'];
function zcCopySummary(target,source){for(const key of zcSummaryKeys){if(source[key]!==undefined)target[key]=source[key];else delete target[key]}return target}
function zcMergeSummary(old,next){
 if(Chats.hidden.has(String(next.lastId)))return zcCopySummary(next,old&&!Chats.hidden.has(String(old.lastId))?old:{});
 if(!old||Chats.hidden.has(String(old.lastId)))return next;
 const same=old.lastId&&String(old.lastId)===String(next.lastId);
 // Message identity and content revisions are separate: an edit/delete changes
 // the preview without moving it or counting another unread message.
 if(same){
  const stale=!next.lastDeleted&&(old.lastDeleted||old.lastEdited&&!next.lastEdited||old.lastEditedAt&&next.lastEditedAt&&Date.parse(old.lastEditedAt)>Date.parse(next.lastEditedAt));
  if(stale)zcCopySummary(next,old);else for(const key of zcSummaryKeys)if(next[key]===undefined&&old[key]!==undefined)next[key]=old[key];
  if(old.lastStatus==='read')next.lastStatus='read';
 }else if(zcLastCompare(old,next)>0)zcCopySummary(next,old);
 return next;
}
function zcAdvanceSummary(peer,message,mine=false,countUnread=true){
 const id=message.id&&String(message.id);if(id&&Chats.hidden.has(id))return false;
 const seen=id&&Chats.messageIds.has(id);
 if(id){Chats.messageIds.add(id);if(Chats.messageIds.size>1000)Chats.messageIds.delete(Chats.messageIds.values().next().value)}
 const row=Chats.rows.find(c=>String(c.user.id)===String(peer));if(!row)return !seen&&countUnread;
 const same=id&&id===String(row.lastId),kind=message.kind||(message.gift?'gift':message.imageUrl?'image':message.audioUrl?'voice':same?row.lastKind:'text')||'text';
 const next={lastId:message.id,lastSequence:message.sequence,lastOrderAfterSequence:message.orderAfterSequence,lastAt:message.createdAt||message.at||undefined,last:kind==='gift'&&message.gift?.name?'Gift: '+message.gift.name:message.text||'',lastKind:kind,lastMine:mine,lastAutomated:message.automated===true,lastDeleted:message.deleted===true||!!message.deletedAt,lastDeletedAt:message.deletedAt,lastEdited:message.edited===true||!!message.editedAt,lastEditedAt:message.editedAt,lastStatus:message.status||'sent'};
 if(!same&&!Chats.hidden.has(String(row.lastId))&&zcLastCompare(next,row)<0)return false;
 zcCopySummary(row,zcMergeSummary(row,next));
 const fresh=!seen&&!same&&countUnread;
 if(fresh&&!mine&&!zcViewingThread(peer)){if(!row.unread)Chats.unreadConversations++;row.unread=(row.unread||0)+1;Chats.unreadCount++}
 return !!fresh;
}
Native.on('data.chats',d=>{
 const page=d.page||1;
 // A page-one audience snapshot always replaces the inbox. Append only the
 // next page; old native completions must not splice retired rows into it.
 if(page>1&&(page!==Chats.page+1||Chats.requestPage&&Chats.requestPage!==page))return;
 if(d.official)window.ZimiOfficialChat?.updateSummary(d.official);
 const previous=new Map(Chats.rows.map(row=>[row.user.id,row])),incoming=new Map();
 for(const c of d.chats||[]){if(!c.user?.id)continue;const next={...c,user:{...c.user},unread:Math.max(0,Number(c.unread)||0)};zcMergeSummary(previous.get(c.user.id),next);incoming.set(c.user.id,next)}
 const merged=page>1?new Map([...previous,...incoming]):incoming,growing=page===1?incoming.size>0:merged.size>previous.size;
 Chats.rows=[...merged.values()];Chats.page=page;Chats.total=d.total??Chats.rows.length;
 Chats.paginationStopped=page===1?!incoming.size:Chats.paginationStopped||!growing;
 const pagesRemain=typeof d.hasMore==='boolean'?d.hasMore:Number(d.limit)>0?page*Number(d.limit)<Chats.total:Chats.rows.length<Chats.total;
 Chats.hasMore=!Chats.paginationStopped&&pagesRemain;
 Chats.unreadCount=d.unreadCount??Chats.rows.reduce((sum,c)=>sum+c.unread,0);Chats.unreadConversations=d.unreadConversations??Chats.rows.filter(c=>c.unread>0).length;
 Chats.loadingMore=false;Chats.requestPage=0;Chats.moreError='';
 const active=Chats.rows.find(c=>c.user.id===S.h);if(Chats.threadPermission?.with===S.h&&typeof active?.canSend==='boolean'){Chats.threadPermission.canSend=active.canSend;Chats.threadPermission.reason=active.sendDisabledReason;if(S.v==='thread')zcUpdateSendControls()}if(S.v==='thread')zcPaintPeerStatus();if(S.v==='chats')r();
});
Native.on('data.loading',d=>{
 if(d.resource!=='chats')return;const page=d.page||1;
 if(d.loading){Chats.requestPage=page;Chats.loadingMore=page>1;if(page===1)Chats.moreError=''}
 else if(Chats.requestPage&&page!==Chats.requestPage){
  // A previous page's trailing loading=false cannot release the next request.
  Object.assign(ContentLoading.chats,{loading:true,error:'',page:Chats.requestPage});
 }else{Chats.loadingMore=false;Chats.requestPage=0;if(page>1&&d.error)Chats.moreError=d.error}
 if(S.v==='chats')r();
});
Native.on('chats.readAll',()=>{Chats.readBusy=false;Chats.readError='';if(S.v==='chats')r()});
/* Read only the rows actually visible in the foreground conversation. Incoming
   sockets no longer reload/repaint the entire thread just to acknowledge them. */
Native.on('chat.message',d=>{zcRememberSender(d);if(!ignoreAutomatedCallMessage(d)&&!d.inCall&&zcViewingThread(d.from))zcScheduleRead()});
Native.on('operation.error',d=>{if(d.action==='chats.readAll'){Chats.readBusy=false;Chats.readError=d.message;if(S.v==='chats')r()}if(d.action==='chats.reload'){if(Chats.requestPage>1||ContentLoading.chats.page>1)Chats.moreError=d.message;Chats.loadingMore=false;Chats.requestPage=0;Object.assign(ContentLoading.chats,{loading:false,error:d.message});if(S.v==='chats')r()}});
function zcReset(){ZcInboxInfinite.reset();zcStopReads();zcStopSeenClock();zcSeenIds.clear();zcSenderCards.clear();zcNewMessages=0;zcTypingStop(false);zcClearPeerTyping('',false);S.msgs=[];Object.assign(Chats,{rows:[],query:'',filter:'all',sort:'recent',onlineOnly:false,filtersOpen:false,composeOpen:false,composeQuery:'',readBusy:false,readError:'',page:1,total:0,unreadCount:0,unreadConversations:0,loadingMore:false,requestPage:0,hasMore:false,paginationStopped:false,moreError:'',drafts:{},gifts:{},playing:'',threadPermission:null,reply:null,editing:null,menu:'',contextPeer:null,typingPeer:'',typingUntil:0,hidden:new Set(),readIds:new Set(),messageIds:new Set()});zcEndGesture()}
Native.on('data.thread',d=>{if(d.with===S.h){Chats.threadPermission={with:d.with,canSend:d.canSend,reason:d.sendDisabledReason};if(S.v==='thread'){zcUpdateSendControls();if(Chats.reply){const original=zcFind(Chats.reply.id);if(original)zcRefreshReplies(original);else zcClearContext()}}}});
Native.on('session.none',zcReset);Native.on('session.expired',zcReset);
document.addEventListener('aurora:navigate',()=>{if(S.v!=='chats'){Chats.composeOpen=false;Chats.filtersOpen=false}});

/* Conversation thread. History arrives through data.thread and chat.message. Thread
   history holds text only, so gifts confirmed during this session are merged in as cards. */
function zcReconcileThread(){if(!zcViewingThread()||DEMO)return;const frame=document.getElementById('tf'),bounds=frame?.getBoundingClientRect(),visible=frame&&bounds?[...frame.querySelectorAll('.zc-msg')].filter(el=>{const box=el.getBoundingClientRect();return box.bottom>bounds.top&&box.top<bounds.bottom}).map(el=>el.id.slice(5)).filter(id=>/^[a-f\d]{24}$/i.test(id)):[],recent=(S.msgs||[]).filter(row=>!row.local&&/^[a-f\d]{24}$/i.test(row.id||'')).map(row=>String(row.id)).reverse(),knownIds=[...new Set([...visible,...recent])].slice(0,200);Native.send('chat.open',{with:S.h,background:true,...(knownIds.length?{knownIds}:{})})}
function zcClock(m){const at=new Date(m.at||m.createdAt||'');return Number.isNaN(at.getTime())?m.time||'':at.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})}
function zcDay(value){const at=new Date(value||'');if(!value||Number.isNaN(at.getTime()))return '';const today=new Date(),yesterday=new Date();yesterday.setDate(today.getDate()-1);if(at.toDateString()===today.toDateString())return 'Today';if(at.toDateString()===yesterday.toDateString())return 'Yesterday';return at.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',...(at.getFullYear()===today.getFullYear()?{}:{year:'numeric'})})}
const ZC_MESSAGE_GROUP_MS=5*60000,ZC_TIME_CLUSTER_MS=15*60000;
// Match complete emoji sequences, not digits, joiners or emoji mixed with text.
const ZC_EMOJI_ONLY=/^(?:(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:[\u{E0020}-\u{E007E}]+\u{E007F})?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)\s*)+$/u;
function zcEmojiOnly(message){return !message?.deleted&&(!message?.kind||message.kind==='text')&&ZC_EMOJI_ONLY.test(String(message?.text||'').trim())}
function zcMessageMoment(message){return message?.at||message?.createdAt||''}
function zcMessageMine(message){return message?.senderType?message.senderType==='user':!!message?.mine}
function zcSameMessageGroup(previous,next){
 if(!previous||!next||['call','gift'].includes(previous.kind)||['call','gift'].includes(next.kind)||zcEmojiOnly(previous)||zcEmojiOnly(next)||zcMessageMine(previous)!==zcMessageMine(next))return false;
 const before=Date.parse(zcMessageMoment(previous)),after=Date.parse(zcMessageMoment(next));
 if(Number.isFinite(before)&&Number.isFinite(after))return Math.abs(after-before)<=ZC_MESSAGE_GROUP_MS&&new Date(before).toDateString()===new Date(after).toDateString();
 const a=zcClock(previous),b=zcClock(next);return !!a&&a===b;
}
function zcGroupClasses(start,end){return start&&end?'zc-group-single':start?'zc-group-start':end?'zc-group-end':'zc-group-middle'}
function zcTimelineStamp(message,previous,dayChanged){
 const value=zcMessageMoment(message),clock=zcClock(message),at=Date.parse(value),before=Date.parse(zcMessageMoment(previous));
 const gap=Number.isFinite(at)&&Number.isFinite(before)?at-before:NaN;
 const show=dayChanged||!previous||Number.isFinite(gap)&&gap>=ZC_TIME_CLUSTER_MS;
 if(!show||(!clock&&!dayChanged))return '';
 const day=dayChanged?zcDay(value):'',label=[day,clock].filter(Boolean).join(' \u00b7 '),classes=`zc-thread-time${dayChanged?' zc-thread-day':''}`;
 return `<div class="${classes}"><time${value?` datetime="${esc(value)}"`:''}>${esc(label)}</time></div>`;
}
function zcServerMessage(m){return {id:m.id,mine:!!m.mine,text:String(m.text??''),time:m.time||'',at:m.createdAt||m.at||'',status:m.mine&&zcSeenIds.has(String(m.id))?'read':m.status,readAt:zcReadMoment(m.readAt,m.mine&&zcSeenIds.get(String(m.id))),inCall:m.inCall===true,sequence:m.sequence,clientId:m.clientId,automated:m.automated===true,edited:m.edited===true,editedAt:m.editedAt,deleted:m.deleted===true,deletedAt:m.deletedAt,reply:m.reply||null,local:false,...(m.kind?{kind:m.kind}:{}),...(m.kind==='gift'&&m.gift?{kind:'gift',legacyGift:false,gift:{...m.gift},orderAfterSequence:m.orderAfterSequence}:{}),...(m.kind==='image'&&m.imageUrl?{kind:'image',imageUrl:String(m.imageUrl)}:{}),...(m.kind==='voice'&&m.audioUrl?{kind:'voice',audioUrl:String(m.audioUrl),durationMs:m.durationMs}:{})}}
function zcThreadMessages(d){for(const id of d.hiddenIds||[])Chats.hidden.add(String(id));const rows=(d.messages||[]).map(zcServerMessage),gifts=Chats.gifts[String(d.with)]||[];for(const gift of gifts)if(!Number.isSafeInteger(gift.sequence)&&!Number.isSafeInteger(gift.orderAfterSequence)){const before=rows.filter(row=>Number.isSafeInteger(row.sequence)&&(Date.parse(row.at)||0)<=(Date.parse(gift.at)||0));if(before.length)gift.orderAfterSequence=Math.max(...before.map(row=>row.sequence))}return ZimiChatOrder.merge((S.msgs||[]).filter(row=>row.id||row.local||row.kind==='gift'),[...rows,...gifts],Chats.hidden)}
function zcIncomingMessage(d){
 if(S.v!=='thread'||S.h!==String(d.from))return false;
 const history=document.getElementById('tf'),away=history&&history.scrollHeight-history.scrollTop-history.clientHeight>=80;
 if(away&&d.id&&!S.msgs.some(row=>String(row.id)===String(d.id)))zcNewMessages++;
 zcClearPeerTyping(String(d.from));
 S.msgs=ZimiChatOrder.merge(S.msgs,[zcServerMessage({...d,mine:false})],Chats.hidden);paint();return true;
}
function zcConfirmMessage(d,kind){
 if(d.id){zcAdvanceSummary(d.to,{...d,kind,status:zcSeenIds.has(String(d.id))?'read':'sent'},true);if(S.v==='chats')zcPaintList()}
 if(S.v!=='thread'||S.h!==String(d.to))return;
 const local=S.msgs.find(m=>m.local&&(d.clientId?m.clientId===d.clientId:kind==='image'?m.kind==='image'&&m.status==='sending':m.mine&&m.kind!=='image'&&m.kind!=='voice'&&m.text===d.sent&&m.status!=='failed'));
 const existing=d.id&&S.msgs.find(m=>!m.local&&String(m.id)===String(d.id));
 if(!local&&!existing)return;
 const base=local||existing,confirmed={...base,id:d.id||base.id,local:!d.id,mine:true,status:base.status==='read'||zcSeenIds.has(String(d.id))?'read':'sent',readAt:zcReadMoment(base.readAt,d.readAt,zcSeenIds.get(String(d.id))),...(kind==='text'?{text:d.text}:{}),...(d.createdAt?{at:d.createdAt}:{}),...(d.sequence!==undefined?{sequence:d.sequence}:{}),...(d.reply!==undefined?{reply:d.reply}:{})};
 if(local)Object.assign(local,confirmed);
 S.msgs=ZimiChatOrder.merge(S.msgs.filter(m=>m!==local),[confirmed],Chats.hidden);zcAdvanceSummary(d.to,confirmed,true);paint();
}

/* Inbox rows carry identity and presence; a known creator record adds rate and live status. */
function zcThreadPerson(){
 const base=g(S.h)||(PEOPLE[S.h]?{...PEOPLE[S.h],presenceKnown:false}:null)||{id:S.h||'',n:'BinzoLive user',seed:0,presenceKnown:false,...zcSenderCards.get(String(S.user?.id||'')+':'+String(S.h))},row=Chats.rows.find(c=>c.user.id===S.h);
 // Discovery may infer a country from a phone number. Chat location comes only
 // from its participant payload, a loaded public profile or a saved member.
 if(!row){const profile=typeof Zu!=='undefined'&&Zu.id===S.h&&Zu.profile?.id===S.h?Zu.profile:PEOPLE[S.h],city=profile?.city??profile?.c??'';return zcPresencePerson({...base,city,c:city,country:profile?.country??''})}
 const p=zcPerson(row);return {...p,city:row.user.city||'',c:row.user.city||'',country:row.user.country||'',rate:base.rate||p.rate,stream:base.stream||null,viewers:base.viewers||0};
}
function zcThreadStatus(h){return personLocation(h)||[h.presenceKnown===false?'':h.stream?'In live room':h.on?'Online':'Offline',!isHostWallet()&&h.rate>0?n(h.rate)+' coins/min':''].filter(Boolean).join(' · ')}
function zcPeerTypingActive(peer=S.h){return !!peer&&String(Chats.typingPeer)===String(peer)&&Chats.typingUntil>Date.now()}
function zcThreadStatusText(h){return zcPeerTypingActive(h.id)?'Typing…':zcThreadStatus(h)}
function zcTypingMarkup(h){return `<div id="zc-typing-indicator" class="zc-typing-row" role="status" aria-live="polite" aria-label="${esc(first(h.n))} is typing" ${!zcPeerTypingActive(h.id)?'hidden':''}><span class="zc-typing-avatar" aria-hidden="true">${zcPhoto(h)}</span><span class="zc-typing-bubble" aria-hidden="true"><i></i><i></i><i></i></span></div>`}
function zcPaintPeerStatus(){
 const status=document.getElementById('zc-thread-status');if(!status||S.v!=='thread')return;
 const peer=zcThreadPerson(),active=zcPeerTypingActive(peer.id),text=zcThreadStatusText(peer);
 status.classList.toggle('is-typing',active);status.title=text;
 if(status.textContent!==text){
  status.getAnimations?.().forEach(animation=>animation.cancel());status.textContent=text;
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)status.animate?.([{opacity:.2},{opacity:1}],{duration:160,easing:'ease-out'});
 }
 const indicator=document.getElementById('zc-typing-indicator'),history=document.getElementById('tf');
 if(indicator&&indicator.hidden===active){const atEnd=history&&history.scrollHeight-history.scrollTop-history.clientHeight<80;indicator.hidden=!active;if(atEnd)history.scrollTop=history.scrollHeight}
}
function zcClearPeerTyping(peer='',repaint=true){if(peer&&String(Chats.typingPeer)!==String(peer))return;const changed=!!Chats.typingPeer;zcTypingInVersion++;clearTimeout(zcTypingInTimer);zcTypingInTimer=null;Chats.typingPeer='';Chats.typingUntil=0;if(changed&&repaint)zcPaintPeerStatus()}
function zcReceivePeerTyping(d){const peer=String(d.from||'');if(DEMO||!zcViewingThread(peer))return;if(!d.typing){zcClearPeerTyping(peer);return}const until=Date.parse(d.expiresAt||'');if(!Number.isFinite(until)||until<=Date.now()){zcClearPeerTyping(peer);return}Chats.typingPeer=peer;Chats.typingUntil=until;const version=++zcTypingInVersion;clearTimeout(zcTypingInTimer);zcTypingInTimer=setTimeout(()=>{if(version===zcTypingInVersion&&Chats.typingPeer===peer){Chats.typingPeer='';Chats.typingUntil=0;zcPaintPeerStatus()}},Math.max(0,until-Date.now())+40);zcPaintPeerStatus()}
function zcThreadHeader(h){const id=domId(h.id),member=!isHostWallet(),typing=zcPeerTypingActive(h.id);return `<header class="zc-thread-header">${backButton("go('chats')",{slot:"zc-thread-back"})}<button class="zc-thread-person" onclick="go('host','${id}')" aria-label="Open ${esc(h.n)} profile"><span class="zc-avatar-wrap">${zcPhoto(h)}<i class="zc-thread-presence ${h.on?'online':''}" aria-label="${h.on?'Online':'Offline'}" ${h.presenceKnown===false?'hidden':''}></i></span><span class="zc-thread-title"><b><span>${esc(h.n)}</span>${homeVerified(h)}</b><small id="zc-thread-status" class="${typing?'is-typing':''}" title="${esc(zcThreadStatusText(h))}" role="status" aria-live="polite" aria-atomic="true">${esc(zcThreadStatusText(h))}</small></span></button><div class="zc-thread-actions">${member?`<button aria-label="Voice call" onclick="homeCall('${id}',true)">${hi('ph',22)}</button><button class="zc-thread-video" aria-label="Video call" onclick="homeCall('${id}')">${hi('vid',22)}</button>`:isApprovedHost()&&zcPeerIsMember(h)?zcHostCallButtons(h):''}<div class="zc-thread-more"><button aria-label="More options" aria-haspopup="menu" aria-expanded="false" onclick="zcThreadMenu()">${ci('more',22)}</button><div class="zc-thread-menu" role="menu" hidden><button role="menuitem" onclick="go('host','${id}')">${hi('user',18)} View profile</button>${member?`<button role="menuitem" onclick="zcThreadMenu(false);homeGifts('${id}')">${hi('gift',18)} Send a gift</button>`:''}${h.stream?`<button role="menuitem" onclick="homeOpen('${id}')">${hi('broadcast',18)} Join live stream</button>`:''}${id&&h.id!=='bingo-live-official'?`<button role="menuitem" onclick="zcThreadMenu(false);window.ZimiReport.open({targetType:'user',targetId:'${id}',name:'${esc(first(h.n)).replace(/'/g,'&#39;')}'})">${hi('info',18)} Report</button>`:''}</div></div></div></header>`}
/* A host may call a member at any time, by voice or video. */
function zcPeerIsMember(h){return h?.serverRole==='user'||(!!h&&!h.verified&&h.role!=='host'&&h.serverRole!=='host')}
function zcHostCallButtons(h){const id=domId(h.id);return `<button id="zc-host-voice" aria-label="Voice call" onclick="zcHostCall('${id}',true)">${hi('ph',22)}</button><button id="zc-host-video" class="zc-thread-video" aria-label="Video call" onclick="zcHostCall('${id}',false)">${hi('vid',22)}</button>`}
function zcHostCall(id,voice){const h=g(id)||Chats.rows.find(c=>c.user.id===id)?.user;
 hostCallMember(id,voice,{name:h?.n||h?.name,avatarUrl:h?.avatarUrl,city:h?.c||h?.city,gender:h?.gender})}
function zcThreadLive(h){if(!h.stream)return '';const id=domId(h.id),name=first(h.n),viewers=h.stream.viewers||h.viewers;return `<section class="zc-thread-live" aria-label="${esc(name)} is live now"><span class="zc-thread-live-cover">${homeCover(h)}<b><i></i>LIVE</b></span><div class="zc-thread-live-text"><h2><span>${esc(name)} is Live Now</span><i></i></h2><p>${esc(h.stream.title||h.tag||'Streaming now')}${viewers?' · '+homeCompact(viewers)+' watching':''}</p></div><div class="zc-thread-live-actions"><button class="zc-thread-join" onclick="homeOpen('${id}')">Join Stream</button>${!isHost()&&(h.available||DEMO)?`<button class="zc-thread-call" onclick="homeCall('${id}')">${hi('vid',18)} 1:1 Call${h.rate>0?` (${n(h.rate)}c/m)`:''}</button>`:''}</div></section>`}
function zcThreadNote(h){return `<p class="zc-thread-note">${hi('lock',13)} Never share sign-in codes or payment details${h.verified?' · Creator ID verified':''}</p>`}
function zcMessageTime(message){const clock=zcClock(message),at=zcMessageMoment(message);return clock?`<time class="zc-message-time"${at?` datetime="${esc(at)}"`:''}>${esc(clock)}</time>`:''}
function zcGiftCard(m,h){
 const x=m.gift||{},still=giftStillUrl(x.name,x.mediaUrl||x.image||'',x.coverUrl),quantity=Number.isSafeInteger(x.quantity)&&x.quantity>1?x.quantity:0;
 const mark=still?`<img src="${still}" alt="" loading="lazy" decoding="async">`:`<span aria-hidden="true">${x.html?giftGlyph(x.html):esc(x.emoji||String.fromCodePoint(0x1f381))}</span>`;
 return `<div class="zc-gift-card" aria-label="${m.mine?'Gift sent':'Gift received'}: ${esc(x.name||'Gift')}${quantity?', quantity '+quantity:''}, ${giftPriceLabel(x)}"><div class="zc-gift-body"><span class="zc-gift-icon">${mark}${quantity?`<b class="zc-gift-quantity">&times;${n(quantity)}</b>`:''}</span><div><h3>${esc(x.name||'Gift')}</h3><span class="zc-gift-value">${giftIsFree(x)?'Free':coinIcon(13)+' '+n(x.coins)+' <span>coins</span>'}</span></div></div><div class="zc-gift-receipt"><span>${hi('gift',12)} ${m.mine?'Sent':'Received'}</span>${zcClock(m)?`<span aria-hidden="true">·</span>${zcMessageTime(m)}`:''}</div></div>`;
}
function zcVoiceMemo(m){return window.ZimiChatVoice?.messageView(m)||''}
function zcVoiceToggle(button,id){window.ZimiChatVoice?.play(id)}
function zcSeenMarkup(m,show){return show?`<span class="zc-seen" data-message-id="${domId(m.id)}"${m.readAt?` data-read-at="${esc(m.readAt)}"`:''} role="status" aria-live="polite" aria-atomic="true">${zcSeenLabel(m.readAt)}</span>`:''}
function zcBubble(m,h,{showSeen=false,groupStart=true,groupEnd=true}={}){
 const tick=m.mine&&m.kind!=='gift'&&!m.local&&m.status!=='failed'&&groupEnd&&!showSeen?`<span class="zc-tick ${m.status==='read'?'read':''}" role="img" aria-label="${m.status==='read'?'Read':'Sent'}">${ci(m.status==='read'?'checks':'check',16)}</span>`:'',actionable=zcActionable(m);
 const open=actionable?` role="button" tabindex="0" aria-haspopup="dialog" aria-description="Swipe ${m.mine?'left':'right'} to reply, or hold for message options" onclick="if(event.detail===0)zcMessageMenu('${domId(m.id)}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();zcMessageMenu('${domId(m.id)}')}"`:'';
 const inline=m.deleted||(!['gift','voice','image'].includes(m.kind)&&!zcEmojiOnly(m));
 const metaBody=`${m.edited&&!m.deleted?'<span class="zc-edited">Edited</span>':''}${m.kind==='gift'&&!m.deleted?'':zcMessageTime(m)}${m.status==='failed'?'<b>Not sent</b>':m.local&&m.status==='sending'?'<span>Sending...</span>':tick}`,meta=metaBody?`<span class="zc-meta${inline?' zc-inline-meta':''}">${metaBody}</span>`:'';
 const body=m.deleted?`<div class="bub zc-deleted">${m.mine?'You deleted this message':'This message was deleted'}${meta}</div>`:m.kind==='gift'?zcGiftCard(m,h):m.kind==='voice'?zcVoiceMemo(m):m.kind==='image'?zcPhotoBubble(m,open):`<div class="bub zc-text-bubble"${open}><span class="zc-text-content">${escChat(m.text)}</span>${inline?meta:''}</div>`;
 const avatar=m.mine?'':groupEnd?`<span class="zc-msg-avatar" aria-hidden="true">${zcPhoto(h)}</span>`:'<span class="zc-msg-avatar-spacer" aria-hidden="true"></span>';
 return `<div class="zc-msg ${m.mine?'mine':'theirs'} zc-msg-${m.kind||'text'} ${zcGroupClasses(groupStart,groupEnd)}${zcEmojiOnly(m)?' zc-emoji-only':''}${showSeen?' zc-receipt-boundary':''}" id="zc-m-${domId(m.id)}"${m.clientId?` data-client-id="${domId(m.clientId)}"`:''}>${avatar}<div class="zc-msg-stack"${actionable?` data-message-id="${domId(m.id)}"`:''}>${actionable?`<span class="zc-swipe-cue" aria-hidden="true">${ci('reply',18)}</span>`:''}${!m.deleted?zcQuote(m.reply,h,m.mine):''}${!m.mine&&m.automated&&!m.deleted?'<span class="zc-automated">Automated message</span>':''}${body}${inline?'':meta}${zcSeenMarkup(m,showSeen)}</div></div>`
}
/* Each call with this person shows in the conversation at its time, from this account's side
   (the server's call history): outgoing on the right, incoming on the left, with how long it
   lasted or how it ended. It refreshes when the bridge re-reads calls after one ends. */
function zcCallBubble(call,h){
 const voice=call.kind==='voice',mine=call.direction!=='incoming',talked=!!call.duration&&!/^0+:00$/.test(call.duration);
 const detail=talked?call.duration:call.status==='declined'?'Declined':call.status==='missed'?(mine?'No answer':'Missed'):['ringing','accepted'].includes(call.status)?'Ongoing':mine?'Cancelled':'Missed';
 const missed=!mine&&!talked&&detail==='Missed',title=`${voice?'Voice':'Video'} call`;
 return `<div class="zc-msg ${mine?'mine':'theirs'} zc-msg-call" role="note" aria-label="${esc(`${mine?'Outgoing':'Incoming'} ${title.toLowerCase()}, ${detail}`)}">${mine?'':`<span class="zc-msg-avatar" aria-hidden="true">${zcPhoto(h)}</span>`}<div class="zc-msg-stack"><div class="bub zc-call-bubble ${missed||call.status==='declined'?'is-missed':''}"><span class="zc-call-icon">${hi(voice?'ph':'vid',18)}</span><span class="zc-call-copy"><b>${title}</b><small>${ci(mine?'callOut':'callIn',13)}${esc(detail)}</small></span><span class="zc-meta zc-inline-meta">${zcMessageTime(call)}</span></div></div></div>`;
}
function zcThreadTimeline(h){
 const calls=CALLS.filter(call=>String(call.id)===String(h.id)&&Date.parse(call.at||'')).map(call=>({kind:'call',call,at:call.at})).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 if(!calls.length)return S.msgs;
 const rows=[];let next=0;
 for(const m of S.msgs){const at=Date.parse(m.at||'');if(at)while(next<calls.length&&Date.parse(calls[next].at)<=at)rows.push(calls[next++]);rows.push(m)}
 return rows.concat(calls.slice(next));
}
function zcThreadList(h){const pending=contentSurface('thread','thread','Loading messages');if(pending)return pending;const rows=zcThreadTimeline(h);if(!rows.length)return zcThreadNote(h)+`<div class="zc-thread-empty">${hi('chat',32)}<h2>Say hello to ${esc(first(h.n))}</h2><p>Your messages will appear here.</p></div>`;const latestSeen=[...rows].reverse().find(row=>row.kind!=='call'&&row.mine&&!row.local&&row.status==='read');let day='';return rows.map((m,i)=>{const previous=rows[i-1],next=rows[i+1],label=zcDay(m.at),dayChanged=!!label&&label!==day,stamp=dayChanged?`<div class="zc-thread-time zc-thread-day"><time datetime="${esc(m.at)}">${esc(label)}</time></div>`:'';if(label)day=label;const groupStart=!zcSameMessageGroup(previous,m),groupEnd=!zcSameMessageGroup(m,next);return stamp+(i?'':zcThreadNote(h))+(m.kind==='call'?zcCallBubble(m.call,h):zcBubble(m,h,{showSeen:m===latestSeen,groupStart,groupEnd}))}).join('')}
/* Members can send quick gifts; hosts see the same catalog artwork and prices
   as a read-only shelf. Displaying a gift never grants permission to send it. */
function zcCanGift(h){return !isHostWallet()&&(DEMO?!isHost():zcSelfRole()==='user')&&!Chats.rows.find(c=>c.user.id===h.id)?.bot}
function zcCanBrowseGifts(h){return !!h&&isHostWallet()&&isApprovedHost()&&zcPeerIsMember(h)&&!Chats.rows.find(c=>c.user.id===h.id)?.bot}
function zcCanShowGifts(h){return !!h&&!Chats.rows.find(c=>c.user.id===h.id)?.bot&&(zcCanGift(h)||zcCanBrowseGifts(h))}
function zcThreadGifts(h){
 if(!zcCanShowGifts(h))return '';
 if(!DEMO&&contentPending('catalog'))return `<div class="zc-gift-strip zc-gift-loading" role="status" aria-label="Loading gifts" aria-busy="true">${Array.from({length:7},()=>'<span class="zc-gift-placeholder zh-skeleton"></span>').join('')}</div>`;
 if(!DEMO&&ContentLoading.catalog.error)return `<div class="zc-gift-catalog-error" role="group" aria-label="Gifts unavailable"><span role="status">Gifts couldn't load.</span><button type="button" onclick="contentRetry('catalog')">Try again</button></div>`;
 const canSend=zcCanGift(h),blocked=!!zcThreadBlocked()||Home.giftBusy,ordered=homeGiftDisplayOrder().sort((a,b)=>a.coins-b.coins),gifts=canSend?ordered.slice(0,7):ordered;
 if(!gifts.length)return '';
 return `<div class="zc-gift-strip" role="${canSend?'group':'list'}" ${canSend?'':'tabindex="0"'} aria-label="${canSend?'Quick gifts':'Gifts members can send'}">${gifts.map(x=>{
  const still=giftStillUrl(x.name,x.mediaUrl,x.coverUrl),label=`${esc(x.name)}, ${giftPriceLabel(x)}`;
  const art=`<span class="zc-quick-gift-art">${still?`<img src="${still}" alt="" loading="lazy" decoding="async">`:`<span aria-hidden="true">${esc(x.emoji||String.fromCodePoint(0x1f381))}</span>`}${window.ZimiGiftPlayback?.loadingIndicator(giftMotionUrl(x.name,x.mediaUrl))||''}</span><span class="zc-quick-gift-name">${esc(x.name)}</span><b>${giftPriceMarkup(x,11)}</b>`;
  return canSend?`<button type="button" class="zc-quick-gift" data-quick-gift="${domId(x.id)}" onclick="zcQuickGift('${domId(x.id)}')" aria-label="Send ${label}" ${blocked?'disabled':''}>${art}</button>`:`<div class="zc-quick-gift" role="listitem" data-gift-id="${domId(x.id)}" aria-label="${label}" title="${label}">${art}</div>`;
 }).join('')}</div>`;
}
function zcPaintThreadGifts(){
 const target=document.getElementById('zc-thread-gifts');if(S.v!=='thread'||!target)return;
 const history=document.getElementById('tf'),atEnd=history&&history.scrollHeight-history.scrollTop-history.clientHeight<80;
 target.innerHTML=zcThreadGifts(zcThreadPerson());
 zcUpdateSendControls();
 if(atEnd)history.scrollTop=history.scrollHeight;
}
function zcOpenGifts(){if(S.v!=='thread'||!S.h)return;const h=zcThreadPerson();if(zcCanBrowseGifts(h))return homeBrowseGifts(S.h);if(!zcCanGift(h)||zcThreadBlocked())return;homeGifts(S.h)}
function zcQuickGift(id){
 if(S.v!=='thread'||!S.h||!zcCanGift(zcThreadPerson())||zcThreadBlocked()||Home.giftBusy)return;
 const gift=Home.gifts.find(item=>item.id===id);if(!gift)return;
 if(window.ZimiOffline?.isOffline()){appNotice('You are offline. Reconnect to send a gift.');return}
 if(Home.giftAttempt){homeGifts(Home.giftAttempt.to,Home.giftAttempt.gift);return}
 if((!giftIsFree(gift)&&!coinWalletReady())||(!DEMO&&(contentPending('catalog')||ContentLoading.catalog.error))){homeGifts(S.h,id);return}
 homeSendGift(id,S.h);
}
const zcEmoji=['😊','😂','😍','🥰','🔥','💖','👏','🙌','🎶','🎧','✨','🙏'];
function zcThreadComposer(h){
 const text=Chats.drafts[S.h]||'',send=!!text.trim()||!!Chats.editing,recording=window.ZimiChatVoice?.active();
 return `<p id="zc-send-status" class="zc-thread-note" role="status" ${!zcThreadBlocked()?"hidden":""}>${esc(zcThreadBlocked())}</p><div id="zc-context">${zcContextView(h)}</div><div id="zc-attach" class="zc-attach" role="menu" aria-label="Add to your message" hidden onkeydown="if(event.key==='Escape'){zcThreadAttach(false);document.querySelector('.zc-composer-add')?.focus()}"><button role="menuitem" data-chat-send ${zcThreadBlocked()?"disabled":""} onclick="zcPickPhoto()">${ci('image',20)}<span>Photo</span></button><button role="menuitem" onclick="zcThreadAttach(false);zcThreadEmoji(true)"><span aria-hidden="true">&#128522;</span><span>Emoji</span></button></div><div id="zc-emoji" class="zc-emoji" role="group" aria-label="Emoji" hidden>${zcEmoji.map(e=>`<button onclick="zcThreadInsert('${e}')" aria-label="Insert ${e}">${e}</button>`).join('')}</div><div id="zc-recording">${window.ZimiChatVoice?.view()||''}</div>
 <div class="zc-composer" ${recording?'hidden':''}>
   <button type="button" class="zc-composer-icon zc-composer-add" aria-label="Add a photo or emoji" aria-haspopup="menu" aria-expanded="false" aria-controls="zc-attach" onclick="zcThreadAttach()">${hi('plus',26)}</button>
  <div class="zc-composer-field">
   <textarea id="ti" rows="1" placeholder="Message…" aria-label="Message ${esc(h.n)}" maxlength="2000" autocomplete="off" enterkeyhint="send" oninput="zcComposerInput()" onblur="zcTypingStop()" onkeydown="zcComposerKey(event)">
${esc(text)}</textarea>
   <input id="zc-photo-input" type="file" accept="image/jpeg,image/png,image/webp" hidden onchange="zcSendPhoto(this)">
   ${zcCanShowGifts(h)?`<button type="button" class="zc-gift-button" aria-label="${zcCanBrowseGifts(h)?'All gifts':'Gift'}" aria-haspopup="dialog" onclick="zcOpenGifts()" ${zcCanGift(h)&&zcThreadBlocked()?'disabled':''}>${hi('gift',20)}<span>Gift</span></button>`:''}
  </div>
  <button type="button" class="zc-composer-send ${send?'':'is-mic'}" data-chat-send ${zcThreadBlocked()?"disabled":""} aria-label="${send?'Send message':'Record voice message'}" onpointerdown="if(document.activeElement?.id==='ti')event.preventDefault()" onclick="zcComposerAction()">${ci(send?'send':'mic',22)}</button>
 </div>`
}
function zcTypingSend(peer,typing){if(!DEMO&&peer)Native.send('chat.typing',{to:peer,typing})}
function zcScheduleTypingRenew(peer,version){clearTimeout(zcTypingOut.renew);zcTypingOut.renew=setTimeout(()=>{const input=document.getElementById('ti');if(zcTypingOut.active&&zcTypingOut.version===version&&zcTypingOut.peer===peer&&zcViewingThread(peer)&&input===document.activeElement&&input?.value.trim()&&!zcThreadBlocked()){zcTypingSend(peer,true);zcScheduleTypingRenew(peer,version)}else zcTypingStop()},ZC_TYPING_RENEW_MS)}
function zcTypingStop(notify=true){const peer=zcTypingOut.peer,active=zcTypingOut.active,version=zcTypingOut.version+1;clearTimeout(zcTypingOut.idle);clearTimeout(zcTypingOut.renew);Object.assign(zcTypingOut,{peer:'',active:false,version,idle:null,renew:null});if(notify&&active)zcTypingSend(peer,false)}
function zcTypingInput(){const input=document.getElementById('ti'),peer=String(S.h||'');if(DEMO||!zcViewingThread(peer)||!input?.value.trim()||zcThreadBlocked()){zcTypingStop();return}if(zcTypingOut.active&&zcTypingOut.peer!==peer)zcTypingStop();if(!zcTypingOut.active){Object.assign(zcTypingOut,{peer,active:true,version:zcTypingOut.version+1});zcTypingSend(peer,true);zcScheduleTypingRenew(peer,zcTypingOut.version)}clearTimeout(zcTypingOut.idle);const version=zcTypingOut.version;zcTypingOut.idle=setTimeout(()=>{if(zcTypingOut.active&&zcTypingOut.version===version&&zcTypingOut.peer===peer)zcTypingStop()},ZC_TYPING_IDLE_MS)}
function zcComposerInput(){window.ZimiChatActivity?.sync();const input=document.getElementById('ti');if(input)Chats.drafts[S.h]=input.value;zcTypingInput();zcUpdateComposer()}
function zcComposerKey(event){if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){event.preventDefault();zcThreadSend()}}
/* Only remeasure when the draft or viewport changes; incoming messages must not
   disturb the caret or repeatedly force layout while someone is typing. */
function zcResizeComposer(){
 const input=document.getElementById('ti');if(!input||!input.offsetWidth)return;
 const size={text:input.value,width:input.clientWidth,viewport:innerHeight},last=input.zcSize;
 if(last&&last.text===size.text&&last.width===size.width&&last.viewport===size.viewport)return;
 const history=document.getElementById('tf'),atEnd=history&&history.scrollHeight-history.scrollTop-history.clientHeight<80;
 input.style.height='auto';input.style.height=input.scrollHeight+'px';
 input.style.overflowY=input.scrollHeight>input.clientHeight?'auto':'hidden';input.zcSize=size;
 if(atEnd)history.scrollTop=history.scrollHeight;
}
function zcUpdateComposer(){zcResizeComposer();const button=document.querySelector('.zc-composer-send');if(!button)return;const send=!!document.getElementById('ti')?.value.trim()||!!Chats.editing,label=send?'Send message':'Record voice message';if(button.getAttribute('aria-label')!==label){button.setAttribute('aria-label',label);button.innerHTML=ci(send?'send':'mic',22)}button.classList.toggle('is-mic',!send);button.disabled=!!zcThreadBlocked()}
window.addEventListener('resize',()=>{if(S.v==='thread')zcResizeComposer()});
function zcComposerAction(){if(document.getElementById('ti')?.value.trim()||Chats.editing)zcThreadSend();else{zcTypingStop();window.ZimiChatVoice?.start()}}
function zcThread(){if(Chats.contextPeer!==S.h){Chats.reply=null;Chats.editing=null;Chats.menu='';Chats.contextPeer=S.h;zcNewMessages=0}const h=zcThreadPerson();return `<div class="zc-thread zc-thread-reference">${zcThreadHeader(h)}${zcThreadLive(h)}<div class="zc-history"><div class="zc-thread-scroll" id="tf" onscroll="zcHistoryScroll()"></div><button class="zc-jump-latest" type="button" hidden onclick="zcJumpLatest()">${ci('chev',16)}<span>New messages</span></button></div><div class="fx" id="fl"></div><div id="zc-thread-gifts" class="zc-thread-gifts">${zcThreadGifts(h)}</div>${zcThreadComposer(h)}<div id="zc-menu-root"></div></div>${homeGiftSheet()}`}
function zcUpdateSendControls(){const reason=zcThreadBlocked();document.querySelectorAll("[data-chat-send],.zc-gift-button").forEach(button=>{const browse=button.classList.contains('zc-gift-button')&&zcCanBrowseGifts(zcThreadPerson());button.disabled=!browse&&!!reason;button.title=browse?'':reason});document.querySelectorAll('.zc-gift-strip>button').forEach(button=>{const sending=!!Home.giftBusy&&Home.giftAttempt?.to===S.h&&Home.giftAttempt?.gift===button.dataset.quickGift;button.disabled=!!reason||Home.giftBusy;button.title=reason;button.classList.toggle('is-sending',sending);button.setAttribute('aria-busy',String(sending))});zcUpdateComposer();const status=document.getElementById("zc-send-status");if(status){status.hidden=!reason;status.textContent=reason}}
function zcPaintJump(){const button=document.querySelector('.zc-jump-latest');if(!button)return;button.hidden=!zcNewMessages;button.querySelector('span').textContent=zcNewMessages===1?'New message':`${zcNewMessages} new messages`}
function zcHistoryScroll(){const history=document.getElementById('tf');if(history&&history.scrollHeight-history.scrollTop-history.clientHeight<80){zcNewMessages=0;zcPaintJump()}zcScheduleRead()}
function zcJumpLatest(){const history=document.getElementById('tf');if(history)history.scrollTop=history.scrollHeight;zcNewMessages=0;zcPaintJump();zcScheduleRead()}
// Retain existing message/media nodes when another message, its grouping or a
// receipt changes. Textarea/caret and playing voice/photo state stay in place.
function zcNodeKey(node){return node.nodeType===1?(node.dataset.clientId||node.id||`${node.tagName}:${node.getAttribute('class')?.split(' ')[0]||''}`):`#${node.nodeType}`}
function zcPatchNode(current,next){
 if(current.nodeType!==next.nodeType||current.nodeName!==next.nodeName){current.replaceWith(next);return next}
 if(current.nodeType!==1){if(current.nodeValue!==next.nodeValue)current.nodeValue=next.nodeValue;return current}
 const markup=next.outerHTML;if(current.zcMarkup===markup||current.isEqualNode(next)){current.zcMarkup=markup;return current}
 for(const attr of [...current.attributes])if(!next.hasAttribute(attr.name))current.removeAttribute(attr.name);
 for(const attr of next.attributes)if(current.getAttribute(attr.name)!==attr.value)current.setAttribute(attr.name,attr.value);
 zcPatchChildren(current,next);current.zcMarkup=markup;return current;
}
function zcPatchChildren(parent,next){
 const available=new Map();for(const child of [...parent.childNodes]){const key=zcNodeKey(child);if(!available.has(key))available.set(key,[]);available.get(key).push(child)}
 let index=0;
 for(const child of [...next.childNodes]){const previous=available.get(zcNodeKey(child))?.shift(),kept=previous?zcPatchNode(previous,child):child,cursor=parent.childNodes[index++]||null;if(!previous&&kept.nodeType===1)kept.zcMarkup=kept.outerHTML;if(kept!==cursor)parent.insertBefore(kept,cursor)}
 for(const nodes of available.values())for(const node of nodes)node.remove();
}
function zcPaintThread(scrollToEnd=false){
 zcUpdateSendControls();const f=document.getElementById('tf');if(!f)return;
 const nearBottom=f.scrollHeight-f.scrollTop-f.clientHeight<80,scroll=f.scrollTop,height=f.scrollHeight,top=f.getBoundingClientRect().top,anchor=nearBottom?null:[...f.querySelectorAll('.zc-msg')].find(el=>el.getBoundingClientRect().bottom>top),offset=anchor?.getBoundingClientRect().top;
 const next=document.createElement('template'),person=zcThreadPerson();next.innerHTML=zcThreadList(person)+zcTypingMarkup(person);zcPatchChildren(f,next.content);
 if(scrollToEnd||nearBottom){f.scrollTop=f.scrollHeight;zcNewMessages=0}else{f.scrollTop=scroll;if(anchor?.isConnected&&offset!==undefined)f.scrollTop+=anchor.getBoundingClientRect().top-offset;else f.scrollTop=scroll+f.scrollHeight-height}
 zcPaintJump();contentImagesReady();window.ZimiChatVoice?.paintPlayback();window.ZimiChatPhoto?.sync();zcScheduleRead();zcRefreshSeenClock();
}
function zcPaintSeen(){
 if(S.v!=='thread')return;
 const latest=[...S.msgs].reverse().find(m=>m.mine&&!m.local&&m.status==='read'),id=latest&&domId(latest.id);
 for(const seen of document.querySelectorAll('.zc-seen'))if(!id||seen.dataset.messageId!==id){seen.closest('.zc-msg')?.classList.remove('zc-receipt-boundary');seen.remove()}
 const stack=id&&document.querySelector(`#zc-m-${id} .zc-msg-stack`);if(!stack){zcRefreshSeenClock();return}
 stack.querySelector('.zc-tick')?.remove();let seen=stack.querySelector('.zc-seen');
 if(!seen){seen=document.createElement('span');seen.className='zc-seen';seen.dataset.messageId=id;seen.setAttribute('role','status');seen.setAttribute('aria-live','polite');seen.setAttribute('aria-atomic','true');stack.append(seen)}
 if(latest.readAt)seen.dataset.readAt=latest.readAt;else delete seen.dataset.readAt;
 const label=zcSeenLabel(latest.readAt);if(seen.textContent!==label)seen.textContent=label;
 stack.closest('.zc-msg')?.classList.add('zc-receipt-boundary');zcRefreshSeenClock();
}
/* Send explicit text or the current composer draft, then clear that draft. */
function zcThreadSend(text){const input=document.getElementById('ti'),value=String(text??input?.value??'').trim().slice(0,2000);if(!value||!S.h)return;const reason=zcThreadBlocked();if(reason){appNotice(reason);return}
 if(Chats.reply&&!zcCanReply(zcFind(Chats.reply.id))){zcClearContext();appNotice('That message is no longer available to reply to.');return}
 zcTypingStop();
 const editing=text===undefined&&Chats.editing;
 if(editing){const m=zcFind(editing.id);if(!zcCanEdit(m)){zcClearContext();appNotice('That message is no longer available to edit.');return}Native.send('chat.edit',{to:S.h,id:editing.id,text:value});Object.assign(m,{text:value,edited:true});zcRefreshReplies(m);Chats.editing=null}
 else{const reply=Chats.reply,clientId=crypto.randomUUID();S.msgs.push({id:'local-'+clientId,clientId,local:true,mine:true,text:value,at:new Date().toISOString(),status:'sending',...(reply?{reply:{...reply,deleted:false}}:{})});Native.send('chat.send',{to:S.h,text:value,clientId,...(reply?{replyTo:reply.id}:{})});Chats.reply=null}
 if(text===undefined&&input){input.value='';Chats.drafts[S.h]='';input.focus()}zcThreadEmoji(false);zcPaintContext();zcPaintThread(true)}
function zcThreadGift(to,gift,receipt={}){
 if(!to||(!gift&&!receipt.message))return;
 const target=String(to),rows=Chats.gifts[target]||=[];
 if(receipt.message?.kind==='gift'&&receipt.message.gift){
  const m=zcServerMessage({...receipt.message,mine:true});
  Chats.gifts[target]=ZimiChatOrder.merge(rows,[m],Chats.hidden);
  zcAdvanceSummary(target,m,true);if(S.v==='chats')zcPaintList();
  if(S.v==='thread'&&S.h===target){S.msgs=ZimiChatOrder.merge(S.msgs,[m],Chats.hidden);paint()}
  window.ZimiChatGifts?.accept(target,m,receipt);
  return;
 }
 const identity=receipt.id||receipt.transactionId||receipt.idempotencyKey;
 if(identity&&rows.some(message=>message.giftReceipt===String(identity)))return;
 const m={id:'gift-'+(identity||crypto.randomUUID()),giftReceipt:identity?String(identity):'',kind:'gift',legacyGift:true,mine:true,at:receipt.createdAt||new Date().toISOString(),status:'sent',gift:{giftId:gift.id,name:gift.name,emoji:gift.emoji||'',mediaUrl:gift.mediaUrl||'',...(gift.coverUrl?{coverUrl:gift.coverUrl}:{}),durationMs:gift.durationMs,transferId:receipt.id||receipt.transactionId||'',coins:Number.isSafeInteger(receipt.coins)?receipt.coins:gift.coins,quantity:1}};
 rows.push(m);
 if(S.v==='thread'&&S.h===target){const sequences=S.msgs.filter(row=>Number.isSafeInteger(row.sequence)).map(row=>row.sequence);if(sequences.length)m.orderAfterSequence=Math.max(...sequences);S.msgs=ZimiChatOrder.merge(S.msgs,[m],Chats.hidden);paint()}
 const last=Chats.rows.find(row=>String(row.user.id)===target);if(m.orderAfterSequence===undefined&&last&&(Date.parse(m.at)||0)>=(Date.parse(last.lastAt)||0))m.orderAfterSequence=last.lastSequence??last.lastOrderAfterSequence;
 zcAdvanceSummary(target,m,true);if(S.v==='chats')zcPaintList();
 window.ZimiChatGifts?.accept(target,m,receipt);
}
function zcThreadMenu(open){const menu=document.querySelector('.zc-thread-menu'),button=document.querySelector('.zc-thread-more>button');if(!menu||!button)return;const show=open??menu.hidden;menu.hidden=!show;button.setAttribute('aria-expanded',String(show));if(show)menu.querySelector('button')?.focus()}
function zcThreadEmoji(open){const tray=document.getElementById('zc-emoji');if(!tray)return;const show=open??tray.hidden;tray.hidden=!show;if(show)tray.querySelector('button')?.focus({preventScroll:true})}
function zcThreadInsert(emoji){const input=document.getElementById('ti');if(!input)return;const end=input.selectionEnd??input.value.length,start=input.selectionStart??end;if(input.value.length-(end-start)+emoji.length<=input.maxLength){input.setRangeText(emoji,start,end,'end');zcComposerInput()}input.focus({preventScroll:true})}
/* Preview-only conversation matching the design reference. */
function zcDemoThread(h){const name=first(h?.n||'there'),at=minutes=>new Date(Date.now()-minutes*60000).toISOString();return [
  {id:'demo-m1',mine:true,status:'read',at:at(4),text:`Hey ${name}! Loved your acoustic guitar intro earlier today 🔥`},
  {id:'demo-m2',mine:false,at:at(3),text:'Thank you so much! 😊 Getting ready for the evening live set. Are you joining?'},
  {id:'demo-m3',kind:'gift',mine:true,status:'read',at:at(2),gift:{name:'Super Diamond Crown',emoji:'💎',coins:250}},
  {id:'demo-m4',mine:false,at:at(1),text:'Omg thank you for the crown!! You’re incredible! 💖 Let’s do a quick video call if you’re free!'},
  {id:'demo-m5',kind:'voice',mine:false,at:at(1),durationMs:42000},
  {id:'demo-m6',mine:true,status:'read',at:at(0),text:'Yes! Jumping on in 2 minutes, let me grab my headphones 🎧'}]}
window.ZimiHome.views.thread=zcThread;
/* Live-stream and call gifts play where they were sent and never enter the chat history. */
Native.on('gift.sent',d=>{if(!d.streamId&&!d.callId&&d.scope!=='stream'&&d.scope!=='call')zcThreadGift(d.to,d.giftDetails||window.ZimiCoins?.giftReceipt(d)||Home.gifts.find(x=>x.id===d.gift),d)});
/* A failed send cannot be matched to a request, so it marks the latest unconfirmed message. */
/* Photos from members reach creators blurred; the creator chooses which ones to view, again on every visit. */
function zcPhotoBubble(m){const src=imageSrc(m.imageUrl),img=src?`<img src="${src}" alt="" loading="lazy">`:'',blurred=isHost()&&!m.mine&&!Chats.revealed[m.id],id=domId(m.id);return `<div class="zc-photo-wrap"><button type="button" class="zc-photo ${blurred?'is-blurred':''}" aria-haspopup="dialog" aria-label="${blurred?'Photo hidden. Tap to view':'Open photo'}" aria-description="Swipe ${m.mine?'left':'right'} to reply, or hold for message options" onclick="${blurred?`zcRevealPhoto('${id}')`:`ZimiChatPhoto.open('${id}')`}" ${src?'':'disabled'}>${img}${blurred?`<span>${hi('eye',18)} Tap to view</span>`:m.status==='sending'?'<span>Sending…</span>':`<span class="zc-photo-view-hint" aria-hidden="true">${ci('expand',17)}</span>`}</button>${zcActionable(m)?`<button class="zc-photo-options" aria-label="Photo message options" aria-haspopup="dialog" onclick="zcMessageMenu('${id}')">${ci('more',18)}</button>`:''}</div>`}
function zcRevealPhoto(id){Chats.revealed[id]=true;paint()}
/* Sent messages (with a server ID) can be replied to, edited and deleted; gifts and pending messages cannot. */
function zcActionable(m){return !!m?.id&&!m.local&&!m.deleted&&m.kind!=='gift'&&m.status!=='sending'&&m.status!=='failed'}
function zcCanReply(m){return zcActionable(m)&&!zcThreadBlocked()}
function zcCanEdit(m){return zcCanReply(m)&&m.mine&&!m.automated&&m.kind!=='image'&&m.kind!=='voice'}
function zcQuote(r,h,mine){if(!r)return '';const author=r.mine?'You':first(h.n),what=r.deleted?'Deleted message':r.text?escChat(r.text):r.image?'Photo':r.voice?'Voice message':'Message';return `<div class="zc-reply"><span class="zc-reply-label">${ci('reply',13)}${mine?'You replied':esc(first(h.n))+' replied'}</span><button type="button" class="zc-quote" aria-label="View original message from ${esc(author)}" onclick="event.stopPropagation();zcJump('${domId(r.id)}')"><b>${esc(author)}</b><span>${what}</span></button></div>`}
function zcJump(id){const el=document.getElementById('zc-m-'+id);if(!el){appNotice('The original message is not in the loaded conversation.');return}el.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});el.classList.add('zc-flash');el.querySelector('.bub[tabindex],.zc-photo')?.focus({preventScroll:true});setTimeout(()=>el.classList.remove('zc-flash'),1400)}
const zcFind=id=>S.msgs.find(x=>String(x.id)===String(id));
function zcMessageMenu(id){if(!zcActionable(zcFind(id))||(Chats.menu===id&&document.querySelector('.zc-message-menu')))return;Chats.menu=id;zcPaintMenu();document.querySelector('.zc-message-menu button')?.focus({preventScroll:true})}
function zcCloseMenu(){const id=Chats.menu;Chats.menu='';zcPaintMenu();if(id)document.querySelector(`#zc-m-${CSS.escape(String(id))} :is(.bub[tabindex],.zc-photo,.zc-voice-options)`)?.focus({preventScroll:true})}
function zcPaintMenu(){const root=document.getElementById('zc-menu-root');if(root)root.innerHTML=zcMessageMenuView()}
function zcMessageMenuView(){
 const m=Chats.menu&&zcFind(Chats.menu);if(!zcActionable(m))return '';
 const id=domId(m.id),items=[zcCanReply(m)&&['Reply',`zcStartReply('${id}')`,'reply'],zcCanEdit(m)&&['Edit',`zcStartEdit('${id}')`,'edit'],m.mine&&['Delete for everyone',`zcDeleteMessage('${id}',true)`,'trash','danger'],['Delete for me',`zcDeleteMessage('${id}',false)`,'trash','danger'],!m.mine&&/^[a-f\d]{24}$/i.test(String(m.id))&&['Report message',`zcCloseMenu();window.ZimiReport.open({targetType:'message',targetId:'${id}',userId:'${domId(S.h)}'})`,'info','danger']].filter(Boolean);
 return `<div class="zc-overlay" onclick="if(event.target===this)zcCloseMenu()"><section class="zc-dialog zc-message-menu" role="dialog" aria-modal="true" aria-label="Message options" onkeydown="zcMenuKeys(event)"><span class="zc-menu-handle" aria-hidden="true"></span><p class="zc-menu-preview">${m.kind==='voice'?'Voice message':m.kind==='image'&&!m.text?'Photo':escChat(m.text)}</p>${items.map(([label,action,icon,tone])=>`<button class="${tone||''}" onclick="${action}">${ci(icon,21)}<span>${label}</span></button>`).join('')}<button class="zc-menu-cancel" onclick="zcCloseMenu()">Cancel</button></section></div>`
}
function zcMenuKeys(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();zcCloseMenu();return}if(event.key!=='Tab')return;const buttons=[...event.currentTarget.querySelectorAll('button')],first=buttons[0],last=buttons.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}}
function zcStartReply(id){const m=zcFind(id);Chats.menu='';zcPaintMenu();if(!zcCanReply(m))return;if(window.ZimiChatVoice&&!ZimiChatVoice.canChangeReply())return appNotice('Retry or cancel your voice message before changing the reply.');Chats.contextPeer=S.h;Chats.editing=null;Chats.reply={id:m.id,mine:!!m.mine,text:m.text||'',image:m.kind==='image',voice:m.kind==='voice'};zcThreadAttach(false);zcThreadEmoji(false);zcPaintContext();document.getElementById('ti')?.focus({preventScroll:true})}
function zcStartEdit(id){const m=zcFind(id);Chats.menu='';zcPaintMenu();if(!zcCanEdit(m))return;if(window.ZimiChatVoice?.active())return appNotice('Finish or cancel your voice recording before editing a message.');Chats.reply=null;Chats.editing={id:m.id,text:m.text};zcPaintContext();const input=document.getElementById('ti');if(input){input.value=m.text;input.focus();input.setSelectionRange(input.value.length,input.value.length)}zcUpdateComposer()}
function zcCancelContext(){if(window.ZimiChatVoice&&!ZimiChatVoice.canChangeReply())return appNotice('Retry or cancel your voice message before changing the reply.');const editing=Chats.editing;Chats.reply=null;Chats.editing=null;zcPaintContext();const input=document.getElementById('ti');if(editing&&input){input.value='';Chats.drafts[S.h]=''}zcUpdateComposer();input?.focus()}
function zcPaintContext(){window.ZimiChatVoice?.setReply(Chats.reply);const root=document.getElementById('zc-context');if(root)root.innerHTML=zcContextView(zcThreadPerson())}
function zcClearContext(){Chats.reply=null;Chats.editing=null;zcPaintContext()}
function zcContextView(h){const r=Chats.reply,e=Chats.editing;if(!r&&!e)return '';return `<div class="zc-context" role="status" aria-live="polite"><span class="zc-context-icon" aria-hidden="true">${ci(e?'edit':'reply',20)}</span><div><b>${e?'Edit message':r.mine?'Replying to yourself':'Replying to '+esc(first(h.n))}</b><span>${e?escChat(e.text):r.text?escChat(r.text):r.image?'Photo':r.voice?'Voice message':''}</span></div><button aria-label="${e?'Cancel editing':'Cancel reply'}" onclick="zcCancelContext()">×</button></div>`}
function zcRefreshReplies(original){
 for(const message of S.msgs)if(message.reply&&String(message.reply.id)===String(original.id))message.reply={...message.reply,text:original.deleted?'':original.text||'',image:!original.deleted&&original.kind==='image',voice:!original.deleted&&original.kind==='voice',deleted:!!original.deleted};
 if(String(Chats.reply?.id)===String(original.id)){if(original.deleted)Chats.reply=null;else Object.assign(Chats.reply,{text:original.text||'',image:original.kind==='image',voice:original.kind==='voice'})}
 if(original.deleted&&String(Chats.editing?.id)===String(original.id))Chats.editing=null;
 zcPaintContext()
}
function zcDeleteMessage(id,everyone){const m=zcFind(id);Chats.menu='';zcPaintMenu();if(!zcActionable(m)||!S.h||(everyone&&!m.mine))return;window.ZimiChatVoice?.remove(m.id);Native.send('chat.delete',{to:S.h,id:m.id,everyone});if(everyone){Object.assign(m,{deleted:true,text:'',imageUrl:'',audioUrl:'',durationMs:0,kind:'text',edited:false});zcRefreshReplies(m)}else{Chats.hidden.add(String(id));S.msgs=S.msgs.filter(x=>x!==m);if(String(Chats.reply?.id)===String(id)||String(Chats.editing?.id)===String(id))zcClearContext()}paint()}
/* "+" holds the extras: a photo or an emoji. */
function zcThreadAttach(open){const menu=document.getElementById('zc-attach'),button=document.querySelector('.zc-composer-add');if(!menu||!button)return;const show=open??menu.hidden;menu.hidden=!show;button.setAttribute('aria-expanded',String(show));if(show){zcThreadEmoji(false);menu.querySelector('button:not(:disabled)')?.focus()}}
function zcPickPhoto(){
 zcThreadAttach(false);const input=document.getElementById('zc-photo-input');if(!input)return;
 delete input.zcPhotoIntent;if(S.v!=='thread'||!S.h)return;
 const reason=zcThreadBlocked();if(reason)return appNotice(reason);
 if(Chats.reply&&!zcCanReply(zcFind(Chats.reply.id)))return appNotice('That message is no longer available to reply to.');
 // A native chooser can outlive navigation, a deleted original, or an account
 // change. Bind its intent to this exact input before handing over to the OS.
 const intent=input.zcPhotoIntent={to:S.h,owner:S.user,reply:Chats.reply?{...Chats.reply}:null,replyContext:Chats.reply};
 input.oncancel=()=>{if(input.zcPhotoIntent===intent)delete input.zcPhotoIntent};
 input.value='';input.click()
}
async function zcSendPhoto(input){
 const intent=input.zcPhotoIntent,file=input.files&&input.files[0];delete input.zcPhotoIntent;input.value='';
 if(!file||!intent)return;
 const {to,owner,reply,replyContext}=intent,current=()=>S.v==='thread'&&S.h===to&&S.user===owner;
 const validate=()=>{const reason=zcThreadBlocked();if(reason)throw new Error(reason);if(reply&&!zcCanReply(zcFind(reply.id)))throw new Error('That message is no longer available to reply to.')};
 try{
  if(!current())return;validate();const photo=await obReadPhoto(file);if(!current())return;validate();
  const original=reply&&zcFind(reply.id),quote=original?{...reply,text:original.text||'',image:original.kind==='image',voice:original.kind==='voice',deleted:false}:null;
  const clientId=crypto.randomUUID();Native.send('chat.photo',{to,photo,clientId,...(reply?{replyTo:reply.id}:{})});
  if(current()){S.msgs.push({id:'local-'+clientId,clientId,local:true,mine:true,kind:'image',imageUrl:photo,text:'',at:new Date().toISOString(),status:'sending',...(quote?{reply:quote}:{})});if(Chats.reply===replyContext)Chats.reply=null;zcPaintContext();paint()}
 }catch(error){if(current())appNotice(error.message)}
}
Native.on('chat.photoSent',d=>zcConfirmMessage(d,'image'));
Native.on('chat.voiceSent',d=>{if(d.message){zcAdvanceSummary(d.to,d.message,true);if(S.v==='chats')zcPaintList()}});
/* An edit or a delete for everyone, from either person or another device. */
Native.on('chat.updated',d=>{const u=d.message;if(!u)return;zcAdvanceSummary(d.with,u,!!u.mine,false);if(S.v==='chats')zcPaintList();if(S.v!=='thread'||S.h!==String(d.with))return;S.msgs=ZimiChatOrder.merge(S.msgs,[zcServerMessage(u)],Chats.hidden);zcRefreshReplies(zcFind(u.id)||u);if(u.deleted&&String(Chats.menu)===String(u.id)){Chats.menu='';zcPaintMenu()}paint()});
Native.on('chat.removed',d=>{Chats.hidden.add(String(d.id));const before=S.msgs.length;S.msgs=S.msgs.filter(x=>String(x.id)!==String(d.id));for(const row of Chats.rows)if(String(row.lastId)===String(d.id)){const previous=S.v==='thread'&&String(S.h)===String(row.user.id)?[...S.msgs].filter(m=>!m.local&&!Chats.hidden.has(String(m.id))).sort(ZimiChatOrder.compare).at(-1):null;zcCopySummary(row,{});if(previous)zcAdvanceSummary(row.user.id,previous,!!previous.mine,false)}if(S.v==='chats')zcPaintList();if(String(Chats.reply?.id)===String(d.id)||String(Chats.editing?.id)===String(d.id))zcClearContext();if(String(Chats.menu)===String(d.id)){Chats.menu='';zcPaintMenu()}if(S.msgs.length!==before)paint()});
Native.on('chat.typing',zcReceivePeerTyping);
Native.on('chat.read',d=>{
 if(DEMO)return;
 if(!Array.isArray(d.messageIds)){if(String(d.with)===String(S.h))zcReconcileThread();return}
 const ids=new Set(d.messageIds.map(String));for(const id of ids)zcRememberSeen(id,d.readAt);
 const row=Chats.rows.find(item=>String(item.user.id)===String(d.with));
 if(row?.lastMine&&ids.has(String(row.lastId))&&row.lastStatus!=='read'){row.lastStatus='read';if(S.v==='chats')zcPaintList()}
 if(S.v!=='thread'||String(d.with)!==String(S.h))return;
 let changed=false;for(const message of S.msgs)if(message.mine&&!message.local&&ids.has(String(message.id))){
  const readAt=zcReadMoment(message.readAt,zcSeenIds.get(String(message.id)));if(message.status==='read'&&message.readAt===readAt)continue;
  message.status='read';message.readAt=readAt;changed=true;const tick=document.querySelector(`#zc-m-${domId(message.id)} .zc-tick`);
  if(tick){tick.classList.add('read');tick.setAttribute('aria-label','Read');tick.innerHTML=ci('checks',16)}
 }
 if(changed)zcPaintSeen();
});
/* The server hid a phone number or abusive word: show the sender exactly what was delivered. */
Native.on('chat.sent',d=>{const changed=d.text!==d.sent;if(d.inCall){const m=changed&&[...S.rmsgs].reverse().find(x=>x[0]==='me'&&x[2]===d.sent);if(m){m[2]=d.text;paintFeed()}}else zcConfirmMessage(d,'text');if(changed)appNotice('Phone numbers and abusive words are hidden in chat.')});
Native.on('operation.error',d=>{if(S.v!=='thread'||(d.to&&String(d.to)!==S.h)||!['chat.photo','chat.send'].includes(d.action))return;const m=d.clientId?S.msgs.find(x=>x.local&&x.clientId===d.clientId):[...S.msgs].reverse().find(x=>x.local&&(x.status==='sending'||x.status==='sent')&&(d.action==='chat.photo'?x.kind==='image':x.kind!=='image'&&x.kind!=='voice'));if(m){m.status='failed';paint()}});
/* Swipe own messages left and incoming messages right; vertical intent remains native scrolling.
   Event delegation survives history redraws without attaching one listener per message. */
let zcGesture=null,zcSuppressedClick=null;
function zcEndGesture(event,commit=false){
 const gesture=zcGesture;if(!gesture||(event&&event.pointerId!==gesture.pointerId))return;
 zcGesture=null;clearTimeout(gesture.timer);
 const {stack}=gesture;
 stack.classList.remove('zc-swiping','zc-swipe-ready');stack.style.removeProperty('--reply-shift');stack.style.removeProperty('--reply-progress');
 if(stack.hasPointerCapture?.(gesture.pointerId))stack.releasePointerCapture(gesture.pointerId);
 if(gesture.moved||gesture.held)zcSuppressedClick={stack,held:gesture.held,until:Date.now()+800};
 if(commit&&gesture.moved&&gesture.armed&&!gesture.held&&stack.isConnected&&S.v==='thread'&&S.h===gesture.peer)zcStartReply(gesture.id)
}
document.addEventListener('pointerdown',event=>{
 // A new press is deliberate; suppression belongs only to the previous release.
 zcSuppressedClick=null;
 if(zcGesture){zcEndGesture();return}
 if(S.v!=='thread'||event.button!==0||event.isPrimary===false||event.target.closest?.('a,input,textarea,.zc-meta:not(.zc-inline-meta)'))return;
 const stack=event.target.closest?.('.zc-msg-stack[data-message-id]');if(!stack)return;
 const id=stack.dataset.messageId,message=zcFind(id);if(!zcActionable(message))return;
 const direction=message.mine?-1:1;
 // Measure travel toward the reply direction so touches near either edge stay reachable.
 const room=direction<0?event.clientX-8:document.documentElement.clientWidth-event.clientX-8;
 const distance=Math.min(64,Math.max(16,room*.65));
 const gesture={stack,id,peer:S.h,pointerId:event.pointerId,x:event.clientX,y:event.clientY,direction,distance,moved:false,held:false,armed:false,feedback:false,timer:null};
 zcGesture=gesture;
 gesture.timer=setTimeout(()=>{if(zcGesture!==gesture||!stack.isConnected||gesture.peer!==S.h)return;gesture.held=true;zcMessageMenu(id);obHaptic('light')},450)
},{passive:true});
document.addEventListener('pointermove',event=>{
 const gesture=zcGesture;if(!gesture||gesture.pointerId!==event.pointerId||gesture.held)return;
 const dx=(event.clientX-gesture.x)*gesture.direction,dy=Math.abs(event.clientY-gesture.y);
 if(!gesture.moved){
  if((dy>10&&dy>=Math.abs(dx))||dx< -10){gesture.moved=true;zcEndGesture(event);return}
  if(dx<=10||dx<dy*1.35)return;
  clearTimeout(gesture.timer);
  gesture.moved=true;
  if(!zcCanReply(zcFind(gesture.id))){zcEndGesture(event);return}
  gesture.stack.classList.add('zc-swiping');gesture.stack.setPointerCapture?.(event.pointerId)
 }
 if(dy>48&&dy>dx){zcEndGesture(event);return}
 gesture.armed=dx>=gesture.distance;gesture.stack.classList.toggle('zc-swipe-ready',gesture.armed);
 if(gesture.armed&&!gesture.feedback){gesture.feedback=true;obHaptic('light')}
 gesture.stack.style.setProperty('--reply-shift',gesture.direction*Math.max(0,Math.min(72,dx*.75))+'px');
 gesture.stack.style.setProperty('--reply-progress',Math.max(0,Math.min(1,dx/gesture.distance)));
 if(event.cancelable)event.preventDefault()
},{passive:false});
document.addEventListener('pointerup',event=>zcEndGesture(event,true));
document.addEventListener('pointercancel',event=>zcEndGesture(event));
// Touch begins with implicit capture on the bubble. Moving capture to its stack
// emits a loss event for that child; only a loss from our own capture cancels.
document.addEventListener('lostpointercapture',event=>{if(event.target===zcGesture?.stack)zcEndGesture(event)});
document.addEventListener('click',event=>{
 // Opening the hold menu can retarget Android's release click to the overlay.
 // Consume that click too, otherwise the menu immediately closes or selects an item.
 if(zcSuppressedClick&&Date.now()<zcSuppressedClick.until&&event.detail>0&&(zcSuppressedClick.held||zcSuppressedClick.stack.contains(event.target))){event.preventDefault();event.stopImmediatePropagation();zcSuppressedClick=null}
},true);
document.addEventListener('contextmenu',event=>{const stack=event.target.closest?.('.zc-msg-stack[data-message-id]');if(S.v==='thread'&&stack){event.preventDefault();if(zcGesture?.stack===stack)zcGesture.held=true;zcMessageMenu(stack.dataset.messageId)}});
document.addEventListener('aurora:navigate',()=>{zcStopReads();zcStopSeenClock();zcRefreshSeenClock();zcNewMessages=0;zcScheduleRead();Chats.playing='';zcEndGesture();if(S.v!=='thread'||String(S.h)!==zcTypingOut.peer)zcTypingStop();if(S.v!=='thread'||String(S.h)!==String(Chats.typingPeer))zcClearPeerTyping('',false);if(S.v!=='thread'){zcClearContext();Chats.menu='';Chats.contextPeer=null}});
document.addEventListener('click',event=>{if(S.v!=='thread')return;if(!event.target.closest?.('.zc-thread-more'))zcThreadMenu(false);if(!event.target.closest?.('.zc-composer-add,#zc-attach'))zcThreadAttach(false);if(!event.target.closest?.('.zc-composer-add,#zc-attach,#zc-emoji'))zcThreadEmoji(false)});
document.addEventListener('keydown',event=>{if(event.key!=='Escape'||S.v!=='thread')return;const menu=document.querySelector('.zc-thread-menu');if(menu&&!menu.hidden){zcThreadMenu(false);document.querySelector('.zc-thread-more>button')?.focus()}else{const emojiFocused=document.getElementById('zc-emoji')?.contains(document.activeElement);zcThreadEmoji(false);if(emojiFocused)document.getElementById('ti')?.focus({preventScroll:true})}});
if(DEMO){
  const people=[{id:'ishaan',name:'Ishita Rao',photo:2,verified:true,online:true},{id:'aanya',name:'Ananya Iyer',photo:0,verified:true,online:true},{id:'meher',name:'Meher Kaur',photo:1,verified:true,online:false},{id:'demo-rewards',name:'BinzoLive Rewards & Bot',bot:true},{id:'kabir',name:'Kavya Malhotra',photo:4,online:true},{id:'demo-tara',name:'Tara Bhatt',photo:5,verified:true,online:false}];
  const previews=["Just finished my ghazal set. Chai and one more song soon?",'Sent you a gift: 💎 Super Diamond Crown','Thanks for the awesome session tonight! Loved it.','Bonus claimed: +200 free coins credited to your wallet','Free for a quick call this evening?','Audio message (0:42)'];
  const times=['2m ago','14m ago','1h ago','3h ago','Yesterday','Jul 24'];
  Chats.rows=people.map((p,i)=>{const user={...p,role:p.bot?'sender':'host',category:i===0?'Music':i===4?'Gaming':'Talk',avatarUrl:p.bot?'':PREVIEW_HOSTS[p.photo],availableForCall:!!p.online};knowHost(user);return {id:'demo-chat-'+i,user,bot:p.bot,last:previews[i],lastKind:['call','gift','text','system','text','voice'][i],lastMine:i===2||i===4,lastStatus:i===2?'read':'sent',lastAt:new Date(Date.now()-[2,14,60,180,1440,10080][i]*60000).toISOString(),displayTime:times[i],unread:[2,1,0,1,0,0][i],hasCalls:i===0||i===2}});
  Chats.total=Chats.rows.length;Chats.unreadConversations=3;CH.splice(0,CH.length,...Chats.rows.map(c=>[c.user.id,c.last,c.displayTime,c.unread]));
}

Native.on('realtime.status',d=>{if(d.connected)zcReconcileThread();else{zcStopReads();zcTypingStop(false);zcClearPeerTyping()}});
Native.on('app.background',()=>{zcSeenForeground=false;zcStopSeenClock();zcStopReads();zcTypingStop();zcClearPeerTyping()});
Native.on('app.foreground',()=>{zcSeenForeground=true;zcRefreshSeenClock();zcReconcileThread()});
document.addEventListener('visibilitychange',()=>{zcRefreshSeenClock();if(document.hidden){zcStopReads();zcTypingStop();zcClearPeerTyping()}else zcScheduleRead()});
window.addEventListener('pagehide',()=>{zcStopSeenClock();zcStopReads();zcTypingStop()});
document.addEventListener('click',()=>zcScheduleRead());
