/* Production incoming-call UI + native WebView adapter + real native controller,
   driven through actual Chromium audio/video peers. Only the OS capture/service
   boundary and authenticated API transport are fixtures; no live account calls. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ts = require('typescript');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const controllerSource = ts.transpileModule(fs.readFileSync(path.join(root, 'src/native-media/controller.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const hostId = '507f1f77bcf86cd799439017', memberId = '507f1f77bcf86cd799439011';
const host = { user: { id: hostId, name: 'Native Host', role: 'host', serverRole: 'host', hostStatus: 'approved', isVerifiedHost: true, isPhoneVerified: true }, verification: 'verified', requiresOnboarding: false };
const member = { user: { id: memberId, name: 'Native Member', role: 'sender', serverRole: 'user', hostStatus: 'none', isPhoneVerified: true }, verification: 'none', requiresOnboarding: false };
const fixtureHost = { id: hostId, name: 'Native Host', role: 'host', serverRole: 'host', availableForCall: true, online: true, verified: true, ratePerMin: 0, entryFee: 0 };

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const errors = [];
  try {
    for (const { callerHost, recheck } of [{ callerHost: false }, { callerHost: true }, { callerHost: false, recheck: true }]) {
      const callId = recheck ? '507f1f77bcf86cd799439032' : callerHost ? '507f1f77bcf86cd799439031' : '507f1f77bcf86cd799439030';
      const pages = [], messages = [[], []], accounts = callerHost ? [host, member] : [member, host];
      let accepted = false;
      async function deliver(index, message) { await pages[index].evaluate(message => __server(message), message); }
      async function onMessage(index, raw) {
        const message = JSON.parse(raw); messages[index].push(message);
        if (message.type === 'rtc.signal') {
          await deliver(1 - index, { type: 'rtc.signal', data: { ...message.data, from: accounts[index].user.id } });
        } else if (message.type === 'call.accept') {
          assert.equal(index, 1); assert.equal(accepted, false, 'Answer must make one accept request'); accepted = true;
          // The authenticated bridge rechecks approval before its accept HTTP
          // write; this fixture supplies the resulting approved snapshot.
          if (recheck) await deliver(1, { type: 'host.access', data: { approved: true, role: 'host', serverRole: 'host', hostStatus: 'approved', verified: true, checking: false } });
          await Promise.all(pages.map((_, side) => deliver(side, { type: 'call.connected', data: { callId, peerId: accounts[1 - side].user.id, initiator: side === 0, voice: false, rate: 0 } })));
        }
      }
      for (let index = 0; index < 2; index++) {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }); pages.push(page);
        page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message));
        await page.route('https://**/*', route => route.abort());
        await page.exposeFunction('__nativeTransport', raw => onMessage(index, raw).catch(error => { errors.push(error.stack); }));
        await page.addInitScript(source => {
          window.ZIMI_NATIVE_MEDIA = true;
          window.__peers = []; window.__captures = 0; window.__commands = []; window.__states = []; window.__events = [];
          MediaStream.prototype.release = function (stop = true) { if (stop) this.getTracks().forEach(track => track.stop()); };
          MediaStreamTrack.prototype._setVolume = function () {};
          MediaStreamTrack.prototype._setVideoEffects = function () {};
          const NativePeer = RTCPeerConnection;
          class Peer extends NativePeer { constructor(config) { super(config); __peers.push(this); } }
          const originalCapture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          const modules = {
            'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
            'react-native-webrtc': { MediaStream, RTCPeerConnection: Peer, mediaDevices: { getUserMedia: async constraints => { __captures++; if (window.__holdCapture) await new Promise(resolve => { window.__releaseCapture = resolve; }); return originalCapture(constraints); } } },
            '../api/endpoints': { api: { rtcConfig: async () => ({ iceServers: [] }) } },
            '../../modules/binzo-media': {
              BEAUTY_PROCESSOR: 'facebetter', SELFIE_PROCESSOR: 'facebetter-selfie', nativeCameraMirroringAvailable: false,
              beautySupported: () => false, applyBeauty() {}, configureBeauty() {}, releaseBeauty: async () => {}, setBeautyEnabled() {},
              startCallAudio() {}, stopCallAudio() {}, startCallService: async () => {}, stopCallService() {}, onCallServiceStopped: () => null, onBeautyStatus: () => null,
            },
          };
          const module = { exports: {} };
          new Function('require', 'module', 'exports', source)(name => modules[name], module, module.exports);
          window.__controller = module.exports.createNativeMedia(message => {
            __events.push(message.type);
            if (message.type === 'rtc.signal' || message.type === 'call.end') void __nativeTransport(JSON.stringify(message));
            else queueMicrotask(() => Native.receive(message));
          }, state => __states.push({ local: state.local, remote: state.remote, status: state.status }));
          window.ReactNativeWebView = { postMessage(raw) {
            const message = JSON.parse(raw);
            if (message.type === 'native.media') { __commands.push(message.data.action); void __controller.handle(message.data); }
            else { if (message.type === 'call.ringing') __controller.event(message); void __nativeTransport(raw); }
          } };
          window.__server = message => { __controller.event(message); Native.receive(message); };
        }, controllerSource);
        await page.goto(pathToFileURL(path.join(root, 'assets/aurora.html')).href);
        await deliver(index, { type: 'session', data: accounts[index] });
        await deliver(index, { type: 'data.home', data: { hosts: [fixtureHost], stage: [], total: 1, page: 1, categories: [], unreadCount: 0 } });
        await deliver(index, { type: 'wallet.balance', data: { coins: 1000, earningsPaise: 0 } });
        await page.evaluate(() => ZimiBeauty.reset());
      }
      // The caller's existing permissioned preview is the same controller that
      // receives call.connected and owns the real offer/ICE exchange.
      await pages[0].evaluate(async ({ callerHost, peerId, callId }) => {
        if (callerHost) { S.caller = personFrom({ id: peerId, name: 'Native Member', callId, voice: false }); go('dialback'); }
        else { S.scam = 1; S.h = peerId; S.allowPreparedCall = true; go('dial', peerId); S.allowPreparedCall = false; }
        await ZimiMedia.prepare(true);
      }, { callerHost, peerId: accounts[1].user.id, callId });
      if (callerHost) {
        const waitingId = '507f1f77bcf86cd799439039';
        await deliver(0, { type: 'call.incoming', data: { callId: waitingId,
          from: { id: '507f1f77bcf86cd799439038', name: 'Waiting member' }, fromHost: false, voice: false, rate: 0 } });
        await deliver(0, { type: 'call.ended', data: { callId: waitingId } });
        assert.equal(await pages[0].evaluate(() => __states.at(-1).local?.getTracks().filter(track => track.readyState === 'live').length), 2,
          'Cancelling a queued caller before outgoing creation preserves the host preview camera and microphone');
        assert.equal(messages[0].filter(message => message.type === 'call.end').length, 0);
      }
      await deliver(0, { type: 'call.created', data: { callId, to: accounts[1].user.id, voice: false } });
      await deliver(1, { type: 'call.incoming', data: { callId, from: { id: accounts[0].user.id, name: accounts[0].user.name }, fromHost: callerHost, voice: false, rate: 0 } });
      await pages[1].evaluate(hold => { window.__holdCapture = !!hold; window.__answerCommandStart = __commands.length; }, recheck);
      await deliver(1, { type: 'call.nativeAction', data: { callId, actionId: 'native-integration-answer', action: 'answer' } });
      if (recheck) {
        await pages[1].waitForFunction(() => typeof __releaseCapture === 'function' && S.acceptingCall);
        await deliver(1, { type: 'host.access', data: { approved: false, role: 'host', serverRole: 'host', hostStatus: 'approved', verified: true, checking: true } });
        await pages[1].evaluate(() => { __holdCapture = false; __releaseCapture(); });
      }
      for (const page of pages) await page.waitForFunction(() => __peers.length === 1 && __peers[0].connectionState === 'connected');
      for (let index = 0; index < 2; index++) {
        await pages[index].waitForFunction(async () => [...await __peers[0].getStats()].some(([, report]) => report.type === 'inbound-rtp' && report.kind === 'video' && report.framesDecoded > 0));
        const result = await pages[index].evaluate(() => ({ view: S.v, accepting: !!S.acceptingCall, captures: __captures, tracks: __states.at(-1).local.getTracks().map(track => ({ state: track.readyState, enabled: track.enabled })), peers: __peers.length, state: __peers[0].connectionState }));
        assert.equal(result.captures, 1, 'Accept-to-connected must reuse the permissioned camera');
        assert.equal(result.accepting, false); assert.equal(result.peers, 1); assert.ok(result.tracks.every(track => track.state === 'live' && track.enabled), 'Both peers must transmit enabled microphone/camera tracks, not decoded black video');
        assert.equal(result.view, accounts[index].user.role === 'host' ? 'hcall' : 'call');
      }
      assert.equal(messages[1].filter(message => message.type === 'call.accept').length, 1);
      assert.equal(messages.flat().filter(message => message.type === 'call.end').length, 0, 'No rendering transition cancels the media connection');
      assert.equal(await pages[1].evaluate(() => __commands.slice(__answerCommandStart).filter(action => action === 'stop').length), 0, 'Host approval rechecking cannot stop the accepted media preparation');
      for (const page of pages) { await page.evaluate(() => __controller.close()); await page.close(); }
      console.log(`PASS native incoming integration: ${callerHost ? 'host to member' : 'member to host'}${recheck ? ' during host approval recheck' : ''}, one accept/capture, real SDP+ICE and decoded video in both peers`);
    }
    assert.deepEqual(errors, [], 'Integration must not throw UI or transport errors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
