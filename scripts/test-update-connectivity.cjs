/* Real updater parsing and native shell rendering; network/OS edges stay local. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const ROOT = path.resolve(__dirname, '..');
const API = 'https://api.example.test/api/v1';
const identity = { supported: true, packageName: 'com.aurora.liveapp', versionName: '1.2.10', versionCode: 51 };
const emptyPolicy = { updateRequired: false, minimumVersionCode: null, release: null };
const plain = value => JSON.parse(JSON.stringify(value));

function modules(overrides = {}, globals = {}) {
  const cache = new Map();
  const context = vm.createContext({ console, URL, AbortController, Error, TypeError, SyntaxError,
    setTimeout, clearTimeout, process: { env: {} }, ...globals });
  const load = relative => {
    const filename = path.resolve(ROOT, relative);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const requireMock = name => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.startsWith('.')) return load(path.relative(ROOT, path.resolve(path.dirname(filename), `${name}.ts`)));
      throw new Error(`Unexpected connectivity-test dependency: ${name}`);
    };
    vm.runInContext(`(function(require,module,exports){${compiled}\n})`, context, { filename })(requireMock, module, module.exports);
    return module.exports;
  };
  return { load };
}

function policyHarness(fetch) {
  const timers = new Map(), calls = [], warnings = [];
  let sequence = 0;
  const h = modules({}, {
    __DEV__: false,
    console: { ...console, warn: (...args) => warnings.push(args) },
    fetch: (...args) => { calls.push(args); return fetch(...args); },
    setTimeout: (callback, ms) => { const id = ++sequence; timers.set(id, { callback, ms }); return id; },
    clearTimeout: id => timers.delete(id),
  });
  return { ...h.load('src/app-update-policy.ts'), calls, warnings, timers,
    expire() { for (const [id, timer] of timers) { timers.delete(id); timer.callback(); } } };
}

test('network failures give an actionable connection message without leaking transport errors', async () => {
  const h = policyHarness(async () => { throw new TypeError('Failed to fetch internal-device-host:5000'); });
  await assert.rejects(h.fetchUpdatePolicy(API, identity), error => {
    assert.equal(error.message, 'Connection issue. Check your internet and try again.');
    assert.equal(error.updateCheckFailure, true); return true;
  });
  assert.equal(h.timers.size, 0);
  assert.deepEqual(h.warnings, []);
});

test('HTTP server errors show a server message and never parse or expose the response body', async () => {
  for (const status of [500, 502, 503, 504]) {
    let parsed = 0;
    const h = policyHarness(async () => ({ ok: false, status, json: async () => { parsed++; return { message: 'Sensitive gateway details' }; } }));
    await assert.rejects(h.fetchUpdatePolicy(API, identity), error => {
      assert.equal(error.message, "Server issue. Can't check for app updates right now. Please try again.");
      assert.equal(error.updateCheckFailure, true); return true;
    });
    assert.equal(parsed, 0); assert.equal(h.timers.size, 0);
  }
});

test('malformed JSON and invalid policy bodies show a verification message, with diagnostics kept out of UI', async () => {
  const cases = [
    { json: async () => { throw new SyntaxError('<html>upstream stack trace</html>'); }, stage: 'response-json' },
    { json: async () => ({ success: false, message: 'internal diagnostic' }), stage: 'response-envelope' },
    { json: async () => ({ success: true, data: {} }), stage: 'policy-envelope' },
    { json: async () => ({ success: true, data: { ...emptyPolicy, updateRequired: true } }), stage: 'empty-policy' },
  ];
  for (const scenario of cases) {
    const h = policyHarness(async () => ({ ok: true, json: scenario.json }));
    await assert.rejects(h.fetchUpdatePolicy(API, identity), error => {
      assert.equal(error.message, "Server issue. Couldn't verify the available app version. Please try again.");
      assert.equal(error.updateCheckFailure, true); assert.equal(error.validationStage, scenario.stage); return true;
    });
    assert.deepEqual(h.warnings, [['APP_UPDATE_INVALID', scenario.stage]]);
    assert.equal(h.timers.size, 0);
  }
});

test('a stalled fetch or JSON body times out, aborts once, and preserves the slow-connection message', async () => {
  for (const stallBody of [false, true]) {
    let aborted = 0;
    const h = policyHarness(async (_url, { signal }) => {
      const stalled = () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => {
        aborted++; reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
      }, { once: true }));
      return stallBody ? { ok: true, json: stalled } : stalled();
    });
    const pending = h.fetchUpdatePolicy(API, identity);
    const outcome = assert.rejects(pending, error => {
      assert.equal(error.message, 'Connection is slow. The version check took too long. Please try again.');
      assert.equal(error.updateCheckFailure, true); return true;
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual([...h.timers.values()].map(timer => timer.ms), [12000]);
    h.expire(); await outcome;
    assert.equal(aborted, 1); assert.equal(h.calls[0][1].signal.aborted, true); assert.equal(h.timers.size, 0);
  }
});

test('a fresh successful check after a transport failure returns validated policy and clears its timeout', async () => {
  let fail = true;
  const h = policyHarness(async () => {
    if (fail) throw new Error('offline');
    return { ok: true, json: async () => ({ success: true, data: emptyPolicy }) };
  });
  await assert.rejects(h.fetchUpdatePolicy(API, identity), /Connection issue/);
  fail = false;
  assert.deepEqual(plain(await h.fetchUpdatePolicy(API, identity)), emptyPolicy);
  const [url, options] = h.calls[1];
  assert.equal(url, `${API}/app/update-check?platform=android&versionCode=51`);
  assert.deepEqual(plain(options.headers), { Accept: 'application/json' });
  assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error'); assert.equal(options.cache, 'no-store');
  assert.equal(options.signal.aborted, false); assert.equal(h.timers.size, 0);
});

// Preserve hook slots between renders without loading React Native in Node.
// Child type/key/position are checked separately, matching React's identity rules.
function hooks() {
  let slots = [], cursor = 0;
  const memo = (factory, dependencies) => {
    const index = cursor++, old = slots[index];
    if (!old || !dependencies || dependencies.some((value, i) => !Object.is(value, old.dependencies?.[i])))
      slots[index] = { value: factory(), dependencies };
    return slots[index].value;
  };
  const react = {
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps), useRef: initial => memo(() => ({ current: initial }), []),
    useState: initial => {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useEffect: () => { cursor++; },
  };
  return { react, render(component, props) { cursor = 0; return component(props); } };
}

function find(node, predicate, at = []) {
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return { node, at };
  const children = Array.isArray(node.props?.children) ? node.props.children : [node.props?.children];
  for (let i = 0; i < children.length; i++) { const match = find(children[i], predicate, [...at, i]); if (match) return match; }
  return null;
}

function shellHarness() {
  const rootHooks = hooks(), contentHooks = hooks();
  let activeHooks = rootHooks;
  const controls = { state: { status: 'allowed', checking: false }, incoming: null, retries: 0, bridges: 0 };
  const jsx = (type, props, key) => ({ type, props, key });
  const react = Object.fromEntries(Object.keys(rootHooks.react).map(key => [key, (...args) => activeHooks.react[key](...args)]));
  const h = modules({
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': Object.assign(Object.fromEntries(['View', 'Text', 'Pressable', 'ActivityIndicator', 'KeyboardAvoidingView'].map(name => [name, name])), { StyleSheet: { create: value => value } }),
    'react-native-webview': { WebView: 'WebView' },
    'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 28, right: 0, bottom: 24, left: 0 }) },
    'expo-status-bar': { StatusBar: 'StatusBar' }, 'expo-screen-capture': {},
    './assets/aurora-bundle': { __esModule: true, default: '<html><head></head><body>App</body></html>' },
    './src/bridge': { createBridge: () => { controls.bridges++; return {}; }, postToWeb() {} },
    './src/launch-screen': { LaunchScreen: 'LaunchScreen' },
    './src/first-launch-permissions': { requestFirstLaunchPermissions() {} },
    './src/diagnostics': { reportDiagnostic() {} },
    './src/diagnostics-runtime': { startDiagnostics: () => () => {} },
    './src/theme-cache': { readThemeCache: () => ({ default: { colors: { primary: '#c71862' } } }) },
    './src/web-message': { isTrustedDocument: () => true, parseWebMessage: JSON.parse },
    './src/app-update': { useAppUpdates: () => ({ state: controls.state, check: () => { controls.retries++; }, update() {} }) },
    './src/app-update-screen': { AppUpdateScreen: 'AppUpdateScreen' },
    './src/config': { API_URL: API },
    './src/incoming-call-screen': { IncomingCallScreen: 'IncomingCallScreen', useIncomingCall: () => ({ action: controls.incoming }) },
    './src/native-media/controller': {},
    './src/native-media/view': { NATIVE_MEDIA_ENABLED: false, NativeMediaLayer: 'NativeMediaLayer' },
  });
  const app = h.load('App.tsx');
  return { controls, app,
    render() {
      activeHooks = rootHooks; const root = rootHooks.render(app.default);
      const content = find(root, node => node.type === app.AppContent);
      activeHooks = contentHooks;
      return { root, content, shell: content ? contentHooks.render(content.node.type, content.node.props) : null };
    } };
}

test('inline connection failures and retries preserve AppContent and its WebView identity', () => {
  const h = shellHarness(), initial = h.render();
  const initialWeb = find(initial.shell, node => node.type === 'WebView');
  assert.ok(initial.content); assert.ok(initialWeb);
  assert.equal(h.controls.bridges, 1);
  for (const [error, checking] of [
    ['Connection issue. Check your internet and try again.', false],
    ['Connection issue. Check your internet and try again.', true],
    ["Server issue. Can't check for app updates right now. Please try again.", false],
    [undefined, false],
  ]) {
    h.controls.state = { status: 'allowed', checking, error };
    const rendered = h.render(), web = find(rendered.shell, node => node.type === 'WebView');
    assert.deepEqual(rendered.content.at, initial.content.at);
    assert.equal(rendered.content.node.type, initial.content.node.type); assert.equal(rendered.content.node.key, initial.content.node.key);
    assert.equal(find(rendered.root, node => node.type === 'AppUpdateScreen'), null);
    assert.deepEqual(web.at, initialWeb.at); assert.equal(web.node.key, initialWeb.node.key);
    assert.equal(web.node.props.source, initialWeb.node.props.source); assert.equal(web.node.props.ref, initialWeb.node.props.ref);
    assert.equal(h.controls.bridges, 1, 'A notice cannot recreate the authenticated bridge');
    const notice = find(rendered.shell, node => node.type === 'Text' && node.props.accessibilityLiveRegion === 'polite');
    const retry = find(rendered.shell, node => node.props.accessibilityLabel === 'Retry connection');
    if (error) {
      assert.equal(notice.node.props.children, error); assert.ok(retry);
      assert.equal(retry.node.props.disabled, checking);
      assert.deepEqual(plain(retry.node.props.accessibilityState), { disabled: checking, busy: checking });
      assert.equal(!!find(retry.node, node => node.type === 'ActivityIndicator'), checking);
      if (!checking) { const before = h.controls.retries; retry.node.props.onPress(); assert.equal(h.controls.retries, before + 1); }
    } else { assert.equal(notice, null); assert.equal(retry, null); }
  }
});

test('connection notices yield to incoming calls, and a required update still gates app content', () => {
  const h = shellHarness();
  h.controls.state = { status: 'allowed', error: 'Connection issue. Check your internet and try again.', checking: false };
  assert.ok(find(h.render().shell, node => node.props.accessibilityLabel === 'Retry connection'));
  h.controls.incoming = { actionId: 'incoming-fixture', callId: 'call-fixture' };
  const incoming = h.render();
  assert.ok(incoming.content); assert.ok(find(incoming.root, node => node.type === 'IncomingCallScreen'));
  assert.equal(find(incoming.shell, node => node.props.accessibilityLabel === 'Retry connection'), null);
  h.controls.state = { status: 'required', checking: false };
  const required = h.render();
  assert.equal(required.content, null); assert.equal(required.shell, null);
  assert.ok(find(required.root, node => node.type === 'AppUpdateScreen'));
});
