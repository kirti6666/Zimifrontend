// Real local WebRTC peers: optional encoder work must not gate the first video.
// Uses synthetic camera/audio, no accounts, relay credentials or external traffic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const test = require('node:test');
const ts = require('typescript');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const nativeSource = ts.transpileModule(fs.readFileSync(path.join(root, 'src/native-media/controller.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const webSource = fs.readFileSync(path.join(root, 'web/media.js'), 'utf8');

test('native and browser calls decode video while encoder configuration is pending', { timeout: 60000 }, async t => {
  const server = http.createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><body><video data-zimi-local autoplay muted playsinline></video><video data-zimi-remote autoplay muted playsinline></video></body>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let browser;
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ headless: true, args: [
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
    ], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
    for (const modes of [['native', 'native'], ['web', 'web'], ['native', 'web']]) for (const reconnect of [false, true]) {
      await t.test(modes.join(' to ') + (reconnect ? ' after signaling returns' : ''), async () => {
        const context = await browser.newContext();
        const errors = [], external = [], signals = [], pages = [await context.newPage(), await context.newPage()];
        const dropped = new Set(reconnect ? ['offer', 'answer'] : []);
        const waitForSignal = async kind => {
          const deadline = Date.now() + 2500;
          while (!signals.some(signal => signal.kind === kind)) {
            if (Date.now() > deadline) throw Error(`Missing ${kind} before the recovery timer`);
            await new Promise(resolve => setTimeout(resolve, 10));
          }
        };
        await context.route('**/*', route => {
          if (new URL(route.request().url()).origin === origin) return route.continue();
          external.push('external request'); return route.abort();
        });
        const deliver = (index, type, data) => pages[index].evaluate(({ type, data }) => window.receive(type, data), { type, data });
        try {
          for (const [index, page] of pages.entries()) {
            page.on('pageerror', error => errors.push(error.message));
            await page.exposeFunction('sendToPeer', async (type, data) => {
              if (type === 'rtc.config') return deliver(index, type, { iceServers: [] });
              if (type !== 'rtc.signal') return;
              signals.push({ index, kind: data.description?.type || 'candidate' });
              if (data.description && dropped.delete(data.description.type)) return;
              await deliver(1 - index, type, { ...data, from: `peer-${index}` });
            });
            await page.goto(origin);
            await page.evaluate(({ mode, reconnect }) => {
              window.S = { v: 'call', mic: 1, cam: 1 };
              window.Home = {}; window.DEMO = false;
              window.camOn = () => true; window.appNotice = () => {};
              window.tracks = []; window.peers = []; window.mediaErrors = [];
              window.tuneStarted = 0; window.tuneFinished = 0;
              if (reconnect) {
                // Keep the recurring three-second replay pending. Only the
                // actual reconnect/foreground event can repair this handshake.
                const schedule = window.setTimeout;
                window.setTimeout = (work, delay, ...args) => schedule(work, delay === 3000 ? 60000 : delay, ...args);
              }
              const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
              navigator.mediaDevices.getUserMedia = async constraints => {
                const stream = await acquire(constraints); tracks.push(...stream.getTracks()); return stream;
              };
              // Hold the optional native/browser sender operation until after
              // both peers have received actual decoded frames, not just ontrack.
              const tuneGate = new Promise(resolve => { window.releaseTuning = resolve; });
              const setParameters = RTCRtpSender.prototype.setParameters;
              RTCRtpSender.prototype.setParameters = async function (parameters) {
                tuneStarted++; await tuneGate;
                const result = await setParameters.call(this, parameters);
                tuneFinished++; return result;
              };
              const Peer = RTCPeerConnection;
              window.RTCPeerConnection = class extends Peer { constructor(config) { super(config); peers.push(this); } };
              MediaStream.prototype.release = function () {};
              MediaStreamTrack.prototype._setVolume = function () {};
              const handlers = {};
              window.Native = {
                on(type, handler) { (handlers[type] ||= []).push(handler); },
                send(type, data) { void sendToPeer(type, data).catch(error => mediaErrors.push(error.message)); },
              };
              window.receive = (type, data) => { for (const handler of handlers[type] || []) handler(data); };
              if (mode !== 'native') return;
              window.module = { exports: {} }; window.exports = module.exports;
              const noop = () => {}, subscription = () => ({ remove: noop });
              window.require = name => {
                if (name === 'react-native-webrtc') return { mediaDevices: navigator.mediaDevices, MediaStream, RTCPeerConnection };
                if (name === 'react-native') return { AppState: { currentState: 'active', addEventListener: subscription } };
                if (name === '../api/endpoints') return { api: { rtcConfig: async () => ({ iceServers: [] }) } };
                if (name === '../../modules/binzo-media') return {
                  applyBeauty: noop, beautySupported: () => false, configureBeauty: noop, onBeautyStatus: subscription,
                  releaseBeauty: async () => {}, setBeautyEnabled: noop, startCallAudio: noop, stopCallAudio: noop,
                  startCallService: async () => {}, stopCallService: noop, onCallServiceStopped: subscription,
                  nativeCameraMirroringAvailable: false,
                };
                throw Error(`Unexpected module ${name}`);
              };
            }, { mode: modes[index], reconnect });
            await page.addScriptTag({ content: modes[index] === 'native' ? nativeSource : webSource });
            await page.evaluate(async mode => {
              if (mode === 'native') {
                window.media = module.exports.createNativeMedia(event => {
                  if (event.type === 'native.media.result' && event.data.error) mediaErrors.push(event.data.error);
                  Native.send(event.type, event.data);
                }, state => {
                  for (const kind of ['local', 'remote']) {
                    const video = document.querySelector(`[data-zimi-${kind}]`);
                    if (video.srcObject !== state[kind]) {
                      video.srcObject = state[kind]; if (state[kind]) void video.play().catch(() => {});
                    }
                  }
                });
                window.receive = (type, data) => media.event({ type, data });
                await media.handle({ requestId: 1, action: 'prepare', data: { video: true } });
              } else await ZimiMedia.prepare(true);
              // Model a permissioned, already ringing call on both sides.
              receive('call.incoming', { callId: 'local-startup' });
            }, modes[index]);
          }
          const started = Date.now();
          await deliver(1, 'call.connected', { callId: 'local-startup', peerId: 'peer-0', initiator: false, voice: false });
          await deliver(0, 'call.connected', { callId: 'local-startup', peerId: 'peer-1', initiator: true, voice: false });
          if (reconnect) {
            await waitForSignal('offer');
            await deliver(0, 'realtime.status', { connected: false });
            await deliver(0, 'realtime.status', { connected: true });
            await waitForSignal('answer');
            await deliver(1, 'app.foreground', {});
            assert.equal(dropped.size, 0, 'Both first descriptions were deliberately lost');
          }
          await Promise.all(pages.map(page => page.evaluate(async () => {
            const deadline = performance.now() + 10000;
            while (performance.now() < deadline) {
              const report = await peers[0]?.getStats();
              if (report && [...report.values()].some(row => row.type === 'inbound-rtp' && row.kind === 'video' && row.framesDecoded > 2) &&
                document.querySelector('[data-zimi-remote]').videoWidth > 0) return;
              if (mediaErrors.length) throw Error(mediaErrors.join('; '));
              await new Promise(resolve => setTimeout(resolve, 50));
            }
            throw Error('First decoded video was blocked by pending encoder configuration');
          })));
          const firstVideoMs = Date.now() - started;
          for (const page of pages) {
            const state = await page.evaluate(() => ({ started: tuneStarted, finished: tuneFinished, errors: mediaErrors }));
            assert.ok(state.started > 0, 'Encoder configuration has started');
            assert.equal(state.finished, 0, 'Video connects before optional encoder configuration finishes');
            assert.deepEqual(state.errors, []);
          }
          assert.ok(signals.some(signal => signal.kind === 'offer'));
          assert.ok(signals.some(signal => signal.kind === 'answer'));
          await Promise.all(pages.map(page => page.evaluate(() => releaseTuning())));
          await Promise.all(pages.map(page => page.waitForFunction(() => tuneFinished > 0)));
          for (const [index, page] of pages.entries()) {
            const quality = await page.evaluate(() => peers[0].getSenders().find(sender => sender.track?.kind === 'video').getParameters().encodings[0]);
            assert.equal(quality.maxBitrate, modes[index] === 'native' ? 2500000 : 900000);
            assert.equal(quality.maxFramerate, modes[index] === 'native' ? 30 : 24);
            await deliver(index, 'call.ended', { callId: 'local-startup' });
            await page.waitForFunction(() => tracks.every(track => track.readyState === 'ended') && peers.every(peer => peer.signalingState === 'closed'));
          }
          assert.deepEqual(errors, []); assert.deepEqual(external, []);
          t.diagnostic(`${modes.join(' to ')}${reconnect ? ', lost offer/answer repaired by socket/foreground return' : ''}: first decoded video on both sides ${firstVideoMs} ms; tuning released afterward; local synthetic media only`);
        } finally { await context.close(); }
      });
    }
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
});
