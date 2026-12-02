/* Live foreground previews only. This queue never fetches/replays inbox history,
   changes read state, or substitutes for the existing full-screen call flow. */
window.ZimiChatBanner=(()=>{
 const DISPLAY_MS=6000,MAX_RESIDENCE_MS=12000,QUEUE_AGE_MS=60000,EVENT_AGE_MS=120000;
 const pending=[],seen=new Set(),blocked=new Set();
 let owner='',authenticated=false,foreground=true,shown=null,timer=null,paused=false,remaining=DISPLAY_MS,deadline=0,restoreFocus=null;
 const account=()=>String(S.user?.id||'');
 function busy(){return ['welcome','login','kyc','dial','dialback','waiting','ring','incoming','call','voice','hcall'].includes(S.v)||!!(S.bgCall||S.connecting||S.memberRing||S.inc||S.queuedInc||Home.preparingCall)||(typeof Room!=='undefined'&&!!Room.transition)||(typeof ZVerify!=='undefined'&&!!ZVerify.state)||!!window.ZimiChatVoice?.active()||!!document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden]),dialog[open]')}
 function allowed(){return !DEMO&&authenticated&&S.loggedIn&&!!account()&&['user','host'].includes(zcSelfRole())&&foreground&&!document.hidden&&!busy()}
 function excluded(peer){return blocked.has(peer)||(S.blocked||[]).some(id=>String(id)===peer)||(S.v==='thread'&&String(S.h)===peer)}
 function preferencesAllow(category){
  const data=typeof ZProfile!=='undefined'?ZProfile.data:null,preferences=data?.profile?.id===account()?data.preferences:null;
  if(preferences?.pushNotifications===false||preferences?.notificationPreferences?.[category]===false)return false;
  const quiet=preferences?.notificationPreferences?.quietHours;
  if(quiet?.enabled&&quiet.startHour!==quiet.endHour){try{const hour=Number(new Intl.DateTimeFormat('en',{timeZone:quiet.timeZone,hour:'numeric',hourCycle:'h23'}).format(new Date()));if(quiet.startHour<quiet.endHour?hour>=quiet.startHour&&hour<quiet.endHour:hour>=quiet.startHour||hour<quiet.endHour)return false}catch{}}
  return true;
 }
 function stopTimer(){clearTimeout(timer);timer=null}
 function remove(){
  stopTimer();const node=document.getElementById('zc-message-banner'),focused=node?.contains(document.activeElement);
  node?.remove();shown=null;paused=false;
  if(focused&&restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true});restoreFocus=null;
 }
 function clear(reset=false){pending.length=0;remove();if(reset){seen.clear();blocked.clear()}}
 function identity(){const next=account();if(owner!==next){clear(true);owner=next}}
 function remember(id){if(seen.has(id))return false;seen.add(id);if(seen.size>512)seen.delete(seen.values().next().value);return true}
 function arm(ms=DISPLAY_MS){stopTimer();remaining=ms;deadline=Date.now()+ms;if(!paused)timer=setTimeout(()=>dismiss(),Math.max(1,ms))}
 function pause(){if(paused||!shown)return;remaining=Math.max(1,deadline-Date.now());paused=true;stopTimer()}
 function resume(){const node=document.getElementById('zc-message-banner');if(!shown||node?.contains(document.activeElement)||node?.matches(':hover'))return;paused=false;arm(remaining)}
 function person(item){
  const row=Chats.rows.find(row=>String(row.user.id)===item.peer)?.user,known=g(item.peer);
  const avatar=item.avatarUrl||row?.avatarUrl||known?.avatarUrl||'';
  // imageSrc returns HTML-escaped text; DOM src assignments need the raw URL.
  const name=item.name||row?.name||known?.n||'';
  return {name,title:name||item.title||'New message',avatar:imageSrc(avatar)?avatar:''};
 }
 function openConversation(reply=false){
  if(!shown)return;const peer=shown.peer;if(!allowed()||excluded(peer)){sync();return}
  for(let i=pending.length-1;i>=0;i--)if(pending[i].peer===peer)pending.splice(i,1);
  remove();if(reply)zcOpen(peer);else znOpenPerson(peer);
  if(reply&&S.v==='thread'&&String(S.h)===peer){const input=document.getElementById('ti');if(input){input.focus({preventScroll:true});input.setSelectionRange(input.value.length,input.value.length)}}
  pump();
 }
 function preview(message){
  if(message.kind==='gift')return giftPreview(message.gift);
  const text=typeof message.text==='string'?message.text.trim():'';if(text)return text.slice(0,2000);
  if(message.kind==='image')return 'Photo';if(message.kind==='voice')return 'Voice message';
  return '';
 }
 function giftPreview(gift){
  const name=typeof gift?.name==='string'?gift.name.slice(0,100):'a gift',quantity=Number.isInteger(gift?.quantity)&&gift.quantity>1&&gift.quantity<=100?`${gift.quantity} × `:'';
  return `Sent you ${quantity}${name}${Number.isSafeInteger(gift?.coins)&&gift.coins>=0?' · '+n(gift.coins)+' coins':''}`;
 }
 function giftArt(gift){return gift?giftStillResource(gift.name,gift.mediaUrl,gift.coverUrl):''}
 function paint(){
  if(!shown)return;
  let node=document.getElementById('zc-message-banner');
  if(!node){
   restoreFocus=document.activeElement;node=document.createElement('section');node.id='zc-message-banner';node.className='zc-message-banner';
   node.innerHTML=`<button type="button" class="zc-banner-open"><span class="zc-banner-avatar" aria-hidden="true"><span class="zc-avatar"></span></span><span class="zc-banner-copy" role="status" aria-live="polite" aria-atomic="true"><span class="zc-banner-heading"><b class="zc-banner-name"></b><small class="zc-banner-time"></small></span><span class="zc-banner-text"></span></span><span class="zc-banner-gift" aria-hidden="true" hidden></span></button><div class="zc-banner-actions"><button type="button" class="zc-banner-reply">${ci('reply',20)}</button><button type="button" class="zc-banner-dismiss" aria-label="Dismiss notification">${hi('close',16)}</button></div>`;
   node.querySelector('.zc-banner-open').addEventListener('click',()=>openConversation());
   node.querySelector('.zc-banner-reply').addEventListener('click',()=>openConversation(true));
   node.querySelector('.zc-banner-dismiss').addEventListener('click',()=>dismiss());
   node.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();dismiss()}});
   node.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')pause()});
   node.addEventListener('pointerleave',()=>resume());node.addEventListener('focusin',pause);node.addEventListener('focusout',()=>queueMicrotask(resume));
   let start=null;
   node.addEventListener('pointerdown',event=>{if(event.isPrimary)start={id:event.pointerId,x:event.clientX,y:event.clientY}});
   node.addEventListener('pointerup',event=>{if(start?.id!==event.pointerId)return;const swipe=event.clientY-start.y<-28&&Math.abs(event.clientX-start.x)<80;start=null;if(swipe){event.preventDefault();dismiss()}});
   node.addEventListener('pointercancel',()=>{start=null});document.body.append(node);
  }
  const card=person(shown),avatar=node.querySelector('.zc-avatar');
  const detail=(card.name&&({follows:'Followed you',likes:'Liked your post',comments:'Commented on your post'})[shown.category])||shown.text;
  node.dataset.peer=shown.peer;node.dataset.messageId=shown.id;node.dataset.kind=shown.category;
  node.setAttribute('aria-label',shown.category==='messages'?'New chat message':shown.category==='gifts'?'Gift received':'New notification');
  node.querySelector('.zc-banner-name').textContent=card.title;
  node.querySelector('.zc-banner-text').textContent=detail;
  node.querySelector('.zc-banner-time').textContent='Now';
  node.querySelector('.zc-banner-open').setAttribute('aria-label',`${card.title}: ${detail}. Open profile`);
  const reply=node.querySelector('.zc-banner-reply');reply.hidden=!shown.reply;reply.setAttribute('aria-label',`Reply to ${card.name||'sender'}`);
  const art=node.querySelector('.zc-banner-gift'),source=giftArt(shown.gift),emoji=typeof shown.gift?.emoji==='string'?shown.gift.emoji.slice(0,32):'';
  art.hidden=!source&&!emoji;
  if(art.dataset.source!==source||art.dataset.emoji!==emoji){
   art.replaceChildren();art.dataset.source=source;art.dataset.emoji=emoji;
   if(source){const img=document.createElement('img');img.src=source;img.alt='';img.decoding='async';img.addEventListener('error',()=>{if(img.parentNode===art){art.replaceChildren();art.textContent=emoji;art.hidden=!emoji}},{once:true});art.append(img)}else art.textContent=emoji;
  }
  if(avatar.dataset.source!==card.avatar||avatar.dataset.name!==card.name){
   avatar.replaceChildren();avatar.dataset.source=card.avatar;avatar.dataset.name=card.name;
   const fallback=()=>{avatar.replaceChildren();if(!card.name){avatar.innerHTML=hi('bell',20);return}const initial=document.createElement('span');initial.className='zc-banner-initial';initial.textContent=Array.from(card.name)[0]||'';avatar.append(initial)};
   if(card.avatar){const img=document.createElement('img');img.src=card.avatar;img.alt='';img.decoding='async';img.addEventListener('error',()=>{if(img.parentNode===avatar)fallback()},{once:true});avatar.append(img)}else fallback();
  }
 }
 function pump(){
  identity();if(!allowed()){clear();return}if(shown)return;
  const now=Date.now();while(pending.length){const next=pending.shift();if(now-next.arrivedAt>QUEUE_AGE_MS||excluded(next.peer)||!preferencesAllow(next.category))continue;shown={...next,startedAt:now};paint();arm();break}
 }
 function dismiss(){remove();pump()}
 function sync(){
  identity();if(!allowed()){clear();return}
  for(let i=pending.length-1;i>=0;i--)if(excluded(pending[i].peer)||!preferencesAllow(pending[i].category)||Date.now()-pending[i].arrivedAt>QUEUE_AGE_MS)pending.splice(i,1);
  if(shown&&(excluded(shown.peer)||!preferencesAllow(shown.category)))remove();if(shown)paint();else pump();
 }
 const validId=value=>typeof value==='string'&&/^[a-f\d]{24}$/i.test(value);
 function enqueue(next,createdAt){
  identity();const created=Date.parse(createdAt||''),age=Date.now()-created;
  if(!validId(next.id)||!validId(next.peer)||next.peer===account()||!Number.isFinite(created)||age< -30000||age>EVENT_AGE_MS||!next.text)return;
  if(!remember(next.key)){
   // The durable gift and its chat/notice copies describe one transfer. Enrich
   // a still-visible generic notice, without replaying or extending its timer.
   const existing=shown?.key===next.key?shown:pending.find(item=>item.key===next.key);
   if(existing&&next.gift){Object.assign(existing,{gift:next.gift,text:next.text,name:next.name||existing.name,avatarUrl:next.avatarUrl||existing.avatarUrl});if(existing===shown)paint()}return;
  }
  if(!allowed()||excluded(next.peer)||!preferencesAllow(next.category))return;
  Object.assign(next,{arrivedAt:Date.now(),count:1});
  if(shown?.peer===next.peer){Object.assign(shown,{...next,count:shown.count+1});paint();arm(Math.max(1,Math.min(DISPLAY_MS,shown.startedAt+MAX_RESIDENCE_MS-Date.now())));return}
  const queued=pending.find(item=>item.peer===next.peer);if(queued)Object.assign(queued,{...next,count:queued.count+1});else{if(pending.length>=8)pending.shift();pending.push(next)}pump();
 }
 function receive(message){
  identity();if(message.inCall||message.callId||message.giftCallId||message.deleted)return;
  const id=String(message.id||''),peer=String(message.from||''),gift=message.kind==='gift'?message.gift:null;
  enqueue({id,peer,key:gift&&validId(gift.transferId)?'gift:'+gift.transferId:'message:'+id,category:gift?'gifts':'messages',reply:!gift,gift,text:preview(message),name:typeof message.name==='string'?message.name.slice(0,100):'',avatarUrl:typeof message.avatarUrl==='string'?message.avatarUrl:''},message.createdAt);
 }
 Native.on('chat.message',receive);
 Native.on('gift.received',data=>{
  if(data.callId||data.streamId||data.scope&&data.scope!=='chat'||!validId(data.id))return;
  const gift={name:data.giftName||data.gift||'Gift',coins:data.coins,quantity:data.quantity,emoji:data.emoji,mediaUrl:data.mediaUrl,coverUrl:data.coverUrl};
  enqueue({id:data.id,key:'gift:'+data.id,peer:data.from,category:'gifts',gift,reply:false,text:giftPreview(gift),name:typeof data.senderName==='string'?data.senderName.slice(0,100):'',avatarUrl:typeof data.senderAvatarUrl==='string'?data.senderAvatarUrl:''},data.createdAt);
 });
 Native.on('notification.received',data=>{
  if(data.recipientId!==account()||data.audience!=='personal'||!['follows','likes','comments','gifts'].includes(data.category)||data.targetType==='call'||data.expiresAt&&Date.parse(data.expiresAt)<=Date.now())return;
  const peer=znPerson(data);if(!peer||data.category==='gifts'&&!validId(data.sourceId))return;
  const actor=data.actor?.id===peer?data.actor:null;
  enqueue({id:data.id,key:data.category==='gifts'?'gift:'+data.sourceId:'notice:'+data.id,peer,category:data.category,reply:false,title:typeof data.title==='string'?data.title.slice(0,300):'',text:typeof data.body==='string'?data.body.slice(0,2000):'',name:typeof actor?.name==='string'?actor.name.slice(0,100):'',avatarUrl:typeof actor?.avatarUrl==='string'?actor.avatarUrl:''},data.createdAt);
 });
 Native.on('data.chats',sync);
 Native.on('data.profileSettings',sync);
 Native.on('app.background',()=>{foreground=false;clear()});Native.on('app.foreground',()=>{foreground=true;sync()});
 for(const type of ['session.none','session.expired'])Native.on(type,()=>{authenticated=false;clear(true);owner=''});
 for(const type of ['session','auth.ok'])Native.on(type,data=>{authenticated=!!data.user?.id;sync()});
 Native.on('host.access',sync);
 for(const type of ['call.incoming','call.connected','verify.incoming','verify.connected'])Native.on(type,()=>clear());
 Native.on('block.saved',data=>{if(data.blocked){blocked.add(String(data.id));sync()}else blocked.delete(String(data.id))});
 document.addEventListener('aurora:navigate',sync);document.addEventListener('visibilitychange',sync);window.addEventListener('pagehide',()=>clear());
 const afterRender=window.ZimiHome.afterRender;window.ZimiHome.afterRender=()=>{afterRender();sync()};
 return {dismiss,sync};
})();
