/* Foreground previews come from real persisted chat events. The banner is only a
   presentation queue; it never creates messages or marks a conversation read. */
window.ZimiChatBanner=(()=>{
 const DISPLAY_MS=6000,MAX_RESIDENCE_MS=12000,QUEUE_AGE_MS=60000,EVENT_AGE_MS=120000;
 const pending=[],seen=new Set(),blocked=new Set();
 let owner='',authenticated=false,foreground=true,shown=null,timer=null,paused=false,remaining=DISPLAY_MS,deadline=0,restoreFocus=null;
 const account=()=>String(S.user?.id||'');
 function busy(){return ['welcome','login','kyc','dial','dialback','waiting','ring','incoming','call','voice','hcall'].includes(S.v)||!!(S.bgCall||S.connecting||S.memberRing||S.inc||S.queuedInc||Home.preparingCall)||(typeof Room!=='undefined'&&!!Room.transition)||(typeof ZVerify!=='undefined'&&!!ZVerify.state)||!!window.ZimiChatVoice?.active()||!!document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden]),dialog[open]')}
 function allowed(){return !DEMO&&authenticated&&S.loggedIn&&!!account()&&['user','host'].includes(zcSelfRole())&&foreground&&!document.hidden&&!busy()}
 function excluded(peer){return blocked.has(peer)||(S.blocked||[]).some(id=>String(id)===peer)||(S.v==='thread'&&String(S.h)===peer)}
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
  return {name:item.name||row?.name||known?.n||'New message',avatar:imageSrc(avatar)?avatar:''};
 }
 function openConversation(reply=false){
  if(!shown)return;const peer=shown.peer;if(!allowed()||excluded(peer)){sync();return}
  for(let i=pending.length-1;i>=0;i--)if(pending[i].peer===peer)pending.splice(i,1);
  remove();zcOpen(peer);
  if(reply&&S.v==='thread'&&String(S.h)===peer){const input=document.getElementById('ti');if(input){input.focus({preventScroll:true});input.setSelectionRange(input.value.length,input.value.length)}}
  pump();
 }
 function preview(message){
  const text=typeof message.text==='string'?message.text.trim():'';if(text)return text.slice(0,2000);
  if(message.kind==='image')return 'Photo';if(message.kind==='voice')return 'Voice message';
  if(message.kind==='gift')return message.gift?.name?`Gift: ${String(message.gift.name).slice(0,100)}`:'Gift';
  return '';
 }
 function paint(){
  if(!shown)return;
  let node=document.getElementById('zc-message-banner');
  if(!node){
   restoreFocus=document.activeElement;node=document.createElement('section');node.id='zc-message-banner';node.className='zc-message-banner';node.setAttribute('aria-label','New chat message');
   node.innerHTML=`<button type="button" class="zc-banner-open"><span class="zc-banner-avatar" aria-hidden="true"><span class="zc-avatar"></span></span><span class="zc-banner-copy" role="status" aria-live="polite" aria-atomic="true"><span class="zc-banner-heading"><b class="zc-banner-name"></b><small class="zc-banner-time"></small></span><span class="zc-banner-text"></span></span></button><div class="zc-banner-actions"><button type="button" class="zc-banner-reply">${ci('reply',22)}</button><button type="button" class="zc-banner-dismiss" aria-label="Dismiss message notification">${hi('close',18)}</button></div>`;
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
  node.dataset.peer=shown.peer;node.dataset.messageId=shown.id;
  node.querySelector('.zc-banner-name').textContent=card.name;
  node.querySelector('.zc-banner-text').textContent=shown.text;
  node.querySelector('.zc-banner-time').textContent=shown.count>1?`${shown.count} messages`:'Now';
  node.querySelector('.zc-banner-open').setAttribute('aria-label',`Message from ${card.name}: ${shown.text}. Open chat`);
  node.querySelector('.zc-banner-reply').setAttribute('aria-label',`Reply to ${card.name}`);
  if(avatar.dataset.source!==card.avatar||(!card.avatar&&avatar.dataset.name!==card.name)){
   avatar.replaceChildren();avatar.dataset.source=card.avatar;avatar.dataset.name=card.name;
   const fallback=()=>{avatar.replaceChildren();const initial=document.createElement('span');initial.className='zc-banner-initial';initial.textContent=Array.from(card.name)[0]||'';avatar.append(initial)};
   if(card.avatar){const img=document.createElement('img');img.src=card.avatar;img.alt='';img.decoding='async';img.addEventListener('error',()=>{if(img.parentNode===avatar)fallback()},{once:true});avatar.append(img)}else fallback();
  }
 }
 function pump(){
  identity();if(!allowed()){clear();return}if(shown)return;
  const now=Date.now();while(pending.length){const next=pending.shift();if(now-next.arrivedAt>QUEUE_AGE_MS||excluded(next.peer))continue;shown={...next,startedAt:now};paint();arm();break}
 }
 function dismiss(){remove();pump()}
 function sync(){
  identity();if(!allowed()){clear();return}
  for(let i=pending.length-1;i>=0;i--)if(excluded(pending[i].peer)||Date.now()-pending[i].arrivedAt>QUEUE_AGE_MS)pending.splice(i,1);
  if(shown&&excluded(shown.peer))remove();if(shown)paint();else pump();
 }
 function receive(message){
  identity();if(message.inCall||message.callId||message.giftCallId||message.deleted)return;
  const id=String(message.id||''),peer=String(message.from||''),created=Date.parse(message.createdAt||'');
  const text=preview(message);
  if(!/^[a-f\d]{24}$/i.test(id)||!/^[a-f\d]{24}$/i.test(peer)||peer===account()||!Number.isFinite(created)||Date.now()-created>EVENT_AGE_MS||!text||!remember(id))return;
  if(!allowed()||excluded(peer))return;
  const next={id,peer,text,name:typeof message.name==='string'?message.name.slice(0,100):'',avatarUrl:typeof message.avatarUrl==='string'?message.avatarUrl:'',arrivedAt:Date.now(),count:1};
  if(shown?.peer===peer){Object.assign(shown,{...next,count:shown.count+1});paint();arm(Math.max(1,Math.min(DISPLAY_MS,shown.startedAt+MAX_RESIDENCE_MS-Date.now())));return}
  const queued=pending.find(item=>item.peer===peer);if(queued)Object.assign(queued,{...next,count:queued.count+1});else{if(pending.length>=8)pending.shift();pending.push(next)}pump();
 }
 Native.on('chat.message',receive);
 Native.on('data.chats',sync);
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
