const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const source = ts.transpileModule(fs.readFileSync(path.join(root, 'src/diagnostics.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const plain = value => JSON.parse(JSON.stringify(value));
const event = (code = 'INVALID_RESPONSE') => ({ category: 'api', severity: 'error', code, action: 'calls.load', statusCode: 502 });
function harness() {
  let owner = 1, active = false, now = Date.parse('2026-12-02T06:00:00Z'), sequence = 0, timerId = 0;
  const timers = new Map(), sent = [];
  const module = { exports: {} };
  vm.runInNewContext(`(function(module,exports){${source}\n})`, { Date, AbortController, setTimeout: (fn, ms) => { const id = ++timerId; timers.set(id, { fn, ms }); return id; }, clearTimeout: id => timers.delete(id) })(module, module.exports);
  const diagnostics = module.exports;
  let transport = async () => 'accepted';
  const reporter = diagnostics.createDiagnosticsReporter({ owner: () => owner, active: () => active, now: () => now,
    identity: () => ({ appVersion: '1.3.3-test.2', platform: 'android' }), uuid: () => `event-id-${++sequence}`,
    send: (value, account, signal) => { sent.push({ value: plain(value), account, signal }); return transport(value, account, signal); } });
  return { diagnostics, reporter, sent, timers, owner: value => { owner = value; }, active: value => { active = value; }, advance: value => { now += value; }, transport: value => { transport = value; } };
}
test('diagnostic payloads exclude exception text, private data and normal business refusals', () => {
  const h = harness(), captured = [], stop = h.diagnostics.installDiagnosticSink(value => captured.push(plain(value)));
  for (const status of [400, 401, 402, 403, 404, 409, 422, 429]) h.diagnostics.reportDiagnosticError({ status, message: 'private password=secret' }, 'wallet.load');
  assert.equal(captured.length, 0);
  const error = { status: 502, code: 'INVALID_RESPONSE', message: 'token=secret; chat text', stack: 'Bearer secret', body: { password: 'secret' } };
  h.diagnostics.reportDiagnosticError(error, 'calls.load'); h.diagnostics.reportDiagnosticError(error, 'data.reload');
  h.diagnostics.reportDiagnostic({ ...event(), action: 'https://private.test?token=secret', screen: 'private user@email.test', message: 'secret', userId: 'someone-else' });
  assert.equal(captured.length, 2);
  assert.deepEqual(captured[0], event());
  assert.deepEqual(captured[1], { category: 'api', severity: 'error', code: 'INVALID_RESPONSE', statusCode: 502 });
  assert.doesNotMatch(JSON.stringify(captured), /secret|private|someone-else/);
  stop(); h.reporter.close();
});
test('API diagnostic actions strip query values and replace dynamic route segments', () => {
  const h = harness();
  assert.equal(h.diagnostics.diagnosticApiAction('GET', '/users/private-name/messages/abc123?token=secret&q=private'), 'get.users.item.messages.item');
  assert.equal(h.diagnostics.diagnosticApiAction('POST', '/wallet/checkout'), 'post.wallet.checkout'); h.reporter.close();
});
test('offline queue deduplicates bursts, caps 20 events/minute and 40 pending, retaining original times', async () => {
  const h = harness();
  for (let n = 0; n < 100; n++) h.reporter.capture(event());
  for (let n = 0; n < 100; n++) h.reporter.capture(event(`ERROR_${n}`));
  assert.equal(h.sent.length, 0);
  h.advance(60_000);
  for (let n = 100; n < 130; n++) h.reporter.capture(event(`ERROR_${n}`));
  h.advance(60_000); h.reporter.capture(event('OVER_CAPACITY'));
  h.active(true); await h.reporter.flush();
  assert.equal(h.sent.length, 40);
  assert.equal(h.sent[0].value.occurredAt, '2026-12-02T06:00:00.000Z');
  assert.equal(h.sent[0].value.appVersion, '1.3.3-test.2');
  assert.equal(h.sent[0].value.platform, 'android');
  assert.equal(h.sent.filter(row => row.value.code === 'INVALID_RESPONSE').length, 1);
  h.reporter.close();
});
test('failed diagnostic delivery retries the same id without recursively generating events', async () => {
  const h = harness(); h.reporter.capture(event()); h.active(true); h.transport(async () => { throw new Error('offline'); });
  await h.reporter.flush();
  assert.ok([...h.timers.values()].some(timer => timer.ms === 15000));
  h.transport(async () => 'accepted'); await h.reporter.flush(); await h.reporter.flush();
  assert.equal(h.sent.length, 2); assert.deepEqual(h.sent[0].value, h.sent[1].value);
  h.reporter.close(); assert.equal(h.timers.size, 0);
});
test('logout and replacement sessions discard queued and in-flight diagnostics', async () => {
  const h = harness(); h.reporter.capture(event('OLD_PENDING')); h.owner(2); h.reporter.resume(); h.active(true); await h.reporter.flush();
  assert.equal(h.sent.length, 0);
  let finish; h.transport(() => new Promise(resolve => { finish = resolve; }));
  h.reporter.capture(event('OLD_FLIGHT')); const flushing = h.reporter.flush();
  h.owner(null); h.reporter.resume(); assert.equal(h.sent[0].signal.aborted, true);
  h.owner(3); h.reporter.capture(event('NEW_ACCOUNT')); finish('accepted'); await flushing;
  h.transport(async () => 'accepted'); await h.reporter.flush();
  assert.deepEqual(h.sent.map(row => [row.account, row.value.code]), [[2, 'OLD_FLIGHT'], [3, 'NEW_ACCOUNT']]);
  h.reporter.close();
});
test('stalled uploads abort after eight seconds; expired and closed queues never upload', async () => {
  const h = harness(); h.active(true); h.reporter.capture(event()); h.transport(() => new Promise(() => {}));
  const flushing = h.reporter.flush();
  const timeout = [...h.timers.values()].find(timer => timer.ms === 8000); assert.ok(timeout); timeout.fn(); await flushing;
  assert.equal(h.sent[0].signal.aborted, true);
  h.advance(31 * 60_000); h.transport(async () => 'accepted'); await h.reporter.flush(); assert.equal(h.sent.length, 1);
  h.reporter.close(); h.reporter.capture(event('AFTER_CLOSE')); await h.reporter.flush(); assert.equal(h.sent.length, 1);
});
test('web runtime reports use fixed codes and screen names, without exception contents', () => {
  const sent = [], handlers = {};
  const context = vm.createContext({ window: { ZIMI_DEMO: false, ReactNativeWebView: { postMessage: raw => sent.push(JSON.parse(raw)) }, addEventListener: (event, listener) => { handlers[event] = listener; } }, document: { documentElement: { toggleAttribute() {} } }, console: { error() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'web/bridge.js'), 'utf8') + '\nconst S={v:"settings"};Native.on("broken",()=>{throw new Error("password=secret")});Native.receive({type:"broken"});', context);
  handlers.error({ error: new Error('private chat text'), message: 'secret' });
  handlers.unhandledrejection({ reason: 'Bearer token' });
  assert.deepEqual(sent.map(row => row.data.code), ['WEB_HANDLER_ERROR', 'WEB_JS_ERROR', 'WEB_UNHANDLED_REJECTION']);
  assert.ok(sent.every(row => row.type === 'diagnostics.event' && row.data.screen === 'settings'));
  assert.doesNotMatch(JSON.stringify(sent), /secret|password|Bearer|private/);
});

test('native runtime sends the authenticated contract and preserves the original fatal handler', async () => {
  const h = harness(), posts = [], originalCalls = []; h.reporter.close();
  let token = 'current-access-token', generation = 1, tokenListener, stateListener, responseStatus = 202;
  const original = (...args) => originalCalls.push(args); let handler = original;
  const imports = {
    'react-native': { Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: (_, listener) => { stateListener = listener; return { remove: () => { stateListener = undefined; } }; } } },
    './config': { API_URL: 'https://api.example.test/api/v1', API_CONFIGURATION_ERROR: '' },
    './session': { getCachedToken: () => token, getSessionVersion: () => generation, getToken: async () => token, onTokenChanged: listener => { tokenListener = listener; return () => { tokenListener = undefined; }; } },
    './native-apk-updater': { getInstalledApp: async () => ({ versionName: '1.3.3-test.2' }) },
    './app-update-events': { getAppUpdateHeaders: () => ({ 'X-App-Version-Code': '67' }) }, './diagnostics': h.diagnostics,
  };
  let id = 0;
  const module = { exports: {} }, context = { module, exports: module.exports, require: name => { assert.ok(imports[name], name); return imports[name]; }, expo: { uuidv4: () => `runtime-event-${++id}` }, ErrorUtils: { getGlobalHandler: () => handler, setGlobalHandler: next => { handler = next; } },
    fetch: async (url, init) => { posts.push({ url, init }); return { ok: responseStatus === 202, status: responseStatus, json: async () => ({ success: true, data: { accepted: true } }) }; } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'src/diagnostics-runtime.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  const stop = module.exports.startDiagnostics();
  await new Promise(resolve => setImmediate(resolve));
  const failure = new Error('private exception and stack'); handler(failure, true);
  for (const [key, timer] of [...h.timers]) if (timer.ms === 0) { h.timers.delete(key); timer.fn(); }
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(originalCalls, [[failure, true]]);
  assert.equal(posts.length, 1); assert.equal(posts[0].url, 'https://api.example.test/api/v1/diagnostics/events');
  assert.equal(posts[0].init.headers.Authorization, 'Bearer current-access-token');
  assert.equal(posts[0].init.credentials, 'omit'); assert.equal(posts[0].init.redirect, 'error');
  const body = JSON.parse(posts[0].init.body); assert.equal(body.code, 'NATIVE_FATAL_JS_ERROR'); assert.equal(body.appVersion, '1.3.3-test.2');
  assert.doesNotMatch(posts[0].init.body, /private|access-token|stack/);
  responseStatus = 401; h.diagnostics.reportDiagnostic(event('TOKEN_REFRESH_PENDING'));
  for (const [key, timer] of [...h.timers]) if (timer.ms === 0) { h.timers.delete(key); timer.fn(); }
  await new Promise(resolve => setImmediate(resolve)); assert.equal(posts.length, 2);
  token = 'rotated-access-token'; responseStatus = 202; tokenListener();
  for (const [key, timer] of [...h.timers]) if (timer.ms === 0) { h.timers.delete(key); timer.fn(); }
  await new Promise(resolve => setImmediate(resolve)); assert.equal(posts.length, 3);
  assert.equal(posts[2].init.body, posts[1].init.body, 'An expired access token retains the same event for ordinary token refresh');
  assert.equal(posts[2].init.headers.Authorization, 'Bearer rotated-access-token');
  stateListener('background'); h.diagnostics.reportDiagnostic(event('BACKGROUND'));
  token = null; generation++; tokenListener(); stateListener('active');
  for (const [key, timer] of [...h.timers]) if (timer.ms === 0) { h.timers.delete(key); timer.fn(); }
  await new Promise(resolve => setImmediate(resolve)); assert.equal(posts.length, 3);
  stop(); assert.equal(handler, original); assert.equal(stateListener, undefined); assert.equal(tokenListener, undefined);
});
