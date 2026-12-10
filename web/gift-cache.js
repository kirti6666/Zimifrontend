/* Persist original gift files without keeping the catalog's decoded frames or
   Blobs in memory. Native VAP copies have their own verified disk cache. */
window.ZimiGiftCache=(()=>{
  const name='binzo-gift-originals-v1',limit=200*1024*1024,fileLimit=64*1024*1024;
  const indexUrl=(()=>{try{return new URL('/__binzo_gift_cache_index__',location.href).href}catch{return ''}})();
  const entries=new Map(),pending=new Map(),held=new Map(),calls=new Set(),failed=new Set();
  let cachePromise=null,serial=Promise.resolve(),catalog=new Set(),queue=[],running=null,timer=null,foreground=true,connected=true,generation=0;
  const key=media=>{try{const url=new URL(media);if(!['https:','http:'].includes(url.protocol))return '';url.hash='';return url.href}catch{return ''}};
  function fetchUrl(media){const url=new URL(media);if(!url.search)url.searchParams.set('binzoGiftCache','2');return url.href}
  function abortError(){return new DOMException('Gift preload cancelled','AbortError')}
  function locked(work){const result=serial.then(work);serial=result.catch(()=>{});return result}
  async function open(){
    if(!cachePromise)cachePromise=(async()=>{
      if(!indexUrl||!window.isSecureContext||!window.caches||!['https:','http:'].includes(location.protocol))return null;
      const cache=await caches.open(name),saved=await cache.match(indexUrl);
      let history={};try{history=saved?await saved.json():{}}catch{}
      for(const request of await cache.keys()){
        if(request.url===indexUrl)continue;
        const response=await cache.match(request),bytes=Number(response?.headers.get('x-binzo-gift-bytes'));
        if(!bytes||bytes>fileLimit){await cache.delete(request);continue}
        entries.set(request.url,{bytes,used:Number(history[request.url])||0});
      }
      return cache;
    })().catch(()=>null);
    return cachePromise;
  }
  async function saveIndex(cache){
    await cache.put(indexUrl,new Response(JSON.stringify(Object.fromEntries([...entries].map(([url,entry])=>[url,entry.used]))),{headers:{'content-type':'application/json'}}));
  }
  async function read(media){
    const url=key(media),cache=url&&await open();if(!cache)return null;
    try{
      const response=await cache.match(url);if(!response){entries.delete(url);return null}
      const blob=await response.blob(),entry=entries.get(url);
      if(!blob.size||blob.size>fileLimit||entry&&entry.bytes!==blob.size){await locked(async()=>{entries.delete(url);await cache.delete(url);await saveIndex(cache)});return null}
      entries.set(url,{bytes:blob.size,used:Date.now()});
      void locked(()=>saveIndex(cache)).catch(()=>{});
      return blob;
    }catch{return null}
  }
  async function store(media,blob,background=false){
    const url=key(media),cache=url&&await open();if(!cache||!blob.size||blob.size>fileLimit)return false;
    return locked(async()=>{
      const total=()=>[...entries.values()].reduce((sum,entry)=>sum+entry.bytes,0)-(entries.get(url)?.bytes||0);
      const oldest=[...entries].sort((a,b)=>a[1].used-b[1].used);
      for(const [candidate] of oldest){
        if(total()+blob.size<=limit)break;
        if(candidate===url||held.has(candidate)||background&&catalog.has(candidate))continue;
        await cache.delete(candidate);entries.delete(candidate);
      }
      // A catalog larger than the device budget retains its first warmed files
      // instead of downloading and evicting the whole catalog on every launch.
      if(total()+blob.size>limit)return false;
      try{
        await cache.put(url,new Response(blob,{headers:{'content-type':blob.type||'application/octet-stream','x-binzo-gift-bytes':String(blob.size)}}));
        entries.set(url,{bytes:blob.size,used:Date.now()});await saveIndex(cache);return true;
      }catch{return false}
    });
  }
  function load(media,options={}){
    const url=key(media);if(!url)return Promise.reject(new Error('Invalid gift asset'));
    let job=pending.get(url);
    // Cancellation is synchronous; fetch's rejection/finally runs later. A
    // new consumer must never inherit an already-aborted download in that gap.
    if(job?.controller.signal.aborted){pending.delete(url);job=null}
    if(!job){
      job={controller:new AbortController(),users:new Set(),promise:null};
      job.promise=(async()=>{
        const existing=await read(url);if(existing)return existing;
        const response=await fetch(fetchUrl(url),{cache:'force-cache',credentials:'omit',signal:job.controller.signal,priority:options.priority||'low'});
        if(!response.ok||Number(response.headers.get('content-length'))>fileLimit)throw new Error('Gift artwork is unavailable');
        const blob=await response.blob();if(!blob.size||blob.size>fileLimit)throw new Error('Gift artwork is unavailable');
        if(job.controller.signal.aborted)throw abortError();
        await store(url,blob,options.background===true);return blob;
      })().finally(()=>{if(pending.get(url)===job)pending.delete(url)});
      pending.set(url,job);
    }
    const token={},signal=options.signal;job.users.add(token);
    return new Promise((resolve,reject)=>{
      let done=false;
      const finish=(error,value)=>{if(done)return;done=true;signal?.removeEventListener('abort',cancel);job.users.delete(token);if(!job.users.size&&pending.get(url)===job)job.controller.abort();error?reject(error):resolve(value)};
      const cancel=()=>finish(abortError());
      job.promise.then(value=>finish(null,value),error=>finish(error));
      if(signal?.aborted){cancel();return}
      signal?.addEventListener('abort',cancel,{once:true});
    });
  }
  const paused=()=>!foreground||!connected||document.hidden||navigator.onLine===false||calls.size>0||held.size>0;
  function schedule(delay=150){clearTimeout(timer);timer=setTimeout(pump,delay)}
  function resume(){
    for(const url of failed)if(catalog.has(url)&&running?.url!==url&&!queue.some(item=>item.url===url))queue.push({url,attempt:0,after:0});
    failed.clear();schedule();
  }
  function pause(){clearTimeout(timer);timer=null;if(running&&!held.has(running.url))running.controller.abort()}
  async function pump(){
    timer=null;if(running||paused()||!queue.length)return;
    if(!await open()||paused()||running)return;
    const now=Date.now(),index=queue.findIndex(item=>item.after<=now);
    if(index<0){schedule(Math.max(150,Math.min(...queue.map(item=>item.after))-now));return}
    const item=queue.splice(index,1)[0],controller=new AbortController(),epoch=generation;
    running={url:item.url,controller};
    try{await load(item.url,{signal:controller.signal,background:true})}
    catch(error){
      if(epoch===generation){
        if(error?.name==='AbortError'){item.after=0;queue.unshift(item)}
        else if(++item.attempt<3){item.after=Date.now()+1000*2**(item.attempt-1);queue.push(item)}
        else failed.add(item.url);
      }
    }finally{running=null;if(!paused()&&queue.length)schedule()}
  }
  function catalogAssets(gifts){
    const urls=new Set(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    for(const gift of gifts){
      if(!gift||typeof gift!=='object')continue;
      const cover=typeof giftStillResource==='function'?giftStillResource(gift.name,gift.mediaUrl,gift.coverUrl):gift.coverUrl;
      const motion=typeof giftMotionUrl==='function'?giftMotionUrl(gift.name,gift.mediaUrl):gift.mediaUrl;
      // The native controller schedules VAP gifts itself. Fetching their WebM
      // fallback here would double both bandwidth and disk use unnecessarily.
      if(!reduced&&!(window.ZIMI_NATIVE_GIFTS===true&&gift.animation)&&key(motion))urls.add(key(motion));
      if(cover&&cover!==motion&&key(cover))urls.add(key(cover));
    }
    return urls;
  }
  function updateCatalog(gifts){
    const next=catalogAssets(Array.isArray(gifts)?gifts:[]);
    if(next.size===catalog.size&&[...next].every(url=>catalog.has(url))){if(!paused())schedule();return}
    generation++;catalog=next;failed.clear();queue=[...next].map(url=>({url,attempt:0,after:0}));
    if(running&&!next.has(running.url))running.controller.abort();
    // Remove superseded URLs only after receiving the current server catalog.
    void locked(async()=>{
      const cache=await open();if(!cache)return;
      for(const url of entries.keys())if(!next.has(url)&&!held.has(url)){await cache.delete(url);entries.delete(url)}
      await saveIndex(cache);
    }).catch(()=>{});
    schedule();
  }
  function hold(media){
    const url=key(media);if(url)held.set(url,(held.get(url)||0)+1);pause();let released=false;
    return ()=>{if(released)return;released=true;if(url){const count=(held.get(url)||1)-1;count?held.set(url,count):held.delete(url)}if(!paused())schedule()};
  }
  if(typeof Native!=='undefined'){
    Native.on('data.catalog',data=>updateCatalog(data.gifts));
    Native.on('app.background',()=>{foreground=false;pause()});
    Native.on('app.foreground',()=>{foreground=true;resume()});
    Native.on('connection.status',data=>{
      if(data.checking)return;
      const before=connected;connected=data.connected===true;
      if(!connected)pause();else if(!before)resume();
    });
    for(const event of ['call.created','call.connected','call.incoming','verify.connected'])Native.on(event,data=>{calls.add(data.callId||'pending');pause()});
    for(const event of ['call.ended','call.failed','verify.ended'])Native.on(event,data=>{calls.delete(data.callId||'pending');if(!paused())schedule()});
    for(const event of ['session.none','session.restoring','session.expired'])Native.on(event,()=>{
      generation++;catalog=new Set();queue=[];failed.clear();calls.clear();clearTimeout(timer);timer=null;
      running?.controller.abort();
    });
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else resume()});
  window.addEventListener('offline',pause);window.addEventListener('online',resume);
  return {read,load,hold,updateCatalog,isPending:media=>{const job=pending.get(key(media));return !!job&&!job.controller.signal.aborted},
    stats:()=>({entries:entries.size,bytes:[...entries.values()].reduce((sum,entry)=>sum+entry.bytes,0),limitBytes:limit,queued:queue.length,downloading:!!running})};
})();
