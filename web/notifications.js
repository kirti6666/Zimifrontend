/* The inbox queries the server before paging. Read state changes only after an
   acknowledgment; personal and announcement audiences come from the API. */
const ZNotices={q:'',category:'all',status:'all',audience:'all',period:'all',sort:'newest',page:1,limit:20,total:0,totalCount:0,hasMore:false,paginationStopped:false,seen:new Set(),legacyCategory:false,loaded:false,sequence:0,requestId:0,selected:new Set(),pending:null,lastMutation:null,mutationError:'',message:'',timer:null,focus:null,detail:null,accountId:'',changed:false,filtersOpen:false,selecting:false,pendingTarget:null,postTarget:null,rowAction:null,actionSequence:Date.now(),actionError:null};
function znAccepts(data){return data.requestId==null||data.requestId===ZNotices.requestId}
function znBusy(){return !DEMO&&contentPending('notifications')}
ZimiPullRefresh.register('notifications',{refresh:()=>znLoad(),busy:()=>znBusy()||ZNotices.pending});
function znFiltered(){return !!(ZNotices.category!=='all'||ZNotices.q.trim()||ZNotices.status!=='all'||ZNotices.audience!=='all'||ZNotices.period!=='all')}
function znCategory(item){return ['payment.completed','payment.failed','withdrawal.completed','withdrawal.rejected'].includes(item.event)?'payments':item.category||'all'}
function znBounds(){
  if(ZNotices.period==='all')return {};
  const today=new Date();today.setHours(0,0,0,0);
  const yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
  if(ZNotices.period==='yesterday')return {since:yesterday.toISOString(),before:today.toISOString()};
  if(ZNotices.period==='earlier')return {before:yesterday.toISOString()};
  if(ZNotices.period==='week')today.setDate(today.getDate()-6);
  if(ZNotices.period==='month')today.setDate(today.getDate()-29);
  return {since:today.toISOString()};
}
function znLoad(more=false,keepMessage=false){
  if(more&&(znBusy()||ZNotices.pending))return;
  clearTimeout(ZNotices.timer);ZNotices.timer=null;
  const page=more?ZNotices.page+1:1;
  if(!more){ZNotices.selected.clear();ZNotices.changed=false;if(!keepMessage)ZNotices.message=''}
  const query={q:ZNotices.q.trim(),category:ZNotices.category,status:ZNotices.status,audience:ZNotices.audience,sort:ZNotices.sort,page,limit:ZNotices.limit,requestId:++ZNotices.sequence};
  const bounds=znBounds();Object.assign(query,bounds);
  ZNotices.requestId=query.requestId;Home.notifyLoading=!DEMO;
  contentStart('notifications',{page});
  if(DEMO){
    const all=ZNotices.demo||[],items=all.filter(item=>(query.category==='all'||znCategory(item)===query.category)&&(query.status==='all'||item.read===(query.status==='read'))&&(query.audience==='all'||item.audience===query.audience)&&(!bounds.since||Date.parse(item.createdAt)>=Date.parse(bounds.since))&&(!bounds.before||Date.parse(item.createdAt)<Date.parse(bounds.before))&&(`${item.title} ${item.body}`).toLowerCase().includes(query.q.toLowerCase())).sort((a,b)=>(Date.parse(b.createdAt)-Date.parse(a.createdAt))*(query.sort==='oldest'?-1:1));
    Object.assign(ContentLoading.notifications,{loading:false,error:''});
    znReceive({...query,filterCategory:query.category,items:items.slice((page-1)*query.limit,page*query.limit),total:items.length,totalCount:all.length,unreadCount:all.filter(item=>!item.read).length});return;
  }
  if(S.v==='notifications')r();Native.send('notifications.load',query);
}
function znOpen(){go('notifications');znLoad()}
function znPreferences(){if(!DEMO&&!ZProfile.data)zpLoad();zpOpen('notifications')}
function znToggleFilters(){ZNotices.filtersOpen=!ZNotices.filtersOpen;r();(ZNotices.filtersOpen?document.getElementById('zn-search'):document.querySelector('.zn-header .zn-filter-toggle'))?.focus({preventScroll:true})}
function znToggleSelecting(){if(ZNotices.pending)return;ZNotices.selecting=!ZNotices.selecting;ZNotices.selected.clear();r()}
function znRelative(item){const date=new Date(item.createdAt),age=Math.max(0,Date.now()-date.getTime());if(!Number.isFinite(age))return '';if(age<60000)return 'Now';if(age<3600000)return Math.floor(age/60000)+'m';if(age<86400000)return Math.floor(age/3600000)+'h';if(age<604800000)return Math.floor(age/86400000)+'d';return date.toLocaleDateString('en-IN',{day:'numeric',month:'short'})}
function znFilter(key,value){
  const values={category:['all','gifts','calls','follows','payments'],status:['all','unread','read'],audience:['all','personal','announcements'],period:['all','today','yesterday','earlier','week','month'],sort:['newest','oldest']};
  if(!values[key]?.includes(value)||ZNotices.pending)return;
  ZNotices[key]=value;ZNotices.message='';znLoad();
}
function znSearch(value){
  ZNotices.q=value.slice(0,100);ZNotices.selected.clear();ZNotices.message='';
  clearTimeout(ZNotices.timer);
  // Retire the previous response immediately, including during the debounce.
  ZNotices.requestId=++ZNotices.sequence;
  contentStart('notifications',{page:1});
  znPaintResults();
  ZNotices.timer=setTimeout(()=>znLoad(),250);
}
function znResetFilters(){Object.assign(ZNotices,{q:'',category:'all',status:'all',audience:'all',period:'all',sort:'newest',message:''});znLoad()}
function znVisible(item){
  if(!item||item.category==='messages'||item.event==='message.new')return false;
  const owner=ZNotices.accountId||S.user?.id||'';
  return !item.recipientId||!!owner&&item.recipientId===owner;
}
function znReceive(data){
  if(!znAccepts(data))return;
  Home.notifyLoading=false;
  const received=Array.isArray(data.items)?data.items:[],visible=received.filter(znVisible),hidden=received.filter(item=>!znVisible(item)),page=data.page||1;
  const legacyCategory=ZNotices.category!=='all'&&data.filterCategory!==ZNotices.category;
  const items=legacyCategory?visible.filter(item=>znCategory(item)===ZNotices.category):visible;
  const hiddenUnread=hidden.filter(item=>item?.read!==true).length;
  // A later page that brings no notification this query has not already
  // received ends automatic paging, even if an older server reports more.
  if(page===1)ZNotices.seen=new Set();
  const fresh=received.filter(item=>item?.id&&!ZNotices.seen.has(item.id));
  for(const item of fresh)ZNotices.seen.add(item.id);
  const paginationStopped=page>1&&(ZNotices.paginationStopped||!fresh.length);
  const byId=new Map((page>1?Home.notifications:[]).map(item=>[item.id,item]));
  for(const item of items)if(item?.id)byId.set(item.id,item);
  Home.notifications=[...byId.values()];Home.unreadCount=Math.max(0,(Number(data.unreadCount)||0)-hiddenUnread);
  const hasMore=!paginationStopped&&(typeof data.hasMore==='boolean'?data.hasMore:received.length>0&&(legacyCategory?page*(data.limit||ZNotices.limit):Home.notifications.length)<Number(data.total||0));
  Object.assign(ZNotices,{page,legacyCategory,hasMore,paginationStopped,total:legacyCategory?Home.notifications.length:Math.max(items.length,(Number(data.total??received.length)||0)-hidden.length),totalCount:Math.max(items.length,(Number(data.totalCount??data.total??received.length)||0)-hidden.length),loaded:true});
  Object.assign(ContentLoading.notifications,{loading:false,error:'',page});
  if(['notifications','home','explore','chats','profile','settings'].includes(S.v))r();
}
function znSelection(id,checked){
  if(ZNotices.pending)return;
  if(checked&&ZNotices.selected.size>=100){appNotice('Select up to 100 notifications at a time.');r();return}
  if(checked)ZNotices.selected.add(id);else ZNotices.selected.delete(id);
  r();
}
function znClearSelection(){ZNotices.selected.clear();r()}
function znSelectLoaded(){const items=Home.notifications.slice(0,100);const selected=items.length&&items.every(item=>ZNotices.selected.has(item.id));ZNotices.selected.clear();if(!selected)items.forEach(item=>ZNotices.selected.add(item.id));r()}
function znUpdate(read,ids,all=false){
  if(ZNotices.pending||(!all&&!ids?.length))return;
  const action=all?'notifications.readAll':read?'notifications.read':'notifications.unread';
  const request={requestId:++ZNotices.sequence,...(all?{}:{ids:[...new Set(ids)].slice(0,100)})};
  ZNotices.pending={action,request,read,all};ZNotices.lastMutation=ZNotices.pending;ZNotices.mutationError='';ZNotices.message='';
  if(DEMO){
    for(const item of ZNotices.demo)if(all||request.ids.includes(item.id))item.read=read;
    znSaved({...request,all,read,unreadCount:ZNotices.demo.filter(item=>!item.read).length,totalCount:ZNotices.demo.length});return;
  }
  r();znPaintDetailStatus();Native.send(action,request);
}
function znRetryUpdate(){const previous=ZNotices.lastMutation;if(previous)znUpdate(previous.read,previous.request.ids,previous.all)}
function znSaved(data){
  const pending=ZNotices.pending;if(!pending||pending.request.requestId!==data.requestId)return;
  Home.unreadCount=Math.max(0,Number(data.unreadCount)||0);ZNotices.totalCount=Math.max(0,Number(data.totalCount)||0);
  if(ZNotices.detail&&(pending.all||pending.request.ids?.includes(ZNotices.detail.id)))ZNotices.detail.read=pending.read;
  ZNotices.message=pending.all?'All notifications marked as read.':`Notification${pending.request.ids.length===1?'':'s'} marked as ${pending.read?'read':'unread'}.`;
  ZNotices.pending=null;ZNotices.lastMutation=null;ZNotices.mutationError='';ZNotices.selected.clear();znPaintDetailStatus();znLoad(false,true);
}
function znError(data){
  if(!ZNotices.pending||ZNotices.pending.request.requestId!==data.requestId)return;
  ZNotices.pending=null;ZNotices.mutationError=data.message||'Your update could not be saved. Please try again.';
  if(S.v==='notifications')r();znPaintDetailStatus();
}
function znAudience(item){return item.audience==='announcements'?'Announcements':'For you'}
function znDate(item){const date=new Date(item.createdAt);return Number.isNaN(date.getTime())?'Date unavailable':date.toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})}
function znHeader(){return `<header class="zh-subheader zn-header zn-reference-header">${backButton("go('home')",{label:'Back to home'})}<h1>Notifications</h1></header>`}
function znArtwork(value){if(typeof value!=='string'||!/^https:\/\/[^\s"'<>\\]+$/.test(value))return '';try{const url=new URL(value);return url.username||url.password?'':value}catch{return ''}}
/* Reference rows read as sentences: the known person events use its wording, and
   the stop is visual (.zn-stop) so the heading text stays the server's words. */
function znCallKind(item){const kind=item.actions?.callKind||(/\bvoice\b/i.test(item.title||'')?'audio':/\bvideo\b/i.test(item.title||'')?'video':'');return kind==='audio'?'voice ':kind==='video'?'video ':''}
function znActivity(item){
  const person=znPerson(item),actor=item.actor?.id===person?item.actor:null,name=actor?.name||'',title=String(item.title||'');
  const category=znCategory(item),gift=category==='gifts'?item.gift:null,who=`<strong>${esc(name)}</strong>`;
  let heading=name&&title.toLocaleLowerCase().startsWith(name.toLocaleLowerCase())?`<strong>${esc(title.slice(0,name.length))}</strong>${esc(title.slice(name.length))}`:name?`${who} · ${esc(title)}`:esc(title);
  if(name&&gift)heading=`${who} sent you ${esc(gift.name)}${gift.quantity>1?' ×'+n(gift.quantity):''} · ${n(gift.coins)} coins`;
  else if(name&&item.event==='profile.followed')heading=`${who} started following you`;
  else if(name&&item.event==='call.missed')heading=`${who} tried to ${znCallKind(item)}call you`;
  else if(name&&item.event==='call.incoming')heading=`${who} ${znCallKind(item)}called you`;
  const icon={gifts:'gift',calls:'vid',follows:'user',payments:'wallet-fill',likes:'heart',comments:'chat',appUpdates:'update-fill',earningsAlerts:'trophy'}[category]||'bell-fill';
  const avatar=znArtwork(actor?.avatarUrl),fallback=person?hi('person-fill',44):hi(icon,20);
  return {heading,stop:!/[.!?…]$/.test(heading.trim()),person,showBody:!name||(category==='gifts'&&!gift),avatar:`<span class="zn-avatar ${person?'zn-person-avatar':'zn-system-avatar'}" aria-hidden="true">${avatar?`<img src="${esc(avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span hidden>${fallback}</span>`:fallback}</span>`};
}
function znCallBusy(){return !!S.bgCall||!!Home.preparingCall||!!S.answering||!!S.connecting||!!S.inc||znTargetBusy()}
function znActionKind(item){
  const id=znPerson(item);if(!id||!znVisible(item))return '';
  if(item.event==='profile.followed'&&item.actions?.followBack===true&&S.following[id]!==true)return 'follow';
  if(znCategory(item)==='calls'&&['call.incoming','call.missed'].includes(item.event)&&item.actions?.callBack===true&&['audio','video'].includes(item.actions.callKind))return 'call';
  return '';
}
function znRowAction(item){
  const kind=znActionKind(item);if(!kind)return '';
  const pending=ZNotices.rowAction?.noticeId===item.id,label=kind==='follow'?'Follow back':'Call back';
  const disabled=ZNotices.pending||ZNotices.rowAction||window.ZimiOffline?.isOffline()||kind==='call'&&znCallBusy();
  return `<button type="button" class="zn-row-action ${kind==='follow'?'zn-follow-back':''}" aria-label="${label}${item.actor?.name?' '+esc(item.actor.name):''}" ${disabled?'disabled':''} ${pending?'aria-busy="true"':''} onclick="znAction(this.closest('[data-notification-id]').dataset.notificationId)"><span>${pending?'Please wait…':label}</span></button>`;
}
function znAction(id){
  const item=Home.notifications.find(entry=>entry.id===id),kind=item&&znActionKind(item);
  if(!kind||ZNotices.rowAction||ZNotices.pending||window.ZimiOffline?.isOffline())return;
  if(kind==='call'&&znCallBusy())return appNotice('Finish your current call first.');
  const action={noticeId:id,id:znPerson(item),kind,requestId:++ZNotices.actionSequence,owner:S.user?.id,host:isApprovedHost(),callKind:item.actions.callKind};
  ZNotices.rowAction=action;ZNotices.actionError=null;r();
  if(kind==='follow'){
    if(DEMO)znActionFollow({id:action.id,on:true,requestId:action.requestId});
    else Native.send('follow.set',{id:action.id,on:true,requestId:action.requestId});
  }else if(DEMO){ZNotices.rowAction=null;znOpenPerson(action.id);}
  else Native.send('profile.load',{id:action.id,requestId:action.requestId});
}
function znActionMatches(data,kind){const pending=ZNotices.rowAction;return pending?.kind===kind&&pending.owner===S.user?.id&&pending.id===data.id&&pending.requestId===data.requestId?pending:null}
function znActionFailed(message){const pending=ZNotices.rowAction;if(!pending)return;ZNotices.actionError={id:pending.noticeId,message:message||'Please try again.'};ZNotices.rowAction=null;if(S.v==='notifications')r()}
function znActionFollow(data){
  const pending=znActionMatches(data,'follow');if(!pending)return;
  if(data.on!==true)return znActionFailed('This person could not be followed. Please try again.');
  ZNotices.rowAction=null;ZNotices.actionError=null;S.following[data.id]=true;
  for(const item of Home.notifications)if(znPerson(item)===data.id&&item.actions)delete item.actions.followBack;
  if(S.v==='notifications')r();
}
function znActionProfile(data){
  const pending=znActionMatches(data,'call');if(!pending||S.v!=='notifications')return;
  const profile=data.profile;
  if(!profile||profile.id!==pending.id||pending.host!==isApprovedHost()||znCallBusy())return znActionFailed('This call is no longer available.');
  const hostToMember=pending.host&&profile.serverRole==='user'&&profile.availableForCall===true;
  const memberToHost=!isHostWallet()&&profile.serverRole==='host'&&profile.verified===true&&profile.availableForCall===true;
  if(!hostToMember&&!memberToHost)return znActionFailed('This person is not available for a call right now.');
  ZNotices.rowAction=null;ZNotices.actionError=null;
  if(hostToMember)hostCallMember(profile.id,pending.callKind==='audio',profile);
  else{zuRemember(profile);homeCall(profile.id,pending.callKind==='audio')}
}
Native.on('follow.saved',znActionFollow);
Native.on('follow.error',data=>{if(znActionMatches(data,'follow'))znActionFailed(data.message)});
Native.on('data.publicProfile',znActionProfile);
Native.on('data.loading',data=>{if(data.resource==='publicProfile'&&data.error&&znActionMatches(data,'call'))znActionFailed(data.error)});
function znRow(item){
  const id=esc(item.id),disabled=ZNotices.pending?'disabled':'',selected=ZNotices.selected.has(item.id);
  const activity=znActivity(item),gift=znCategory(item)==='gifts'?item.gift:null,cover=znArtwork(gift?.coverUrl);
  const giftFallback=gift?.emoji&&/\p{Extended_Pictographic}/u.test(gift.emoji)?esc(gift.emoji):hi('gift',24);
  const giftArt=gift?`<span class="zn-gift-art" aria-label="${esc(gift.name)}${gift.quantity>1?' × '+gift.quantity:''}">${cover?`<img src="${esc(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span hidden>${giftFallback}</span>`:giftFallback}</span>`:'';
  return `<article class="zh-notification ${item.read?'':'unread'} ${selected?'zn-selected':''}" data-notification-id="${id}">
    ${ZNotices.selecting?`<label class="zn-checkbox"><input type="checkbox" aria-label="Select notification: ${esc(item.title)}" ${selected?'checked':''} ${disabled} onchange="znSelection(this.closest('[data-notification-id]').dataset.notificationId,this.checked)"></label>`:''}
    <button class="zn-notice-main" onclick="znOpenNotice(this.closest('[data-notification-id]').dataset.notificationId)" aria-label="${znPerson(item)?'Open profile':'Open notification'}: ${esc(item.title)}">
      ${activity.avatar}<span class="zn-notice-content"><span class="zn-notice-copy"><h3${activity.stop?' class="zn-stop"':''}>${activity.heading}</h3>${activity.showBody&&item.body?` <p>${esc(item.body)}</p>`:''} <span class="zn-notice-meta"><time datetime="${esc(item.createdAt||'')}" title="${esc(znDate(item))}">${esc(znRelative(item))}</time></span></span></span>${giftArt}
    </button>${znRowAction(item)}${ZNotices.actionError?.id===item.id?`<p class="zn-row-error" role="alert">${esc(ZNotices.actionError.message)}</p>`:''}</article>`;
}
/* The reference keeps exactly three activity labels; everything before yesterday is Last Week. */
function znGroup(item){const timestamp=Date.parse(item.createdAt),today=new Date();today.setHours(0,0,0,0);const yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);if(timestamp>=today.getTime())return 'Today';if(timestamp>=yesterday.getTime())return 'Yesterday';return 'Last Week'}
function znGroupedRows(){const groups=new Map(),order=['Today','Yesterday','Last Week'];for(const item of Home.notifications){const key=znGroup(item);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item)}if(ZNotices.sort==='oldest')order.reverse();return order.filter(key=>groups.has(key)).map(key=>`<section class="zn-activity-group" aria-label="${key}"><h2>${key}</h2>${groups.get(key).map(znRow).join('')}</section>`).join('')}
function znResults(){
  const state=ContentLoading.notifications,loading=znBusy(),more=state.page>1;
  if(loading&&!more)return contentSkeleton('rows','Loading notifications',4);
  if(state.error&&!more)return `<div class="zn-empty zn-load-error" role="alert"><span class="zn-empty-icon">${hi('bell',30)}</span><h3>Unable to load your updates</h3><p>${esc(state.error)}</p><button class="zn-primary" onclick="znLoad()">Retry</button></div>`;
  let list=znGroupedRows();
  if(!list&&!loading)list=`<div class="zn-empty"><span class="zn-empty-icon">${hi(znFiltered()?'srch':'checks',32)}</span><h3>${ZNotices.hasMore?'No matching updates loaded yet':znFiltered()?'No matching notifications':"You're all caught up"}</h3><p>${ZNotices.hasMore?'Earlier updates load as you scroll.':znFiltered()?'Try another search or adjust your filters to find an update.':'New personal updates and community announcements will appear here.'}</p>${znFiltered()&&!ZNotices.hasMore?'<button class="zn-primary" onclick="znResetFilters()">Reset filters</button>':''}</div>`;
  if(loading&&more)list+=contentSkeleton('rows','Loading more notifications',2);
  else if(state.error&&more)list+=`<div class="zn-inline-error" role="alert"><p>${esc(state.error)}</p><button onclick="znLoad(true)">Retry loading more</button></div>`;
  else if(ZNotices.hasMore)list+='<div id="zn-next" class="zn-next" aria-hidden="true"></div>';
  return list;
}
function znPaintResults(){const results=document.getElementById('zn-results');if(results)results.innerHTML=znResults();const bulk=document.getElementById('zn-bulk');if(bulk)bulk.innerHTML=znBulk();ZnInfinite.attach()}
function znBulk(){if(!ZNotices.selected.size)return '';const disabled=ZNotices.pending?'disabled':'';return `<div class="zn-selection" role="group" aria-label="Selected notifications"><strong>${ZNotices.selected.size} selected</strong><button onclick="znUpdate(true,[...ZNotices.selected])" ${disabled}>Mark selected read</button><button onclick="znUpdate(false,[...ZNotices.selected])" ${disabled}>Mark selected unread</button><button class="zn-selection-clear" aria-label="Clear selection" title="Clear selection" onclick="znClearSelection()" ${disabled}>${hi('close',18)}</button></div>`}
function znCaptureFocus(){const active=document.activeElement;if(!active?.closest('.zn-page'))return;ZNotices.focus={id:active.id,aria:active.getAttribute('aria-label'),start:active.selectionStart,end:active.selectionEnd}}
function znAfterRender(){
  const focus=ZNotices.focus;ZNotices.focus=null;if(S.v!=='notifications'||!focus)return;
  const node=focus.id?document.getElementById(focus.id):[...document.querySelectorAll('.zn-page [aria-label]')].find(el=>el.getAttribute('aria-label')===focus.aria);
  if(node&&!node.disabled){node.focus({preventScroll:true});if(node.setSelectionRange&&focus.start!=null)node.setSelectionRange(focus.start,focus.end)}
}
function znView(){
  znCaptureFocus();
  const disabled=ZNotices.pending?'disabled':'',busy=znBusy(),known=ZNotices.loaded;
  return `<section class="zn-page zn-reference" aria-label="Notification inbox">
    <div class="zn-categories" role="group" aria-label="Notification categories">${[['all','All'],['gifts','Gifts'],['calls','Calls'],['follows','Followers'],['payments','Payments']].map(([key,label])=>`<button id="zn-category-${key}" aria-pressed="${ZNotices.category===key}" class="${ZNotices.category===key?'on':''}" onclick="znFilter('category','${key}')" ${disabled}><span>${label}</span></button>`).join('')}</div>
    <div class="zn-controls" id="zn-filters" ${ZNotices.filtersOpen?'':'hidden'}>
      <div class="zn-search">${hi('srch',18)}<input id="zn-search" aria-label="Search notifications" maxlength="100" placeholder="Search notifications" value="${esc(ZNotices.q)}" oninput="znSearch(this.value)" ${disabled}></div>
      <div class="zn-filter-label">Date</div><div class="zn-period-tabs" role="group" aria-label="Notification dates">${[['all','All'],['today','Today'],['yesterday','Yesterday'],['earlier','Earlier']].map(([key,label])=>`<button aria-pressed="${ZNotices.period===key}" class="${ZNotices.period===key?'on':''}" onclick="znFilter('period','${key}')" ${disabled}>${label}</button>`).join('')}</div>
      <div class="zn-filter-label">Read status</div><div class="zn-status" role="group" aria-label="Notification status">${[['all','All'],['unread','Unread'],['read','Read']].map(([key,label])=>`<button aria-pressed="${ZNotices.status===key}" class="${ZNotices.status===key?'on':''}" onclick="znFilter('status','${key}')" ${disabled}>${label}</button>`).join('')}</div>
      <div class="zn-filter-label">Updates</div><div class="zn-audience" role="group" aria-label="Notification audience">${[['all','All updates'],['personal','For you'],['announcements','Announcements']].map(([key,label])=>`<button aria-pressed="${ZNotices.audience===key}" class="${ZNotices.audience===key?'on':''}" onclick="znFilter('audience','${key}')" ${disabled}>${label}</button>`).join('')}</div>
      <div class="zn-filter-row"><label><span>Time period</span><select aria-label="Time period" id="zn-period" onchange="znFilter('period',this.value)" ${disabled}>${[['all','All time'],['today','Today'],['yesterday','Yesterday'],['earlier','Earlier'],['week','Last 7 days'],['month','Last 30 days']].map(([key,label])=>`<option value="${key}" ${ZNotices.period===key?'selected':''}>${label}</option>`).join('')}</select></label><label><span>Sort by</span><select aria-label="Sort notifications" id="zn-sort" onchange="znFilter('sort',this.value)" ${disabled}><option value="newest" ${ZNotices.sort==='newest'?'selected':''}>Newest first</option><option value="oldest" ${ZNotices.sort==='oldest'?'selected':''}>Oldest first</option></select></label></div>
      <div class="zn-filter-actions"><button aria-label="Clear notification filters" onclick="znResetFilters()" ${disabled}>Reset filters</button><button aria-label="Notification preferences" onclick="znPreferences()">${hi('set',16)}Preferences</button></div>
      <div class="zn-summary"><span>${busy?'Loading&hellip;':known?(ZNotices.legacyCategory?`${n(Home.notifications.length)} loaded`:znFiltered()?`${n(ZNotices.total)} matching`:Home.unreadCount?`${n(Home.unreadCount)} unread`:'All caught up'):''}</span><div><button class="zn-mark-all" onclick="znUpdate(true,null,true)" ${!known||!Home.unreadCount||ZNotices.pending?'disabled':''}>Mark all read</button><button aria-label="${ZNotices.selecting?'Done selecting':'Select notifications'}" onclick="znToggleSelecting()" ${disabled}>${ZNotices.selecting?'Done':'Select'}</button></div></div>
    </div>
    ${ZNotices.changed?'<div class="zn-live-update"><span>New updates available</span><button onclick="znLoad()">Show updates</button></div>':''}
    ${ZNotices.selecting?`<div class="zn-selection-heading"><span>Select updates to manage</span><button onclick="znSelectLoaded()" ${busy||ZNotices.pending?'disabled':''}>${Home.notifications.slice(0,100).length&&Home.notifications.slice(0,100).every(item=>ZNotices.selected.has(item.id))?'Deselect all':'Select all'}${Home.notifications.length>100?' (first 100)':''}</button></div>`:''}
    <div id="zn-bulk">${znBulk()}</div><div class="zn-feedback" role="status">${ZNotices.pending?'Saving&hellip;':esc(ZNotices.message)}</div>
    ${ZNotices.mutationError?`<div class="zn-inline-error" role="alert"><p>${esc(ZNotices.mutationError)}</p><button onclick="znRetryUpdate()">Retry update</button></div>`:''}
    <div id="zn-results">${znResults()}</div>${DEMO?'<p class="zn-preview-note">Design preview &middot; sample notifications</p>':''}
  </section>`;
}
function znDetails(id){
  const item=Home.notifications.find(entry=>entry.id===id);if(!item)return;
  znCloseDetail();ZNotices.detail={...item};
  const dialog=document.createElement('dialog');dialog.id='zn-detail';dialog.className='zn-dialog';dialog.setAttribute('aria-label','Notification details');
  dialog.innerHTML=`<header class="zn-dialog-heading">
    <span class="zn-detail-icon" aria-hidden="true">${hi(item.audience==='announcements'?'broadcast':'bell',20)}</span><span class="zn-tag">${znAudience(item)}</span>
    <button type="button" aria-label="Close notification" onclick="znCloseDetail()">${hi('close',21)}</button>
  </header><div class="zn-detail-content" tabindex="0" role="region" aria-label="Notification message">
    <h2>${esc(item.title)}</h2><time datetime="${esc(item.createdAt||'')}">${esc(znDate(item))}</time><p>${esc(item.body)}</p>
  </div><footer class="zn-detail-actions"><hr aria-hidden="true">
    <div id="zn-detail-status"><span role="status"></span><button class="zn-detail-retry" type="button" onclick="znRetryUpdate()" hidden>Retry update</button>
    <button class="zn-detail-toggle" type="button" onclick="znUpdate(!ZNotices.detail.read,[ZNotices.detail.id])"></button></div>
  </footer>`;
  dialog.addEventListener('close',()=>{dialog.remove();if(document.getElementById('zn-detail'))return;ZNotices.detail=null;const row=[...document.querySelectorAll('.zh-notification[data-notification-id]')].find(node=>node.dataset.notificationId===id);row?.querySelector('.zn-notice-main')?.focus({preventScroll:true})});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const box=dialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)znCloseDetail()}});
  if(item.targetType&&item.targetType!=='inbox'){
    const open=document.createElement('button');open.type='button';open.className='zn-primary zn-detail-open';open.textContent=znTargetLabel(item.targetType);
    open.onclick=()=>znRequestTarget(item);dialog.querySelector('.zn-detail-actions').append(open);
  }
  document.body.append(dialog);znPaintDetailStatus();dialog.showModal();
  if(!item.read&&!ZNotices.pending)znUpdate(true,[id]);
}
function znPaintDetailStatus(){
  const el=document.getElementById('zn-detail-status'),item=ZNotices.detail;if(!el||!item)return;
  const pending=ZNotices.pending,ids=ZNotices.lastMutation?.request.ids;
  const saving=pending&&(pending.all||pending.request.ids.includes(item.id));
  const error=ids?.length===1&&ids[0]===item.id?ZNotices.mutationError:'';
  const retry=el.querySelector('.zn-detail-retry'),toggle=el.querySelector('.zn-detail-toggle');
  el.querySelector('[role="status"]').textContent=saving?'Saving…':error||(item.read?'Read':'Unread');
  retry.hidden=!error;retry.disabled=!!pending;
  const label=item.read?'Mark as unread':'Mark as read';
  toggle.textContent=label;toggle.setAttribute('aria-label',`${label}: ${item.title}`);toggle.disabled=!!pending;
}
function znCloseDetail(){const dialog=document.getElementById('zn-detail');if(dialog){dialog.close();dialog.remove()}ZNotices.detail=null}
function znReset(){clearTimeout(ZNotices.timer);znCloseDetail();ZnInfinite.reset();Object.assign(ZNotices,{q:'',category:'all',status:'all',audience:'all',period:'all',sort:'newest',page:1,total:0,totalCount:0,hasMore:false,paginationStopped:false,seen:new Set(),legacyCategory:false,loaded:false,requestId:++ZNotices.sequence,selected:new Set(),pending:null,lastMutation:null,mutationError:'',message:'',timer:null,focus:null,changed:false,accountId:'',filtersOpen:false,selecting:false,pendingTarget:null,postTarget:null,rowAction:null,actionError:null});Home.notifications=[];Home.unreadCount=0}
/* Scrolling near the end of the inbox loads the next page, like Home, Search
   and Chats: one request at a time, an explicit Retry after a failed page, and
   nothing while hidden, offline, saving, searching or after the last page. */
