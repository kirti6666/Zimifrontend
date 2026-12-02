/* Native auth transport tests, with isolated SecureStore and network boundaries. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const KEY = 'zimi.session.v1';
const tokens = (name = 'first') => ({
  accessToken: `${name}.access.${'a'.repeat(28)}`,
  refreshToken: `${name}.refresh.${'r'.repeat(28)}`,
  expiresIn: 900,
  refreshExpiresIn: 86400,
});
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const json = (status, data, headers) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json', ...headers },
});
const ok = (data) => json(200, { success: true, data });
const unauthorized = () => json(401, { success: false, message: 'Session expired' });
const flush = () => new Promise((resolve) => setImmediate(resolve));

function harness(options = {}) {
  const disk = options.disk ?? new Map();
  const calls = [];
  const logs = [];
  const storage = {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7,
    getItemAsync: options.read ?? (async (key) => disk.get(key) ?? null),
    setItemAsync: async (key, value, opts) => {
      assert.equal(opts.keychainAccessible, 7);
      if (options.write) await options.write(key, value);
      disk.set(key, value);
    },
    deleteItemAsync: async (key) => { disk.delete(key); },
  };
  let network = options.fetch ?? (() => { throw new Error('Unexpected network request'); });
  const context = vm.createContext({
    console: { log: (...x) => logs.push(x), warn: (...x) => logs.push(x), error: (...x) => logs.push(x) },
    URL, AbortController, Date, setTimeout: (fn, ms) => setTimeout(fn, options.timeoutMs ?? ms), clearTimeout,
    __DEV__: options.dev ?? true,
    expo: options.installationId ? {uuidv4:()=>options.installationId} : undefined,
    process: { env: { EXPO_PUBLIC_API_URL: options.apiUrl ?? 'http://192.168.1.6:5000/api/v1', ...options.env } },
    fetch: async (url, init) => { calls.push({ url, init }); return network(url, init); },
  });
  const modules = new Map();
  function load(relative) {
    const filename = path.resolve(ROOT, relative);
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const requireMock = (id) => {
      if (id === 'expo-secure-store') return storage;
      if (id.startsWith('.')) return load(path.relative(ROOT, path.resolve(path.dirname(filename), `${id}.ts`)));
      throw new Error(`Unexpected import: ${id}`);
    };
    vm.runInContext(`(function(require,module,exports){${code}\n})`, context, { filename })(requireMock, module, module.exports);
    return module.exports;
  }
  return {
    session: load('src/session.ts'), client: load('src/api/client.ts'), config: load('src/config.ts'), diagnostics: load('src/diagnostics.ts'),
    disk, calls, logs, setFetch: (fetch) => { network = fetch; },
  };
}

test('native installation evidence is sent only on refresh and stays out of ordinary API headers/body',async()=>{
  const installationId='5ee7ef02-1d49-4bd9-a280-f25996f77111',h=harness({installationId});await h.session.setSessionTokens(tokens());let first=true;
  h.setFetch((url,init)=>{if(url.endsWith('/auth/refresh')){assert.equal(JSON.parse(init.body).installationId,installationId);return ok({tokens:tokens('rotated')})}assert.equal(JSON.stringify(init).includes(installationId),false);if(first){first=false;return unauthorized()}return ok({coins:100})});await h.client.request('GET','/wallet');assert.equal(h.disk.get('zimi.installation.v1'),installationId);assert.equal(JSON.stringify(h.logs).includes(installationId),false);
});

test('technical API failures emit safe diagnostics without reporting policy refusals or credentials', async () => {
  const h = harness(), events = [];
  await h.session.setSessionTokens(tokens());
  const stop = h.diagnostics.installDiagnosticSink(event => events.push(JSON.parse(JSON.stringify(event))));
  h.setFetch(() => json(503, { success: false, message: 'password=private', stack: 'secret' }));
  await assert.rejects(h.client.request('GET', '/users/private-name/messages?token=secret'));
  assert.deepEqual(events, [{ category: 'api', severity: 'error', code: 'API_FAILURE', action: 'get.users.item.messages', statusCode: 503 }]);
  h.setFetch(() => json(403, { success: false, message: 'Not available' }));
  await assert.rejects(h.client.request('POST', '/wallet/checkout', { password: 'private' }));
  assert.equal(events.length, 1);
  h.setFetch(() => new Response('private invalid HTML', { status: 200 }));
  await assert.rejects(h.client.request('GET', '/calls'));
  assert.equal(events[1].code, 'INVALID_RESPONSE');
  await assert.rejects(h.client.request('POST', '/diagnostics/events', {}));
  assert.equal(events.length, 2, 'Diagnostic failures cannot report themselves');
  assert.doesNotMatch(JSON.stringify(events), /secret|private|password|access|refresh/);
  stop();
});

test('diagnostics from an old request cannot be attributed to a replacement account', async () => {
  for (const outcome of ['server', 'network', 'invalid']) {
    const h = harness(), pending = deferred(), events = [];
    await h.session.setSessionTokens(tokens('alice'));
    const stop = h.diagnostics.installDiagnosticSink(event => events.push(event));
    h.setFetch(() => pending.promise);
    const request = h.client.request('GET', '/wallet'); request.catch(() => {}); await flush();
    await h.session.setSessionTokens(tokens('bob'));
    if (outcome === 'network') pending.reject(new Error('offline'));
    else pending.resolve(outcome === 'server' ? json(503, { success: false }) : new Response('invalid', { status: 200 }));
    let failure; try { await request; } catch (error) { failure = error; }
    assert.ok(failure); h.diagnostics.reportDiagnosticError(failure, 'wallet.load');
    assert.equal(events.length, 0, `${outcome}: neither transport nor a later bridge catch may report the retired owner's failure`);
    stop();
  }
});

test('payout no-reservation proof requires an explicit committed stale-key envelope',async()=>{
  const h=harness();await h.session.setSessionTokens(tokens());
  const proof={noReservation:true,idempotencyKey:'owned-withdrawal-key'};
  for(const [status,code,data,accepted] of [[409,'PAYOUT_QUOTE_STALE',proof,true],[409,'PAYOUT_KYC_CHANGED',proof,true],[400,'PAYOUT_QUOTE_STALE',proof,false],[409,'OTHER',proof,false],[409,'PAYOUT_QUOTE_STALE',{...proof,noReservation:'true'},false],[409,'PAYOUT_QUOTE_STALE',{...proof,idempotencyKey:'short'},false],[409,'PAYOUT_QUOTE_STALE',undefined,false]]){
    h.setFetch(()=>json(status,{success:false,message:'Review again',code,data}));await assert.rejects(h.client.request('POST','/wallet/withdraw',{}),error=>{assert.equal(JSON.stringify(error.payoutRejection),accepted?JSON.stringify(proof):undefined);return true});
  }
});

test('insufficient call coins retain only a valid server recharge requirement', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  for (const [requiredCoins, expected] of [[80, 80], [-1, undefined], ['80', undefined], [1.5, undefined]]) {
    h.setFetch(() => json(402, { success: false, code: 'INSUFFICIENT_COINS', message: 'Recharge to call.', requiredCoins }));
    await assert.rejects(h.client.request('POST', '/calls', { calleeId: 'host', kind: 'video' }), error => {
      assert.equal(error.code, 'INSUFFICIENT_COINS');
      assert.equal(error.requiredCoins, expected);
      return true;
    });
  }
});

test('financial account-policy errors never display raw server terminology', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  h.setFetch(() => json(403, {
    success: false,
    code: 'FINANCIAL_SELF_DEALING',
    message: 'This financial interaction is not allowed between these accounts',
  }));
  await assert.rejects(h.client.request('POST', '/calls', { calleeId: 'host', kind: 'video' }), error => {
    assert.equal(error.code, 'FINANCIAL_SELF_DEALING');
    assert.equal(error.message, "This action isn't available for this account.");
    assert.doesNotMatch(error.message, /financial|between these accounts/i);
    return true;
  });
});

test('concurrent 401s share one refresh, atomically store rotation, and retry once', async () => {
  const h = harness();
  const first = tokens();
  const rotated = tokens('rotated');
  await h.session.setSessionTokens(first);
  const refreshGate = deferred();
  let refreshed = 0;
  h.setFetch((url, init) => {
    if (url.endsWith('/auth/refresh')) {
      refreshed++;
      assert.deepEqual(JSON.parse(init.body), { refreshToken: first.refreshToken });
      assert.equal(init.headers.Authorization, undefined);
      assert.equal(init.credentials, 'omit');
      return refreshGate.promise;
    }
    return init.headers.Authorization === `Bearer ${first.accessToken}` ? unauthorized() : ok({ value: 1 });
  });
  const requests = Array.from({ length: 12 }, () => h.client.request('GET', '/auth/me'));
  await flush();
  assert.equal(refreshed, 1);
  refreshGate.resolve(ok({ tokens: rotated }));
  const results = await Promise.all(requests);
  assert.equal(results.length, 12);
  assert.equal(h.calls.length, 25);
  const stored = JSON.parse(h.disk.get(KEY));
  assert.equal(stored.accessToken, rotated.accessToken);
  assert.equal(stored.refreshToken, rotated.refreshToken);
  assert.equal(await h.session.getToken(), rotated.accessToken);
  assert.equal(h.logs.length, 0);
});

test('a late 401 uses the already refreshed token without replaying the old refresh', async () => {
  const h = harness();
  const first = tokens();
  const rotated = tokens('rotated');
  await h.session.setSessionTokens(first);
  const late = deferred();
  let refreshed = 0;
  h.setFetch((url, init) => {
    if (url.endsWith('/auth/refresh')) { refreshed++; return ok({ tokens: rotated }); }
    if (init.headers.Authorization === `Bearer ${rotated.accessToken}`) return ok({});
    return url.endsWith('/slow') ? late.promise : unauthorized();
  });
  const slow = h.client.request('GET', '/slow');
  await h.client.request('GET', '/fast');
  late.resolve(unauthorized());
  await slow;
  assert.equal(refreshed, 1);
});

test('logout while refresh is pending cannot resurrect the session', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  const gate = deferred();
  h.setFetch((url) => url.endsWith('/auth/refresh') ? gate.promise : unauthorized());
  const pending = h.client.request('GET', '/auth/me');
  const rejected = assert.rejects(pending, (e) => e.code === 'SESSION_CHANGED');
  await flush();
  await h.session.clearToken();
  gate.resolve(ok({ tokens: tokens('late') }));
  await rejected;
  assert.equal(await h.session.getToken(), null);
  assert.equal(h.disk.has(KEY), false);
  assert.equal(h.calls.length, 2);
});

test('a pending refresh cannot overwrite a new login', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  const gate = deferred();
  h.setFetch((url) => url.endsWith('/auth/refresh') ? gate.promise : unauthorized());
  const rejected = assert.rejects(h.client.request('GET', '/auth/me'), (e) => e.code === 'SESSION_CHANGED');
  await flush();
  await h.session.setSessionTokens(tokens('next-account'));
  gate.resolve(ok({ tokens: tokens('old-rotation') }));
  await rejected;
  assert.equal(await h.session.getToken(), tokens('next-account').accessToken);
  assert.equal(JSON.parse(h.disk.get(KEY)).refreshToken, tokens('next-account').refreshToken);
});

test('stale OTP completion and stale disk reads cannot restore a logged-out identity', async () => {
  const gate = deferred();
  const h = harness({ read: () => gate.promise });
  const oldVersion = h.session.getSessionVersion();
  const read = h.session.getToken();
  await h.session.clearToken();
  assert.equal(await h.session.setSessionTokens(tokens(), oldVersion), false);
  gate.resolve(JSON.stringify({ version: 1, ...tokens(), accessExpiresAt: Date.now() + 900000, refreshExpiresAt: Date.now() + 900000 }));
  assert.equal(await read, null);
  assert.equal(h.disk.has(KEY), false);
});

test('revoked refresh expires once; network failure preserves the secure session', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  let expired = 0;
  h.session.onSessionExpired(() => expired++);
  h.setFetch((url) => {
    if (url.endsWith('/auth/refresh')) throw new Error('sensitive internal network details');
    return unauthorized();
  });
  await assert.rejects(h.client.request('GET', '/auth/me'), (e) => e.code === 'NETWORK_ERROR' && !e.message.includes('sensitive'));
  assert.equal(await h.session.getToken(), tokens().accessToken);
  assert.equal(expired, 0);
  h.setFetch(() => unauthorized());
  await assert.rejects(h.client.request('GET', '/auth/me'), (e) => e.status === 401);
  assert.equal(expired, 1);
  assert.equal(await h.session.getToken(), null);
  assert.equal(h.disk.has(KEY), false);
});

test('an expired refresh token never goes onto the network', async () => {
  const disk = new Map([[KEY, JSON.stringify({
    version: 1, ...tokens(), accessExpiresAt: Date.now() - 2000, refreshExpiresAt: Date.now() - 1000,
  })]]);
  const h = harness({ disk });
  h.setFetch(() => unauthorized());
  await assert.rejects(h.client.request('GET', '/auth/me'), (e) => e.code === 'SESSION_EXPIRED');
  assert.equal(h.calls.length, 1);
  assert.equal(h.disk.has(KEY), false);
});

test('a repeated 401 after rotation expires the session without a retry loop', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  h.setFetch((url) => url.endsWith('/auth/refresh') ? ok({ tokens: tokens('rotated') }) : unauthorized());
  await assert.rejects(h.client.request('PATCH', '/auth/profile', { name: 'Person' }), (e) => e.status === 401);
  assert.equal(h.calls.length, 3);
  assert.equal(await h.session.getToken(), null);
});

test('temporary server failures hide internal details and retain login for reconnect', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  h.setFetch(() => json(503, { success: false, message: 'password=secret connection-string stack trace', retryAfterSeconds: 20 }));
  await assert.rejects(h.client.request('GET', '/auth/me'), (e) => e.status === 503 && !e.message.includes('secret') && e.retryAfterSeconds === 20);
  assert.equal(h.calls.length, 1);
  assert.equal(await h.session.getToken(), tokens().accessToken);
  assert.equal(h.logs.length, 0);
});

test('secure-storage failure rejects login without falling back to plain storage', async () => {
  const h = harness({ write: async () => { throw new Error('private key failure'); } });
  await assert.rejects(h.session.setSessionTokens(tokens()), (e) => e.name === 'SessionStorageError' && !e.message.includes('private key'));
  assert.equal(await h.session.getToken(), null);
  assert.equal(h.disk.has(KEY), false);
  assert.equal(h.logs.length, 0);
});

test('storage configuration and verification failures show actionable safe upload errors', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  for (const [code, message] of [
    ['STORAGE_NOT_CONFIGURED', 'Photo uploads are not available yet. Please try again later.'],
    ['UPLOAD_UNAVAILABLE', "Couldn't confirm your upload. Please try again."],
  ]) {
    h.setFetch(() => json(503, { success: false, code, message: 'secret storage credentials' }));
    await assert.rejects(h.client.request('POST', '/media/upload-url', {}), error => {
      assert.equal(error.code, code);
      assert.equal(error.message, message);
      return true;
    });
  }
  assert.equal(h.calls.length, 2);
  assert.equal(await h.session.getToken(), tokens().accessToken);
  assert.equal(h.logs.length, 0);
});

test('timeouts cover body downloads and do not retry mutating calls', async () => {
  const h = harness({ timeoutMs: 15 });
  h.setFetch(() => ({ status: 200, ok: true, text: () => new Promise(() => {}) }));
  await assert.rejects(h.client.request('POST', '/auth/otp/request', {}, { auth: false }), (e) => e.code === 'REQUEST_TIMEOUT');
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].init.signal.aborted, true);
});

test('reachability distinguishes transport failures from HTTP, configuration and session errors', async () => {
  const h = harness(), states = [];
  const stop = h.client.onConnectionChanged(state => states.push({ ...state }));
  h.client.onConnectionChanged(() => { throw new Error('An observer must not interrupt a request'); });
  h.setFetch(() => { throw new Error('Offline'); });
  await assert.rejects(h.client.request('GET', '/public', undefined, { auth: false }), e => e.code === 'NETWORK_ERROR');
  assert.deepEqual(states, [{ connected: false, checking: false }]);
  for (const status of [401, 429, 503]) {
    h.setFetch(() => json(status, { success: false }));
    await assert.rejects(h.client.request('GET', '/public', undefined, { auth: false }), e => e.status === status);
    assert.equal(h.client.getConnectionStatus().connected, true, `${status} proves HTTP reachability`);
  }
  const count = states.length;
  await assert.rejects(h.client.request('GET', '/private'), e => e.code === 'SESSION_EXPIRED');
  await assert.rejects(h.client.request('GET', '//invalid', undefined, { auth: false }), e => e.code === 'INVALID_REQUEST');
  assert.equal(states.length, count);
  stop();
  h.setFetch(() => { throw new Error('Offline again'); });
  await assert.rejects(h.client.request('GET', '/public', undefined, { auth: false }));
  assert.equal(states.length, count, 'Unsubscribed screens stop receiving reachability');
  const invalid = harness({ apiUrl: '' });
  await assert.rejects(invalid.client.checkConnection(), e => e.code === 'API_CONFIGURATION');
  assert.equal(invalid.client.getConnectionStatus(), undefined);
  assert.equal(invalid.calls.length, 0);
});

test('connection retry is one bounded public request without account credentials', async () => {
  const h = harness(), states = [], gate = deferred();
  await h.session.setSessionTokens(tokens());
  h.client.onConnectionChanged(state => states.push({ ...state }));
  h.setFetch(() => gate.promise);
  const first = h.client.checkConnection(), duplicate = h.client.checkConnection();
  assert.equal(first, duplicate);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].url, 'http://192.168.1.6:5000/health');
  assert.equal(h.calls[0].init.headers.Authorization, undefined);
  assert.equal(h.calls[0].init.body, undefined);
  assert.equal(h.calls[0].init.credentials, 'omit');
  assert.equal(h.calls[0].init.redirect, 'error');
  assert.equal(h.calls[0].init.cache, 'no-store');
  assert.equal(states[0].checking, true);
  gate.resolve(json(503, { success: false }));
  assert.equal(await first, true, 'A server response is reachable even if its health check is unavailable');
  assert.deepEqual(states.at(-1), { connected: true, checking: false });
  assert.equal(await h.session.getToken(), tokens().accessToken);
  h.setFetch(() => { throw new Error('Connection dropped'); });
  assert.equal(await h.client.checkConnection(), false);
  assert.deepEqual(states.at(-1), { connected: false, checking: false });
  const stalled = harness({ timeoutMs: 15 });
  stalled.setFetch(() => new Promise(() => {}));
  assert.equal(await stalled.client.checkConnection(), false);
  assert.equal(stalled.calls[0].init.signal.aborted, true);
  assert.equal(stalled.client.getConnectionStatus().checking, false);
});

test('old request failures and late responses cannot override connection recovery or a timeout', async () => {
  const h = harness(), old = deferred();
  h.setFetch(url => url.endsWith('/old') ? old.promise : ok({}));
  const pending = h.client.request('GET', '/old', undefined, { auth: false });
  const rejected = assert.rejects(pending, e => e.code === 'NETWORK_ERROR');
  await h.client.checkConnection();
  old.reject(new Error('Stale outage'));
  await rejected;
  assert.equal(h.client.getConnectionStatus().connected, true);
  const stalled = harness({ timeoutMs: 15 }), late = deferred();
  stalled.setFetch(() => late.promise);
  await assert.rejects(stalled.client.request('GET', '/public', undefined, { auth: false }), e => e.code === 'REQUEST_TIMEOUT');
  late.resolve(ok({}));
  await flush();
  assert.equal(stalled.client.getConnectionStatus().connected, false, 'An aborted request cannot announce a late recovery');
});

test('rate errors preserve code and the longest Retry-After without automatic retries', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  h.setFetch(() => json(429, { success: false, message: 'Wait before another code', code: 'OTP_RATE_LIMITED', retryAfterSeconds: 65 }, { 'Retry-After': '60' }));
  await assert.rejects(h.client.request('POST', '/auth/otp/request', {}, { auth: false }), (e) => {
    assert.equal(e.status, 429);
    assert.equal(e.code, 'OTP_RATE_LIMITED');
    assert.equal(e.retryAfterSeconds, 65);
    return true;
  });
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].init.headers.Authorization, undefined);
  assert.equal(await h.session.getToken(), tokens().accessToken);
});

test('public OTP errors do not refresh or clear an unrelated signed-in session', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  h.setFetch(() => unauthorized());
  await assert.rejects(h.client.request('POST', '/auth/otp/verify', {}), (e) => e.status === 401);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].init.headers.Authorization, undefined);
  assert.equal(await h.session.getToken(), tokens().accessToken);
});

test('logout can revoke captured credentials without touching a newer login', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokens());
  const old = await h.session.getToken();
  await h.session.clearToken();
  await h.session.setSessionTokens(tokens('next'));
  h.setFetch(() => ok(undefined));
  await h.client.request('POST', '/auth/logout', undefined, { auth: false, bearerToken: old, refresh: false });
  assert.equal(h.calls[0].init.headers.Authorization, `Bearer ${old}`);
  assert.equal(await h.session.getToken(), tokens('next').accessToken);
  await assert.rejects(h.client.request('GET', '/auth/me', undefined, { auth: false, bearerToken: old }), (e) => e.code === 'INVALID_REQUEST');
});

test('malformed success and token responses are rejected without accepting bad credentials', async () => {
  const h = harness();
  h.setFetch(() => json(200, { tokens: tokens() }));
  await assert.rejects(h.client.request('POST', '/auth/otp/verify', {}), (e) => e.code === 'INVALID_RESPONSE');
  await h.session.setSessionTokens(tokens());
  h.setFetch((url) => url.endsWith('/auth/refresh') ? ok({ tokens: { accessToken: 'bad' } }) : unauthorized());
  await assert.rejects(h.client.request('GET', '/auth/me'), (e) => e.code === 'INVALID_SESSION');
  assert.equal(await h.session.getToken(), null);
});

test('persistent writes are ordered so a delayed write cannot undo logout', async () => {
  const gate = deferred();
  const h = harness({ write: () => gate.promise });
  const write = h.session.setSessionTokens(tokens());
  await flush();
  const logout = h.session.clearToken();
  gate.resolve();
  assert.equal(await write, false);
  await logout;
  assert.equal(h.disk.has(KEY), false);
});

test('release builds reject HTTP; development permits LAN/emulator addresses only', async () => {
  for (const apiUrl of ['http://192.168.1.6:5000/api/v1', 'http://example.com/api/v1']) {
    const h = harness({ dev: false, apiUrl });
    await assert.rejects(h.client.request('POST', '/auth/otp/request', {}), (e) => e.code === 'API_CONFIGURATION');
    assert.equal(h.calls.length, 0);
    assert.equal(h.config.SOCKET_URL, '');
  }
  assert.ok(harness({ dev: true, apiUrl: 'http://example.com/api/v1' }).config.API_CONFIGURATION_ERROR);
  assert.ok(harness({ dev: true, apiUrl: 'http://0.0.0.0:5000/api/v1' }).config.API_CONFIGURATION_ERROR);
  assert.equal(harness({ dev: true, apiUrl: 'http://10.0.2.2:5000/api/v1' }).config.API_CONFIGURATION_ERROR, null);
  assert.equal(harness({ dev: false, apiUrl: 'https://api.example.com/api/v1' }).config.SOCKET_URL, 'https://api.example.com');
});
