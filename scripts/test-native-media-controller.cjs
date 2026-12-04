/* Native controller boundary tests: no phone, camera, account or network use. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');
const plain = value => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(options = {}) {
  const calls = [], events = [], states = [], peers = [], captures = [], timers = new Map();
  const activityListeners = new Set(); let activityState = Object.hasOwn(options, 'activityState') ? options.activityState : 'active';
  let now = 1000, trackId = 0, streamId = 0, requestId = 0, beautyListener, serviceStopped;
  class Track {
    constructor(kind, settings = {}) { this.id = `track-${++trackId}`; this.kind = kind; this.enabled = true; this.readyState = 'live'; this.settings = settings; this.effects = []; this.volume = 1; }
    stop() { this.readyState = 'ended'; calls.push(['stop', this.id]); }
    getSettings() { return { ...this.settings }; }
    async applyConstraints(next) { calls.push(['constraints', this.id, plain(next)]); if (options.flip) await options.flip.promise; this.settings = { ...this.settings, ...next }; }
    _setVideoEffects(names) { this.effects = [...names]; calls.push(['effects', this.id, [...names]]); }
    _setVolume(value) { this.volume = value; }
  }
  class Stream {
    constructor(tracks = []) { this.id = `stream-${++streamId}`; this.tracks = [...tracks]; this.released = false; }
    getTracks() { return [...this.tracks]; }
    getVideoTracks() { return this.tracks.filter(track => track.kind === 'video'); }
    getAudioTracks() { return this.tracks.filter(track => track.kind === 'audio'); }
    addTrack(track) { if (!this.tracks.includes(track)) this.tracks.push(track); }
    removeTrack(track) { this.tracks = this.tracks.filter(current => current !== track); }
    release(stop = true) { this.released = true; if (stop) this.tracks.forEach(track => track.stop()); this.tracks = []; }
    toURL() { return this.id; }
  }
  function makeStream(video = true, audio = true) { return new Stream([...(audio ? [new Track('audio')] : []), ...(video ? [new Track('video', { width: 1920, height: 1440, frameRate: 30, facingMode: 'user' })] : [])]); }
  class Peer {
    constructor(config) { this.config = config; this.handlers = {}; this.senders = []; this.addedCandidates = []; this.signalingState = 'stable'; this.connectionState = 'new'; this.iceConnectionState = 'new'; this.localDescription = this.remoteDescription = null; this.stats = new Map(); peers.push(this); }
    addTrack(track) {
      const sender = { track, params: { encodings: [{ active: true }], degradationPreference: null }, getParameters() { if (options.parametersFailure) throw new Error('Encoder configuration unavailable'); return structuredClone(this.params); }, async setParameters(params) { if (options.parameters) await options.parameters.promise; this.params = params; calls.push(['parameters', track.kind, plain(params)]); } };
      this.senders.push(sender); return sender;
    }
    getSenders() { return this.senders; }
    addEventListener(type, handler) { (this.handlers[type] ||= []).push(handler); }
    emit(type, event) { this.handlers[type]?.forEach(handler => handler(event)); }
    async createOffer(config) { calls.push(['offer', config]); return { type: 'offer', sdp: 'native-offer' }; }
    async createAnswer() { calls.push(['answer']); return { type: 'answer', sdp: 'native-answer' }; }
    async setLocalDescription(description) { if (options.description) await options.description.promise; this.localDescription = description; this.signalingState = description.type === 'offer' ? 'have-local-offer' : 'stable'; }
    async setRemoteDescription(description) { this.remoteDescription = description; this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable'; }
    async addIceCandidate(candidate) { if (options.candidate) await options.candidate.promise; this.addedCandidates.push(candidate); }
    getStats() { return Promise.resolve(this.stats); }
    close() { this.signalingState = this.connectionState = this.iceConnectionState = 'closed'; }
  }
  const beauty = {
    BEAUTY_PROCESSOR: 'facebetter', SELFIE_PROCESSOR: 'facebetter-selfie', nativeCameraMirroringAvailable: options.mirroring !== false,
    beautySupported: () => options.supported !== false,
    applyBeauty: commands => calls.push(['beauty', plain(commands)]),
    setBeautyEnabled: enabled => calls.push(['beautyEnabled', enabled]),
    configureBeauty: token => calls.push(['configure', token]),
    startCallAudio: video => calls.push(['startCallAudio', video]), stopCallAudio: () => calls.push(['stopCallAudio']),
    startCallService: async (id, video, lease) => { calls.push(['startCallService', id, video, lease]); if (options.service) await options.service.promise; if (options.serviceFailure) throw new Error('Return to the app before connecting'); },
    stopCallService: lease => calls.push(['stopCallService', lease]),
    onCallServiceStopped: listener => { serviceStopped = listener; return { remove() { calls.push(['unsubscribeService']); } }; },
    releaseBeauty: async () => { calls.push(['releaseBeauty']); if (options.release) await options.release.promise; },
    onBeautyStatus: listener => { beautyListener = listener; return { remove() { calls.push(['unsubscribe']); } }; },
  };
  const api = {
    rtcConfig: async () => { calls.push(['iceConfig']); return options.config ? options.config.promise : { iceServers: [{ urls: 'stun:example.test' }] }; },
    beautyAuthAndroid: async () => { calls.push(['androidAuth']); if (options.authFailure) throw new Error('Unavailable'); return options.license ? options.license.promise : { licenseToken: 'fixture-token' }; },
  };
  const mediaDevices = {
    getUserMedia: async constraints => { captures.push(plain(constraints)); if (options.foregroundOnly && activityState !== 'active') throw new Error('Background capture is unavailable'); return options.capture ? options.capture.promise : makeStream(!!constraints.video, !!constraints.audio); },
  };
  const clock = { ...Date, now: () => now, parse: Date.parse };
  const module = { exports: {} };
  const filename = path.join(__dirname, '../src/native-media/controller.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const timeout = (work, delay, interval) => { const id = Symbol(); timers.set(id, { work, delay, interval }); return id; };
  vm.runInNewContext(code, {
    module, exports: module.exports, console, Date: clock,
    setTimeout: (work, delay) => timeout(work, delay, false), setInterval: (work, delay) => timeout(work, delay, true),
    clearTimeout: id => timers.delete(id), clearInterval: id => timers.delete(id),
    require: name => {
      if (name === 'react-native') return { AppState: { get currentState() { return activityState; }, addEventListener(_event, listener) { activityListeners.add(listener); return { remove() { activityListeners.delete(listener); } }; } } };
      if (name === 'react-native-webrtc') return { mediaDevices, MediaStream: Stream, RTCPeerConnection: Peer };
      if (name === '../api/endpoints') return { api };
      if (name === '../../modules/binzo-media') return beauty;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  }, { filename });
  const controller = module.exports.createNativeMedia(event => {
    events.push(event);
    if (event.type === 'rtc.signal' && event.data.description) {
      const video = peers.at(-1)?.getSenders().find(sender => sender.track.kind === 'video');
      calls.push(['signaled', event.data.description.type, video ? plain(video.params) : null]);
    }
  }, state => states.push({ ...state }));
  async function rpc(action, data = {}) { const id = ++requestId; await controller.handle({ action, requestId: id, data }); return events.find(event => event.type === 'native.media.result' && event.data.requestId === id)?.data; }
  async function connect(data = {}) { controller.event({ type: 'call.connected', data: { callId: 'call-one', peerId: 'peer-one', initiator: true, ...data } }); await flush(); return peers.at(-1); }
  async function tick(delay) { now += delay; const found = [...timers].filter(([, timer]) => timer.delay === delay); found.forEach(([id, timer]) => { if (!timer.interval) timers.delete(id); timer.work(); }); await flush(); }
  return { controller, rpc, connect, tick, calls, events, states, peers, captures, timers, makeStream, Track, Stream, activityListeners, activity: async next => { activityState = next; activityListeners.forEach(listener => listener(next)); await flush(); }, beautyListener: status => beautyListener(status), serviceStopped: (id, lease = calls.filter(call => call[0] === 'startCallService' && call[1] === id).at(-1)?.[3]) => serviceStopped(id, lease), state: () => states.at(-1) };
}

test('notification answer waits for the Activity to resume before opening permissioned media', async () => {
  const h = fixture({ activityState: 'background', foregroundOnly: true });
  const preparation = h.rpc('prepare', { video: true }); await flush();
  assert.equal(h.captures.length, 0, 'A warm notification action can reach JS before Android resumes the app');
  await h.activity('active'); const result = await preparation;
  assert.equal(result.error, undefined); assert.equal(result.result.hasVideo, true); assert.equal(h.captures.length, 1);
  h.controller.close(); assert.equal(h.activityListeners.size, 0);
});

test('cancelling an answer while awaiting foreground releases it without capturing on later resume', async () => {
  const h = fixture({ activityState: 'background', foregroundOnly: true });
  const preparation = h.rpc('prepare', { video: true }); await flush();
  h.controller.stop(); const result = await preparation;
  assert.match(result.error, /cancelled/i); await h.activity('active'); assert.equal(h.captures.length, 0);
  h.controller.close(); assert.equal(h.timers.size, 0); assert.equal(h.activityListeners.size, 0);
});

test('unknown startup activity state does not delay capture and a missing resume has a bounded retry', async () => {
  const unknown = fixture({ activityState: null });
  const ready = await unknown.rpc('prepare', { video: true }); assert.equal(ready.error, undefined); assert.equal(unknown.captures.length, 1); unknown.controller.close();
  const inactive = fixture({ activityState: 'inactive', foregroundOnly: true });
  const preparation = inactive.rpc('prepare', { video: true }); await flush(); await inactive.tick(10000);
  assert.match((await preparation).error, /Return to BinzoLive/); assert.equal(inactive.captures.length, 0); assert.equal(inactive.timers.size, 0); inactive.controller.close();
});

test('permissioned preview and an unanswered incoming call do not start a foreground capture service', async () => {
  const h = fixture(); await h.rpc('prepare', { video: true });
  h.controller.event({ type: 'call.incoming', data: { callId: 'incoming-one' } }); await flush();
  assert.equal(h.calls.filter(call => call[0] === 'startCallService').length, 0);
  await h.connect({ callId: 'incoming-one', initiator: false });
  assert.deepEqual(h.calls.find(call => call[0] === 'startCallService').slice(0, 3), ['startCallService', 'incoming-one', true]);
  h.controller.close();
});

test('outgoing ringing promotes capture while visible, reuses that service after answer, and retires it on cancel', async () => {
  const h = fixture(); await h.rpc('prepare', { video: false });
  h.controller.event({ type: 'call.created', data: { callId: 'call-one' } }); await flush();
  assert.deepEqual(h.calls.find(call => call[0] === 'startCallService').slice(0, 3), ['startCallService', 'call-one', false]);
  await h.connect({ voice: true });
  assert.equal(h.calls.filter(call => call[0] === 'startCallService').length, 1, 'A background answer reuses the already promoted ringing service');
  h.controller.event({ type: 'call.ended', data: { callId: 'call-one' } }); await flush();
  assert.deepEqual(h.calls.filter(call => call[0] === 'stopCallService'), [['stopCallService', h.calls.find(call => call[0] === 'startCallService')[3]]]);
  h.controller.close();
});

test('queued incoming terminals and failures cannot retire an outgoing preview or its service', async () => {
  const h = fixture(); await h.rpc('prepare', { video: true });
  const local = h.state().local, tracks = local.getTracks();
  h.controller.event({ type: 'call.created', data: { callId: 'outgoing-one' } }); await flush();
  for (let index = 0; index < 50; index++) h.controller.event({ type: 'call.incoming', data: { callId: `waiting-${index}` } });
  h.controller.event({ type: 'call.ringing', data: { callId: 'waiting-49' } });
  for (let index = 0; index < 50; index++) h.controller.event({ type: 'call.ended', data: { callId: `waiting-${index}` } });
  h.controller.event({ type: 'call.failed', data: { callId: 'waiting-49' } }); await flush();
  assert.equal(h.state().local, local); assert.ok(tracks.every(track => track.readyState === 'live'));
  assert.equal(h.calls.some(call => call[0] === 'stopCallService'), false);
  h.controller.event({ type: 'call.ended', data: { callId: 'outgoing-one' } }); await flush();
  assert.equal(h.state().local, null); assert.ok(tracks.every(track => track.readyState === 'ended'));
  assert.equal(h.calls.filter(call => call[0] === 'stopCallService').length, 1); h.controller.close();
});

test('incoming events cannot claim an outgoing capture before its call-created receipt arrives', async () => {
  const capture = deferred(), h = fixture({ capture });
  const preparation = h.rpc('prepare', { video: true }); await flush();
  h.controller.event({ type: 'call.incoming', data: { callId: 'queued-before-create' } });
  h.controller.event({ type: 'call.ended', data: { callId: 'queued-before-create' } });
  h.controller.event({ type: 'call.failed', data: { callId: 'queued-before-create' } });
  const local = h.makeStream(); capture.resolve(local);
  assert.equal((await preparation).error, undefined); assert.equal(h.state().local, local);
  assert.ok(local.getTracks().every(track => track.readyState === 'live')); h.controller.close(); await flush();
});

test('only the presented incoming caller owns prepared capture and a valid terminal still cleans it up', async () => {
  const h = fixture();
  h.controller.event({ type: 'call.incoming', data: { callId: 'selected-one' } });
  h.controller.event({ type: 'call.ringing', data: { callId: 'selected-one' } });
  await h.rpc('prepare', { video: true }); const local = h.state().local, tracks = local.getTracks();
  h.controller.event({ type: 'call.incoming', data: { callId: 'queued-two' } });
  h.controller.event({ type: 'call.incoming', data: { callId: 'queued-three' } });
  h.controller.event({ type: 'call.ended', data: { callId: 'queued-three' } }); await flush();
  assert.equal(h.state().local, local); assert.ok(tracks.every(track => track.readyState === 'live'));
  h.controller.event({ type: 'call.ringing', data: { callId: 'queued-two' } });
  h.controller.event({ type: 'call.ended', data: { callId: 'selected-one' } }); await flush();
  assert.equal(h.state().local, local, 'explicitly selecting another queued caller moves capture ownership');
  h.controller.event({ type: 'call.ended', data: { callId: 'queued-two' } }); await flush();
  assert.equal(h.state().local, null); assert.ok(tracks.every(track => track.readyState === 'ended')); h.controller.close();
});

test('queue promotion after ending the visible call retains authenticated selection but unknown or expired IDs cannot own capture', async () => {
  const h = fixture();
  for (const id of ['first-ring', 'next-ring']) h.controller.event({ type: 'call.incoming', data: { callId: id } });
  h.controller.event({ type: 'call.ringing', data: { callId: 'first-ring' } });
  await h.rpc('prepare', { video: false });
  h.controller.event({ type: 'call.ended', data: { callId: 'first-ring' } }); await flush();
  h.controller.event({ type: 'call.ringing', data: { callId: 'next-ring' } });
  await h.rpc('prepare', { video: false }); const local = h.state().local;
  h.controller.event({ type: 'call.ringing', data: { callId: 'unknown-ring' } });
  h.controller.event({ type: 'call.ended', data: { callId: 'unknown-ring' } });
  h.controller.event({ type: 'call.incoming', data: { callId: 'expired-ring', expiresAt: '1970-01-01T00:00:00.000Z' } });
  h.controller.event({ type: 'call.ringing', data: { callId: 'expired-ring' } });
  h.controller.event({ type: 'call.ended', data: { callId: 'expired-ring' } }); await flush();
  assert.equal(h.state().local, local);
  h.controller.event({ type: 'call.ended', data: { callId: 'next-ring' } }); await flush();
  assert.equal(h.state().local, null); h.controller.close();
});

test('foreground service promotion is acknowledged before audio focus, peer creation or signaling', async () => {
  const service = deferred(), h = fixture({ service });
  const connected = h.connect(); await flush();
  assert.equal(h.peers.length, 0); assert.equal(h.calls.some(call => call[0] === 'startCallAudio'), false);
  service.resolve(); await connected; await flush();
  assert.equal(h.peers.length, 1); assert.ok(h.calls.find(call => call[0] === 'startCallAudio'));
  h.controller.close();
});

test('denied foreground promotion ends ringing/accepted calls without leaving capture or billable media behind', async () => {
  for (const ringing of [false, true]) {
    const h = fixture({ serviceFailure: true });
    if (ringing) { await h.rpc('prepare', { video: true }); h.controller.event({ type: 'call.created', data: { callId: 'call-one' } }); }
    else await h.connect();
    await flush();
    assert.equal(h.peers.length, 0);
    assert.ok(h.events.find(event => event.type === 'call.end' && event.data.callId === 'call-one'));
    assert.ok(h.events.find(event => event.type === 'call.ended' && event.data.callId === 'call-one'));
    assert.equal(h.state().local, null);
    assert.ok(h.calls.find(call => call[0] === 'stopCallService'));
    h.controller.close();
  }
});

test('late service completion cannot revive a cancelled call or retire another call and notification end is scoped', async () => {
  const service = deferred(), h = fixture({ service });
  const connected = h.connect(); await flush();
  h.controller.event({ type: 'call.ended', data: { callId: 'call-one' } }); await flush();
  service.resolve(); await connected; await flush();
  assert.equal(h.peers.length, 0);
  await h.connect({ callId: 'call-two' });
  h.serviceStopped('call-one'); await flush();
  assert.equal(h.peers.at(-1).connectionState, 'new');
  h.serviceStopped('call-two'); await flush();
  assert.equal(h.peers.at(-1).connectionState, 'closed');
  assert.ok(h.events.find(event => event.type === 'call.end' && event.data.callId === 'call-two' && event.data.reason === 'ended_from_notification'));
  h.controller.close();
  assert.ok(h.calls.find(call => call[0] === 'unsubscribeService'));
});

test('a changed capture mode uses a new service lease and ignores delayed events from its retired same-ID lease', async () => {
  const h = fixture(); await h.rpc('prepare', { video: true });
  h.controller.event({ type: 'call.created', data: { callId: 'call-one' } }); await flush();
  const first = h.calls.find(call => call[0] === 'startCallService');
  await h.connect({ voice: true });
  const next = h.calls.filter(call => call[0] === 'startCallService').at(-1);
  assert.equal(first[1], next[1]); assert.notEqual(first[3], next[3], 'Each native start owns a unique cancellation identity');
  assert.ok(h.calls.find(call => call[0] === 'stopCallService' && call[1] === first[3]));
  h.serviceStopped('call-one', first[3]); await flush();
  assert.equal(h.peers.at(-1).connectionState, 'new');
  h.serviceStopped('call-one', next[3]); await flush();
  assert.equal(h.peers.at(-1).connectionState, 'closed');
  h.controller.close();
});

test('native capture uses reference framing; preview and sender share one GPU-processed camera track', async () => {
  const h = fixture();
  await h.rpc('beauty', { enabled: true, settings: [['setSmoothing', [.6]]] });
  const response = await h.rpc('prepare', { video: true }); await flush();
  assert.equal(response.result.hasVideo, true);
  assert.deepEqual(h.captures, [{ audio: true, video: { width: 1920, height: 1440, frameRate: 30, facingMode: 'user' } }]);
  const local = h.state().local, video = local.getVideoTracks()[0], microphone = local.getAudioTracks()[0];
  assert.deepEqual(video.effects, ['facebetter-selfie']);
  assert.equal(h.calls.filter(call => call[0] === 'configure').length, 1);
  await h.rpc('prepare', { video: true }); await flush();
  assert.equal(h.captures.length, 1, 'Reusing preview does not open another camera');
  assert.equal(h.calls.filter(call => call[0] === 'androidAuth').length, 1, 'An active licensed processor does not repeatedly fetch a token');
  assert.equal(h.calls.some(call => call[0] === 'startCallAudio'), false, 'Camera preview does not change the device audio route');
  const pc = await h.connect();
  assert.equal(pc.config.bundlePolicy, 'max-bundle'); assert.equal(pc.config.rtcpMuxPolicy, 'require');
  assert.deepEqual(h.calls.find(call => call[0] === 'startCallAudio'), ['startCallAudio', true]);
  assert.equal(pc.getSenders().find(sender => sender.track.kind === 'video').track, video);
  assert.equal(pc.getSenders().find(sender => sender.track.kind === 'audio').track, microphone);
  const videoParameters = pc.getSenders().find(sender => sender.track.kind === 'video').params;
  assert.equal(videoParameters.encodings[0].maxBitrate, 2500000);
  assert.equal(videoParameters.encodings[0].maxFramerate, 30);
  assert.equal(videoParameters.encodings[0].scaleResolutionDownBy, 1);
  assert.equal(videoParameters.degradationPreference, 'maintain-framerate');
  assert.ok(h.calls.find(call => call[0] === 'signaled'), 'The offer is signaled while full-source sender limits are applied independently');
  assert.equal(h.calls.some(call => call[0] === 'parameters' && call[1] === 'audio'), false);
  await h.rpc('controls', { camera: false, microphone: false });
  assert.equal(video.enabled, false); assert.equal(microphone.enabled, false);
  const flip = await h.rpc('flipCamera');
  assert.equal(flip.result.facing, 'environment');
  assert.deepEqual(video.effects, ['facebetter']);
  assert.equal(local.getVideoTracks()[0], video, 'Camera flip keeps the preview and RTP track stable');
  h.controller.close(); await flush();
  assert.equal(video.readyState, 'ended'); assert.equal(microphone.readyState, 'ended');
  assert.equal(h.timers.size, 0);
  assert.equal(h.calls.filter(call => call[0] === 'stopCallAudio').length, 1);
});

test('outgoing selfie orientation survives beauty off, unsupported devices and authorization failure on one shared track', async () => {
  for (const mode of ['off', 'unsupported', 'authFailure', 'ready']) {
    const h = fixture({ supported: mode !== 'unsupported', authFailure: mode === 'authFailure' });
    if (mode !== 'off') await h.rpc('beauty', { enabled: true });
    await h.rpc('prepare', { video: true }); await flush();
    const local = h.state().local, camera = local.getVideoTracks()[0], microphone = local.getAudioTracks()[0];
    assert.deepEqual(camera.effects, ['facebetter-selfie'], `${mode}: front frame orientation is independent of beauty availability`);
    assert.equal(h.calls.filter(call => call[0] === 'effects').length, 1);
    if (mode === 'off' || mode === 'unsupported') assert.equal(h.calls.some(call => call[0] === 'androidAuth'), false);
    if (mode === 'authFailure') assert.equal(h.state().beautyStatus, 'authFailed');
    const pc = await h.connect();
    assert.equal(pc.getSenders().find(sender => sender.track.kind === 'video').track, camera);
    await h.rpc('flipCamera');
    assert.equal(h.state().facing, 'environment');
    assert.deepEqual(camera.effects, ['facebetter'], `${mode}: the rear camera keeps natural orientation`);
    await h.rpc('beauty', { enabled: false });
    assert.deepEqual(camera.effects, ['facebetter']);
    await h.rpc('flipCamera');
    assert.equal(h.state().facing, 'user');
    assert.deepEqual(camera.effects, ['facebetter-selfie']);
    await h.rpc('controls', { camera: false, microphone: true });
    await h.rpc('controls', { camera: true, microphone: true });
    assert.deepEqual(camera.effects, ['facebetter-selfie']);
    assert.equal(h.captures.length, 1, 'Orientation, beauty and mute changes never open another capture');
    assert.equal(h.state().local, local); assert.equal(local.getAudioTracks()[0], microphone);
    assert.equal(pc.getSenders().find(sender => sender.track.kind === 'video').track, camera);
    assert.ok(local.getTracks().every(track => track.readyState === 'live'));
    h.controller.close(); await flush();
  }
});

test('a rejected camera flip does not change outgoing orientation or published facing', async () => {
  const flip = deferred(), h = fixture({ flip });
  await h.rpc('prepare', { video: true });
  const camera = h.state().local.getVideoTracks()[0];
  const changing = h.rpc('flipCamera'); await flush();
  assert.equal(h.state().facing, 'user'); assert.deepEqual(camera.effects, ['facebetter-selfie']);
  flip.reject(new Error('Camera unavailable'));
  const response = await changing;
  assert.equal(typeof response.error, 'string');
  assert.equal(h.state().facing, 'user'); assert.deepEqual(camera.effects, ['facebetter-selfie']);
  assert.equal(h.calls.filter(call => call[0] === 'effects').length, 1);
  h.controller.close(); await flush();
});

test('older native binaries keep the supported beauty processor and never request an unregistered selfie effect', async () => {
  const h = fixture({ mirroring: false });
  await h.rpc('prepare', { video: true });
  const camera = h.state().local.getVideoTracks()[0];
  assert.deepEqual(camera.effects, []);
  await h.rpc('beauty', { enabled: true }); await flush();
  assert.deepEqual(camera.effects, ['facebetter']);
  await h.rpc('flipCamera'); await h.rpc('flipCamera');
  assert.deepEqual(camera.effects, ['facebetter']);
  assert.equal(h.calls.filter(call => call[0] === 'effects').length, 1);
  assert.equal(h.captures.length, 1);
  h.controller.close(); await flush();
});

test('hangup during camera acquisition stops a late stream and rejects the pending RPC', async () => {
  const capture = deferred(), h = fixture({ capture });
  const pending = h.rpc('prepare', { video: true }); await flush();
  h.controller.stop();
  const opened = h.makeStream(), tracks = opened.getTracks(); capture.resolve(opened);
  const result = await pending; await flush();
  assert.match(result.error, /cancelled/);
  assert.ok(tracks.every(track => track.readyState === 'ended'));
  assert.equal(h.state().local, null);
  assert.equal(h.events.some(event => event.type === 'rtc.signal'), false);
  h.controller.close();
});

for (const missing of ['microphone', 'camera']) test(`native video preparation rejects and retires a stream missing its required ${missing}`, async () => {
  const capture = deferred(), h = fixture({ capture });
  const pending = h.rpc('prepare', { video: true }); await flush();
  // react-native-webrtc can resolve with only the permission that was granted.
  const opened = h.makeStream(missing !== 'camera', missing !== 'microphone');
  const tracks = opened.getTracks(); capture.resolve(opened);
  const response = await pending; await flush();
  assert.match(response.error || '', new RegExp(missing, 'i'));
  assert.ok(tracks.every(track => track.readyState === 'ended'));
  assert.equal(opened.released, true);
  assert.equal(h.state()?.local || null, null);
  assert.equal(h.calls.some(call => call[0] === 'startCallAudio'), false);
  assert.equal(h.events.some(event => event.type === 'rtc.signal'), false);
  h.controller.close();
});

test('failed video upgrade keeps the existing microphone and its mute state', async () => {
  const options = {}, h = fixture(options);
  await h.rpc('prepare', { video: false });
  await h.rpc('controls', { camera: true, microphone: false });
  const original = h.state().local, microphone = original.getAudioTracks()[0];
  options.capture = deferred();
  const pending = h.rpc('prepare', { video: true }); await flush();
  const opened = h.makeStream(false, false); options.capture.resolve(opened);
  const response = await pending;
  assert.match(response.error, /camera/i);
  assert.equal(opened.released, true);
  assert.equal(h.state().local, original);
  assert.equal(microphone.readyState, 'live');
  assert.equal(microphone.enabled, false);
  h.controller.close(); await flush();
});

test('hangup invalidates a pending ICE configuration and never constructs or signals a peer', async () => {
  const config = deferred(), h = fixture({ config });
  await h.rpc('prepare', { video: true });
  h.controller.event({ type: 'call.connected', data: { callId: 'call-one', peerId: 'peer-one', initiator: true } }); await flush();
  h.controller.event({ type: 'call.ended', data: { callId: 'call-one' } });
  config.resolve({ iceServers: [] }); await flush();
  assert.equal(h.peers.length, 0);
  assert.equal(h.events.some(event => event.type === 'rtc.signal'), false);
  assert.equal(h.state().local, null);
  h.controller.close();
});

test('early ICE waits for the matching remote description; foreign callers cannot alter negotiation', async () => {
  const h = fixture();
  h.controller.event({ type: 'call.incoming', data: { callId: 'call-one' } });
  h.controller.event({ type: 'call.ringing', data: { callId: 'call-one' } });
  const candidate = { candidate: 'candidate:early', sdpMid: '0', sdpMLineIndex: 0 };
  h.controller.event({ type: 'rtc.signal', data: { callId: 'call-one', from: 'peer-one', candidate } });
  const pc = await h.connect({ initiator: false });
  assert.equal(pc.addedCandidates.length, 0);
  h.controller.event({ type: 'rtc.signal', data: { callId: 'call-one', from: 'foreign-peer', description: { type: 'offer', sdp: 'foreign' } } }); await flush();
  assert.equal(pc.remoteDescription, null);
  h.controller.event({ type: 'rtc.signal', data: { callId: 'call-one', from: 'peer-one', description: { type: 'offer', sdp: 'remote-offer' } } }); await flush();
  assert.deepEqual(plain(pc.addedCandidates), [candidate]);
  assert.equal(pc.remoteDescription.sdp, 'remote-offer');
  assert.ok(h.events.some(event => event.type === 'rtc.signal' && event.data.description?.type === 'answer'));
  const answerParameters = pc.getSenders().find(sender => sender.track.kind === 'video').params;
  assert.equal(answerParameters.encodings[0].maxBitrate, 2500000);
  assert.equal(answerParameters.encodings[0].scaleResolutionDownBy, 1, 'The answering side retains full source quality too');
  assert.equal(answerParameters.degradationPreference, 'maintain-framerate');
  const offerWrites = h.calls.filter(call => call[0] === 'offer'); assert.equal(offerWrites.length, 0);
  h.controller.close(); await flush();
});

for (const initiator of [true, false]) test(`native ${initiator ? 'offer' : 'answer'} reaches the peer while encoder configuration is pending`, async () => {
  const parameters = deferred(), h = fixture({ parameters });
  const pc = await h.connect({ initiator });
  if (!initiator) {
    h.controller.event({ type: 'rtc.signal', data: { callId: 'call-one', from: 'peer-one', description: { type: 'offer', sdp: 'remote-offer' } } });
    await flush();
  }
  const type = initiator ? 'offer' : 'answer';
  assert.ok(h.events.some(event => event.type === 'rtc.signal' && event.data.description?.type === type), 'Optional native setParameters must not hold the SDP exchange');
  assert.equal(h.calls.some(call => call[0] === 'parameters'), false);
  if (initiator) {
    h.controller.event({ type: 'rtc.signal', data: { callId: 'call-one', from: 'peer-one', description: { type: 'answer', sdp: 'remote-answer' } } });
    await flush();
    assert.equal(pc.remoteDescription.sdp, 'remote-answer', 'The signaling queue remains free while tuning waits');
  }
  parameters.resolve(); await flush();
  assert.equal(pc.getSenders().find(sender => sender.track.kind === 'video').params.encodings[0].maxBitrate, 2500000, 'The quality ceiling is still applied');
  assert.equal(h.captures.length, 1);
  h.controller.close(); await flush();
});

test('native answer is sent before draining a slow batch of buffered ICE candidates', async () => {
  const candidate = deferred(), h = fixture({ candidate });
  const pc = await h.connect({ initiator: false });
  for (let index = 0; index < 3; index++) h.controller.event({ type: 'rtc.signal', data: {
    callId: 'call-one', from: 'peer-one', candidate: { candidate: `candidate:${index}`, sdpMid: '0', sdpMLineIndex: 0 },
  } });
  await flush();
  h.controller.event({ type: 'rtc.signal', data: { callId: 'call-one', from: 'peer-one', description: { type: 'offer', sdp: 'remote-offer' } } });
  await flush();
  assert.ok(h.events.some(event => event.type === 'rtc.signal' && event.data.description?.type === 'answer'), 'ICE validation must not hold the answer');
  assert.equal(pc.addedCandidates.length, 0);
  candidate.resolve(); await flush();
  assert.deepEqual(pc.addedCandidates.map(value => value.candidate), ['candidate:0', 'candidate:1', 'candidate:2']);
  h.controller.close(); await flush();
});

test('a pending camera flip does not hold the native offer and cancellation discards queued tuning', async () => {
  const flip = deferred(), h = fixture({ flip });
  await h.rpc('prepare', { video: true });
  const flipping = h.rpc('flipCamera'); await flush();
  const pc = await h.connect();
  assert.ok(h.events.some(event => event.type === 'rtc.signal' && event.data.description?.type === 'offer'));
  h.controller.stop();
  const signaled = h.events.filter(event => event.type === 'rtc.signal').length;
  flip.resolve(); await flipping; await flush();
  assert.equal(pc.connectionState, 'closed');
  assert.equal(h.state().local, null);
  assert.equal(h.calls.some(call => call[0] === 'parameters'), false, 'Queued quality work cannot touch a retired peer');
  assert.equal(h.events.filter(event => event.type === 'rtc.signal').length, signaled, 'Late control work cannot signal after hangup');
  h.controller.close();
});

test('unsupported sender configuration never fails an otherwise valid native negotiation', async () => {
  const h = fixture({ parametersFailure: true });
  const pc = await h.connect(); await flush();
  assert.ok(h.events.some(event => event.type === 'rtc.signal' && event.data.description?.type === 'offer'));
  assert.equal(h.events.some(event => event.type === 'call.end'), false);
  assert.equal(pc.connectionState, 'new');
  h.controller.close(); await flush();
});

test('verification calls retain early staff signaling and answer through the native callee path', async () => {
  const h = fixture();
  await h.rpc('prepare', { video: true });
  h.controller.event({ type: 'verify.incoming', data: { callId: 'verify-one' } });
  const candidate = { candidate: 'candidate:staff', sdpMid: '0', sdpMLineIndex: 0 };
  h.controller.event({ type: 'rtc.signal', data: { callId: 'verify-one', from: 'zimi-team', candidate } });
  h.controller.event({ type: 'rtc.signal', data: { callId: 'verify-one', from: 'zimi-team', description: { type: 'offer', sdp: 'staff-offer' } } });
  h.controller.event({ type: 'verify.connected', data: { callId: 'verify-one', peerId: 'zimi-team', initiator: false, voice: false } });
  await flush();
  const pc = h.peers.at(-1);
  assert.equal(pc.remoteDescription.sdp, 'staff-offer');
  assert.deepEqual(plain(pc.addedCandidates), [candidate]);
  assert.deepEqual(plain(h.events.find(event => event.type === 'rtc.signal' && event.data.description?.type === 'answer').data), {
    callId: 'verify-one', description: { type: 'answer', sdp: 'native-answer' },
  });
  assert.deepEqual(h.calls.find(call => call[0] === 'startCallService').slice(0, 3), ['startCallService', 'verify-one', true]);
  h.controller.event({ type: 'verify.ended', data: { callId: 'verify-one', status: 'ended' } }); await flush();
  assert.equal(pc.connectionState, 'closed');
  assert.equal(h.state().local, null);
  h.controller.close(); await flush();
});

test('late verification acceptance reacquires native media after a retry error stopped preview', async () => {
  const h = fixture();
  await h.rpc('prepare', { video: true });
  h.controller.event({ type: 'verify.incoming', data: { callId: 'verify-late' } });
  const first = h.state().local, firstTracks = first.getTracks();
  // verification-call.js releases the user-approved preview when verify.error
  // returns the overlay to its retryable ringing state.
  await h.rpc('stop');
  assert.equal(h.state().local, null);

  // App.tsx gives the native controller this event before posting it to web.
  h.controller.event({ type: 'verify.connected', data: { callId: 'verify-late', peerId: 'zimi-team', initiator: false, voice: false } });
  await flush();
  const replacement = h.state().local;
  assert.ok(firstTracks.every(track => track.readyState === 'ended'));
  assert.notEqual(replacement, first);
  assert.equal(h.captures.length, 2, 'The authoritative accept reacquires instead of relying on the stopped web preview');
  assert.ok(replacement.getAudioTracks().some(track => track.readyState === 'live'));
  assert.ok(replacement.getVideoTracks().some(track => track.readyState === 'live'));
  assert.equal(h.events.some(event => event.type === 'call.end' && event.data.callId === 'verify-late'), false);

  h.controller.event({ type: 'rtc.signal', data: { callId: 'verify-late', from: 'zimi-team', description: { type: 'offer', sdp: 'late-staff-offer' } } });
  await flush();
  assert.ok(h.events.some(event => event.type === 'rtc.signal' && event.data.callId === 'verify-late' && event.data.description?.type === 'answer'));
  h.controller.close(); await flush();
});

test('native beauty authorization failure preserves raw call tracks; a stale license never configures a retired camera', async () => {
  for (const authFailure of [true, false]) {
    const license = deferred(), h = fixture({ authFailure, license });
    await h.rpc('beauty', { enabled: true, settings: [['setWhitening', [.3]]] });
    await h.rpc('prepare', { video: true }); await flush();
    const tracks = h.state().local.getTracks();
    if (authFailure) {
      assert.equal(h.state().beautyStatus, 'authFailed');
      assert.ok(tracks.every(track => track.readyState === 'live' && track.enabled));
      assert.equal(h.events.some(event => event.type === 'call.end'), false);
    } else {
      h.controller.stop(); license.resolve({ licenseToken: 'late-token' }); await flush();
      assert.equal(h.calls.some(call => call[0] === 'configure'), false);
      assert.ok(tracks.every(track => track.readyState === 'ended'));
    }
    h.controller.close(); await flush();
  }
});

test('voice calls never capture video or authorize beauty; split remote streams merge and honor playback mute', async () => {
  const h = fixture();
  await h.rpc('beauty', { enabled: true, settings: [['setSmoothing', [.6]]] });
  const pc = await h.connect({ voice: true });
  assert.deepEqual(h.captures, [{ audio: true, video: false }]);
  assert.equal(h.calls.some(call => call[0] === 'androidAuth'), false);
  assert.deepEqual(pc.getSenders().map(sender => sender.track.kind), ['audio']);
  assert.deepEqual(h.calls.find(call => call[0] === 'startCallAudio'), ['startCallAudio', false]);
  const audio = new h.Track('audio'), video = new h.Track('video');
  pc.emit('track', { track: audio, streams: [new h.Stream([audio])] });
  assert.equal(h.state().remoteVideo, false);
  await h.rpc('setPlaybackMuted', { muted: true }); assert.equal(audio.volume, 0);
  pc.emit('track', { track: video, streams: [new h.Stream([video])] });
  assert.deepEqual(h.state().remote.getTracks().map(track => track.kind), ['audio', 'video']);
  assert.equal(h.state().remoteVideo, true);
  await h.rpc('setPlaybackMuted', { muted: false }); assert.equal(audio.volume, 1);
  h.controller.close(); await flush();
});

test('Retry and an off/on toggle retire a rejected native engine even with the same offline token', async () => {
  for (const toggle of [false, true]) {
  const h = fixture();
  const command = { enabled: true, settings: [['setSmoothing', [.6]]] };
  await h.rpc('beauty', command); await h.rpc('prepare', { video: true }); await flush();
  const track = h.state().local.getVideoTracks()[0], initialConfigure = h.calls.filter(call => call[0] === 'configure').length;
  h.beautyListener('authFailed');
  if (toggle) await h.rpc('beauty', { ...command, enabled: false });
  await h.rpc('beauty', command); await flush();
  assert.equal(h.calls.filter(call => call[0] === 'configure').length, initialConfigure + 1);
  const release = h.calls.findIndex(call => call[0] === 'releaseBeauty');
  assert.ok(release > 0);
  assert.ok(h.calls.slice(release + 1).some(call => call[0] === 'configure' && call[1] === 'fixture-token'));
  assert.equal(h.state().local.getVideoTracks()[0], track); assert.equal(track.readyState, 'live');
  assert.equal(h.captures.length, 1);
  h.controller.close(); await flush();
  }
});

test('handoff preserves camera and microphone; mismatched terminal events cannot end the next call', async () => {
  const h = fixture(), pc = await h.connect();
  const local = h.state().local, tracks = local.getTracks();
  await h.rpc('handoff', { callId: 'call-one' });
  h.controller.event({ type: 'call.ended', data: { callId: 'call-one' } }); await flush();
  assert.equal(pc.connectionState, 'closed'); assert.equal(h.state().local, local);
  assert.ok(tracks.every(track => track.readyState === 'live'));
  const next = await h.connect({ callId: 'call-two' });
  assert.equal(h.captures.length, 1);
  h.controller.event({ type: 'call.ended', data: { callId: 'call-one' } }); await flush();
  assert.notEqual(next.connectionState, 'closed'); assert.equal(h.state().local, local);
  h.controller.close(); await flush();
});

test('a failed waiting call keeps the native current call and its capture alive', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  const local = h.state().local, tracks = local.getTracks();
  h.controller.event({ type: 'call.failed', data: { callId: 'waiting-call' } }); await flush();
  assert.equal(pc.connectionState, 'connected'); assert.equal(h.state().local, local);
  assert.ok(tracks.every(track => track.readyState === 'live'));
  assert.equal(h.captures.length, 1);
  h.controller.event({ type: 'call.failed', data: { callId: 'call-one' } }); await flush();
  assert.equal(pc.connectionState, 'closed'); assert.equal(h.state().local, null);
  assert.ok(tracks.every(track => track.readyState === 'ended'));
  h.controller.close(); await flush();
});

test('video to voice handoff preserves the original video until acceptance and retires only video after connecting', async () => {
  for (const accepted of [false, true]) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    const local = h.state().local, camera = local.getVideoTracks()[0], microphone = local.getAudioTracks()[0];
    await h.rpc('handoff', { callId: 'call-one' });
    await h.rpc('prepare', { video: false });
    assert.equal(pc.connectionState, 'connected'); assert.equal(camera.readyState, 'live');
    assert.equal(camera.enabled, true); assert.equal(microphone.readyState, 'live');
    assert.equal(h.state().local, local); assert.equal(h.captures.length, 1);
    if (accepted) {
      h.controller.event({ type: 'call.ended', data: { callId: 'call-one' } }); await flush();
      const next = await h.connect({ callId: 'waiting-voice', voice: true });
      assert.equal(camera.readyState, 'ended'); assert.equal(local.getVideoTracks().length, 0);
      assert.equal(local.getAudioTracks()[0], microphone); assert.equal(microphone.readyState, 'live');
      assert.deepEqual(next.getSenders().map(sender => sender.track.kind), ['audio']);
      assert.equal(h.captures.length, 1);
    } else {
      h.controller.event({ type: 'call.failed', data: { callId: 'waiting-voice' } });
      await h.rpc('handoff', { callId: null });
      assert.equal(pc.connectionState, 'connected'); assert.equal(camera.readyState, 'live');
      assert.equal(local.getVideoTracks()[0], camera); assert.equal(local.getAudioTracks()[0], microphone);
    }
    h.controller.close(); await flush();
  }
});

test('only the initiator restarts ICE, recovery is bounded, and cleanup cancels timers', async () => {
  for (const initiator of [true, false]) {
    const h = fixture(), pc = await h.connect({ initiator });
    if (initiator) {
      h.controller.event({ type: 'rtc.signal', data: { callId: 'call-one', from: 'peer-one', description: { type: 'answer', sdp: 'initial-answer' } } }); await flush();
    }
    pc.connectionState = pc.iceConnectionState = 'disconnected'; pc.onconnectionstatechange();
    await h.tick(3000);
    assert.equal(h.calls.some(call => call[0] === 'offer' && call[1]?.iceRestart), initiator);
    for (let count = 0; count < 9; count++) await h.tick(3000);
    assert.equal(h.events.filter(event => event.type === 'call.end').length, 1);
    assert.equal(h.state().local, null); assert.equal(h.timers.size, 0);
    h.controller.close(); await flush();
  }
});

test('initial negotiation retries a lost offer and answer without reapplying SDP or reacquiring capture', async () => {
  const caller = fixture(), callee = fixture();
  const describe = (side, type) => side.events.filter(event => event.type === 'rtc.signal' && event.data.description?.type === type);
  const callerPc = await caller.connect({ initiator: true }), calleePc = await callee.connect({ initiator: false });
  assert.equal(describe(caller, 'offer').length, 1);
  // Drop the initial offer, then drop the first answer from the retry.
  await caller.tick(3000);
  const offers = describe(caller, 'offer');
  assert.equal(offers.length, 2);
  assert.deepEqual(offers[0].data.description, offers[1].data.description);
  callee.controller.event(offers[1]); await flush();
  assert.equal(describe(callee, 'answer').length, 1);
  await caller.tick(3000);
  callee.controller.event(describe(caller, 'offer').at(-1)); await flush();
  const answers = describe(callee, 'answer');
  assert.equal(answers.length, 2);
  assert.deepEqual(answers[0].data.description, answers[1].data.description);
  assert.equal(callee.calls.filter(call => call[0] === 'answer').length, 1);
  caller.controller.event(answers[1]); await flush();
  assert.equal(callerPc.remoteDescription.sdp, 'native-answer');
  markConnected(callerPc); markConnected(calleePc);
  assert.equal(caller.state().status, 'Connected'); assert.equal(callee.state().status, 'Connected');
  assert.deepEqual([caller.captures.length, callee.captures.length], [1, 1]);
  await caller.tick(3000); await callee.tick(3000);
  assert.equal(describe(caller, 'offer').length, 3);
  assert.equal(describe(callee, 'answer').length, 2);
  caller.controller.close(); callee.controller.close(); await flush();
});

test('signaling return and foreground recovery immediately replay a lost handshake without replacing media', async () => {
  for (const type of ['realtime.status', 'app.foreground', 'call.connected']) {
    const caller = fixture(), callee = fixture();
    const descriptions = (side, kind) => side.events.filter(event => event.type === 'rtc.signal' && event.data.description?.type === kind);
    const callerPc = await caller.connect(), calleePc = await callee.connect({ initiator: false });
    const resume = side => side.controller.event({ type, data: { connected: true, callId: 'call-one', peerId: 'peer-one', initiator: side === caller } });
    const candidate = { candidate: 'candidate:fixture', sdpMid: '0', sdpMLineIndex: 0 };
    callerPc.emit('icecandidate', { candidate: { toJSON: () => candidate } });
    // First offer was lost. Resume without advancing the three-second timer.
    resume(caller); await flush();
    assert.equal(descriptions(caller, 'offer').length, 2);
    assert.deepEqual(descriptions(caller, 'offer')[1].data.description, descriptions(caller, 'offer')[0].data.description);
    assert.equal(caller.events.filter(event => event.type === 'rtc.signal' && event.data.candidate).length, 2, 'Local ICE is immediately replayed with SDP');
    callee.controller.event(descriptions(caller, 'offer')[1]); await flush();
    assert.equal(descriptions(callee, 'answer').length, 1);
    // First answer was lost too. A callee reconnect need not wait for another offer.
    resume(callee); await flush();
    assert.equal(descriptions(callee, 'answer').length, 2);
    caller.controller.event(descriptions(callee, 'answer')[1]); await flush();
    markConnected(callerPc); markConnected(calleePc);
    const before = [caller.events.length, callee.events.length].map((_, index) => [caller, callee][index].events.filter(event => event.type === 'rtc.signal').length);
    resume(caller); resume(callee); await flush();
    assert.deepEqual([caller, callee].map(side => side.events.filter(event => event.type === 'rtc.signal').length), before, 'Healthy RTP is never renegotiated on foreground/socket changes');
    assert.deepEqual([caller.peers.length, callee.peers.length, caller.captures.length, callee.captures.length], [1, 1, 1, 1]);
    assert.equal(caller.calls.filter(call => call[0] === 'offer').length, 1, 'Replay does not allocate another ICE generation');
    assert.equal(callee.calls.filter(call => call[0] === 'answer').length, 1);
    caller.controller.close(); callee.controller.close(); await flush();
  }
});

test('repeated foreground and signaling recovery never extend the original failed-call deadline', async () => {
  const h = fixture(); await h.connect();
  for (let index = 0; index < 9; index++) {
    await h.tick(3000);
    h.controller.event({ type: 'realtime.status', data: { connected: true } });
    h.controller.event({ type: 'app.foreground', data: {} }); await flush();
  }
  assert.equal(h.events.filter(event => event.type === 'call.end').length, 0);
  await h.tick(3000);
  assert.equal(h.events.filter(event => event.type === 'call.end').length, 1, 'The same outage still ends at30seconds');
  assert.equal(h.peers.length, 1); assert.equal(h.captures.length, 1); assert.equal(h.timers.size, 0);
  const sent = h.events.filter(event => event.type === 'rtc.signal').length;
  h.controller.event({ type: 'app.foreground', data: {} }); await flush();
  assert.equal(h.events.filter(event => event.type === 'rtc.signal').length, sent, 'Retired calls cannot be replayed');
  h.controller.close(); await flush();
});

function qualityStats({ sample, feedback = sample, loss = 0, rtt = .1, jitter = 0, available = 4000000, delay = sample, frames = sample * 60, encode = sample * .18, reason = 'none', received = feedback * 1000, lost = 0, incoming, markers = true } = {}) {
  const values = [
    ['transport', { id: 'transport', type: 'transport', timestamp: sample * 2000, selectedCandidatePairId: 'pair' }],
    ['pair', { id: 'pair', type: 'candidate-pair', timestamp: sample * 2000, responsesReceived: sample, currentRoundTripTime: rtt, availableOutgoingBitrate: available }],
    ['receiver', { id: 'receiver', type: 'remote-inbound-rtp', timestamp: sample * 2000, ...(markers ? { reportsReceived: feedback } : {}), packetsReceived: received, packetsLost: lost, fractionLost: loss, jitter, roundTripTime: rtt }],
    ['encoder', { id: 'encoder', type: 'outbound-rtp', kind: 'video', timestamp: sample * 2000, packetsSent: sample * 500, framesEncoded: frames, bytesSent: sample * 200000, totalPacketSendDelay: delay, totalEncodeTime: encode, qualityLimitationReason: reason, mediaSourceId: 'source' }],
    ['source', { id: 'source', type: 'media-source', timestamp: sample * 2000, framesPerSecond: 30 }],
  ];
  if (incoming) values.push(['incoming', { id: 'incoming', type: 'inbound-rtp', timestamp: sample * 2000, ...incoming }]);
  return new Map(values);
}
function videoSender(pc) { return pc.getSenders().find(sender => sender.track.kind === 'video'); }
function markConnected(pc) { pc.connectionState = pc.iceConnectionState = 'connected'; pc.onconnectionstatechange(); }

test('fresh receiver loss reduces the sender; repeated reports are neutral and recovery waits at each step', async () => {
  const h = fixture(), pc = await h.connect();
  markConnected(pc);
  pc.stats = qualityStats({ sample: 1, loss: .3 }); await h.tick(2000);
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 2500000);
  assert.equal(h.state().quality, 'good', 'One bad receiver report does not warn');
  pc.stats = qualityStats({ sample: 2, loss: .3 }); await h.tick(2000);
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 450000);
  assert.equal(h.state().quality, 'poor');
  for (let count = 0; count < 4; count++) await h.tick(2000);
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 450000);
  for (let sample = 3; sample <= 5; sample++) { pc.stats = qualityStats({ sample }); await h.tick(2000); }
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 450000, 'Three fresh recovery polls do not immediately raise resolution');
  pc.stats = qualityStats({ sample: 6 }); await h.tick(2000);
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 900000);
  assert.equal(h.state().quality, 'good');
  assert.equal(videoSender(pc).params.degradationPreference, 'maintain-framerate');
  for (let sample = 7; sample <= 10; sample++) { pc.stats = qualityStats({ sample }); await h.tick(2000); }
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 900000, 'Each quality increase observes the10s dwell');
  pc.stats = qualityStats({ sample: 11 }); await h.tick(2000);
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 1800000);
  for (let sample = 12; sample <= 16; sample++) { pc.stats = qualityStats({ sample }); await h.tick(2000); }
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 2500000);
  assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy, 1);
  h.controller.close(); await flush();
});

test('sustained encoder CPU pressure lowers resolution without reporting a poor connection', async () => {
  const h = fixture(), pc = await h.connect();
  markConnected(pc); const video = videoSender(pc);
  pc.stats = qualityStats({ sample: 1 }); await h.tick(2000);
  for (const sample of [2, 3]) {
    pc.stats = qualityStats({ sample, reason: 'cpu' });
    await h.tick(2000);
    if (sample === 2) assert.equal(video.params.encodings[0].scaleResolutionDownBy, 1, 'One CPU interval keeps full source resolution');
  }
  assert.equal(video.params.encodings[0].scaleResolutionDownBy, 1920 / 1280);
  assert.equal(video.params.encodings[0].maxBitrate, 1800000);
  assert.equal(video.params.encodings[0].maxFramerate, 30);
  assert.equal(video.params.degradationPreference, 'maintain-framerate');
  assert.equal(h.state().quality, 'good');
  assert.equal(h.state().local.getVideoTracks()[0].getSettings().width, 1920, 'Adaptation does not reopen or crop the original camera');
  assert.equal(h.captures.length, 1);
  h.controller.close(); await flush();
});

test('stable distant-relay RTT with near-zero loss does not show poor connection or shrink video', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  for (let sample = 1; sample <= 10; sample++) {
    pc.stats = qualityStats({ sample, rtt: .75, loss: .001, jitter: .003 }); await h.tick(2000);
  }
  assert.equal(h.state().quality, 'good');
  assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy, 1);
  assert.equal(h.captures.length, 1);
  h.controller.close(); await flush();
});

test('ordinary mobile jitter and a short pacer queue adapt video without warning a stable call', async () => {
  for (const kind of ['jitter', 'pacer']) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    for (let sample = 1; sample <= 6; sample++) {
      // 120 ms video jitter, or a 100 ms average send delay per packet (500 packets per sample).
      pc.stats = qualityStats({ sample, ...(kind === 'jitter' ? { jitter: .12 } : { delay: sample * 50 }) }); await h.tick(2000);
    }
    assert.equal(h.state().quality, 'good', `${kind}: no poor-connection warning without loss or severe delay`);
    assert.equal(h.events.some(event => event.type === 'native.media.state' && event.data.quality === 'poor'), false, `${kind}: never flashes a warning`);
    assert.ok(videoSender(pc).params.encodings[0].maxBitrate < 2500000 || videoSender(pc).params.encodings[0].scaleResolutionDownBy > 1, `${kind}: the sender still adapts`);
    h.controller.close(); await flush();
  }
});

test('extreme fresh RTT remains visible but propagation delay alone never reduces sender resolution', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  pc.stats = qualityStats({ sample: 1, rtt: 1.4 }); await h.tick(2000);
  assert.equal(h.state().quality, 'good');
  pc.stats = qualityStats({ sample: 2, rtt: 1.4 }); await h.tick(2000);
  assert.equal(h.state().quality, 'poor');
  assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy, 1);
  for (let sample = 3; sample <= 5; sample++) { pc.stats = qualityStats({ sample }); await h.tick(2000); }
  assert.equal(h.state().quality, 'good');
  h.controller.close(); await flush();
});

test('a changing collection timestamp cannot turn one old RTCP loss report into sustained impairment', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  for (let sample = 1; sample <= 10; sample++) {
    pc.stats = qualityStats({ sample, feedback: 1, loss: .3 }); await h.tick(2000);
  }
  assert.equal(h.state().quality, 'good');
  assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy, 1);
  assert.equal(h.events.some(event => event.type === 'native.media.state' && event.data.quality === 'poor'), false);
  h.controller.close(); await flush();
});

test('fresh counter-based RTP loss works without fractionLost and incoming loss only warns the receiver', async () => {
  for (const direction of ['incoming', 'outgoing']) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    for (let sample = 1; sample <= 3; sample++) {
      pc.stats = qualityStats({ sample, markers: false,
        ...(direction === 'outgoing' ? { received: sample * 100, lost: sample * 50 } :
          { incoming: { packetsReceived: sample * 100, packetsLost: sample * 50, freezeCount: 0 } }) });
      if (direction === 'outgoing') delete pc.stats.get('receiver').fractionLost;
      await h.tick(2000);
    }
    assert.equal(h.state().quality, 'poor');
    assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy > 1, direction === 'outgoing');
    h.controller.close(); await flush();
  }
});

test('fresh pacer backlog reduces a congested sender while an idle stale CPU gauge is neutral', async () => {
  for (const stalled of [false, true]) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    for (let sample = 1; sample <= 3; sample++) {
      pc.stats = qualityStats({ sample, ...(stalled ? { frames: 60, reason: 'cpu', delay: 1 } : { delay: sample * 150, available: 550000 }) });
      if (stalled) pc.stats.get('encoder').packetsSent = 500;
      await h.tick(2000);
    }
    assert.equal(h.state().quality, stalled ? 'good' : 'poor');
    assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy > 1, !stalled);
    h.controller.close(); await flush();
  }
});

test('one bounded healthy quality probe can escape a bandwidth estimate limited by the current sender cap', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  for (let sample = 1; sample <= 2; sample++) { pc.stats = qualityStats({ sample, loss: .3 }); await h.tick(2000); }
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 450000);
  for (let sample = 3; sample <= 10; sample++) { pc.stats = qualityStats({ sample, available: 400000 }); await h.tick(2000); }
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 450000, 'A low estimate prevents an immediate increase');
  pc.stats = qualityStats({ sample: 11, available: 400000 }); await h.tick(2000);
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 900000, 'A15s healthy one-step probe avoids permanently trapping the call at low resolution');
  h.controller.close(); await flush();
});

test('stale or removed RTCP impairment expires while active healthy RTP clears a genuine old warning', async () => {
  for (const remove of [false, true]) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    for (let sample = 1; sample <= 2; sample++) { pc.stats = qualityStats({ sample, loss: .3 }); await h.tick(2000); }
    assert.equal(h.state().quality, 'poor');
    for (let sample = 3; sample <= 10; sample++) {
      pc.stats = qualityStats({ sample, feedback: 2, loss: .3 });
      if (remove) pc.stats.delete('receiver');
      await h.tick(2000);
    }
    assert.equal(h.state().quality, 'good', 'Collection timestamps cannot keep an expired or removed receiver warning alive');
    h.controller.close(); await flush();
  }
});

test('RTCP packet deltas remain useful when an optional feedback measurement counter is stuck at zero', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  for (let sample = 1; sample <= 3; sample++) {
    pc.stats = qualityStats({ sample, feedback: 0, received: sample * 100, lost: sample * 50 });
    delete pc.stats.get('receiver').fractionLost;
    pc.stats.get('receiver').roundTripTimeMeasurements = 0;
    await h.tick(2000);
  }
  assert.equal(h.state().quality, 'poor');
  assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 450000);
  h.controller.close(); await flush();
});

test('changed receiver loss or jitter remains fresh when RTT measurement markers stay at zero', async () => {
  for (const gauge of ['loss', 'jitter']) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    for (let sample = 1; sample <= 3; sample++) {
      pc.stats = qualityStats({ sample, feedback: 0, received: 1000, lost: 0,
        [gauge]: sample === 1 ? 0 : sample === 2 ? .25 : .3 });
      pc.stats.get('receiver').roundTripTimeMeasurements = 0;
      await h.tick(2000);
    }
    assert.equal(h.state().quality, 'poor', `Two fresh changed${gauge} reports remain visible without RTT measurements`);
    assert.equal(videoSender(pc).params.encodings[0].maxBitrate, 450000);
    h.controller.close(); await flush();
  }
});

test('unchanged loss and jitter with static RTT markers remain neutral despite fresh collection timestamps', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  for (let sample = 1; sample <= 8; sample++) {
    pc.stats = qualityStats({ sample, feedback: 0, received: 1000, lost: 0, loss: .3, jitter: .3 });
    pc.stats.get('receiver').roundTripTimeMeasurements = 0;
    await h.tick(2000);
  }
  assert.equal(h.state().quality, 'good');
  assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy, 1);
  h.controller.close(); await flush();
});

test('actual interval encode cost or bandwidth-limited frame loss adapts even without packet loss', async () => {
  for (const bottleneck of ['encode', 'bandwidth']) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    for (let sample = 1; sample <= 3; sample++) {
      pc.stats = qualityStats({ sample, ...(bottleneck === 'encode' ? { encode: sample * 3 } : { reason: 'bandwidth', frames: sample * 24, available: 1500000 }) });
      await h.tick(2000);
    }
    assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy > 1, true);
    assert.equal(h.state().quality, bottleneck === 'encode' ? 'good' : 'poor');
    assert.equal(h.captures.length, 1);
    h.controller.close(); await flush();
  }
});

test('startup or CPU-only receiver freezes do not become a poor-network warning without fresh jitter evidence', async () => {
  const h = fixture(), pc = await h.connect(); markConnected(pc);
  for (let sample = 1; sample <= 4; sample++) {
    pc.stats = qualityStats({ sample, incoming: { packetsReceived: sample * 1000, packetsLost: 0, freezeCount: 100 + sample, jitter: .003 } });
    await h.tick(2000);
  }
  assert.equal(h.state().quality, 'good', 'Initial and subsequent decoder freezes alone are not network loss');
  for (let sample = 5; sample <= 6; sample++) {
    pc.stats = qualityStats({ sample, incoming: { packetsReceived: sample * 1000, packetsLost: 0, freezeCount: 100 + sample, jitter: .12 } });
    await h.tick(2000);
  }
  assert.equal(h.state().quality, 'poor', 'Repeated fresh receive freezes with high actual jitter remain visible');
  assert.equal(videoSender(pc).params.encodings[0].scaleResolutionDownBy, 1);
  h.controller.close(); await flush();
});

test('severely stalled but advancing encoders adapt below eight frames per interval without reopening capture', async () => {
  for (const bottleneck of ['cpu', 'encode', 'bandwidth']) {
    const h = fixture(), pc = await h.connect(); markConnected(pc);
    for (let sample = 1; sample <= 3; sample++) {
      pc.stats = qualityStats({ sample, frames: sample * 2,
        reason: bottleneck === 'encode' ? 'none' : bottleneck,
        encode: sample * (bottleneck === 'encode' ? .5 : .002) });
      await h.tick(2000);
    }
    assert.ok(videoSender(pc).params.encodings[0].scaleResolutionDownBy > 1, `${bottleneck}: fresh 1fps output must reduce encoder load`);
    assert.equal(h.state().quality, bottleneck === 'bandwidth' ? 'poor' : 'good');
    assert.equal(h.captures.length, 1);
    h.controller.close(); await flush();
  }
});
