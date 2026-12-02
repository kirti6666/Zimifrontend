/* Local synthetic storage/transport only: no device IDs, accounts or API writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const plain = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const uuid = '5ee7ef02-1d49-4bd9-a280-f25996f77111';
const token = 'a'.repeat(43), second = 'b'.repeat(43), link = value => `binzolive://acquisition?token=${value}`;
const tick = async () => { for (let n = 0; n < 25; n++) await Promise.resolve(); };
function load(relative, globals = {}, imports = {}) {
  const filename = path.join(root, relative), module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`, { Date, AbortController, setTimeout, clearTimeout, ...globals }, { filename })(name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected import ${name}`); return imports[name];
  }, module, module.exports);
  return module.exports;
}
function harness(saved) {
  let disk = saved, now = Date.parse('2026-12-02T08:00:00Z'), timerSequence = 0, writes = 0, uuidCalls = 0;
  const timers = new Map(), sent = [], hooks = {};
  const timersApi = { setTimeout: (fn, delay) => { const id = ++timerSequence; timers.set(id, { fn, delay, at: now + delay }); return id; }, clearTimeout: id => timers.delete(id) };
  const core = load('src/acquisition.ts', timersApi);
  const tracker = core.createAcquisitionTracker({
    read: async () => { if (hooks.read) await hooks.read(); return disk ?? null; },
    write: async value => { writes++; if (hooks.write) await hooks.write(value); disk = value; },
    uuid: () => { uuidCalls++; return hooks.uuid ? hooks.uuid() : uuid; }, now: () => now, appVersion: () => '1.3.3-test.8',
    send: (value, signal) => { sent.push({ value: plain(value), signal }); return hooks.send ? hooks.send(value, signal) : Promise.resolve('accepted'); },
  });
  return { core, tracker, sent, hooks, timers, timersApi, get disk() { return disk; }, get writes() { return writes; }, get uuidCalls() { return uuidCalls; },
    advance: async milliseconds => { now += milliseconds; for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); } await tick(); },
    active: async value => { tracker.setActive(value); await tick(); }, flush: async () => { await tracker.flush(); await tick(); } };
}

test('only exact opaque campaign links are captured; call/live links and arbitrary query data are ignored', async () => {
  const h = harness();
  assert.equal(h.core.acquisitionToken(link(token)), token);
  for (const value of [null, {}, 'https://binzolive.com/?token=' + token, link(token) + '&phone=secret', link(token) + '#call', link(token) + '&token=' + second,
    'binzolive://acquisition/?token=' + token, 'binzolive://live/caller', 'binzolive://incoming-call?token=' + token, link('a'.repeat(42)), link('a'.repeat(44)), link('='.repeat(43)), link('%61'.repeat(43))]) {
    assert.equal(h.core.acquisitionToken(value), undefined); assert.equal(await h.tracker.capture(value), false);
  }
  assert.equal(h.disk, undefined); assert.equal(h.sent.length, 0); h.tracker.close();
});

test('first-open is a persisted separate UUID, idempotent on restart and gated by a fresh capability receipt', async () => {
  const h = harness(); assert.equal(h.tracker.context(), undefined); await h.active(true);
  assert.equal(h.uuidCalls, 1); assert.equal(h.writes, 1); assert.equal(h.sent.length, 1);
  assert.deepEqual(h.sent[0].value, { appInstanceId: uuid, platform: 'android', appVersion: '1.3.3-test.8' });
  assert.deepEqual(plain(h.tracker.context()), { appInstanceId: uuid });
  await h.flush(); await h.active(false); await h.active(true); assert.equal(h.sent.length, 1);
  const saved = h.disk; h.tracker.close(); const restarted = harness(saved);
  assert.equal(restarted.tracker.context(), undefined); await restarted.active(true);
  assert.equal(restarted.uuidCalls, 0); assert.equal(restarted.writes, 0); assert.deepEqual(restarted.sent[0].value, h.sent[0].value);
  assert.equal(JSON.parse(restarted.disk).firstObservedAt, JSON.parse(saved).firstObservedAt); restarted.tracker.close();
});

test('offline retries retain the exact instance and token, stop after a bounded budget, and resume on foreground', async () => {
  const h = harness(); h.hooks.send = async () => { throw Error('offline secret'); };
  await h.tracker.capture(link(token)); await h.active(true);
  assert.equal(h.sent.length, 1); assert.equal(h.tracker.context(), undefined);
  for (const delay of [5000, 30000, 120000, 600000]) await h.advance(delay);
  assert.equal(h.sent.length, 5); assert.equal(h.timers.size, 0);
  assert.ok(h.sent.every(row => JSON.stringify(row.value) === JSON.stringify(h.sent[0].value)));
  await h.advance(600000); h.hooks.send = async () => 'accepted'; await h.active(false); await h.active(true);
  assert.equal(h.sent.length, 6); assert.deepEqual(plain(h.tracker.context()), { appInstanceId: uuid, touchToken: token, method: 'app_link' }); h.tracker.close();
});

test('locked storage and failed persistence never transmit temporary IDs; pending links survive a local retry', async () => {
  for (const failure of ['read', 'write']) {
    const h = harness(); h.hooks[failure] = async () => { throw Error('locked'); };
    assert.equal(await h.tracker.capture(link(token)), false); await h.active(true); assert.equal(h.sent.length, 0); assert.equal(h.tracker.context(), undefined);
    delete h.hooks[failure]; await h.advance(5000);
    assert.equal(h.sent.length, 1); assert.equal(h.sent[0].value.touchToken, token); assert.equal(JSON.parse(h.disk).appInstanceId, uuid); h.tracker.close();
  }
  const h = harness(); h.hooks.uuid = () => undefined; await h.active(true); assert.equal(h.sent.length, 0); assert.equal(h.disk, undefined); h.tracker.close();
});

test('late campaign link enriches the same outbox without losing it to an earlier in-flight response', async () => {
  const h = harness(); let finish; h.hooks.send = () => new Promise(resolve => { finish = resolve; });
  await h.active(true); assert.equal(h.sent.length, 1); const earlier = finish;
  await h.tracker.capture(link(token)); assert.equal(h.sent.length, 1); earlier('accepted'); await tick(); await h.advance(0);
  assert.equal(h.sent.length, 2); assert.equal(h.sent[1].value.appInstanceId, uuid); assert.equal(h.sent[1].value.touchToken, token);
  finish('accepted'); await tick(); await h.tracker.capture(link(token)); await h.flush(); assert.equal(h.sent.length, 2);
  h.hooks.write = async () => { throw Error('locked'); }; assert.equal(await h.tracker.capture(link(second)), false); await tick();
  assert.equal(h.sent.length, 2); delete h.hooks.write; h.hooks.send = async () => 'accepted'; await h.advance(5000);
  assert.equal(h.sent.length, 3); assert.equal(h.sent[2].value.touchToken, second); h.tracker.close();
});

test('unsupported servers omit OTP context and expired tokens are removed without replacing the instance', async () => {
  const h = harness(); h.hooks.send = async () => 'unsupported'; await h.active(true);
  assert.equal(h.tracker.context(), undefined); assert.equal(h.timers.size, 0); await h.tracker.capture(link(token)); assert.equal(h.sent.length, 1);
  const value = JSON.parse(h.disk); value.touchCapturedAt -= 31 * 86400000;
  const restarted = harness(JSON.stringify(value)); await restarted.active(true);
  assert.deepEqual(restarted.sent[0].value, { appInstanceId: uuid, platform: 'android', appVersion: '1.3.3-test.8' });
  assert.equal(JSON.parse(restarted.disk).touchToken, undefined); assert.equal(restarted.uuidCalls, 0); h.tracker.close(); restarted.tracker.close();
});

test('timeout, background and cleanup abort requests and cannot grant capability from a late receipt', async () => {
  const h = harness(); let finish; h.hooks.send = () => new Promise(resolve => { finish = resolve; }); await h.active(true);
  await h.advance(8000); assert.equal(h.sent[0].signal.aborted, true); assert.equal(h.tracker.context(), undefined);
  assert.ok([...h.timers.values()].some(timer => timer.delay === 5000)); finish('accepted'); await tick(); assert.equal(h.tracker.context(), undefined);
  await h.advance(5000); assert.equal(h.sent.length, 2); const secondFinish = finish; await h.active(false);
  assert.equal(h.sent[1].signal.aborted, true); assert.equal(h.timers.size, 0); secondFinish('accepted'); await tick(); assert.equal(h.tracker.context(), undefined);
  await h.active(true); assert.equal(h.sent.length, 3); h.tracker.close(); finish('accepted'); await tick();
  assert.equal(h.sent[2].signal.aborted, true); assert.equal(h.timers.size, 0); assert.equal(h.tracker.context(), undefined);
});

test('native lifecycle captures cold/warm links without navigation or credentials and removes all listeners', async () => {
  const h = harness(), disk = new Map(), posts = [], options = []; let linkHandler, activity, initialResolve, response = 202, closedLinks = 0, closedActivity = 0;
  const imports = {
    'react-native': { Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: (_, fn) => { activity = fn; return { remove: () => closedActivity++ }; } },
      Linking: { addEventListener: (_, fn) => { linkHandler = fn; return { remove: () => closedLinks++ }; }, getInitialURL: () => new Promise(resolve => { initialResolve = resolve; }) } },
    'expo-secure-store': { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7, getItemAsync: async (key, opt) => { options.push({ key, opt }); return disk.get(key) ?? null; }, setItemAsync: async (key, value, opt) => { options.push({ key, opt }); disk.set(key, value); } },
    './config': { API_URL: 'https://api.example.test/api/v1', API_CONFIGURATION_ERROR: null }, './native-apk-updater': { getInstalledApp: async () => ({ versionName: 'test' }) }, './acquisition': h.core,
  };
  const runtime = load('src/acquisition-runtime.ts', { ...h.timersApi, expo: { uuidv4: () => uuid }, fetch: async (url, init) => { posts.push({ url, init }); return { status: response, json: async () => ({ success: true, data: { accepted: true, trackingVersion: 1 } }) }; } }, imports);
  const stop = runtime.startAcquisition(); await tick(); assert.equal(posts.length, 1);
  linkHandler({ url: link(second) }); await tick(); initialResolve(link(token)); await tick(); await h.advance(0);
  assert.equal(JSON.parse(disk.get('zimi.acquisition.v1')).touchToken, second, 'Older initial URL cannot replace the newer warm hand-off');
  assert.deepEqual(plain(h.core.getAcquisitionContext()), { appInstanceId: uuid, touchToken: second, method: 'app_link' });
  assert.ok(posts.every(post => post.url === 'https://api.example.test/api/v1/acquisition/first-open' && post.init.credentials === 'omit' && post.init.redirect === 'error' && !post.init.headers.Authorization));
  assert.ok(options.every(entry => entry.key === 'zimi.acquisition.v1' && entry.opt.keychainAccessible === 7));
  assert.equal(disk.has('zimi.installation.v1'), false, 'The ID that suppresses first-run permissions remains untouched');
  const before = posts.length; linkHandler({ url: 'binzolive://live/caller' }); activity('background'); await tick(); assert.equal(posts.length, before);
  stop(); assert.equal(closedLinks, 1); assert.equal(closedActivity, 1); assert.equal(h.core.getAcquisitionContext(), undefined); assert.equal(h.timers.size, 0); h.tracker.close();
});

test('native transport validates exact capability and legacy 404 cannot change the auth payload', async () => {
  for (const [status, receipt] of [[404, { success: true, data: { accepted: true, trackingVersion: 1 } }], [200, { success: true, data: { accepted: true, trackingVersion: 1 } }], [202, { success: true, data: { accepted: true, trackingVersion: 2 } }], [202, { success: false, data: { accepted: true, trackingVersion: 1 } }]]) {
    const h = harness(); let body;
    const imports = { 'react-native': { Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Linking: { addEventListener: () => ({ remove() {} }), getInitialURL: async () => null } },
      'expo-secure-store': { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7, getItemAsync: async () => null, setItemAsync: async () => {} }, './config': { API_URL: 'https://api.example.test', API_CONFIGURATION_ERROR: null }, './native-apk-updater': { getInstalledApp: async () => ({}) }, './acquisition': h.core };
    const runtime = load('src/acquisition-runtime.ts', { ...h.timersApi, expo: { uuidv4: () => uuid }, fetch: async (_, init) => { body = JSON.parse(init.body); return { status, json: async () => receipt }; } }, imports);
    const stop = runtime.startAcquisition(); await tick(); assert.equal(body.appInstanceId, uuid); assert.equal(h.core.getAcquisitionContext(), undefined); stop(); h.tracker.close();
  }
});