const ZnInfinite=(()=>{
  const margin=240;let root=null,target=null,observer=null,frame=0,generation=0,foreground=true;
  const scope=()=>S.v==='notifications'&&(DEMO||S.loggedIn);
  const ready=()=>scope()&&foreground&&!document.hidden&&!window.ZimiOffline?.isOffline()&&ZNotices.loaded&&ZNotices.hasMore&&!ZNotices.paginationStopped&&ZNotices.page<10000&&!znBusy()&&!ZNotices.pending&&!ZNotices.timer&&!ContentLoading.notifications.error;
  function check(){
    frame=0;
    if(!ready()||!root?.isConnected||!target?.isConnected||target!==document.getElementById('zn-next'))return;
    const viewport=root.getBoundingClientRect(),footer=target.getBoundingClientRect();
    if(root.clientHeight>0&&footer.top<=viewport.bottom+margin&&footer.bottom>=viewport.top)znLoad(true);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(check)}
  function reset(){generation++;observer?.disconnect();observer=null;root?.removeEventListener('scroll',schedule);if(frame)cancelAnimationFrame(frame);frame=0;root=null;target=null}
  function attach(){
    const nextRoot=document.getElementById('scroll-root'),next=scope()&&foreground&&!document.hidden&&document.getElementById('zn-next');
    if(!nextRoot||!next){reset();return}
    if(root!==nextRoot||target!==next){
      reset();root=nextRoot;target=next;const own=generation;
      root.addEventListener('scroll',schedule,{passive:true});
      if(typeof IntersectionObserver==='function'){observer=new IntersectionObserver(entries=>{if(own===generation&&entries.some(entry=>entry.target===target&&entry.isIntersecting))schedule()},{root,rootMargin:`0px 0px ${margin}px 0px`});observer.observe(target)}
    }
    schedule();
  }
  window.addEventListener('resize',schedule,{passive:true});document.addEventListener('visibilitychange',attach);document.addEventListener('aurora:navigate',attach);
  window.addEventListener('pagehide',reset);window.addEventListener('pageshow',attach);
  Native.on('app.background',()=>{foreground=false;reset()});Native.on('app.foreground',()=>{foreground=true;attach()});
  Native.on('connection.status',schedule);Native.on('session.none',reset);Native.on('session.expired',reset);
  return {attach,reset};
})();
window.ZimiNotifications={open:znOpen,load:znLoad,receive:znReceive,accepts:znAccepts,reset:znReset};
ZimiHome.views.notifications=znView;
const znPreviousAfterRender=ZimiHome.afterRender;
ZimiHome.afterRender=()=>{znPreviousAfterRender();znAfterRender();ZnInfinite.attach()};
Native.on('notifications.saved',znSaved);Native.on('notifications.error',znError);
function znTargetLabel(type){return {thread:'Open conversation',call:'View call',post:'View post',creator:'View creator',host:'Open call studio',appUpdate:'Check for updates'}[type]||'Open notification'}
function znRequestTarget(item){
  const payload={};for(const key of ['notificationId','category','targetType','targetId','actorId','recipientId','expiresAt'])if(item[key]!=null)payload[key]=item[key];
  payload.notificationId=item.notificationId||item.id;znCloseDetail();
  if(DEMO)znRouteTarget(payload);else Native.send('notifications.open',payload);
}
function znPersonId(value){return typeof value==='string'&&/^[a-f\d]{24}$/i.test(value)?value:''}
/** Mirrors notificationPerson in src/notification-target.ts. */
function znPerson(data={}){
  if(!['thread','call','post','creator'].includes(data.targetType))return '';
  const person=znPersonId(data.actorId)||(['thread','creator'].includes(data.targetType)?znPersonId(data.targetId):'');
  return person&&person!==S.user?.id?person:'';
}
function znOpenPerson(id,profile){
  const known=profile?.id===id?profile:null;
  if(known&&typeof zuRemember==='function')zuRemember(known);
  // Both routes draw the same public profile; members keep the 'user' route.
  const person=known||g(id);
  const host=!!person&&(person.serverRole?person.serverRole==='host':person.host!==0&&person.role!=='sender');
  go(host?'host':'user',id);
}
function znOpenNotice(id){
  const item=Home.notifications.find(entry=>entry.id===id);if(!item)return;
  if(!znPerson(item)){znDetails(id);return}
  if(!item.read&&!ZNotices.pending)znUpdate(true,[id]);
  znRequestTarget(item);
}
function znTargetBusy(){return ['live','broadcast','setup','precall','call','voice','dial','dialback','waiting','ring','incoming','hcall'].includes(S.v)||(typeof ZVerify!=='undefined'&&!!ZVerify.state)||!!S.connecting||!!S.inc||!!window.Room?.transition}
function znRouteTarget(data={}){
  if(data.recipientId&&data.recipientId!==S.user?.id)return;
  const person=znPerson(data);
  if(person){
    // A chosen Answer/switch owns its preparation. Body taps never cancel it.
    if(S.answering||S.acceptingCall||S.connecting||window.Room?.transition||(typeof ZVerify!=='undefined'&&ZVerify.state)){
      ZNotices.pendingTarget=data;ZNotices.changed=true;return;
    }
    if(!S.bgCall&&['ring','incoming','dial','dialback','call','voice','hcall'].includes(S.v))callMinimize({notification:true});
    if(!S.bgCall&&znTargetBusy()){ZNotices.pendingTarget=data;ZNotices.changed=true;return}
    ZNotices.pendingTarget=null;znOpenPerson(person,data.profile);return;
  }
  // Keep the connected call's media and clock in the ongoing bar while opening
  // another update. Incoming/connecting calls wait until their controls settle.
  if(['call','voice','hcall'].includes(S.v)&&!S.bgCall&&!S.connecting&&!S.inc&&!window.Room?.transition&&!(typeof ZVerify!=='undefined'&&ZVerify.state)){
    ZNotices.pendingTarget=null;callMinimize();
  }
  if(znTargetBusy()){ZNotices.pendingTarget=data;ZNotices.changed=true;return}
  ZNotices.pendingTarget=null;
  // A message, gift, call, follow, like or comment opens that person's profile.
  if(data.expiresAt&&Date.parse(data.expiresAt)<=Date.now()){znOpen();return}
  if(data.profile&&typeof zuRemember==='function')zuRemember(data.profile);
  const id=typeof data.targetId==='string'&&/^[a-f\d]{24}$/i.test(data.targetId)?data.targetId:'';
  if(data.targetType==='thread'&&id){zcOpen(id);return}
  if(data.targetType==='support'){if(id)ZimiSupport.openTicket(id);else ZimiSupport.open('settings');return}
  if(data.targetType==='official'){ZimiOfficialChat.open('chats');return}
  if(data.targetType==='creator'&&id){go('host',id);return}
  if(data.targetType==='host'&&isApprovedHost()){go('setup');return}
  if(data.targetType==='call'){go('calls');return}
  if(data.targetType==='post'&&id&&data.post?.id===id&&data.ownerId){
    ZNotices.postTarget={id,ownerId:data.ownerId,post:data.post};go(data.ownerId===S.user?.id?'profile':'host',data.ownerId);queueMicrotask(znTryPostTarget);return;
  }
  if(data.targetType==='appUpdate'){appNotice('Checking for app updates…');return}
  znOpen();
}
function znTryPostTarget(){
  const target=ZNotices.postTarget;if(!target||typeof Zu==='undefined'||Zu.id!==target.ownerId||!zuActive()||Zu.loading||!Zu.profile||Zu.postsLoading)return;
  let index=Zu.posts.findIndex(post=>post.id===target.id);
  if(index<0){Zu.posts.unshift(target.post);Zu.total=Math.max(Zu.total,Zu.posts.length);index=0}
  ZNotices.postTarget=null;zuOpenPhoto(index);
}
Native.on('push.opened',znRouteTarget);
Native.on('call.connected',()=>queueMicrotask(()=>{if(ZNotices.pendingTarget&&znPerson(ZNotices.pendingTarget)&&!S.answering&&!S.connecting&&!window.Room?.transition)znRouteTarget(ZNotices.pendingTarget)}));
for(const type of ['data.publicProfile','data.publicPosts','data.loading'])Native.on(type,()=>queueMicrotask(znTryPostTarget));
Native.on('notifications.changed',()=>{ZNotices.changed=true;if(S.v!=='notifications'||ZNotices.pending)return;if(ZNotices.selected.size||ZNotices.detail||document.activeElement?.id==='zn-search'||znBusy()){r();return}znLoad()});
Native.on('session.none',znReset);Native.on('session.expired',znReset);
for(const event of ['session','auth.ok'])Native.on(event,data=>{const id=data.user?.id||'';if(ZNotices.accountId&&ZNotices.accountId!==id)znReset();ZNotices.accountId=id});
document.addEventListener('aurora:navigate',()=>{
  if(S.v!=='notifications'){clearTimeout(ZNotices.timer);ZNotices.timer=null;ZNotices.rowAction=null;ZNotices.actionError=null;znCloseDetail()}
  if(ZNotices.postTarget&&!['host','profile'].includes(S.v))ZNotices.postTarget=null;
  if(ZNotices.pendingTarget&&['home','chats','profile','settings','notifications'].includes(S.v)&&!znTargetBusy())queueMicrotask(()=>{if(ZNotices.pendingTarget&&!znTargetBusy())znRouteTarget(ZNotices.pendingTarget)});
});
if(DEMO){
  const now=Date.now();ZNotices.demo=[
    {id:'demo-note-1',title:'A space that feels like you',body:'Your notification center brings personal updates and community announcements together. Use filters to find what you need, or catch up at your own pace.',audience:'personal',read:false,createdAt:new Date(now-12*60000).toISOString()},
    {id:'demo-note-2',title:'Find your next favorite conversation',body:'Discover the people, music and stories that make BinzoLive special. Explore the community and make a new connection.',audience:'announcements',read:false,createdAt:new Date(now-90*60000).toISOString()},
    {id:'demo-note-3',title:'Make your profile your own',body:'A great introduction starts with you. Visit your profile to update your photo, bio and the details you want to share.',audience:'personal',read:false,createdAt:new Date(now-26*3600000).toISOString()},
    {id:'demo-note-4',title:'Welcome to the community',body:'Good conversations start with kindness. Take a moment to get familiar with our community guidelines and help everyone feel welcome.',audience:'announcements',read:true,createdAt:new Date(now-50*3600000).toISOString()},
    {id:'demo-note-5',title:'Your BinzoLive journey starts here',body:'Welcome to BinzoLive. Your personal updates will always have a home in this inbox.',audience:'personal',read:true,createdAt:new Date(now-9*86400000).toISOString()}
  ];Home.notifications=[...ZNotices.demo];Home.unreadCount=3;ZNotices.total=ZNotices.totalCount=5;ZNotices.loaded=true;
}
