/* Current app presence is independent from saved call reachability. Only badge
   nodes change, so an open conversation keeps its draft, selection and scroll. */
(function(){
  const cache=new Map(),blocked=new Set();let owner='',watched='',scrollTimer=0;
  const valid=id=>typeof id==='string'&&/^[a-f\d]{24}$/i.test(id);
  function status(id,fallback=null){return blocked.has(String(id))?null:cache.has(String(id))?cache.get(String(id)):typeof fallback==='boolean'?fallback:null}
  function watch(){
    if(DEMO)return;
    let ids=[];
    if(S.loggedIn&&S.user?.id){
      if(['host','user'].includes(S.v))ids=[zuId()];
      else if(S.v==='thread')ids=[S.h];
      else if(S.v==='chats'&&['all','unread'].includes(Chats.filter)){
        const badges=[...document.querySelectorAll('[data-presence-peer]')];
        const visible=badges.filter(el=>{const box=el.getBoundingClientRect();return box.bottom>0&&box.top<window.innerHeight});
        ids=[...visible,...badges].map(el=>el.dataset.presencePeer).concat(Chats.rows.map(row=>row.user.id));
      }
    }
    ids=[...new Set(ids.filter(id=>valid(id)&&id!==S.user?.id&&!blocked.has(id)))].slice(0,50).sort();
    const key=ids.join();if(watched===key)return;watched=key;Native.send('presence.watch',{ids});
  }
  function paint(){
    if(['host','user'].includes(S.v))zuPaintPresence();
    if(S.v==='thread'){
      const peer=zcThreadPerson(),dot=document.querySelector('.zc-thread-presence');
      if(dot){dot.classList.toggle('online',!!peer.on);dot.hidden=peer.presenceKnown===false;dot.setAttribute('aria-label',peer.on?'Online':'Offline')}
      zcPaintPeerStatus();
    }
    if(S.v==='chats'){
      if(Chats.onlineOnly){zcPaintList();return}
      for(const dot of document.querySelectorAll('[data-presence-peer]')){
        const row=Chats.rows.find(row=>row.user.id===dot.dataset.presencePeer);if(!row)continue;
        const peer=zcPerson(row);dot.classList.toggle('online',!!peer.on);dot.hidden=peer.presenceKnown===false;dot.setAttribute('aria-label',peer.on?'Online':'Offline');
      }
    }
  }
  window.ZimiPeerPresence={status,watch};
  Native.on('presence.peers',data=>{
    if(DEMO||!S.loggedIn||owner!==S.user?.id||!Array.isArray(data.ids)||!Array.isArray(data.items))return;
    const active=new Set(watched.split(',')),items=new Map(data.items.filter(item=>valid(item?.id)&&typeof item.online==='boolean').map(item=>[item.id,item.online]));
    for(const id of data.ids){if(!valid(id)||!active.has(id))continue;cache.delete(id);cache.set(id,items.has(id)?items.get(id):null)}
    while(cache.size>200)cache.delete(cache.keys().next().value);
    paint();
  });
  function reset(){cache.clear();blocked.clear();owner='';watched='';clearTimeout(scrollTimer);Native.send('presence.watch',{ids:[]})}
  for(const type of ['session.none','session.expired','session.restoring'])Native.on(type,reset);
  for(const type of ['session','auth.ok'])Native.on(type,()=>{const next=String(S.user?.id||'');if(owner!==next){cache.clear();blocked.clear();watched='';owner=next}watch();paint()});
  Native.on('app.foreground',watch);
  Native.on('block.saved',data=>{if(!valid(data.id))return;if(data.blocked)blocked.add(data.id);else blocked.delete(data.id);cache.set(data.id,null);watch();paint()});
  const after=ZimiHome.afterRender;ZimiHome.afterRender=function(){after();watch()};
  document.addEventListener('aurora:navigate',watch);
  // Observe the inbox's vertical scrollers only. A document capture listener
  // also observes nested camera/filter rails and disrupts smooth centering.
  for(const scroller of [document.getElementById('screen'),document.getElementById('scroll-root')])
    scroller?.addEventListener('scroll',()=>{if(S.v!=='chats')return;clearTimeout(scrollTimer);scrollTimer=setTimeout(watch,150)},{passive:true});
})();
