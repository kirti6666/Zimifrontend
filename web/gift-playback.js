/* Keep original gift bytes cached and each playback image alive outside screen
   redraws. Calls and conversations share presentation, never financial state. */
function giftIsVideo(media){try{return /\.(?:mp4|webm)$/i.test(new URL(media).pathname)}catch{return false}}
function giftIsGif(media){try{return /\.gif$/i.test(new URL(media).pathname)}catch{return false}}
const GIFT_PLAYBACK_RATE=1.25;
// Extensionless CDN/signed URLs also need byte inspection: they may contain
// an animated image. Only known still formats can safely stream unmodified.
function giftIsAnimatedImage(media){try{const url=new URL(media);return !giftIsVideo(media)&&!(/\.(?:jpe?g|png|svg|bmp)$/i.test(url.pathname)&&['http:','https:'].includes(url.protocol))}catch{return false}}
window.ZimiGiftPlayback=(()=>{
  const artwork=new Map(),warmImages=new Map(),maxBytes=64*1024*1024,maxEntries=3;
  // Loading belongs to the listed gift, never the full-screen animation layer.
  // Shared leases keep a selected download and its playback indicator in sync.
  const loading=new Map(),loadingSelector='[data-gift-loading-media]';
  function paintLoading(root=document){
    const paint=node=>{node.hidden=!loading.has(node.dataset.giftLoadingMedia)};
    if(root.nodeType===1&&root.matches(loadingSelector))paint(root);
    root.querySelectorAll?.(loadingSelector).forEach(paint);
  }
  const loadingObserver=new MutationObserver(changes=>{
    for(const change of changes)for(const node of change.addedNodes)if(node.nodeType===1)paintLoading(node);
  });
  function trackLoading(media){
    if(!media)return ()=>{};
    let owners=loading.get(media);
    if(!owners){owners=new Set();loading.set(media,owners)}
    const token={};owners.add(token);
    paintLoading();
    loadingObserver.observe(document.body,{childList:true,subtree:true});
    return ()=>{
      if(loading.get(media)!==owners||!owners.delete(token))return;
      if(!owners.size)loading.delete(media);
      paintLoading();
      if(!loading.size)loadingObserver.disconnect();
    };
  }
  function loadingIndicator(media){
    if(!media)return '';
    const safe=String(media).replace(/[&"<>]/g,c=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
    return '<span class="zg-gift-loading" data-gift-loading data-gift-loading-media="'+safe+'" role="status" aria-label="Loading gift" aria-busy="true"'+(loading.has(media)?'':' hidden')+'><svg class="zg-loading-spinner" viewBox="0 0 32 32" fill="none" aria-hidden="true"><circle cx="16" cy="16" r="12" stroke-width="3"/><circle cx="16" cy="16" r="12" stroke-width="3" stroke-dasharray="24 76" stroke-linecap="round"/></svg></span>';
  }
  /* Android builds with the native player (window.ZIMI_NATIVE_GIFTS) draw a
     catalog gift's transparent VAP version above the page with the hardware
     decoder. The app only plays files from its own catalog copy, named here by
     media URL. This queue keeps identity, order and timing; any native failure
     before the first frame falls back to the page's own WebM/MP4/image copy. */
  const nativeHandlers=new Map();let nativeSequence=0;
  function nativeMedia(media){
    if(window.ZIMI_NATIVE_GIFTS!==true||!media||matchMedia('(prefers-reduced-motion: reduce)').matches)return '';
    try{
      const href=new URL(media).href;if(new URL(href).protocol!=='https:')return '';
      const gifts=typeof Home!=='undefined'&&Array.isArray(Home.gifts)?Home.gifts:[];
      return gifts.some(gift=>gift?.animation&&giftSourceUrl(gift.mediaUrl)===href)?href:'';
    }catch{return ''}
  }
  if(typeof Native!=='undefined')Native.on('gift.playback',data=>{if(data&&typeof data.playId==='string')nativeHandlers.get(data.playId)?.(data)});
  function fetchSource(media){
    // Older immutable CDN responses were cached before gift CORS was enabled.
    // One stable version refreshes those headers without a per-play download.
    // Existing queries may be signed and must remain byte-for-byte unchanged.
    try{const url=new URL(media);if(['https:','http:'].includes(url.protocol)&&!url.search){url.searchParams.set('binzoGiftCache','2');return url.href}}catch{}
    return media;
  }
  function networkSource(media,identity){
    const url=new URL(fetchSource(media));
    url.hash='binzoGiftPlayback='+encodeURIComponent(identity||crypto.randomUUID());return url.href;
  }
  function isNetwork(media){try{return ['http:','https:'].includes(new URL(media).protocol)}catch{return false}}
  function motionImage(item){
    const current=item.image?.currentSrc;
    if(!current||!item.motionSource)return false;
    // Chromium may retain the first subscriber's fragment when two transfer
    // images share one in-flight HTTP resource. Fragments never identify bytes.
    return item.progressive?current.split('#')[0]===item.motionSource.split('#')[0]:current===item.motionSource;
  }
  function stopUnusedWarm(media){
    const entry=artwork.get(media);
    if(entry&&!entry.ready&&!entry.users){entry.warm=false;artwork.delete(media);entry.controller.abort()}
    const image=warmImages.get(media);if(image?.image){warmImages.delete(media);image.finish(false)}
  }
  function trim(){
    let bytes=[...artwork.values()].reduce((total,value)=>total+value.bytes,0);
    for(const [key,entry] of artwork){
      if(artwork.size<=maxEntries&&bytes<=maxBytes)break;
      if(entry.users)continue;
      artwork.delete(key);bytes-=entry.bytes;
      if(!entry.ready)entry.controller.abort();
    }
  }
  function originalFile(media,retain=false,completedImage=false,cachedBlob=null){
    let entry=artwork.get(media);
    if(entry){artwork.delete(media);artwork.set(media,entry)}
    else{
      entry={bytes:0,users:0,warm:false,ready:false,controller:new AbortController(),promise:null};
      entry.promise=(async()=>{
        let blob=cachedBlob;
        if(!blob&&window.ZimiGiftCache&&isNetwork(media))blob=await ZimiGiftCache.load(media,{signal:entry.controller.signal,priority:retain?'auto':'low'});
        if(!blob){
          const response=await fetch(fetchSource(media),{cache:'force-cache',credentials:'omit',signal:entry.controller.signal,priority:retain?'auto':'low'});
          if(!response.ok||Number(response.headers.get('content-length'))>maxBytes)throw new Error('Gift artwork is unavailable');
          blob=await response.blob();
        }
        if(!blob.size||blob.size>maxBytes)throw new Error('Gift artwork is unavailable');
        entry.bytes=blob.size;entry.ready=true;trim();return blob;
      })().catch(error=>{if(artwork.get(media)===entry)artwork.delete(media);throw error});
      artwork.set(media,entry);
    }
    if(completedImage)entry.completedImage=true;
    if(retain){entry.users++;entry.warm=false}else entry.warm=true;
    trim();
    if(!retain)return entry.promise;
    let released=false;
    return {promise:entry.promise,release:()=>{
      if(released)return;released=true;entry.users--;
      if(!entry.ready&&!entry.users&&!entry.warm){
        if(artwork.get(media)===entry)artwork.delete(media);
        entry.controller.abort();
      }
      trim();
    }};
  }
  function warmImage(media){
    let entry=warmImages.get(media);
    if(entry){warmImages.delete(media);warmImages.set(media,entry);return entry.promise}
    entry={image:new Image(),promise:null,finish:null};
    entry.promise=new Promise(resolve=>{
      entry.finish=ready=>{
        if(!entry.image)return;
        entry.image.onload=entry.image.onerror=null;entry.image.removeAttribute('src');entry.image=null;resolve(ready);
        if(!ready&&warmImages.get(media)===entry)warmImages.delete(media);
      };
      entry.image.decoding='async';entry.image.onload=()=>entry.finish(true);entry.image.onerror=()=>entry.finish(false);entry.image.src=media;
    });
    warmImages.set(media,entry);
    while(warmImages.size>maxEntries){const [key,old]=warmImages.entries().next().value;warmImages.delete(key);old.finish(false)}
    return entry.promise;
  }
  function preload(media){
    if(!media)return Promise.resolve(false);
    // The native copy is smaller than the WebM and is what will play.
    const native=nativeMedia(media);
    if(native){Native.send('gift.preload',{mediaUrl:native});return Promise.resolve(true)}
    const video=giftIsVideo(media);
    if((video||giftIsAnimatedImage(media))&&matchMedia('(prefers-reduced-motion: reduce)').matches)return Promise.resolve(false);
    // Selecting another gift must not leave several large originals downloading
    // on the call's connection. Active/queued consumers hold explicit leases.
    for(const [key,entry] of artwork)if(key!==media&&!entry.ready&&entry.warm){
      entry.warm=false;
      if(!entry.users){artwork.delete(key);entry.controller.abort()}
    }
    for(const [key,entry] of warmImages)if(key!==media&&entry.image){warmImages.delete(key);entry.finish(false)}
    const done=trackLoading(media);
    // Prepare the one-play image while the gift is selected, so Send can reuse
    // both the original bytes and the retimed copy without another scan.
    const ready=warmImages.has(media)?warmImage(media):originalFile(media).then(async blob=>{if(!video)await playOnce(blob);return true},error=>video||giftIsAnimatedImage(media)||error?.name==='AbortError'?false:warmImage(media));
    return ready.catch(()=>false).finally(done);
  }
  function duration(value,fallback=6400){
    const time=Number(value);
    return Number.isSafeInteger(time)&&time>0?Math.max(100,Math.min(time,600000)):fallback;
  }
  const knownDuration=value=>{const time=Number(value);return Number.isSafeInteger(time)&&time>0};
  /* Play one complete cycle at 1.25x. Only loop and frame-delay metadata is
     patched; compressed pixels, transparency and dimensions remain intact.
     Cumulative rounding keeps long GIFs accurate at their 10 ms granularity. */
  const animationHead=256*1024,playOnceGif=[...'PLAYONCE1.0'].map(letter=>letter.charCodeAt(0)),playOnceFiles=new WeakMap();
  function animation(bytes,whole){
    const text=(at,length)=>String.fromCharCode(...bytes.subarray(at,at+length));
    let ideal=0,emitted=0;
    const frame=(ms,unit=1,minimum=11)=>{ideal+=(ms<=10?100:ms)/GIFT_PLAYBACK_RATE;const time=Math.max(minimum,Math.round(ideal/unit)*unit-emitted);emitted+=time;return time};
    if(bytes.length>=12&&text(0,4)==='RIFF'&&text(8,4)==='WEBP'){
      // Only an extended WebP with its animation flag has frames to time.
      if(bytes.length<21||text(12,4)!=='VP8X'||!(bytes[20]&2))return {patches:[],animated:false,partial:false};
      if(!whole)return {animated:true,partial:true};
      const end=8+((bytes[4]|bytes[5]<<8|bytes[6]<<16|bytes[7]<<24)>>>0);
      if(end>bytes.length)throw new Error('Incomplete gift animation');
      const patches=[];let at=12,loop=-1,frames=0,durationMs=0;
      while(at+8<=end){
        const type=text(at,4),size=(bytes[at+4]|bytes[at+5]<<8|bytes[at+6]<<16|bytes[at+7]<<24)>>>0,body=at+8;
        if(type==='ANIM'&&size>=6&&body+6<=end)loop=body+4;
        if(body+size>end)throw new Error('Incomplete gift animation');
        if(type==='ANMF'){
          if(size<16)throw new Error('Invalid gift animation frame');
          const time=frame(bytes[body+12]|bytes[body+13]<<8|bytes[body+14]<<16);
          patches.push({at:body+12,bytes:[time&255,time>>8&255,time>>16&255]});frames++;durationMs+=time;
        }
        at=body+size+(size&1);
      }
      if(at!==end||loop<0||!frames)throw new Error('Invalid gift animation timeline');
      patches.push({at:loop,bytes:[1,0]});
      return {patches,animated:true,durationMs};
    }
    if(bytes.length>=13&&/^GIF8[79]a$/.test(text(0,6))){
      // A GIF without a loop extension plays once, so its identifier is renamed.
      if(!whole)return {animated:true,partial:true};
      const patches=[];let at=13,frames=0,durationMs=0,delay=100,delayAt=-1,ended=false;
      if(bytes[10]&0x80)at+=3*(2<<(bytes[10]&7));
      const blocks=()=>{while(at<bytes.length){const size=bytes[at++];if(!size)return true;at+=size}return false};
      while(at<bytes.length){
        const marker=bytes[at++];
        if(marker===0x3b){ended=true;break}
        if(marker===0x21){
          const label=bytes[at++];
          if(label===0xf9&&bytes[at]===4&&at+3<bytes.length){const centiseconds=bytes[at+2]|bytes[at+3]<<8;delay=centiseconds<2?100:centiseconds*10;delayAt=at+2}
          else if(label===0xff&&bytes[at]===11&&at+12<=bytes.length&&/^(?:NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(text(at+1,11)))patches.push({at:at+1,bytes:playOnceGif});
          if(!blocks())break;
          continue;
        }
        if(marker!==0x2c||at+9>bytes.length)break;
        const imageAt=at-1,packed=bytes[at+8];at+=9;
        if(packed&0x80)at+=3*(2<<(packed&7));
        at++;
        if(!blocks())break;
        const time=frame(delay,10,20),centiseconds=time/10;
        patches.push(delayAt>=0?{at:delayAt,bytes:[centiseconds&255,centiseconds>>8&255]}:{at:imageAt,remove:0,bytes:[0x21,0xf9,4,0,centiseconds&255,centiseconds>>8&255,0,0]});
        frames++;durationMs+=time;delay=100;delayAt=-1;
      }
      if(!ended||!frames)throw new Error('Incomplete gift animation');
      return frames>1?{patches,animated:true,durationMs}:{patches:[],animated:false};
    }
    return null;
  }
  function playOnce(blob){
    const known=playOnceFiles.get(blob);
    if(known)return known;
    const promise=(async()=>{
        // Read the head first: only an animation that needs it reads the whole file.
        const whole=blob.size<=animationHead;
        let info=animation(new Uint8Array(await(whole?blob:blob.slice(0,animationHead)).arrayBuffer()),whole);
        if(info?.animated&&!whole)info=animation(new Uint8Array(await blob.arrayBuffer()),true);
        if(!info)return {blob};
        const parts=[];let at=0;
        for(const patch of info.patches.sort((a,b)=>a.at-b.at)){parts.push(blob.slice(at,patch.at),new Uint8Array(patch.bytes));at=patch.at+(patch.remove??patch.bytes.length)}
        return {blob:parts.length?new Blob([...parts,blob.slice(at)],{type:blob.type}):blob,durationMs:info.durationMs,animated:info.animated};
    })();
    playOnceFiles.set(blob,promise);
    return promise;
  }
  function create(options){
    const queue=[],identities=new Map(),history=[];
    // Flood protection: animations are visual only, so the oldest waiting ones
    // are skipped. Receipts, wallets and counts never depend on playback.
    const maxQueued=Number.isSafeInteger(options.maxQueued)&&options.maxQueued>0?options.maxQueued:12;
    let active=null,portal=null,timer=null,loadingTimer=null;
    const keys=data=>[data.requestId&&'request:'+data.requestId,data.transferId&&'transfer:'+data.transferId].filter(Boolean);
    function remember(item,aliases=keys(item)){
      for(const key of aliases){identities.set(key,item);item.aliases.add(key)}
      if(!history.includes(item))history.push(item);
      // Keep completed aliases for late confirmations and same-request retries.
      while(history.length>500){
        const index=history.findIndex(value=>value!==active&&!queue.includes(value));
        if(index<0)break;
        const [old]=history.splice(index,1);
        for(const key of old.aliases)if(identities.get(key)===old)identities.delete(key);
      }
    }
    function release(item){
      if(item?.frameRequest)cancelAnimationFrame(item.frameRequest);
      stopNative(item);
      stopVideo(item);
      item?.releaseFile?.();item?.releaseWarm?.();item?.releaseCache?.();
      if(item){item.releaseFile=null;item.releaseWarm=null;item.releaseCache=null}
      if(item?.image){item.image.onload=null;item.image.onerror=null;item.image.removeAttribute('src');item.image=null}
      if(item?.objectUrl){URL.revokeObjectURL(item.objectUrl);item.objectUrl=null}
      if(item){clearFeedback(item);item.art=null}
    }
    function stopVideo(item){
      const video=item?.video;
      if(!video)return;
      if(item.videoFrame!==undefined){
        if(item.videoUsesFrameCallback&&video.cancelVideoFrameCallback)video.cancelVideoFrameCallback(item.videoFrame);
        else cancelAnimationFrame(item.videoFrame);
        item.videoFrame=undefined;
      }
      video.onloadeddata=video.onended=video.onerror=null;
      video.pause();video.removeAttribute('src');video.load();
      item.renderer?.destroy();item.canvas?.remove();video.remove();
      item.renderer=item.video=item.canvas=null;
    }
    function clearFeedback(item){
      item.releaseLoading?.();item.releaseLoading=null;
    }
    function clear(reset=false){
      clearTimeout(timer);clearTimeout(loadingTimer);timer=loadingTimer=null;
      if(active){active.state='cancelled';release(active)}
      queue.forEach(item=>{item.state='cancelled';release(item)});active=null;queue.length=0;portal?.remove();portal=null;
      if(reset){identities.clear();history.length=0}
      options.onClear?.();
    }
    function position(){
      if(!portal)return;
      const bounds=options.bounds?.()||document.querySelector('.app')?.getBoundingClientRect();
      if(!bounds||bounds.width<1||bounds.height<1){portal.hidden=true;if(active?.native)nativeLayout(active,{x:0,y:0,width:0,height:0},true);return}
      const viewport=window.visualViewport;
      const left=Math.max(bounds.left,viewport?.offsetLeft||0),top=Math.max(bounds.top,viewport?.offsetTop||0);
      const right=Math.min(bounds.right,(viewport?.offsetLeft||0)+(viewport?.width||innerWidth));
      const bottom=Math.min(bounds.bottom,(viewport?.offsetTop||0)+(viewport?.height||innerHeight));
      Object.assign(portal.style,{left:left+'px',top:top+'px',width:Math.max(0,right-left)+'px',height:Math.max(0,bottom-top)+'px'});
      portal.hidden=!!options.obstructed?.()||right<=left||bottom<=top;
      if(active?.native)nativeLayout(active,{x:left,y:top,width:Math.max(0,right-left),height:Math.max(0,bottom-top)},portal.hidden);
    }
    // The native layer follows the portal's box and hides with it (sheets, dialogs).
    function nativeLayout(item,rect,hidden){
      const layout={rect,viewport:{width:innerWidth,height:innerHeight},hidden:!!hidden},key=JSON.stringify(layout);
      if(item.native.key===key)return;
      item.native.key=key;item.native.layout=layout;
      if(item.native.sent)Native.send('gift.layout',{playId:item.native.playId,...layout});
    }
    function startNative(item,media){
      const playId='gift-'+(++nativeSequence)+'-'+Date.now().toString(36);
      item.native={playId,media,sent:false,started:false,key:'',layout:null};
      nativeHandlers.set(playId,data=>nativeEvent(item,data));
      position();
      const layout=item.native.layout||{rect:{x:0,y:0,width:innerWidth,height:innerHeight},viewport:{width:innerWidth,height:innerHeight},hidden:!!portal?.hidden};
      item.native.sent=true;
      Native.send('gift.play',{playId,mediaUrl:media,...layout,context:options.context==='call'?'call':'chat'});
    }
    function stopNative(item,send=true){
      const native=item?.native;if(!native)return;
      item.native=null;nativeHandlers.delete(native.playId);
      if(send&&native.sent)Native.send('gift.stop',{playId:native.playId});
    }
    function nativeEvent(item,data){
      const native=item.native;
      if(active!==item||!native||data.playId!==native.playId)return;
      if(data.type==='started'){
        native.started=true;
        if(Number.isSafeInteger(data.durationMs)&&data.durationMs>0)item.durationMs=data.durationMs;
        if(portal){portal.dataset.renderer='native';if(typeof data.quality==='string')portal.dataset.quality=data.quality}
        clearFeedback(item);play(item);
      }else if(data.type==='ended'){native.sent=false;finish(item)}
      else if(data.type==='error'){
        const started=native.started||data.started===true;
        stopNative(item,false);
        if(started){finish(item);return}
        // A call gift whose smaller native file is still downloading after the
        // app's wait would only arrive later as the larger WebM, on the call's
        // own connection. The app keeps its download for the next send.
        if(data.code==='download-timeout'&&options.context==='call'){finish(item);return}
        // No native frame was shown: play the page's own copy instead.
        if(portal)portal.dataset.renderer='web';
        startWeb(item,false);
      }
    }
    function startWeb(item,reducedGif){
      if(reducedGif)videoStill(item,true);
      else if(giftIsVideo(item.media))videoSource(item);
      else if(item.media)source(item);
      else play(item);
    }
    function finish(item,advance=true){
      if(active!==item)return;
      clearTimeout(timer);clearTimeout(loadingTimer);timer=loadingTimer=null;
      item.state='done';release(item);portal?.remove();portal=null;active=null;
      options.onFinish?.(item);if(advance)next();
    }
    async function source(item){
      let lease;
      try{
        const cached=artwork.get(item.media);
        // A fresh app process has no warm Blobs. Read the persistent original
        // before choosing the streaming path, so offline first plays work too.
        const diskBlob=window.ZimiGiftCache&&!cached?.ready&&isNetwork(item.media)?await ZimiGiftCache.read(item.media):null;
        if(active!==item)return;
        if(!giftIsAnimatedImage(item.media)&&isNetwork(item.media)&&!cached?.ready&&!cached?.completedImage&&!diskBlob&&!window.ZimiGiftCache?.isPending(item.media)){
          item.releaseWarm?.();item.releaseWarm=null;
          // Known static images can paint while loading. Animated and unknown
          // formats wait for complete bytes so the loop/timing patch is applied
          // before their first frame. Stop unused static selection fetches.
          stopUnusedWarm(item.media);
          item.progressive=true;item.motionSource=networkSource(item.media,item.transferId||item.requestId);
          item.image.crossOrigin='anonymous';item.image.fetchPriority='high';item.image.src=item.motionSource;
          stream(item);return;
        }
        lease=originalFile(item.media,true,false,diskBlob);item.releaseFile=lease.release;
        // Acquire the active lease before releasing the queued one. A pending
        // fill from a fully loaded original must survive this handoff.
        item.releaseWarm?.();item.releaseWarm=null;
        const blob=await lease.promise;
        if(active!==item)return;
        // Complete encoded bytes let us enforce one faster cycle even on a
        // first download. No frame decoding, resizing or re-encoding occurs.
        const once=await playOnce(blob);
        if(active!==item)return;
        if(once.animated&&matchMedia('(prefers-reduced-motion: reduce)').matches){videoStill(item,true);return}
        item.fileDurationMs=once.durationMs;
        item.objectUrl=URL.createObjectURL(once.blob);item.motionSource=item.objectUrl;item.image.src=item.objectUrl;
      }catch(error){
        if(active!==item)return;
        if(error?.name==='AbortError'){finish(item);return}
        // An image-only host cannot expose timing bytes for safe one-play
        // rendering. Keep a static gift cover instead of an uncontrolled loop.
        if(giftIsAnimatedImage(item.media)){videoStill(item,true);return}
        // Public hosts may allow image loading without fetch CORS. Preserve
        // signed URLs and give unsigned playback a fresh resource identity.
        const media=isNetwork(item.media)?networkSource(item.media,item.transferId||item.requestId):item.media;
        item.motionSource=media;item.image.src=media;
        if(isNetwork(media))stream(item);
      }finally{lease?.release();if(item.releaseFile===lease?.release)item.releaseFile=null}
    }
    // A network image paints its frames as their bytes arrive, so the gift is
    // already playing: its one play starts with the first painted frame, not
    // when the download completes (see play and image.onload).
    function stream(item){
      item.streamed=true;
      const incoming=()=>{
        if(active!==item||!item.image)return;
        if(motionImage(item)&&item.image.naturalWidth){clearFeedback(item);item.frameRequest=null;play(item)}
        else item.frameRequest=requestAnimationFrame(incoming);
      };
      item.frameRequest=requestAnimationFrame(incoming);
    }
    function videoStill(item,staticPosterOnly=false){
      if(active!==item)return;
      // Never start another visual cycle after any real frame has played.
      if(item.at){finish(item);return}
      stopVideo(item);
      if(item.image){item.image.onload=item.image.onerror=null;item.image.removeAttribute('src');item.image.remove();item.image=null}
      if(item.poster&&!giftIsVideo(item.poster)&&(!staticPosterOnly||item.poster!==item.media&&!giftIsGif(item.poster))){
        const image=item.image=document.createElement('img');
        image.className=options.imageClass||'';image.alt='';image.src=item.poster;
        item.art.appendChild(image);
      }else{
        const emoji=document.createElement('span');emoji.textContent=item.emoji||'🎁';item.art.appendChild(emoji);
      }
      item.durationMs=2400;
      play(item);
    }
    async function videoSource(item){
      if(matchMedia('(prefers-reduced-motion: reduce)').matches){videoStill(item);return}
      const lease=originalFile(item.media,true);item.releaseFile=lease.release;
      item.releaseWarm?.();item.releaseWarm=null;
      try{
        const blob=await lease.promise;
        if(active!==item)return;
        const video=item.video=document.createElement('video');
        video.muted=true;video.playsInline=true;video.preload='auto';video.loop=false;video.defaultPlaybackRate=video.playbackRate=GIFT_PLAYBACK_RATE;
        video.onerror=()=>videoStill(item);
        video.onended=()=>finish(item);
        video.onloadeddata=()=>{
          video.onloadeddata=null;
          if(active!==item)return;
          try{
            // Admin-processed WebM already contains its alpha channel. Let the
            // video compositor preserve it, including legitimate green art;
            // only legacy MP4 sources need the runtime chroma-key pass.
            // A WebView whose decoder drops the alpha channel shows the WebM's
            // opaque green border instead: key that file like a legacy MP4.
            const nativeAlpha=/\.webm$/i.test(new URL(item.media).pathname)&&!giftAlphaIgnored(video);
            const surface=nativeAlpha?video:(item.canvas=document.createElement('canvas'));
            surface.className=options.imageClass||'';
            surface.dataset.mediaUrl=item.media;surface.dataset.transferId=item.transferId||item.requestId||'';
            if(!nativeAlpha){item.renderer=createGiftVideoRenderer(surface,video);item.renderer.draw()}
            if(Number.isFinite(video.duration)&&video.duration>0)item.durationMs=Math.ceil(video.duration*1000/GIFT_PLAYBACK_RATE);
            item.art.appendChild(surface);
            play(item);
          }catch{videoStill(item)}
        };
        item.objectUrl=URL.createObjectURL(blob);video.src=item.objectUrl;
      }catch{videoStill(item)}
      finally{lease.release();if(item.releaseFile===lease.release)item.releaseFile=null}
    }
    function startVideo(item){
      const video=item.video;
      if(!item.renderer){
        // Native alpha playback needs no canvas, texture uploads or JS frame
        // callbacks. The decoded video's ended event retains its full timing.
        video.play().catch(()=>{if(item.video===video)videoStill(item)});return;
      }
      const decodedFrame=()=>{
        const count=video.getVideoPlaybackQuality?.().totalVideoFrames||video.webkitDecodedFrameCount;
        return Number.isFinite(count)&&count>0?count:video.currentTime;
      };
      let lastFrame=decodedFrame();
      item.videoUsesFrameCallback=typeof video.requestVideoFrameCallback==='function';
      const tick=()=>{
        if(active!==item||item.video!==video)return;
        try{
          // Older WebViews fall back to display ticks. Reuse the last GPU frame
          // until the decoder advances instead of uploading 24fps video at 60Hz.
          const frame=item.videoUsesFrameCallback?video.currentTime:decodedFrame();
          if(!video.paused&&!video.ended&&video.readyState>=2&&(item.videoUsesFrameCallback||frame!==lastFrame)){item.renderer.draw();lastFrame=frame}
        }catch{videoStill(item);return}
        schedule();
      };
      function schedule(){
        item.videoFrame=item.videoUsesFrameCallback?video.requestVideoFrameCallback(tick):requestAnimationFrame(tick);
      }
      video.play().then(()=>{if(active===item&&item.video===video)schedule()},()=>{if(item.video===video)videoStill(item)});
    }
    async function cacheCompleted(item){
      if(item.cacheFillStarted||item.corsRetried)return;
      item.cacheFillStarted=true;
      // Anonymous image loading and this fetch share the same stable HTTP cache
      // entry. Keep the displayed network image alive; only later gifts use a
      // fresh Blob URL, so filling the byte cache never restarts this animation.
      const lease=originalFile(item.media,true,true);item.releaseFile=lease.release;
      try{
        const blob=await lease.promise;
        // A streamed gift without a duration ends one file timeline after it started.
        if(item.guessed&&active===item){
          const once=await playOnce(blob);
          if(item.guessed&&active===item&&once.durationMs){item.guessed=false;item.durationMs=duration(once.durationMs);arm(item)}
        }
      }catch{}
      finally{lease.release();if(item.releaseFile===lease.release)item.releaseFile=null}
    }
    function play(item){
      if(active!==item||item.at)return;
      item.ready=true;
      clearFeedback(item);
      if(!options.available(item)){clear();return}
      // Preparation and a stalled download never consume a gift's playback.
      // A stream that is already painting keeps its load watchdog until it ends.
      if(!item.streamed||item.image?.complete){clearTimeout(loadingTimer);loadingTimer=null}
      // A native animation is already running: an obstruction hides it instead.
      if(options.obstructed?.()&&!item.native)return;
      const timeline=knownDuration(item.fileDurationMs)?item.fileDurationMs:item.durationMs;
      item.guessed=!knownDuration(timeline);
      item.at=Date.now();item.durationMs=duration(timeline,item.media?6400:2400);item.state='playing';
      portal.dataset.state='playing';portal.dataset.startedAt=String(item.at);position();
      arm(item);
      options.onStart?.(item);
      if(item.video)startVideo(item);
    }
    function arm(item){
      clearTimeout(timer);
      // Video's ended event owns normal completion. A separate stall watchdog
      // leaves room for decoder buffering without truncating the final frames.
      // An image plays once: one timeline from the moment it started.
      const life=item.video||item.native?Math.max(10000,item.durationMs+5000):Math.max(0,item.at+item.durationMs-Date.now());
      item.timer=timer=setTimeout(()=>{
        // Frames still arriving mean the first cycle has not finished yet;
        // the completed download ends it (image.onload) instead of a new cycle.
        if(active===item&&item.streamed&&item.image&&!item.image.complete){item.awaitingLoad=true;return}
        finish(item);
      },life);
    }
    function next(){
      if(active||!queue.length)return;
      if(!options.available(queue[0])){clear();return}
      if(options.obstructed?.())return;
      const item=queue.shift();active=item;item.state='loading';
      item.releaseLoading=trackLoading(item.media);
      item.releaseCache=window.ZimiGiftCache?.hold(item.media);
      const reducedGif=(giftIsGif(item.media)||giftIsAnimatedImage(item.media)&&item.poster&&item.poster!==item.media)&&matchMedia('(prefers-reduced-motion: reduce)').matches;
      portal=document.createElement('div');portal.id=options.id;portal.className='zg-playback-portal '+(options.className||'');
      portal.setAttribute('aria-hidden','true');portal.dataset.state='loading';portal.dataset.transferId=item.transferId||item.requestId||'';
      portal.dataset.provisional=String(!!item.provisional);
      const art=options.artClass?document.createElement('div'):portal;
      item.art=art;
      if(art!==portal){art.className=options.artClass;portal.appendChild(art)}
      if(item.media&&!giftIsVideo(item.media)&&!reducedGif){
        const image=item.image=document.createElement('img');
        image.className=options.imageClass||'';image.alt='';image.draggable=false;image.decoding='async';
        image.dataset.transferId=item.transferId||item.requestId||'';image.dataset.mediaUrl=item.media;
        image.onload=()=>{
          if(active!==item)return;
          if(motionImage(item)&&image.complete&&image.naturalWidth){
            if(item.at){clearTimeout(loadingTimer);loadingTimer=null}
            // Its last frames arrived after its timeline: the one play is over.
            // Chromium would otherwise restart a smooth second cycle right now.
            if(item.awaitingLoad)finish(item);else play(item);
            if(item.progressive&&(active===item||item.state==='done'))cacheCompleted(item);
          }
        };
        image.onerror=()=>{
          if(active!==item||!item.motionSource||image.getAttribute('src')!==item.motionSource)return;
          if(giftIsAnimatedImage(item.media)){videoStill(item,true);return}
          if(item.progressive&&!item.corsRetried){item.corsRetried=true;image.removeAttribute('crossorigin');image.src=item.motionSource;return}
          finish(item);
        };
        art.appendChild(image);
      }
      if(!item.media){
        const emoji=document.createElement('span');emoji.textContent=item.emoji||'🎁';art.appendChild(emoji);
      }
      document.body.appendChild(portal);position();options.onLoading?.(item);
      loadingTimer=setTimeout(()=>finish(item),60000);
      const native=reducedGif?'':nativeMedia(item.media);
      if(native){portal.dataset.renderer='native';startNative(item,native)}
      else startWeb(item,reducedGif);
      warmNext();
    }
    function warmNext(){
      const item=queue[0];if(!item?.media||item.releaseWarm)return;
      const native=nativeMedia(item.media);
      if(native){if(!item.nativeWarm){item.nativeWarm=true;Native.send('gift.preload',{mediaUrl:native})}return}
      // Do not fetch a second cold copy while the active image is streaming.
      // Completed originals remain pinned for the next queued transfer.
      const cached=artwork.get(item.media);
      if(isNetwork(item.media)&&!cached?.ready&&!cached?.completedImage)return;
      const lease=originalFile(item.media,true);item.releaseWarm=lease.release;
      lease.promise.catch(()=>{});
    }
    function sync(){
      if((active&&!options.available(active))||(queue.length&&!options.available(queue[0]))){clear();return}
      if(active?.ready&&!active.at)play(active);
      position();next();
    }
    function enqueue(data){
      if(!options.available(data)||keys(data).some(key=>identities.has(key)))return false;
      const item={...data,aliases:new Set(),receivedAt:Date.now(),state:'queued'};
      remember(item);
      // Priority insertion can finish the current image before next() runs.
      // Reserve its existing byte fill first, without starting a cold fetch.
      const cached=artwork.get(item.media);
      if(cached?.completedImage&&!cached.ready){
        const lease=originalFile(item.media,true);item.releaseWarm=lease.release;
        lease.promise.catch(()=>{});
      }
      if(data.priority){if(active)finish(active,false);queue.unshift(item)}
      else{
        while(queue.length>=maxQueued){
          const index=queue.findIndex(value=>!value.provisional);if(index<0)break;
          const [skipped]=queue.splice(index,1);skipped.state='skipped';release(skipped);
        }
        queue.push(item);
      }
      next();warmNext();return true;
    }
    function confirm(requestId,transferId,updates){
      const knownTransfer=transferId&&identities.get('transfer:'+transferId);
      let item=identities.get('request:'+requestId)||knownTransfer;
      if(!item)return false;
      if(item.state==='cancelled'&&knownTransfer&&updates&&typeof updates==='object'&&'media' in updates&&updates.media===knownTransfer.media)item=knownTransfer;
      if(updates&&typeof updates==='object'&&'media' in updates&&updates.media!==item.media){
        // A catalog edit while sending cannot authorize showing the old gift
        // in place of the server's receipt. Let the wrapper enqueue its source.
        if(active===item)finish(item,false);
        const index=queue.indexOf(item);if(index>=0)queue.splice(index,1);
        item.state='cancelled';release(item);options.onCancel?.(item);return false;
      }
      const duplicate=transferId&&identities.get('transfer:'+transferId);
      if(duplicate&&duplicate!==item){
        // A socket receipt may beat the HTTP acknowledgment. Merge its aliases
        // and remove its queued presentation instead of playing the gift twice.
        if(active===duplicate)finish(duplicate,false);
        const index=queue.indexOf(duplicate);if(index>=0)queue.splice(index,1);
        duplicate.state='done';release(duplicate);remember(item,[...duplicate.aliases]);
      }
      remember(item,['request:'+requestId,...(transferId?['transfer:'+transferId]:[])]);
      if(updates&&typeof updates==='object'){
        if('gift' in updates)item.gift=updates.gift;
        if('durationMs' in updates&&!item.at)item.durationMs=updates.durationMs;
      }
      const provisional=!!item.provisional;item.provisional=false;
      if(transferId)item.transferId=String(transferId);
      if(active===item&&portal){
        portal.dataset.provisional='false';portal.dataset.transferId=item.transferId||item.requestId||'';
        if(item.image)item.image.dataset.transferId=portal.dataset.transferId;
        if(item.canvas)item.canvas.dataset.transferId=portal.dataset.transferId;
        if(item.video)item.video.dataset.transferId=portal.dataset.transferId;
      }
      if(provisional)options.onConfirm?.(item);
      next();warmNext();
      return true;
    }
    function cancel(requestId){
      const item=identities.get('request:'+requestId);if(!item)return false;
      if(active===item){finish(item);item.state='cancelled'}
      else{const index=queue.indexOf(item);if(index>=0)queue.splice(index,1);item.state='cancelled';release(item)}
      warmNext();
      options.onCancel?.(item);return true;
    }
    window.addEventListener('resize',position);
    window.visualViewport?.addEventListener('resize',position);
    window.visualViewport?.addEventListener('scroll',position);
    Native.on('keyboard',()=>requestAnimationFrame(position));
    // Only structural overlays or replaced surfaces need a bounds read.
    // Clock, balance and chat text never force video-call layout.
    const layoutSelector='dialog,[role="dialog"],[role="menu"],#zc-photo-viewer,.zc-overlay,.zc-message-menu,.zr-room,.app';
    const changesLayout=node=>node.nodeType===1&&(node.matches(layoutSelector)||!!node.querySelector(layoutSelector));
    new MutationObserver(changes=>{
      if(!active&&!queue.length)return;
      if(changes.some(change=>!portal?.contains(change.target)&&(change.type==='attributes'
        ?changesLayout(change.target)
        :[...change.addedNodes,...change.removedNodes].some(changesLayout))))sync();
    }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden']});
    return {enqueue,confirm,cancel,sync,clear,get active(){return active},get element(){return portal},get queued(){return queue.length}};
  }
  function resetCache(){
    for(const entry of artwork.values())if(!entry.ready&&!entry.users)entry.controller.abort();artwork.clear();
    for(const entry of warmImages.values())entry.finish(false);warmImages.clear();
    loading.clear();paintLoading();loadingObserver.disconnect();
  }
  return {create,duration,preload,resetCache,loadingIndicator};
})();
