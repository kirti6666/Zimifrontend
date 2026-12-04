/* Local WebRTC integration: browser fake devices are enabled only in this test.
   No server account, payment, or production camera is used. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const source = fs.readFileSync(path.join(__dirname, '../web/media.js'), 'utf8');
const receive = (page, type, data) => page.evaluate(({ type, data }) => { if(type==='stream.signal') window.streamSignals=(window.streamSignals||0)+1; if(type==='rtc.signal'&&data.description?.type==='offer')window.lastCallOffer=data.callId; Native.receive(type, data); }, { type, data });

(async () => {
  const server = http.createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<div id="screen"><video data-zimi-local autoplay muted playsinline></video><video data-zimi-remote autoplay playsinline></video><div data-zimi-network hidden><span>Poor connection</span></div><p data-zimi-media-status></p></div>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
    const context = await browser.newContext();
    const pages = { host: await context.newPage(), viewer: await context.newPage() };
    const errors = [], messages = [], firstSignalsToDrop = new Set(['offer', 'answer']);
    for (const [id, page] of Object.entries(pages)) {
      page.on('pageerror', error => errors.push(error.message));
      await page.exposeFunction('sendNative', async (type, data = {}) => {
        messages.push({ id, type, data });
        if (type === 'rtc.config') return receive(page, type, { iceServers: [] });
        if (type === 'stream.ready' && id === 'viewer') return receive(pages.host, 'stream.peer', { streamId: data.streamId, userId: id });
        if (type === 'rtc.signal' || type === 'stream.signal') {
          if (data.callId === 'retry-initial-call' && data.description && firstSignalsToDrop.delete(data.description.type)) return;
          // Deliver ICE before its description to exercise the candidate queue.
          if (data.description) await new Promise(resolve => setTimeout(resolve, 50));
          const destination = pages[type === 'stream.signal' && data.to ? data.to : id === 'host' ? 'viewer' : 'host'];
          if (destination) return receive(destination, type, { ...data, from: id });
        }
      });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.addScriptTag({ content: `
        const DEMO=false, Home={}, S={v:'home',mic:1,cam:1,scam:1};
        const Native={handlers:{},send(type,data){window.sendNative(type,data)},on(type,fn){(this.handlers[type]||=[]).push(fn)},receive(type,data){(this.handlers[type]||[]).forEach(fn=>fn(data))}};
        const camOn=()=>S.cam, appNotice=message=>{window.lastNotice=message};
        window.captureCount=0; window.tracks=[];
        window.mediaTimers=[];
        const scheduleInterval=window.setInterval.bind(window);
        window.setInterval=(...args)=>{const timer=scheduleInterval(...args);mediaTimers.push(timer);return timer};
        const PeerConnection=window.RTCPeerConnection;
        window.peerConnections=[];
        window.RTCPeerConnection=class extends PeerConnection {constructor(...args){super(...args);window.peerConnections.push(this)}};
        const acquire=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia=async constraints=>{
          window.captureCount++;
          // Chromium exposes one fake camera. Only camera-switch tests emulate
          // a second facing mode; capture and WebRTC remain real browser APIs.
          const simulatedFacing=constraints.audio===false&&window.simulateCamera;
          const stream=await acquire(simulatedFacing?{audio:false,video:true}:constraints);
          if(simulatedFacing){const track=stream.getVideoTracks()[0],settings=track.getSettings.bind(track);track.getSettings=()=>({...settings(),facingMode:simulatedFacing})}
          window.tracks.push(...stream.getTracks());return stream;
        };
      ` });
      await page.addScriptTag({ content: source });
    }
    assert.equal(await pages.host.evaluate(() => captureCount), 0, 'Seeing Home does not acquire camera or microphone');
    await pages.host.evaluate(async () => { S.v='broadcast'; await ZimiMedia.prepare(true); S.v='live'; await ZimiMedia.openStream({id:'live-one',hostId:'host'},true); });
    await pages.viewer.evaluate(() => { S.v='live';Home.stream={id:'live-one'}; });
    await receive(pages.host, 'stream.peer', {streamId:'live-one',userId:'viewer'});
    await pages.viewer.waitForFunction(() => window.streamSignals>0);
    await pages.viewer.evaluate(async () => { S.v='live'; await ZimiMedia.openStream({id:'live-one',hostId:'host'},false); });
    await pages.viewer.waitForFunction(() => document.querySelector('[data-zimi-remote]').readyState >= 2, { timeout: 15000 });
    assert.equal(await pages.viewer.evaluate(() => captureCount), 0, 'Watching a stream never requests viewer camera or microphone');
    assert.ok(messages.some(message => message.type === 'stream.signal' && message.data.description?.type === 'offer'));
    assert.ok(messages.some(message => message.type === 'stream.signal' && message.data.description?.type === 'answer'));
    assert.equal(await pages.host.evaluate(() => captureCount), 1);
    await pages.host.evaluate(() => { S.cam=0; S.mic=0; ZimiMedia.attach(); });
    assert.equal(await pages.host.evaluate(() => document.querySelector('[data-zimi-local]').srcObject.getTracks().every(track => !track.enabled)), true, 'Broadcast camera and microphone controls affect transmitted tracks');
    await receive(pages.host, 'stream.peer', {streamId:'live-one',userId:'spectator'});
    const flipped = await pages.host.evaluate(async () => {
      const stream=document.querySelector('[data-zimi-local]').srcObject, oldVideo=stream.getVideoTracks()[0], audio=stream.getAudioTracks()[0];
      window.simulateCamera='environment';
      const first=ZimiMedia.flipCamera(), second=ZimiMedia.flipCamera(), coalesced=first===second;
      const mode=await first;
      window.simulateCamera=null;
      const video=stream.getVideoTracks()[0], senders=peerConnections.flatMap(pc=>pc.getSenders()).filter(sender=>sender.track?.kind==='video');
      return {coalesced,mode,oldStopped:oldVideo.readyState==='ended',audioPreserved:audio===stream.getAudioTracks()[0]&&audio.readyState==='live',muted:!audio.enabled&&!video.enabled,replaced:senders.length===2&&senders.every(sender=>sender.track===video),facing:document.querySelector('[data-zimi-local]').dataset.zimiFacing};
    });
    assert.deepEqual(flipped, {coalesced:true,mode:'environment',oldStopped:true,audioPreserved:true,muted:true,replaced:true,facing:'environment'}, 'Camera flip replaces every viewer sender, preserves the microphone and camera-off state, and coalesces repeated presses');
    const rollback = await pages.host.evaluate(async () => {
      const stream=document.querySelector('[data-zimi-local]').srcObject, original=stream.getVideoTracks()[0];
      const sender=peerConnections[1].getSenders().find(sender=>sender.track?.kind==='video'), replace=sender.replaceTrack.bind(sender);
      sender.replaceTrack=track=>track===original?replace(track):Promise.reject(new Error('Test sender cannot replace camera'));
      window.simulateCamera='user';
      let message='';try{await ZimiMedia.flipCamera()}catch(error){message=error.message}
      sender.replaceTrack=replace;window.simulateCamera=null;
      return {message,preserved:stream.getVideoTracks()[0]===original&&original.readyState==='live',rolledBack:peerConnections.flatMap(pc=>pc.getSenders()).filter(sender=>sender.track?.kind==='video').every(sender=>sender.track===original),unusedStopped:tracks.filter(track=>track.kind==='video'&&track!==original).every(track=>track.readyState==='ended')};
    });
    assert.deepEqual(rollback,{message:'Test sender cannot replace camera',preserved:true,rolledBack:true,unusedStopped:true},'A failed sender replacement restores every viewer to the original camera and releases the rejected camera');
    const exclusiveCamera = await pages.host.evaluate(async () => {
      const stream=document.querySelector('[data-zimi-local]').srcObject, oldVideo=stream.getVideoTracks()[0], audio=stream.getAudioTracks()[0], original=navigator.mediaDevices.getUserMedia;
      let attempts=0,releasedBeforeRetry=false;
      window.simulateCamera='user';
      navigator.mediaDevices.getUserMedia=async constraints=>{if(++attempts===1)throw new DOMException('One camera at a time','NotReadableError');releasedBeforeRetry=oldVideo.readyState==='ended';return original(constraints)};
      const mode=await ZimiMedia.flipCamera();navigator.mediaDevices.getUserMedia=original;window.simulateCamera=null;
      const video=stream.getVideoTracks()[0];
      return {mode,attempts,releasedBeforeRetry,audioPreserved:audio===stream.getAudioTracks()[0]&&audio.readyState==='live',replaced:peerConnections.flatMap(pc=>pc.getSenders()).filter(sender=>sender.track?.kind==='video').every(sender=>sender.track===video)};
    });
    assert.deepEqual(exclusiveCamera,{mode:'user',attempts:2,releasedBeforeRetry:true,audioPreserved:true,replaced:true},'Devices that allow only one camera retry after releasing the old video while preserving audio');
    const restoredCamera = await pages.host.evaluate(async () => {
      const stream=document.querySelector('[data-zimi-local]').srcObject, oldVideo=stream.getVideoTracks()[0], original=navigator.mediaDevices.getUserMedia;
      let attempts=0,message='';window.simulateCamera='user';
      navigator.mediaDevices.getUserMedia=async constraints=>{if(++attempts<3)throw new DOMException('Camera busy','NotReadableError');return original(constraints)};
      try{await ZimiMedia.flipCamera()}catch(error){message=error.message}
      navigator.mediaDevices.getUserMedia=original;window.simulateCamera=null;
      const video=stream.getVideoTracks()[0];
      return {message,attempts,oldReleased:oldVideo.readyState==='ended',restored:video.readyState==='live'&&ZimiMedia.getState().facingMode==='user',replaced:peerConnections.flatMap(pc=>pc.getSenders()).filter(sender=>sender.track?.kind==='video').every(sender=>sender.track===video)};
    });
    assert.deepEqual(restoredCamera,{message:'The camera could not be switched. Your previous camera has been restored.',attempts:3,oldReleased:true,restored:true,replaced:true},'If a single-camera-device retry fails, the original camera is recaptured and restored to every viewer');
    await receive(pages.host, 'stream.peerLeft', {streamId:'live-one',userId:'spectator'});
    await pages.viewer.evaluate(() => { ZimiMedia.setPlaybackMuted(true); document.getElementById('screen').innerHTML='<video data-zimi-remote autoplay playsinline></video>'; });
    await pages.viewer.waitForFunction(() => !!document.querySelector('[data-zimi-remote]').srcObject);
    assert.equal(await pages.viewer.evaluate(() => document.querySelector('[data-zimi-remote]').muted && ZimiMedia.isPlaybackMuted()), true, 'Remote playback mute survives a rerender');
    assert.equal(await pages.viewer.evaluate(() => { ZimiMedia.setPlaybackMuted(false); return document.querySelector('[data-zimi-remote]').muted; }), false, 'Remote playback can be unmuted without changing its stream');
    const captureBeforeRerender = await pages.host.evaluate(() => captureCount);
    await pages.host.evaluate(() => { document.getElementById('screen').innerHTML='<video data-zimi-local autoplay muted playsinline></video><video data-zimi-remote autoplay playsinline></video>'; });
    await pages.host.waitForFunction(() => !!document.querySelector('[data-zimi-local]').srcObject);
    assert.equal(await pages.host.evaluate(() => captureCount), captureBeforeRerender, 'Rerenders reuse the existing media stream');
    const readyCount=messages.filter(message=>message.id==='viewer'&&message.type==='stream.ready').length;
    await receive(pages.viewer, 'realtime.status', {connected:false});
    await receive(pages.viewer, 'realtime.status', {connected:true});
    assert.equal(messages.filter(message=>message.id==='viewer'&&message.type==='stream.ready').length,readyCount+1,'Socket reconnection reannounces stream readiness');
    await Promise.all(Object.values(pages).map(page => page.evaluate(() => { S.v='home'; document.dispatchEvent(new Event('aurora:navigate')); })));
    assert.equal(await pages.host.evaluate(() => tracks.every(track => track.readyState === 'ended')), true, 'Navigation stops broadcast capture');
    assert.equal(await pages.viewer.evaluate(() => document.querySelector('[data-zimi-remote]').srcObject), null);

    await Promise.all(Object.values(pages).map(page => page.evaluate(async () => {
      S.v='precall'; S.cam=1; S.mic=1; await ZimiMedia.prepare(true); S.v='call';
      // Slow optional encoder acknowledgments must not hold up SDP or playback.
      const setParameters=RTCRtpSender.prototype.setParameters;
      window.restoreStartupParameters=()=>{RTCRtpSender.prototype.setParameters=setParameters};
      RTCRtpSender.prototype.setParameters=async function(...args){
        await setParameters.apply(this,args);
        if(this.track?.kind==='video'&&!window.releaseStartupParameters){
          await new Promise(resolve=>{window.releaseStartupParameters=resolve});
        }
      };
    })));
    await pages.viewer.evaluate(() => {
      const addIceCandidate=RTCPeerConnection.prototype.addIceCandidate;
      window.restoreStartupCandidate=()=>{RTCPeerConnection.prototype.addIceCandidate=addIceCandidate};
      RTCPeerConnection.prototype.addIceCandidate=async function(...args){
        await addIceCandidate.apply(this,args);
        if(!window.releaseStartupCandidate)await new Promise(resolve=>{window.releaseStartupCandidate=resolve});
      };
    });
    await receive(pages.viewer, 'call.connected', { callId: 'call-one', initiator: false, peerId: 'host', voice: false });
    await receive(pages.host, 'call.connected', { callId: 'call-one', initiator: true, peerId: 'viewer', voice: false });
    await pages.host.waitForFunction(() => !!window.releaseStartupParameters);
    await pages.viewer.waitForFunction(() => window.lastCallOffer==='call-one', null, { timeout: 5000 });
    assert.ok(messages.some(message=>message.data.callId==='call-one'&&message.data.description?.type==='offer'),'The offer is signaled while encoder setup is still pending');
    await pages.viewer.waitForFunction(() => !!window.releaseStartupCandidate && !!window.releaseStartupParameters);
    assert.ok(messages.some(message=>message.data.callId==='call-one'&&message.data.description?.type==='answer'),'The answer is signaled before queued ICE processing and encoder setup finish');
    await pages.viewer.evaluate(() => { releaseStartupCandidate();restoreStartupCandidate(); });
    await Promise.all(Object.values(pages).map(page => page.waitForFunction(() => document.querySelector('[data-zimi-remote]').readyState >= 2, { timeout: 15000 })));
    await Promise.all(Object.values(pages).map(page => page.evaluate(() => { releaseStartupParameters();restoreStartupParameters(); })));
    const reused = await pages.host.evaluate(() => {
      const container=document.getElementById('screen'),video=container.querySelector('[data-zimi-remote]'),stream=video.srcObject,captures=captureCount;
      for(let i=0;i<25;i++){ZimiMedia.render(container,'<video data-zimi-local autoplay muted playsinline></video><video data-zimi-remote autoplay playsinline></video><div data-zimi-network hidden><span>Poor connection</span></div>');ZimiMedia.attach()}
      return {sameVideo:video===container.querySelector('[data-zimi-remote]'),sameStream:video.srcObject===stream,captureUnchanged:captures===captureCount};
    });
    assert.deepEqual(reused,{sameVideo:true,sameStream:true,captureUnchanged:true},'Repeated call redraws preserve the actual playing video and capture');
    await pages.host.evaluate(() => {
      const move=Element.prototype.moveBefore;Element.prototype.moveBefore=undefined;
      try {
        const container=document.getElementById('screen');
        ZimiMedia.render(container,'<video data-zimi-local autoplay muted playsinline></video><video data-zimi-remote autoplay playsinline></video><div data-zimi-network hidden><span>Poor connection</span></div>');
        ZimiMedia.attach();window.lastRemoteTime=container.querySelector('[data-zimi-remote]').currentTime;
      } finally { Element.prototype.moveBefore=move; }
    });
    await pages.host.waitForFunction(() => document.querySelector('[data-zimi-remote]').currentTime>lastRemoteTime);
    await pages.host.evaluate(() => { document.querySelector('[data-zimi-remote]').pause(); Native.receive('app.foreground',{}); });
    await pages.host.waitForFunction(() => !document.querySelector('[data-zimi-remote]').paused);
    const attachmentWrites=await pages.host.evaluate(async()=>{
      const video=document.querySelector('[data-zimi-local]'),muted=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'muted');
      let writes=0;
      Object.defineProperty(video,'muted',{configurable:true,get(){return muted.get.call(this)},set(value){writes++;muted.set.call(this,value)}});
      try {
        const tick=document.createElement('p');document.getElementById('screen').append(tick);
        for(let i=0;i<12;i++){tick.textContent='Call time '+i;await new Promise(requestAnimationFrame)}
        tick.remove();await new Promise(requestAnimationFrame);return writes;
      } finally { delete video.muted; }
    });
    assert.equal(attachmentWrites,0,'Clock/chat/gift text mutations do not reattach media or reapply camera/beauty controls');
    const healthyCallEnds=messages.filter(message=>message.type==='call.end').length;
    await receive(pages.host,'operation.error',{action:'rtc.signal',message:'Temporary signaling outage'});
    assert.equal(messages.filter(message=>message.type==='call.end').length,healthyCallEnds,'A signaling acknowledgment failure does not terminate healthy call media');
    const waitingFailure = await pages.host.evaluate(async () => {
      const peer=peerConnections.at(-1),stream=document.querySelector('[data-zimi-local]').srcObject,trackIds=stream.getTracks().map(track=>track.id),captures=captureCount;
      ZimiMedia.handoff('call-one');await ZimiMedia.prepare(false);
      Native.receive('call.failed',{callId:'waiting-call',reason:'Caller is no longer available'});
      ZimiMedia.handoff(null);
      await new Promise(resolve=>setTimeout(resolve,50));
      return {connected:peer.connectionState==='connected',sameStream:document.querySelector('[data-zimi-local]').srcObject===stream,live:stream.getTracks().every(track=>track.readyState==='live'),sameTracks:JSON.stringify(stream.getTracks().map(track=>track.id))===JSON.stringify(trackIds),sameCapture:captureCount===captures};
    });
    assert.deepEqual(waitingFailure,{connected:true,sameStream:true,live:true,sameTracks:true,sameCapture:true},'A failed waiting voice call preserves the original video peer, camera and microphone');
    await pages.host.waitForFunction(() => peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='video').getParameters().encodings[0].maxBitrate===1800000);
    assert.equal(await pages.host.evaluate(()=>peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='video').getParameters().degradationPreference),'maintain-framerate','The actual browser sender prioritizes continuous camera motion');
    await pages.host.evaluate(() => {
      // Drive quality samples explicitly so a timer cannot race a one-sample spike.
      mediaTimers.forEach(clearInterval);
      const pc=peerConnections.at(-1);window.realStats=pc.getStats.bind(pc);
      window.statsFixture=[
        {id:'transport',type:'transport',selectedCandidatePairId:'path'},
        {id:'inbound',type:'inbound-rtp',packetsReceived:100,packetsLost:0,jitter:0},
        {id:'remote',type:'remote-inbound-rtp',localId:'outbound',packetsLost:100,fractionLost:0,jitter:0},
        {id:'outbound',type:'outbound-rtp',kind:'video',qualityLimitationReason:'bandwidth'},
        {id:'path',type:'candidate-pair',state:'succeeded',nominated:true,currentRoundTripTime:.03,availableOutgoingBitrate:2000000},
        {id:'old-path',type:'candidate-pair',state:'succeeded',nominated:true,currentRoundTripTime:1.5}
      ];
      pc.getStats=async()=>new Map(statsFixture.map(stat=>[stat.id,{...stat}]));
    });
    let advanceReceiver = true;
    const sample = async (count=1) => {for(let i=0;i<count;i++)await pages.host.evaluate(async advance=>{if(advance){const remote=statsFixture.find(stat=>stat.id==='remote');if(remote)remote.reportsReceived=(remote.reportsReceived||0)+1}Native.receive('app.foreground',{});await new Promise(resolve=>setTimeout(resolve,70))},advanceReceiver)};
    const encoding = () => pages.host.evaluate(()=>{const {maxBitrate,maxFramerate,scaleResolutionDownBy}=peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='video').getParameters().encodings[0];return {maxBitrate,maxFramerate,scaleResolutionDownBy}});
    const high={maxBitrate:1800000,maxFramerate:24,scaleResolutionDownBy:1};
    const sourceEdge=await pages.host.evaluate(()=>{const s=peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='video').track.getSettings();return Math.max(s.width,s.height)});
    const balanced={maxBitrate:900000,maxFramerate:24,scaleResolutionDownBy:Math.max(1,sourceEdge/720)};
    const low={maxBitrate:450000,maxFramerate:20,scaleResolutionDownBy:Math.max(1,sourceEdge/480)};
    await sample(3);
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','Normal bandwidth adaptation, old cumulative loss and an unused slow candidate do not report poor connection');
    assert.deepEqual(await encoding(),high);
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='remote').packetsLost=200});
    await sample(2);
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','Missing remote packet totals cannot turn cumulative loss into a false 100 percent loss rate');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='path').currentRoundTripTime=1.5});
    await sample();
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','One network spike does not flash the poor-connection warning');
    assert.deepEqual(await encoding(),high,'One spike does not blur the outgoing video');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='path').currentRoundTripTime=.03;statsFixture.find(s=>s.id==='inbound').jitter=.25});
    await sample(2);
    assert.equal(await pages.host.locator('[data-zimi-network]').isVisible(),true,'Sustained bad incoming media displays the warning');
    assert.deepEqual(await encoding(),high,'Bad incoming media does not reduce our outgoing video');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='inbound').jitter=0;statsFixture.find(s=>s.id==='path').currentRoundTripTime=.9});
    await sample(2);
    assert.deepEqual(await encoding(),high,'A distant relay with stable propagation delay alone does not blur healthy outgoing video');
    await sample();
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','Stable relay delay without loss, jitter or buffering does not keep the network warning active');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='path').currentRoundTripTime=.03;statsFixture.find(s=>s.id==='remote').fractionLost=.3});
    await sample(2);
    assert.deepEqual(await encoding(),low,'Severe receiver-reported loss reduces video even when packetsReceived is unavailable');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='remote').fractionLost=0});
    await sample(3);
    assert.deepEqual(await encoding(),balanced,'Recovery restores one video quality step at a time');
    assert.equal(await pages.host.locator('[data-zimi-network]').isVisible(),false,'Sustained recovery hides the signal warning');
    await sample(3);
    assert.deepEqual(await encoding(),high,'Stable recovery restores full camera resolution');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='outbound').qualityLimitationReason='cpu'});
    await sample(2);
    assert.deepEqual(await encoding(),balanced,'CPU pressure reduces encoder work');
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','CPU pressure is not reported as a poor network');
    await sample(2);
    assert.deepEqual(await encoding(),low,'Persistent CPU overload can step down again instead of staying overloaded at the middle profile');
    const localWidth=await pages.host.locator('[data-zimi-local]').evaluate(video=>video.videoWidth);
    const beforeLowTime=await pages.viewer.locator('[data-zimi-remote]').evaluate(video=>video.currentTime);
    await pages.viewer.waitForFunction(({localWidth,beforeLowTime})=>{const video=document.querySelector('[data-zimi-remote]');return video.videoWidth<=localWidth/2+2&&video.currentTime>beforeLowTime+.2},{localWidth,beforeLowTime});
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='outbound').qualityLimitationReason='bandwidth';statsFixture.find(s=>s.id==='path').availableOutgoingBitrate=400000});
    await sample(6);
    assert.deepEqual(await encoding(),high,'A low bandwidth estimate alone does not lock the encoder into a low quality ceiling');
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='remote').fractionLost=.12});
    await sample(2);
    assert.deepEqual(await encoding(),low,'Low available bandwidth with confirmed outgoing loss has a smooth low-bandwidth profile');
    await pages.host.evaluate(()=>{statsFixture.find(s=>s.id==='path').availableOutgoingBitrate=2000000;statsFixture.find(s=>s.id==='remote').fractionLost=0});
    await sample(6);
    await pages.host.evaluate(()=>{
      Object.assign(statsFixture.find(s=>s.id==='outbound'),{qualityLimitationReason:'none',timestamp:1000,framesEncoded:5000,totalEncodeTime:500,packetsSent:50000,totalPacketSendDelay:10000});
    });
    await sample(2);
    assert.deepEqual(await encoding(),high,'Historical encode/pacer totals do not count as current overload');
    const advanceEncode=async(count=1)=>{for(let i=0;i<count;i++){await pages.host.evaluate(()=>{const s=statsFixture.find(s=>s.id==='outbound');s.timestamp+=2000;s.framesEncoded+=24;s.totalEncodeTime+=2});await sample()}};
    await advanceEncode();
    assert.deepEqual(await encoding(),high,'One slow encode interval is not enough to lower quality');
    await advanceEncode();
    assert.deepEqual(await encoding(),balanced,'Measured encoding time above the frame budget lowers resolution without waiting for packet loss');
    await advanceEncode(2);
    assert.deepEqual(await encoding(),low,'Measured encoder overload continues stepping down if a device still cannot keep up');
    await pages.host.evaluate(()=>{const s=statsFixture.find(s=>s.id==='outbound');s.timestamp+=2000;s.framesEncoded=1;s.totalEncodeTime=0;s.packetsSent=1;s.totalPacketSendDelay=0});
    await sample(6);
    assert.deepEqual(await encoding(),high,'Counter resets and duplicate timestamps cannot manufacture encode/pacer overload');
    advanceReceiver = false;
    await pages.host.evaluate(()=>{window.realPerformanceNow=performance.now.bind(performance);window.mediaClock=0;performance.now=()=>mediaClock;statsFixture.forEach(stat=>{stat.timestamp=20000});Object.assign(statsFixture.find(stat=>stat.id==='remote'),{fractionLost:.3,roundTripTimeMeasurements:1})});
    await sample();await sample(3);
    assert.deepEqual(await encoding(),high,'Repeated wholly stale reports do not manufacture sustained congestion');
    await pages.host.evaluate(()=>{mediaClock+=2000;const remote=statsFixture.find(stat=>stat.id==='remote');remote.timestamp+=2000;remote.roundTripTimeMeasurements++});await sample();
    assert.deepEqual(await encoding(),low,'Two fresh severe RTCP intervals still reduce quality when unchanged reports occur between them');
    const freshLocal=async count=>{for(let index=0;index<count;index++){await pages.host.evaluate(()=>{mediaClock+=2000;const path=statsFixture.find(stat=>stat.id==='path'),outbound=statsFixture.find(stat=>stat.id==='outbound');path.timestamp+=2000;outbound.timestamp+=2000;outbound.framesEncoded+=40;outbound.totalEncodeTime+=.04;outbound.packetsSent+=100;outbound.totalPacketSendDelay+=.001});await sample()}};
    await freshLocal(3);assert.deepEqual(await encoding(),low,'Fresh healthy local stats cannot immediately negate recent receiver-observed severe loss');
    await pages.host.evaluate(()=>{const remote=statsFixture.find(stat=>stat.id==='remote');remote.timestamp+=6000;remote.fractionLost=0});await sample();
    await freshLocal(2);assert.deepEqual(await encoding(),balanced,'Fresh healthy receiver feedback clears the held loss and allows immediate recovery hysteresis');
    await freshLocal(3);assert.deepEqual(await encoding(),high);
    await pages.host.evaluate(()=>{const remote=statsFixture.find(stat=>stat.id==='remote');remote.timestamp+=2000;remote.fractionLost=.3});await sample();await freshLocal(1);
    assert.deepEqual(await encoding(),high,'One receiver loss report cannot become sustained congestion through fresh unrelated local stats');
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','A held single RTCP loss report does not flash a poor-connection warning');
    await pages.host.evaluate(()=>{const remote=statsFixture.find(stat=>stat.id==='remote');remote.timestamp+=2000;remote.roundTripTimeMeasurements++});await sample();
    assert.deepEqual(await encoding(),low,'A second real receiver loss interval still reduces a congested sender');
    await pages.host.evaluate(()=>{mediaClock+=9000});await freshLocal(3);
    assert.deepEqual(await encoding(),balanced,'Loss retention expires after eight seconds so genuinely recovered local media is not held indefinitely');
    await freshLocal(3);assert.deepEqual(await encoding(),high);
    await pages.host.evaluate(()=>{const remote=statsFixture.find(stat=>stat.id==='remote');remote.timestamp+=2000});await sample();await freshLocal(2);
    assert.deepEqual(await encoding(),high,'A new collection timestamp without new receiver feedback cannot revive expired loss or blur recovered video');
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','Stale RTCP loss cannot keep the poor-connection label active');
    await pages.host.evaluate(()=>{const remote=statsFixture.find(stat=>stat.id==='remote');remote.timestamp+=2000;remote.roundTripTimeMeasurements++});await sample();await freshLocal(1);assert.deepEqual(await encoding(),high);
    await pages.host.evaluate(()=>{const remote=statsFixture.find(stat=>stat.id==='remote');remote.timestamp+=2000;remote.roundTripTimeMeasurements++});await sample();assert.deepEqual(await encoding(),low);
    await pages.host.evaluate(()=>{window.removedRemote=statsFixture.splice(statsFixture.findIndex(stat=>stat.id==='remote'),1)[0]});await freshLocal(3);
    assert.deepEqual(await encoding(),balanced,'A disappeared receiver SSRC immediately discards its held impairment instead of leaking into the next stream');
    await freshLocal(3);assert.deepEqual(await encoding(),high);
    await pages.host.evaluate(()=>{removedRemote.fractionLost=0;statsFixture.push(removedRemote);for(const stat of statsFixture)if(stat.type!=='outbound-rtp')delete stat.timestamp;performance.now=realPerformanceNow});
    advanceReceiver = true;
    await pages.host.evaluate(()=>{statsFixture.find(stat=>stat.id==='remote').jitter=.12;Object.assign(statsFixture.find(stat=>stat.id==='inbound'),{jitter:.003,freezeCount:1})});
    await sample(2);
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','Ordinary mobile jitter does not display a poor-connection warning');
    assert.deepEqual(await encoding(),balanced,'Ordinary outgoing jitter still reduces the sender ceiling');
    await pages.host.evaluate(()=>{statsFixture.find(stat=>stat.id==='remote').jitter=0});await sample(3);
    for(let index=0;index<2;index++){await pages.host.evaluate(()=>{statsFixture.find(stat=>stat.id==='inbound').freezeCount++});await sample()}
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','CPU-only incoming freezes do not become network warnings');
    await pages.host.evaluate(()=>{
      const sender=peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='video');window.realParameters=sender.setParameters.bind(sender);window.preferenceRejections=0;
      sender.setParameters=params=>{if(params.degradationPreference){preferenceRejections++;return Promise.reject(new DOMException('Unsupported preference','NotSupportedError'))}return realParameters(params)};
    });
    const advancePacer=async(count=1)=>{for(let i=0;i<count;i++){await pages.host.evaluate(()=>{const s=statsFixture.find(s=>s.id==='outbound');s.timestamp+=2000;s.packetsSent+=100;s.totalPacketSendDelay+=20});await sample()}};
    await advancePacer(2);
    assert.deepEqual(await encoding(),balanced,'Sustained local send buffering lowers resolution before the call accumulates network delay');
    assert.equal(await pages.host.evaluate(()=>preferenceRejections),1,'Unsupported motion preference falls back once while retaining the bitrate/size adaptation');
    await sample(6);
    assert.deepEqual(await encoding(),high,'Pacer delay from previous intervals does not prevent recovery');
    await pages.host.evaluate(()=>{
      const s=statsFixture.find(s=>s.id==='outbound');s.qualityLimitationReason='bandwidth';s.mediaSourceId='source';s.framesPerSecond=5;
      statsFixture.push({id:'source',type:'media-source',kind:'video',framesPerSecond:24});
    });
    await sample(2);
    assert.deepEqual(await encoding(),high,'A stale encoder limitation gauge cannot reduce quality through fresh unrelated receiver polls');
    for(let index=0;index<2;index++){await pages.host.evaluate(()=>{statsFixture.find(stat=>stat.id==='outbound').timestamp+=2000});await sample()}
    assert.deepEqual(await encoding(),low,'An encoder losing most camera frames under bandwidth pressure reduces resolution even before loss/RTT alarms');
    await pages.host.evaluate(()=>{S.cam=0;ZimiMedia.attach()});
    await sample(6);
    assert.deepEqual(await encoding(),high,'A disabled camera cannot be mistaken for frozen encoder output');
    await pages.host.evaluate(()=>{
      S.cam=1;ZimiMedia.attach();const s=statsFixture.find(s=>s.id==='outbound');s.framesPerSecond=24;s.qualityLimitationReason='none';
      peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='video').setParameters=realParameters;
    });
    await sample(3);
    await pages.host.evaluate(()=>{statsFixture.find(stat=>stat.id==='remote').fractionLost=.12});
    await sample();
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','One pre-outage loss sample is not a sustained warning');
    const offersBeforeRecovery=messages.filter(message=>message.id==='host'&&message.type==='rtc.signal'&&message.data.description?.type==='offer').length;
    await pages.host.evaluate(() => {
      const pc=peerConnections.at(-1);pc.getStats=realStats;
      // Some WebViews report ICE disconnected before aggregate connectionState
      // leaves connected. That state must still restart its stalled transport.
      Object.defineProperty(pc,'iceConnectionState',{configurable:true,get:()=> 'disconnected'});pc.oniceconnectionstatechange();
    });
    assert.equal(await pages.host.evaluate(() => ZimiMedia.getState().connectionQuality),'reconnecting');
    await new Promise((resolve,reject)=>{const deadline=Date.now()+8000;const timer=setInterval(()=>{if(messages.filter(message=>message.id==='host'&&message.type==='rtc.signal'&&message.data.description?.type==='offer').length>offersBeforeRecovery){clearInterval(timer);resolve()}else if(Date.now()>deadline){clearInterval(timer);reject(new Error('ICE recovery did not offer again'))}},50)});
    await pages.host.evaluate(() => { const pc=peerConnections.at(-1);delete pc.iceConnectionState;pc.oniceconnectionstatechange();pc.onconnectionstatechange(); });
    await pages.host.waitForFunction(() => peerConnections.at(-1).connectionState==='connected'&&peerConnections.at(-1).signalingState==='stable');
    assert.equal(messages.filter(message=>message.type==='call.end').length,healthyCallEnds,'ICE recovery keeps the same call alive');
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','ICE recovery clears the reconnecting banner even without a new aggregate state event');
    await pages.host.evaluate(()=>{peerConnections.at(-1).getStats=async()=>new Map(statsFixture.map(stat=>[stat.id,{...stat}]))});
    await sample();
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good','Pre-outage loss samples cannot combine with one new report to manufacture an immediate warning');
    await sample();
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'poor','Two fresh post-recovery loss reports still warn');
    await pages.host.evaluate(()=>peerConnections.at(-1).onconnectionstatechange());
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'poor','A duplicate connected callback cannot hide actual ongoing packet loss');
    await pages.host.evaluate(()=>{statsFixture.find(stat=>stat.id==='remote').fractionLost=0});await sample(3);
    assert.equal(await pages.host.evaluate(()=>ZimiMedia.getState().connectionQuality),'good');
    await pages.host.evaluate(()=>{peerConnections.at(-1).getStats=realStats});
    await Promise.all(Object.values(pages).map(page=>page.evaluate(async()=>{
      const senders=peerConnections.at(-1).getSenders();
      window.voiceHandoff={microphone:senders.find(sender=>sender.track?.kind==='audio').track,camera:senders.find(sender=>sender.track?.kind==='video').track,captures:captureCount};
      ZimiMedia.handoff('call-one');await ZimiMedia.prepare(false);
      if(voiceHandoff.camera.readyState!=='live')throw new Error('Preparing a waiting voice call ended the original video');
    })));
    await Promise.all(Object.values(pages).map(page=>receive(page,'call.ended',{callId:'call-one'})));
    await receive(pages.viewer,'call.connected',{callId:'voice-handoff',initiator:false,peerId:'host',voice:true});
    await receive(pages.host,'call.connected',{callId:'voice-handoff',initiator:true,peerId:'viewer',voice:true});
    for(const page of Object.values(pages)){
      await page.waitForFunction(()=>peerConnections.at(-1).connectionState==='connected');
      assert.deepEqual(await page.evaluate(()=>({cameraEnded:voiceHandoff.camera.readyState==='ended',hasVideo:ZimiMedia.hasVideo(),sameMicrophone:peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='audio').track===voiceHandoff.microphone,microphoneLive:voiceHandoff.microphone.readyState==='live',sameCapture:captureCount===voiceHandoff.captures,senders:peerConnections.at(-1).getSenders().map(sender=>sender.track?.kind)})),{cameraEnded:true,hasVideo:false,sameMicrophone:true,microphoneLive:true,sameCapture:true,senders:['audio']},'Confirmed video to voice handoff retires video and keeps the same microphone without reacquisition');
    }
    await pages.host.evaluate(() => { S.mic=0; S.cam=0; ZimiMedia.attach(); });
    assert.equal(await pages.host.evaluate(() => document.querySelector('[data-zimi-local]').srcObject.getTracks().every(track => !track.enabled)), true, 'Mute and camera controls affect transmitted tracks');
    await Promise.all(Object.values(pages).map(page => receive(page, 'call.ended', {callId:'voice-handoff'})));
    assert.equal(await pages.host.evaluate(() => tracks.every(track => track.readyState === 'ended')), true);
    assert.equal(await pages.viewer.evaluate(() => tracks.every(track => track.readyState === 'ended')), true);

    // The queue handoff can reach one user before the other grants camera
    // access. Their expected call offer must survive that capture delay.
    await pages.viewer.evaluate(() => { S.v='home'; S.callId=null; S.memberRing={callId:'queued-private-call'}; document.getElementById('screen').innerHTML='<video data-zimi-local autoplay muted playsinline></video><video data-zimi-remote autoplay playsinline></video>'; });
    await receive(pages.viewer, 'call.incoming', {callId:'queued-private-call'});
    await pages.host.evaluate(async () => { S.v='call'; S.callId='queued-private-call'; S.cam=1; S.mic=1; await ZimiMedia.prepare(true); });
    await receive(pages.host, 'call.connected', {callId:'queued-private-call',initiator:true,peerId:'viewer',voice:false});
    await pages.viewer.waitForFunction(() => window.lastCallOffer==='queued-private-call');
    assert.equal(await pages.viewer.evaluate(() => tracks.every(track=>track.readyState==='ended')),true,'The slower participant has no capture when the private-call offer arrives');
    await pages.viewer.evaluate(async () => {
      S.v='incoming'; document.dispatchEvent(new Event('aurora:navigate'));
      await ZimiMedia.prepare(true); S.v='call';
    });
    await receive(pages.viewer,'call.connected',{callId:'queued-private-call',initiator:false,peerId:'host',voice:false});
    await Promise.all(Object.values(pages).map(page=>page.waitForFunction(()=>document.querySelector('[data-zimi-remote]').readyState>=2,{timeout:15000})));
    assert.equal(messages.filter(message=>message.data.callId==='queued-private-call'&&message.data.description?.type==='offer').length,1,'Opening the incoming screen preserves the first queued offer');
    await Promise.all(Object.values(pages).map(page=>receive(page,'call.ended',{callId:'queued-private-call'})));
    await pages.viewer.evaluate(()=>{S.memberRing=null});

    await Promise.all(Object.values(pages).map(page=>page.evaluate(async()=>{S.v='precall';await ZimiMedia.prepare(true);S.v='call'})));
    await receive(pages.viewer,'call.connected',{callId:'retry-initial-call',initiator:false,peerId:'host',voice:false});
    await pages.viewer.waitForFunction(()=>peerConnections.at(-1)?.connectionState==='new');
    await pages.viewer.evaluate(() => {
      const peer=peerConnections.at(-1), setRemote=peer.setRemoteDescription.bind(peer);
      window.retriedOfferApplications=0;
      peer.setRemoteDescription=description=>{window.retriedOfferApplications++;return setRemote(description)};
    });
    await receive(pages.host,'call.connected',{callId:'retry-initial-call',initiator:true,peerId:'viewer',voice:false});
    await Promise.all(Object.values(pages).map(page=>page.waitForFunction(()=>peerConnections.at(-1)?.connectionState==='connected',null,{timeout:15000})));
    assert.equal(firstSignalsToDrop.size,0,'The test drops both the initial SDP offer and answer');
    for (const type of ['offer','answer']) {
      const signals=messages.filter(message=>message.type==='rtc.signal'&&message.data.callId==='retry-initial-call'&&message.data.description?.type===type);
      assert.ok(signals.length>=2,`The missing ${type} is sent again`);
      assert.deepEqual(signals[1].data.description,signals[0].data.description,'The retransmission keeps the original SDP snapshot');
    }
    assert.equal(await pages.viewer.evaluate(()=>retriedOfferApplications),1,'A repeated offer never reapplies the remote description');
    await Promise.all(Object.values(pages).map(page=>receive(page,'call.ended',{callId:'retry-initial-call'})));

    await Promise.all(Object.values(pages).map(page => page.evaluate(async () => { S.v='precall'; S.mic=1;await ZimiMedia.prepare(false);S.v='voice';document.getElementById('screen').innerHTML='<audio data-zimi-remote autoplay></audio>'; })));
    await receive(pages.viewer,'call.connected',{callId:'voice-one',initiator:false,peerId:'host',voice:true});
    await receive(pages.host,'call.connected',{callId:'voice-one',initiator:true,peerId:'viewer',voice:true});
    await Promise.all(Object.values(pages).map(page=>page.waitForFunction(()=>document.querySelector('audio').readyState>=2,{timeout:15000})));
    assert.equal(await pages.host.evaluate(()=>tracks.filter(track=>track.readyState==='live'&&track.kind==='video').length),0,'Voice calls do not capture video');
    await receive(pages.host,'call.failed',{callId:'voice-one'});
    assert.equal(await pages.host.evaluate(()=>tracks.every(track=>track.readyState==='ended')),true,'Failure of the actual active call still releases capture');
    await receive(pages.viewer,'call.ended',{callId:'voice-one'});
    await pages.host.evaluate(async()=>{S.v='precall';await ZimiMedia.prepare(false);S.v='dial';});
    await receive(pages.host,'call.created',{callId:'unanswered',to:'viewer',voice:true});
    await pages.host.evaluate(()=>{S.v='precall';document.dispatchEvent(new Event('aurora:navigate'));});
    await receive(pages.host,'call.ended',{callId:'unanswered'});
    assert.equal(await pages.host.evaluate(()=>tracks.every(track=>track.readyState==='ended')),true,'An unanswered call releases prepared capture before reconnecting');

    const cancelled = await pages.host.evaluate(async () => {
      S.v='broadcast';
      const original=navigator.mediaDevices.getUserMedia;
      let release;
      navigator.mediaDevices.getUserMedia=async constraints=>{const stream=await original(constraints);await new Promise(resolve=>{release=resolve});return stream};
      const pending=ZimiMedia.prepare(true).then(()=>false,()=>true);
      while(!release) await new Promise(resolve=>setTimeout(resolve,10));
      S.v='home';document.dispatchEvent(new Event('aurora:navigate'));release();
      const rejected=await pending;
      navigator.mediaDevices.getUserMedia=original;
      return {rejected,stopped:tracks.every(track=>track.readyState==='ended')};
    });
    assert.deepEqual(cancelled, {rejected:true,stopped:true}, 'Leaving during a permission request stops late-arriving tracks');
    const flipCancelled = await pages.host.evaluate(async () => {
      S.v='broadcast';S.cam=1;S.mic=1;await ZimiMedia.prepare(true);
      const original=navigator.mediaDevices.getUserMedia;
      let release;
      window.simulateCamera='environment';
      navigator.mediaDevices.getUserMedia=async constraints=>{const stream=await original(constraints);await new Promise(resolve=>{release=resolve});return stream};
      const pending=ZimiMedia.flipCamera().then(()=>false,()=>true);
      while(!release)await new Promise(resolve=>setTimeout(resolve,10));
      ZimiMedia.stop();release();
      const rejected=await pending;
      navigator.mediaDevices.getUserMedia=original;window.simulateCamera=null;
      return {rejected,stopped:tracks.every(track=>track.readyState==='ended'),switching:ZimiMedia.getState().switchingCamera};
    });
    assert.deepEqual(flipCancelled,{rejected:true,stopped:true,switching:false},'Leaving during a camera switch stops both old and late-arriving cameras');
    const replaceCancelled = await pages.host.evaluate(async () => {
      S.v='broadcast';await ZimiMedia.prepare(true);S.v='live';await ZimiMedia.openStream({id:'cancel-switch',hostId:'host'},true);
      Native.receive('stream.peer',{streamId:'cancel-switch',userId:'spectator'});
      const sender=peerConnections.at(-1).getSenders().find(sender=>sender.track?.kind==='video'), replace=sender.replaceTrack.bind(sender);
      let release;window.simulateCamera='environment';
      sender.replaceTrack=async track=>{await replace(track);await new Promise(resolve=>{release=resolve})};
      const pending=ZimiMedia.flipCamera().then(()=>false,()=>true);
      while(!release)await new Promise(resolve=>setTimeout(resolve,10));
      ZimiMedia.stop();const stoppedImmediately=tracks.every(track=>track.readyState==='ended');release();
      const rejected=await pending;window.simulateCamera=null;
      return {stoppedImmediately,rejected};
    });
    assert.deepEqual(replaceCancelled,{stoppedImmediately:true,rejected:true},'Leaving during sender replacement releases the new capture immediately, before its pending promise resolves');
    const flipDenied = await pages.host.evaluate(async () => {
      S.v='broadcast';await ZimiMedia.prepare(true);
      const original=tracks.findLast(track=>track.kind==='video');
      navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Permission denied','NotAllowedError')};
      let message='';try{await ZimiMedia.flipCamera()}catch(error){message=error.message}
      const preserved=original.readyState==='live';ZimiMedia.stop();return {message,preserved};
    });
    assert.equal(flipDenied.preserved,true,'Denied camera switching leaves the existing capture running');
    assert.match(flipDenied.message,/Allow access in your device settings/);
    const denied = await pages.host.evaluate(async () => {
      navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Permission denied','NotAllowedError')};
      try {await ZimiMedia.prepare(true);return ''} catch(error){return error.message}
    });
    assert.match(denied, /Allow access in your device settings/);

    await pages.viewer.clock.install();
    await pages.viewer.evaluate(async()=>{S.v='incoming';await ZimiMedia.prepare(false);S.v='voice'});
    await receive(pages.viewer,'call.connected',{callId:'missing-offer',initiator:false,peerId:'host',voice:true});
    await pages.viewer.waitForFunction(()=>peerConnections.at(-1)?.connectionState==='new');
    await pages.viewer.clock.runFor(31000);
    assert.equal(messages.filter(message=>message.type==='call.end'&&message.data.callId==='missing-offer').length,1,'An unanswered media negotiation ends instead of staying on Connecting');
    assert.equal(await pages.viewer.evaluate(()=>tracks.every(track=>track.readyState==='ended')),true,'A timed-out negotiation releases the microphone');

    assert.deepEqual(errors, [], 'The browser has no uncaught errors');
    console.log('Home media: real two-peer video/voice transport, immediate SDP and decoded video during slow encoder/ICE acknowledgments, lost initial offer and answer recovery, continuous reduced-resolution playback, measured encoder/pacer adaptation and recovery, preference fallback, media-only attachments, ICE-only restart, handoff, camera flip/rollback, playback reuse, capture cleanup and permission errors passed.');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode=1; });
