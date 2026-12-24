/* Native VAP gift playback in the React Native shell: catalog parsing, message
   validation, quality choice, the playback controller and the layer geometry.
   The native module is replaced by an in-memory fake; nothing is downloaded. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
function load(relative, stubs = {}, globals = {}) {
  const filename = path.resolve(root, relative);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  const require = name => {
    if (name in stubs) return stubs[name];
    if (name.startsWith('.')) return load(path.relative(root, path.resolve(path.dirname(filename), name + (fs.existsSync(path.resolve(path.dirname(filename), name + '.ts')) ? '.ts' : '.tsx'))), stubs, globals);
    throw new Error(`Unexpected dependency ${name} in ${relative}`);
  };
  vm.runInNewContext(code, { module, exports: module.exports, require, URL, Date, Math, JSON, Promise, setTimeout, clearTimeout, ...globals }, { filename });
  return module.exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
const sha = letter => letter.repeat(64);
const variant = (quality, size, extra = {}) => ({
  quality, url: `https://cdn.example.test/gift-animations/${quality}.mp4`, bytes: { high: 9e6, standard: 4e6, low: 2e6 }[quality],
  sha256: sha({ high: 'a', standard: 'b', low: 'c' }[quality]), width: size[0], height: size[1],
  videoWidth: size[0] * 2 + 16 + (16 - (size[0] * 2 + 16) % 16) % 16, videoHeight: size[1], fps: 24, frames: 120, durationMs: 5000, ...extra,
});
const animation = (variants = [variant('standard', [720, 1280]), variant('low', [540, 960]), variant('high', [1080, 1920])]) =>
  ({ type: 'vap', version: 1, width: 720, height: 1280, fps: 24, frames: 120, durationMs: 5000, variants });

const protocol = load('src/gifts/protocol.ts');

test('catalog animations are parsed strictly and ordered largest first', () => {
  const parsed = protocol.giftAnimationFrom(animation());
  assert.deepEqual(parsed.variants.map(item => item.quality), ['high', 'standard', 'low']);
  assert.equal(parsed.width, 720);
  for (const bad of [null, {}, { ...animation(), type: 'svga' }, { ...animation(), version: 2 }, { ...animation(), width: 0 }, { ...animation(), variants: [] },
    { ...animation(), durationMs: 600001 }]) assert.equal(protocol.giftAnimationFrom(bad), undefined, JSON.stringify(bad)?.slice(0, 80));
  const mixed = protocol.giftAnimationFrom(animation([
    variant('standard', [720, 1280]),
    variant('standard', [720, 1280], { url: 'https://cdn.example.test/duplicate.mp4' }),
    variant('low', [540, 960], { url: 'http://cdn.example.test/insecure.mp4' }),
    variant('high', [1080, 1920], { sha256: 'xyz' }),
  ]));
  assert.deepEqual(mixed.variants.map(item => item.url), ['https://cdn.example.test/gift-animations/standard.mp4'], 'Duplicate, insecure and malformed variants are dropped');
  assert.equal(protocol.giftAnimationFrom(animation([variant('low', [960, 540])])), undefined, 'A variant with another shape would stretch, so it is refused');
  assert.equal(protocol.giftAnimationFrom(animation([variant('standard', [720, 1280], { url: 'https://user:pass@cdn.example.test/a.mp4' })])), undefined);
  assert.equal(protocol.giftAnimationFrom(animation([variant('standard', [720, 1280], { bytes: 21 * 1024 * 1024 })])), undefined);
});

test('page gift messages are validated field by field', () => {
  const play = { playId: 'gift-1-abc', mediaUrl: 'https://cdn.example.test/rose.webm', rect: { x: 0, y: 0, width: 390, height: 844 }, viewport: { width: 390, height: 844 }, hidden: false, context: 'call' };
  assert.equal(protocol.validGiftMessage('gift.play', play), true);
  for (const bad of [{ ...play, context: 'live' }, { ...play, mediaUrl: 'file:///data/a.mp4' }, { ...play, mediaUrl: 'http://cdn.example.test/a.webm' }, { ...play, playId: '../x' },
    { ...play, rect: { ...play.rect, width: NaN } }, { ...play, viewport: { width: 0, height: 1 } }, { ...play, hidden: 'no' }, { ...play, url: 'https://evil.test/a.mp4' }])
    assert.equal(protocol.validGiftMessage('gift.play', bad), false, JSON.stringify(bad));
  assert.equal(protocol.validGiftMessage('gift.layout', { playId: 'gift-1', rect: play.rect, viewport: play.viewport, hidden: true }), true);
  assert.equal(protocol.validGiftMessage('gift.stop', { playId: 'gift-1' }), true);
  assert.equal(protocol.validGiftMessage('gift.stop', { playId: 'gift-1', path: '/data' }), false);
  assert.equal(protocol.validGiftMessage('gift.preload', { mediaUrl: 'https://cdn.example.test/rose.webm' }), true);
  assert.equal(protocol.validGiftMessage('gift.preload', { mediaUrl: 'https://cdn.example.test/rose.webm', sha256: sha('a') }), false, 'The page cannot name files to download');
  assert.equal(protocol.isGiftMessage({ type: 'gift.send' }), false, 'Gift transactions stay with the bridge');
});

test('quality follows the device class, calls and session downgrades', () => {
  const quality = load('src/gifts/quality.ts');
  const device = extra => ({ version: 1, sdk: 34, lowRam: false, totalRamMb: 7600, memoryClassMb: 256, cores: 8, screenWidth: 1080, screenHeight: 2400, hardwareAvc: true, decoders: [], ...extra });
  assert.equal(quality.giftDeviceClass(device()), 'high');
  assert.equal(quality.giftDeviceClass(device({ totalRamMb: 3700 })), 'standard');
  assert.equal(quality.giftDeviceClass(device({ totalRamMb: 1900 })), 'low');
  assert.equal(quality.giftDeviceClass(device({ lowRam: true })), 'low');
  assert.equal(quality.giftDeviceClass(device({ hardwareAvc: false })), 'low');
  assert.equal(quality.giftDeviceClass(null), 'low');
  const all = protocol.giftAnimationFrom(animation());
  const choose = (cls, options = {}) => quality.chooseGiftVariant(all, cls, { inCall: false, downgrade: 0, supported: () => true, ...options })?.quality ?? null;
  assert.equal(choose('high'), 'high');
  assert.equal(choose('high', { inCall: true }), 'standard', 'Calls never decode 1080p gifts beside the video call');
  assert.equal(choose('standard'), 'standard');
  assert.equal(choose('low'), 'low');
  assert.equal(choose('high', { downgrade: 1 }), 'standard');
  assert.equal(choose('standard', { downgrade: 1 }), 'low');
  assert.equal(choose('standard', { downgrade: 5 }), 'low');
  assert.equal(choose('standard', { supported: item => item.quality !== 'standard' }), 'low', 'Unsupported decoder sizes fall to the next quality');
  assert.equal(choose('standard', { supported: () => false }), null);
  const smallOnly = protocol.giftAnimationFrom(animation([variant('standard', [540, 960])]));
  assert.equal(quality.chooseGiftVariant(smallOnly, 'low', { inCall: true, downgrade: 0, supported: () => true }).quality, 'standard', 'A low-end phone plays the only size that exists');
});

function harness(options = {}) {
  const posts = [], shows = [], diagnostics = [], ensures = [], pruned = [], timers = [], cancelled = [], limits = [];
  const files = new Map(options.cached || []);
  const inflight = new Map();
  let cacheLimit = options.limitBytes ?? 200 * 1024 * 1024;
  const native = {
    cachedGiftAsset: hash => files.get(hash) ?? null,
    ensureGiftAsset: (url, hash, bytes) => {
      if (inflight.has(hash)) return inflight.get(hash).promise;
      const job = { url, hash, bytes };
      job.promise = new Promise((resolve, reject) => {
        job.resolve = value => { if (inflight.get(hash) === job) inflight.delete(hash); files.set(hash, value); resolve(value); };
        job.reject = error => { if (inflight.get(hash) === job) inflight.delete(hash); reject(error); };
      });
      inflight.set(hash, job); ensures.push(job); return job.promise;
    },
    giftCacheStats: () => ({ files: 0, bytes: 0, limitBytes: cacheLimit, pinned: 0, downloading: 0 }),
    giftCapabilities: () => ({ version: 1, sdk: 34, lowRam: false, totalRamMb: options.high ? 7600 : 3700, memoryClassMb: 256, cores: 8, screenWidth: 1080, screenHeight: 2400, hardwareAvc: true, decoders: [] }),
    giftNetworkMetered: () => options.metered ?? true,
    cancelGiftAsset: hash => { cancelled.push(hash); inflight.get(hash)?.reject(new Error('cancelled')); },
    setGiftCacheLimit: bytes => { limits.push(bytes); if (!options.limitBytes) cacheLimit = bytes; },
    giftVideoSupported: () => true,
    pruneGiftAssets: async keep => { pruned.push(keep); },
  };
  const fakeTimeout = (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; };
  const fakeClear = timer => { if (timer) timer.cleared = true; };
  const controller = load('src/gifts/controller.ts', {
    '../../modules/binzo-gift-player': native,
    '../diagnostics': { reportDiagnostic: event => diagnostics.push(event) },
  }, { setTimeout: fakeTimeout, clearTimeout: fakeClear });
  const playback = controller.createGiftPlayback(message => posts.push(plain(message)), state => shows.push(state && plain(state)));
  const fire = ms => timers.filter(timer => !timer.cleared && timer.ms === ms).forEach(timer => { timer.cleared = true; timer.fn(); });
  return { playback, posts, shows, diagnostics, ensures, pruned, timers, fire, files, controller, cancelled, limits };
}
const media = 'https://cdn.example.test/gifts/rose.webm';
const catalog = (extra = {}) => ({ gifts: [{ id: 'g1', name: 'Rose', emoji: '🌹', coins: 10, mediaUrl: media, animation: protocol.giftAnimationFrom(animation()), ...extra }, { id: 'g2', name: 'Kiss', emoji: '💋', coins: 5, mediaUrl: 'https://cdn.example.test/gifts/kiss.webp' }], packs: [], paymentsAvailable: false });
const playMessage = (playId = 'gift-1', extra = {}) => ({ type: 'gift.play', data: { playId, mediaUrl: media, rect: { x: 0, y: 40, width: 390, height: 760 }, viewport: { width: 390, height: 844 }, hidden: false, context: 'call', ...extra } });

test('a cached VAP plays at once and reports start and end with its quality', async () => {
  const h = harness({ cached: [[sha('b'), '/cache/gift-vap/b.mp4']] });
  h.playback.catalog(catalog());
  assert.deepEqual(plain(h.pruned[0]).sort(), [sha('a'), sha('b'), sha('c')], 'Every catalog variant stays in the cache');
  h.playback.handle(playMessage());
  assert.deepEqual(h.shows.at(-1), { playId: 'gift-1', path: '/cache/gift-vap/b.mp4', sha256: sha('b'), rect: { x: 0, y: 40, width: 390, height: 760 }, viewport: { width: 390, height: 844 }, hidden: false, width: 720, height: 1280 });
  assert.equal(h.ensures.length, 0, 'A cached file is never downloaded again');
  h.playback.viewEvent({ playId: 'gift-1', type: 'started', firstFrameMs: 40, decoder: 'c2.qti.avc.decoder', videoWidth: 1456, videoHeight: 1280 });
  const started = h.posts.at(-1);
  assert.equal(started.type, 'gift.playback');
  assert.equal(started.data.type, 'started');
  assert.equal(started.data.quality, 'standard');
  assert.equal(started.data.durationMs, 5000);
  h.playback.viewEvent({ playId: 'gift-1', type: 'ended', frames: 120, dropped: 1, playedMs: 5040, maxLateMs: 50 });
  assert.deepEqual(h.posts.at(-1).data, { playId: 'gift-1', type: 'ended', frames: 120, dropped: 1, playedMs: 5040 });
  assert.equal(h.shows.at(-1), null, 'The native surface is removed after the animation');
  assert.equal(h.playback.history().at(-1).frames, 120);
  h.playback.viewEvent({ playId: 'gift-1', type: 'ended', frames: 1, dropped: 0, playedMs: 1, maxLateMs: 0 });
  assert.equal(h.posts.filter(post => post.data.type === 'ended').length, 1, 'Late native events never repeat an end');
});

test('a gift plays only once despite duplicate requests, started callbacks and late delivery', () => {
  const h = harness({ cached: [[sha('b'), '/cache/b.mp4']] });
  h.playback.catalog(catalog());
  h.playback.handle(playMessage('once'));
  const count = h.shows.length;
  h.playback.handle(playMessage('once'));
  assert.equal(h.shows.length, count, 'Duplicate delivery cannot tear down and restart the decoder');
  const started = { playId: 'once', type: 'started', firstFrameMs: 50, decoder: 'hardware', videoWidth: 1456, videoHeight: 1280, playbackRate: 1.25 };
  h.playback.viewEvent(started); h.playback.viewEvent(started);
  assert.equal(h.posts.filter(item => item.data.type === 'started').length, 1);
  assert.equal(h.posts.at(-1).data.durationMs, 4000, 'The 5-second source is reported as a complete 4-second play');
  assert.equal(h.playback.history().at(-1).playbackRate, 1.25);
  h.playback.viewEvent({ playId: 'once', type: 'ended', frames: 120, dropped: 0, playedMs: 4000, maxLateMs: 0 });
  const finished = h.shows.length;
  h.playback.handle(playMessage('once'));
  assert.equal(h.shows.length, finished, 'A completed transfer cannot replay');
  h.playback.handle(playMessage('new-send'));
  assert.equal(h.shows.at(-1).playId, 'new-send', 'A new gift send may play the same artwork once again');
});

test('native layer passes the faster rate and watchdog follows the actual decoder rate', () => {
  const { GiftAnimationLayer } = load('src/gifts/view.tsx', {
    react: { useState: () => [390, () => {}] },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { StyleSheet: { absoluteFill: {} }, View: 'View' },
    '../../modules/binzo-gift-player': { BinzoGiftView: 'BinzoGiftView', giftPlayerAvailable: true },
  });
  const state = { playId: 'fast', path: '/cache/b.mp4', sha256: sha('b'), rect: playMessage().data.rect, viewport: playMessage().data.viewport, hidden: false, width: 720, height: 1280 };
  assert.equal(GiftAnimationLayer({ state, onEvent() {} }).props.children.props.source.playbackRate, 1.25);
  const h = harness({ cached: [[sha('b'), '/cache/b.mp4']] });
  h.playback.catalog(catalog()); h.playback.handle(playMessage('fast'));
  h.playback.viewEvent({ playId: 'fast', type: 'started', firstFrameMs: 50, decoder: 'hardware', videoWidth: 1456, videoHeight: 1280, playbackRate: 1.25 });
  h.fire(9000);
  assert.equal(h.posts.at(-1).data.code, 'decoder-stalled', 'A stalled 4-second play is stopped after its safety margin');
});

test('an interrupted first native frame cannot replay through the web fallback', () => {
  const h = harness({ cached: [[sha('b'), '/cache/b.mp4']] });
  h.playback.catalog(catalog()); h.playback.handle(playMessage('surface'));
  h.playback.viewEvent({ playId: 'surface', type: 'error', code: 'playback-failed', message: 'surface removed', started: true });
  assert.equal(h.posts.at(-1).data.started, true, 'The page finishes a partially displayed native gift instead of replaying it');
  h.playback.viewEvent({ playId: 'surface', type: 'started', firstFrameMs: 50, decoder: 'hardware', videoWidth: 1456, videoHeight: 1280, playbackRate: 1.25 });
  assert.equal(h.posts.length, 1, 'A queued stale first-frame event cannot restart the lifecycle');
});

test('cold chat files download, and slow or failed downloads hand playback back to the page', async () => {
  const chat = { context: 'chat' };
  const h = harness();
  h.playback.catalog(catalog());
  h.playback.handle(playMessage('gift-cold', chat));
  assert.equal(h.ensures.length, 1);
  assert.equal(h.ensures[0].hash, sha('b'));
  assert.equal(h.shows.length, 0, 'Nothing is shown before the verified file exists');
  h.ensures[0].resolve('/cache/gift-vap/b.mp4');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.shows.at(-1).playId, 'gift-cold');

  h.playback.handle(playMessage('gift-slow', { ...chat, mediaUrl: media }));
  // The standard file is cached now; force a cold path with another catalog copy.
  const h2 = harness();
  h2.playback.catalog(catalog());
  h2.playback.handle(playMessage('gift-timeout', chat));
  h2.fire(8000);
  assert.deepEqual(h2.posts.at(-1).data, { playId: 'gift-timeout', type: 'error', code: 'download-timeout', started: false });
  assert.equal(h2.diagnostics.length, 0, 'A slow network is not reported as an app error');
  h2.ensures[0].resolve('/cache/gift-vap/b.mp4');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h2.shows.filter(Boolean).length, 0, 'A download finishing after the fallback does not start a second animation');
  h2.playback.handle(playMessage('gift-failed', chat));
  assert.equal(h2.shows.at(-1).playId, 'gift-failed', 'The finished download serves the next gift from the cache');

  const h3 = harness();
  h3.playback.catalog(catalog());
  h3.playback.handle(playMessage('gift-broken', chat));
  h3.ensures[0].reject(Object.assign(new Error('checksum'), { code: 'GIFT_ASSET_CHECKSUM' }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h3.posts.at(-1).data, { playId: 'gift-broken', type: 'error', code: 'download-failed', started: false });
  assert.deepEqual(plain(h3.diagnostics), [{ category: 'media', severity: 'warning', code: 'GIFT_VAP_DOWNLOAD_FAILED', action: 'gift.play' }]);
});

test('a cold call gift fetches its smallest size, waits longer and plays any size already on disk', async () => {
  const h = harness();
  h.playback.catalog(catalog());
  h.playback.handle(playMessage('call-cold'));
  assert.equal(h.ensures.length, 1);
  assert.equal(h.ensures[0].hash, sha('c'), 'A cold call gift downloads the low size, about half the standard bytes');
  h.fire(8000);
  assert.equal(h.posts.length, 0, 'A call gift does not give up after the chat wait');
  h.fire(30000);
  assert.deepEqual(h.posts.at(-1).data, { playId: 'call-cold', type: 'error', code: 'download-timeout', started: false });
  assert.equal(h.diagnostics.length, 0, 'A slow call connection is not reported as an app error');
  h.ensures[0].resolve('/cache/gift-vap/c.mp4'); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.shows.filter(Boolean).length, 0, 'A late download does not start an animation after the page stopped waiting');
  h.playback.handle(playMessage('call-again'));
  assert.equal(h.shows.at(-1).sha256, sha('c'), 'The next send in the call plays the downloaded size at once');
  assert.equal(h.ensures.length, 1);

  const warm = harness({ cached: [[sha('b'), '/cache/b.mp4'], [sha('c'), '/cache/c.mp4']] });
  warm.playback.catalog(catalog());
  warm.playback.handle(playMessage('call-warm'));
  assert.equal(warm.shows.at(-1).sha256, sha('b'), 'A cached device size keeps its full quality');

  const selected = harness();
  selected.playback.catalog(catalog());
  selected.playback.event({ type: 'call.connected', data: { callId: 'call-1' } });
  selected.playback.handle({ type: 'gift.preload', data: { mediaUrl: media } });
  assert.equal(selected.ensures.at(-1).hash, sha('c'), 'Choosing a gift during a call warms the size the call will play');
  selected.playback.handle(playMessage('call-selected'));
  assert.equal(selected.ensures.length, 1, 'The committed call gift joins the selected download');
  assert.deepEqual(selected.cancelled, []);
  selected.ensures[0].resolve('/cache/c.mp4'); await new Promise(resolve => setImmediate(resolve));
  assert.equal(selected.shows.at(-1).playId, 'call-selected');

  const chat = harness();
  chat.playback.catalog(catalog());
  chat.playback.handle(playMessage('chat-cold', { context: 'chat' }));
  assert.equal(chat.ensures[0].hash, sha('b'), 'Chat gifts keep the device size');
});

test('only catalog animations play; stop, layout and stale events are scoped to one play', () => {
  const h = harness({ cached: [[sha('b'), '/cache/b.mp4']] });
  h.playback.handle(playMessage('gift-early'));
  assert.deepEqual(h.posts.at(-1).data, { playId: 'gift-early', type: 'error', code: 'no-animation', started: false }, 'Before the catalog arrives nothing plays natively');
  h.playback.catalog(catalog());
  h.playback.handle(playMessage('gift-other', { mediaUrl: 'https://cdn.example.test/gifts/kiss.webp' }));
  assert.equal(h.posts.at(-1).data.code, 'no-animation', 'Gifts without a VAP keep page playback');
  h.playback.handle(playMessage('gift-a'));
  h.playback.handle({ type: 'gift.layout', data: { playId: 'gift-a', rect: { x: 0, y: 0, width: 390, height: 500 }, viewport: { width: 390, height: 844 }, hidden: true } });
  assert.equal(h.shows.at(-1).hidden, true, 'A sheet over the playback box hides the native animation');
  assert.equal(h.shows.at(-1).rect.height, 500);
  h.playback.handle({ type: 'gift.layout', data: { playId: 'gift-other', rect: { x: 0, y: 0, width: 1, height: 1 }, viewport: { width: 390, height: 844 }, hidden: false } });
  assert.equal(h.shows.at(-1).rect.height, 500, 'Another play cannot move this one');
  h.playback.handle(playMessage('gift-b'));
  assert.equal(h.shows.at(-1).playId, 'gift-b', 'One animation at a time: a new play replaces the old one');
  h.playback.viewEvent({ playId: 'gift-a', type: 'started', firstFrameMs: 1, decoder: 'x', videoWidth: 1, videoHeight: 1 });
  assert.notEqual(h.posts.at(-1).data.playId, 'gift-a', 'Events from a replaced play are ignored');
  h.playback.handle({ type: 'gift.stop', data: { playId: 'gift-b' } });
  assert.equal(h.shows.at(-1), null);
  const count = h.posts.length;
  h.playback.viewEvent({ playId: 'gift-b', type: 'ended', frames: 1, dropped: 0, playedMs: 1, maxLateMs: 0 });
  assert.equal(h.posts.length, count, 'A stopped play reports nothing more');
});

test('decoder failures fall back once and later gifts use a lower quality', () => {
  const h = harness({ cached: [[sha('b'), '/cache/b.mp4'], [sha('c'), '/cache/c.mp4']] });
  h.playback.catalog(catalog());
  h.playback.handle(playMessage('gift-1'));
  h.playback.viewEvent({ playId: 'gift-1', type: 'error', code: 'decoder-error', message: 'codec' });
  assert.deepEqual(h.posts.at(-1).data, { playId: 'gift-1', type: 'error', code: 'decoder-error', started: false });
  assert.equal(h.diagnostics.at(-1).code, 'GIFT_VAP_DECODER_ERROR');
  h.playback.handle(playMessage('gift-2'));
  assert.equal(h.shows.at(-1).sha256, sha('c'), 'The session steps down to the low variant');

  const drops = harness({ cached: [[sha('b'), '/cache/b.mp4'], [sha('c'), '/cache/c.mp4']] });
  drops.playback.catalog(catalog());
  drops.playback.handle(playMessage('gift-1'));
  drops.playback.viewEvent({ playId: 'gift-1', type: 'started', firstFrameMs: 30, decoder: 'x', videoWidth: 1456, videoHeight: 1280 });
  drops.playback.viewEvent({ playId: 'gift-1', type: 'ended', frames: 80, dropped: 40, playedMs: 5000, maxLateMs: 300 });
  assert.equal(drops.diagnostics.at(-1).code, 'GIFT_VAP_FRAMES_DROPPED');
  drops.playback.handle(playMessage('gift-2'));
  assert.equal(drops.shows.at(-1).sha256, sha('c'), 'Dropped frames move later gifts to the low variant');

  const stall = harness({ cached: [[sha('b'), '/cache/b.mp4']] });
  stall.playback.catalog(catalog());
  stall.playback.handle(playMessage('gift-stall'));
  stall.fire(4000);
  assert.deepEqual(stall.posts.at(-1).data, { playId: 'gift-stall', type: 'error', code: 'decoder-stalled', started: false }, 'A surface that never paints falls back');
  assert.equal(stall.shows.at(-1), null);
  const running = harness({ cached: [[sha('b'), '/cache/b.mp4']] });
  running.playback.catalog(catalog());
  running.playback.handle(playMessage('gift-run'));
  running.playback.viewEvent({ playId: 'gift-run', type: 'started', firstFrameMs: 30, decoder: 'x', videoWidth: 1456, videoHeight: 1280 });
  running.fire(10000);
  assert.deepEqual(running.posts.at(-1).data, { playId: 'gift-run', type: 'error', code: 'decoder-stalled', started: true }, 'A stall after the first frame ends the gift instead of replaying it');
});

test('whole catalog preloading runs serially on mobile data and pauses for calls', async () => {
  const metered = harness({ metered: true });
  metered.playback.catalog(catalog());
  assert.equal(metered.ensures.length, 0, 'Catalog handling does not start heavy work synchronously');
  metered.fire(100);
  assert.equal(metered.ensures.length, 1, 'Background preload includes mobile data');
  assert.equal(metered.ensures[0].hash, sha('b'), 'Preloading picks the variant a call would play');

  const twoGifts = { ...catalog(), gifts: [catalog().gifts[0], { ...catalog().gifts[0], id: 'g3', mediaUrl: 'https://cdn.example.test/gifts/castle.webm', animation: protocol.giftAnimationFrom(animation([variant('standard', [720, 1280], { sha256: sha('d') })])) }] };
  const wifi = harness({ metered: false });
  wifi.playback.event({ type: 'call.connected' });
  wifi.playback.catalog(twoGifts);
  assert.equal(wifi.ensures.length, 0, 'No background downloads during a call');
  wifi.playback.event({ type: 'call.ended' });
  wifi.fire(100);
  assert.equal(wifi.ensures.length, 1, 'Preloading resumes after the call, one file at a time');
  wifi.ensures[0].resolve('/cache/b.mp4');
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  wifi.fire(100);
  assert.equal(wifi.ensures.length, 2);
  assert.equal(wifi.ensures[1].hash, sha('d'));

  const small = harness({ metered: false, limitBytes: 5 * 1024 * 1024 });
  small.playback.catalog(twoGifts);
  small.fire(100);
  assert.equal(small.ensures.length, 1, 'A small cache still fits one gift');
  assert.equal(small.playback.preloadStatus().deferred, 1, 'Oversized catalogs do not churn through the LRU');
});

const tick = () => new Promise(resolve => setImmediate(resolve));
const twoGifts = () => ({ ...catalog(), gifts: [catalog().gifts[0], { ...catalog().gifts[0], id: 'other', mediaUrl: 'https://cdn.example.test/other.webm', animation: protocol.giftAnimationFrom(animation([variant('standard', [720, 1280], { sha256: sha('d') })])) }] });

const preloadMessage = mediaUrl => ({ type: 'gift.preload', data: { mediaUrl } });

test('selection keeps one speculative transfer and a committed gift supersedes it', async () => {
  const h = harness(), other = twoGifts().gifts[1].mediaUrl;
  h.playback.catalog(twoGifts());
  h.playback.handle(preloadMessage(media));
  h.playback.handle(preloadMessage(media));
  assert.equal(h.ensures.length, 1, 'Repeated selection reuses the same transfer');
  h.playback.handle(preloadMessage(other));
  assert.deepEqual(h.cancelled, [sha('b')], 'Changing selection cancels the obsolete speculative asset');
  assert.equal(h.ensures.length, 2);
  await tick();
  h.playback.handle(preloadMessage(other));
  assert.equal(h.ensures.length, 2, 'The old cancellation callback cannot clear the newer selection');
  h.playback.handle(playMessage('commit'));
  assert.deepEqual(h.cancelled, [sha('b'), sha('d')], 'The committed gift replaces a different selected download');
  assert.equal(h.ensures.at(-1).hash, sha('c'), 'A cold committed call gift fetches its smallest size');
  h.ensures.at(-1).resolve('/cache/c.mp4'); await tick();
  assert.equal(h.shows.at(-1).playId, 'commit');
});

test('selection hands a matching transfer to playback without cancelling or duplicating it', async () => {
  const h = harness(), other = twoGifts().gifts[1].mediaUrl;
  h.playback.catalog(twoGifts());
  h.playback.handle(preloadMessage(media));
  h.playback.handle(playMessage('matching'));
  assert.equal(h.ensures.length, 1, 'A committed send joins its selected file');
  assert.deepEqual(h.cancelled, []);
  h.playback.handle(preloadMessage(other));
  h.playback.handle(preloadMessage(media));
  assert.deepEqual(h.cancelled, [sha('d')], 'Selecting the active gift cancels only the obsolete speculative transfer');
  assert.equal(h.ensures.length, 2, 'Selecting an active file does not create another download');
  h.ensures[0].resolve('/cache/b.mp4'); await tick();
  assert.equal(h.shows.at(-1).playId, 'matching', 'Active playback survives picker changes');
});

test('selection cancellation preserves shared catalog downloads and retirement cannot steal ownership', async () => {
  const h = harness(), other = twoGifts().gifts[1].mediaUrl;
  h.playback.catalog(twoGifts()); h.fire(100);
  h.playback.handle(preloadMessage(media));
  assert.equal(h.ensures.length, 1, 'Selecting a catalog-owned flight joins it');
  h.playback.handle(preloadMessage(other));
  assert.deepEqual(h.cancelled, [], 'The catalog still owns the first file');
  h.ensures[0].resolve('/cache/b.mp4'); await tick(); h.fire(100);
  assert.equal(h.ensures.length, 2, 'The catalog joins the current selected asset too');
  h.playback.handle(preloadMessage(media));
  assert.deepEqual(h.cancelled, [], 'A newly shared catalog flight is not cancelled by selection changes');
  h.ensures[1].resolve('/cache/d.mp4'); await tick();
  h.playback.handle(playMessage('warm-other', { mediaUrl: other }));
  assert.equal(h.shows.at(-1).path, '/cache/d.mp4');
});

test('speculative selection is cleared on background, disconnect, sign-out, reload and close', async () => {
  const actions = [
    h => h.playback.event({ type: 'app.background' }),
    h => h.playback.event({ type: 'connection.status', data: { connected: false } }),
    h => h.playback.event({ type: 'session.none' }),
    h => h.playback.stop(),
    h => h.playback.close(),
  ];
  for (const stop of actions) {
    const h = harness(); h.playback.catalog(catalog()); h.playback.handle(preloadMessage(media));
    stop(h); await tick();
    assert.deepEqual(h.cancelled, [sha('b')], 'Retirement cancels an unshared selected transfer');
    assert.equal(h.shows.length, 0, 'Cancelled preloading never starts an animation');
  }
  const offline = harness(); offline.playback.catalog(catalog());
  offline.playback.event({ type: 'connection.status', data: { connected: false } });
  offline.playback.handle(preloadMessage(media));
  assert.equal(offline.ensures.length, 0, 'Offline selection does not fill the native executor queue');
});

test('background and call suspension cancel only background work, then resume the queue', async () => {
  const h = harness();
  h.playback.catalog(twoGifts()); h.fire(100);
  h.playback.event({ type: 'app.background' });
  assert.deepEqual(h.cancelled, [sha('b')]);
  await tick(); h.fire(100);
  assert.equal(h.ensures.length, 1);
  h.playback.event({ type: 'app.foreground' }); h.fire(100);
  assert.equal(h.ensures.length, 2);
  h.ensures[1].resolve('/b.mp4'); await tick();
  h.playback.event({ type: 'call.connected', data: { callId: 'current' } });
  h.playback.event({ type: 'call.ended', data: { callId: 'previous' } }); h.fire(100);
  assert.equal(h.ensures.length, 2, 'Ending an old call cannot resume downloads during the current call');
  h.playback.event({ type: 'call.ended', data: { callId: 'current' } }); h.fire(100);
  assert.equal(h.ensures[2].hash, sha('d'));
  h.playback.close(); await tick(); h.fire(100);
  assert.equal(h.ensures.length, 3);
});

test('an offline first asset retries even when the tail was already cached; retries are bounded', async () => {
  const h = harness({ cached: [[sha('d'), '/d.mp4']] });
  h.playback.catalog(twoGifts()); h.fire(100);
  h.ensures[0].reject(new Error('offline')); await tick(); h.fire(100);
  h.fire(30000);
  assert.equal(h.ensures.length, 2, 'Cached tail does not strand the failed first download');
  h.ensures[1].reject(new Error('offline')); await tick(); h.fire(100); h.fire(30000);
  assert.equal(h.ensures.length, 2, 'Broken assets do not retry forever');
  h.playback.event({ type: 'app.foreground' }); h.fire(100);
  assert.equal(h.ensures.length, 3, 'Foreground provides a new retry opportunity');
});

test('catalog replacement and sign-out cancel obsolete work without clearing useful disk files', async () => {
  const h = harness();
  h.playback.catalog(twoGifts()); h.fire(100);
  h.playback.event({ type: 'session.none' }); await tick(); h.fire(100);
  assert.equal(h.ensures.length, 1);
  assert.equal(h.playback.preloadStatus().total, 0);
  h.playback.handle(playMessage());
  assert.equal(h.posts.at(-1).data.code, 'no-animation');
  h.playback.catalog({ ...catalog(), gifts: [twoGifts().gifts[1], twoGifts().gifts[1]] }); h.fire(100);
  h.ensures[1].resolve('/d.mp4'); await tick(); h.fire(100);
  assert.equal(h.ensures.length, 2, 'Duplicate catalog assets are downloaded once');
  h.playback.catalog({ ...catalog(), gifts: [twoGifts().gifts[1]] }); h.fire(100);
  assert.equal(h.ensures.length, 2, 'Refresh uses existing disk files');
});

test('all device-compatible gifts fit beyond the old 60 percent budget; chat quality is warmed too', async () => {
  const h = harness();
  const gifts = Array.from({ length: 55 }, (_, index) => ({ ...catalog().gifts[0], id: String(index), mediaUrl: `https://cdn.example.test/${index}.webm`,
    animation: protocol.giftAnimationFrom(animation([variant('standard', [720, 1280], { sha256: index.toString(16).padStart(64, '0') })])) }));
  h.playback.catalog({ ...catalog(), gifts });
  assert.ok(h.limits[0] > 200 * 1024 * 1024, 'Disk budget grows to fit the catalog rather than omitting later gifts');
  for (let index = 0; index < gifts.length; index++) {
    h.fire(100);
    assert.equal(h.ensures.length, index + 1, 'Only one background request is active');
    h.ensures[index].resolve(`/cache/${index}.mp4`); await tick();
  }
  h.fire(100); h.fire(30000);
  assert.equal(h.ensures.length, gifts.length);
  assert.equal(h.playback.preloadStatus().deferred, 0);
  const high = harness({ high: true }); high.playback.catalog(catalog()); high.fire(100);
  assert.equal(high.ensures[0].hash, sha('b'), 'Calls get their compatible 720p variant first');
  high.ensures[0].resolve('/b.mp4'); await tick(); high.fire(100);
  assert.equal(high.ensures[1].hash, sha('a'), 'High-end chat playback also has its 1080p variant ready');
});

test('a foreground retry does not wait behind an old retry timer', async () => {
  const h = harness(); h.playback.catalog(catalog()); h.fire(100);
  h.ensures[0].reject(new Error('offline')); await tick();
  h.playback.event({ type: 'app.foreground' }); h.fire(100);
  assert.equal(h.ensures.length, 2);
  h.fire(30000);
  assert.equal(h.ensures.length, 2, 'Retired retry timer does not start duplicate work');
});

test('network recovery resumes failed preload without restarting the application', async () => {
  const h = harness(); h.playback.catalog(catalog());
  h.playback.event({ type: 'connection.status', data: { connected: false } }); h.fire(100);
  assert.equal(h.ensures.length, 0);
  h.playback.event({ type: 'connection.status', data: { connected: true } }); h.fire(100);
  assert.equal(h.ensures.length, 1);
  h.ensures[0].reject(new Error('network')); await tick(); h.fire(30000);
  h.ensures[1].reject(new Error('network')); await tick();
  h.playback.event({ type: 'connection.status', data: { connected: true } }); h.fire(100);
  assert.equal(h.ensures.length, 2, 'Ordinary successful API requests do not reset the retry limit');
  h.playback.event({ type: 'connection.status', data: { connected: false } });
  h.playback.event({ type: 'connection.status', data: { connected: true } }); h.fire(100);
  assert.equal(h.ensures.length, 3);
});

test('the native layer keeps the animation shape inside the page box', () => {
  const { giftFrame } = load('src/gifts/view.tsx', {
    react: { useState: value => [value, () => {}] },
    'react/jsx-runtime': { jsx: () => null, jsxs: () => null },
    'react-native': { StyleSheet: { absoluteFill: {} }, View: 'View' },
    '../../modules/binzo-gift-player': { BinzoGiftView: 'BinzoGiftView', giftPlayerAvailable: true },
  });
  assert.deepEqual(plain(giftFrame({ rect: { x: 0, y: 0, width: 390, height: 844 }, viewport: { width: 390, height: 844 }, width: 720, height: 1280 }, 390)), { x: 0, y: 76, width: 390, height: 693 });
  assert.deepEqual(plain(giftFrame({ rect: { x: 0, y: 0, width: 390, height: 600 }, viewport: { width: 390, height: 844 }, width: 720, height: 1280 }, 780)), { x: 53, y: 0, width: 675, height: 1200 }, 'Page pixels scale to the layer');
  assert.equal(giftFrame({ rect: { x: 0, y: 0, width: 0, height: 600 }, viewport: { width: 390, height: 844 }, width: 720, height: 1280 }, 390), null);
});
