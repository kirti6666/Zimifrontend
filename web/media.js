/* Real media stays in the WebView. The authenticated native bridge carries
   signaling only; camera/microphone capture begins from an explicit action. */
(function () {
  'use strict';
  if (window.ZimiMedia?.native) return;
  let local = null, remote = null, active = null, capture = null, pendingCall = null;
  let generation = 0, configRequest = null, cameraSwitch = null, switchingStream = null;
  let facingMode = 'user', playbackMuted = false, handoffCall = null;
  // The camera stream remains the source of device settings and camera flips.
  // Beauty supplies a separate track for both local preview and peer senders.
  let beauty = null, beautyRefresh = null, trackMutation = Promise.resolve();
  const peers = new Map(), earlySignals = [];
  const mediaViews = new Set(['broadcast', 'live', 'precall', 'dial', 'dialback', 'voice', 'call', 'hcall', 'ring', 'incoming', 'switch']);
  /* Cameras list their sizes in landscape and phones rotate the frames to portrait. Asking for a
     portrait size made the browser crop a narrow strip out of each frame (the zoomed preview);
     'none' keeps the camera's own framing so a full-screen video looks like a normal call. */
  const CAMERA_SIZE = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 }, resizeMode: 'none' };
  /* Last known frame shape per stream, so a redrawn video is laid out before its metadata loads. */
  const shapes = { local: '', remote: '' };
  let quality = 'good';
  // Keep motion smooth before reducing resolution. WebRTC still controls the
  // actual bitrate under these ceilings; a bandwidth-limited encoder is normal.
  const VIDEO_PROFILES = [
    { maxBitrate: 450000, maxFramerate: 20, maxEdge: 480 },
    { maxBitrate: 900000, maxFramerate: 24, maxEdge: 720 },
    { maxBitrate: 1800000, maxFramerate: 24, maxEdge: 1280 }
  ];
  const VIDEO_START_LEVEL = 1;
  const REMOTE_IMPAIRMENT_MS = 8000;
  const CALL_RETRY_MS = 3000, CALL_RECOVERY_LIMIT_MS = 30000;
  // ICE restarts only follow a failed/disconnected transport, a bounded number
  // of times. A slow first connection is still checking; restarting it throws
  // away relay allocations (limited per account) and starts again.
  const ICE_RESTART_GAP_MS = 6000, ICE_RESTART_LIMIT = 3;
  // TURN credentials last an hour. Ringing loads them, so answering does not.
  const ICE_CONFIG_TTL_MS = 30 * 60000;
  let iceCache = null;
  const MEDIA_SELECTOR = 'video[data-zimi-local], video[data-zimi-remote], audio[data-zimi-remote]';

  // Connect the new layout before moving videos, so moveBefore can preserve their
  // decoder and playback state. Older WebViews resume from their pause event.
  function render(container, html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const available = [...container.querySelectorAll(MEDIA_SELECTOR)];
    if (!available.length) { container.replaceChildren(template.content); return; }
    const previous = [...container.childNodes], slots = [...template.content.querySelectorAll(MEDIA_SELECTOR)], preserved = new Set();
    container.append(template.content);
    slots.forEach(slot => {
      const index = available.findIndex(el => el.tagName === slot.tagName && el.hasAttribute('data-zimi-local') === slot.hasAttribute('data-zimi-local'));
      if (index < 0) return;
      const video = available.splice(index, 1)[0];
      preserved.add(video);
      if (typeof slot.parentElement?.moveBefore === 'function') {
        slot.parentElement.moveBefore(video, slot); slot.remove();
      } else slot.replaceWith(video);
    });
    previous.forEach(node => { if (!preserved.has(node)) node.remove(); });
  }
  function paintQuality() {
    document.querySelectorAll('[data-zimi-network]').forEach(el => {
      el.hidden = quality === 'good';
      el.dataset.quality = quality;
      const label = quality === 'reconnecting' ? 'Reconnecting' : 'Poor connection';
      const text = el.querySelector('span');
      if (text && text.textContent !== label) text.textContent = label;
    });
  }
  function setQuality(value) { quality = value; paintQuality(); }

  function status(message, error) {
    if (typeof Home !== 'undefined') Home.mediaStatus = message;
    if (typeof S !== 'undefined') S.mediaStatus = message;
    document.querySelectorAll('.zh-media-status, [data-zimi-media-status]').forEach(el => { el.textContent = message; });
    if (error && typeof appNotice === 'function') appNotice(message);
  }
  function explain(error) {
    const name = error && error.name;
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'Camera or microphone access was denied. Allow access in your device settings, then try again.';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'A camera or microphone could not be found on this device.';
    if (name === 'NotReadableError' || name === 'TrackStartError') return 'Your camera or microphone is in use by another app. Close it and try again.';
    if (name === 'OverconstrainedError') return 'This device cannot use the requested camera. Try another device or a voice call.';
    return error && error.message ? error.message : 'The media connection could not be started. Please try again.';
  }
  function stopTracks(stream) {
    if (stream) stream.getTracks().forEach(track => { track.onended = null; track.stop(); });
  }
  function outgoing() { return beauty?.stream || local; }
  function serializeTracks(work) {
    const pending = trackMutation.then(work, work);
    trackMutation = pending.catch(() => {});
    return pending;
  }
  function releaseBeauty() {
    beautyRefresh = null;
    window.ZimiBeauty?.stop();
    const previous = beauty;
    beauty = null;
    previous?.destroy();
  }
  function refreshBeauty() {
    if (beautyRefresh) { beautyRefresh.dirty = true; return beautyRefresh.promise; }
    const job = { dirty: true, version: generation, promise: null };
    beautyRefresh = job;
    const current = stream => beautyRefresh === job && generation === job.version && local === stream && stream?.getVideoTracks().some(track => track.readyState === 'live');
    job.promise = (async () => {
      while (job.dirty && beautyRefresh === job && generation === job.version) {
        job.dirty = false;
        const stream = local;
        if (!current(stream)) return;
        let next = null;
        try { next = await window.ZimiBeauty?.create(stream) || null; }
        catch (_) { /* Beauty is optional; camera and calls remain usable. */ }
        if (!current(stream)) { if (next !== beauty) next?.destroy(); return; }
        await serializeTracks(async () => {
          if (!current(stream)) { if (next !== beauty) next?.destroy(); return; }
          const previous = beauty;
          if (next === previous) { attach(); return; }
          const oldTrack = outgoing()?.getVideoTracks()[0];
          const nextTrack = (next?.stream || stream).getVideoTracks()[0];
          if (!nextTrack || nextTrack.readyState !== 'live') { next?.destroy(); return; }
          nextTrack.enabled = cameraEnabled();
          next?.setEnabled(cameraEnabled());
          const replaced = new Set();
          try {
            // Include peers joining while an earlier replacement is pending.
            while (true) {
              const senders = [...peers.values()].flatMap(peer => peer.pc.getSenders()).filter(sender => sender.track === oldTrack && !replaced.has(sender));
              if (!senders.length) break;
              const results = await Promise.allSettled(senders.map(async sender => { replaced.add(sender); await sender.replaceTrack(nextTrack); }));
              if (!current(stream)) { if (next !== beauty) next?.destroy(); return; }
              const failure = results.find(result => result.status === 'rejected');
              if (failure) throw failure.reason;
            }
            if (!current(stream)) { if (next !== beauty) next?.destroy(); return; }
            beauty = next;
            previous?.destroy();
            attach();
            retuneVideo();
          } catch (_) {
            // A failed optional effect must preserve the camera already in use.
            if (current(stream)) {
              const senders = new Set([...peers.values()].flatMap(peer => peer.pc.getSenders()));
              await Promise.allSettled([...replaced].filter(sender => senders.has(sender)).map(sender => sender.replaceTrack(oldTrack)));
            }
            if (next !== beauty) next?.destroy();
            window.ZimiBeauty?.unavailable?.();
          }
        });
      }
    })();
    job.promise.then(() => { if (beautyRefresh === job) beautyRefresh = null; }, () => { if (beautyRefresh === job) beautyRefresh = null; });
    return job.promise;
  }
  function closePeer(id) {
    const peer = peers.get(id);
    if (!peer) return;
    peers.delete(id);
    peer.pc.onicecandidate = null;
    peer.pc.ontrack = null;
    peer.pc.onconnectionstatechange = null;
    peer.pc.oniceconnectionstatechange = null;
    clearInterval(peer.monitor);
    clearTimeout(peer.recoveryTimer);
    peer.pc.close();
  }
  function clearPeers() {
    [...peers.keys()].forEach(closePeer);
    stopTracks(remote);
    remote = null;
    setQuality('good');
  }
  function stop() {
    generation++;
    active = null;
    handoffCall = null;
    pendingCall = null;
    capture = null;
    cameraSwitch = null;
    stopTracks(switchingStream);
    switchingStream = null;
    facingMode = 'user';
    playbackMuted = false;
    earlySignals.length = 0;
    clearPeers();
    releaseBeauty();
    trackMutation = Promise.resolve();
    stopTracks(local);
    local = null;
    shapes.local = shapes.remote = '';
    setQuality('good');
    if (configRequest) {
      const pending = configRequest;
      configRequest = null;
      clearTimeout(pending.timer);
      pending.reject(new Error('Media connection cancelled.'));
    }
    document.querySelectorAll('video[data-zimi-local], video[data-zimi-remote], audio[data-zimi-remote]').forEach(el => {
      el.pause();
      el.srcObject = null;
    });
  }
  function cameraEnabled() {
    if (active && active.kind === 'call' && active.voice) return false;
    if (typeof S === 'undefined') return true;
    const inCall = active && active.kind === 'call' || ['precall', 'dial', 'dialback', 'call', 'hcall', 'ring', 'switch'].includes(S.v) || !!S.bgCall;
    return inCall && typeof camOn === 'function' ? !!camOn() : S.cam !== 0;
  }
  /* data-zimi-shape lets full-screen stages fill the screen with portrait frames and show
     landscape ones (tablets, desktop webcams) whole instead of zooming into them. */
  function watchShape(el, kind) {
    if (shapes[kind]) el.dataset.zimiShape = shapes[kind];
    if (el.zimiShapeWatched) return;
    el.zimiShapeWatched = true;
    const update = () => {
      if (!el.videoWidth || !el.videoHeight) return;
      const shape = el.videoWidth > el.videoHeight ? 'landscape' : 'portrait';
      el.dataset.zimiShape = shape;
      if (el.srcObject && el.srcObject === (kind === 'local' ? outgoing() : remote)) shapes[kind] = shape;
    };
    el.addEventListener('loadedmetadata', update);
    el.addEventListener('resize', update);
  }
  function attach() {
    paintQuality();
    if (switchingStream) switchingStream.getVideoTracks().forEach(track => { track.enabled = cameraEnabled(); });
    if (local) {
      const muted = typeof S !== 'undefined' && S.mic === 0;
      const videoOn = cameraEnabled();
      local.getAudioTracks().forEach(track => { track.enabled = !muted; });
      local.getVideoTracks().forEach(track => { track.enabled = videoOn; });
      beauty?.setEnabled(videoOn);
    }
    [['local', outgoing()], ['remote', remote]].forEach(([kind, stream]) => {
      document.querySelectorAll(`video[data-zimi-${kind}], audio[data-zimi-${kind}]`).forEach(el => {
        if (!el.zimiPlaybackWatched) {
          el.zimiPlaybackWatched = true;
          el.addEventListener('pause', () => {
            // A fallback DOM move can pause media after attach() has already run.
            if (!el.isConnected || document.hidden || !el.srcObject || ![outgoing(), remote].includes(el.srcObject)) return;
            el.play()?.catch(() => {});
          });
        }
        el.muted = kind === 'local' || playbackMuted;
        if (kind === 'local') el.dataset.zimiFacing = facingMode;
        if (el.tagName === 'VIDEO') watchShape(el, kind);
        const unchanged = el.srcObject === stream;
        if (!unchanged) el.srcObject = stream;
        el.playsInline = true;
        el.autoplay = true;
        if (!stream || unchanged && !el.paused) return;
        const playing = el.play();
        if (playing && playing.catch) playing.catch(() => {
          if (el.srcObject !== stream || kind === 'local') return;
          el.controls = true;
          status('Tap the video to start playback and hear audio.');
        });
      });
    });
  }
  async function prepare(video) {
    if (typeof DEMO !== 'undefined' && DEMO) throw new Error('Camera and microphone are available in the connected app.');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Camera and microphone access is unavailable. Open the app on a supported device with camera permissions enabled.');
    if (typeof RTCPeerConnection === 'undefined') throw new Error('Live video is not supported by this device. Please update your app or system WebView.');
    if (cameraSwitch) {
      const requestedAt = generation;
      try { await cameraSwitch; } catch (_) { /* A failed flip leaves the original capture usable. */ }
      if (requestedAt !== generation) throw new Error('Camera request cancelled. Start again when you are ready.');
    }
    if (capture) {
      const requestedAt = generation;
      try { await capture; } catch (error) { throw new Error(explain(error)); }
      if (requestedAt !== generation) throw new Error('Camera request cancelled. Start again when you are ready.');
    }
    if (local && local.getAudioTracks().some(track => track.readyState === 'live') && (!video || local.getVideoTracks().some(track => track.readyState === 'live'))) {
      // Keep the current video call intact until the waiting call is accepted.
      // connectCall clears the handoff and retires video for the confirmed voice call.
      if (!video && !(handoffCall && active?.kind === 'call' && active.id === handoffCall)) {
        releaseBeauty();
        local.getVideoTracks().forEach(track => { track.stop(); local.removeTrack(track); });
      }
      attach();
      if (video) void refreshBeauty();
      return local;
    }
    releaseBeauty();
    stopTracks(local);
    local = null;
    const version = generation;
    const pending = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? { facingMode: 'user', ...CAMERA_SIZE } : false });
    capture = pending;
    try {
      const stream = await pending;
      if (version !== generation) {
        stopTracks(stream);
        throw new Error('Camera request cancelled. Start again when you are ready.');
      }
      local = stream;
      facingMode = local.getVideoTracks()[0]?.getSettings?.().facingMode || 'user';
      local.getTracks().forEach(track => {
        track.onended = () => { if (local === stream) status('Camera or microphone access ended. Leave and reconnect to continue.', true); };
      });
      attach();
      if (video) void refreshBeauty();
      return stream;
    } catch (error) {
      throw new Error(explain(error));
    } finally {
      if (capture === pending) capture = null;
    }
  }
  function setPlaybackMuted(muted) {
    playbackMuted = !!muted;
    attach();
    return playbackMuted;
  }
  /** Whether this device's camera is capturing (it may still be turned off for the call). */
  function hasVideo() { return !!local && local.getVideoTracks().some(track => track.readyState === 'live'); }
  function getState() {
    return {
      facingMode, playbackMuted, switchingCamera: !!cameraSwitch, connectionQuality: quality,
      microphoneEnabled: typeof S === 'undefined' || S.mic !== 0,
      cameraEnabled: cameraEnabled()
    };
  }
  function flipCamera() {
    // Coalesce repeated presses so a slow permission dialog cannot open more
    // cameras or race a later camera selection.
    if (cameraSwitch) return cameraSwitch;
    const stream = local, oldTrack = stream && stream.getVideoTracks()[0];
    if (!oldTrack || oldTrack.readyState !== 'live' || active && active.kind === 'call' && active.voice) {
      return Promise.reject(new Error('Start a video call or broadcast before switching cameras.'));
    }
    const version = generation, settings = oldTrack.getSettings ? oldTrack.getSettings() : {};
    const nextFacing = (settings.facingMode || facingMode) === 'environment' ? 'user' : 'environment';
    let released = false;
    const current = () => version === generation && local === stream && (oldTrack.readyState === 'live' || released);
    const cancelled = () => new Error('Camera switch cancelled.');
    const pending = serializeTracks(async () => {
      let acquired = null, nextTrack = null, committed = false, switchFailure = null;
      const replaced = new Set();
      try {
        let devices = [];
        if (navigator.mediaDevices.enumerateDevices) {
          try { devices = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput'); } catch (_) { /* Facing mode still works without a device list. */ }
        }
        if (!current()) throw cancelled();
        const alternatives = settings.deviceId ? devices.filter(device => device.deviceId && device.deviceId !== settings.deviceId) : [];
        const matching = alternatives.find(device => (nextFacing === 'environment' ? /back|rear|environment/i : /front|user|facetime/i).test(device.label));
        const device = matching || alternatives[0];
        const video = { ...CAMERA_SIZE, ...(device ? { deviceId: { exact: device.deviceId } } : { facingMode: { exact: nextFacing } }) };
        try {
          acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video });
        } catch (error) {
          // Some mobile devices permit only one active camera. Keep the
          // original camera on other failures (especially denied permission).
          if (!current() || !['NotReadableError', 'AbortError'].includes(error?.name)) throw error;
          released = true;
          oldTrack.onended = null;
          oldTrack.stop();
          try {
            acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video });
          } catch (retryError) {
            if (!current()) throw cancelled();
            switchFailure = retryError;
            const previousCamera = settings.deviceId ? { deviceId: { exact: settings.deviceId } } : { facingMode: settings.facingMode || facingMode };
            try { acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video: previousCamera }); }
            catch (_) {
              const message = 'The camera could not be restarted. Reconnect to continue.';
              if (active) fail(active, new Error(message));
              else { stop(); status(message, true); }
              throw new Error(message);
            }
          }
        }
        if (!current()) throw cancelled();
        switchingStream = acquired;
        nextTrack = acquired.getVideoTracks()[0];
        if (!nextTrack) throw new Error('The selected camera did not provide video. Your current camera is still selected.');
        nextTrack.enabled = cameraEnabled();
        // A live broadcast has one sender per viewer. Include any viewers who
        // join while a preceding replaceTrack promise is still resolving.
        while (true) {
          const senders = [...peers.values()].flatMap(peer => peer.pc.getSenders()).filter(sender => sender.track === oldTrack && !replaced.has(sender));
          if (!senders.length) break;
          const results = await Promise.allSettled(senders.map(async sender => { replaced.add(sender); await sender.replaceTrack(nextTrack); }));
          if (!current()) throw cancelled();
          const failure = results.find(result => result.status === 'rejected');
          if (failure) throw failure.reason;
        }
        if (!current()) throw cancelled();
        stream.removeTrack(oldTrack);
        stream.addTrack(nextTrack);
        facingMode = nextTrack.getSettings?.().facingMode || (switchFailure ? settings.facingMode || facingMode : nextFacing);
        nextTrack.onended = () => { if (local === stream) status('Camera access ended. Leave and reconnect to continue.', true); };
        oldTrack.onended = null;
        oldTrack.stop();
        acquired.getTracks().filter(track => track !== nextTrack).forEach(track => track.stop());
        if (switchingStream === acquired) switchingStream = null;
        acquired = null;
        committed = true;
        attach();
        retuneVideo();
        if (switchFailure) throw new Error('The camera could not be switched. Your previous camera has been restored.');
        return facingMode;
      } catch (error) {
        if (!committed && current() && released) {
          const message = 'The camera could not be switched. Reconnect to continue.';
          if (active) fail(active, new Error(message));
          else { stop(); status(message, true); }
        } else if (!committed && current() && replaced.size) {
          const liveSenders = new Set([...peers.values()].flatMap(peer => peer.pc.getSenders()));
          const rollback = await Promise.allSettled([...replaced].filter(sender => liveSenders.has(sender)).map(sender => sender.replaceTrack(oldTrack)));
          if (current() && rollback.some(result => result.status === 'rejected') && active) fail(active, new Error('The camera could not be restored. Reconnect to continue.'));
        }
        stopTracks(acquired);
        if (switchingStream === acquired) switchingStream = null;
        if (error?.name === 'OverconstrainedError' || error?.name === 'NotFoundError') throw new Error('Another camera is not available on this device. Your current camera is still selected.');
        throw new Error(explain(error));
      }
    });
    cameraSwitch = pending;
    const finished = () => { if (cameraSwitch === pending) { cameraSwitch = null; if (version === generation && local === stream) void refreshBeauty(); } };
    pending.then(finished, finished);
    return pending;
  }
  function iceConfig() {
    if (iceCache && iceCache.until > Date.now()) return Promise.resolve({ iceServers: iceCache.servers });
    if (configRequest) return configRequest.promise;
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    const pending = { promise, resolve, reject, timer: null };
    pending.timer = setTimeout(() => {
      if (configRequest !== pending) return;
      configRequest = null;
      reject(new Error('Could not load the video connection settings. Check your connection and try again.'));
    }, 15000);
    configRequest = pending;
    Native.send('rtc.config');
    return promise;
  }
  Native.on('rtc.config', data => {
    if (!configRequest) return;
    const pending = configRequest;
    configRequest = null;
    clearTimeout(pending.timer);
    if (!Array.isArray(data.iceServers)) return pending.reject(new Error('The server returned invalid video connection settings.'));
    iceCache = { servers: data.iceServers, until: Date.now() + ICE_CONFIG_TTL_MS };
    pending.resolve({ iceServers: data.iceServers });
  });
  function prefetchIceConfig() { if (typeof DEMO === 'undefined' || !DEMO) iceConfig().catch(() => {}); }
  // The credentials name the signed-in account.
  ['session', 'auth.ok', 'session.none', 'session.expired'].forEach(type => Native.on(type, () => { iceCache = null; }));
  function sendSignal(session, to, signal) {
    if (active !== session) return;
    Native.send(session.kind === 'stream' ? 'stream.signal' : 'rtc.signal', session.kind === 'stream'
      ? { streamId: session.id, to, ...signal }
      : { callId: session.id, ...signal });
  }
  function rememberDescription(peer) {
    const { type, sdp } = peer.pc.localDescription;
    // localDescription.sdp can grow as ICE candidates arrive. Retries must
    // carry the exact same SDP so the receiving peer can recognize the offer.
    peer.description = { type, sdp };
  }
  function resendDescription(session, peer, withCandidates = false) {
    if (!peer.description) return;
    sendSignal(session, peer.id, { description: peer.description });
    if (withCandidates) peer.candidates.forEach(candidate => sendSignal(session, peer.id, { candidate }));
  }
  async function addCandidate(session, peer, candidate) {
    try { await peer.pc.addIceCandidate(candidate); }
    catch (error) {
      // Call retries can replay a candidate from a retired ICE generation.
      if (session.kind !== 'call') throw error;
    }
  }
  /* Switching calls: the call being left closes its connection, but the camera and microphone stay for the next one. */
  function handoff(callId) { handoffCall = callId || null; }
  function releaseCall() { active = null; earlySignals.length = 0; clearPeers(); }
  function fail(session, error) {
    if (active !== session) return;
    if (session.kind === 'call' && handoffCall === session.id) return releaseCall();
    const message = explain(error);
    Native.send(session.kind === 'call' ? 'call.end' : session.hosting ? 'stream.end' : 'stream.leave', session.kind === 'call' ? { callId: session.id, reason: 'media_failed' } : { streamId: session.id });
    if (active !== session) return;
    stop();
    status(message, true);
    // Signaling may be offline when media recovery fails. End the matching UI
    // locally as well, so its timer/minimized banner cannot outlive the media.
    // The remote path does not send a second call.end request.
    if (session.kind === 'call') Native.receive({ type: 'call.ended', data: { callId: session.id } });
  }
  function videoEncoding(track, level) {
    const profile = VIDEO_PROFILES[level], settings = track.getSettings?.() || {};
    const edge = Math.max(settings.width || 0, settings.height || 0);
    // Scale the full frame, never crop or upscale. An already-small processed
    // camera must not be scaled down again by a fixed camera-size multiplier.
    return { maxBitrate: profile.maxBitrate, maxFramerate: profile.maxFramerate,
      scaleResolutionDownBy: Math.max(1, edge / profile.maxEdge) };
  }
  function tuneVideo(peer, level) {
    peer.videoLevel = level;peer.tuneDirty = true;
    if (peer.tuning) return peer.tuning;
    const current = () => peers.get(peer.id) === peer && peer.pc.signalingState !== 'closed';
    // Parameters transactions and replaceTrack must not invalidate each other.
    // Coalesce later requests instead of dropping a reduction while one waits.
    const job = serializeTracks(async () => {
      while (peer.tuneDirty && current()) {
        peer.tuneDirty = false;
        const selected = peer.videoLevel, senders = peer.pc.getSenders().filter(sender => sender.track?.kind === 'video' && sender.getParameters && sender.setParameters);
        const signature = selected + ':' + senders.map(sender => sender.track.id + ':' + videoEncoding(sender.track, selected).scaleResolutionDownBy).join(',');
        if (signature === peer.videoSignature) continue;
        let applied = 0;
        try {
          for (const sender of senders) {
            if (!current()) return;
            const track = sender.track, encoding = videoEncoding(track, selected);
            let params = sender.getParameters();
            if (!params.encodings?.length) continue;
            params.encodings.forEach(value => Object.assign(value, encoding));
            if (peer.framePreference !== false) params.degradationPreference = 'maintain-framerate';
            else delete params.degradationPreference;
            try { await sender.setParameters(params); }
            catch (error) {
              if (!current()) return;
              if (peer.framePreference === false) throw error;
              peer.framePreference = false;
              params = sender.getParameters();
              if (!params.encodings?.length) continue;
              delete params.degradationPreference;
              params.encodings.forEach(value => Object.assign(value, encoding));
              await sender.setParameters(params);
            }
            if (!current()) return;
            applied++;
          }
          if (applied === senders.length) {
            peer.videoSignature = signature;
            if (peer.tuned !== selected) peer.targetSamples = 0;
            peer.tuned = selected;
          }
        } catch (_) { /* Unsupported limits fall back to browser congestion control; retry on the next sample. */ }
      }
    });
    peer.tuning = job;
    const finished = () => {
      if (peer.tuning !== job) return;
      peer.tuning = null;
      if (peer.tuneDirty && current()) void tuneVideo(peer, peer.videoLevel);
    };
    job.then(finished, finished);
    return job;
  }
  function retuneVideo() {
    peers.forEach(peer => { if (peer.adaptiveVideo) void tuneVideo(peer, peer.videoLevel ?? VIDEO_START_LEVEL); });
  }
  async function sampleQuality(session, id, peer) {
    if (active !== session || peers.get(id) !== peer || peer.sampling || !peer.pc.getStats) return;
    peer.sampling = true;
    try {
      const report = await peer.pc.getStats();
      if (active !== session || peers.get(id) !== peer) return;
      let poor = navigator.onLine === false, outgoingPoor = poor, severe = false;
      let freshReport = poor, heldPoor = false, heldOutgoingPoor = false;
      let cpuLimited = false, availableBitrate;
      const current = peer.tuned ?? VIDEO_START_LEVEL;
      const sampledAt = performance.now();
      const nextStats = new Map();
      let selectedPair;
      report.forEach(stat => {
        if (stat.type === 'transport' && stat.selectedCandidatePairId) selectedPair = stat.selectedCandidatePairId;
      });
      report.forEach(stat => {
        if (stat.type === 'candidate-pair' && (selectedPair ? stat.id === selectedPair : stat.state === 'succeeded' && stat.nominated)) {
          const before = peer.stats.get(stat.id);
          if (!before || stat.timestamp == null || before.timestamp == null || stat.timestamp > before.timestamp) freshReport = true;
          nextStats.set(stat.id, { timestamp: stat.timestamp });
          // A distant relay raises propagation delay without proving congestion.
          // Warn about sustained extreme delay, but do not blur a healthy sender.
          if (stat.currentRoundTripTime > 1.2) poor = true;
          if (stat.availableOutgoingBitrate > 0) availableBitrate = stat.availableOutgoingBitrate;
        }
        if (['inbound-rtp', 'remote-inbound-rtp'].includes(stat.type)) {
          const before = peer.stats.get(stat.id);
          const updated = !before || stat.timestamp == null || before.timestamp == null || stat.timestamp > before.timestamp;
          // getStats() collection timestamps can advance without a new RTCP
          // receiver report. Reusing its last fractionLost forever held calls
          // at low quality even after the network recovered.
          const feedbackChanged = !before || ['reportsReceived', 'roundTripTimeMeasurements', 'remoteTimestamp'].some(key =>
            Number.isFinite(stat[key]) && Number.isFinite(before[key]) && stat[key] > before[key]) ||
            ['packetsReceived', 'packetsLost', 'fractionLost', 'jitter', 'roundTripTime'].some(key =>
              Number.isFinite(stat[key]) && stat[key] !== before[key === 'packetsReceived' ? 'received' : key === 'packetsLost' ? 'lost' : key]);
          const fresh = updated && (stat.type !== 'remote-inbound-rtp' || feedbackChanged);
          if (fresh) freshReport = true;
          let impaired = fresh && stat.jitter > .08;
          // Remote receiver reports may omit packetsReceived. Their fractionLost
          // describes the last RTCP interval, unlike cumulative packetsLost.
          let loss = fresh && stat.type === 'remote-inbound-rtp' ? stat.fractionLost || 0 : 0;
          if (before && fresh) {
            const received = Math.max(0, (stat.packetsReceived || 0) - before.received);
            const lost = Math.max(0, (stat.packetsLost || 0) - before.lost);
            if (typeof stat.packetsReceived === 'number' && received + lost >= 20) loss = Math.max(loss, lost / (received + lost));
            // Decoder/CPU freezes alone do not establish network impairment.
            if (stat.freezeCount > before.freezes && stat.jitter > .08) impaired = true;
          }
          if (loss > .08) impaired = true;
          // Ordinary mobile jitter may justify a gentler sender ceiling, but
          // only loss, severe jitter or jitter-correlated freezes warns the user.
          const warn = fresh && (loss > .08 || stat.jitter > .2 || before && stat.freezeCount > before.freezes && stat.jitter > .08);
          if (warn) poor = true;
          // Receiving bad video must not also blur the video we send back.
          let remotePoor = false, remoteSevere = false, remoteWarn = false, impairedUntil = 0;
          if (stat.type === 'remote-inbound-rtp') {
            // Receiver reports arrive less often than local encoder/ICE stats.
            // A healthy local poll cannot erase recent receiver-observed loss.
            // Fresh healthy RTCP clears it; missing feedback expires promptly.
            if (fresh) {
              remotePoor = impaired;
              remoteSevere = loss > .2;
              remoteWarn = warn;
              impairedUntil = impaired ? sampledAt + REMOTE_IMPAIRMENT_MS : 0;
            } else if (before?.impairedUntil > sampledAt) {
              remotePoor = !!before.remotePoor;remoteSevere = !!before.remoteSevere;remoteWarn = !!before.remoteWarn;impairedUntil = before.impairedUntil;
            }
            if (fresh) {
              if (remotePoor) outgoingPoor = true;
              if (remoteSevere) severe = true;
            } else {
              // Holding one RTCP report prevents premature recovery. It must
              // not become several bad intervals as unrelated ICE/RTP polls
              // advance, repeatedly shrinking video or flashing a warning.
              heldOutgoingPoor ||= remotePoor;
              heldPoor ||= remoteWarn;
            }
          }
          if (fresh && stat.roundTripTime > 1.2) poor = true;
          nextStats.set(stat.id, {
            timestamp: stat.timestamp, received: stat.packetsReceived || 0, lost: stat.packetsLost || 0,
            freezes: stat.freezeCount || 0, fractionLost: stat.fractionLost, jitter: stat.jitter,
            roundTripTime: stat.roundTripTime, reportsReceived: stat.reportsReceived,
            roundTripTimeMeasurements: stat.roundTripTimeMeasurements, remoteTimestamp: stat.remoteTimestamp,
            remotePoor, remoteSevere, remoteWarn, impairedUntil
          });
        }
        if (stat.type === 'outbound-rtp' && (stat.kind === 'video' || stat.mediaType === 'video')) {
          const before = peer.stats.get(stat.id), videoOn = cameraEnabled() && stat.active !== false;
          const updated = !before || stat.timestamp == null || before.timestamp == null || stat.timestamp > before.timestamp;
          if (updated) freshReport = true;
          if (videoOn && updated) {
            if (stat.qualityLimitationReason === 'cpu') cpuLimited = true;
            // These counters are cumulative. Use only a fresh, non-reset
            // interval so old keyframes and camera changes cannot hold a call
            // at low quality after the device has recovered.
            if (before && !(stat.timestamp <= before.timestamp)) {
              const frames = stat.framesEncoded - before.frames, encode = stat.totalEncodeTime - before.encode;
              if (frames > 0 && encode >= 0 && encode / frames > 1 / VIDEO_PROFILES[current].maxFramerate) cpuLimited = true;
              const packets = stat.packetsSent - before.packets, delay = stat.totalPacketSendDelay - before.delay;
              if (packets >= 20 && delay >= 0 && delay / packets > .12) {
                poor = outgoingPoor = true;
                if (delay / packets > .3) severe = true;
              }
            }
            // A bandwidth estimate alone is normal. Actual lost encoder motion
            // despite a healthy camera source is a reason to lower resolution.
            const source = report.get(stat.mediaSourceId);
            if (stat.qualityLimitationReason === 'bandwidth' && source?.framesPerSecond >= 18 && stat.framesPerSecond < source.framesPerSecond * .65) {
              poor = outgoingPoor = true;
              if (stat.framesPerSecond < 8) severe = true;
            }
          }
          nextStats.set(stat.id, { timestamp: stat.timestamp, frames: stat.framesEncoded, encode: stat.totalEncodeTime, packets: stat.packetsSent, delay: stat.totalPacketSendDelay });
        }
      });
      peer.stats = nextStats;
      if (!peerConnected(peer.pc)) return;
      // A repeated report supplies no evidence of either deterioration or
      // recovery. Keep hysteresis counts, while still following resized tracks.
      if (!freshReport) { await tuneVideo(peer, current); return; }
      // A low bandwidth estimate alone is not a failure: reducing our ceiling
      // again can prevent the estimator from probing upward after a brief dip.
      // Use it to size a reduction only when loss, jitter or delay confirms one.
      if (poor) { peer.poorSamples++; peer.goodSamples = 0; }
      else if (!heldPoor) { peer.poorSamples = 0; peer.goodSamples++; }
      if (peer.poorSamples >= 2) setQuality('poor');
      else if (peer.goodSamples >= 3) setQuality('good');
      if (heldOutgoingPoor && !outgoingPoor && !cpuLimited) { await tuneVideo(peer, current); return; }
      const target = outgoingPoor ? severe || availableBitrate < 600000 ? 0 : 1 : cpuLimited ? Math.max(0, current - 1) : 2;
      peer.targetSamples = peer.targetLevel === target ? peer.targetSamples + 1 : 1;
      peer.targetLevel = target;
      if (target < current && peer.targetSamples >= 2) await tuneVideo(peer, target);
      // Restore one step at a time after sustained recovery, avoiding repeated
      // jumps between a clear picture and the lowest quality on mobile data.
      else if (target > current && peer.targetSamples >= 3) await tuneVideo(peer, current + 1);
      else await tuneVideo(peer, current);
    } catch (_) { /* A stats read may race call cleanup or be unsupported. */ }
    finally { peer.sampling = false; }
  }
  function peerConnected(pc) {
    return pc.connectionState === 'connected' && !['disconnected', 'failed'].includes(pc.iceConnectionState);
  }
  function connectedPeer(session, peer) {
    const recovering = !!peer.recoveryStarted || quality === 'reconnecting';
    clearTimeout(peer.recoveryTimer); peer.recoveryTimer = null; peer.recoveryStarted = 0;
    peer.wasConnected = true; peer.restarts = 0;
    if (recovering) {
      // Pre-outage packet counters and warning samples belong to the old
      // interval. Require fresh evidence after connectivity returns.
      peer.stats.clear(); peer.poorSamples = peer.goodSamples = peer.targetSamples = 0;
      setQuality('good');
    }
    status(session.kind === 'stream' && session.hosting ? 'You are live.' : 'Connected');
    if (session.kind === 'call') void tuneVideo(peer, peer.videoLevel ?? VIDEO_START_LEVEL);
  }
  function resumePeer(session, id, peer) {
    if (active !== session || peers.get(id) !== peer || peerConnected(peer.pc)) return;
    // Resume the existing handshake immediately when signaling is available;
    // the recurring recovery timer and its original deadline still apply.
    enqueue(session, id, async current => {
      if (!peerConnected(current.pc)) resendDescription(session, current, true);
    });
    recoverPeer(session, id, peer);
  }
  function recoverPeer(session, id, peer, initial = false) {
    if (active !== session || peers.get(id) !== peer || peer.recoveryTimer) return;
    if (!peer.recoveryStarted) peer.recoveryStarted = Date.now();
    if (!initial) {
      setQuality('reconnecting');
      status(peer.wasConnected ? 'Connection interrupted. Reconnecting…' : 'Still connecting your call…');
    }
    peer.recoveryTimer = setTimeout(() => {
      peer.recoveryTimer = null;
      if (active !== session || peers.get(id) !== peer) return;
      if (peerConnected(peer.pc)) return connectedPeer(session, peer);
      const elapsed = Date.now() - peer.recoveryStarted;
      if (elapsed >= CALL_RECOVERY_LIMIT_MS)
        return fail(session, new Error(peer.wasConnected ? 'The media connection could not recover. Please reconnect.' : 'The call could not connect. Check your connection and try again.'));
      const pc = peer.pc, now = Date.now();
      const troubled = [pc.connectionState, pc.iceConnectionState].some(state => state === 'failed' || state === 'disconnected');
      // Only the original offerer restarts ICE, avoiding competing offers.
      const restart = peer.offerer && troubled && pc.signalingState === 'stable' && (peer.restarts || 0) < ICE_RESTART_LIMIT &&
        (!peer.restartedAt || now - peer.restartedAt >= ICE_RESTART_GAP_MS);
      if (restart) { peer.restarts = (peer.restarts || 0) + 1; peer.restartedAt = now; }
      enqueue(session, id, async current => {
        if (restart && current.pc.signalingState === 'stable') {
          current.candidates.length = 0;
          const description = await current.pc.createOffer({ iceRestart: true });
          if (active !== session || peers.get(id) !== current) return;
          await current.pc.setLocalDescription(description);
          if (active !== session || peers.get(id) !== current) return;
          rememberDescription(current);
          resendDescription(session, current, true);
        } else if (current.offerer && current.pc.signalingState === 'have-local-offer' && current.description?.type === 'offer') {
          // An unanswered offer goes again; the callee answers that duplicate.
          resendDescription(session, current, true);
        } else current.candidates.forEach(candidate => sendSignal(session, id, { candidate }));
      });
      recoverPeer(session, id, peer);
    }, CALL_RETRY_MS);
  }
  function newPeer(session, id, offerer) {
    if (peers.has(id)) return peers.get(id);
    const pc = new RTCPeerConnection({ ...session.config, bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' });
    const peer = { id, pc, adaptiveVideo:session.kind === 'call', videoLevel:VIDEO_START_LEVEL, pending: [], candidates: [], queue: Promise.resolve(), offerer, stats: new Map(), goodSamples: 0, poorSamples: 0, targetSamples: 0 };
    peers.set(id, peer);
    const published = outgoing();
    if ((session.kind === 'call' || session.hosting) && published) published.getTracks().forEach(track => pc.addTrack(track, published));
    pc.onicecandidate = event => {
      if (event.candidate) {
        const candidate = event.candidate.toJSON ? event.candidate.toJSON() : event.candidate;
        if (peer.candidates.length < 100) peer.candidates.push(candidate);
        sendSignal(session, id, { candidate });
      }
    };
    pc.ontrack = event => {
      if (active !== session || (session.kind === 'stream' && session.hosting)) return;
      if (event.streams && event.streams[0]) remote = event.streams[0];
      else {
        if (!remote) remote = new MediaStream();
        if (!remote.getTracks().some(track => track.id === event.track.id)) remote.addTrack(event.track);
      }
      attach();
    };
    pc.onconnectionstatechange = () => {
      if (active !== session) return;
      if (pc.connectionState === 'connected') {
        if (peerConnected(pc)) connectedPeer(session, peer);
        else if (session.kind === 'call') recoverPeer(session, id, peer);
      }
      if (pc.connectionState === 'disconnected') {
        if (session.kind === 'call') recoverPeer(session, id, peer);
        else status('Connection interrupted. Reconnecting…');
      }
      if (pc.connectionState === 'failed') {
        if (session.kind === 'stream' && session.hosting) { closePeer(id); status('One viewer disconnected. Your broadcast is still live.'); }
        else if (session.kind === 'call') recoverPeer(session, id, peer);
        else fail(session, new Error('The media connection failed. Please reconnect.'));
      }
    };
    if (session.kind === 'call') {
      pc.oniceconnectionstatechange = () => {
        if (active !== session || peers.get(id) !== peer) return;
        if (['failed', 'disconnected'].includes(pc.iceConnectionState)) recoverPeer(session, id, peer);
        else if (peer.recoveryStarted && peerConnected(pc)) connectedPeer(session, peer);
      };
      peer.monitor = setInterval(() => void sampleQuality(session, id, peer), 2000);
      // A lost first offer or answer can leave ICE in "new" forever.
      recoverPeer(session, id, peer, true);
    }
    return peer;
  }
  function enqueue(session, id, work) {
    const peer = peers.get(id);
    if (!peer) return;
    peer.queue = peer.queue.then(async () => {
      if (active === session && peers.get(id) === peer) await work(peer);
    }).catch(error => {
      if (active !== session || peers.get(id) !== peer) return;
      if (session.kind === 'stream' && session.hosting) { closePeer(id); status('Could not connect one viewer. They can rejoin the live session.'); }
      else fail(session, error);
    });
  }
  function offer(session, id) {
    const existing = peers.get(id);
    if (existing) {
      // A viewer may announce readiness after our first offer was sent. Replay
      // the outstanding negotiation rather than abandoning that viewer.
      if (existing.pc.connectionState !== 'connected') enqueue(session, id, async peer => {
        if (peer.description?.type === 'offer') resendDescription(session, peer, true);
      });
      return;
    }
    newPeer(session, id, true);
    enqueue(session, id, async peer => {
      const description = await peer.pc.createOffer();
      if (active !== session) return;
      await peer.pc.setLocalDescription(description);
      if (active !== session || peers.get(id) !== peer) return;
      rememberDescription(peer);
      resendDescription(session, peer);
      // Optional encoder tuning shares the track-replacement queue with beauty
      // and camera changes. Let ICE/DTLS proceed while that work completes.
      if (session.kind === 'call') void tuneVideo(peer, peer.videoLevel).catch(() => {});
    });
  }
  function receive(kind, data) {
    const id = kind === 'stream' ? data.streamId : data.callId;
    if (!active || active.kind !== kind || active.id !== id) {
      const expectedStream = kind === 'stream' && typeof Home !== 'undefined' && Home.stream?.id === id && typeof S !== 'undefined' && S.v === 'live';
      const expectedCall = kind === 'call' && (pendingCall === id || typeof S !== 'undefined' && S.callId === id);
      if (((kind === 'call' && local) || expectedCall || expectedStream) && earlySignals.length < 100) earlySignals.push({ kind, data });
      return;
    }
    const session = active;
    if (!session.ready) { if (session.signals.length < 100) session.signals.push(data); return; }
    const from = data.from;
    if (!from || (session.kind === 'call' && session.peerId && from !== session.peerId) || (session.kind === 'stream' && !session.hosting && from !== session.hostId)) return;
    const existing = peers.get(from);
    if (!existing) {
      if (session.hosting || session.initiator) return;
      newPeer(session, from, false);
    }
    enqueue(session, from, async peer => {
      if (data.description) {
        const description = data.description;
        if (description.type !== (peer.offerer ? 'answer' : 'offer')) return;
        if (peer.offerer && (peer.pc.signalingState !== 'have-local-offer' || peer.remoteAnswer === description.sdp)) return;
        if (session.kind === 'call' && description.type === 'offer' && peer.remoteOffer === description.sdp) {
          // The caller may have missed our answer. Replay it without applying
          // the same offer to the peer again or disturbing established media.
          if (peer.description?.type === 'answer') resendDescription(session, peer, true);
          return;
        }
        await peer.pc.setRemoteDescription(description);
        if (description.type === 'answer') peer.remoteAnswer = description.sdp;
        if (description.type === 'offer') {
          peer.remoteOffer = description.sdp;
          if (session.kind === 'call') peer.candidates.length = 0;
          const answer = await peer.pc.createAnswer();
          await peer.pc.setLocalDescription(answer);
          if (active !== session || peers.get(from) !== peer) return;
          rememberDescription(peer);
          resendDescription(session, peer);
          if (session.kind === 'call') void tuneVideo(peer, peer.videoLevel).catch(() => {});
        }
        // Candidates gathered before SDP are still applied in order, but their
        // processing must not delay the answer needed by the other peer.
        while (peer.pending.length && active === session && peers.get(from) === peer) await addCandidate(session, peer, peer.pending.shift());
      }
      if (data.candidate) {
        if (peer.pc.remoteDescription) await addCandidate(session, peer, data.candidate);
        else if (peer.pending.length < 100) peer.pending.push(data.candidate);
      }
    });
  }
  async function initialize(session) {
    session.config = await iceConfig();
    if (active !== session) return false;
    session.ready = true;
    attach();
    session.signals.splice(0).forEach(data => receive(session.kind, data));
    return true;
  }
  async function openStream(stream, hosting) {
    if (typeof DEMO !== 'undefined' && DEMO) return;
    if (active && active.kind === 'stream' && active.id === stream.id) { attach(); return; }
    clearPeers();
    if (!hosting) { releaseBeauty(); stopTracks(local); local = null; }
    const session = { kind: 'stream', id: stream.id, hostId: stream.hostId || stream.host?.id, hosting: !!hosting, ready: false, signals: [], waitingPeers: new Set() };
    active = session;
    earlySignals.splice(0).forEach(signal => { if (signal.kind === 'stream' && signal.data.streamId === session.id) session.signals.push(signal.data); });
    try {
      if (typeof RTCPeerConnection === 'undefined') throw new Error('Live video is not supported by this device. Update your app or system WebView.');
      if (hosting && !local) throw new Error('Camera access is needed to broadcast. Return to Go Live and allow access.');
      if (!await initialize(session)) return;
      session.waitingPeers.forEach(id => offer(session, id));
      session.waitingPeers.clear();
      status(hosting ? 'You are live. Waiting for viewers…' : 'Connecting to the live creator…');
      Native.send('stream.ready', { streamId: session.id });
    } catch (error) { fail(session, error); }
  }
  Native.on('stream.peer', data => {
    const session = active;
    if (!session || session.kind !== 'stream' || !session.hosting || session.id !== data.streamId || !data.userId) return;
    if (!session.ready) session.waitingPeers.add(data.userId);
    else offer(session, data.userId);
  });
  Native.on('stream.peerLeft', data => {
    if (active && active.kind === 'stream' && active.id === data.streamId) {
      active.waitingPeers.delete(data.userId);
      closePeer(data.userId);
    }
  });
  Native.on('stream.signal', data => receive('stream', data));
  Native.on('rtc.signal', data => receive('call', data));
  Native.on('call.created', data => { prefetchIceConfig(); if (!active && local) pendingCall = data.callId; });
  function selectedIncomingCall() {
    if (typeof S === 'undefined') return null;
    return S.answering?.callId || S.memberRing?.callId || (S.v === 'ring' ? S.caller?.callId : null) ||
      (S.bgCall?.ringing ? S.bgCall.callId : null);
  }
  Native.on('call.incoming', data => {
    prefetchIceConfig();
    // A queued caller does not own the camera/microphone prepared for another
    // incoming or outgoing call. Its terminal event must not release that media.
    if (!active && selectedIncomingCall() === data.callId) pendingCall = data.callId;
  });
  async function connectCall(data) {
    if (typeof DEMO !== 'undefined' && DEMO) return;
    if (active && active.kind === 'call' && active.id === data.callId) {
      peers.forEach((peer, id) => resumePeer(active, id, peer));
      return;
    }
    handoffCall = null;
    clearPeers();
    const session = { kind: 'call', id: data.callId, peerId: data.peerId, initiator: !!data.initiator, voice: !!data.voice, ready: false, signals: [] };
    pendingCall = null;
    active = session;
    try {
      const hasAudio = local?.getAudioTracks().some(track => track.readyState === 'live');
      const hasVideo = local?.getVideoTracks().some(track => track.readyState === 'live');
      if (session.voice && hasAudio && hasVideo) await prepare(false);
      // A verification accept receipt can fail just before the authoritative
      // socket acceptance arrives. Its retry UI releases capture for privacy;
      // reacquire only once the server confirms that this call connected.
      if (!hasAudio || !session.voice && !hasVideo) {
        if (session.peerId !== 'zimi-team') throw new Error('Camera or microphone access is needed. End the call and allow access when starting again.');
        await prepare(!session.voice);
      }
      if (active !== session) return;
      if (!await initialize(session)) return;
      if (!session.peerId) throw new Error('The call participant could not be identified. Please try again.');
      if (session.initiator) offer(session, session.peerId);
      else newPeer(session, session.peerId, false);
      earlySignals.splice(0).forEach(signal => receive(signal.kind, signal.data));
      status('Connecting your call…');
    } catch (error) { fail(session, error); }
  }
  Native.on('call.connected', connectCall);
  // Staff verification calls use the same call session, answered from verification-call.js.
  Native.on('verify.connected', connectCall);
  Native.on('verify.incoming', data => { prefetchIceConfig(); if (!active) pendingCall = data.callId; });
  Native.on('verify.ended', data => { if ((active && active.kind === 'call' && active.id === data.callId) || (!active && pendingCall === data.callId)) stop(); });
  Native.on('call.ended', data => {
    if (handoffCall && handoffCall === data.callId) {
      handoffCall = null;
      if (active && active.kind === 'call' && active.id === data.callId) releaseCall();
      return;
    }
    if ((active && active.kind === 'call' && active.id === data.callId) || (!active && pendingCall === data.callId)) stop();
  });
  Native.on('call.failed', data => {
    if (!active || active.kind === 'call' && (!data?.callId || active.id === data.callId)) stop();
  });
  ['stream.closed', 'stream.ended'].forEach(type => Native.on(type, data => { if (active && active.kind === 'stream' && active.id === data.streamId) stop(); }));
  ['session.none', 'session.expired'].forEach(type => Native.on(type, stop));
  Native.on('realtime.status', data => {
    if (active?.kind === 'call') {
      if (data.connected) peers.forEach((peer, id) => {
        if (!peerConnected(peer.pc)) resumePeer(active, id, peer);
      });
      return;
    }
    if (!active || active.kind !== 'stream') return;
    if (!data.connected) active.reconnecting = true;
    else if (active.reconnecting && active.ready) {
      active.reconnecting = false;
      // Keep any healthy media path through a short signaling outage. The
      // server restores room membership and replays outstanding peer offers.
      Native.send('stream.ready', { streamId: active.id });
    }
  });
  Native.on('operation.error', data => {
    if (data.action === 'rtc.config' && configRequest) {
      const pending = configRequest;
      configRequest = null;
      clearTimeout(pending.timer);
      pending.reject(new Error(data.message || 'Could not load video connection settings.'));
    } else if (data.action === 'stream.start') { stop(); status(data.message || 'The broadcast could not be started.', true); }
    else if (active && ['rtc.signal', 'stream.signal', 'stream.ready'].includes(data.action)) {
      if (active.kind === 'call') peers.forEach((peer, id) => { if (!peerConnected(peer.pc)) recoverPeer(active, id, peer); });
      else if (data.action === 'stream.ready') fail(active, new Error(data.message || 'The media connection was interrupted.'));
      else status(data.message || 'The media connection was interrupted.', true);
    }
  });
  document.addEventListener('aurora:navigate', () => {
    // FIFO/native selection can promote a previously received caller without
    // another socket event. Transfer pending media ownership with that choice.
    const selected = selectedIncomingCall();
    if (!active && selected) pendingCall = selected;
    // A minimized call (web/ongoing-call.js) keeps its camera, microphone and connection.
    if (typeof S !== 'undefined' && S.bgCall) { attach(); return; }
    const view = typeof S !== 'undefined' ? S.v : '';
    if (!mediaViews.has(view) || (active && active.kind === 'stream' && view !== 'live') || (active && active.kind === 'call' && !['call', 'hcall', 'voice', 'switch'].includes(view))) stop();
    else attach();
  });
  window.addEventListener('pagehide', stop);
  const screen = document.getElementById('screen');
  if (screen && typeof MutationObserver !== 'undefined') new MutationObserver(records => {
    const changed = [...records].flatMap(record => [...record.addedNodes, ...record.removedNodes]).filter(node => node.nodeType === 1);
    const contains = (node, selector) => node.matches(selector) || !!node.querySelector(selector);
    // Chat, billing and gift updates do not change a media attachment. Avoid
    // rescanning every video and reapplying beauty state for those mutations.
    if (changed.some(node => contains(node, MEDIA_SELECTOR))) attach();
    else if (changed.some(node => contains(node, '[data-zimi-network]'))) paintQuality();
  }).observe(screen, { childList: true, subtree: true });
  function resume() {
    if (document.hidden) return;
    attach();
    if (active?.kind === 'call') peers.forEach((peer, id) => {
      if (!peerConnected(peer.pc)) resumePeer(active, id, peer);
      else void sampleQuality(active, id, peer);
    });
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('offline', () => { if (active?.kind === 'call') setQuality('reconnecting'); });
  Native.on('app.foreground', resume);
  window.ZimiMedia = { prepare, attach, render, openStream, stop, handoff, flipCamera, refreshBeauty, setPlaybackMuted, isPlaybackMuted: () => playbackMuted, getState, hasVideo };
})();
