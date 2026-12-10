/* Exercises the native bridge with real session storage semantics and mocked API/OS edges. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const ROOT = path.resolve(__dirname, '..');
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const tokenPair = (id = 'alice') => ({ accessToken: `${id}.access.${'a'.repeat(30)}`, refreshToken: `${id}.refresh.${'r'.repeat(30)}`, expiresIn: 900, refreshExpiresIn: 86400 });
const account = (id = 'alice') => ({ user: { id, name: id, role: 'sender' }, verification: 'none', requiresOnboarding: true });
const approvedAccount = (id = 'alice') => ({ ...account(id), user: { ...account(id).user, role: 'host', hostStatus: 'approved', isVerifiedHost: true }, verification: 'verified', requiresOnboarding: false });
const profileSettings = (appearance = 'dark') => ({ profile: { id: 'alice', name: 'Alice', bio: '', city: 'Pune', languages: ['English'], maskedPhone: '+91 ••••••3210', countryCode: '+91', isPhoneVerified: true, createdAt: '2026-10-13T09:00:00.000Z' },
  stats: { fans: 2, following: 3, giftsSent: 4, giftsReceived: 5, coinsSent: 40, coinsReceived: 50 }, preferences: { pushNotifications: false, matchCategory: null, appearance }, privacy: { discoverable: true, showActivity: true, allowRequests: false }, categories: ['Music'], capabilities: { pushNotifications: false, nativePushRegistered: false, liveAlerts: false, interfaceLanguages: ['en'], currency: 'INR' } });
const verifyMessage = (requestId = 1) => ({ type: 'auth.verifyOtp', data: { phone: '+919876543210', code: '123456', role: 'sender', signup: true, requestId } });
const sendMessage = (requestId = 1) => ({ type: 'auth.sendOtp', data: { phone: '+919876543210', role: 'sender', requestId } });
const themeCatalog = (premium = false, selectedThemeId = '000000000000000000000001') => ({ items: [], selectedThemeId, premium: { active: premium, pricePaise: 29900, currency: 'INR', paymentsAvailable: true, purchaseType: 'lifetime' } });
const payoutReceipt = (id = 'payout-1') => ({ id, amountPaise: 50000, payoutAddress: 'creator@upi', status: 'pending', createdAt: '2026-10-22T08:00:00.000Z' });
const payoutMessage = (requestId = 1) => ({ type: 'payout.request', data: { amountPaise: 50000, payoutAddress: 'creator@upi', idempotencyKey: 'withdrawal-attempt-1', requestId } });
const plain = value => JSON.parse(JSON.stringify(value));
const rewardRestartMessage=(requestId=1)=>({type:'host.reward.restart',data:{periodId:'507f1f77bcf86cd799439087',idempotencyKey:'reward-restart-fixture',expectedPendingDiamonds:80,confirmed:true,requestId}});
const directoryMember = { id: '507f1f77bcf86cd799439081', name: 'Directory member', role: 'sender', serverRole: 'user', verified: false, online: false, availableForCall: true };
const directoryPage = (users = [directoryMember], page = 1) => ({ users, total: users.length, page, limit: 20 });
const directoryHost = { id: '507f1f77bcf86cd799439082', name: 'Active directory host', role: 'host', serverRole: 'host', verified: true, online: true, availableForCall: false };
const activeHostsPage = (hosts = [directoryHost], page = 1) => ({ hosts, total: hosts.length, page, limit: 20 });
const profileDirectoryPage = (profiles = [directoryMember, directoryHost], page = 1, filter = 'all') => ({ profiles, total: profiles.length, page, limit: 20, filter });

function harness(initialAppState = 'active', initialLink = null, liveStreaming = false, initialIncoming = null, platform) {
  const disk = new Map(), calls = [], posts = [], live = [], saved = [], haptics = [], capture = [], effects = [], opened = [], signals = [], activities = [], keyboards = [], links = [], shares = [], backs = [], alerts = [], exits = [];
  const overrides = {};
  const incomingActions={current:initialIncoming,listeners:new Set(),cleared:[],resolved:[],verified:new Map(),cacheReads:[],emit(action){this.current=action;for(const listener of [...this.listeners])listener(action)}};
  const incomingModule={
    onIncomingCallAction:listener=>{incomingActions.listeners.add(listener);listener(incomingActions.current);return ()=>incomingActions.listeners.delete(listener)},
    clearIncomingCallAction:actionId=>{incomingActions.cleared.push(actionId);if(incomingActions.current?.actionId===actionId)incomingActions.emit(null)},
    resolveIncomingCall:(callId,recipientId)=>{incomingActions.resolved.push({callId,recipientId});if(incomingActions.current?.callId===callId&&incomingActions.current?.recipientId===recipientId){incomingActions.cleared.push(incomingActions.current.actionId);incomingActions.emit(null)}},
    getVerifiedIncomingCall:(actionId,sessionVersion)=>{incomingActions.cacheReads.push({actionId,sessionVersion});return incomingActions.verified.get(`${actionId}:${sessionVersion}`)??null},
  };
  const incomingScreenModule={
    IncomingCallScreen:'IncomingCallScreen',
    useIncomingCall:()=>({action:null,verified:null,error:'',onEvent:()=>{},onResult:()=>{},choose:()=>{},retry:()=>{},close:()=>{},...overrides.incomingState}),
  };
  // The FCM edge: OS permission, the device token and notification taps.
  const push = { status: 'registered', token: 'fcm:device-token', modes: [], owners: [], conversations: [], dismissed: [], protocol: undefined, cleared: 0, stopped: 0, open: undefined, tokenListener: undefined };
  const pushModule = {
    syncPushAccount: async (owner, preferences) => { push.owners.push({owner, preferences}); if(overrides.syncPushAccount) await overrides.syncPushAccount(owner, preferences); },
    syncPushConversation: async (owner, peer) => { push.conversations.push({owner, peer}); },
    dismissIncomingCallNotification: async id => { push.dismissed.push(id); },
    releaseLockScreenCall: id => { (push.released ||= []).push(id ?? null); },
    pushDeliveryProtocol: () => push.protocol,
    startPush: (onOpen, belongs, visible) => { push.open = onOpen; push.belongs = belongs; push.visible = visible; return () => { push.stopped++; }; },
    registerPush: async (save, mode, isCurrent) => {
      push.modes.push(mode);
      if (overrides.registerPush) return overrides.registerPush(save, mode, isCurrent);
      if (push.status !== 'registered') return push.status;
      try { await save(push.token); return 'registered'; } catch { return 'unavailable'; }
    },
    onPushTokenChange: listener => { push.tokenListener = listener; return () => { push.tokenListener = undefined; }; },
    clearDeliveredPush: () => { push.cleared++; },
  };
  const devicePermissions = { value: { camera: 'denied', microphone: 'denied', notifications: 'denied' }, actions: [] };
  const devicePermissionModule = {
    readDevicePermissions: async () => { devicePermissions.actions.push('read'); return overrides.readDevicePermissions ? overrides.readDevicePermissions() : { ...devicePermissions.value }; },
    requestDevicePermissions: async isCurrent => { devicePermissions.actions.push('request'); return overrides.requestDevicePermissions ? overrides.requestDevicePermissions(isCurrent) : { ...devicePermissions.value }; },
    openDevicePermissionSettings: async isCurrent => { devicePermissions.actions.push('settings'); if (overrides.openDevicePermissionSettings) await overrides.openDevicePermissionSettings(isCurrent); },
  };
  class ApiError extends Error {
    constructor(message, status, code, retryAfterSeconds, requiredCoins, payoutRejection) { super(message); Object.assign(this, { status, code, retryAfterSeconds, requiredCoins, payoutRejection }); }
  }
  const connectionListeners = new Set();
  let connectionStatus;
  const connection = {
    listeners: connectionListeners,
    emit: status => { connectionStatus = status; for (const listener of connectionListeners) listener(status); },
  };
  const client = {
    ApiError, errorMessage: (error) => error instanceof ApiError ? error.message : 'Something went wrong. Please try again.',
    getConnectionStatus: () => connectionStatus,
    onConnectionChanged: listener => { connectionListeners.add(listener); return () => connectionListeners.delete(listener); },
    checkConnection: async () => { calls.push({ name: 'checkConnection', args: [] }); return overrides.checkConnection ? overrides.checkConnection() : true; },
  };
  const defaults = {
    me: () => account(), verifyOtp: () => ({ ...account(), tokens: tokenPair(), isNew: true }),
    sendOtp: () => ({ resendAfter: 60, expiresIn: 300, otpLength: 6 }), saveProfile: () => account(),
    hosts: () => ({ hosts: [] }), chats: () => ({ chats: [] }), thread: () => ({ messages: [], canSend: true }), missedCalls: () => ({ calls: [] }), callHistory: () => ({ calls: [] }),
    transactions: () => ({ items: [] }), wallet: () => ({ coins: 100, earningsPaise: 0 }), logout: () => {},
    home: () => ({ hosts: [], stage: [], featured: null, page: 1 }), notifications: () => ({ items: [], unreadCount: 0 }), catalog: () => ({ gifts: [], packs: [], paymentsAvailable: false }), presence: () => ({ online: true, visible: true }),
    profileSettings: () => profileSettings(), themes: () => themeCatalog(), blockedUsers: () => ({ users: [], total: 0, page: 1, limit: 20 }),
    payouts: (page = 1) => ({ items: [], total: 0, page, limit: 20 }),
    streamRequests: streamId => ({ streamId, requests: [], count: 0, ownRequestId: null }),
    callState: callId => ({ callId, status: 'accepted' }),
    incomingCalls: () => [],
    ads: () => ({ adFree: false, items: [] }),
  };
  const api = new Proxy({}, { get: (_, name) => async (...args) => {
    calls.push({ name, args });
    return (overrides[name] ?? defaults[name] ?? (() => undefined))(...args);
  } });
  const storage = {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7,
    getItem: key => disk.get(key) ?? null,
    getItemAsync: async key => { if (overrides.getStorage) await overrides.getStorage(key); return disk.get(key) ?? null; },
    setItemAsync: async (key, value) => { if (overrides.setStorage) await overrides.setStorage(key, value); disk.set(key, value); },
    deleteItemAsync: async key => { if (overrides.deleteStorage) await overrides.deleteStorage(key); disk.delete(key); },
  };
  const jsx = (type, props) => ({ type, props });
  const react = {
    useCallback: fn => fn, useMemo: fn => fn(), useRef: current => ({ current }),
    useState: initial => [initial, () => {}], useEffect: fn => { effects.push(fn()); },
  };
  const modules = new Map();
  const context = vm.createContext({ console, setTimeout, clearTimeout, Date });
  function load(relative) {
    const filename = path.resolve(ROOT, relative);
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} }; modules.set(filename, module);
    const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      fileName: filename,
    }).outputText;
    const requireMock = id => {
      if (id === 'expo-secure-store') return storage;
      if (id === './api/client' || id === './client') return client;
      if (id === './api/endpoints') return { api };
      if (id === './push') return pushModule;
      if (id === './incoming-call-actions') return incomingModule;
      if (id === './device-permissions') return devicePermissionModule;
      if (id === './public-location-device') return { readDeviceCity: async (...args) => {
        calls.push({ name: 'readDeviceCity', args });
        return overrides.readDeviceCity ? overrides.readDeviceCity(...args) : { status: 'unavailable' };
      } };
      if (id === './features') return { LIVE_STREAMING_ENABLED: liveStreaming };
      if (id === './chat-photo-download') return { downloadChatPhoto: async (to, messageId, current) => { calls.push({ name: 'downloadChatPhoto', args: [to, messageId, current] }); if (overrides.downloadChatPhoto) return overrides.downloadChatPhoto(to, messageId, current); } };
      if (id === './api/realtime') return { VERIFY_PEER: 'zimi-team', connectRealtime: (token, onEvent, userId, initiallyActive) => {
        const connection = { token, onEvent, userId, initiallyActive, activeStates: [], stopped: false }; live.push(connection);
        const stop = () => { connection.stopped = true; };
        stop.send = async (...args) => { signals.push(args); };
        stop.setActive = active => { connection.activeStates.push(active); };
        return stop;
      } };
      if (id === 'react') return react;
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'expo') return { requireOptionalNativeModule: name => name === 'BinzoUpi' && overrides.installedUpiApps ? { installedApps: overrides.installedUpiApps } : null };
      if (id === 'react-native') return { Platform: platform ? { OS: platform } : undefined, Alert: { alert: (...args) => alerts.push(args) }, Keyboard: { addListener: (name, fn) => { const entry = [name, fn]; keyboards.push(entry); return { remove: () => { keyboards.splice(keyboards.indexOf(entry), 1); } }; } }, BackHandler: { exitApp: () => exits.push(true), addEventListener: (_name, fn) => { backs.push(fn); return { remove: () => { backs.splice(backs.indexOf(fn), 1); } }; } }, AppState: { currentState: initialAppState, addEventListener: (_name, fn) => { activities.push(fn); return { remove: () => { activities.splice(activities.indexOf(fn), 1); } }; } }, Linking: { canOpenURL: async url => overrides.canOpenURL?.(url), openURL: async url => { if (overrides.openURL) await overrides.openURL(url); opened.push(url); }, getInitialURL: async () => typeof initialLink === 'function' ? initialLink() : initialLink, addEventListener: (_name, fn) => { links.push(fn); return { remove: () => { links.splice(links.indexOf(fn), 1); } }; } }, Share: { share: async content => { shares.push(content); return overrides.share ? overrides.share(content) : { action: 'sharedAction' }; } }, ActivityIndicator: 'ActivityIndicator', KeyboardAvoidingView: 'KeyboardAvoidingView', Pressable: 'Pressable', Text: 'Text', View: 'View', StyleSheet: { create: styles => styles } };
      if (id === 'react-native-webview') return { WebView: 'WebView' };
      if (id === 'react-native-safe-area-context') return { SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 28, right: 0, bottom: 24, left: 0 }) };
      if (id === 'expo-status-bar') return { StatusBar: 'StatusBar' };
      if (id === 'expo-screen-capture') return { preventScreenCaptureAsync: async key => capture.push(['prevent', key]), allowScreenCaptureAsync: async key => capture.push(['allow', key]) };
      if (id === 'expo-haptics') return { selectionAsync: async () => haptics.push('selection'), notificationAsync: async kind => haptics.push(kind), impactAsync: async kind => haptics.push(kind), NotificationFeedbackType: { Success: 'success', Error: 'error' }, ImpactFeedbackStyle: { Light: 'light' } };
      if (id === './assets/aurora-bundle') return { __esModule: true, default: '<html>Native app</html>' };
      if (id === './src/launch-screen') return { LaunchScreen: 'LaunchScreen' };
      if (id === './src/incoming-call-screen') return incomingScreenModule;
      if (id === './src/config') return { API_URL: 'https://api.example.test/api/v1' };
      if (id === './src/app-update') return { useAppUpdates: () => ({ state: overrides.appUpdatesState ?? { status: 'allowed' }, check: () => {}, update: () => {} }) };
      if (id === './src/acquisition-runtime') return { startAcquisition: () => () => {} };
      if (id === './src/diagnostics-runtime') return { startDiagnostics: () => () => {} };
      if (id === './src/app-update-screen') return { AppUpdateScreen: 'AppUpdateScreen' };
      if (id === './src/native-media/camera-test') return { NATIVE_CAMERA_TEST: false, NativeCameraTest: 'NativeCameraTest' };
      if (id === './src/native-media/view') return { NATIVE_MEDIA_ENABLED: false, NativeMediaLayer: 'NativeMediaLayer' };
      if (id === './src/native-media/controller') return { createNativeMedia: () => { throw new Error('Native media should be disabled in shell-only tests'); } };
      if (id === './src/gifts/view') return { NATIVE_GIFTS_ENABLED: !!overrides.giftPlayback, GiftAnimationLayer: 'GiftAnimationLayer' };
      if (id === './src/gifts/controller') return { createGiftPlayback: () => overrides.giftPlayback };
      if (id.startsWith('.')) return load(path.relative(ROOT, path.resolve(path.dirname(filename), `${id}.ts`)));
      throw new Error(`Unexpected import ${id}`);
    };
    vm.runInContext(`(function(require,module,exports){${compiled}\n})`, context, { filename })(requireMock, module, module.exports);
    return module.exports;
  }
  const session = load('src/session.ts');
  const setTokens = session.setSessionTokens;
  session.setSessionTokens = async (...args) => { saved.push(args); return setTokens(...args); };
  const bridgeModule = load('src/bridge.ts');
  const bridge = bridgeModule.createBridge(message => posts.push(message));
  const webMessages = load('src/web-message.ts');
  const count = name => calls.filter(call => call.name === name).length;
  const find = type => posts.filter(post => post.type === type);
  return { session, bridge, bridgeModule, webMessages, load, ApiError, overrides, calls, posts, live, saved, count, find, disk, haptics, capture, effects, opened, signals, activities, keyboards, links, shares, backs, alerts, exits, connection, push, devicePermissions, incomingActions };
}

// Retain dormant broadcasting coverage for a future rollout, with explicit opt-in
// at the mocked module boundary. Normal tests run with the production default.
const streamingHarness = (state = 'active', link = null) => harness(state, link, true);
const findShellWeb = node => !node || typeof node !== 'object' ? null : node.type === 'WebView' ? node : [node.props?.children].flat().map(findShellWeb).find(Boolean) || null;

test('public location sync starts after completed sign-in, supports retry, and validates native-only coordinates',async()=>{
  const h=harness(),location={city:'Pune',country:'India'};
  h.overrides.me=()=>({...account(),requiresOnboarding:false});
  h.overrides.readDeviceCity=async()=>({status:'found',location});h.overrides.updateLocation=async value=>value;
  try {
    await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
    assert.equal(h.count('readDeviceCity'),1);assert.equal(h.count('updateLocation'),1);
    assert.deepEqual(plain(h.find('data.profileLocation').at(-1).data),{userId:'alice',requested:false,status:'updated',...location});
    h.activities.forEach(fn=>fn('background'));h.activities.forEach(fn=>fn('active'));await settle();
    assert.equal(h.count('readDeviceCity'),1,'A quick resume is throttled');
    h.bridge.handle({type:'profile.location.sync',data:{}});await settle();assert.equal(h.count('readDeviceCity'),2);
    assert.equal(h.find('data.profileLocation').at(-1).data.requested,true);
    for(const data of [{latitude:1,longitude:2},{userId:'bob'},{city:'Fake',country:'Fake'}])
      assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'profile.location.sync',data})),null);
  } finally {h.bridge.close()}
});
test('public location sync waits for onboarding and discards retired device results',async()=>{
  const h=harness(),pending=deferred();
  try {
    await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
    assert.equal(h.count('readDeviceCity'),0,'No location dialog during registration');
    h.overrides.saveProfile=()=>({...account(),requiresOnboarding:false});h.overrides.readDeviceCity=()=>pending.promise;
    h.bridge.handle({type:'profile.save',data:{onboarding:true,name:'Alice',requestId:1}});await settle();
    assert.equal(h.count('readDeviceCity'),1,'Completed onboarding enables automatic location');
    h.bridge.handle({type:'auth.logout',data:{}});await settle();
    pending.resolve({status:'found',location:{city:'Pune',country:'India'}});await settle();
    assert.equal(h.count('updateLocation'),0);assert.equal(h.find('data.profileLocation').length,0);
  } finally {h.bridge.close()}
});
test('profile directory messages require bounded search, page and filter fields only', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  for (const data of [{ q: '', filter: 'all' }, { q: '  Riya  ', page: 1, filter: 'online' }, { q: 'x'.repeat(100), page: 10000, filter: 'all' }])
    assert.ok(parse({ type: 'profiles.search', data }), JSON.stringify(data));
  for (const data of [{}, { q: '' }, { filter: 'all' }, { q: null, filter: 'all' }, { q: 1, filter: 'all' }, { q: 'x'.repeat(101), filter: 'all' },
    { q: '', page: 0, filter: 'all' }, { q: '', page: -1, filter: 'all' }, { q: '', page: 1.5, filter: 'all' },
    { q: '', page: 10001, filter: 'all' }, { q: '', page: '2', filter: 'all' }, { q: '', page: null, filter: 'all' },
    { q: '', filter: 'active' }, { q: '', filter: 'Online' }, { q: '', filter: null }, { q: '', filter: true },
    { q: '', filter: 'all', role: 'host' }, { q: '', filter: 'all', audience: 'all' }, { q: '', filter: 'all', userId: 'another-user' },
    { q: '', filter: 'all', isOnline: true }, { q: '', filter: 'all', limit: 100 }]) {
    const message = { type: 'profiles.search', data };
    assert.equal(parse(message), null, JSON.stringify(data)); h.bridge.handle(message);
  }
  await settle(); assert.equal(h.count('profileDirectory'), 0); assert.equal(h.count('me'), 0);
  h.bridge.close();
});

test('profile directory emits mixed User and approved Host rows with the selected filter', async () => {
  const h = harness();
  h.overrides.profileDirectory = (q, page, filter) => filter === 'online'
    ? profileDirectoryPage([directoryHost], page, filter)
    : profileDirectoryPage([directoryMember, directoryHost], page, filter);
  h.bridge.handle({ type: 'profiles.search', data: { q: '  Directory  ', page: 2, filter: 'all' } }); await settle();
  assert.deepEqual(plain(h.calls.find(call => call.name === 'profileDirectory').args), ['Directory', 2, 'all']);
  assert.deepEqual(plain(h.find('data.search').at(-1).data), { q: 'Directory', filter: 'all', hosts: [directoryMember, directoryHost], total: 2, page: 2, limit: 20 });
  assert.equal(h.find('data.search').at(-1).data.hosts[0].serverRole, 'user');
  assert.equal(h.find('data.search').at(-1).data.hosts[1].serverRole, 'host');
  assert.equal(h.count('me'), 0, 'Profile search is not restricted to an approved Host');
  h.bridge.handle({ type: 'profiles.search', data: { q: '', filter: 'online' } }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'profileDirectory').at(-1).args), ['', 1, 'online']);
  assert.deepEqual(plain(h.find('data.search').at(-1).data), { q: '', filter: 'online', hosts: [directoryHost], total: 1, page: 1, limit: 20 });
  assert.ok(h.find('data.search').at(-1).data.hosts.every(profile => profile.online === true), 'The Online filter emits only online rows');
  h.bridge.close();
});

test('profile directory discards stale rows and failures without completing the latest search', async () => {
  const h = harness(), staleRows = deferred(), staleFailure = deferred(), latest = deferred();
  h.overrides.profileDirectory = (_q, page) => page === 1 ? staleRows.promise : page === 2 ? staleFailure.promise : latest.promise;
  h.bridge.handle({ type: 'profiles.search', data: { q: 'same', page: 1, filter: 'all' } }); await settle();
  h.bridge.handle({ type: 'profiles.search', data: { q: 'same', page: 2, filter: 'all' } }); await settle();
  h.bridge.handle({ type: 'profiles.search', data: { q: 'same', page: 3, filter: 'online' } }); await settle();
  latest.resolve(profileDirectoryPage([directoryHost], 3, 'online')); await settle();
  staleRows.resolve(profileDirectoryPage([directoryMember], 1, 'all'));
  staleFailure.reject(new h.ApiError('Retired profile search error', 503)); await settle();
  assert.deepEqual(h.find('data.search').map(event => ({ page: event.data.page, filter: event.data.filter, ids: event.data.hosts.map(profile => profile.id) })),
    [{ page: 3, filter: 'online', ids: [directoryHost.id] }]);
  assert.equal(h.find('operation.error').filter(event => event.data.action === 'profiles.search').length, 0, 'Retired failures never replace current search results');
  const completed = h.find('data.loading').filter(event => event.data.resource === 'search' && event.data.loading === false);
  assert.deepEqual(completed.map(event => event.data.page), [3], 'Retired reads cannot complete the latest loading state');
  assert.equal(completed[0].data.filter, 'online', 'Loading completion belongs to the requested filter');
  h.bridge.close();
});

test('profile directory pagination failures identify the query, filter and page being retried', async () => {
  const h = harness();
  h.overrides.profileDirectory = () => { throw new h.ApiError('Next profiles unavailable', 503); };
  try {
    h.bridge.handle({ type: 'profiles.search', data: { q: '  Directory  ', page: 2, filter: 'online' } }); await settle();
    const loading = h.find('data.loading').filter(event => event.data.resource === 'search').map(event => event.data);
    assert.deepEqual(loading.map(({ q, filter, page, loading }) => ({ q, filter, page, loading })), [
      { q: 'Directory', filter: 'online', page: 2, loading: true },
      { q: 'Directory', filter: 'online', page: 2, loading: false },
    ]);
    assert.equal(loading[1].error, 'Next profiles unavailable');
    const failure = h.find('operation.error').at(-1).data;
    assert.deepEqual({ action: failure.action, q: failure.q, filter: failure.filter, page: failure.page },
      { action: 'profiles.search', q: 'Directory', filter: 'online', page: 2 });
  } finally { h.bridge.close(); }
});

test('profile directory pagination retires results and failures after account or document changes', async () => {
  for (const change of ['account', 'document']) for (const outcome of ['success', 'failure']) {
    const h = harness(), append = deferred();
    await h.session.setSessionTokens(tokenPair());
    h.overrides.profileDirectory = () => append.promise;
    try {
      h.bridge.handle({ type: 'profiles.search', data: { q: '', page: 2, filter: 'all' } }); await settle();
      if (change === 'account') { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('next')); }
      else h.bridge.documentLoading();
      const loadingCount = h.find('data.loading').filter(event => event.data.resource === 'search').length;
      if (outcome === 'success') append.resolve(profileDirectoryPage([directoryMember], 2));
      else append.reject(new h.ApiError('Retired profiles unavailable', 503));
      await settle();
      assert.equal(h.find('data.search').length, 0, `${change}: old profiles stay retired`);
      assert.equal(h.find('operation.error').filter(event => event.data.action === 'profiles.search').length, 0);
      assert.equal(h.find('data.loading').filter(event => event.data.resource === 'search').length, loadingCount);
    } finally { h.bridge.close(); }
  }
});

test('active host directory messages bound search and page and reject client authority fields', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  for (const data of [{ q: '' }, { q: '  Asha  ', page: 1 }, { q: 'x'.repeat(80), page: 1000 }])
    assert.ok(parse({ type: 'hosts.active.load', data }), JSON.stringify(data));
  for (const data of [{}, { q: null }, { q: 1 }, { q: 'x'.repeat(81) }, { q: '', page: 0 }, { q: '', page: -1 },
    { q: '', page: 1.5 }, { q: '', page: 1001 }, { q: '', page: '2' }, { q: '', page: null },
    { q: '', role: 'host' }, { q: '', audience: 'hosts' }, { q: '', userId: 'another-host' },
    { q: '', mode: 'online' }, { q: '', isOnline: true }, { q: '', limit: 100 }]) {
    const message = { type: 'hosts.active.load', data };
    assert.equal(parse(message), null, JSON.stringify(data)); h.bridge.handle(message);
  }
  await settle(); assert.equal(h.count('activeHosts'), 0); assert.equal(h.count('me'), 0);
  h.bridge.close();
});

test('active host directory requires fresh approved host authority and remembers hosts for direct chat', async () => {
  for (const state of ['member', 'pending', 'suspended', 'admin', 'approved']) {
    const h = harness();
    h.overrides.me = () => state === 'member' ? { ...account(), requiresOnboarding: false } : {
      ...approvedAccount(), user: { ...approvedAccount().user, serverRole: state === 'admin' ? 'admin' : 'host',
        role: state === 'approved' ? 'host' : 'sender', hostStatus: state, isVerifiedHost: state === 'approved' },
      verification: state === 'approved' ? 'verified' : 'rejected',
    };
    h.overrides.activeHosts = () => activeHostsPage();
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    const previousChecks = h.count('me');
    h.bridge.handle({ type: 'hosts.active.load', data: { q: '  Active directory host  ', page: 1 } }); await settle();
    assert.equal(h.count('me'), previousChecks + 1, state + ' must revalidate current server approval');
    assert.deepEqual(plain(h.calls.filter(call => call.name === 'me').at(-1).args), [true]);
    if (state === 'approved') {
      assert.equal(h.count('activeHosts'), 1);
      assert.deepEqual(plain(h.calls.find(call => call.name === 'activeHosts').args), ['Active directory host', 1]);
      assert.deepEqual(plain(h.find('data.activeHosts').at(-1).data), { ...activeHostsPage(), q: 'Active directory host' });
      assert.equal(h.find('data.activeHosts').at(-1).data.hosts[0].serverRole, 'host', 'Active hosts never become member call targets');
      h.overrides.sendMessage = () => ({ id: 'active-host-chat', text: 'Hello' });
      h.bridge.handle({ type: 'chat.open', data: { with: directoryHost.id } }); await settle();
      h.bridge.handle({ type: 'chat.send', data: { to: directoryHost.id, text: 'Hello' } }); await settle();
      assert.equal(h.count('thread'), 1); assert.equal(h.count('sendMessage'), 1);
      assert.equal(h.count('publicProfile'), 0, 'A discovered host can chat without a profile preload or follow');
      assert.equal(h.count('startCall'), 0, 'Listing or chatting with active hosts never starts a call');
      assert.equal(h.find('call.created').length, 0);
    } else {
      assert.equal(h.count('activeHosts'), 0, state + ' cannot enumerate active hosts');
      assert.equal(h.find('data.activeHosts').length, 0);
      assert.equal(h.find('operation.error').at(-1).data.action, 'hosts.active.load');
    }
    h.bridge.close();
  }
});

test('active host directory rejects a cached approval revoked by its fresh authority check', async () => {
  const h = harness(); h.overrides.me = () => approvedAccount();
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.me = () => ({ ...approvedAccount(), user: { ...approvedAccount().user, role: 'sender', serverRole: 'host', hostStatus: 'suspended', isVerifiedHost: false }, verification: 'rejected' });
  h.overrides.activeHosts = () => activeHostsPage();
  h.bridge.handle({ type: 'hosts.active.load', data: { q: '' } }); await settle();
  assert.equal(h.count('activeHosts'), 0); assert.equal(h.find('data.activeHosts').length, 0);
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  h.bridge.close();
});

test('active host directory rejects a server response containing the current viewer', async () => {
  const h = harness(); h.overrides.me = () => approvedAccount(directoryHost.id); h.overrides.activeHosts = () => activeHostsPage();
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.bridge.handle({ type: 'hosts.active.load', data: { q: '' } }); await settle();
  assert.equal(h.count('activeHosts'), 1); assert.equal(h.find('data.activeHosts').length, 0);
  const failure = h.find('operation.error').filter(event => event.data.action === 'hosts.active.load').at(-1).data;
  assert.equal(failure.status, 502); assert.equal(failure.q, ''); assert.equal(failure.page, 1);
  h.bridge.close();
});

test('active host directory discards a late older page without retiring the latest page', async () => {
  const h = harness(), older = deferred(), latest = deferred(); h.overrides.me = () => approvedAccount();
  h.overrides.activeHosts = (_q, page) => page === 2 ? older.promise : latest.promise;
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.bridge.handle({ type: 'hosts.active.load', data: { q: 'same query', page: 2 } }); await settle();
  h.bridge.handle({ type: 'hosts.active.load', data: { q: 'same query', page: 3 } }); await settle();
  latest.resolve(activeHostsPage([{ ...directoryHost, id: '507f1f77bcf86cd799439083' }], 3)); await settle();
  older.resolve(activeHostsPage([directoryHost], 2)); await settle();
  assert.deepEqual(h.find('data.activeHosts').map(event => event.data.page), [3]);
  assert.equal(h.find('data.activeHosts')[0].data.hosts[0].id, '507f1f77bcf86cd799439083');
  const completed = h.find('data.loading').filter(event => event.data.resource === 'activeHosts' && event.data.loading === false);
  assert.deepEqual(completed.map(event => event.data.page), [3], 'The retired page cannot complete a newer loading state');
  h.bridge.close();
});

test('active host directory isolates newest query, member and home resources and correlated errors', async () => {
  const h = harness(), first = deferred(), second = deferred(), members = deferred(), home = deferred();
  h.overrides.me = () => approvedAccount();
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.activeHosts = q => q === 'old' ? first.promise : second.promise;
  h.overrides.memberUsers = () => members.promise; h.overrides.home = () => home.promise;
  h.bridge.handle({ type: 'hosts.active.load', data: { q: 'old', page: 2 } }); await settle();
  h.bridge.handle({ type: 'hosts.active.load', data: { q: 'new', page: 1 } }); await settle();
  h.bridge.handle({ type: 'users.load', data: { q: 'member', page: 1 } });
  h.bridge.handle({ type: 'home.reload', data: { q: 'legacy', page: 1 } }); await settle();
  second.resolve(activeHostsPage()); await settle(); first.reject(new h.ApiError('Retired active host error', 503)); await settle();
  members.resolve(directoryPage()); home.resolve({ hosts: [{ ...directoryHost, id: 'legacy-home-host' }], stage: [], page: 1 }); await settle();
  assert.deepEqual(h.find('data.activeHosts').map(event => event.data.q), ['new']);
  assert.equal(h.find('data.activeHosts').at(-1).data.hosts[0].id, directoryHost.id);
  assert.equal(h.find('data.users').at(-1).data.users[0].id, directoryMember.id);
  assert.equal(h.find('data.home').at(-1).data.hosts[0].id, 'legacy-home-host');
  assert.equal(h.find('operation.error').filter(event => event.data.action === 'hosts.active.load').length, 0, 'A retired error must not replace the current host results');
  const resources = h.find('data.loading').filter(event => event.data.q).map(event => event.data.resource);
  for (const resource of ['activeHosts', 'users', 'home']) assert.ok(resources.includes(resource), resource + ' has independent request state');
  h.overrides.activeHosts = () => { throw new h.ApiError('Active hosts temporarily unavailable', 503); };
  h.bridge.handle({ type: 'hosts.active.load', data: { q: '  failure  ', page: 3 } }); await settle();
  const loading = h.find('data.loading').filter(event => event.data.resource === 'activeHosts').at(-1).data;
  assert.equal(loading.q, 'failure'); assert.equal(loading.page, 3); assert.equal(loading.loading, false); assert.match(loading.error, /temporarily unavailable/);
  const failure = h.find('operation.error').filter(event => event.data.action === 'hosts.active.load').at(-1).data;
  assert.equal(failure.q, 'failure'); assert.equal(failure.page, 3);
  h.bridge.close();
});

test('active host directory retires approval checks, results and errors when its owner or authority changes', async () => {
  for (const change of ['account', 'logout', 'document', 'revocation']) for (const stage of ['approval', 'result']) for (const outcome of ['success', 'failure']) {
    const h = harness(), pending = deferred(); h.overrides.me = () => approvedAccount();
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    if (stage === 'approval') h.overrides.me = () => pending.promise;
    h.overrides.activeHosts = () => pending.promise;
    h.bridge.handle({ type: 'hosts.active.load', data: { q: 'private', page: 1 } }); await settle();
    if (change === 'account') { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('next')); }
    else if (change === 'logout') { h.bridge.handle({ type: 'auth.logout', data: {} }); await settle(); }
    else if (change === 'document') h.bridge.documentLoading();
    else {
      h.overrides.me = () => ({ ...approvedAccount(), user: { ...approvedAccount().user, role: 'sender', serverRole: 'host', hostStatus: 'suspended', isVerifiedHost: false }, verification: 'rejected' });
      h.live[0].onEvent({ type: 'verification.status', data: { status: 'rejected', hostStatus: 'suspended' } }); await settle();
    }
    if (outcome === 'failure') pending.reject(new h.ApiError('Retired active host error', 503));
    else pending.resolve(stage === 'approval' ? approvedAccount() : activeHostsPage());
    await settle();
    const context = `${change}/${stage}/${outcome}`;
    assert.equal(h.find('data.activeHosts').length, 0, context);
    assert.equal(h.find('operation.error').filter(event => event.data.action === 'hosts.active.load').length, 0, context + ' cannot surface a stale failure');
    assert.equal(h.find('data.loading').filter(event => event.data.resource === 'activeHosts' && event.data.error).length, 0, context + ' cannot publish a retired loading error');
    assert.equal(h.count('activeHosts'), stage === 'approval' ? 0 : 1, context);
    h.bridge.close();
  }
});

test('member directory messages bound search and page and reject client authority fields', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  const message = { type: 'users.load', data: { q: '', page: 1 } };
  assert.ok(parse(message));
  assert.ok(parse({ type: 'users.load', data: { q: 'x'.repeat(100), page: 10000 } }));
  for (const data of [{}, { q: 1 }, { q: null }, { q: 'x'.repeat(101) }, { q: '', page: 0 }, { q: '', page: 1.5 }, { q: '', page: 10001 }, { q: '', page: '2' },
    { q: '', role: 'host' }, { q: '', audience: 'members' }, { q: '', userId: 'another-host' }, { q: '', limit: 100 }]) {
    const invalid = { type: 'users.load', data };
    assert.equal(parse(invalid), null, JSON.stringify(data)); h.bridge.handle(invalid);
  }
  await settle(); assert.equal(h.count('memberUsers'), 0); assert.equal(h.count('me'), 0);
  h.bridge.close();
});

test('member directory requires approved host authority and preserves member identities for chat and calls', async () => {
  for (const state of ['member', 'pending', 'suspended', 'approved']) {
    const h = harness();
    h.overrides.me = () => state === 'member' ? { ...account(), requiresOnboarding: false } : {
      ...approvedAccount(), user: { ...approvedAccount().user, serverRole: 'host', role: state === 'approved' ? 'host' : 'sender', hostStatus: state,
        isVerifiedHost: state === 'approved' }, verification: state === 'approved' ? 'verified' : 'rejected',
    };
    h.overrides.memberUsers = () => directoryPage();
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.bridge.handle({ type: 'users.load', data: { q: '  Directory member  ', page: 1 } }); await settle();
    if (state === 'approved') {
      assert.equal(h.count('memberUsers'), 1);
      assert.deepEqual(plain(h.calls.find(call => call.name === 'memberUsers').args), ['Directory member', 1]);
      assert.deepEqual(plain(h.find('data.users').at(-1).data), { ...directoryPage(), q: 'Directory member' });
      assert.equal(h.find('data.users').at(-1).data.users[0].serverRole, 'user', 'Directory members must never acquire host identity');
      h.overrides.sendMessage = () => ({ id: 'member-chat', text: 'Hello' });
      h.bridge.handle({ type: 'chat.open', data: { with: directoryMember.id } }); await settle();
      h.bridge.handle({ type: 'chat.send', data: { to: directoryMember.id, text: 'Hello' } }); await settle();
      assert.equal(h.count('thread'), 1); assert.equal(h.count('sendMessage'), 1, 'A discovered stranger can open an authorized conversation');
      h.overrides.startCall = () => ({ callId: 'member-directory-call' });
      h.bridge.handle({ type: 'call.start', data: { to: directoryMember.id, voice: true } }); await settle();
      assert.deepEqual(plain(h.calls.find(call => call.name === 'startCall').args), [directoryMember.id, true]);
      assert.equal(h.find('call.created').at(-1).data.to, directoryMember.id);
      assert.equal(h.count('publicProfile'), 0, 'Chat and call actions do not require a follow or separate profile preload');
    } else {
      assert.equal(h.count('memberUsers'), 0, state + ' cannot enumerate members');
      assert.equal(h.find('data.users').length, 0);
      assert.equal(h.find('operation.error').at(-1).data.action, 'users.load');
    }
    h.bridge.close();
  }
});

test('member directory isolates the newest query and reports only its correlated error', async () => {
  const h = harness(), first = deferred(), second = deferred(); h.overrides.me = () => approvedAccount();
  h.overrides.memberUsers = q => q === 'old' ? first.promise : second.promise;
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.bridge.handle({ type: 'users.load', data: { q: 'old', page: 2 } }); await settle();
  h.bridge.handle({ type: 'users.load', data: { q: 'new', page: 1 } }); await settle();
  second.resolve(directoryPage()); await settle(); first.reject(new h.ApiError('Retired directory error', 503)); await settle();
  assert.deepEqual(h.find('data.users').map(event => event.data.q), ['new']);
  assert.equal(h.find('operation.error').filter(event => event.data.action === 'users.load').length, 0, 'An old error must not finish or replace the new search');
  h.overrides.memberUsers = () => { throw new h.ApiError('Directory is temporarily unavailable', 503); };
  h.bridge.handle({ type: 'users.load', data: { q: 'failure', page: 3 } }); await settle();
  const loading = h.find('data.loading').filter(event => event.data.resource === 'users').at(-1).data;
  assert.equal(loading.q, 'failure'); assert.equal(loading.page, 3); assert.equal(loading.loading, false); assert.match(loading.error, /temporarily unavailable/);
  const failure = h.find('operation.error').filter(event => event.data.action === 'users.load').at(-1).data;
  assert.equal(failure.q, 'failure'); assert.equal(failure.page, 3);
  h.bridge.close();
});

test('member directory retires approval checks, results and failures after account, document or authority changes', async () => {
  for (const change of ['account', 'document', 'revocation']) for (const stage of ['approval', 'result']) for (const outcome of ['success', 'failure']) {
    const h = harness(), pending = deferred(); h.overrides.me = () => approvedAccount();
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    if (stage === 'approval') {
      h.live[0].onEvent({ type: 'realtime.status', data: { connected: false } });
      h.overrides.me = () => pending.promise;
    }
    h.overrides.memberUsers = () => pending.promise;
    h.bridge.handle({ type: 'users.load', data: { q: 'private', page: 1 } }); await settle();
    if (change === 'account') { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('next')); }
    else if (change === 'document') h.bridge.documentLoading();
    else {
      h.overrides.me = () => ({ ...approvedAccount(), user: { ...approvedAccount().user, role: 'sender', serverRole: 'host', hostStatus: 'suspended', isVerifiedHost: false }, verification: 'rejected' });
      h.live[0].onEvent({ type: 'verification.status', data: { status: 'rejected', hostStatus: 'suspended' } }); await settle();
    }
    if (outcome === 'failure') pending.reject(new h.ApiError('Retired directory error', 503));
    else pending.resolve(stage === 'approval' ? approvedAccount() : directoryPage());
    await settle();
    assert.equal(h.find('data.users').length, 0, `${change}/${stage}/${outcome}`);
    assert.equal(h.find('operation.error').filter(event => event.data.action === 'users.load').length, 0, `${change}/${stage}/${outcome} cannot surface a stale failure`);
    assert.equal(h.find('data.loading').filter(event => event.data.resource === 'users' && event.data.error).length, 0, `${change}/${stage}/${outcome} cannot publish a retired loading error`);
    assert.equal(h.count('memberUsers'), stage === 'approval' ? 0 : 1);
    h.bridge.close();
  }
});

const officialFixture = () => {
  const identity={id:'bingo-live-official',name:'BinzoLive',official:true,verified:true,canSend:false};
  const message={id:'announcement:507f1f77bcf86cd799439041',kind:'announcement',senderType:'official',body:'An official rule update',createdAt:'2026-11-02T10:00:00Z',read:false};
  return {data:{...identity,messages:[message],total:1,hasMore:false,before:null,unreadCount:1},summary:{...identity,unread:1,lastMessage:message},message};
};
async function officialHarness(){
  const h=harness(),fixture=officialFixture(),self='507f1f77bcf86cd799439031';
  h.overrides.me=()=>({...account(self),requiresOnboarding:false});
  h.overrides.officialChat=()=>fixture.data;h.overrides.readOfficialChat=()=>({read:true,official:{...fixture.summary,unread:0}});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();return{h,fixture,self};
}
test('official native actions use dedicated read-only routes and never acquire person-chat authority',async()=>{
  const {h,fixture}=await officialHarness();
  try{
    h.bridge.handle({type:'official.activity',data:{active:true}});h.bridge.handle({type:'official.load',data:{requestId:81}});await settle();
    assert.equal(h.find('data.official').at(-1).data.requestId,81);assert.equal(h.find('data.official').at(-1).data.verified,true);
    h.bridge.handle({type:'official.send',data:{body:'forged write',clientMessageId:'official-native-01',requestId:82}});await settle();
    h.bridge.handle({type:'official.read',data:{ids:[fixture.message.id],requestId:84}});await settle();assert.equal(h.find('official.saved').at(-1).data.requestId,84);
    assert.equal(h.count('sendOfficialMessage'),0);assert.equal(h.find('official.sent').length,0);assert.equal(h.count('thread'),0);assert.equal(h.count('sendMessage'),0);assert.equal(h.count('startCall'),0);assert.equal(h.count('acceptCall'),0);assert.equal(h.count('sendGift'),0,'Team Chat never acquires write, person-chat or spending authority');
  }finally{h.bridge.close();}
});
test('pending hosts fetch the negotiated Team Chat summary without receiving person chats',async()=>{
  const h=harness(),fixture=officialFixture(),self='507f1f77bcf86cd799439031';
  h.overrides.me=()=>({...account(self),user:{...account(self).user,role:'host',serverRole:'host',hostStatus:'pending'},requiresOnboarding:false});
  h.overrides.chats=page=>({chats:[{user:{id:'507f1f77bcf86cd799439099'},unread:4}],official:fixture.summary,total:1,page,limit:20,unreadCount:4,unreadConversations:1});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  try{
    assert.ok(h.count('chats')>0,'pending hosts call the negotiated chats endpoint');
    const data=h.find('data.chats').at(-1).data;
    assert.deepEqual(plain(data.chats),[],'person chats stay hidden without host approval');assert.equal(data.total,0);assert.equal(data.unreadCount,0);assert.equal(data.unreadConversations,0);
    assert.equal(data.official.id,'bingo-live-official');assert.equal(data.official.lastMessage.kind,'announcement');
  }finally{h.bridge.close();}
});
test('official chat-list summaries retire late responses across same-account role changes',async()=>{
  const h=harness(),fixture=officialFixture(),self='507f1f77bcf86cd799439031';
  h.overrides.me=()=>({...account(self),user:{...account(self).user,serverRole:'user'},requiresOnboarding:false});
  h.overrides.chats=()=>({chats:[],official:fixture.summary,total:0,page:1,limit:20,unreadCount:0,unreadConversations:0});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  const old=deferred(),fresh=deferred(),before=h.find('data.chats').length;
  let reads=0;h.overrides.chats=()=>++reads===1?old.promise:fresh.promise;
  try{
    h.bridge.handle({type:'chats.reload',data:{page:1}});await settle();
    h.overrides.me=()=>({...account(self),user:{...account(self).user,role:'host',serverRole:'host',hostStatus:'pending'},requiresOnboarding:false});
    h.live.at(-1).onEvent({type:'account.updated',data:{}});await settle();
    assert.equal(reads,2,'the new server role starts an authoritative chat-list read');
    const hostMessage={...fixture.message,id:'announcement:507f1f77bcf86cd799439043',body:'Host-only Team Chat rule'};
    fresh.resolve({chats:[{user:{id:'507f1f77bcf86cd799439099'},unread:2}],official:{...fixture.summary,lastMessage:hostMessage},total:1,page:1,limit:20,unreadCount:2,unreadConversations:1});await settle();
    old.resolve({chats:[],official:{...fixture.summary,lastMessage:{...fixture.message,body:'Sender-only Team Chat update'}},total:0,page:1,limit:20,unreadCount:0,unreadConversations:0});await settle();
    const delivered=h.find('data.chats').slice(before);
    assert.equal(delivered.length,1,'the response begun under the previous role is retired');
    assert.equal(delivered[0].data.official.lastMessage.body,'Host-only Team Chat rule');
    assert.deepEqual(plain(delivered[0].data.chats),[],'pending-host person rows remain hidden after the role refresh');
  }finally{h.bridge.close();}
});
test('official live invalidation, reconnect and foreground revalidate the active announcement channel',async()=>{
  const {h}=await officialHarness();try{
    h.bridge.handle({type:'official.activity',data:{active:true}});const initial=h.count('officialChat');
    h.live.at(-1).onEvent({type:'support.updated',data:{ticketId:'507f1f77bcf86cd799439042'}});await settle();assert.equal(h.count('officialChat'),initial,'private support invalidation does not refresh Team Chat');assert.ok(h.find('notifications.changed').length>0);
    h.live.at(-1).onEvent({type:'official.changed',data:{}});await settle();assert.equal(h.count('officialChat'),initial+1);assert.equal(h.find('data.official').at(-1).data.background,true);
    h.live.at(-1).onEvent({type:'realtime.status',data:{connected:true}});await settle();assert.equal(h.count('officialChat'),initial+2);
    h.activities.forEach(listener=>listener('background'));await settle();const reads=h.count('officialChat');h.live.at(-1).onEvent({type:'official.changed',data:{}});await settle();assert.equal(h.count('officialChat'),reads);
    h.activities.forEach(listener=>listener('active'));await settle();assert.equal(h.count('officialChat'),reads+1);
    h.bridge.handle({type:'official.activity',data:{active:false}});const closed=h.count('officialChat');h.live.at(-1).onEvent({type:'official.changed',data:{}});await settle();assert.equal(h.count('officialChat'),closed);
  }finally{h.bridge.close();}
});
test('official late content is retired with native account or document changes',async()=>{
  for(const change of ['account','document']){
    const {h,fixture}=await officialHarness(),pending=deferred();try{
      h.overrides.officialChat=()=>pending.promise;
      h.bridge.handle({type:'official.load',data:{requestId:91}});await settle();
      if(change==='account')await h.session.setSessionTokens(tokenPair('bob'));else h.bridge.documentLoading();
      pending.resolve(fixture.data);await settle();
      assert.equal(h.find('data.official').length,0);assert.equal(h.find('official.error').length,0);
    }finally{h.bridge.close();}
  }
});
test('official and support push hints stay on separate verified surfaces',async()=>{
  const {h,self}=await officialHarness();try{
    h.push.open({targetType:'support',targetId:'507f1f77bcf86cd799439042',recipientId:'507f1f77bcf86cd799439099'});await settle();assert.equal(h.find('official.open').length,0);
    h.push.open({targetType:'support',targetId:'507f1f77bcf86cd799439042',recipientId:self});await settle();assert.equal(h.find('push.opened').at(-1).data.targetType,'support');
    h.push.open({targetType:'inbox',targetId:'507f1f77bcf86cd799439042',recipientId:self});await settle();assert.equal(h.find('push.opened').at(-1).data.targetType,'inbox');
    h.push.open({targetType:'official',targetId:'507f1f77bcf86cd799439042',recipientId:self});await settle();
    assert.equal(h.find('official.open').length,1);assert.equal(h.count('publicProfile'),0);assert.equal(h.count('supportTicket'),0);assert.equal(h.count('notificationCall'),0);assert.equal(h.count('acceptCall'),0);
  }finally{h.bridge.close();}
});

test('Facebetter auth validates requests and returns only the correlated license token', async () => {
  const h = harness(), licenseToken = '{"token":"signed-facebetter-license"}';
  for (const data of [{}, { requestId: 0 }, { requestId: -1 }, { requestId: 1.5 }, { requestId: '1' }, { requestId: 1, appKey: 'forged' },
    ...['', '   ', 'x'.repeat(1025), 'browser\r\nInjected: true', 'browser\u0000', 'browser\u007f', 'browser\u0085', 123, null].map(userAgent => ({ requestId: 1, userAgent }))]) {
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'beauty.auth', data })), null);
    h.bridge.handle({ type: 'beauty.auth', data });
  }
  assert.equal(h.count('beautyAuth'), 0);
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.overrides.beautyAuth = () => ({ licenseToken });
  h.bridge.handle({ type: 'beauty.auth', data: { requestId: 17 } }); await settle();
  assert.equal(h.count('beautyAuth'), 1);
  assert.equal(h.calls.find(call => call.name === 'beautyAuth').args[0], undefined, 'Legacy requests leave the optional user agent undefined');
  assert.deepEqual(plain(h.find('beauty.auth').at(-1).data), { requestId: 17, licenseToken });
  const userAgent = 'Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36';
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'beauty.auth', data: { requestId: 19, userAgent } })));
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'beauty.auth', data: { requestId: 20, userAgent: 'x'.repeat(1024) } })), 'User agents at the documented size limit remain valid');
  h.bridge.handle({ type: 'beauty.auth', data: { requestId: 19, userAgent } }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'beautyAuth').at(-1).args), [userAgent], 'Forward the WebView user agent without substituting the native HTTP user agent');
  assert.deepEqual(plain(h.find('beauty.auth').at(-1).data), { requestId: 19, licenseToken });
  h.overrides.beautyAuth = () => { throw new h.ApiError('Beauty effects are unavailable.', 503); };
  h.bridge.handle({ type: 'beauty.auth', data: { requestId: 18 } }); await settle();
  assert.deepEqual(plain(h.find('operation.error').at(-1).data), { action: 'beauty.auth', requestId: 18, message: 'Beauty effects are unavailable.', status: 503 });
  h.bridge.close();
});

test('Facebetter auth requires an account and discards late licenses and errors after account or document changes', async () => {
  const signedOut = harness();
  signedOut.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  signedOut.bridge.handle({ type: 'beauty.auth', data: { requestId: 1 } }); await settle();
  assert.equal(signedOut.count('beautyAuth'), 0);
  assert.equal(signedOut.find('operation.error').at(-1).data.requestId, 1);
  signedOut.bridge.close();
  for (const change of ['session', 'document']) for (const fail of [false, true]) {
    const h = harness(), pending = deferred();
    await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
    h.overrides.beautyAuth = () => pending.promise;
    h.bridge.handle({ type: 'beauty.auth', data: { requestId: 21 } }); await settle();
    if (change === 'session') await h.session.setSessionTokens(tokenPair('bob'));
    else { h.bridge.documentLoading(); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle(); }
    if (fail) pending.reject(new h.ApiError('Old beauty error', 503));
    else pending.resolve({ licenseToken: 'old-private-license' });
    await settle();
    assert.equal(h.find('beauty.auth').length, 0);
    assert.equal(h.find('operation.error').filter(event => event.data.action === 'beauty.auth').length, 0);
    h.bridge.close();
  }
});

test('support routes remain available to members and pending hosts and live invalidation refreshes only their active view', async () => {
  const h=harness(),self='507f1f77bcf86cd799439031',ticketId='507f1f77bcf86cd799439032',messageId='507f1f77bcf86cd799439033';
  const ticket={id:ticketId,subject:'Need support',status:'open',unreadUser:1,updatedAt:'2026-10-31T10:00:00Z'};
  const message={id:messageId,ticketId,body:'Team reply',senderType:'staff',createdAt:'2026-10-31T10:00:00Z'};
  h.overrides.me=()=>({...account(self),user:{...account(self).user,role:'host',serverRole:'host',hostStatus:'pending'},requiresOnboarding:false});
  h.overrides.supportTickets=()=>({tickets:[ticket],page:1,limit:20,total:1,unreadCount:1});
  h.overrides.supportTicket=()=>({ticket,messages:[message],total:1,hasMore:false,before:messageId});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.bridge.handle({type:'support.activity',data:{active:true,ticketId}});h.bridge.handle({type:'support.open',data:{ticketId,requestId:1}});await settle();
  assert.equal(h.find('data.supportTicket').at(-1).data.ticket.id,ticketId,'Support does not require creator approval or spend coins');
  const before=h.count('supportTicket');h.live.at(-1).onEvent({type:'support.updated',data:{ticketId}});await settle();assert.equal(h.count('supportTicket'),before+1);
  assert.equal(h.find('data.supportTicket').at(-1).data.background,true);
  h.bridge.handle({type:'support.activity',data:{active:false}});await settle();const reads=h.count('supportTicket');
  h.live.at(-1).onEvent({type:'support.updated',data:{ticketId}});await settle();assert.equal(h.count('supportTicket'),reads,'Other screens do not poll private support content');h.bridge.close();
});

test('support content and acknowledgments are discarded after logout and document replacement', async () => {
  const h=harness(),self='507f1f77bcf86cd799439031',ticketId='507f1f77bcf86cd799439032',pending=deferred();
  h.overrides.me=()=>({...account(self),requiresOnboarding:false});h.overrides.supportTickets=()=>({tickets:[],page:1,limit:20,total:0,unreadCount:0});
  h.overrides.supportTicket=()=>pending.promise;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.bridge.handle({type:'support.activity',data:{active:true,ticketId}});h.bridge.handle({type:'support.open',data:{ticketId,requestId:1}});await settle();
  h.bridge.handle({type:'auth.logout',data:{}});await settle();pending.resolve({ticket:{id:ticketId},messages:[],hasMore:false});await settle();
  assert.equal(h.find('data.supportTicket').length,0);h.bridge.documentLoading();h.bridge.close();
});

test('conversation activity serializes old close/new open, renews and releases in background without interrupting chat', async () => {
  const h=harness(),first=deferred();
  h.overrides.me=()=>({...account(),requiresOnboarding:false});
  let attempts=0;h.overrides.setChatActivity=()=>++attempts===1?first.promise:undefined;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'chat.activity',data:{with:'peer-a',active:true,userId:'forged'}})),null);
  h.bridge.handle({type:'chat.activity',data:{with:'peer-a',active:true}});await settle();
  h.bridge.handle({type:'chat.activity',data:{with:'peer-a',active:false}});
  h.bridge.handle({type:'chat.activity',data:{with:'peer-b',active:true}});
  first.resolve();await settle();
  const requests=()=>plain(h.calls.filter(call=>call.name==='setChatActivity').map(call=>call.args));
  assert.deepEqual(requests(),[['peer-a',true],['peer-a',false],['peer-b',true]],'The old close completes before the new peer lease opens');
  h.bridge.handle({type:'chat.activity',data:{with:'peer-b',active:true}});await settle();
  for(const listener of [...h.activities])listener('background');await settle();
  assert.deepEqual(requests().at(-1),['peer-b',false]);
  for(const listener of [...h.activities])listener('active');await settle();
  assert.deepEqual(requests().at(-1),['peer-b',true]);
  h.bridge.documentLoading();await settle();assert.deepEqual(requests().at(-1),['peer-b',false]);
  h.overrides.setChatActivity=()=>{throw new h.ApiError('Network offline',503)};
  h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.bridge.handle({type:'chat.activity',data:{with:'peer-b',active:true}});await settle();
  assert.equal(h.find('operation.error').length,0,'Best-effort engagement failures do not interrupt manual conversations');h.bridge.close();
});

test('visible conversation notification context follows local ownership before network leases and clears on lifecycle changes', async () => {
  const h = harness(), pending = deferred(), peer = '507f1f77bcf86cd799439012', other = '507f1f77bcf86cd799439013';
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.overrides.setChatActivity = () => pending.promise;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'ready', data: { demo: false } });await settle();
  const target = id => ({ targetType: 'thread', targetId: id, recipientId: 'alice' });
  h.bridge.handle({ type: 'chat.activity', data: { with: peer, active: true } });await settle();
  assert.equal(h.push.visible(target(peer)), true);assert.equal(h.push.visible(target(other)), false);
  assert.deepEqual(h.push.conversations.at(-1), { owner: 'alice', peer });
  h.bridge.handle({ type: 'chat.activity', data: { with: other, active: true } });
  h.bridge.handle({ type: 'chat.activity', data: { with: peer, active: false } });await settle();
  assert.equal(h.push.visible(target(peer)), false);assert.equal(h.push.visible(target(other)), true, 'A late close for the old peer cannot clear the newly opened conversation');
  h.bridge.handle({ type: 'chat.open', data: { with: peer, background: true } });await settle();
  assert.equal(h.push.visible(target(other)), true, 'Background reconciliation never takes visible screen ownership');
  for (const listener of [...h.activities]) listener('background');await settle();
  assert.equal(h.push.visible(target(other)), false);assert.deepEqual(h.push.conversations.at(-1), { owner: null, peer: null });
  for (const listener of [...h.activities]) listener('active');await settle();
  assert.equal(h.push.visible(target(other)), true);
  h.bridge.documentLoading();await settle();pending.resolve();await settle();
  assert.equal(h.push.visible(target(other)), false);assert.deepEqual(h.push.conversations.at(-1), { owner: null, peer: null }, 'Late network completion cannot resurrect retired document visibility');
  h.bridge.close();
});

test('pending native account setup cannot restore conversation suppression after logout', async () => {
  const h = harness(), native = deferred();h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.overrides.syncPushAccount = () => native.promise;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'ready', data: { demo: false } });await settle();
  h.bridge.handle({ type: 'chat.activity', data: { with: 'peer-a', active: true } });await settle();
  h.bridge.handle({ type: 'chat.activity', data: { with: 'peer-b', active: true } });await settle();
  h.bridge.handle({ type: 'auth.logout', data: {} });await settle();native.resolve();await settle();
  assert.ok(h.push.conversations.every(entry => entry.peer === null), 'Queued native ownership work never publishes a retired peer');
  assert.equal(h.push.visible({ targetType: 'thread', targetId: 'peer-b', recipientId: 'alice' }), false);
  h.bridge.close();
});

test('explicit visible-message reads validate IDs, coalesce in-flight duplicates and ignore retired conversation completions', async () => {
  const h = harness(), first = deferred(), peer = 'peer-a', other = 'peer-b', one = '507f1f77bcf86cd799439031', two = '507f1f77bcf86cd799439032';
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  let requests = 0;const readAt = '2026-11-30T10:00:00.000Z';
  h.overrides.readChatMessages = (_peer, ids) => ++requests === 1 ? first.promise : { updated: 0, readAt, messageIds: ids };
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'ready', data: { demo: false } });await settle();
  for (const data of [{ with: peer, messageIds: [] }, { with: peer, messageIds: ['bad'] }, { with: peer, messageIds: [one, one] }, { with: peer, messageIds: Array(101).fill(one) }, { with: peer, messageIds: [one], userId: 'forged' }]) {
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'chat.read', data })), null);
    h.bridge.handle({ type: 'chat.read', data });
  }
  h.bridge.handle({ type: 'chat.read', data: { with: peer, messageIds: [one] } });await settle();
  assert.equal(h.count('readChatMessages'), 0, 'No visible conversation means no read acknowledgment');
  h.bridge.handle({ type: 'chat.activity', data: { with: peer, active: true } });await settle();
  h.bridge.handle({ type: 'chat.read', data: { with: other, messageIds: [one] } });
  h.bridge.handle({ type: 'chat.read', data: { with: peer, messageIds: [one] } });
  h.bridge.handle({ type: 'chat.read', data: { with: peer, messageIds: [one, two] } });await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'readChatMessages').map(call => call.args)), [[peer, [one]]]);
  first.resolve({ updated: 1, readAt, messageIds: [one] });await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'readChatMessages').map(call => call.args)), [[peer, [one]], [peer, [two]]], 'A duplicate in-flight ID is not re-sent, while the next visible ID follows');
  assert.deepEqual(plain(h.find('chat.readSaved').map(event => event.data.messageIds)), [[one], [two]]);
  const stale = deferred();h.overrides.readChatMessages = () => stale.promise;
  h.bridge.handle({ type: 'chat.read', data: { with: peer, messageIds: [one] } });await settle();
  h.bridge.handle({ type: 'chat.activity', data: { with: other, active: true } });await settle();
  stale.resolve({ updated: 0, readAt, messageIds: [one] });await settle();
  assert.equal(h.find('chat.readSaved').length, 2, 'An old peer response never updates a new conversation');
  for (const listener of [...h.activities]) listener('background');
  h.bridge.handle({ type: 'chat.read', data: { with: other, messageIds: [two] } });await settle();assert.equal(h.count('readChatMessages'), 3);
  for (const listener of [...h.activities]) listener('active');
  h.overrides.readChatMessages = () => { throw new h.ApiError('Read status unavailable', 503); };
  h.bridge.handle({ type: 'chat.read', data: { with: other, messageIds: [two] } });await settle();
  assert.deepEqual(plain(h.find('operation.error').at(-1).data), { action: 'chat.read', to: other, messageIds: [two], message: 'Read status unavailable' });
  h.bridge.documentLoading();h.bridge.handle({ type: 'chat.read', data: { with: other, messageIds: [two] } });await settle();assert.equal(h.count('readChatMessages'), 4);
  h.bridge.close();
});

test('visible-message completions and queued follow-ups retire with the authenticated session', async () => {
  const h = harness(), pending = deferred(), one = '507f1f77bcf86cd799439031', two = '507f1f77bcf86cd799439032';
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });h.overrides.readChatMessages = () => pending.promise;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'ready', data: { demo: false } });await settle();
  h.bridge.handle({ type: 'chat.activity', data: { with: 'peer-a', active: true } });
  h.bridge.handle({ type: 'chat.read', data: { with: 'peer-a', messageIds: [one] } });
  h.bridge.handle({ type: 'chat.read', data: { with: 'peer-a', messageIds: [two] } });await settle();
  h.bridge.handle({ type: 'auth.logout', data: {} });await settle();
  pending.resolve({ updated: 1, readAt: '2026-11-30T10:00:00.000Z', messageIds: [one] });await settle();
  assert.equal(h.find('chat.readSaved').length, 0);assert.equal(h.count('readChatMessages'), 1, 'A queued read never runs under a replacement token');
  h.bridge.close();
});

test('typing stops in order on background and document retirement and cannot start for an unseen peer', async () => {
  const h = harness(), pending = deferred();h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'ready', data: { demo: false } });await settle();
  h.bridge.handle({ type: 'chat.typing', data: { to: 'peer-a', typing: true } });await settle();assert.equal(h.count('setChatTyping'), 0);
  h.bridge.handle({ type: 'chat.activity', data: { with: 'peer-a', active: true } });await settle();
  let attempts = 0;h.overrides.setChatTyping = () => ++attempts === 1 ? pending.promise : undefined;
  h.bridge.handle({ type: 'chat.typing', data: { to: 'peer-a', typing: true } });await settle();
  for (const listener of [...h.activities]) listener('background');
  h.bridge.handle({ type: 'chat.typing', data: { to: 'peer-a', typing: true } });await settle();
  pending.resolve();await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'setChatTyping').map(call => call.args)), [['peer-a', true], ['peer-a', false]]);
  for (const listener of [...h.activities]) listener('active');
  const retiring = deferred();h.overrides.setChatTyping = (_peer, typing) => typing ? retiring.promise : undefined;
  h.bridge.handle({ type: 'chat.typing', data: { to: 'peer-a', typing: true } });await settle();
  h.bridge.documentLoading();retiring.resolve();await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'setChatTyping').at(-1).args), ['peer-a', false], 'A queued stop survives document replacement in the same account session');
  h.bridge.close();
});

test('typing messages validate an identity-free contract and failures stay best-effort', async () => {
  const h=harness(),parse=message=>h.webMessages.parseWebMessage(JSON.stringify(message));
  const started={type:'chat.typing',data:{to:'peer-a',typing:true}},stopped={type:'chat.typing',data:{to:'peer-a',typing:false}};
  assert.deepEqual(plain(parse(started)),started);assert.deepEqual(plain(parse(stopped)),stopped);
  for(const data of [
    {},
    {to:'',typing:true},
    {to:'peer/a',typing:true},
    {to:'bingo-live-official',typing:true},
    {to:'peer-a',typing:1},
    {with:'peer-a',typing:true},
    {to:'peer-a',typing:true,userId:'forged'},
    {to:'peer-a',typing:true,expiresAt:'2026-11-21T10:00:00.000Z'},
  ]){
    const message={type:'chat.typing',data};assert.equal(parse(message),null,JSON.stringify(data));h.bridge.handle(message);
  }
  assert.equal(h.count('setChatTyping'),0,'Rejected WebMessages never reach the API');
  const pending=deferred();let attempts=0;
  h.overrides.me=()=>({...account(),requiresOnboarding:false});
  h.overrides.setChatTyping=()=>++attempts===1?pending.promise:undefined;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.bridge.handle({type:'chat.activity',data:{with:'peer-a',active:true}});await settle();
  h.bridge.handle(started);h.bridge.handle(stopped);await settle();
  assert.deepEqual(plain(h.calls.filter(call=>call.name==='setChatTyping').map(call=>call.args)),[['peer-a',true]],'A stop cannot overtake a pending typing start');
  assert.equal(h.find('chat.typing').length,0,'The bridge does not fabricate a typing acknowledgment');
  pending.resolve();await settle();
  assert.deepEqual(plain(h.calls.filter(call=>call.name==='setChatTyping').map(call=>call.args)),[['peer-a',true],['peer-a',false]],'Typing transitions keep their server arrival order');
  h.overrides.setChatTyping=()=>{throw new h.ApiError('Typing presence unavailable',503)};
  h.bridge.handle(started);await settle();
  assert.equal(h.count('setChatTyping'),3);
  assert.equal(h.find('operation.error').filter(event=>event.data.action==='chat.typing').length,0,'Typing presence failures never interrupt the conversation');
  h.bridge.close();
});

test('chat acknowledgments preserve client identity and committed server ordering while background reads stay unobtrusive', async () => {
  const h=harness();h.overrides.me=()=>({...account(),requiresOnboarding:false});
  const delivered={id:'server-message',text:'Delivered text',createdAt:'2026-10-30T10:00:00Z',sequence:8};
  h.overrides.sendMessage=()=>delivered;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  const knownIds=['507f1f77bcf86cd799439099'];
  h.bridge.handle({type:'chat.open',data:{with:'host',background:true,knownIds}});await settle();
  assert.deepEqual(plain(h.calls.filter(call=>call.name==='thread').at(-1).args),['host',knownIds]);
  assert.equal(h.find('data.loading').filter(event=>event.data.resource==='thread')[0].data.background,true);
  h.bridge.handle({type:'chat.send',data:{to:'host',text:'Original text',clientId:'text-attempt-1'}});await settle();
  assert.deepEqual(plain(h.find('chat.sent').at(-1).data),{to:'host',sent:'Original text',text:'Delivered text',id:'server-message',inCall:false,reply:null,clientId:'text-attempt-1',createdAt:delivered.createdAt,sequence:8});
  assert.equal(h.calls.filter(call=>call.name==='sendMessage').at(-1).args[4],'text-attempt-1');
  h.overrides.thread=()=>{throw new h.ApiError('History unavailable',503)};
  h.bridge.handle({type:'chat.open',data:{with:'host',background:true}});await settle();
  assert.equal(h.find('operation.error').length,0,'A failed background reconciliation retains visible messages and the active draft');h.bridge.close();
});

test('agency messages validate payloads and publish authoritative Host access before activation success', async () => {
  const h = harness();
  let activated = false;
  h.overrides.me = () => activated ? approvedAccount() : ({ ...account(), requiresOnboarding: false });
  const status = { agency: { id: 'agency-1', name: 'Dream Star', recruitmentCode: 'BINZO7K9Q2M', status: 'ACTIVE' }, joiningCode: 'BINZO7K9Q2M8X4R', codeType: 'host-invite', canJoin: true, hostStatus: 'none', isVerifiedHost: false, eligible: true, requirements: [], nextStep: 'application' };
  const activeStatus = { ...status, hostStatus: 'approved', isVerifiedHost: true, nextStep: 'active' };
  h.overrides.hostAgency = () => status; h.overrides.verifyAgencyCode = () => status;
  h.overrides.joinAgency = () => { activated = true; return activeStatus; };
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  for (const [action, result] of [['load', 'loaded'], ['verify', 'verified']]) {
    const data = { requestId: 9, ...(action === 'load' ? {} : { agencyCode: 'BINZO7K9Q2M8X4R' }) };
    assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: `agency.${action}`, data })));
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: `agency.${action}`, data: { ...data, userId: 'someone-else' } })), null);
    await h.bridge.handle({ type: `agency.${action}`, data }); await settle();
    assert.deepEqual(plain(h.find(`agency.${result}`).at(-1).data), { ...status, requestId: 9 });
  }
  assert.equal(h.find('host.access').some(event => event.data.approved), false, 'Previewing a valid code cannot grant Host access');
  const beforeJoin = h.posts.length;
  const joinData = { requestId: 9, agencyCode: 'BINZO7K9Q2M8X4R' };
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'agency.join', data: joinData })));
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'agency.join', data: { ...joinData, userId: 'someone-else' } })), null);
  await h.bridge.handle({ type: 'agency.join', data: joinData }); await settle();
  assert.deepEqual(plain(h.find('agency.joined').at(-1).data), { ...activeStatus, requestId: 9 });
  const activationPosts = h.posts.slice(beforeJoin);
  const accessIndex = activationPosts.findIndex(event => event.type === 'host.access' && event.data.approved === true);
  const joinedIndex = activationPosts.findIndex(event => event.type === 'agency.joined');
  assert.ok(accessIndex >= 0 && accessIndex < joinedIndex, 'The authoritative account refresh grants Host access before activation success');
  const joinedCount = h.find('agency.joined').length;
  activated = false; h.overrides.joinAgency = () => activeStatus;
  await h.bridge.handle({ type: 'agency.join', data: { ...joinData, requestId: 91 } }); await settle();
  assert.equal(h.find('agency.joined').length, joinedCount, 'An activation response cannot grant UI success without matching account authority');
  assert.deepEqual(plain(h.find('agency.error').at(-1).data), { action: 'agency.join', message: 'Host activation could not be confirmed. Please try again.', requestId: 91 });
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'agency.join', data: { agencyCode: 'BINZO7K9Q2M', requestId: 10 } })), null, 'A common agency ID never reaches activation through the web bridge');
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'agency.verify', data: { agencyCode: 'BINZO7K9Q2M', requestId: 10 } })), 'A common code can only be checked for agency identity');
  h.overrides.verifyAgencyCode = () => { throw new h.ApiError('Agency suspended', 403); };
  await h.bridge.handle({ type: 'agency.verify', data: { agencyCode: 'BINZO7K9Q2M8X4R', requestId: 10 } });
  await settle();
  assert.deepEqual(plain(h.find('agency.error').at(-1).data), { action: 'agency.verify', message: 'Agency suspended', requestId: 10 });
  const oldDocument = deferred(); h.overrides.hostAgency = () => oldDocument.promise;
  h.bridge.handle({ type: 'agency.load', data: { requestId: 12 } });
  h.bridge.documentLoading(); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  oldDocument.resolve(status); await settle();
  assert.equal(h.find('agency.loaded').some(event => event.data.requestId === 12), false, 'A replaced WebView cannot receive an old membership response with a reused request ID');
  const pending = deferred(); h.overrides.hostAgency = () => pending.promise;
  h.bridge.handle({ type: 'agency.load', data: { requestId: 11 } });
  await h.bridge.handle({ type: 'auth.logout', data: {} });
  pending.resolve(status); await settle();
  assert.equal(h.find('agency.loaded').some(event => event.data.requestId === 11), false, 'A response from the retired account never reaches the page');
  h.bridge.close();
});

test('the calls-only rollout blocks streaming commands and links while preserving cleanup, calls and gifts', async () => {
  const h = harness('active', 'binzolive://live/cold-room');
  assert.equal(h.load('src/features.ts').LIVE_STREAMING_ENABLED, false, 'The shipped native feature switch stays off');
  h.overrides.me = () => approvedAccount();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.links.forEach(listener => listener({ url: 'binzolive://live/warm-room' }));
  const commands = [
    { type: 'stream.start', data: { title: 'Blocked', category: 'Music' } },
    ...['join', 'ready', 'share', 'requests.load', 'request', 'react'].map(action => ({ type: 'stream.' + action, data: { streamId: 'room' } })),
    ...['cancel', 'decline', 'accept'].map(action => ({ type: 'stream.request.' + action, data: { streamId: 'room', id: 'entry' } })),
    { type: 'stream.message', data: { streamId: 'room', text: 'Hello' } },
    { type: 'stream.signal', data: { streamId: 'room', to: 'host', description: { type: 'offer', sdp: 'offer' } } },
    { type: 'gift.send', data: { to: 'host', gift: 'rose', coins: 10, inCall: false, streamId: 'room', idempotencyKey: 'stream-gift' } },
  ];
  const before = h.calls.length;
  for (const command of commands) h.bridge.handle(command);
  await settle();
  assert.equal(h.calls.length, before, 'Disabled stream actions never reach the API');
  assert.equal(h.find('operation.error').filter(event => event.data.code === 'LIVE_STREAMING_DISABLED').length, commands.length);
  assert.equal(h.count('stream'), 0); assert.equal(h.find('stream.link').length, 0); assert.equal(h.signals.length, 0); assert.equal(h.shares.length, 0);
  h.bridge.handle({ type: 'stream.end', data: { streamId: 'old-hosted-room' } });
  h.bridge.handle({ type: 'stream.leave', data: { streamId: 'old-viewed-room' } });
  h.overrides.startCall = () => ({ callId: 'direct-call' });
  h.bridge.handle({ type: 'call.start', data: { to: 'host', voice: false } }); await settle();
  h.overrides.sendGift = () => ({ id: 'call-gift', coins: 10 });
  h.bridge.handle({ type: 'gift.send', data: { to: 'host', gift: 'rose', coins: 10, inCall: true, idempotencyKey: 'direct-gift' } });
  h.bridge.handle({ type: 'rtc.signal', data: { callId: 'direct-call', description: { type: 'offer', sdp: 'offer' } } }); await settle();
  assert.equal(h.count('endStream'), 1); assert.equal(h.count('leaveStream'), 1);
  assert.equal(h.find('call.created').at(-1).data.callId, 'direct-call');
  assert.equal(h.calls.find(call => call.name === 'sendGift').args[3], 'direct-call');
  assert.equal(h.find('gift.sent').at(-1).data.id, 'call-gift'); assert.equal(h.signals[0][0], 'webrtc:signal');
  h.bridge.close();
});

test('disabled streaming ignores room events and cleans up delayed queue calls without disrupting direct calls', async () => {
  const h = harness(); h.overrides.me = () => approvedAccount();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const before = h.posts.length;
  for (const type of ['stream.signal', 'stream.peer', 'stream.message', 'stream.requests.changed', 'stream.reaction']) {
    h.live[0].onEvent({ type, data: { streamId: 'old-room' } });
  }
  h.live[0].onEvent({ type: 'gift.received', data: { streamId: 'old-room', gift: 'rose' } });
  h.live[0].onEvent({ type: 'stream.privateCall', data: { streamId: 'old-room', callId: 'late-room-call', initiator: false } }); await settle();
  assert.equal(h.posts.length, before); assert.equal(h.count('streamRequests'), 0);
  assert.equal(h.calls.find(call => call.name === 'endCall').args[0], 'late-room-call');
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'direct-call', initiator: true } });
  assert.equal(h.find('call.connected').at(-1).data.callId, 'direct-call');
  h.live[0].onEvent({ type: 'gift.received', data: { gift: 'rose', coins: 10, from: 'member' } });
  assert.equal(h.find('gift.received').length, 1);
  h.bridge.close();
});

test('diagnostic bridge accepts fixed runtime codes and reports malformed background data once', async () => {
  const h = harness(), events = [], diagnostics = h.load('src/diagnostics.ts');
  const stop = diagnostics.installDiagnosticSink(event => events.push(plain(event)));
  try {
    const valid = { type: 'diagnostics.event', data: { code: 'WEB_JS_ERROR', screen: 'settings' } };
    assert.ok(h.webMessages.parseWebMessage(JSON.stringify(valid))); h.bridge.handle(valid);
    for (const data of [{ code: 'FORGED' }, { code: 'WEB_JS_ERROR', message: 'private' }, { code: 'WEB_JS_ERROR', userId: 'other' }, { code: 'WEB_JS_ERROR', screen: 'https://private' }]) {
      assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'diagnostics.event', data })), null);
      h.bridge.handle({ type: 'diagnostics.event', data });
    }
    assert.deepEqual(events, [{ category: 'runtime', severity: 'error', code: 'WEB_JS_ERROR', action: 'web.runtime', screen: 'settings' }]);
    await h.session.setSessionTokens(tokenPair());
    h.overrides.callHistory = () => { throw new h.ApiError('Malformed private response', 502, 'INVALID_RESPONSE'); };
    h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
    assert.equal(events.length, 2, 'The resource and aggregate report the same error only once');
    assert.equal(events[1].action, 'calls.load'); assert.equal(events[1].code, 'INVALID_RESPONSE');
    assert.doesNotMatch(JSON.stringify(events), /private/);
  } finally { stop(); h.bridge.close(); }
});

test('connection status follows the current WebView and retry never reloads account data', async () => {
  const h = harness();
  h.connection.emit({ connected: false, checking: false });
  assert.equal(h.find('connection.status').length, 0, 'Do not post into an unready document');
  h.bridge.handle({ type: 'ready', data: { demo: false } });
  await settle();
  assert.equal(h.find('connection.status').at(-1).data.connected, false, 'Replay the current connection after readiness');
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'connection.check', data: { url: 'https://other.example' } })), null);
  h.overrides.checkConnection = () => {
    h.connection.emit({ connected: false, checking: true });
    h.connection.emit({ connected: true, checking: false });
    return true;
  };
  const before = h.calls.length;
  h.bridge.handle({ type: 'connection.check', data: {} });
  await settle();
  assert.deepEqual(h.calls.slice(before).map(call => call.name), ['checkConnection']);
  assert.equal(h.find('connection.status').at(-1).data.connected, true);
  h.bridge.documentLoading();
  const count = h.find('connection.status').length;
  h.connection.emit({ connected: false, checking: false });
  assert.equal(h.find('connection.status').length, count);
  h.bridge.close();
  assert.equal(h.connection.listeners.size, 0);
  h.connection.emit({ connected: true, checking: false });
  assert.equal(h.find('connection.status').length, count);
});

for (const olderFails of [true, false]) test(`data reload ${olderFails ? 'failure cannot replace a newer success' : 'success cannot clear a newer failure'}`, async () => {
  const h = harness(), olderPresence = deferred();
  await h.session.setSessionTokens(tokenPair());
  let presenceReads = 0, catalogReads = 0;
  h.overrides.presence = () => ++presenceReads === 1 ? olderPresence.promise : { online: false, visible: false };
  h.overrides.catalog = () => {
    const first = ++catalogReads === 1;
    if (first === olderFails) throw new h.ApiError(first ? 'Older catalog failure' : 'Current catalog failure', 502);
    return { gifts: [], packs: [], paymentsAvailable: false };
  };
  const summaries = () => h.posts.filter(post => post.type === 'data.error' || post.type === 'data.loaded');
  try {
    h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
    assert.equal(h.find('data.loading').filter(event => event.data.resource === 'catalog' && event.data.loading === false).length, 1,
      'The older catalog result is already recorded while presence is still pending');
    assert.equal(summaries().length, 0);
    h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
    const expected = olderFails ? [{ type: 'data.loaded', data: {} }] : [{ type: 'data.error', data: { message: 'Current catalog failure' } }];
    assert.deepEqual(plain(summaries()), expected, 'The newest reload owns the global result');
    olderPresence.resolve({ online: true, visible: true }); await settle();
    assert.deepEqual(plain(summaries()), expected, 'A completed older batch cannot replace the newest banner state');
    assert.deepEqual(plain(h.find('presence.saved').map(event => event.data)), [{ online: false, visible: false }],
      'An older aggregate cannot replay its saved presence either');
  } finally { h.bridge.close(); }
});

test('data reload retires aggregate results and saved presence with its session or document', async () => {
  for (const retirement of ['session', 'document']) for (const failed of [false, true]) {
    const h = harness(), presence = deferred();
    await h.session.setSessionTokens(tokenPair());
    h.overrides.presence = () => presence.promise;
    if (failed) h.overrides.catalog = () => { throw new h.ApiError('Retired catalog failure', 502); };
    try {
      h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
      if (retirement === 'session') await h.session.setSessionTokens(tokenPair('bob'));
      else h.bridge.documentLoading();
      presence.resolve({ online: true, visible: true }); await settle();
      assert.equal(h.find('data.error').length + h.find('data.loaded').length + h.find('presence.saved').length, 0,
        `${retirement}/${failed ? 'failure' : 'success'} cannot publish into a replacement owner or document`);
    } finally { h.bridge.close(); }
  }
});

test('login and session restoration never post access or refresh credentials to the WebView', async () => {
  const h = harness();
  h.overrides.verifyOtp = () => ({ ...account(), tokens: tokenPair(), isNew: true, token: 'legacy-secret', refreshToken: 'loose-secret' });
  h.bridge.handle(verifyMessage(8));
  await settle();
  assert.equal(h.find('auth.ok').length, 1);
  assert.equal(h.find('auth.ok')[0].data.requestId, 8);
  assert.equal(await h.session.getToken(), tokenPair().accessToken);
  h.bridge.handle({ type: 'session.resume', data: {} });
  await settle();
  assert.equal(h.find('session').length, 1);
  const serialized = JSON.stringify(h.posts);
  for (const secret of [tokenPair().accessToken, tokenPair().refreshToken, 'legacy-secret', 'loose-secret']) assert.equal(serialized.includes(secret), false);
  assert.equal(h.live[0].token, tokenPair().accessToken);
  h.bridge.close();
});

test('welcome activity stays disabled until onboarding completes and follows every app transition', async () => {
  const h = harness();
  h.bridge.handle(verifyMessage()); await settle();
  const connection = h.live[0];
  assert.equal(connection.initiallyActive, false, 'Onboarding sessions do not start automated welcomes');
  h.activities.forEach(listener => listener('active'));
  assert.deepEqual(connection.activeStates, [false]);
  h.overrides.saveProfile = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'profile.save', data: { name: 'Alice', onboarding: true } }); await settle();
  assert.equal(connection.activeStates.at(-1), true, 'Completing onboarding enables foreground welcomes without reconnecting');
  for (const state of ['inactive', 'background', 'active']) h.activities.forEach(listener => listener(state));
  assert.deepEqual(connection.activeStates.slice(-3), [false, false, true]);
  const chatsBefore = h.count('chats');
  connection.onEvent({ type: 'chats.updated', data: {} }); await settle();
  assert.ok(h.count('chats') > chatsBefore, 'Post-onboarding chat events refresh the inbox');
  h.bridge.close(); assert.equal(connection.stopped, true); assert.equal(h.activities.length, 0);
});

test('a restored session in background waits for foreground before allowing welcomes', async () => {
  const h = harness('background');
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  assert.equal(h.live[0].initiallyActive, false);
  h.activities.forEach(listener => listener('active'));
  assert.equal(h.live[0].activeStates.at(-1), true);
  h.bridge.close();
});

test('malformed, unknown, oversized and invalid auth messages are ignored', async () => {
  const h = harness();
  const invalid = [null, [], {}, { type: 'auth.verifyOtp', data: [] }, { type: 'auth.verifyOtp', data: { ...verifyMessage().data, code: '123' } },
    { type: 'auth.sendOtp', data: { ...sendMessage().data, role: 'admin' } }, { type: 'auth.sendOtp', data: { ...sendMessage().data, phone: '+919876543210<script>' } }, { type: 'auth.sendOtp', data: { ...sendMessage().data, phone: '+447911123456', dialCode: '+1' } },
    { type: 'auth.sendOtp', data: { ...sendMessage().data, requestId: -1 } }, { type: 'eval', data: { code: 'malicious' } },
    { type: 'gift.send', data: { to: 'alice', gift: 'gift', coins: -1000, inCall: false } },
    { type: 'profile.save', data: { photos: ['data:image/svg+xml;base64,AAAA'] } },
  ];
  for (const value of invalid) { assert.equal(h.webMessages.parseWebMessage(JSON.stringify(value)), null); h.bridge.handle(value); }
  assert.equal(h.webMessages.parseWebMessage('not-json'), null);
  assert.equal(h.webMessages.parseWebMessage('x'.repeat(12 * 1024 * 1024 + 1)), null);
  await settle();
  assert.equal(h.calls.length, 0);
  assert.equal(h.posts.length, 0);
  h.bridge.close();
});

test('a verification finishing after logout never stores tokens or signs the UI in', async () => {
  const h = harness(), pending = deferred();
  h.overrides.verifyOtp = () => pending.promise;
  h.bridge.handle(verifyMessage());
  h.bridge.handle({ type: 'auth.logout', data: {} });
  pending.resolve({ ...account(), tokens: tokenPair(), isNew: false });
  await settle();
  assert.equal(h.saved.length, 0);
  assert.equal(h.find('auth.ok').length, 0);
  assert.equal(await h.session.getToken(), null);
  h.bridge.close();
});

test('logout invalidates synchronously, revokes the captured session and leaves a new login intact', async () => {
  const h = harness(), pendingLogout = deferred();
  await h.session.setSessionTokens(tokenPair());
  const before = h.session.getSessionVersion();
  h.overrides.logout = () => pendingLogout.promise;
  h.bridge.handle({ type: 'auth.logout', data: {} });
  assert.ok(h.session.getSessionVersion() > before);
  assert.equal(h.session.getCachedToken(), null);
  await settle();
  assert.equal(h.count('logout'), 1, 'backend revocation must receive the captured access token');
  assert.equal(h.calls.find(call => call.name === 'logout').args[0], tokenPair().accessToken);
  await h.session.setSessionTokens(tokenPair('next'));
  pendingLogout.resolve();
  await settle();
  assert.equal(await h.session.getToken(), tokenPair('next').accessToken);
  h.bridge.close();
});

test('logout still revokes server credentials when secure-storage deletion fails', async () => {
  const h = harness(), revoked = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.deleteStorage = key => { if (key === 'zimi.session.v1') throw new Error('secure storage unavailable'); };
  h.overrides.logout = () => revoked.promise;
  const before = h.session.getSessionVersion();
  h.bridge.handle({ type: 'auth.logout', data: {} });
  assert.ok(h.session.getSessionVersion() > before);
  assert.equal(h.session.getCachedToken(), null);
  await settle();
  assert.equal(h.count('logout'), 1);
  assert.equal(h.calls.find(call => call.name === 'logout').args[0], tokenPair().accessToken);
  assert.equal(await h.session.getToken(), null);
  assert.equal(h.find('operation.error').length, 1);
  assert.equal(h.find('operation.error')[0].data.action, 'auth.logout');
  assert.equal(JSON.stringify(h.posts).includes(tokenPair().accessToken), false);
  h.overrides.deleteStorage = undefined;
  await h.session.setSessionTokens(tokenPair('next'));
  revoked.resolve();
  await settle();
  assert.equal(await h.session.getToken(), tokenPair('next').accessToken);
  h.bridge.close();
});

test('a delayed logout storage failure cannot show an error over a newer session', async () => {
  const h = harness(), deletion = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.deleteStorage = key => key === 'zimi.session.v1' ? deletion.promise : undefined;
  h.bridge.handle({ type: 'auth.logout', data: {} });
  await settle();
  const nextLogin = h.session.setSessionTokens(tokenPair('next'));
  deletion.reject(new Error('secure storage unavailable'));
  await nextLogin;
  await settle();
  assert.equal(h.count('logout'), 1);
  assert.equal(h.find('operation.error').length, 0);
  assert.equal(await h.session.getToken(), tokenPair('next').accessToken);
  h.bridge.close();
});

test('expiry invalidates immediately and notifies the UI even if secure-storage deletion fails', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.deleteStorage = key => { if (key === 'zimi.session.v1') throw new Error('secure storage unavailable'); };
  const before = h.session.getSessionVersion();
  const expiry = h.session.expireSession(before);
  assert.ok(h.session.getSessionVersion() > before);
  assert.equal(h.session.getCachedToken(), null);
  assert.equal(h.find('session.expired').length, 1);
  await assert.rejects(expiry, error => error.name === 'SessionStorageError');
  assert.equal(await h.session.rotateSessionTokens(tokenPair('stale'), before), false);
  assert.equal(await h.session.getToken(), null);
  h.bridge.close();
});

test('duplicate OTP sends and verifications have at most one request in flight each', async () => {
  const h = harness(), send = deferred(), verify = deferred();
  h.overrides.sendOtp = () => send.promise;
  h.overrides.verifyOtp = () => verify.promise;
  h.bridge.handle(sendMessage(2)); h.bridge.handle(sendMessage(3));
  h.bridge.handle(verifyMessage(4)); h.bridge.handle(verifyMessage(5));
  assert.equal(h.count('sendOtp'), 1);
  assert.equal(h.count('verifyOtp'), 1);
  send.resolve({ resendAfter: 60, expiresIn: 300, otpLength: 4 });
  await settle();
  assert.equal(h.find('auth.otpSent')[0].data.requestId, 2);
  assert.equal(h.find('auth.otpSent')[0].data.otpLength, 4, 'The bridge forwards the configured input length');
  verify.resolve({ ...account(), tokens: tokenPair(), isNew: false });
  await settle();
  assert.equal(h.find('auth.ok')[0].data.requestId, 4);
  h.bridge.close();
});

test('OTP messages allow provider lengths four through eight and preserve leading zeroes', async () => {
  const h = harness();
  for (const code of ['0123', '01234', '012345', '0123456', '01234567']) {
    const message = { ...verifyMessage(), data: { ...verifyMessage().data, code } };
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify(message)).data.code, code);
  }
  for (const code of ['012', '012345678', '01a3', '01 3']) {
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ ...verifyMessage(), data: { ...verifyMessage().data, code } })), null);
  }
  h.bridge.handle({ ...verifyMessage(), data: { ...verifyMessage().data, code: '0123' } });
  await settle();
  assert.equal(h.count('verifyOtp'), 1);
  assert.equal(h.find('auth.ok').length, 1, 'A four-digit code reaches server verification');
  h.bridge.close();
});

test('rate-limit metadata reaches only the matching auth request', async () => {
  const h = harness();
  h.overrides.sendOtp = () => { throw new h.ApiError('Please wait', 429, 'OTP_RATE_LIMITED', 63); };
  h.bridge.handle(sendMessage(31));
  await settle();
  const error = h.find('auth.error')[0];
  assert.equal(error.data.requestId, 31);
  assert.equal(error.data.code, 'OTP_RATE_LIMITED');
  assert.equal(error.data.retryAfterSeconds, 63);
  assert.equal(error.data.action, 'auth.sendOtp');
  h.bridge.close();
});

test('profile progress, completion and errors retain request IDs and omit transport metadata', async () => {
  const h = harness(), pending = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.saveProfile = (profile, progress) => {
    assert.equal(profile.requestId, undefined);
    assert.equal(profile.onboarding, undefined);
    progress(1, 3);
    return pending.promise;
  };
  h.bridge.handle({ type: 'profile.save', data: { onboarding: false, requestId: 44, name: 'Alice' } });
  await settle();
  assert.equal(h.find('profile.progress')[0].data.requestId, 44);
  pending.resolve(account());
  await settle();
  assert.equal(h.find('profile.saved')[0].data.requestId, 44);
  assert.equal(h.find('profile.saved')[0].data.account.user.id, 'alice');
  h.overrides.saveProfile = () => { throw new h.ApiError('Photo upload failed', 503); };
  h.bridge.handle({ type: 'profile.save', data: { onboarding: true, requestId: 45, name: 'Alice' } });
  await settle();
  assert.equal(h.find('profile.error')[0].data.requestId, 45);
  assert.equal(h.find('profile.error')[0].data.onboarding, true);
  h.bridge.close();
});

test('email checks accept only bounded addresses, correlate answers and report failures apart from sign-in errors', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  const parse = data => h.webMessages.parseWebMessage(JSON.stringify({ type: 'auth.emailCheck', data }));
  assert.ok(parse({ email: 'new@example.test', requestId: 3 }));
  for (const data of [
    { email: 'new@example.test' }, { email: 'not-an-email', requestId: 3 }, { email: 'new @example.test', requestId: 3 },
    { email: `${'a'.repeat(250)}@example.test`, requestId: 3 }, { email: 'new@example.test', requestId: 3, userId: 'someone-else' },
  ]) assert.equal(parse(data), null, JSON.stringify(data));

  h.overrides.emailAvailable = email => email !== 'taken@example.test';
  h.bridge.handle({ type: 'auth.emailCheck', data: { email: 'taken@example.test', requestId: 7 } });
  h.bridge.handle({ type: 'auth.emailCheck', data: { email: 'new@example.test', requestId: 8 } });
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.find('auth.emailChecked').map(post => post.data))), [
    { email: 'taken@example.test', requestId: 7, available: false },
    { email: 'new@example.test', requestId: 8, available: true },
  ]);

  h.overrides.emailAvailable = () => { throw new h.ApiError('Invalid input', 400, 'VALIDATION_ERROR'); };
  h.bridge.handle({ type: 'auth.emailCheck', data: { email: 'odd@example.co', requestId: 9 } });
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.find('auth.emailChecked')[2].data)), { email: 'odd@example.co', requestId: 9, message: 'Invalid input', code: 'VALIDATION_ERROR', status: 400 });
  assert.equal(h.find('auth.error').length, 0, 'A failed check must not look like a failed sign-in');

  h.overrides.saveProfile = () => { throw new h.ApiError('This email is already used by another account. Try a different one.', 409, 'EMAIL_IN_USE'); };
  h.bridge.handle({ type: 'profile.save', data: { onboarding: true, requestId: 10, name: 'Alice' } });
  await settle();
  assert.equal(h.find('profile.error')[0].data.code, 'EMAIL_IN_USE', 'Onboarding can return to the email field');
  h.bridge.close();
});

test('offline restoration is retryable without clearing secure credentials', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => { throw new h.ApiError('Connection unavailable', 0, 'NETWORK_ERROR'); };
  h.bridge.handle({ type: 'ready', data: { demo: false } });
  await settle();
  assert.equal(h.find('session.restoring').length, 1);
  assert.equal(h.find('session.error').length, 1);
  assert.equal(h.find('session.expired').length, 0);
  assert.equal(await h.session.getToken(), tokenPair().accessToken);
  h.overrides.me = () => account();
  h.bridge.handle({ type: 'session.resume', data: {} });
  await settle();
  assert.equal(h.find('session').length, 1);
  h.bridge.close();
});

test('expired restoration emits expiry and suppresses stale account/error events', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = async () => {
    await h.session.expireSession(h.session.getSessionVersion());
    throw new h.ApiError('Expired', 401, 'SESSION_EXPIRED');
  };
  h.bridge.handle({ type: 'session.resume', data: {} });
  await settle();
  assert.equal(h.find('session.expired').length, 1);
  assert.equal(h.find('session.error').length, 0);
  assert.equal(h.find('session').length, 0);
  assert.equal(await h.session.getToken(), null);
  h.bridge.close();
});

test('late realtime and profile events from the old identity are ignored after replacement', async () => {
  const h = harness(), pendingProfile = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} });
  await settle();
  const oldLive = h.live[0];
  h.overrides.saveProfile = () => pendingProfile.promise;
  h.bridge.handle({ type: 'profile.save', data: { name: 'Old', requestId: 90 } });
  h.overrides.verifyOtp = () => ({ ...account('new'), tokens: tokenPair('new'), isNew: false });
  h.bridge.handle(verifyMessage(91));
  await settle();
  assert.equal(oldLive.stopped, true);
  oldLive.onEvent({ type: 'chat.message', data: { from: 'private-old-peer', text: 'old account data' } });
  pendingProfile.resolve(account('old'));
  await settle();
  assert.equal(h.find('chat.message').length, 0);
  assert.equal(h.find('profile.saved').length, 0);
  h.bridge.close();
});

test('closing the bridge removes session observers and prevents pending UI delivery', async () => {
  const h = harness(), pending = deferred();
  h.overrides.sendOtp = () => pending.promise;
  h.bridge.handle(sendMessage());
  h.bridge.close();
  pending.resolve({ resendAfter: 60, expiresIn: 300 });
  await h.session.expireSession(h.session.getSessionVersion());
  await settle();
  assert.equal(h.posts.length, 0);
  h.bridge.handle(sendMessage());
  assert.equal(h.count('sendOtp'), 1);
});

test('gift background warmup follows initial app visibility and subsequent foreground changes', () => {
  const h = harness('background'), events = [];
  h.overrides.giftPlayback = { event: message => events.push(message.type), stop() {}, close() {}, catalog() {}, handle() {}, viewEvent() {} };
  h.load('App.tsx').AppContent();
  assert.ok(events.includes('app.background'), 'A background-mounted shell must pause the gift scheduler immediately');
  for (const listener of [...h.activities]) listener('active');
  assert.ok(events.includes('app.foreground'));
  for (const listener of [...h.activities]) listener('inactive');
  assert.equal(events.at(-1), 'app.background');
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
});

test('the native update gate owns one root launch layer across policy and content startup', () => {
  const h = harness(), app = h.load('App.tsx');
  for (const [status, ready] of [['checking', false], ['error', true], ['required', true]]) {
    h.overrides.appUpdatesState = { status };
    const root = app.default();
    const [gate, launch] = [root.props.children].flat().filter(Boolean);
    assert.equal(gate.type, 'AppUpdateScreen', `${status} keeps policy UI below the root launch layer`);
    assert.equal(gate.props.state.status, status);
    assert.equal(launch.type, 'LaunchScreen', `${status} uses the single root launch layer`);
    assert.equal(launch.props.ready, ready, `${status} has the expected policy-settled launch state`);
    assert.equal(findShellWeb(root), null, `${status} never mounts gated app content`);
  }
  h.overrides.appUpdatesState = { status: 'allowed' };
  const root = app.default();
  const [allowed, launch] = [root.props.children].flat().filter(Boolean);
  assert.equal(allowed.type, app.AppContent);
  assert.equal(allowed.props.startupCovered, true, 'The root logo owns startup while admitted content initializes');
  assert.equal(typeof allowed.props.onStartupReady, 'function');
  assert.equal(launch.type, 'LaunchScreen', 'The same root layer remains beside admitted content');
  assert.equal(launch.props.ready, false, 'The logo waits for the admitted page readiness signal');
  assert.equal([root.props.children].flat().filter(node => node?.type === 'LaunchScreen').length, 1, 'The root never renders a second launch layer');
});

test('native incoming surface covers update checking without mounting app content and preserves its stable root', () => {
  const h=harness(),app=h.load('App.tsx'),action={actionId:'native-first-frame',action:'open',recipientId:'507f1f77bcf86cd799439101',callId:'507f1f77bcf86cd799439103',expiresAt:new Date(Date.now()+30000).toISOString(),callerName:'Mira',callKind:'video'};
  h.overrides.incomingState={action};
  for(const status of ['checking','error']) {
    h.overrides.appUpdatesState={status};const tree=app.default(),[content,overlay]=[tree.props.children].flat().filter(Boolean);
    assert.equal(tree.type,'View');assert.equal(content.type,'AppUpdateScreen');assert.equal(content.props.state.status,status);assert.equal(overlay.type,'IncomingCallScreen');assert.equal(overlay.props.action.actionId,action.actionId);assert.equal(overlay.props.allowed,false);
    assert.equal([tree.props.children].flat().some(node=>node?.type==='LaunchScreen'),false,'The trusted incoming route is never covered by launch artwork');
    assert.equal(findShellWeb(tree),null,'A pending notification does not mount the gated WebView');
  }
  h.overrides.appUpdatesState={status:'required'};const blocked=app.default(),[update,blockedOverlay]=[blocked.props.children].flat().filter(Boolean);
  assert.equal(update.type,'AppUpdateScreen');assert.equal(update.props.state.status,'required');assert.equal(blockedOverlay.type,'IncomingCallScreen');assert.equal(blockedOverlay.props.allowed,false);
  assert.equal(findShellWeb(blocked),null,'A mandatory update does not mount the gated WebView');
  h.overrides.appUpdatesState={status:'allowed'};const admitted=app.default(),[content,overlay]=[admitted.props.children].flat().filter(Boolean);
  assert.equal(content.type,app.AppContent);assert.equal(content.props.priorityIncoming,true);assert.equal(content.props.startupCovered,false,'The priority incoming route remains uncovered');assert.equal(overlay.props.allowed,true);
  assert.equal([admitted.props.children].flat().some(node=>node?.type==='LaunchScreen'),false,'Allowed priority incoming content also skips the root logo');
  h.overrides.incomingState={action:null};const cleared=app.default(),[sameContent,launch]=[cleared.props.children].flat().filter(Boolean);
  assert.equal(cleared.type,admitted.type);assert.equal(sameContent.type,content.type,'Clearing the ring overlay preserves the content component at the same root position');assert.equal(launch.type,'LaunchScreen','Normal startup coverage returns when there is no priority incoming route');
  h.bridge.close();
});

test('priority incoming app content skips the launch logo and forwards only valid trusted native results', () => {
  const h=harness(),results=[],provider=h.load('App.tsx').AppContent({priorityIncoming:true,onIncomingResult:value=>results.push(plain(value))});
  const [keyboard,launch]=[provider.props.children].flat(),web=findShellWeb(keyboard);
  assert.equal(launch,false,'The launch animation never covers the priority incoming route');assert.equal(keyboard.props.accessibilityElementsHidden,false);assert.equal(keyboard.props.importantForAccessibility,'auto');
  const data={callId:'507f1f77bcf86cd799439103',actionId:'native-first-frame',action:'answer',outcome:'handedOff'};
  const deliver=(value,url='https://aurora.localhost/')=>web.props.onMessage({nativeEvent:{url,data:JSON.stringify({type:'call.nativeResult',data:value})}});
  deliver(data,'https://evil.test/');for(const invalid of [{},{...data,callId:'bad'},{...data,actionId:'bad id'},{...data,action:'decline'},{...data,outcome:'accepted'},{...data,autoAccept:true}]){assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'call.nativeResult',data:invalid})),null);deliver(invalid)}
  deliver(data);deliver({...data,action:'open',outcome:'error'});assert.deepEqual(results,[data,{...data,action:'open',outcome:'error'}]);
  assert.equal(h.count('acceptCall'),0,'A native UI acknowledgment cannot mutate or accept a call');h.effects.forEach(cleanup=>cleanup?.());h.bridge.close();
});

test('native shell resizes the WebView for keyboard overlap before applying safe-area insets', () => {
  const h = harness();
  const provider = h.load('App.tsx').AppContent();
  const [shell] = [provider.props.children].flat();
  const keyboard = shell.type(shell.props);
  const safeArea = keyboard.props.children;
  const web = findShellWeb(safeArea);
  assert.equal(web.props.saveFormDataDisabled,true,'Sensitive payout forms never join the Android WebView form-data store');
  const style = node => Object.assign({}, ...[node.props.style].flat());
  assert.equal(provider.type, 'SafeAreaProvider');
  assert.equal(keyboard.type, 'KeyboardAvoidingView', 'Measure keyboard overlap from the full root, outside safe-area padding');
  assert.equal(keyboard.props.behavior, 'padding', 'Handle overlay keyboards even when Android leaves the WebView viewport unchanged');
  assert.notEqual(keyboard.props.enabled, false);
  // The keyboard covers the navigation bar, which the SafeAreaView below still pads for.
  assert.equal(keyboard.props.keyboardVerticalOffset, -24, 'Keyboard padding leaves out the bottom inset, so no gap opens above the keyboard');
  assert.equal(safeArea.type, 'SafeAreaView');
  assert.deepEqual(Array.from(safeArea.props.edges || []), ['top', 'right', 'bottom', 'left'], 'Native safe-area padding owns every edge, so the web tab bar must not reserve the bottom inset again');
  assert.ok(web, 'The actual WebView must be inside the resized content');
  for (const node of [keyboard, safeArea, web]) assert.equal(style(node).flex, 1, 'Allow keyboard padding to shrink the WebView');
  assert.equal(style(keyboard).backgroundColor, style(safeArea).backgroundColor);
  assert.equal(style(safeArea).backgroundColor, style(web).backgroundColor);
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
});

test('the animated logo covers the app at launch instead of a loading skeleton', () => {
  const h = harness();
  const provider = h.load('App.tsx').AppContent();
  const [keyboard, launch] = [provider.props.children].flat();
  const web = findShellWeb(keyboard);
  assert.equal(launch.type, 'LaunchScreen', 'The logo is drawn over the whole screen, outside the safe-area padding');
  assert.equal(launch.props.ready, false, 'The logo stays until the page reports its first screen');
  assert.equal(typeof launch.props.onHidden, 'function');
  assert.equal(keyboard.props.importantForAccessibility, 'no-hide-descendants', 'Screen readers do not reach the app under the logo');
  assert.equal(keyboard.props.accessibilityElementsHidden, true);
  assert.equal(web.props.renderLoading, undefined, 'The WebView draws no skeleton of its own');
  assert.equal(web.props.startInLoadingState, undefined);
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'app.launched', data: {} })));
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'app.launched', data: { at: 1 } })), null);
  const externallyCovered = h.load('App.tsx').AppContent({ startupCovered: true });
  const externalLaunch = [externallyCovered.props.children].flat()[1];
  assert.equal(externalLaunch, false, 'Root-owned startup coverage suppresses the nested launch layer');
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
});

test('native app inactivity explicitly notifies the WebView and removes its listener on unmount', () => {
  const h = harness();
  const tree = h.load('App.tsx').AppContent();
  function findWeb(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'WebView') return node;
    for (const child of [node.props?.children].flat()) { const found = findWeb(child); if (found) return found; }
    return null;
  }
  const web = findWeb(tree), received = [];
  assert.ok(web);
  web.props.ref.current = { injectJavaScript: script => vm.runInNewContext(script, { window: { zimiReceive: raw => received.push(JSON.parse(raw)) } }) };
  for (const listener of [...h.activities]) listener('active');
  assert.deepEqual(received, [{ type: 'app.foreground', data: {} }], 'Foregrounding resumes media without sending a background cleanup event');
  received.length = 0;
  for (const state of ['inactive', 'background']) for (const listener of [...h.activities]) listener(state);
  assert.deepEqual(received, [{ type: 'app.background', data: {} }, { type: 'app.background', data: {} }], 'Cleanup does not depend on document.hidden reaching the WebView');
  assert.equal(h.count('endCall'), 0, 'The voice cleanup event does not change call lifecycle behavior');
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
  assert.equal(h.activities.length, 0, 'Both the native listener and bridge observers are removed');
});

test('native App tells the page when the keyboard opens and closes', () => {
  const h = harness();
  const tree = h.load('App.tsx').AppContent();
  const findWeb = node => !node || typeof node !== 'object' ? null : node.type === 'WebView' ? node : [node.props?.children].flat().map(findWeb).find(Boolean) || null;
  const web = findWeb(tree), received = [];
  web.props.ref.current = { injectJavaScript: script => vm.runInNewContext(script, { window: { zimiReceive: raw => received.push(JSON.parse(raw)) } }) };
  assert.deepEqual(h.keyboards.map(([name]) => name).sort(), ['keyboardDidHide', 'keyboardDidShow']);
  for (const name of ['keyboardDidShow', 'keyboardDidHide']) h.keyboards.find(([event]) => event === name)[1]();
  assert.deepEqual(received, [{ type: 'keyboard', data: { open: true } }, { type: 'keyboard', data: { open: false } }]);
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
  assert.equal(h.keyboards.length, 0, 'Keyboard listeners are removed with the app');
});

test('native App refuses external document navigation and messages before privileged dispatch', async () => {
  const h = harness();
  const tree = h.load('App.tsx').AppContent();
  function findWeb(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'WebView') return node;
    for (const child of [node.props?.children].flat()) { const found = findWeb(child); if (found) return found; }
    return null;
  }
  const web = findWeb(tree);
  assert.ok(web);
  for (const url of ['https://evil.example/', 'https://aurora.localhost.evil.example/', 'https://aurora.localhost/@evil', 'file:///tmp/evil.html', 'javascript:alert(1)', 'https://aurora.localhost/?spoof=1']) {
    assert.equal(web.props.onShouldStartLoadWithRequest({ url }), false);
    web.props.onMessage({ nativeEvent: { url, data: JSON.stringify(sendMessage()) } });
    web.props.onMessage({ nativeEvent: { url, data: JSON.stringify({ type: 'ui.haptic', data: { kind: 'success' } }) } });
  }
  assert.equal(h.count('sendOtp'), 0);
  assert.equal(h.haptics.length, 0);
  assert.equal(web.props.mixedContentMode, 'never');
  assert.equal(web.props.allowFileAccess, false);
  assert.equal(web.props.allowUniversalAccessFromFileURLs, false);
  assert.equal(web.props.onShouldStartLoadWithRequest({ url: 'https://aurora.localhost/' }), true);
  web.props.onMessage({ nativeEvent: { url: 'https://aurora.localhost/', data: JSON.stringify(sendMessage()) } });
  await settle();
  assert.equal(h.count('sendOtp'), 1);
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
});

test('the app page alone turns screenshot protection on and off for private screens', async () => {
  const h = harness();
  const tree = h.load('App.tsx').AppContent();
  function findWeb(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'WebView') return node;
    for (const child of [node.props?.children].flat()) { const found = findWeb(child); if (found) return found; }
    return null;
  }
  const web = findWeb(tree);
  const send = (url, data) => web.props.onMessage({ nativeEvent: { url, data: JSON.stringify({ type: 'screen.secure', data }) } });
  send('https://evil.example/', { on: false });
  send('https://aurora.localhost/', { on: 'yes' });
  assert.deepEqual(h.capture, [], 'Other pages and malformed messages cannot change protection');
  send('https://aurora.localhost/', { on: true });
  send('https://aurora.localhost/', { on: false });
  await settle();
  assert.deepEqual(h.capture.map(([action]) => action), ['prevent', 'allow']);
  assert.equal(new Set(h.capture.map(([, key]) => key)).size, 1, 'Both use one key, so allowing undoes exactly this protection');
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
});

test('Android origin-only WebView messages reach OTP while legacy UI haptic messages stay silent', async () => {
  const h = harness();
  const tree = h.load('App.tsx').AppContent();
  function findWeb(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'WebView') return node;
    for (const child of [node.props?.children].flat()) { const found = findWeb(child); if (found) return found; }
    return null;
  }
  const web = findWeb(tree);
  // Android's WebMessageListener passes sourceOrigin.toString(), which has
  // no trailing slash. iOS and the legacy Android bridge pass a document URL.
  const url = 'https://aurora.localhost';
  assert.equal(web.props.onShouldStartLoadWithRequest({ url }), true);
  web.props.onMessage({ nativeEvent: { url, data: JSON.stringify(sendMessage()) } });
  for (const kind of ['selection', 'light', 'success', 'error']) web.props.onMessage({ nativeEvent: { url, data: JSON.stringify({ type: 'ui.haptic', data: { kind } }) } });
  await settle();
  assert.equal(h.count('sendOtp'), 1, 'Android messages must dispatch a real OTP request');
  assert.deepEqual(h.haptics, [], 'Click and action feedback must never vibrate');
  h.effects.forEach(cleanup => cleanup?.()); h.bridge.close();
});

test('postToWeb serializes text as data rather than executable JavaScript', () => {
  const h = harness();
  let script;
  const payload = { type: 'auth.error', data: { message: '");globalThis.injected=true;//\n</script>' } };
  h.bridgeModule.postToWeb({ current: { injectJavaScript: value => { script = value; } } }, payload);
  let received;
  const scope = { window: { zimiReceive: value => { received = JSON.parse(value); } } };
  vm.runInNewContext(script, scope);
  assert.equal(scope.injected, undefined);
  assert.deepEqual(received, payload);
  h.bridge.close();
});

test('home requests discard stale filters and never replace enriched feed with legacy hosts', async () => {
  const h = harness(), earlier = deferred();
  h.overrides.home = query => query.category === 'Music' ? earlier.promise : { hosts: [{ id: 'talk-host' }], page: 1 };
  h.bridge.handle({ type: 'home.reload', data: { category: 'Music' } });
  h.bridge.handle({ type: 'home.reload', data: { category: 'Talk' } });
  await settle();
  earlier.resolve({ hosts: [{ id: 'music-host' }], page: 1 });
  await settle();
  assert.equal(h.find('data.home').length, 1);
  assert.equal(h.find('data.home')[0].data.hosts[0].id, 'talk-host');
  assert.equal(h.count('hosts'), 0);
  h.bridge.close();
});

test('chat text the server partly hid is reported back as delivered, and photos are sent through the same checks', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user', isPhoneVerified: true }, requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.thread = () => ({ messages: [], canSend: true });
  h.overrides.sendMessage = () => ({ id: 'message-1', text: 'call ██████████' });
  h.bridge.handle({ type: 'chat.send', data: { to: 'host-1', text: 'call 9876543210' } });
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.find('chat.sent').map(post => post.data))), [{ to: 'host-1', sent: 'call 9876543210', text: 'call ██████████', id: 'message-1', inCall: false, reply: null }]);
  h.overrides.sendMessage = () => ({ id: 'message-2', text: 'hello' });
  h.bridge.handle({ type: 'chat.send', data: { to: 'host-1', text: 'hello' } });
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.find('chat.sent')[1].data)), { to: 'host-1', sent: 'hello', text: 'hello', id: 'message-2', inCall: false, reply: null }, 'Every sent message learns its server ID, for reply, edit and delete');
  const photo = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString('base64');
  h.overrides.sendPhotoMessage = () => ({ id: 'photo-1' });
  h.bridge.handle({ type: 'chat.photo', data: { to: 'host-1', photo } });
  await settle();
  assert.equal(h.count('sendPhotoMessage'), 1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.find('chat.photoSent').map(post => post.data))), [{ to: 'host-1', id: 'photo-1', reply: null }]);
  for (const data of [{ to: 'host-1', photo: 'https://example.test/x.png' }, { to: 'host-1', photo: 'data:image/svg+xml;base64,PHN2Zz4=' }, { to: '', photo }])
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'chat.photo', data })), null, 'Only a JPEG, PNG or WebP photo from the page can be sent');
  h.bridge.close();
});

test('text and photo replies return authoritative quotes after the original changes during sending', async () => {
  const h = harness(), textSend = deferred(), photoSend = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user' }, requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.thread = () => ({ messages: [], canSend: true });
  h.overrides.sendMessage = () => textSend.promise;
  h.bridge.handle({ type: 'chat.send', data: { to: 'host-1', text: 'Yes!', replyTo: 'question-1' } }); await settle();
  assert.deepEqual(h.calls.find(call => call.name === 'sendMessage').args, ['host-1', 'Yes!', undefined, 'question-1']);
  assert.equal(h.find('chat.sent').length, 0);
  const revisedQuote = { id: 'question-1', mine: false, text: 'Revised question', image: false, deleted: false };
  textSend.resolve({ id: 'text-reply', text: 'Yes!', reply: revisedQuote }); await settle();
  assert.deepEqual(plain(h.find('chat.sent').at(-1).data.reply), revisedQuote, 'The UI receives the current quote, not its earlier draft');

  const photo = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString('base64');
  const photoMessage = { type: 'chat.photo', data: { to: 'host-1', photo, replyTo: 'question-1' } };
  assert.deepEqual(plain(h.webMessages.parseWebMessage(JSON.stringify(photoMessage))), photoMessage);
  h.overrides.sendPhotoMessage = () => photoSend.promise;
  h.bridge.handle(photoMessage); await settle();
  assert.deepEqual(h.calls.find(call => call.name === 'sendPhotoMessage').args, ['host-1', photo, 'question-1']);
  assert.equal(h.find('chat.photoSent').length, 0);
  const deletedQuote = { id: 'question-1', mine: false, text: '', image: false, deleted: true };
  photoSend.resolve({ id: 'photo-reply', reply: deletedQuote }); await settle();
  assert.deepEqual(plain(h.find('chat.photoSent').at(-1).data), { to: 'host-1', id: 'photo-reply', reply: deletedQuote });
  for (const replyTo of [null, 42, '', '../message', 'x'.repeat(129), {}, []]) {
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ ...photoMessage, data: { ...photoMessage.data, replyTo } })), null, 'Photo replies accept only a valid message identifier');
  }
  h.bridge.close();
});

test('photo download and viewer messages accept only exact screen identities and state', () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  const request = { type: 'chat.photoDownload', data: { to: 'host-1', id: 'photo-1', requestId: 1 } };
  assert.ok(parse(request));
  for (const data of [{ ...request.data, url: 'https://evil.test/photo.png' }, { ...request.data, id: '../other' }, { ...request.data, to: 'https://peer' }, { ...request.data, requestId: 0 }, { ...request.data, requestId: -1 }, { ...request.data, requestId: 1.5 }, { ...request.data, requestId: Number.MAX_SAFE_INTEGER + 1 }, { to: 'host-1', id: 'photo-1' }]) assert.equal(parse({ ...request, data }), null);
  assert.ok(parse({ type: 'chat.photoViewer', data: { open: true } }));
  for (const data of [{ open: 'yes' }, { open: true, url: 'https://evil.test' }, { open: true, requestId: 1 }, {}]) assert.equal(parse({ type: 'chat.photoViewer', data }), null);
  h.bridge.handle({ type: 'chat.photoViewer', data: { open: true } });
  assert.equal(h.calls.length, 0, 'Viewer state has no server or gallery side effects');
  h.bridge.close();
});

test('photo downloads coalesce same-photo saves and correlate every distinct waiting request', async () => {
  const h = harness(), download = deferred();
  h.overrides.downloadChatPhoto = () => download.promise;
  const request = { type: 'chat.photoDownload', data: { to: 'host-1', id: 'photo-1', requestId: 7 } };
  h.bridge.handle(request); h.bridge.handle(request);
  h.bridge.handle({ ...request, data: { ...request.data, requestId: 8 } });
  await settle();
  assert.equal(h.count('downloadChatPhoto'), 1, 'A reopened viewer shares the pending gallery write');
  assert.equal(h.find('chat.photoDownloaded').length, 0, 'No acknowledgement before the durable native save');
  download.resolve(); await settle();
  assert.deepEqual(plain(h.find('chat.photoDownloaded').map(event => event.data)), [request.data, { ...request.data, requestId: 8 }]);
  h.overrides.downloadChatPhoto = () => { throw new h.ApiError('Photo permission denied', 403, 'PHOTO_PERMISSION_DENIED'); };
  h.bridge.handle({ ...request, data: { ...request.data, requestId: 9 } }); await settle();
  assert.deepEqual(plain(h.find('operation.error').at(-1).data), { action: 'chat.photoDownload', ...request.data, requestId: 9, message: 'Photo permission denied', status: 403, code: 'PHOTO_PERMISSION_DENIED' });
  assert.equal(h.count('downloadChatPhoto'), 2, 'Completion releases the pending operation for retry');
  h.bridge.close();
});

test('shared photo download errors settle every reopened viewer request', async () => {
  const h = harness(), download = deferred();
  h.overrides.downloadChatPhoto = () => download.promise;
  for (const requestId of [10, 11]) h.bridge.handle({ type: 'chat.photoDownload', data: { to: 'host-1', id: 'photo-1', requestId } });
  download.reject(new h.ApiError('Photo no longer available', 404)); await settle();
  assert.deepEqual(h.find('operation.error').map(event => event.data.requestId), [10, 11]);
  assert.equal(h.find('chat.photoDownloaded').length, 0); h.bridge.close();
});

test('retiring a document, account or bridge prevents photo saves and stale confirmations', async () => {
  for (const retire of ['document', 'account', 'bridge']) {
    const h = harness(), download = deferred(); let isCurrent;
    h.overrides.downloadChatPhoto = (_to, _id, current) => { isCurrent = current; return download.promise; };
    h.bridge.handle({ type: 'chat.photoDownload', data: { to: 'host-1', id: 'photo-1', requestId: 1 } });
    assert.equal(isCurrent(), true);
    if (retire === 'document') h.bridge.documentLoading();
    else if (retire === 'account') await h.session.clearToken();
    else h.bridge.close();
    assert.equal(isCurrent(), false, `${retire}: the native helper must reject further save work`);
    download.resolve(); await settle();
    assert.equal(h.find('chat.photoDownloaded').length, 0); assert.equal(h.find('operation.error').length, 0);
    h.bridge.close();
  }
});

function nativeAppHarness() {
  const h = harness(), tree = h.load('App.tsx').AppContent();
  const findWeb = node => {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'WebView') return node;
    for (const child of [node.props?.children].flat()) { const found = findWeb(child); if (found) return found; }
    return null;
  };
  const web = findWeb(tree), received = [];
  web.props.ref.current = { injectJavaScript: script => vm.runInNewContext(script, { window: { zimiReceive: raw => received.push(JSON.parse(raw)) } }), reload() {} };
  const send = (type, data = {}, url = 'https://aurora.localhost/') => web.props.onMessage({ nativeEvent: { url, data: JSON.stringify({ type, data }) } });
  const close = () => { h.effects.forEach(cleanup => cleanup?.()); h.bridge.close(); };
  return { h, web, received, send, close };
}

test('Android Back stays inside the app while loading and forwards every ready press to the trusted document', async () => {
  const { h, web, received, send, close } = nativeAppHarness();
  assert.equal(h.backs[0](), true, 'Loading cannot fall through and background the Android task');
  send('ready', { demo: false }, 'https://evil.test/'); assert.equal(h.backs[0](), true);
  send('ready', { demo: 'false' }); assert.equal(h.backs[0](), true);
  send('chat.photoViewer', { open: true }); assert.equal(h.backs[0](), true, 'Photo state cannot establish readiness');
  assert.equal(received.length, 0, 'Unready Back presses stay native and are not sent to a retired document');
  send('ready', { demo: false });
  for (const listener of h.activities) listener('inactive');
  assert.equal(h.backs[0](), true, 'Temporary native dialogs do not discard document readiness');
  assert.deepEqual(received.at(-1), { type: 'app.back', data: {} });
  assert.equal(h.backs[0](), true, 'Repeated presses must navigate instead of falling through to Android exit');
  send('chat.photoViewer', { open: false }); assert.equal(h.backs[0](), true, 'Back works outside photo viewers');
  assert.equal(received.filter(message => message.type === 'app.back').length, 3);
  for (const reset of [() => web.props.onLoadStart(), () => web.props.onError({ nativeEvent: { description: 'fixture failure' } }), () => web.props.onRenderProcessGone(), () => web.props.onContentProcessDidTerminate()]) {
    reset(); assert.equal(h.backs[0](), true, 'Recovery cannot fall through and background the Android task');
    send('chat.photoViewer', { open: true }); assert.equal(h.backs[0](), true);
    send('ready', { demo: false }); assert.equal(h.backs[0](), true, 'The new document restores navigation after ready');
  }
  assert.equal(h.exits.length, 0, 'Native Back never exits a ready app directly');
  await settle(); close(); assert.equal(h.backs.length, 0);
});

test('app exit requests require valid trusted readiness and one explicit native confirmation', async () => {
  const { h, web, send, close } = nativeAppHarness();
  for (const data of [{ confirmed: true }, { requestId: 1 }, [], null, { route: 'home' }]) {
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'app.exit.request', data })), null);
  }
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'app.exit.request', data: {} })));
  h.bridge.handle({ type: 'app.exit.request', data: {} }); await settle();
  assert.equal(h.calls.length, 0, 'The API bridge leaves exit requests to the native shell');
  send('app.exit.request'); assert.equal(h.alerts.length, 0, 'Ignore requests before document readiness');
  send('ready', { demo: false });
  send('app.exit.request', {}, 'https://evil.test/');
  send('app.exit.request', { confirmed: true }); assert.equal(h.alerts.length, 0);
  send('app.exit.request'); send('app.exit.request');
  assert.equal(h.alerts.length, 1, 'Repeated Back responses do not stack confirmation dialogs');
  assert.equal(h.alerts[0][0], 'Close BinzoLive?');
  assert.deepEqual(plain(h.alerts[0][2].map(button => button.text)), ['Cancel', 'Close app']);
  assert.equal(h.exits.length, 0);
  h.alerts[0][2][0].onPress(); assert.equal(h.exits.length, 0, 'Cancel keeps the app open');
  send('app.exit.request'); assert.equal(h.alerts.length, 2);
  h.alerts[1][3].onDismiss();
  send('app.exit.request'); assert.equal(h.alerts.length, 3, 'Dismissing the native dialog allows another request');
  h.alerts[2][2][1].onPress(); h.alerts[2][2][1].onPress();
  assert.equal(h.exits.length, 1, 'Only an explicit Close app press exits, once');
  send('app.exit.request'); const stale = h.alerts.at(-1);
  web.props.onLoadStart(); stale[2][1].onPress(); assert.equal(h.exits.length, 1, 'Reload invalidates old confirmations');
  send('app.exit.request'); assert.equal(h.alerts.length, 4);
  send('ready', { demo: false }); send('app.exit.request'); assert.equal(h.alerts.length, 5, 'A new document can request its own confirmation');
  stale[2][0].onPress(); send('app.exit.request'); assert.equal(h.alerts.length, 5, 'Old callbacks cannot clear a newer confirmation');
  h.alerts.at(-1)[2][1].onPress(); assert.equal(h.exits.length, 2);
  await settle(); close();
});

test('voice messages validate recording limits and reject arbitrary upload metadata', () => {
  const h = harness();
  const audio = 'data:audio/webm;codecs=opus;base64,' + Buffer.from([26, 69, 223, 163, 0, 1, 2, 3]).toString('base64');
  const message = { type: 'chat.voice', data: { to: 'host-1', audio, durationMs: 1500, clientId: 'voice-attempt-1', replyTo: 'question-1' } };
  assert.deepEqual(plain(h.webMessages.parseWebMessage(JSON.stringify(message))), message);
  for (const durationMs of [500, 120000]) assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ ...message, data: { ...message.data, durationMs } })));
  const invalid = [
    { audio: 'https://example.test/recording.webm' }, { audio: 'data:audio/wav;base64,AAAA' }, { audio: 'data:audio/webm;base64,AA!A' }, { audio: 'data:audio/webm;base64,AAAA=' },
    { audio: 'data:audio/webm;base64,' + Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64') },
    { durationMs: 499 }, { durationMs: 120001 }, { durationMs: 500.5 }, { durationMs: '1000' },
    { clientId: '' }, { clientId: null }, { clientId: '../recording' }, { clientId: 'x'.repeat(129) },
    { replyTo: 42 }, { to: '' }, { audioKey: 'chat-audio/someone-else/stolen.webm' }, { contentType: 'audio/webm' },
  ];
  for (const change of invalid) assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ ...message, data: { ...message.data, ...change } })), null);
  h.bridge.close();
});

test('voice sends preserve attempt IDs, suppress duplicate work and return the server message', async () => {
  const h = harness(), first = deferred(), second = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user' }, requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.thread = () => ({ messages: [], canSend: true });
  h.overrides.sendVoiceMessage = (_to, _audio, _duration, clientId) => clientId === 'voice-1' ? first.promise : second.promise;
  const audio = 'data:audio/webm;base64,' + Buffer.from([26, 69, 223, 163]).toString('base64');
  const request = { type: 'chat.voice', data: { to: 'host-1', audio, durationMs: 1500, clientId: 'voice-1', replyTo: 'question-1' } };
  h.bridge.handle(request); h.bridge.handle(request);
  h.bridge.handle({ ...request, data: { ...request.data, clientId: 'voice-2' } }); await settle();
  assert.equal(h.count('sendVoiceMessage'), 2, 'Only duplicate attempts are suppressed; another recording may proceed');
  assert.deepEqual(h.calls.find(call => call.name === 'sendVoiceMessage').args, ['host-1', audio, 1500, 'voice-1', 'question-1']);
  assert.equal(h.find('chat.voiceSent').length, 0);
  const delivered = { id: 'voice-server-1', mine: true, text: '', time: '9:00 AM', kind: 'voice', audioUrl: 'https://cdn.example.test/voice.webm', durationMs: 1500,
    reply: { id: 'question-1', mine: false, text: '', image: false, voice: true, deleted: false } };
  second.resolve({ ...delivered, id: 'voice-server-2' }); first.resolve(delivered); await settle();
  assert.deepEqual(plain(h.find('chat.voiceSent').find(event => event.data.clientId === 'voice-1').data), { to: 'host-1', clientId: 'voice-1', message: delivered });
  assert.equal(h.find('chat.voiceSent').find(event => event.data.clientId === 'voice-2').data.message.id, 'voice-server-2');
  h.bridge.close();
});

test('voice failures correlate to their recording, respect chat permission and allow the same retry ID', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user' }, requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const audio = 'data:audio/webm;base64,' + Buffer.from([26, 69, 223, 163]).toString('base64');
  const request = { type: 'chat.voice', data: { to: 'host-1', audio, durationMs: 1500, clientId: 'retry-recording' } };
  h.overrides.thread = () => ({ messages: [], canSend: false, sendDisabledReason: 'This conversation is read-only.' });
  h.bridge.handle(request); await settle();
  assert.equal(h.count('sendVoiceMessage'), 0);
  assert.deepEqual(plain(h.find('operation.error').at(-1).data), { message: 'This conversation is read-only.', action: 'chat.voice', to: 'host-1', clientId: 'retry-recording', status: 403 });
  h.overrides.thread = () => ({ messages: [], canSend: true });
  h.bridge.handle({ type: 'chat.open', data: { with: 'host-1' } }); await settle();
  h.overrides.sendVoiceMessage = () => { throw new h.ApiError('Voice upload failed', 503, 'VOICE_UPLOAD_FAILED'); };
  h.bridge.handle(request); await settle();
  assert.deepEqual(plain(h.find('operation.error').at(-1).data), { message: 'Voice upload failed', action: 'chat.voice', to: 'host-1', clientId: 'retry-recording', code: 'VOICE_UPLOAD_FAILED', status: 503 });
  assert.equal(h.find('chat.voiceSent').length, 0);
  h.overrides.sendVoiceMessage = () => ({ id: 'voice-retry-sent', mine: true, text: '', time: '', kind: 'voice', audioUrl: 'https://cdn.example.test/voice.webm', durationMs: 1500 });
  h.bridge.handle(request); await settle();
  assert.equal(h.count('sendVoiceMessage'), 2); assert.equal(h.find('chat.voiceSent').at(-1).data.clientId, 'retry-recording');
  h.bridge.close();
});

test('voice completion and failure from a retired account never reach the next screen', async () => {
  const h = harness(), success = deferred(), failure = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user' }, requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.thread = () => ({ messages: [], canSend: true });
  h.overrides.sendVoiceMessage = (_to, _audio, _duration, clientId) => clientId === 'retired-success' ? success.promise : failure.promise;
  const audio = 'data:audio/webm;base64,' + Buffer.from([26, 69, 223, 163]).toString('base64');
  for (const clientId of ['retired-success', 'retired-failure']) h.bridge.handle({ type: 'chat.voice', data: { to: 'host-1', audio, durationMs: 1500, clientId } });
  await settle(); assert.equal(h.count('sendVoiceMessage'), 2);
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  success.resolve({ id: 'retired-voice', kind: 'voice' }); failure.reject(new h.ApiError('Late failure', 503)); await settle();
  assert.equal(h.find('chat.voiceSent').length, 0);
  assert.equal(h.find('operation.error').filter(event => event.data.action === 'chat.voice').length, 0);
  h.bridge.close();
});

test('replies, edits and deletes reach the server and come back to the screen', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user', isPhoneVerified: true }, requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.thread = () => ({ messages: [], canSend: true });
  h.overrides.sendMessage = () => ({ id: 'reply-1', text: 'Yes!' });
  h.bridge.handle({ type: 'chat.send', data: { to: 'host-1', text: 'Yes!', replyTo: 'question-1' } });
  await settle();
  assert.equal(h.calls.find(call => call.name === 'sendMessage').args[3], 'question-1', 'A reply names the message it answers');
  h.overrides.editMessage = () => ({ _id: 'reply-1', senderId: 'alice', recipientId: 'host-1', text: 'Yes, at 9!', editedAt: '2026-10-17T10:00:00.000Z' });
  h.bridge.handle({ type: 'chat.edit', data: { to: 'host-1', id: 'reply-1', text: 'Yes, at 9!' } });
  await settle();
  const edited = JSON.parse(JSON.stringify(h.find('chat.updated').at(-1).data));
  assert.deepEqual([edited.with, edited.message.id, edited.message.text, edited.message.edited, edited.message.mine], ['host-1', 'reply-1', 'Yes, at 9!', true, true]);
  h.overrides.deleteMessage = () => ({ _id: 'reply-1', senderId: 'alice', recipientId: 'host-1', text: '', deletedAt: '2026-10-17T10:01:00.000Z' });
  h.bridge.handle({ type: 'chat.delete', data: { to: 'host-1', id: 'reply-1', everyone: true } });
  await settle();
  assert.equal(h.find('chat.updated').at(-1).data.message.deleted, true);
  h.bridge.handle({ type: 'chat.delete', data: { to: 'host-1', id: 'other-1', everyone: false } });
  await settle();
  assert.deepEqual(h.calls.filter(call => call.name === 'deleteMessage').map(call => call.args[2]), [true, false]);
  assert.equal(h.find('chat.removed').at(-1).data.id, 'other-1', 'Deleting for me removes it from this screen only');
  for (const message of [{ type: 'chat.edit', data: { to: 'host-1', id: '', text: 'x' } }, { type: 'chat.delete', data: { to: 'host-1', id: 'm', everyone: 'yes' } }, { type: 'chat.send', data: { to: 'host-1', text: 'hi', replyTo: 42 } }])
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify(message)), null, 'Malformed reply, edit and delete messages are refused');
  h.bridge.close();
});

test('match previews a real host without creating a call and media signals stay in native transport', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.matchHost = () => ({ host: { id: 'eligible-host', ratePerMin: 0 } });
  h.bridge.handle({ type: 'call.match', data: { category: 'Music' } });
  await settle();
  assert.equal(h.count('startCall'), 0);
  assert.equal(h.find('call.matched')[0].data.host.id, 'eligible-host');
  h.bridge.handle({ type: 'rtc.signal', data: { callId: 'call-id', description: { type: 'offer', sdp: 'session-description' } } });
  h.bridge.handle({ type: 'stream.ready', data: { streamId: 'stream-id' } });
  await settle();
  assert.equal(h.signals[0][0], 'webrtc:signal'); assert.equal(h.signals.length, 1);
  assert.equal(h.find('operation.error').at(-1).data.code, 'LIVE_STREAMING_DISABLED');
  assert.equal(JSON.stringify(h.posts).includes(tokenPair().accessToken), false);
  h.bridge.close();
});

test('staff verification calls ring applicants and answer through their own endpoints, never the member-call path', async () => {
  const h = harness();
  const plain = value => JSON.parse(JSON.stringify(value));
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const live = h.live.at(-1);
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-1', status: 'ringing' } });
  assert.deepEqual(plain(h.find('verify.incoming').map(post => post.data)), [{ callId: 'verify-1' }]);
  assert.equal(h.count('declineCall'), 0, 'Applicants without host access are not auto-declined');
  h.bridge.handle({ type: 'verify.accept', data: { callId: 'verify-1' } }); await settle();
  assert.equal(h.count('acceptVerificationCall'), 1);
  assert.deepEqual(plain(h.find('verify.connected')[0].data), { callId: 'verify-1', peerId: 'zimi-team', initiator: false, voice: false });
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-1', status: 'accepted' } });
  assert.equal(h.find('verify.ended').length, 0, 'Our own answer does not dismiss the call');
  h.bridge.handle({ type: 'rtc.signal', data: { callId: 'verify-1', description: { type: 'answer', sdp: 'answer-sdp' } } }); await settle();
  assert.equal(h.signals.length, 0, 'Verification signals never use the member-call socket');
  assert.deepEqual(plain(h.calls.find(call => call.name === 'verificationSignal').args), ['verify-1', { description: { type: 'answer', sdp: 'answer-sdp' } }]);
  h.bridge.handle({ type: 'call.end', data: { callId: 'verify-1', reason: 'media_failed' } }); await settle();
  assert.equal(h.count('endVerificationCall'), 1); assert.equal(h.count('endCall'), 0);
  assert.deepEqual(plain(h.find('verify.ended').at(-1).data), { callId: 'verify-1', status: 'failed' });
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-2', status: 'ringing' } });
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-2', status: 'accepted' } });
  assert.deepEqual(plain(h.find('verify.ended').at(-1).data), { callId: 'verify-2', status: 'accepted' }, 'A call answered on another device is dismissed here');
  h.overrides.acceptVerificationCall = () => { throw new h.ApiError('This call is no longer ringing', 409); };
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-3', status: 'ringing' } });
  h.bridge.handle({ type: 'verify.accept', data: { callId: 'verify-3' } }); await settle();
  assert.deepEqual(plain(h.find('verify.ended').at(-1).data), { callId: 'verify-3', status: 'unavailable' });
  h.bridge.handle({ type: 'verify.end', data: { callId: 'verify-3' } }); await settle();
  assert.equal(h.count('endVerificationCall'), 2);
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'verify.accept', data: { callId: '../calls' } })), null);
  h.bridge.close();
});

test('authoritative verification acceptance survives a lost HTTP receipt', async () => {
  const h = harness(), accepted = deferred(), activity = h.load('src/app-update-activity.ts');
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const live = h.live.at(-1);
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-race', status: 'ringing' } });
  h.overrides.acceptVerificationCall = () => accepted.promise;
  h.bridge.handle({ type: 'verify.accept', data: { callId: 'verify-race' } }); await settle();
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-race', status: 'accepted' } }); await settle();
  assert.deepEqual(plain(h.find('verify.connected').map(event => event.data)), [{ callId: 'verify-race', peerId: 'zimi-team', initiator: false, voice: false }]);
  accepted.reject(new h.ApiError('The answer response was interrupted.', 503, 'CONNECTION_INTERRUPTED')); await settle();
  assert.equal(h.find('verify.connected').length, 1, 'HTTP completion cannot duplicate the server-confirmed connection');
  assert.equal(h.find('verify.error').length, 0); assert.equal(h.find('verify.ended').length, 0);
  assert.equal(activity.isUpdateActivityBusy(), true, 'The accepted verification call remains protected');
  h.bridge.close();
});

test('another-device verification acceptance still dismisses a provisional local answer', async () => {
  const h = harness(), accepted = deferred(), activity = h.load('src/app-update-activity.ts');
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const live = h.live.at(-1);
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-other-device', status: 'ringing' } });
  h.overrides.acceptVerificationCall = () => accepted.promise;
  h.bridge.handle({ type: 'verify.accept', data: { callId: 'verify-other-device' } }); await settle();
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-other-device', status: 'accepted' } }); await settle();
  assert.equal(h.find('verify.connected').length, 1, 'The broadcast can provisionally connect while the local answer is pending');
  accepted.reject(new h.ApiError('This call is no longer ringing', 409, 'CALL_ANSWERED_ELSEWHERE')); await settle();
  assert.deepEqual(plain(h.find('verify.ended').at(-1).data), { callId: 'verify-other-device', status: 'accepted' });
  assert.equal(activity.isUpdateActivityBusy(), false, 'A definitive refusal releases the losing device');
  h.bridge.close();
});

test('transient verification accept failure stays retryable and permits a late accepted event', async () => {
  const h = harness(), activity = h.load('src/app-update-activity.ts');
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const live = h.live.at(-1);
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-retry', status: 'ringing' } });
  h.overrides.acceptVerificationCall = () => { throw new h.ApiError("Can't reach BinzoLive. Check your connection and try again.", 0, 'NETWORK_ERROR'); };
  h.bridge.handle({ type: 'verify.accept', data: { callId: 'verify-retry' } }); await settle();
  assert.deepEqual(plain(h.find('verify.error').at(-1).data), { callId: 'verify-retry', message: "Can't reach BinzoLive. Check your connection and try again." });
  assert.equal(h.find('verify.ended').length, 0); assert.equal(activity.isUpdateActivityBusy(), true);
  live.onEvent({ type: 'verify.updated', data: { callId: 'verify-retry', status: 'accepted' } }); await settle();
  assert.equal(h.find('verify.connected').length, 1, 'A late committed acceptance still connects this pending local answer');
  assert.equal(h.find('verify.ended').length, 0);
  h.bridge.close();
});

test('nullable ICE username fragments survive DOM serialization without weakening bounded signal validation', () => {
  const h = harness();
  for (const type of ['rtc.signal', 'stream.signal']) {
    const routing = type === 'rtc.signal' ? { callId: 'call-one' } : { streamId: 'stream-one', to: 'peer-one' };
    const candidate = { candidate: 'candidate:fixture', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: null };
    const parse = changes => h.webMessages.parseWebMessage(JSON.stringify({ type, data: { ...routing, candidate: { ...candidate, ...changes } } }));
    for (const usernameFragment of [undefined, null, 'browser-ice-generation', 'x'.repeat(256)]) {
      const result = parse({ usernameFragment });
      assert.ok(result, 'Valid DOM RTCIceCandidate.toJSON() payload reaches the signaling bridge');
      assert.equal(result.data.candidate.usernameFragment, usernameFragment);
    }
    for (const usernameFragment of [false, 1, {}, [], '', 'x'.repeat(257)]) assert.equal(parse({ usernameFragment }), null);
    for (const changes of [{ candidate: 'x'.repeat(4097) }, { sdpMid: 'x'.repeat(257) }, { sdpMLineIndex: -1 }, { sdpMLineIndex: 101 }, { sdpMLineIndex: .5 }]) assert.equal(parse(changes), null);
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type, data: { ...routing, candidate, description: { type: 'offer', sdp: 'fixture-sdp' } } })), null, 'A signal still carries exactly one SDP or ICE payload');
  }
  h.bridge.close();
});

test('invalid room, payment and oversized media input never reaches privileged dispatch', async () => {
  const h = harness();
  const invalid = [
    { type: 'wallet.checkout', data: { packId: 'pack', idempotencyKey: 'short' } },
    { type: 'stream.start', data: { title: 'Live', category: 'unlisted' } },
    { type: 'rtc.signal', data: { callId: 'call', description: { type: 'offer', sdp: 'x'.repeat(60001) } } },
    { type: 'stream.signal', data: { streamId: 'stream', to: 'host', description: { type: 'answer', sdp: 'sdp' }, candidate: { candidate: '' } } },
    { type: 'notifications.read', data: { ids: [] } },
  ];
  for (const value of invalid) { assert.equal(h.webMessages.parseWebMessage(JSON.stringify(value)), null); h.bridge.handle(value); }
  await settle(); assert.equal(h.calls.length, 0); assert.equal(h.signals.length, 0);
  h.bridge.close();
});

test('fresh Coin checkout uses server financial role for members and every host status', async () => {
  for (const status of ['member', 'approved', 'pending', 'rejected', 'suspended', 'admin']) {
    const h = harness();
    const member = { ...account(), user: { ...account().user, serverRole: 'user' }, requiresOnboarding: false };
    h.overrides.me = () => member;
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    // The fresh read must override a cached member role, including hosts whose
    // presentation role was normalized to sender after approval was removed.
    h.overrides.me = () => status === 'member' ? member : {
      ...approvedAccount(), user: { ...approvedAccount().user, role: status === 'approved' ? 'host' : 'sender',
        serverRole: status === 'admin' ? 'admin' : 'host', hostStatus: status, isVerifiedHost: status === 'approved' },
      verification: status === 'approved' ? 'verified' : 'rejected',
    };
    h.overrides.checkout = () => ({ purchaseId: 'member-order', merchantOrderId: 'member_order', status: 'SUCCESS' });
    const before = h.count('me');
    h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'financial-role-attempt' } });
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(), true, 'Checkout protection begins before its asynchronous role check');
    await settle();
    assert.equal(h.count('me'), before + 1, status + ' rechecks the authenticated server role');
    assert.deepEqual(plain(h.calls.filter(call => call.name === 'me').at(-1).args), [true]);
    assert.equal(h.count('checkout'), status === 'member' ? 1 : 0, status);
    if (status !== 'member') {
      const error = h.find('operation.error').at(-1).data;
      assert.equal(error.action, 'wallet.checkout'); assert.equal(error.status, 403); assert.equal(error.code, 'COINS_MEMBERS_ONLY');
      assert.equal(h.opened.length, 0); assert.equal(h.find('wallet.checkout').length, 0);
    }
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(), false, 'Role rejection/confirmed completion releases its lease');
    h.bridge.close();
  }
});

test('host Diamond wallets, premium checkout, payment methods and historical Coin verification remain available', async () => {
  for (const hostStatus of ['approved', 'pending', 'suspended']) {
    const h = harness(), current = { ...approvedAccount(), user: { ...approvedAccount().user,
      role: hostStatus === 'approved' ? 'host' : 'sender', serverRole: 'host', hostStatus, isVerifiedHost: hostStatus === 'approved' } };
    h.overrides.me = () => current;
    h.overrides.wallet = () => ({ currency: 'diamonds', coins: 99, earningsPaise: 1234, diamondUnits: 61700000, reservedDiamondUnits: 0, diamondScale: 1000000 });
    h.overrides.paymentRoutes = () => ({ mode: 'ROTATION', routeChoice: false, routes: [] });
    h.overrides.checkoutPremium = () => ({ purchaseId: 'theme-order', merchantOrderId: 'theme_order', kind: 'premium', status: 'SUCCESS' });
    h.overrides.verifyPurchase = () => ({ purchaseId: 'historic-order', merchantOrderId: 'historic_order', kind: 'coins', status: 'SUCCESS' });
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.bridge.handle({ type: 'wallet.load', data: {} });
    h.bridge.handle({ type: 'payments.routes.load', data: { requestId: 1 } });
    h.bridge.handle({ type: 'themes.premium.checkout', data: { idempotencyKey: 'host-theme-attempt' } });
    h.bridge.handle({ type: 'wallet.verify', data: { merchantOrderId: 'historic_order' } }); await settle();
    assert.equal(h.find('wallet.balance').at(-1).data.currency, 'diamonds', hostStatus + ' can read their own Diamond balance');
    assert.equal(h.find('wallet.balance').at(-1).data.diamondUnits, 61700000);
    assert.equal(h.count('checkoutPremium'), 1); assert.equal(h.count('paymentRoutes'), 1); assert.equal(h.count('verifyPurchase'), 1);
    assert.equal(h.find('wallet.purchase').at(-1).data.status, 'SUCCESS', 'Prior Coin purchases can still reconcile');
    assert.equal(h.find('operation.error').length, 0); h.bridge.close();
  }
});

test('retired Coin checkout role checks never create orders or deliver stale errors', async () => {
  for (const retirement of ['document', 'session', 'logout']) for (const outcome of ['member', 'host', 'failure']) {
    const h = harness(), pending = deferred();
    h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user' }, requiresOnboarding: false });
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.overrides.me = () => pending.promise;
    h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'retired-role-attempt' } });
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(), true);
    if (retirement === 'document') h.bridge.documentLoading();
    else if (retirement === 'logout') h.bridge.handle({ type: 'auth.logout', data: {} });
    else { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('replacement')); }
    if (outcome === 'failure') pending.reject(new h.ApiError('Retired role lookup failed', 503));
    else pending.resolve(outcome === 'member' ? account() : { ...approvedAccount(), user: { ...approvedAccount().user, serverRole: 'host' } });
    await settle();
    assert.equal(h.count('checkout'), 0, retirement + '/' + outcome);
    assert.equal(h.find('operation.error').length, 0); assert.equal(h.find('wallet.checkout').length, 0); assert.equal(h.opened.length, 0);
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(), false); h.bridge.close();
  }
});

test('Coin orders completing after a document retires persist for their original owner without opening a provider', async () => {
  const h = harness(), pending = deferred();
  h.overrides.me = () => ({ ...account(), user: { ...account().user, serverRole: 'user' }, requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.checkout = () => pending.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'retired-document-order' } }); await settle();
  assert.equal(h.count('checkout'), 1); h.bridge.documentLoading();
  pending.resolve({ purchaseId: 'retired-document', merchantOrderId: 'retired_document_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' }); await settle();
  assert.equal(h.opened.length, 0); assert.equal(h.find('wallet.checkout').length, 0);
  assert.equal((await h.load('src/payment-cache.ts').readPendingPayments('alice'))[0].orderId, 'retired_document_order', 'Uncertain credit remains recoverable for its owner');
  h.bridge.close();
});

test('payment-route messages accept safe dynamic tokens and reject unknown checkout authority fields', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  for (const type of ['wallet.checkout', 'themes.premium.checkout']) {
    const base = { idempotencyKey: 'route-attempt-1', ...(type === 'wallet.checkout' ? { packId: 'pack-id' } : {}) };
    assert.ok(parse({ type, data: base })); assert.ok(parse({ type, data: { ...base, route: 'upi-intent_2' } }));
    for (const patch of [{ route: '' }, { route: 'https://evil.test' }, { route: 'a'.repeat(101) }, { route: null }, { requestedRoute: 'UPI' }, { paymentUrl: 'https://evil.test' }, { pricePaise: 1 }, { userId: 'other' }]) {
      const message = { type, data: { ...base, ...patch } }; assert.equal(parse(message), null); h.bridge.handle(message);
    }
  }
  for (const data of [{}, { requestId: 0 }, { requestId: 1.5 }, { requestId: 1, route: 'UPI' }]) {
    const message = { type: 'payments.routes.load', data }; assert.equal(parse(message), null); h.bridge.handle(message);
  }
  assert.ok(parse({ type: 'payments.routes.load', data: { requestId: 1 } }));
  await settle(); assert.equal(h.calls.length, 0); h.bridge.close();
});

test('payment-route loads correlate latest results and discard stale errors across documents and accounts', async () => {
  const h = harness(), old = deferred(), latest = deferred();
  const catalog = { mode: 'ROTATION', routeChoice: false, routes: [{ route: 'upi-intent_2', pageStyle: 'intent', upiIntent: true, takingPayments: true, currency: 'INR' }] };
  h.overrides.paymentRoutes = () => old.promise;
  h.bridge.handle({ type: 'payments.routes.load', data: { requestId: 1 } });
  h.overrides.paymentRoutes = () => latest.promise;
  h.bridge.handle({ type: 'payments.routes.load', data: { requestId: 2 } });
  latest.resolve(catalog); old.reject(new h.ApiError('Stale failure', 503)); await settle();
  assert.deepEqual(plain(h.find('payments.routes')[0].data), { ...catalog, requestId: 2 }); assert.equal(h.find('operation.error').length, 0);
  h.overrides.paymentRoutes = () => { throw new h.ApiError('Methods unavailable', 503, 'PAYIN_UNAVAILABLE'); };
  h.bridge.handle({ type: 'payments.routes.load', data: { requestId: 3 } }); await settle();
  assert.deepEqual(plain(h.find('operation.error')[0].data), { action: 'payments.routes.load', requestId: 3, message: 'Methods unavailable', status: 503, code: 'PAYIN_UNAVAILABLE' });
  for (const retirement of ['document', 'account']) for (const outcome of ['success', 'failure']) {
    const pending = deferred(); h.overrides.paymentRoutes = () => pending.promise;
    h.bridge.handle({ type: 'payments.routes.load', data: { requestId: 4 } });
    if (retirement === 'document') h.bridge.documentLoading(); else { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('next')); }
    if (outcome === 'success') pending.resolve(catalog); else pending.reject(new h.ApiError('Retired error', 503)); await settle();
    assert.equal(h.find('payments.routes').length, 1); assert.equal(h.find('operation.error').length, 1);
  }
  h.bridge.close();
});

test('coin and premium route selections survive bridge restart and same-key checkout recovery', async () => {
  for (const kind of ['coins', 'premium']) {
    const h = harness(), cache = h.load('src/payment-cache.ts');
    await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    const apiName = kind === 'coins' ? 'checkout' : 'checkoutPremium', verifyName = kind === 'coins' ? 'verifyPurchase' : 'verifyPremium';
    const type = kind === 'coins' ? 'wallet.checkout' : 'themes.premium.checkout', event = kind === 'coins' ? 'wallet.purchase' : 'themes.premium.purchase';
    const message = { type, data: { idempotencyKey: 'route-attempt-1', route: 'upi-intent_2', ...(kind === 'coins' ? { packId: 'pack-id' } : {}) } };
    h.overrides[apiName] = () => ({ purchaseId: 'route-purchase', merchantOrderId: 'route_order', kind, status: 'PENDING', route: 'provider-route_3', pageStyle: 'intent', currency: 'INR' });
    h.bridge.handle(message); h.bridge.handle(message); await settle();
    assert.equal(h.count(apiName), 1);
    assert.deepEqual(plain(h.calls.find(call => call.name === apiName).args), kind === 'coins' ? ['pack-id', 'route-attempt-1', 'upi-intent_2'] : ['route-attempt-1', 'upi-intent_2']);
    const stored = (await cache.readPendingPayments('alice'))[0];
    assert.equal(stored.requestedRoute, 'upi-intent_2'); assert.equal(stored.route, undefined); assert.equal(stored.pageStyle, undefined, 'Provider metadata is never promoted into selection state');
    h.bridge.close(); h.overrides[verifyName] = () => { throw new h.ApiError('Verification unavailable', 503); };
    const restarted = h.bridgeModule.createBridge(message => h.posts.push(message));
    restarted.handle({ type: 'session.resume', data: {} }); await settle();
    const recovery = h.find(event).at(-1).data;
    assert.equal(recovery.requestedRoute, 'upi-intent_2'); assert.equal(recovery.idempotencyKey, 'route-attempt-1'); assert.equal(recovery.route, undefined);
    restarted.handle({ type, data: { ...message.data, route: recovery.requestedRoute, idempotencyKey: recovery.idempotencyKey } }); await settle();
    assert.equal(h.count(apiName), 2); assert.equal(h.calls.filter(call => call.name === apiName).at(-1).args.at(-1), 'upi-intent_2');
    assert.equal(h.find(type).at(-1).data.route, 'provider-route_3'); assert.equal(h.find(type).at(-1).data.requestedRoute, 'upi-intent_2'); restarted.close();
  }
});

test('automatic rotation never pins the provider-selected route in checkout requests or recovery', async () => {
  const h = harness(), cache = h.load('src/payment-cache.ts');
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.paymentRoutes = () => ({ mode: 'ROTATION', routeChoice: false, routes: [] });
  h.bridge.handle({ type: 'payments.routes.load', data: { requestId: 1 } }); await settle();
  h.overrides.checkout = () => ({ purchaseId: 'auto-purchase', merchantOrderId: 'auto_order', status: 'PENDING', route: 'provider-auto_1', pageStyle: 'intent', currency: 'INR' });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'automatic-attempt-1' } }); await settle();
  const args = h.calls.find(call => call.name === 'checkout').args;
  assert.deepEqual(args.slice(0, 2), ['pack-id', 'automatic-attempt-1']); assert.equal(args[2], undefined);
  assert.equal(h.find('wallet.checkout')[0].data.route, 'provider-auto_1'); assert.equal(h.find('wallet.checkout')[0].data.requestedRoute, undefined);
  assert.equal((await cache.readPendingPayments('alice'))[0].requestedRoute, undefined);
  h.bridge.close();
});

test('checkout opens provider outside WebView once and session changes cancel late launches', async () => {
  const h = harness(), pending = deferred();
  h.overrides.checkout = () => pending.promise;
  const checkout = { type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'checkout-attempt-1' } };
  h.bridge.handle(checkout); h.bridge.handle(checkout);
  await settle();
  assert.equal(h.count('checkout'), 1);
  pending.resolve({ purchaseId: 'purchase', merchantOrderId: 'order', paymentUrl: 'https://checkout.example.test/pay', status: 'PENDING' });
  await settle();
  assert.deepEqual(h.opened, ['https://checkout.example.test/pay']);
  assert.equal(h.find('wallet.balance').length, 0, 'Opening payment does not credit coins');
  const late = deferred(); h.overrides.checkout = () => late.promise;
  h.bridge.handle(checkout); h.bridge.handle({ type: 'auth.logout', data: {} });
  late.resolve({ paymentUrl: 'https://checkout.example.test/old' }); await settle();
  assert.equal(h.opened.length, 1);
  h.bridge.close();
});

test('mission and gift rejection never credit or acknowledge success', async () => {
  const h = harness();
  h.overrides.me = () => approvedAccount();
  h.overrides.claimAward = () => { throw new h.ApiError('Mission target has not been reached', 409); };
  h.overrides.sendGift = () => { throw new h.ApiError('Not enough coins', 409); };
  h.bridge.handle({ type: 'awards.claim', data: { task: 'mission-id' } });
  h.bridge.handle({ type: 'gift.send', data: { to: 'host-id', gift: 'gift-id', coins: 10, inCall: false, idempotencyKey: 'gift-attempt-1' } });
  await settle();
  assert.equal(h.find('wallet.balance').length, 0); assert.equal(h.find('awards.claimed').length, 0); assert.equal(h.find('gift.sent').length, 0);
  assert.deepEqual(h.find('operation.error').map(item => item.data.action).sort(), ['awards.claim', 'gift.send']);
  h.bridge.close();
});

test('returning from provider checkout verifies the owned order and credits only the server wallet', async () => {
  const h = harness();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', paymentUrl: 'https://checkout.example.test/pay', status: 'PENDING' });
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', status: 'SUCCESS' });
  h.overrides.wallet = () => ({ coins: 475, earningsPaise: 0 });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1' } });
  await settle();
  h.activities.forEach(listener => listener('background')); await settle(); assert.equal(h.count('verifyPurchase'), 0);
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.calls.find(call => call.name === 'verifyPurchase').args[0], 'binzolive_order');
  assert.equal(h.find('wallet.purchase')[0].data.status, 'SUCCESS');
  assert.equal(h.find('wallet.balance')[0].data.coins, 475);
  h.activities.forEach(listener => listener('active')); await settle(); assert.equal(h.count('verifyPurchase'), 1);
  h.bridge.close(); assert.equal(h.activities.length, 0);
});

test('a confirmed gift stays successful when its independent wallet refresh fails', async () => {
  const h = harness();
  h.overrides.sendGift = () => ({ id: 'transfer-id', coins: 25 });
  h.overrides.wallet = () => { throw new Error('Connection lost'); };
  h.bridge.handle({ type: 'gift.send', data: { to: 'creator-id', gift: 'gift-id', coins: 1, inCall: false, idempotencyKey: 'gift-attempt-1' } });
  await settle();
  assert.deepEqual(plain(h.find('gift.sent')[0].data), { to: 'creator-id', gift: 'gift-id', idempotencyKey: 'gift-attempt-1', id: 'transfer-id', coins: 25 });
  assert.equal(h.find('wallet.balance').length, 0, 'Never infer the balance from the gift price');
  assert.deepEqual(h.find('operation.error').map(item => item.data.action), ['wallet.load']);
  assert.equal(h.find('data.loading').at(-1).data.error, 'Something went wrong. Please try again.');
  h.bridge.close();
});

test('direct gift confirmations retain the canonical persisted receipt and transient animations never synthesize another chat message', async () => {
  const h=harness();h.overrides.me=()=>({...account(),requiresOnboarding:false});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  const message={id:'persisted-gift',mine:true,text:'',time:'10:00',createdAt:'2026-10-30T10:00:00Z',sequence:9,kind:'gift',gift:{giftId:'catalog-gift',transferId:'gift-transfer',name:'Golden Rose',emoji:'rose',mediaUrl:'https://cdn.example.test/rose.webp',coins:75,quantity:3},automated:false,status:'sent'};
  message.gift.durationMs=6400;
  const giftDetails={id:'catalog-gift',transferId:'gift-transfer',quantity:3,name:'Golden Rose',emoji:'rose',mediaUrl:'https://cdn.example.test/rose.webp',coins:75,durationMs:6400};
  h.overrides.sendGift=()=>({id:'gift-transfer',coins:75,message,giftDetails});
  h.overrides.wallet=()=>({coins:425,earningsPaise:0});
  h.bridge.handle({type:'gift.send',data:{to:'actual-recipient',gift:'catalog-gift',coins:99999,inCall:false,idempotencyKey:'direct-gift-receipt'}});await settle();
  const receipt=h.find('gift.sent').at(-1).data;
  assert.equal(receipt.to,'actual-recipient');assert.equal(receipt.coins,75);assert.deepEqual(plain(receipt.message),message);
  assert.deepEqual(plain(receipt.giftDetails),giftDetails,'The web playback layer receives the original animation duration without consulting an edited catalog');
  assert.equal(h.find('wallet.balance').at(-1).data.coins,425,'Balances are read from the server rather than inferred from the gift amount');
  assert.equal(h.find('data.loading').some(event=>event.data.resource==='chats'&&event.data.background),true,'A committed receipt refreshes the real inbox');
  const before=h.find('chat.updated').length;
  h.live[0].onEvent({type:'gift.received',data:{id:'gift-transfer',gift:'Golden Rose',coins:75,from:'host',durationMs:6400}});await settle();
  assert.equal(h.find('gift.received').at(-1).data.durationMs,6400);
  assert.equal(h.find('chat.updated').length,before,'The animation notification never creates a second receipt');
  h.live[0].onEvent({type:'chat.updated',data:{with:'actual-recipient',message}});await settle();
  assert.equal(h.find('chat.updated').at(-1).data.message.id,'persisted-gift','Sender echoes retain the same canonical ID as the HTTP response');h.bridge.close();
});

test('free gifts pass native validation and preserve zero receipts without needing a wallet', async () => {
  const h=harness(),send={type:'gift.send',data:{to:'host',gift:'catalog-gift',coins:0,inCall:false,idempotencyKey:'free-gift-attempt'}};
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify(send)));
  for(const coins of [-1,1.5,'0',null,Infinity])assert.equal(h.webMessages.parseWebMessage(JSON.stringify({...send,data:{...send.data,coins}})),null);
  const message={id:'free-message',mine:true,text:'',time:'10:00',kind:'gift',gift:{giftId:'catalog-gift',transferId:'free-transfer',name:'Free Rose',emoji:'rose',mediaUrl:'https://cdn.example.test/rose.webp',coins:0,quantity:1,durationMs:6400}};
  h.overrides.sendGift=()=>({id:'free-transfer',coins:0,message,giftDetails:{id:'catalog-gift',transferId:'free-transfer',name:'Free Rose',emoji:'rose',mediaUrl:'https://cdn.example.test/rose.webp',coins:0,quantity:1,durationMs:6400}});
  h.overrides.wallet=()=>{throw new Error('A free gift must not need a funded wallet')};
  h.bridge.handle(send);await settle();
  const delivered=h.find('gift.sent').at(-1).data;
  assert.equal(delivered.coins,0);assert.equal(delivered.message.gift.coins,0);assert.equal(delivered.giftDetails.coins,0);assert.equal(delivered.giftDetails.durationMs,6400);
  assert.equal(h.count('wallet'),0);assert.equal(h.find('wallet.balance').length,0);assert.equal(h.find('operation.error').length,0);
  assert.equal(h.count('sendGift'),1,'The zero-priced gift still follows the server-controlled gift endpoint');h.bridge.close();
});

const verificationInput={idempotencyKey:'kyc-attempt-one',legalName:'Payout Tester',panNumber:'ABCDE1234F',payoutType:'bank',bankAccountNumber:'00000123',ifsc:'SBIN0001234',requestId:1};
const configurableCallStatus={rate:50,configurableRate:true,minRate:10,maxRate:100,selectedRate:50,tier:1,earnedCoins:0,next:null,tiers:[],entryFeeCoins:0,entryFeeHoldSeconds:0,earlyEnds:{today:0,limit:2,penaltyCoins:0},visibleDuringCalls:true};
test('host call rate messages validate bounds and save only with fresh creator approval',async()=>{
  const h=harness(),parse=message=>h.webMessages.parseWebMessage(JSON.stringify(message));
  const message={type:'host.callRate.save',data:{rateCoinsPerMinute:50,requestId:1}};assert.ok(parse(message));
  for(const patch of [{rateCoinsPerMinute:0},{rateCoinsPerMinute:1.5},{rateCoinsPerMinute:'50'},{rateCoinsPerMinute:1000001},{requestId:0},{userId:'other'},{approved:true}]){const invalid={...message,data:{...message.data,...patch}};assert.equal(parse(invalid),null);h.bridge.handle(invalid)}await settle();assert.equal(h.calls.length,0);
  h.overrides.me=()=>account();h.bridge.handle(message);await settle();assert.equal(h.count('saveHostCallRate'),0);assert.equal(h.find('host.callRate.error').at(-1).data.status,403);
  h.overrides.me=()=>approvedAccount();const response=deferred();h.overrides.saveHostCallRate=()=>response.promise;h.bridge.handle({...message,data:{...message.data,requestId:2}});h.bridge.handle({...message,data:{...message.data,requestId:2}});await settle();assert.equal(h.count('saveHostCallRate'),1);response.resolve(configurableCallStatus);await settle();assert.equal(h.find('host.callRate.saved').at(-1).data.requestId,2);h.bridge.close();
});
test('host call rate saves invalidate older status reads and isolate retired owners/documents',async()=>{
  const h=harness(),old=deferred();h.overrides.me=()=>approvedAccount();h.overrides.hostCallStatus=()=>old.promise;h.overrides.saveHostCallRate=()=>({...configurableCallStatus,rate:75,selectedRate:75});h.bridge.handle({type:'host.callStatus.load',data:{}});await settle();h.bridge.handle({type:'host.callRate.save',data:{rateCoinsPerMinute:75,requestId:1}});await settle();old.resolve(configurableCallStatus);await settle();assert.equal(h.find('host.callStatus').length,0);assert.equal(h.find('host.callRate.saved').at(-1).data.status.selectedRate,75);h.bridge.close();
  for(const retirement of ['document','account']){const n=harness(),pending=deferred();await n.session.setSessionTokens(tokenPair());n.overrides.me=()=>approvedAccount();n.overrides.saveHostCallRate=()=>pending.promise;n.bridge.handle({type:'host.callRate.save',data:{rateCoinsPerMinute:50,requestId:1}});await settle();if(retirement==='document')n.bridge.documentLoading();else {await n.session.clearToken();await n.session.setSessionTokens(tokenPair('bob'))}pending.resolve(configurableCallStatus);await settle();assert.equal(n.find('host.callRate.saved').length+n.find('host.callRate.error').length,0);n.bridge.close()}
});
const verificationSummary={required:true,kyc:{status:'verified',id:'507f1f77bcf86cd799439071',ownerId:'alice',legalName:'Payout Tester',panMasked:'******234F',payoutAddress:'Bank ending 0123 / SBIN0001234'}};
const verificationQuote={policyVersion:2,grossAmountPaise:50000,tdsPaise:1000,netAmountPaise:49000,tdsPercent:2,diamondUnits:2500000000,settingsVersionId:'507f1f77bcf86cd799439072',kycId:verificationSummary.kyc.id,payoutAddress:verificationSummary.kyc.payoutAddress};
const reviewedPayout=(requestId=1)=>({type:'payout.request',data:{...payoutMessage(requestId).data,payoutAddress:verificationQuote.payoutAddress,quote:{settingsVersionId:verificationQuote.settingsVersionId,kycId:verificationQuote.kycId,netAmountPaise:49000,diamondUnits:verificationQuote.diamondUnits}}});

test('payout verification messages restrict private input and bind all four quote proof fields', async()=>{
  const h=harness(),parse=message=>h.webMessages.parseWebMessage(JSON.stringify(message));
  assert.ok(parse({type:'payout.kyc.submit',data:verificationInput}));assert.ok(parse({type:'payout.kyc.load',data:{requestId:1}}));assert.ok(parse({type:'payout.quote.load',data:{amountPaise:50000,requestId:1}}));assert.ok(parse(reviewedPayout()));
  for(const patch of [{panNumber:'abcde1234f'},{bankAccountNumber:123456},{bankAccountNumber:'0'.repeat(25)},{userId:'other'},{status:'verified'},{requestId:0},{payoutType:'upi',upiId:'abc@bank'}]){
    const message={type:'payout.kyc.submit',data:{...verificationInput,...patch}};assert.equal(parse(message),null);h.bridge.handle(message);
  }
  for(const quote of [{...reviewedPayout().data.quote,diamondUnits:undefined},{...reviewedPayout().data.quote,diamondUnits:-1},{...reviewedPayout().data.quote,ownerId:'other'}])assert.equal(parse({type:'payout.request',data:{...reviewedPayout().data,quote}}),null);
  await settle();assert.equal(h.calls.length,0);h.bridge.close();
});

test('payout KYC preparation requires fresh host identity without granting withdrawal approval',async()=>{
  for(const status of ['approved','pending','rejected','suspended','member']){
    const h=harness();h.overrides.me=()=>status==='member'?account():{...approvedAccount(),user:{...approvedAccount().user,serverRole:'host',hostStatus:status,isVerifiedHost:status==='approved'},verification:status==='approved'?'verified':'rejected'};
    h.overrides.payoutKyc=()=>verificationSummary;h.overrides.submitPayoutKyc=()=>({...verificationSummary,kyc:{...verificationSummary.kyc,status:'pending'}});
    h.bridge.handle({type:'payout.kyc.load',data:{requestId:1}});await settle();
    h.bridge.handle({type:'payout.kyc.submit',data:{...verificationInput,requestId:2}});await settle();
    assert.equal(h.count('me'),2,status+' always revalidates identity');assert.equal(h.count('payoutKyc'),status==='member'?0:1);assert.equal(h.count('submitPayoutKyc'),status==='member'?0:1);
    assert.equal(h.count('requestPayout'),0);assert.equal(h.disk.has('zimi.payouts.v1.alice'),false,'PAN input never enters durable payout storage');
    if(status!=='member')assert.equal(h.find('payout.kyc.submitted').at(-1).data.requestId,2);h.bridge.close();
  }
});

test('payout KYC callbacks isolate newest reads, owned documents and generic private errors',async()=>{
  const h=harness(),old=deferred(),latest=deferred();h.overrides.me=()=>approvedAccount();h.overrides.payoutKyc=()=>h.count('payoutKyc')===1?old.promise:latest.promise;
  h.bridge.handle({type:'payout.kyc.load',data:{requestId:1}});await settle();h.bridge.handle({type:'payout.kyc.load',data:{requestId:2}});await settle();latest.resolve(verificationSummary);await settle();old.resolve(verificationSummary);await settle();
  assert.deepEqual(h.find('payout.kyc.loaded').map(item=>item.data.requestId),[2]);
  h.overrides.submitPayoutKyc=()=>{throw new h.ApiError('Rejected PAN ABCDE1234F / bank 00000123',400)};h.bridge.handle({type:'payout.kyc.submit',data:{...verificationInput,requestId:3}});await settle();assert.doesNotMatch(JSON.stringify(h.find('payout.kyc.error')),/ABCDE1234F|00000123/);h.bridge.close();
  for(const retirement of ['document','account']){
    const n=harness(),pending=deferred();await n.session.setSessionTokens(tokenPair());n.overrides.me=()=>approvedAccount();n.overrides.submitPayoutKyc=()=>pending.promise;n.bridge.handle({type:'payout.kyc.submit',data:verificationInput});await settle();
    if(retirement==='document')n.bridge.documentLoading();else {await n.session.clearToken();await n.session.setSessionTokens(tokenPair('bob'))}
    pending.resolve(verificationSummary);await settle();assert.equal(n.find('payout.kyc.submitted').length+n.find('payout.kyc.error').length,0);n.bridge.close();
  }
});

test('withdrawal quotes require approval, exact amount and latest owned response',async()=>{
  const h=harness(),old=deferred(),latest=deferred();h.overrides.me=()=>approvedAccount();h.overrides.withdrawalQuote=()=>h.count('withdrawalQuote')===1?old.promise:latest.promise;
  h.bridge.handle({type:'payout.quote.load',data:{amountPaise:50000,requestId:1}});await settle();h.bridge.handle({type:'payout.quote.load',data:{amountPaise:50000,requestId:2}});await settle();latest.resolve(verificationQuote);await settle();old.resolve(verificationQuote);await settle();assert.deepEqual(h.find('payout.quote.loaded').map(item=>item.data.requestId),[2]);
  h.overrides.withdrawalQuote=()=>({...verificationQuote,grossAmountPaise:50001});h.bridge.handle({type:'payout.quote.load',data:{amountPaise:50000,requestId:3}});await settle();assert.equal(h.find('payout.quote.error').at(-1).data.requestId,3);
  h.overrides.me=()=>account();h.bridge.handle({type:'payout.quote.load',data:{amountPaise:50000,requestId:4}});await settle();assert.equal(h.count('withdrawalQuote'),3);h.bridge.close();
});

test('reviewed withdrawal recovery preserves proof and rejects mismatched asset or tax receipts',async()=>{
  const h=harness();h.overrides.me=()=>approvedAccount();h.overrides.requestPayout=()=>{throw new h.ApiError('Interrupted',503)};
  h.bridge.handle(reviewedPayout());await settle();const saved=JSON.parse(h.disk.get('zimi.payouts.v1.alice'));assert.deepEqual(saved.quote,reviewedPayout().data.quote);
  const changed=reviewedPayout(2);changed.data.quote.diamondUnits++;h.bridge.handle(changed);await settle();assert.equal(h.count('requestPayout'),1);assert.equal(h.find('payout.error').at(-1).data.code,'PAYOUT_PENDING_RECOVERY');
  h.overrides.requestPayout=()=>({...payoutReceipt(),payoutAddress:verificationQuote.payoutAddress,netAmountPaise:49000,diamondUnits:1});h.bridge.handle(reviewedPayout(3));await settle();assert.equal(h.find('payout.requested').length,0);assert.ok(h.disk.has('zimi.payouts.v1.alice'));
  h.overrides.payouts=()=>({items:[{...payoutReceipt(),payoutAddress:verificationQuote.payoutAddress,idempotencyKey:saved.idempotencyKey,netAmountPaise:1,diamondUnits:saved.quote.diamondUnits}],total:1,page:1,limit:20});h.bridge.handle({type:'payout.load',data:{requestId:4}});await settle();assert.equal(h.find('payout.loaded').at(-1).data.recovered,null);
  h.overrides.requestPayout=()=>({...payoutReceipt(),payoutAddress:verificationQuote.payoutAddress,netAmountPaise:49000,diamondUnits:verificationQuote.diamondUnits});h.bridge.handle(reviewedPayout(5));await settle();assert.equal(h.find('payout.requested').length,1);assert.equal(h.disk.has('zimi.payouts.v1.alice'),false);h.bridge.close();
});

test('only matching committed no-reservation proof unlocks uncertain withdrawal recovery',async()=>{
  for(const scenario of ['generic','wrong-key','wrong-code','delete-failure','proof']){
    const h=harness();h.overrides.me=()=>approvedAccount();h.overrides.requestPayout=()=>{throw new h.ApiError('Interrupted',503)};h.bridge.handle(reviewedPayout());await settle();
    const proof={noReservation:true,idempotencyKey:scenario==='wrong-key'?'another-attempt-key':reviewedPayout().data.idempotencyKey};
    h.overrides.requestPayout=()=>{throw new h.ApiError('Review again',409,scenario==='wrong-code'?'OTHER':scenario==='generic'?undefined:'PAYOUT_QUOTE_STALE',undefined,undefined,scenario==='generic'?undefined:proof)};
    if(scenario==='delete-failure')h.overrides.deleteStorage=()=>{throw new Error('Storage locked')};h.bridge.handle(reviewedPayout(2));await settle();
    assert.equal(h.find('payout.error').at(-1).data.noReservation,scenario==='proof'?true:undefined,scenario);assert.equal(h.disk.has('zimi.payouts.v1.alice'),scenario!=='proof',scenario);h.bridge.close();
  }
});
test('local session-change errors after a possibly committed withdrawal retain its recovery key',async()=>{
  for(const retirement of ['none','document','account']){
    const h=harness(),pending=deferred();await h.session.setSessionTokens(tokenPair());h.overrides.me=()=>approvedAccount();h.overrides.requestPayout=()=>pending.promise;h.bridge.handle(reviewedPayout());await settle();assert.ok(h.disk.has('zimi.payouts.v1.alice'));
    if(retirement==='document')h.bridge.documentLoading();else if(retirement==='account'){await h.session.clearToken();await h.session.setSessionTokens(tokenPair('bob'))}
    pending.reject(new h.ApiError('Your session changed. Please try again.',401,'SESSION_CHANGED'));await settle();assert.ok(h.disk.has('zimi.payouts.v1.alice'),retirement+' preserves owned uncertain financial intent');
    if(retirement!=='none')assert.equal(h.find('payout.error').length,0);h.bridge.close();
  }
});

test('withdrawal messages reject legacy amounts, malformed requests and extra authority fields', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  const invalidWrites = [{ coins: 100, upi: 'creator@upi' }, ...[
    { amountPaise: 0 }, { amountPaise: 1.5 }, { amountPaise: '50000' }, { amountPaise: Number.MAX_SAFE_INTEGER+1 },
    { payoutAddress: '  ' }, { payoutAddress: 'ab' }, { payoutAddress: 'x'.repeat(201) },
    { idempotencyKey: 'short' }, { idempotencyKey: 'invalid/key' }, { idempotencyKey: 'x'.repeat(101) },
    { requestId: undefined }, { requestId: 0 }, { requestId: 1.5 }, { userId: 'someone-else' }, { coins: 100 },
  ].map(patch => ({ ...payoutMessage().data, ...patch }))];
  const invalidReads = [{}, { requestId: 0 }, { requestId: 1.5 }, { requestId: 1, page: 0 }, { requestId: 1, page: 1.5 }, { requestId: 1, userId: 'other' }, { requestId: 1, limit: 100 }];
  for (const [type, rows] of [['payout.request', invalidWrites], ['payout.load', invalidReads]]) for (const data of rows) {
    const message = { type, data }; assert.equal(parse(message), null, JSON.stringify(message)); h.bridge.handle(message);
  }
  assert.ok(parse(payoutMessage())); assert.ok(parse({ type: 'payout.load', data: { requestId: 2, page: 2 } }));
  assert.ok(parse({...payoutMessage(),data:{...payoutMessage().data,amountPaise:150000000}}),'Policy whole balances may exceed the former partial-withdrawal cap');
  await settle(); assert.equal(h.calls.length, 0, 'Malformed messages never reach account checks or payout APIs'); h.bridge.close();
});

test('diamond statistics messages reject invalid dates and user authority fields', async () => {
  const h=harness(),message={type:'diamonds.statistics.load',data:{period:'daily',requestId:1}};
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify(message)));
  for(const patch of [{period:'all'},{date:'2026-02-30'},{date:'2026-01-01T00:00:00Z'},{requestId:0},{userId:'someone-else'}]){
    const invalid={...message,data:{...message.data,...patch}};assert.equal(h.webMessages.parseWebMessage(JSON.stringify(invalid)),null);h.bridge.handle(invalid);
  }
  await settle();assert.equal(h.calls.length,0);h.bridge.close();
});

test('diamond statistics revalidate hosts and isolate the newest period request', async () => {
  const h=harness(),old=deferred(),latest=deferred();h.overrides.me=()=>approvedAccount();
  h.overrides.diamondStatistics=period=>period==='daily'?old.promise:latest.promise;
  h.bridge.handle({type:'diamonds.statistics.load',data:{period:'daily',requestId:1}});await settle();
  h.bridge.handle({type:'diamonds.statistics.load',data:{period:'weekly',date:'2026-11-04',requestId:2}});await settle();
  latest.resolve({period:'weekly',buckets:[],totalDiamondUnits:7});await settle();old.reject(new h.ApiError('Old read failed',503));await settle();
  assert.equal(h.find('diamonds.statistics.loaded').length,1);assert.equal(h.find('diamonds.statistics.loaded')[0].data.requestId,2);assert.equal(h.find('diamonds.statistics.error').length,0);
  h.overrides.me=()=>account();h.bridge.handle({type:'diamonds.statistics.load',data:{period:'monthly',requestId:3}});await settle();
  assert.equal(h.count('diamondStatistics'),2,'Members cannot read host statistics');assert.equal(h.find('diamonds.statistics.error').at(-1).data.requestId,3);h.bridge.close();
});

test('retired diamond statistics never reach a new document or account', async () => {
  for(const retirement of ['document','account'])for(const stage of ['approval','result']){
    const h=harness(),pending=deferred();await h.session.setSessionTokens(tokenPair());h.overrides.me=()=>stage==='approval'?pending.promise:approvedAccount();h.overrides.diamondStatistics=()=>pending.promise;
    h.bridge.handle({type:'diamonds.statistics.load',data:{period:'daily',requestId:1}});await settle();
    if(retirement==='document')h.bridge.documentLoading();else {await h.session.clearToken();await h.session.setSessionTokens(tokenPair('new'))}
    pending.resolve(stage==='approval'?approvedAccount():{period:'daily',buckets:[],totalDiamondUnits:123});await settle();
    assert.equal(h.find('diamonds.statistics.loaded').length+h.find('diamonds.statistics.error').length,0);assert.equal(h.count('diamondStatistics'),stage==='approval'?0:1);h.bridge.close();
  }
});

test('withdrawal history remains available after revocation while new submissions revalidate approval', async () => {
  const h = harness(); h.overrides.me = () => approvedAccount();
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.me = () => ({ ...approvedAccount(), user: { ...approvedAccount().user, hostStatus: 'suspended' } });
  const checks = h.count('me');
  h.bridge.handle({ type: 'payout.load', data: { requestId: 5 } }); h.bridge.handle(payoutMessage(6)); await settle();
  assert.ok(h.count('me') > checks, 'Cached approval cannot authorize a new withdrawal action');
  assert.equal(h.count('payouts'), 1); assert.equal(h.count('requestPayout'), 0);
  assert.equal(h.find('payout.loaded').length, 1);
  assert.deepEqual(h.find('payout.error').map(event => event.data.action), ['payout.request']);
  assert.equal(h.find('payout.requested').length, 0); h.bridge.close();
});

test('a pending withdrawal account check cannot undo a newer host revocation', async () => {
  for (const action of ['load', 'request']) {
    const h = harness(), earlier = deferred(), revoked = deferred();
    await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.overrides.me = () => earlier.promise;
    h.bridge.handle(action === 'request' ? payoutMessage() : { type: 'payout.load', data: { requestId: 1 } });
    h.overrides.me = () => revoked.promise;
    h.live[0].onEvent({ type: 'verification.status', data: { status: 'rejected', hostStatus: 'suspended' } });
    earlier.resolve(approvedAccount()); await settle();
    assert.equal(h.find('host.access').at(-1).data.approved, false, 'Payout authentication cannot restore stale host permission');
    assert.equal(h.count('requestPayout'), 0);
    assert.equal(h.count('payouts'), action === 'load' ? 1 : 0, 'Owned history remains readable during revocation');
    revoked.resolve({ ...account(), user: { ...account().user, hostStatus: 'suspended' } }); await settle(); h.bridge.close();
  }
});

test('withdrawal history keeps only the newest request and correlates failures', async () => {
  const h = harness(), old = deferred(), latest = deferred(); h.overrides.me = () => approvedAccount();
  h.overrides.payouts = page => page === 1 ? old.promise : latest.promise;
  h.bridge.handle({ type: 'payout.load', data: { page: 1, requestId: 1 } }); await settle();
  h.bridge.handle({ type: 'payout.load', data: { page: 2, requestId: 2 } }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'payouts').map(call => call.args)), [[1], [2]]);
  latest.resolve({ items: [payoutReceipt('latest')], total: 21, page: 2, limit: 20 }); await settle();
  old.reject(new h.ApiError('Stale history failed', 503)); await settle();
  assert.equal(h.find('payout.loaded').length, 1); assert.equal(h.find('payout.loaded')[0].data.requestId, 2);
  assert.equal(h.find('payout.loaded')[0].data.items[0].id, 'latest'); assert.equal(h.find('payout.error').length, 0);
  h.overrides.payouts = () => { throw new h.ApiError('History unavailable', 503, 'TEMPORARY'); };
  h.bridge.handle({ type: 'payout.load', data: { requestId: 3 } }); await settle();
  assert.deepEqual(plain(h.find('payout.error')[0].data), { action: 'payout.load', requestId: 3, message: 'History unavailable', code: 'TEMPORARY', status: 503 }); h.bridge.close();
});

test('withdrawal submission serializes clicks, preserves retry keys and survives wallet refresh failure', async () => {
  const h = harness(), pending = deferred(); h.overrides.me = () => approvedAccount();
  h.overrides.requestPayout = () => { throw new h.ApiError('Connection lost', 503, 'TEMPORARY'); };
  h.bridge.handle(payoutMessage(7)); await settle();
  assert.deepEqual(plain(h.find('payout.error')[0].data), { action: 'payout.request', requestId: 7, idempotencyKey: 'withdrawal-attempt-1', message: 'Connection lost', code: 'TEMPORARY', status: 503 });
  assert.equal(h.count('wallet'), 0); assert.equal(h.find('payout.requested').length, 0);
  h.overrides.requestPayout = () => pending.promise;
  h.overrides.wallet = () => { throw new h.ApiError('Balance unavailable', 503); };
  const retry = payoutMessage(8); retry.data.payoutAddress = '  creator@upi  ';
  h.bridge.handle(retry); h.bridge.handle(retry);
  h.bridge.handle({ type: 'payout.request', data: { ...payoutMessage(9).data, idempotencyKey: 'different-attempt-2' } }); await settle();
  assert.equal(h.count('requestPayout'), 2, 'One failed attempt plus one retry; duplicate or competing clicks cannot submit again');
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'requestPayout').map(call => call.args)), [[50000, 'creator@upi', 'withdrawal-attempt-1'], [50000, 'creator@upi', 'withdrawal-attempt-1']], 'Retries use the exact normalized durable destination and idempotency key');
  pending.resolve(payoutReceipt()); await settle();
  assert.deepEqual(plain(h.find('payout.requested')[0].data), { payout: payoutReceipt(), requestId: 8 });
  assert.equal(h.find('payout.error').length, 1, 'Wallet failure does not turn a committed withdrawal into a failed request');
  assert.equal(h.find('wallet.balance').length, 0); assert.equal(h.find('operation.error').at(-1).data.action, 'wallet.load'); h.bridge.close();
});

test('a committed withdrawal retires history fetched before the balance reservation', async () => {
  const h = harness(), history = deferred(); h.overrides.me = () => approvedAccount();
  h.overrides.payouts = () => history.promise; h.overrides.requestPayout = () => payoutReceipt();
  h.overrides.wallet = () => ({ coins: 5, earningsPaise: 50000, reservedPaise: 50000, minimumWithdrawalPaise: 50000, withdrawalsEnabled: true });
  h.bridge.handle({ type: 'payout.load', data: { requestId: 1 } }); await settle();
  h.bridge.handle(payoutMessage(2)); await settle();
  history.resolve({ items: [], total: 0, page: 1, limit: 20 }); await settle();
  assert.equal(h.find('payout.loaded').length, 0, 'A pre-submission empty history cannot erase the confirmed receipt');
  assert.equal(h.find('payout.requested').length, 1);
  assert.deepEqual(plain(h.find('wallet.balance').at(-1).data), { coins: 5, earningsPaise: 50000, reservedPaise: 50000, minimumWithdrawalPaise: 50000, withdrawalsEnabled: true }); h.bridge.close();
});

test('retired withdrawal authorization cannot begin a read or a financial mutation', async () => {
  for (const retirement of ['document', 'account']) for (const action of ['load', 'request']) {
    const h = harness(), approval = deferred(); await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approval.promise;
    h.bridge.handle(action === 'request' ? payoutMessage() : { type: 'payout.load', data: { requestId: 1 } }); await settle();
    if (retirement === 'document') h.bridge.documentLoading(); else { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('new')); }
    approval.resolve(approvedAccount()); await settle();
    assert.equal(h.count('payouts') + h.count('requestPayout'), 0, `${retirement} retires pending payout ${action} authorization`);
    assert.equal(h.find('payout.error').length, 0); h.bridge.close();
  }
});

test('late payout receipts, history and errors never reach a replacement document or account', async () => {
  for (const retirement of ['document', 'account']) for (const action of ['load', 'request']) for (const outcome of ['success', 'failure']) {
    const h = harness(), pending = deferred(); await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
    h.overrides[action === 'request' ? 'requestPayout' : 'payouts'] = () => pending.promise;
    h.bridge.handle(action === 'request' ? payoutMessage() : { type: 'payout.load', data: { requestId: 1 } }); await settle();
    assert.equal(h.count(action === 'request' ? 'requestPayout' : 'payouts'), 1);
    if (retirement === 'document') h.bridge.documentLoading(); else { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('new')); }
    if (outcome === 'failure') pending.reject(new h.ApiError('Retired failure', 503));
    else pending.resolve(action === 'request' ? payoutReceipt() : { items: [payoutReceipt()], total: 1, page: 1, limit: 20 });
    await settle();
    assert.equal(h.find('payout.requested').length + h.find('payout.loaded').length + h.find('payout.error').length, 0, `${retirement} hides stale ${action} ${outcome}`);
    assert.equal(h.count('wallet'), 0, 'An old receipt cannot refresh the next identity wallet'); h.bridge.close();
  }
});

test('durable withdrawal recovery survives bridge restart and host revocation without authorizing new attempts', async () => {
  const h = harness(); h.overrides.me = () => approvedAccount();
  h.overrides.requestPayout = () => {
    assert.deepEqual(JSON.parse(h.disk.get('zimi.payouts.v1.alice')), { amountPaise: 50000, payoutAddress: 'creator@upi', idempotencyKey: 'withdrawal-attempt-1' }, 'The attempt is durable before any POST');
    throw new h.ApiError('Connection interrupted', 503);
  };
  h.bridge.handle(payoutMessage()); await settle();
  assert.equal(h.count('requestPayout'), 1); assert.ok(h.disk.has('zimi.payouts.v1.alice'));
  h.bridge.close();
  const revoked = { ...approvedAccount(), user: { ...approvedAccount().user, hostStatus: 'suspended', isVerifiedHost: false }, verification: 'rejected' };
  h.overrides.me = () => revoked;
  const restarted = h.bridgeModule.createBridge(message => h.posts.push(message));
  restarted.handle({ type: 'payout.load', data: { requestId: 2 } }); await settle();
  assert.equal(h.find('payout.loaded').at(-1).data.pending.idempotencyKey, 'withdrawal-attempt-1');
  restarted.handle({ type: 'payout.request', data: { ...payoutMessage(3).data, idempotencyKey: 'unrelated-attempt-2' } }); await settle();
  assert.equal(h.count('requestPayout'), 1, 'An existing pending key cannot authorize another withdrawal');
  assert.equal(h.find('payout.error').at(-1).data.code, 'PAYOUT_PENDING_RECOVERY');
  h.overrides.requestPayout = () => ({ ...payoutReceipt(), idempotencyKey: 'withdrawal-attempt-1' });
  restarted.handle(payoutMessage(4)); await settle();
  assert.equal(h.count('requestPayout'), 2, 'The owning account may explicitly replay only the durable attempt after revocation');
  assert.equal(h.find('payout.requested').at(-1).data.requestId, 4); assert.equal(h.disk.has('zimi.payouts.v1.alice'), false);
  restarted.handle({ type: 'payout.request', data: { ...payoutMessage(5).data, idempotencyKey: 'new-withdrawal-3' } }); await settle();
  assert.equal(h.count('requestPayout'), 2, 'Reconciliation never restores permission to start a new withdrawal');
  assert.equal(h.find('payout.error').at(-1).data.status, 403); restarted.close();
});

test('withdrawal history reconciles only matching durable terms and keeps other accounts isolated', async () => {
  const h = harness(); h.overrides.me = () => account();
  const pending = { amountPaise: 50000, payoutAddress: 'creator@upi', idempotencyKey: 'withdrawal-attempt-1' };
  h.disk.set('zimi.payouts.v1.alice', JSON.stringify(pending));
  h.disk.set('zimi.payouts.v1.bob', JSON.stringify({ ...pending, idempotencyKey: 'bob-withdrawal-1' }));
  h.overrides.payouts = () => ({ items: [{ ...payoutReceipt(), amountPaise: 60000, idempotencyKey: pending.idempotencyKey }], total: 1, page: 1, limit: 20 });
  h.bridge.handle({ type: 'payout.load', data: { requestId: 1 } }); await settle();
  assert.equal(h.find('payout.loaded').at(-1).data.recovered, null); assert.ok(h.disk.has('zimi.payouts.v1.alice'));
  h.overrides.payouts = () => ({ items: [{ ...payoutReceipt(), idempotencyKey: pending.idempotencyKey }], total: 1, page: 1, limit: 20 });
  h.bridge.handle({ type: 'payout.load', data: { requestId: 2 } }); await settle();
  const loaded = h.find('payout.loaded').at(-1).data;
  assert.equal(loaded.pending, null); assert.equal(loaded.recovered.id, 'payout-1');
  assert.equal(h.disk.has('zimi.payouts.v1.alice'), false); assert.ok(h.disk.has('zimi.payouts.v1.bob'));
  assert.equal(h.count('requestPayout'), 0, 'History reconciliation never submits a financial mutation'); h.bridge.close();
});

test('withdrawals cannot submit before durable storage succeeds or after its document retires', async () => {
  const h = harness(), writing = deferred(); h.overrides.me = () => approvedAccount();
  h.overrides.setStorage = key => key === 'zimi.payouts.v1.alice' ? writing.promise : undefined;
  h.bridge.handle(payoutMessage()); await settle();
  assert.equal(h.count('requestPayout'), 0, 'The POST waits for the actual secure-storage write');
  h.bridge.documentLoading(); writing.resolve(); await settle();
  assert.equal(h.count('requestPayout'), 0);
  assert.ok(h.disk.has('zimi.payouts.v1.alice'), 'A retired document cannot erase an intent another document may already be recovering');
  h.bridge.close();
  for (const failure of ['read', 'write', 'malformed']) {
    const blocked = harness(); blocked.overrides.me = () => approvedAccount();
    if (failure === 'read') blocked.overrides.getStorage = key => { if (key.startsWith('zimi.payouts.')) throw new Error('Read unavailable'); };
    else if (failure === 'write') blocked.overrides.setStorage = key => { if (key.startsWith('zimi.payouts.')) throw new Error('Write unavailable'); };
    else blocked.disk.set('zimi.payouts.v1.alice', '{corrupt');
    blocked.bridge.handle(payoutMessage()); await settle();
    assert.equal(blocked.count('requestPayout'), 0, `${failure} recovery failure must block a fresh mutation`);
    assert.equal(blocked.find('payout.error').length, 1); blocked.bridge.close();
  }
});

test('gift retries share one request while distinct attempts retain their own acknowledgments', async () => {
  const h = harness(), first = deferred(), second = deferred();
  h.overrides.sendGift = to => to === 'first-host' ? first.promise : second.promise;
  const send = { type: 'gift.send', data: { to: 'first-host', gift: 'gift-1', coins: 10, inCall: false, idempotencyKey: 'gift-attempt-1' } };
  h.bridge.handle(send); h.bridge.handle(send);
  h.bridge.handle({ type: 'gift.send', data: { ...send.data, to: 'second-host', gift: 'gift-2', idempotencyKey: 'gift-attempt-2' } });
  assert.equal(h.count('sendGift'), 2);
  second.resolve({ id: 'transfer-2', coins: 30 }); await settle();
  first.resolve({ id: 'transfer-1', coins: 20 }); await settle();
  assert.deepEqual(h.find('gift.sent').map(item => [item.data.to, item.data.gift, item.data.idempotencyKey, item.data.coins]), [['second-host', 'gift-2', 'gift-attempt-2', 30], ['first-host', 'gift-1', 'gift-attempt-1', 20]]);
  h.bridge.close();
});

test('gift call identity stays bound across another active call and the committed socket can beat HTTP', async()=>{
  const h=harness(),pending=deferred();h.overrides.me=()=>({...account(),requiresOnboarding:false});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.overrides.startCall=()=>({callId:'newer-call'});h.bridge.handle({type:'call.start',data:{to:'host',voice:false}});await settle();
  const send={type:'gift.send',data:{to:'host',gift:'catalog-gift',coins:25,inCall:true,callId:'origin-call',idempotencyKey:'bound-gift-attempt'}};
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify(send)));
  for(const patch of [{callId:123},{callId:null},{callId:'../call'},{inCall:false},{streamId:'stream'}])assert.equal(h.webMessages.parseWebMessage(JSON.stringify({...send,data:{...send.data,...patch}})),null,'Malformed or mixed call/stream authority is rejected');
  h.overrides.sendGift=()=>pending.promise;h.bridge.handle(send);h.bridge.handle(send);
  assert.equal(h.count('sendGift'),1);assert.equal(h.calls.find(call=>call.name==='sendGift').args[3],'origin-call','A newer active call cannot rewrite an immutable retry payload');
  const receipt={to:'host',gift:'catalog-gift',idempotencyKey:'bound-gift-attempt',id:'committed-transfer',coins:25,callId:'origin-call',scope:'call',createdAt:'2026-11-03T11:00:00Z'};
  h.live[0].onEvent({type:'gift.sent',data:receipt});await settle();assert.equal(h.find('gift.sent').length,1,'Committed playback is forwarded while the HTTP response is unresolved');
  pending.resolve({id:receipt.id,coins:25,callId:receipt.callId,scope:'call',createdAt:receipt.createdAt});await settle();
  assert.equal(h.find('gift.sent').length,2);assert.deepEqual(h.find('gift.sent').map(event=>[event.data.id,event.data.callId]),[['committed-transfer','origin-call'],['committed-transfer','origin-call']],'Both transports preserve the same transfer/call identity for visual deduplication');h.bridge.close();
});

test('disabled live gifting suppresses sender committed stream events as well as recipient events',async()=>{
  const h=harness();h.overrides.me=()=>({...account(),requiresOnboarding:false});await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.live[0].onEvent({type:'gift.sent',data:{id:'stream-transfer',to:'host',gift:'gift',coins:25,idempotencyKey:'stream-attempt',scope:'stream',streamId:'room',message:null}});
  h.live[0].onEvent({type:'gift.received',data:{id:'stream-transfer',from:'member',gift:'Gift',coins:25,scope:'stream',streamId:'room'}});
  assert.equal(h.find('gift.sent').length,0);assert.equal(h.find('gift.received').length,0);h.bridge.close();
});

test('gift failures carry their own attempt and insufficient-coin code without confirming a spend', async () => {
  const h = harness();
  h.overrides.sendGift = () => { throw new h.ApiError('Not enough coins', 409, 'INSUFFICIENT_COINS'); };
  const send = { type: 'gift.send', data: { to: 'host-id', gift: 'gift-id', coins: 10, inCall: false, idempotencyKey: 'gift-attempt-1' } };
  h.bridge.handle(send); await settle();
  assert.deepEqual(plain(h.find('operation.error')[0].data), { action: 'gift.send', message: 'Not enough coins', to: 'host-id', gift: 'gift-id', idempotencyKey: 'gift-attempt-1', status: 409, code: 'INSUFFICIENT_COINS' });
  assert.equal(h.find('gift.sent').length, 0); assert.equal(h.count('wallet'), 0);
  const pending = deferred(); h.overrides.sendGift = () => pending.promise;
  h.bridge.handle(send); h.bridge.handle({ type: 'auth.logout', data: {} });
  pending.resolve({ id: 'retired-transfer', coins: 10 }); await settle();
  assert.equal(h.find('gift.sent').length, 0, 'A response from a signed-out identity cannot affect the next account');
  h.bridge.close();
});

test('completed checkout retries update only the server balance and retain attempt correlation', async () => {
  const h = harness();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', status: 'SUCCESS', coins: 100 });
  h.overrides.wallet = () => ({ coins: 575, earningsPaise: 0 });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1' } }); await settle();
  assert.equal(h.find('wallet.checkout')[0].data.packId, 'pack-id'); assert.equal(h.find('wallet.checkout')[0].data.idempotencyKey, 'payment-attempt-1');
  assert.equal(h.find('wallet.balance')[0].data.coins, 575); assert.equal(h.opened.length, 0);
  h.overrides.checkout = () => { throw new h.ApiError('Start a new checkout', 502, 'PAYIN_PROVISIONING_FAILED'); };
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'next-pack', idempotencyKey: 'payment-attempt-2' } }); await settle();
  assert.deepEqual(plain(h.find('operation.error')[0].data), { action: 'wallet.checkout', message: 'Start a new checkout', packId: 'next-pack', idempotencyKey: 'payment-attempt-2', status: 502, code: 'PAYIN_PROVISIONING_FAILED' });
  h.bridge.close();
});

test('failed external coin launch releases its UI after verification while preserving eventual credit', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' });
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', status: 'PENDING' });
  h.overrides.openURL = () => { assert.equal(h.find('wallet.checkout').length, 1, 'Order must reach UI before external launch'); throw new Error('No handler'); };
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1' } }); await settle();
  assert.deepEqual(plain(h.find('wallet.payment-returned')[0].data), { merchantOrderId: 'binzolive_order', status: 'PENDING', packId: 'pack-id', idempotencyKey: 'payment-attempt-1' });
  assert.equal(h.find('operation.error').filter(message => message.data.code === 'PAYMENT_OPEN_FAILED').length, 0, 'A generic launch error cannot overwrite the return notice');
  assert.equal((await h.load('src/payment-cache.ts').readPendingPayments('alice')).length, 1, 'The authoritative pending order remains durable');
  h.overrides.verifyPurchase = () => { throw new h.ApiError('Check again shortly', 503, 'PAYIN_UNAVAILABLE'); };
  h.bridge.handle({ type: 'wallet.verify', data: { merchantOrderId: 'binzolive_order' } }); await settle();
  assert.equal(h.find('operation.error').at(-1).data.merchantOrderId, 'binzolive_order');
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', status: 'SUCCESS' });
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.find('wallet.purchase').at(-1).data.status, 'SUCCESS'); assert.equal(h.find('wallet.purchase').at(-1).data.idempotencyKey, 'payment-attempt-1');
  assert.equal(h.find('wallet.payment-returned').length, 1, 'Later tracking never repeats an abandoned-flow notice');
  h.bridge.close();
});

test('PayPlus coin summary only opens owned quoted intents on an explicit second tap', async () => {
  const h = harness('active', null, false, null, 'android');
  const id = 'binzolive_intent_order', upiIntent = 'upi://pay?pa=merchant%40upi&am=99.37&cu=INR&tr=940221062886';
  const phonepeLink = 'phonepe://native?id=p2ppayment&data=Zml4dHVyZQ%3D%3D';
  const pay = { type: 'wallet.payment.open', data: { merchantOrderId: id, method: 'phonepe' } };
  const prepare = { type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-json-1', prepareOnly: true } };
  try {
    await h.session.setSessionTokens(tokenPair());
    h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.overrides.checkout = () => ({ purchaseId:'purchase', merchantOrderId:id, status:'PENDING', payableAmountPaise:9937, upiIntent,
      upiIntentRouting:{ generic:upiIntent, apps:{ phonepe:{ android:phonepeLink }, paytm:{ ios:'paytmmp://cash_wallet' } } } });
    h.bridge.handle({ ...prepare, data: { ...prepare.data, route: 'LOCAL_UPI' } });
    h.bridge.handle(prepare); await settle();
    assert.deepEqual(h.calls.filter(call => call.name === 'checkout').map(call => call.args), [['pack-id', 'payment-json-1', undefined]]);
    assert.equal(h.find('wallet.checkout').at(-1).data.upiPlatform, 'android');
    assert.equal(h.opened.length, 0, 'Preparing a summary never opens a payment app');
    h.bridge.handle({ ...pay, data: { ...pay.data, url: 'https://not-payplus.example' } });
    h.bridge.handle({ ...pay, data: { merchantOrderId: 'unowned_order', method: 'phonepe' } });
    await settle();
    assert.equal(h.opened.length, 0);
    assert.equal(h.find('operation.error').at(-1).data.code, 'PAYMENT_NOT_READY');

    h.overrides.openURL = () => { throw new Error('No activity handler'); };
    h.bridge.handle(pay); await settle();
    assert.equal(h.find('operation.error').at(-1).data.code, 'PAYMENT_OPEN_FAILED');
    assert.equal(h.count('verifyPurchase'), 0, 'Opening a missing app never implies a payment was made');
    h.overrides.openURL = undefined;

    const resume = { ...prepare, data: { ...prepare.data, resumeOrderId: id } };
    h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', merchantOrderId: id } }); await settle();
    h.bridge.handle(pay); await settle();
    assert.equal(h.find('operation.error').at(-1).data.code, 'PAYMENT_NOT_READY');
    h.overrides.verifyPurchase = () => ({ ...h.overrides.checkout(), packId: 'other-pack', idempotencyKey: prepare.data.idempotencyKey });
    h.bridge.handle(resume); await settle();
    assert.equal(h.find('operation.error').at(-1).data.code, 'PAYMENT_ORDER_MISMATCH');
    h.overrides.verifyPurchase = () => ({ ...h.overrides.checkout(), packId: prepare.data.packId, idempotencyKey: prepare.data.idempotencyKey, requestedRoute: 'legacy_upi' });
    h.bridge.handle(resume); await settle();
    assert.equal(h.count('checkout'), 1, 'Resume looks up the existing order rather than creating a new payment');
    assert.equal(h.find('wallet.checkout').at(-1).data.requestedRoute, 'legacy_upi');
    assert.equal(h.opened.length, 0, 'Restoring the checkout summary still requires an explicit tap');

    h.bridge.handle({ ...pay, data: { ...pay.data, method: 'other' } }); await settle();
    assert.deepEqual(h.opened, [upiIntent], 'Fallback uses the same provider-issued quote and order');
    h.bridge.handle(pay); await settle();
    assert.equal(h.opened.length, 1, 'Repeated taps cannot launch another app for the active handoff');
    h.overrides.verifyPurchase = () => ({ purchaseId:'purchase', merchantOrderId:id, status:'SUCCESS' });
    for (const listener of [...h.activities]) listener('background');
    for (const listener of [...h.activities]) listener('active');
    await settle();
    assert.equal(h.find('wallet.payment-returned').at(-1).data.status, 'SUCCESS');
    h.bridge.handle(pay); await settle();
    assert.equal(h.opened.length, 1, 'A confirmed order cannot be reopened');
  } finally { h.bridge.close(); }
});

for (const platform of ['android', 'ios']) {
  test(`PayPlus opens the ${platform} store for a missing UPI app and resumes the same order on return`, async () => {
    const h = harness('active', null, false, null, platform);
    const installed = { phonepe: false, gpay: false, paytm: true };
    const app = platform === 'android' ? 'phonepe' : 'gpay';
    const merchantOrderId = 'store_install_order';
    const generic = 'upi://pay?pa=recipient%40upi&am=9.00&cu=INR&tr=test-ref';
    const phonepe = 'phonepe://native?data=dGVzdA%3D%3D&id=p2ppayment';
    const pay = { type: 'wallet.payment.open', data: { merchantOrderId, method: app } };
    try {
      h.overrides.installedUpiApps = async () => ({ ...installed });
      h.overrides.canOpenURL = url => ({ 'phonepe://': installed.phonepe, 'gpay://': false, 'tez://': installed.gpay, 'paytmmp://': installed.paytm })[url];
      await h.session.setSessionTokens(tokenPair());
      h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
      h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
      h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId, status: 'PENDING', upiIntent: generic,
        upiIntentRouting: { generic, apps: { phonepe: { android: phonepe } } } });
      h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-store-1', prepareOnly: true } }); await settle();
      assert.deepEqual(plain(h.find('wallet.checkout').at(-1).data.upiAppsInstalled), installed);
      h.overrides.openURL = url => { if (url.startsWith('market://')) throw new Error('Store link handler missing'); };
      h.bridge.handle(pay); h.bridge.handle(pay); await settle();
      const listing = platform === 'android' ? 'https://play.google.com/store/apps/details?id=com.phonepe.app' : 'itms-apps://apps.apple.com/in/app/id1193357041';
      assert.deepEqual(h.opened, [listing]);
      assert.deepEqual(plain(h.find('wallet.payment.store').map(message => message.data)), [{ merchantOrderId, method: app }]);
      assert.equal(h.find('wallet.payment.opening').length, 0, 'A store visit is never presented as a payment launch');

      h.activities.forEach(listener => listener('background'));
      installed[app] = true;
      h.activities.forEach(listener => listener('active')); await settle();
      assert.deepEqual(plain(h.find('wallet.payment.apps').at(-1).data), { merchantOrderId, upiAppsInstalled: installed });
      assert.equal(h.count('verifyPurchase'), 0, 'Returning from the store does not confirm or abandon payment');
      assert.equal(h.find('wallet.payment-returned').length, 0);
      assert.deepEqual(h.opened, [listing], 'Returning from the store never auto-launches a payment');

      h.bridge.handle(pay); await settle();
      assert.equal(h.opened.at(-1), platform === 'android' ? phonepe : generic);
      assert.deepEqual(plain(h.find('wallet.payment.opening').at(-1).data), { merchantOrderId, method: app, ...(platform === 'ios' ? { launchMethod: 'other' } : {}) });
      assert.equal(h.count('checkout'), 1);
    } finally { h.bridge.close(); }
  });
}

test('coin payment return notices require an externally launched checkout that actually left the app', async () => {
  const h = harness(), cache = h.load('src/payment-cache.ts');
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'return_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' });
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase', merchantOrderId: 'return_order', status: 'PENDING' });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1', route: 'upi' } }); await settle();
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.find('wallet.payment-returned').length, 0, 'An ordinary foreground callback is not an abandoned checkout');
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  assert.deepEqual(plain(h.find('wallet.payment-returned')[0].data), { merchantOrderId: 'return_order', status: 'PENDING', packId: 'pack-id', idempotencyKey: 'payment-attempt-1' });
  assert.equal((await cache.readPendingPayments('alice'))[0].orderId, 'return_order', 'Dismissing UI never changes backend status or deletes its recovery reference');
  assert.equal(h.count('checkout'), 1); assert.equal(h.opened.length, 1, 'Returning does not create or reopen a payment');
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.find('wallet.payment-returned').length, 1, 'The same external launch returns only once');
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase', merchantOrderId: 'return_order', status: 'SUCCESS' });
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.find('wallet.purchase').at(-1).data.status, 'SUCCESS'); assert.equal((await cache.readPendingPayments('alice')).length, 0, 'Late successful credit remains reconcilable');
  h.bridge.close();
});

test('returning coins wait for shared authoritative verification and never report a successful payment as failed', async () => {
  const h = harness(), verification = deferred();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'successful_return', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' });
  h.overrides.verifyPurchase = () => verification.promise;
  h.overrides.wallet = () => ({ coins: 5750, earningsPaise: 0 });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1' } }); await settle();
  h.bridge.handle({ type: 'wallet.verify', data: { merchantOrderId: 'successful_return' } });
  h.activities.forEach(listener => listener('inactive')); h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.count('verifyPurchase'), 1, 'Manual and return verification share their in-flight result');
  assert.equal(h.find('wallet.payment-returned').length, 0, 'No UNKNOWN or failure is emitted before verification completes');
  verification.resolve({ purchaseId: 'purchase', merchantOrderId: 'successful_return', status: 'SUCCESS' }); await settle();
  assert.equal(h.find('wallet.payment-returned')[0].data.status, 'SUCCESS');
  assert.equal(h.find('wallet.balance').at(-1).data.coins, 5750, 'Only the authenticated wallet provides credited coins');
  h.bridge.close();
});

test('old coin returns retain order identity and cannot dismiss a replacement checkout or document', async () => {
  const h = harness(), first = deferred();
  h.overrides.checkout = packId => ({ purchaseId: packId, merchantOrderId: packId === 'pack-first' ? 'old_order' : 'new_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/' + packId });
  h.overrides.verifyPurchase = orderId => orderId === 'old_order' ? first.promise : ({ purchaseId: 'new', merchantOrderId: orderId, status: 'PENDING' });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-first', idempotencyKey: 'payment-first-1' } }); await settle();
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-second', idempotencyKey: 'payment-second-2' } }); await settle();
  first.resolve({ purchaseId: 'first', merchantOrderId: 'old_order', status: 'PENDING' }); await settle();
  assert.deepEqual(plain(h.find('wallet.payment-returned').map(message => message.data)), [{ merchantOrderId: 'old_order', status: 'PENDING', idempotencyKey: 'payment-first-1', packId: 'pack-first' }]);
  assert.equal(h.find('wallet.checkout').at(-1).data.merchantOrderId, 'new_order');
  h.activities.forEach(listener => listener('background')); h.bridge.documentLoading(); h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.find('wallet.payment-returned').length, 1, 'A retired document cannot receive an old return notice');
  h.bridge.close();
});

test('coin return verification failures release UI as unknown while logout suppresses late notices', async () => {
  const h = harness();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'unknown_return', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' });
  h.overrides.verifyPurchase = () => { throw new h.ApiError('Verification unavailable', 503); };
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1' } }); await settle();
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.find('wallet.payment-returned')[0].data.status, 'UNKNOWN', 'Network uncertainty never fabricates a terminal backend failure');
  const late = deferred(); h.overrides.verifyPurchase = () => late.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-2' } }); await settle();
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  late.resolve({ purchaseId: 'late', merchantOrderId: 'unknown_return', status: 'PENDING' }); await settle();
  assert.equal(h.find('wallet.payment-returned').length, 1, 'Late results cannot cross logout');
  h.bridge.close();
});

test('premium external-launch failures keep their existing recovery flow without coin return notices', async () => {
  const h = harness();
  h.overrides.checkoutPremium = () => ({ purchaseId: 'premium', merchantOrderId: 'premium_order', kind: 'premium', status: 'PENDING', paymentUrl: 'https://checkout.example.test/premium' });
  h.overrides.openURL = () => { throw new Error('No handler'); };
  h.bridge.handle({ type: 'themes.premium.checkout', data: { idempotencyKey: 'premium-attempt-1' } }); await settle();
  assert.equal(h.find('themes.error')[0].data.code, 'PAYMENT_OPEN_FAILED');
  assert.equal(h.find('wallet.payment-returned').length, 0);
  h.bridge.close();
});

test('restored pending coins release their UI after verification without changing premium recovery or native tracking', async () => {
  const h = harness(), cache = h.load('src/payment-cache.ts');
  await h.session.setSessionTokens(tokenPair());
  await cache.rememberPendingPayment('alice', { orderId: 'restored_coins', kind: 'coins', packId: 'old-pack', idempotencyKey: 'restored-attempt-1' });
  await cache.rememberPendingPayment('alice', { orderId: 'unopened_coins', kind: 'coins', packId: 'pack-id', idempotencyKey: 'unopened-attempt-1', awaitingHandoff: true });
  await cache.rememberPendingPayment('alice', { orderId: 'restored_premium', kind: 'premium', idempotencyKey: 'premium-attempt-1' });
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.overrides.verifyPurchase = (orderId) => ({ purchaseId: 'coin-purchase', merchantOrderId: orderId, status: 'PENDING' });
  h.overrides.verifyPremium = () => ({ purchaseId: 'premium-purchase', merchantOrderId: 'restored_premium', kind: 'premium', status: 'PENDING' });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  assert.deepEqual(plain(h.find('wallet.payment-returned').map(message => message.data)), [{ merchantOrderId: 'restored_coins', status: 'PENDING', packId: 'old-pack', idempotencyKey: 'restored-attempt-1' }]);
  assert.ok(h.find('wallet.purchase').some(message => message.data.merchantOrderId === 'unopened_coins'), 'Unopened quotes reconcile without being reported as failed payments');
  assert.equal(h.find('themes.premium.purchase').at(-1).data.status, 'PENDING', 'Premium retains its original pending verification flow');
  assert.equal((await cache.readPendingPayments('alice')).length, 3, 'Neither UI dismissal nor verification invents terminal payment status');
  assert.equal(h.opened.length, 0); assert.equal(h.count('checkout'), 0, 'Restoration never launches or creates payment');
  h.bridge.close();
});

test('a coin return already verifying cannot notify a replacement document', async () => {
  const h = harness(), verification = deferred();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'retired_document', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' });
  h.overrides.verifyPurchase = () => verification.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1' } }); await settle();
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.count('verifyPurchase'), 1);
  h.bridge.documentLoading(); verification.resolve({ purchaseId: 'purchase', merchantOrderId: 'retired_document', status: 'PENDING' }); await settle();
  assert.equal(h.find('wallet.payment-returned').length, 0, 'Only the document that launched or restored the attempt owns its return notice');
  h.bridge.close();
});

test('pending payments survive a native restart and are verified only for their owning account', async () => {
  const h = harness(), cache = h.load('src/payment-cache.ts');
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'payment-attempt-1' } }); await settle();
  assert.deepEqual(plain(await cache.readPendingPayments('alice')), [{ orderId: 'binzolive_order', kind: 'coins', packId: 'pack-id', idempotencyKey: 'payment-attempt-1' }]);
  h.bridge.close();
  const restarted = h.bridgeModule.createBridge(message => h.posts.push(message));
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase', merchantOrderId: 'binzolive_order', status: 'SUCCESS' });
  restarted.handle({ type: 'session.resume', data: {} }); await settle();
  assert.equal(h.count('verifyPurchase'), 1); assert.equal(h.opened.length, 1, 'Recovery never reopens or initiates a charge');
  assert.equal(h.find('wallet.purchase')[0].data.status, 'PENDING', 'Restore the unconfirmed order before waiting for a provider response');
  assert.equal(h.find('wallet.purchase').at(-1).data.status, 'SUCCESS');
  assert.equal(h.find('wallet.purchase').at(-1).data.packId, 'pack-id'); assert.equal(h.find('wallet.purchase').at(-1).data.idempotencyKey, 'payment-attempt-1');
  assert.equal(h.find('wallet.payment-returned').at(-1).data.status, 'SUCCESS', 'A restored success never produces a failure notice');
  assert.deepEqual(plain(await cache.readPendingPayments('alice')), []);
  restarted.close();
  await cache.rememberPendingPayment('alice', { orderId: 'private_order', kind: 'coins' });
  h.overrides.me = () => ({ ...account('bob'), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair('bob'));
  const otherAccount = h.bridgeModule.createBridge(message => h.posts.push(message));
  otherAccount.handle({ type: 'session.resume', data: {} }); await settle();
  assert.equal(h.count('verifyPurchase'), 1, 'Bob cannot restore Alice\'s pending order');
  otherAccount.close();
});

test('failed payment verification after restart keeps its recovered order available for the same-key retry', async () => {
  const h = harness(), cache = h.load('src/payment-cache.ts');
  await h.session.setSessionTokens(tokenPair());
  await cache.rememberPendingPayment('alice', { orderId: 'recover_order', kind: 'coins', packId: 'pack-id', idempotencyKey: 'payment-attempt-1' });
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.overrides.verifyPurchase = () => {
    assert.equal(h.find('wallet.purchase')[0].data.merchantOrderId, 'recover_order', 'Recovery state must exist before verification starts');
    throw new h.ApiError('Payment verification is temporarily unavailable', 503, 'PAYIN_UNAVAILABLE');
  };
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  assert.deepEqual(plain(h.find('wallet.purchase')[0].data), { purchaseId: '', merchantOrderId: 'recover_order', kind: 'coins', status: 'PENDING', packId: 'pack-id', idempotencyKey: 'payment-attempt-1' });
  assert.equal(h.find('operation.error').at(-1).data.merchantOrderId, 'recover_order');
  assert.equal((await cache.readPendingPayments('alice')).length, 1);
  assert.equal(h.opened.length, 0, 'Restoring a reference never launches or creates a payment');
  assert.deepEqual(plain(h.find('wallet.payment-returned')[0].data), { merchantOrderId: 'recover_order', status: 'UNKNOWN', packId: 'pack-id', idempotencyKey: 'payment-attempt-1' }, 'Restored coin UI can unlock while the pending reference remains tracked');
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase-id', merchantOrderId: 'recover_order', status: 'SUCCESS' });
  h.bridge.handle({ type: 'wallet.verify', data: { merchantOrderId: 'recover_order' } }); await settle();
  assert.equal(h.find('wallet.purchase').at(-1).data.status, 'SUCCESS');
  assert.equal(h.find('wallet.purchase').at(-1).data.idempotencyKey, 'payment-attempt-1');
  assert.deepEqual(plain(await cache.readPendingPayments('alice')), []);
  h.bridge.close();
});

test('wallet refresh has its own loading state and cannot accept a client balance', async () => {
  const h = harness(), pending = deferred();
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'wallet.load', data: { coins: 99999 } })), null);
  h.overrides.wallet = () => pending.promise;
  h.bridge.handle({ type: 'wallet.load', data: {} });
  assert.equal(h.find('data.loading')[0].data.resource, 'wallet'); assert.equal(h.find('data.loading')[0].data.loading, true);
  pending.resolve({ coins: 73, earningsPaise: 0 }); await settle();
  assert.equal(h.find('wallet.balance')[0].data.coins, 73); assert.equal(h.find('data.loading').at(-1).data.loading, false);
  h.bridge.close();
});

test('transaction history reloads independently and discards older ledger responses', async () => {
  const h = harness(), older = deferred();
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'transactions.load', data: { userId: 'other-account' } })), null);
  h.overrides.transactions = () => older.promise;
  h.bridge.handle({ type: 'transactions.load', data: {} });
  assert.equal(h.find('data.loading')[0].data.resource, 'transactions'); assert.equal(h.find('data.loading')[0].data.loading, true);
  h.overrides.transactions = () => ({ items: [{ id: 'latest-gift', label: 'Rose', coins: -25 }] });
  h.bridge.handle({ type: 'transactions.load', data: {} }); await settle();
  older.resolve({ items: [{ id: 'older-purchase', coins: 200 }] }); await settle();
  assert.equal(h.find('data.transactions').length, 1); assert.equal(h.find('data.transactions')[0].data.items[0].id, 'latest-gift');
  assert.equal(h.count('home'), 0); assert.equal(h.count('wallet'), 0, 'Opening history only reloads the ledger');
  h.overrides.transactions = () => { throw new h.ApiError('Ledger unavailable', 503); };
  h.bridge.handle({ type: 'transactions.load', data: {} }); await settle();
  assert.equal(h.find('data.loading').at(-1).data.error, 'Ledger unavailable');
  assert.equal(h.find('operation.error').at(-1).data.action, 'transactions.load');
  h.bridge.close();
});

test('Home coalesces live-update bursts, revalidates on reconnect and waits while backgrounded', async () => {
  const h = harness(), pending = deferred();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const before = h.count('home');
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } }); await settle();
  assert.equal(h.count('home'), before, 'The first socket connect shares the initial snapshot');
  h.overrides.home = () => pending.promise;
  for (let i = 0; i < 30; i++) h.live[0].onEvent({ type: 'home.updated', data: {} });
  assert.equal(h.count('home'), before + 1, 'Only one live refresh runs at a time');
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'home').at(-1).data.background, true);
  h.overrides.home = () => ({ hosts: [], page: 1, total: 0 });
  pending.resolve({ hosts: [], page: 1, total: 0 }); await settle();
  assert.equal(h.count('home'), before + 1, 'A fast response does not trigger another immediate fetch during a burst');
  await new Promise(resolve => setTimeout(resolve, 800)); await settle();
  assert.equal(h.count('home'), before + 2, 'One trailing read covers changes during the active read');
  assert.equal(h.find('data.home').at(-1).data.background, true);
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } });
  await new Promise(resolve => setTimeout(resolve, 800)); await settle();
  assert.equal(h.count('home'), before + 3, 'A later connection revalidates Home');
  h.activities.forEach(listener => listener('background'));
  for (let i = 0; i < 20; i++) h.live[0].onEvent({ type: 'home.updated', data: {} });
  await settle(); assert.equal(h.count('home'), before + 3, 'A hidden app does not repeatedly fetch Home');
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.count('home'), before + 4, 'Foreground fetches the outstanding updates once');
  h.bridge.close();
});

test('a live Home refresh cannot replace a newer filter or continue after logout', async () => {
  const h = harness(), old = deferred(), retired = deferred();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.home = query => query.mode === 'following' ? { hosts: [{ id: 'followed' }], page: 1, total: 1 } : old.promise;
  h.live[0].onEvent({ type: 'home.updated', data: {} });
  h.live[0].onEvent({ type: 'home.updated', data: {} });
  h.bridge.handle({ type: 'home.reload', data: { mode: 'following', page: 1 } }); await settle();
  const delivered = h.find('data.home').length, reads = h.count('home');
  old.resolve({ hosts: [{ id: 'outdated' }], page: 1, total: 1 }); await settle();
  assert.equal(h.find('data.home').length, delivered);
  assert.equal(h.count('home'), reads, 'An older query cannot queue another invalidation');
  assert.equal(h.find('data.home').at(-1).data.hosts[0].id, 'followed');
  h.overrides.home = () => retired.promise;
  h.live[0].onEvent({ type: 'home.updated', data: {} });
  h.live[0].onEvent({ type: 'home.updated', data: {} });
  const beforeLogout = h.count('home');
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  retired.resolve({ hosts: [{ id: 'retired-account' }], page: 1, total: 1 }); await settle();
  assert.equal(h.count('home'), beforeLogout);
  assert.equal(h.find('data.home').length, delivered);
  h.bridge.close();
});

test('Home starts with every host and keeps the requested mode through paging, search and realtime refresh', async () => {
  const h = harness();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'home').at(-1).args[0]), { mode: 'popular' }, 'Home lists every host, online or offline');
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'home.reload', data: { mode: 'online', page: 2 } })));
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'home.reload', data: { mode: 'everyone' } })), null);
  h.bridge.handle({ type: 'home.reload', data: { mode: 'online', page: 2 } }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'home').at(-1).args[0]), { mode: 'online', page: 2 });
  h.bridge.handle({ type: 'hosts.search', data: { q: 'offline creator' } }); await settle();
  assert.equal(h.calls.filter(call => call.name === 'home').at(-1).args[0].mode, 'popular', 'Header search can still discover all hosts');
  h.live[0].onEvent({ type: 'home.updated', data: {} }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'home').at(-1).args[0]), { mode: 'online', page: 1 });
  h.bridge.handle({ type: 'home.reload', data: { mode: 'instant', category: 'Music' } }); await settle();
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  h.overrides.verifyOtp = () => ({ ...account('bob'), requiresOnboarding: false, tokens: tokenPair('bob'), isNew: false });
  h.bridge.handle(verifyMessage(9)); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'home').at(-1).args[0]), { mode: 'popular' }, 'A fresh account starts with the full Home rather than the previous filtered query');
  h.bridge.close();
});

test('Following stays selected through paging, search, reconnect and confirmed relationship changes', async () => {
  const h = harness();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const latestQuery = () => plain(h.calls.filter(call => call.name === 'home').at(-1).args[0]);
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'home.reload', data: { mode: 'following', page: 1 } })), 'The trusted web bridge accepts Following');
  h.bridge.handle({ type: 'home.reload', data: { mode: 'following', page: 1 } }); await settle();
  assert.deepEqual(latestQuery(), { mode: 'following', page: 1 });
  h.bridge.handle({ type: 'home.reload', data: { mode: 'following', page: 2 } }); await settle();
  assert.deepEqual(latestQuery(), { mode: 'following', page: 2 });
  h.bridge.handle({ type: 'hosts.search', data: { q: 'creator' } }); await settle();
  h.live[0].onEvent({ type: 'home.updated', data: {} }); await settle();
  assert.deepEqual(latestQuery(), { mode: 'following', page: 1 }, 'Search cannot replace the selected Home feed');
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: false } });
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } }); await settle();
  assert.deepEqual(latestQuery(), { mode: 'following', page: 1 }, 'Reconnect refreshes the Following feed');
  for (const on of [true, false]) {
    const write = deferred(); h.overrides.follow = () => write.promise;
    const before = h.count('home');
    h.bridge.handle({ type: 'follow.set', data: { id: 'host', on } }); await settle();
    assert.equal(h.count('home'), before, 'A pending relationship change does not refresh or fabricate Following content');
    write.resolve({ following: on }); await settle();
    assert.equal(h.find('follow.saved').at(-1).data.on, on);
    assert.deepEqual(latestQuery(), { mode: 'following', page: 1 }, 'Follow and unfollow refresh the selected feed after server confirmation');
    assert.equal(h.count('home'), before + 1);
  }
  h.bridge.close();
});

test('a fresh document or replacement account cannot inherit an Explore page as its initial Home feed', async () => {
  for (const replacement of ['document', 'account']) {
    const h = harness(), older = deferred();
    h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
    await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
    h.overrides.home = query => query.category === 'Music' ? older.promise : { hosts: [{ id: 'active-home' }], stage: [], page: 1 };
    h.bridge.handle({ type: 'home.reload', data: { mode: 'popular', category: 'Music', page: 3 } });
    if (replacement === 'document') {
      h.bridge.documentLoading();
      h.bridge.handle({ type: 'ready', data: { demo: false } });
    } else {
      await h.session.setSessionTokens(tokenPair('bob'));
      h.overrides.me = () => ({ ...account('bob'), requiresOnboarding: false });
      h.bridge.handle({ type: 'session.resume', data: {} });
    }
    await settle();
    assert.deepEqual(plain(h.calls.filter(call => call.name === 'home').at(-1).args[0]), { mode: 'popular' }, replacement);
    const delivered = h.find('data.home').length;
    older.resolve({ hosts: [{ id: 'old-explore-page' }], stage: [], page: 3 }); await settle();
    assert.equal(h.find('data.home').length, delivered, 'The retired Explore response never replaces fresh Home');
    assert.equal(h.find('data.home').at(-1).data.hosts[0].id, 'active-home');
    h.bridge.close();
  }
});

test('realtime home invalidation retains the category and refreshes first page', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.bridge.handle({ type: 'home.reload', data: { category: 'Music', mode: 'popular', page: 3 } }); await settle();
  h.live[0].onEvent({ type: 'home.updated', data: {} }); await settle();
  const last = h.calls.filter(call => call.name === 'home').at(-1);
  assert.equal(last.args[0].category, 'Music'); assert.equal(last.args[0].page, 1);
  h.bridge.close();
});

test('creator search uses its own latest request and preserves the home category', async () => {
  const h = harness(), older = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.home = query => query.q === 'old' ? older.promise : { hosts: [{ id: query.q || 'home-host' }], total: 30, page: query.page || 1 };
  h.bridge.handle({ type: 'home.reload', data: { category: 'Music', page: 2 } }); await settle();
  h.bridge.handle({ type: 'hosts.search', data: { q: 'old' } });
  h.bridge.handle({ type: 'hosts.search', data: { q: 'new', page: 2 } }); await settle();
  older.resolve({ hosts: [{ id: 'stale-host' }], total: 1, page: 1 }); await settle();
  assert.equal(h.find('data.search').length, 1);
  assert.equal(h.find('data.search')[0].data.q, 'new'); assert.equal(h.find('data.search')[0].data.page, 2);
  assert.equal(h.find('data.search')[0].data.total, 30);
  assert.equal(h.find('data.home').length, 1, 'Search must not emit a replacement home feed');
  const search = h.calls.filter(call => call.name === 'home' && call.args[0].q === 'new')[0];
  assert.equal(search.args[0].category, undefined); assert.equal(search.args[0].mode, 'popular');
  h.live[0].onEvent({ type: 'home.updated', data: {} }); await settle();
  assert.equal(h.calls.filter(call => call.name === 'home').at(-1).args[0].category, 'Music');
  for (const data of [{ q: 'x'.repeat(101) }, { q: 'valid', page: 0 }, { q: 42 }]) {
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'hosts.search', data })), null);
  }
  h.bridge.close();
});

test('insufficient outgoing call coins reach the recharge screen with the server requirement and refresh the wallet', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const before = h.count('wallet');
  h.overrides.startCall = () => { throw new h.ApiError('Recharge to call.', 402, 'INSUFFICIENT_COINS', undefined, 80); };
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: false } }); await settle();
  assert.deepEqual(plain(h.find('call.failed').at(-1).data), { message: 'Recharge to call.', code: 'INSUFFICIENT_COINS', requiredCoins: 80 });
  assert.equal(h.count('wallet'), before + 1);
  assert.equal(h.find('call.created').length, 0);
  assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(), false);
  h.bridge.close();
});

test('financial account-policy failures use contextual copy without exposing backend terminology', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const refuse = () => { throw new h.ApiError('This financial interaction is not allowed between these accounts', 403, 'FINANCIAL_SELF_DEALING'); };
  h.overrides.startCall = refuse;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: false } }); await settle();
  assert.equal(h.find('call.failed').at(-1).data.message, "This call isn't available for this account.");
  h.overrides.acceptCall = refuse;
  h.bridge.handle({ type: 'call.accept', data: { callId: 'incoming-call' } }); await settle();
  assert.equal(h.find('call.failed').at(-1).data.message, "This call isn't available for this account.");
  h.overrides.sendGift = refuse;
  h.bridge.handle({ type: 'gift.send', data: { to: 'host-id', gift: 'gift-id', coins: 10, inCall: false, idempotencyKey: 'policy-gift-attempt' } }); await settle();
  const giftError = h.find('operation.error').filter(event => event.data.action === 'gift.send').at(-1).data;
  assert.equal(giftError.message, "This gift can't be sent to this account.");
  assert.doesNotMatch(JSON.stringify([...h.find('call.failed'), giftError]), /financial interaction|between these accounts/i);
  h.bridge.close();
});

test('prepareForUpdate preserves an active billed call until its normal terminal event', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => ({ callId: 'active-update-call' });
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: false } }); await settle();
  assert.equal(h.find('call.created').length, 1);
  const activity = h.load('src/app-update-activity.ts');
  h.load('src/app-update-events.ts').notifyAppUpdate(true);
  h.bridge.prepareForUpdate(); h.bridge.prepareForUpdate(); await settle();
  assert.equal(h.count('endCall'), 0, 'A new release must never hang up an ongoing call');
  assert.equal(activity.isUpdateActivityBusy(), true);
  assert.equal(h.live[0].stopped, false);
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'active-update-call' } }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false);
  const messages = h.posts.length; h.bridge.prepareForUpdate(); h.bridge.close();
  assert.equal(await h.session.getToken(), tokenPair().accessToken, 'Updating cannot revoke the account session');
  assert.equal(h.live[0].stopped, true);
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'active-update-call', initiator: true } }); await settle();
  assert.equal(h.posts.length, messages, 'Retired media cannot reopen content under the mandatory gate');
});

test('prepareForUpdate retires an outgoing call and cleans up its late server response safely', async () => {
  const h = harness(), started = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => started.promise;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: false } }); await settle();
  assert.equal(h.count('startCall'), 1);
  h.bridge.prepareForUpdate(); h.bridge.close();
  assert.equal(h.count('endCall'), 0, 'The call ID is not known before creation returns');
  started.resolve({ callId: 'late-update-call' }); await settle();
  assert.equal(h.count('endCall'), 1); assert.equal(h.calls.find(call => call.name === 'endCall').args[0], 'late-update-call');
  assert.equal(h.find('call.created').length, 0); assert.equal(h.find('call.connected').length, 0); assert.equal(h.find('call.failed').length, 0);
  assert.equal(await h.session.getToken(), tokenPair().accessToken);
});

test('prepareForUpdate never borrows replacement credentials for a late outgoing cleanup', async () => {
  const h = harness(), started = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => started.promise;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id' } }); await settle();
  h.bridge.prepareForUpdate(); h.bridge.close();
  await h.session.setSessionTokens(tokenPair('replacement'));
  started.resolve({ callId: 'old-update-call' }); await settle();
  assert.equal(h.count('endCall'), 0);
  assert.equal(await h.session.getToken(), tokenPair('replacement').accessToken);
});

test('update activity hands a pending outgoing call to its server ID without an idle gap', async () => {
  const h = harness(), started = deferred(), activity = h.load('src/app-update-activity.ts'), changes = [];
  activity.onUpdateActivityChanged(busy => changes.push(busy));
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => started.promise;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: true } });
  assert.equal(activity.isUpdateActivityBusy(), true, 'Protect before the asynchronous POST can receive a release event');
  h.load('src/app-update-events.ts').notifyAppUpdate(true); h.bridge.prepareForUpdate();
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'early-call', initiator: true } });
  started.resolve({ callId: 'early-call' }); await settle();
  assert.deepEqual(changes, [true], 'Socket-before-POST and POST completion share one continuous lease');
  assert.equal(h.count('endCall'), 0);
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'early-call' } });
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'early-call' } }); await settle();
  assert.deepEqual(changes, [true, false], 'A duplicate terminal event releases only once'); h.bridge.close();
});

test('cancelled pending call remains protected through its late cleanup and errors release matching', async () => {
  const h = harness(), started = deferred(), ended = deferred(), activity = h.load('src/app-update-activity.ts');
  h.overrides.startCall = () => started.promise; h.overrides.endCall = () => ended.promise;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id' } });
  h.bridge.handle({ type: 'call.end', data: { reason: 'cancelled' } });
  assert.equal(activity.isUpdateActivityBusy(), true);
  started.resolve({ callId: 'late-cancelled' }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), true, 'Do not mount a gate while the late created call is being ended');
  ended.resolve(); await settle(); assert.equal(activity.isUpdateActivityBusy(), false);
  assert.equal(h.find('call.created').length, 0);
  const matching = deferred(); h.overrides.matchHost = () => matching.promise;
  h.bridge.handle({ type: 'call.match', data: {} }); assert.equal(activity.isUpdateActivityBusy(), true);
  matching.reject(new h.ApiError('No available host', 404)); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false); h.bridge.close();
});

test('incoming rings and acceptance stay protected until peer hangup or completed decline', async () => {
  const h = harness(), accepted = deferred(), declined = deferred(), activity = h.load('src/app-update-activity.ts');
  h.overrides.me = () => approvedAccount(); await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'incoming-update', from: { id: 'member' } } });
  assert.equal(activity.isUpdateActivityBusy(), true);
  h.overrides.acceptCall = () => accepted.promise;
  h.bridge.handle({ type: 'call.accept', data: { callId: 'incoming-update' } }); await settle();
  h.load('src/app-update-events.ts').notifyAppUpdate(true); h.bridge.prepareForUpdate();
  accepted.resolve({ peerId: 'member', voice: false }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), true); assert.equal(h.count('endCall'), 0);
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'incoming-update' } });
  assert.equal(activity.isUpdateActivityBusy(), false);
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'decline-update', from: { id: 'member' } } });
  h.overrides.declineCall = () => declined.promise;
  h.bridge.handle({ type: 'call.decline', data: { callId: 'decline-update' } });
  assert.equal(activity.isUpdateActivityBusy(), true); declined.resolve(); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false); h.bridge.close();
});

test('staff verification acceptance and end protect their complete asynchronous lifetimes', async () => {
  const h = harness(), accepted = deferred(), ended = deferred(), activity = h.load('src/app-update-activity.ts');
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'verify.updated', data: { callId: 'verify-update', status: 'ringing' } });
  h.overrides.acceptVerificationCall = () => accepted.promise; h.overrides.endVerificationCall = () => ended.promise;
  h.bridge.handle({ type: 'verify.accept', data: { callId: 'verify-update' } });
  h.bridge.prepareForUpdate(); assert.equal(h.count('endVerificationCall'), 0);
  accepted.resolve(); await settle(); assert.equal(activity.isUpdateActivityBusy(), true);
  h.bridge.handle({ type: 'verify.end', data: { callId: 'verify-update' } });
  assert.equal(activity.isUpdateActivityBusy(), true); ended.resolve(); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false); h.bridge.close();
});

test('coin checkout stays protected through external return verification and preserves unresolved credit tracking', async () => {
  const h = harness(), checkout = deferred(), verified = deferred(), activity = h.load('src/app-update-activity.ts'), changes = [];
  activity.onUpdateActivityChanged(busy => changes.push(busy));
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false }); await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.checkout = () => checkout.promise; h.overrides.verifyPurchase = () => verified.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'deferral-attempt-1' } });
  assert.equal(activity.isUpdateActivityBusy(), true); h.load('src/app-update-events.ts').notifyAppUpdate(true);
  checkout.resolve({ purchaseId: 'purchase', merchantOrderId: 'deferral_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' }); await settle();
  assert.deepEqual(changes, [true], 'Order handoff cannot expose an idle gap');
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(activity.isUpdateActivityBusy(), true); assert.equal(h.count('verifyPurchase'), 1);
  verified.reject(new h.ApiError('Provider unavailable', 503)); await settle();
  assert.deepEqual(changes, [true, false]); assert.equal(h.find('wallet.payment-returned').at(-1).data.status, 'UNKNOWN');
  const cache = h.load('src/payment-cache.ts'); assert.equal((await cache.readPendingPayments('alice'))[0].orderId, 'deferral_order');
  h.overrides.verifyPurchase = () => ({ purchaseId: 'purchase', merchantOrderId: 'deferral_order', status: 'SUCCESS' });
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false, 'Background reconciliation never recreates an abandoned checkout lease');
  assert.equal((await cache.readPendingPayments('alice')).length, 0); h.bridge.close();
});

test('closing a correlated checkout waits for its pending POST and never opens a late provider URL', async () => {
  const h = harness(), checkout = deferred(), activity = h.load('src/app-update-activity.ts');
  h.overrides.checkout = () => checkout.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'closing-attempt-1' } });
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'premium', idempotencyKey: 'closing-attempt-1' } });
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', idempotencyKey: 'another-attempt-1' } });
  assert.equal(activity.isUpdateActivityBusy(), true);
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', idempotencyKey: 'closing-attempt-1' } });
  assert.equal(activity.isUpdateActivityBusy(), true, 'Closing the view cannot retire an unresolved create request');
  checkout.resolve({ purchaseId: 'purchase', merchantOrderId: 'closed_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false); assert.equal(h.opened.length, 0); assert.equal(h.find('wallet.checkout').length, 0);
  h.bridge.close();
});

test('closing an in-flight prepared payment permits a fresh attempt and retains background reconciliation', async () => {
  const h = harness(), old = deferred();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'session.resume', data: {} });await settle();
  h.overrides.checkout = () => old.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'old-pack', idempotencyKey: 'closed-prepare-1', prepareOnly: true } });await settle();
  assert.equal(h.count('checkout'), 1, 'The actual old POST is pending before Close');
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', idempotencyKey: 'closed-prepare-1' } });
  h.overrides.checkout = () => ({ purchaseId: 'fresh', merchantOrderId: 'fresh_prepared', status: 'PENDING', paymentUrl: 'https://checkout.example.test/fresh' });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'fresh-pack', idempotencyKey: 'fresh-prepare-1', prepareOnly: true } });await settle();
  old.resolve({ purchaseId: 'old', merchantOrderId: 'old_prepared', status: 'PENDING', paymentUrl: 'https://checkout.example.test/old' });await settle();
  assert.deepEqual(h.find('wallet.checkout').map(message => message.data.merchantOrderId), ['fresh_prepared'], 'The old response cannot become a visible checkout');
  assert.equal(h.opened.length, 0);
  const cache = h.load('src/payment-cache.ts');
  assert.deepEqual(plain((await cache.readPendingPayments('alice')).map(payment => payment.orderId).sort()), ['fresh_prepared', 'old_prepared'], 'Both real orders remain owned and tracked');
  h.overrides.verifyPurchase = id => ({ purchaseId: id, merchantOrderId: id, status: id === 'old_prepared' ? 'SUCCESS' : 'PENDING' });
  h.overrides.wallet = () => ({ coins: 700, earningsPaise: 0 });
  h.activities.forEach(listener => listener('active'));await settle();
  assert.equal(h.find('wallet.balance').at(-1).data.coins, 700, 'Background confirmation refreshes the authoritative wallet');
  assert.equal(h.find('wallet.payment-returned').length, 0, 'A closed prepared order has no stale return notice');
  assert.deepEqual(plain((await cache.readPendingPayments('alice')).map(payment => payment.orderId)), ['fresh_prepared']);
  h.bridge.close();
});

test('late terminal checkout after Close refreshes the wallet without restoring payment UI', async () => {
  const h = harness(), checkout = deferred();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'session.resume', data: {} });await settle();
  h.overrides.checkout = () => checkout.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'closed-terminal-1', prepareOnly: true } });await settle();
  assert.equal(h.count('checkout'), 1);
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', idempotencyKey: 'closed-terminal-1' } });
  const walletBefore = h.count('wallet');h.overrides.wallet = () => ({ coins: 875, earningsPaise: 0 });
  checkout.resolve({ purchaseId: 'paid', merchantOrderId: 'late_paid', status: 'SUCCESS' });await settle();
  assert.equal(h.count('wallet'), walletBefore + 1);
  assert.equal(h.find('wallet.balance').at(-1).data.coins, 875);
  assert.equal(h.find('wallet.checkout').length, 0);assert.equal(h.find('wallet.payment-returned').length, 0);assert.equal(h.opened.length, 0);
  h.bridge.close();
});

test('closed and background coin verification errors retain diagnostics without stale UI errors', async () => {
  const h = harness(), late = deferred(), diagnostics = [], stop = h.load('src/diagnostics.ts').installDiagnosticSink(event => diagnostics.push(plain(event)));
  try {
    h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
    await h.session.setSessionTokens(tokenPair());h.bridge.handle({ type: 'session.resume', data: {} });await settle();
    h.overrides.checkout = packId => ({ purchaseId: packId, merchantOrderId: packId, status: 'PENDING' });
    h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'retired_verify', idempotencyKey: 'retired-verify-1', prepareOnly: true } });await settle();
    h.overrides.verifyPurchase = () => late.promise;
    h.bridge.handle({ type: 'wallet.verify', data: { merchantOrderId: 'retired_verify' } });await settle();
    assert.equal(h.count('verifyPurchase'), 1);
    h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', merchantOrderId: 'retired_verify' } });
    h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'current_verify', idempotencyKey: 'current-verify-1', prepareOnly: true } });await settle();
    late.reject(new h.ApiError('Old verification unavailable', 503));await settle();
    assert.equal(h.find('operation.error').filter(message => message.data.action === 'wallet.verify').length, 0, 'Closed verification cannot display a global error over the fresh purchase');
    assert.ok(diagnostics.some(event => event.action === 'wallet.verify' && event.statusCode === 503), 'Closed verification remains observable in diagnostics');
    h.overrides.verifyPurchase = id => { if(id === 'retired_verify')throw new h.ApiError('Background verification unavailable', 503);return {purchaseId:id,merchantOrderId:id,status:'PENDING'}; };
    h.activities.forEach(listener => listener('active'));await settle();
    assert.equal(h.find('operation.error').filter(message => message.data.action === 'wallet.verify').length, 0, 'Background reconciliation failures remain silent');
    assert.equal((await h.load('src/payment-cache.ts').readPendingPayments('alice')).length, 2, 'A verification error never discards an unresolved real payment');
    h.overrides.verifyPurchase = () => { throw new h.ApiError('Current verification unavailable', 503); };
    h.bridge.handle({ type: 'wallet.verify', data: { merchantOrderId: 'current_verify' } });await settle();
    assert.equal(h.find('operation.error').filter(message => message.data.action === 'wallet.verify').length, 1);
    assert.equal(h.find('operation.error').at(-1).data.merchantOrderId, 'current_verify', 'The active checkout keeps its own error feedback');
  } finally {stop();h.bridge.close();}
});

test('overlapping call and premium purchase defer until both finish and pending UI close retains verification', async () => {
  const h = harness(), verified = deferred(), activity = h.load('src/app-update-activity.ts'), changes = [];
  activity.onUpdateActivityChanged(busy => changes.push(busy));
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => ({ callId: 'overlap-call' });
  h.overrides.checkoutPremium = () => ({ purchaseId: 'premium', merchantOrderId: 'overlap_order', kind: 'premium', status: 'PENDING' });
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: true } });
  h.bridge.handle({ type: 'themes.premium.checkout', data: { idempotencyKey: 'premium-overlap-1' } }); await settle();
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'overlap-call' } }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), true); assert.deepEqual(changes, [true]);
  h.overrides.verifyPremium = () => verified.promise;
  h.bridge.handle({ type: 'themes.premium.verify', data: { merchantOrderId: 'overlap_order' } });
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'premium', merchantOrderId: 'overlap_order', idempotencyKey: 'wrong-attempt-1' } });
  assert.equal(activity.isUpdateActivityBusy(), true);
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'premium', merchantOrderId: 'overlap_order' } });
  assert.equal(activity.isUpdateActivityBusy(), true);
  verified.resolve({ purchaseId: 'premium', merchantOrderId: 'overlap_order', kind: 'premium', status: 'PENDING' }); await settle();
  assert.deepEqual(changes, [true, false]); h.bridge.close();
});

test('checkout leases end at trusted expiry and account reset cannot release a replacement activity', async () => {
  const h = harness(), activity = h.load('src/app-update-activity.ts'), oldCheckout = deferred();
  h.overrides.checkoutPremium = () => ({ purchaseId: 'premium', merchantOrderId: 'expired_order', status: 'PENDING', expiresAt: new Date(Date.now()-1000).toISOString() });
  h.bridge.handle({ type: 'themes.premium.checkout', data: { idempotencyKey: 'expired-attempt-1' } }); await settle();
  await new Promise(resolve => setTimeout(resolve, 5)); assert.equal(activity.isUpdateActivityBusy(), false);
  h.overrides.checkout = () => oldCheckout.promise;
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'old-pack', idempotencyKey: 'old-owner-attempt' } });
  assert.equal(activity.isUpdateActivityBusy(), true);
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle(); assert.equal(activity.isUpdateActivityBusy(), false);
  h.overrides.startCall = () => ({ callId: 'replacement-call' });
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id' } }); await settle();
  oldCheckout.resolve({ purchaseId: 'old', merchantOrderId: 'old_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/old' }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), true, 'Stale completion cannot release the new session call');
  assert.equal(h.opened.length, 0); h.bridge.close(); assert.equal(activity.isUpdateActivityBusy(), false);
  for (const data of [{}, {kind:'coins'}, {kind:['coins'],merchantOrderId:'order'}, {kind:'other',merchantOrderId:'order'}, {kind:'coins',idempotencyKey:'short'}, {kind:'coins',merchantOrderId:'order',busy:false}])
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'payments.checkout.closed',data})), null);
});

test('manual payment checks protect an already-running background verification until it settles', async () => {
  const h = harness(), verified = deferred(), activity = h.load('src/app-update-activity.ts');
  h.overrides.checkout = () => ({ purchaseId: 'purchase', merchantOrderId: 'background_order', status: 'PENDING' });
  h.bridge.handle({ type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'background-attempt' } }); await settle();
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', merchantOrderId: 'background_order' } });
  h.overrides.verifyPurchase = () => verified.promise;
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false, 'Background order reconciliation alone cannot defer a gate');
  h.bridge.handle({ type: 'wallet.verify', data: { merchantOrderId: 'background_order' } });
  assert.equal(activity.isUpdateActivityBusy(), true); assert.equal(h.count('verifyPurchase'), 1);
  verified.resolve({ purchaseId: 'purchase', merchantOrderId: 'background_order', status: 'PENDING' }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), false); h.bridge.close();
});

test('an older provider return cannot retire a concurrently resumed checkout for the same order', async () => {
  const h = harness(), verified = deferred(), resumed = deferred(), activity = h.load('src/app-update-activity.ts');
  const request = { type: 'wallet.checkout', data: { packId: 'pack-id', idempotencyKey: 'resumed-attempt-1' } };
  const pending = { purchaseId: 'purchase', merchantOrderId: 'resumed_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/pay' };
  h.overrides.checkout = () => pending; h.overrides.verifyPurchase = () => verified.promise;
  h.bridge.handle(request); await settle();
  h.activities.forEach(listener => listener('background')); h.activities.forEach(listener => listener('active')); await settle();
  h.overrides.checkout = () => resumed.promise; h.bridge.handle(request); await settle();
  verified.resolve({ ...pending, paymentUrl: undefined }); await settle();
  assert.equal(activity.isUpdateActivityBusy(), true); assert.equal(h.find('wallet.payment-returned').length, 0);
  resumed.resolve(pending); await settle(); assert.equal(h.opened.length, 2, 'The newest explicit resume owns the provider launch');
  assert.equal(activity.isUpdateActivityBusy(), true);
  h.bridge.handle({ type: 'payments.checkout.closed', data: { kind: 'coins', merchantOrderId: 'resumed_order' } });
  assert.equal(activity.isUpdateActivityBusy(), false); h.bridge.close();
});

test('cancel before call creation returns ends the returned call without reopening the UI', async () => {
  const h = harness(), started = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => started.promise;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: false } });
  h.bridge.handle({ type: 'call.end', data: { reason: 'cancelled' } });
  assert.equal(h.count('endCall'), 0, 'The server call ID is not known until creation completes');
  started.resolve({ callId: 'late-call' }); await settle();
  assert.equal(h.count('endCall'), 1);
  assert.equal(h.calls.find(call => call.name === 'endCall').args[0], 'late-call');
  assert.equal(h.find('call.created').length, 0); assert.equal(h.find('call.failed').length, 0);
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'late-call', initiator: true, peerId: 'host-id', voice: false } });
  await settle();
  assert.equal(h.find('call.connected').length, 0, 'A delayed accepted event cannot revive a cancelled call');
  h.bridge.close();
});

test('accepted socket event before a cancelled call POST resolves is ended and suppressed', async () => {
  const h = harness(), started = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => started.promise;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id' } });
  h.bridge.handle({ type: 'call.end', data: {} });
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'fast-peer', initiator: true, peerId: 'host-id' } });
  await settle();
  assert.equal(h.find('call.connected').length, 0); assert.equal(h.count('endCall'), 1);
  started.resolve({ callId: 'fast-peer' }); await settle();
  assert.equal(h.find('call.created').length, 0);
  h.bridge.close();
});

test('logout during call creation retires the result without using a replacement identity for cleanup', async () => {
  const h = harness(), started = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const oldLive = h.live[0];
  h.overrides.startCall = () => started.promise;
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id' } });
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  await h.session.setSessionTokens(tokenPair('replacement'));
  started.resolve({ callId: 'old-account-call' });
  oldLive.onEvent({ type: 'call.connected', data: { callId: 'old-account-call', initiator: true } });
  await settle();
  assert.equal(h.find('call.created').length, 0); assert.equal(h.find('call.connected').length, 0); assert.equal(h.find('call.failed').length, 0);
  assert.equal(h.count('endCall'), 0, 'Old cleanup must never borrow a new account access token');
  assert.equal(await h.session.getToken(), tokenPair('replacement').accessToken);
  h.bridge.close();
});

test('ending while accept is pending cannot reconnect after the accept response', async () => {
  const h = harness(), accepted = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.acceptCall = () => accepted.promise;
  h.bridge.handle({ type: 'call.accept', data: { callId: 'incoming-id' } });
  await settle(); assert.equal(h.count('acceptCall'), 1);
  h.bridge.handle({ type: 'call.end', data: {} });
  accepted.resolve({ peerId: 'member-id', voice: true }); await settle();
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'incoming-id', initiator: false, peerId: 'member-id', voice: true } }); await settle();
  assert.equal(h.find('call.connected').length, 0);
  assert.ok(h.count('endCall') >= 1);
  h.bridge.close();
});

test('host capability requires the complete approved server tuple', async () => {
  const h = harness(), { approvedHost } = h.load('src/host-access.ts');
  assert.equal(approvedHost(undefined), false);
  assert.equal(approvedHost(approvedAccount()), true);
  for (const patch of [{ role: 'sender' }, { hostStatus: undefined }, { hostStatus: 'pending' }, { hostStatus: 'rejected' }, { hostStatus: 'suspended' }, { isVerifiedHost: undefined }, { isVerifiedHost: false }]) {
    assert.equal(approvedHost({ ...approvedAccount(), user: { ...approvedAccount().user, ...patch } }), false);
  }
  assert.equal(approvedHost({ ...approvedAccount(), verification: 'pending' }), false);
  h.bridge.close();
});

test('unapproved native host actions cannot reach stream, online presence, call accept or publishing endpoints', async () => {
  const cases = [account(), ...['pending','rejected','suspended','approved'].map(status => ({ ...approvedAccount(), user: { ...approvedAccount().user, hostStatus: status, isVerifiedHost: status !== 'approved' } }))];
  for (const denied of cases) {
    const h = harness(); h.overrides.me = () => denied;
    h.bridge.handle({ type: 'stream.start', data: { title: 'Blocked broadcast', category: 'Music' } });
    h.bridge.handle({ type: 'presence.set', data: { online: true, visible: true } });
    h.bridge.handle({ type: 'call.accept', data: { callId: 'incoming' } });
    h.bridge.handle({ type: 'media.post.create', data: { photo: 'data:image/png;base64,AAAA', caption: 'Blocked post', requestId: 2 } });
    h.bridge.handle({ type: 'awards.claim', data: { task: 'mission-id' } });
    h.bridge.handle(payoutMessage());
    h.bridge.handle({ type: 'payout.load', data: { requestId: 2 } });
    await settle();
    for (const name of ['startStream', 'setPresence', 'acceptCall', 'createPost', 'claimAward', 'requestPayout']) assert.equal(h.count(name), 0, `${denied.user.hostStatus || 'member'} cannot invoke ${name}`);
    assert.equal(h.count('payouts'), 1, 'Account-owned history remains available when host capabilities are denied');
    assert.ok(h.find('host.access').every(event => event.data.approved === false));
    assert.equal(h.find('stream.opened').length, 0); assert.equal(h.find('post.saved').length, 0); assert.equal(h.find('call.connected').length, 0);
    h.bridge.handle({ type: 'presence.set', data: { online: false, visible: false } });
    h.bridge.handle({ type: 'stream.end', data: { streamId: 'owned-cleanup' } }); await settle();
    assert.equal(h.count('setPresence'), 1, 'Going offline remains available for cleanup');
    assert.equal(h.count('endStream'), 1, 'Ending an existing broadcast remains available');
    h.bridge.close();
  }
});

test('approved native host actions revalidate server approval before execution', async () => {
  const h = streamingHarness(); h.overrides.me = () => approvedAccount();
  h.overrides.startStream = () => ({ id: 'stream-id' }); h.overrides.streamMessages = () => [];
  h.overrides.setPresence = (online, visible) => ({ online, visible });
  h.overrides.acceptCall = () => ({ peerId: 'member', voice: false });
  h.overrides.createPost = () => ({ id: 'post-id' });
  h.bridge.handle({ type: 'stream.start', data: { title: 'Approved broadcast', category: 'Music' } });
  h.bridge.handle({ type: 'presence.set', data: { online: true, visible: true } });
  h.bridge.handle({ type: 'call.accept', data: { callId: 'incoming' } });
  h.bridge.handle({ type: 'media.post.create', data: { photo: 'data:image/png;base64,AAAA', caption: 'Approved post', requestId: 2 } }); await settle();
  for (const name of ['startStream','setPresence','acceptCall','createPost']) assert.equal(h.count(name), 1);
  assert.equal(h.count('me'), 4); assert.ok(h.calls.filter(call => call.name === 'me').every(call => call.args[0] === true), 'Each host action bypasses older cached account reads');
  assert.equal(h.find('stream.opened').length, 1); assert.equal(h.find('call.connected').length, 1); assert.equal(h.find('post.saved').length, 1);
  h.bridge.close();
});

test('replayed incoming calls and duplicate answers cannot reopen an accepting or connected call', async () => {
  for (const role of ['host', 'user']) {
    const h = harness(), accepted = deferred(), callId = `replayed-${role}-call`;
    await h.session.setSessionTokens(tokenPair());
    h.overrides.me = () => role === 'host' ? approvedAccount() : { ...account(), requiresOnboarding: false };
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    const incoming = { type: 'call.incoming', data: { callId, from: { id: 'peer-id', name: 'Caller' }, voice: true, fromHost: role === 'user' } };
    h.live[0].onEvent(incoming); await settle();
    assert.equal(h.find('call.incoming').length, 1);
    h.overrides.acceptCall = () => accepted.promise;
    h.bridge.handle({ type: 'call.accept', data: { callId } });
    h.bridge.handle({ type: 'call.accept', data: { callId } }); await settle();
    assert.equal(h.count('acceptCall'), 1, `${role}: duplicate answers share the in-flight accept`);
    h.live[0].onEvent(incoming); await settle();
    assert.equal(h.find('call.incoming').length, 1, `${role}: accepting cannot become ringing again`);
    h.live[0].onEvent({ type: 'call.connected', data: { callId, initiator: false, peerId: 'peer-id', voice: true } }); await settle();
    assert.deepEqual(h.incomingActions.resolved.at(-1), { callId, recipientId: 'alice' }, 'An authenticated accepted call retires its native incoming surface');
    h.live[0].onEvent(incoming);
    h.bridge.handle({ type: 'call.accept', data: { callId } }); await settle();
    assert.equal(h.find('call.incoming').length, 1, `${role}: connected cannot become ringing again`);
    assert.equal(h.count('acceptCall'), 1, `${role}: a connected call is not accepted twice`);
    if (role === 'host') {
      h.live[0].onEvent({ ...incoming, data: { ...incoming.data, callId: 'real-waiting-call' } }); await settle();
      assert.equal(h.find('call.incoming').at(-1).data.callId, 'real-waiting-call', 'A different caller still reaches the host waiting-call choice');
    }
    accepted.resolve({ peerId: 'peer-id', voice: true }); await settle();
    assert.equal(h.find('call.failed').length, 0);
    assert.equal(h.count('endCall'), 0);
    h.live[0].onEvent({ type: 'call.ended', data: { callId } }); await settle();
    assert.deepEqual(h.incomingActions.resolved.at(-1), { callId, recipientId: 'alice' }, 'An authenticated ended call also retires late native actions');
    const delivered = h.find('call.incoming').length;
    h.live[0].onEvent(incoming); await settle();
    assert.equal(h.find('call.incoming').length, delivered, `${role}: a delayed ring cannot resurrect an ended call`);
    h.bridge.close();
  }
});

test('approved host accept failures stay on the retryable ring and expose the real error', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'retryable-host-call', from: { id: 'member-id', name: 'Member' }, voice: false } }); await settle();
  h.overrides.acceptCall = () => { throw new h.ApiError('The call service is temporarily unavailable.', 503, 'CALL_ACCEPT_UNAVAILABLE'); };
  h.bridge.handle({ type: 'call.accept', data: { callId: 'retryable-host-call' } }); await settle();
  assert.deepEqual(plain(h.find('call.failed').at(-1).data), { callId: 'retryable-host-call', message: 'The call service is temporarily unavailable.', code: 'CALL_ACCEPT_UNAVAILABLE' });
  assert.equal(h.find('call.ended').length, 0, 'A failed host answer must not navigate away as a locally ended call');
  assert.equal(h.count('endCall'), 0, 'An uncertain answer failure must not cancel a call that may still be ringing');
  assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(), true, 'The incoming ring remains protected while the host can retry');
  h.overrides.acceptCall = () => ({ peerId: 'member-id', voice: false });
  h.bridge.handle({ type: 'call.accept', data: { callId: 'retryable-host-call' } }); await settle();
  assert.equal(h.count('acceptCall'), 2);
  assert.deepEqual(plain(h.find('call.connected').at(-1).data), { callId: 'retryable-host-call', initiator: false, peerId: 'member-id', voice: false });
  h.bridge.close();
});

test('host answering survives a reconnect approval refresh without requiring another answer', async () => {
  const h = harness(), beforeReconnect = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'reconnect-answer', from: { id: 'member-id', name: 'Member' }, voice: true } });
  h.overrides.me = () => beforeReconnect.promise;
  h.overrides.acceptCall = () => ({ peerId: 'member-id', voice: true });
  h.bridge.handle({ type: 'call.accept', data: { callId: 'reconnect-answer' } }); await settle();
  h.overrides.me = () => approvedAccount();
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } }); await settle();
  beforeReconnect.resolve(approvedAccount()); await settle();
  assert.equal(h.count('acceptCall'), 1, 'The one explicit answer continues after fresh approval');
  assert.equal(h.find('call.failed').length, 0);
  assert.equal(h.find('call.connected').at(-1).data.callId, 'reconnect-answer');
  h.bridge.close();
});

test('host accept receipt survives reconnect checking but never crosses real revocation', async () => {
  for (const revoked of [false, true]) {
    const h = harness(), receipt = deferred(), refresh = deferred(), callId = 'host-accept-during-refresh';
    await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.overrides.acceptCall = () => receipt.promise;
    h.bridge.handle({ type: 'call.accept', data: { callId } }); await settle();
    h.overrides.me = () => refresh.promise;
    h.live[0].onEvent(revoked ? { type: 'verification.status', data: { status: 'rejected', hostStatus: 'suspended' } } : { type: 'realtime.status', data: { connected: true } });
    receipt.resolve({ peerId: 'member-id', voice: true }); await settle();
    assert.equal(h.find('call.connected').length, revoked ? 0 : 1);
    assert.equal(h.count('endCall') > 0, revoked, 'Only real revocation can cancel the accepted call');
    refresh.resolve(revoked ? { ...approvedAccount(), user: { ...approvedAccount().user, hostStatus: 'suspended' }, verification: 'rejected' } : approvedAccount()); await settle();
    h.bridge.close();
  }
});

test('authoritative connected event wins when the host accept HTTP response fails', async () => {
  const h = harness(), accepted = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'accepted-host-call', from: { id: 'member-id', name: 'Member' }, voice: true } }); await settle();
  h.overrides.acceptCall = () => accepted.promise;
  h.bridge.handle({ type: 'call.accept', data: { callId: 'accepted-host-call' } }); await settle();
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'accepted-host-call', initiator: false, peerId: 'member-id', voice: true } }); await settle();
  accepted.reject(new h.ApiError('The answer response was interrupted.', 503, 'CONNECTION_INTERRUPTED')); await settle();
  assert.equal(h.find('call.connected').length, 1, 'The server-confirmed accepted call stays connected');
  assert.equal(h.find('call.failed').length, 0, 'A failed HTTP receipt cannot tear down authoritative accepted media');
  assert.equal(h.find('call.ended').length, 0);
  assert.equal(h.count('endCall'), 0, 'The accepted call is never cancelled by the failed receipt');
  h.bridge.close();
});

test('late connected event is not suppressed after a host accept HTTP failure', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'late-accepted-host-call', from: { id: 'member-id', name: 'Member' }, voice: false } }); await settle();
  h.overrides.acceptCall = () => { throw new h.ApiError('The answer response was interrupted.', 503, 'CONNECTION_INTERRUPTED'); };
  h.bridge.handle({ type: 'call.accept', data: { callId: 'late-accepted-host-call' } }); await settle();
  assert.equal(h.find('call.failed').length, 1);
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'late-accepted-host-call', initiator: false, peerId: 'member-id', voice: false } }); await settle();
  assert.equal(h.find('call.connected').length, 1, 'A later server acceptance still opens the call');
  assert.equal(h.find('call.ended').length, 0, 'The failed HTTP receipt never blacklists the call ID');
  assert.equal(h.count('endCall'), 0);
  h.bridge.close();
});

test('member acceptance survives a lost HTTP receipt before or after the accepted socket event', async () => {
  for (const socketFirst of [true, false]) {
    const h = harness(), receipt = deferred(), callId = 'member-accepted-call';
    await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.live[0].onEvent({ type: 'call.incoming', data: { callId, from: { id: 'host-id', name: 'Host' }, voice: true, fromHost: true } });
    h.overrides.acceptCall = () => receipt.promise;
    h.bridge.handle({ type: 'call.accept', data: { callId } }); await settle();
    const connected = { type: 'call.connected', data: { callId, initiator: false, peerId: 'host-id', voice: true } };
    if (socketFirst) h.live[0].onEvent(connected);
    receipt.reject(new h.ApiError('Answer receipt interrupted.', 503)); await settle();
    if (!socketFirst) h.live[0].onEvent(connected);
    await settle();
    assert.equal(h.find('call.connected').length, 1, 'Server acceptance still connects the member');
    assert.equal(h.find('call.failed').length, socketFirst ? 0 : 1, 'A late HTTP failure cannot tear down already accepted media');
    assert.equal(h.find('call.ended').length, 0); assert.equal(h.count('endCall'), 0);
    h.bridge.close();
  }
});

test('a member uncertain accept cannot authorize a late connection after cancellation or a new call', async () => {
  for (const retire of ['cancel', 'new-call', 'refused']) {
    const h = harness(), callId = 'member-retired-answer';
    await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.overrides.acceptCall = () => { throw new h.ApiError('Answer failed.', retire === 'refused' ? 409 : 503); };
    h.bridge.handle({ type: 'call.accept', data: { callId } }); await settle();
    if (retire === 'cancel') h.bridge.handle({ type: 'call.decline', data: { callId } });
    if (retire === 'new-call') { h.overrides.startCall = () => ({ callId: 'replacement-call' }); h.bridge.handle({ type: 'call.start', data: { to: 'another-host', voice: true } }); }
    await settle();
    h.live[0].onEvent({ type: 'call.connected', data: { callId, initiator: false, peerId: 'host-id', voice: true } }); await settle();
    assert.equal(h.find('call.connected').length, 0, retire + ': retired answer cannot connect');
    h.bridge.close();
  }
});

test('admin revocation retires hosted activity and cannot be undone by a pending approval response', async () => {
  const h = streamingHarness(), permission = deferred(), revoked = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startStream = () => ({ id: 'hosted' }); h.overrides.streamMessages = () => [];
  h.bridge.handle({ type: 'stream.start', data: { title: 'Session', category: 'Music' } }); await settle();
  h.overrides.me = () => permission.promise;
  h.bridge.handle({ type: 'presence.set', data: { online: true, visible: true } });
  h.overrides.me = () => revoked.promise;
  h.live[0].onEvent({ type: 'verification.status', data: { status: 'rejected', hostStatus: 'suspended' } });
  assert.equal(h.find('host.access').at(-1).data.approved, false, 'Revocation is immediate before the account refetch completes');
  assert.equal(h.find('stream.ended').at(-1).data.streamId, 'hosted');
  permission.resolve(approvedAccount()); await settle();
  assert.equal(h.count('setPresence'), 0, 'An older positive approval cannot authorize after revocation');
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  revoked.resolve({ ...account(), user: { ...account().user, hostStatus: 'suspended', isVerifiedHost: false } }); await settle();
  assert.equal(h.count('endStream'), 1);
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'denied-incoming', from: { id: 'member' } } }); await settle();
  assert.equal(h.find('call.incoming').length, 0); assert.equal(h.count('declineCall'), 1);
  h.bridge.close();
});

test('a stream created while approval is revoked is ended without opening the camera room', async () => {
  const h = streamingHarness(), pending = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startStream = () => pending.promise;
  h.bridge.handle({ type: 'stream.start', data: { title: 'Session', category: 'Music' } }); await settle();
  assert.equal(h.count('startStream'), 1);
  h.overrides.me = () => ({ ...account(), user: { ...account().user, hostStatus: 'suspended', isVerifiedHost: false } });
  h.live[0].onEvent({ type: 'verification.status', data: { status: 'rejected', hostStatus: 'suspended' } });
  pending.resolve({ id: 'late-hosted' }); await settle();
  assert.equal(h.find('stream.opened').length, 0); assert.equal(h.count('endStream'), 1);
  assert.equal(h.calls.find(call => call.name === 'endStream').args[0], 'late-hosted');
  h.bridge.close();
});

test('a newer denial from the account API invalidates an older positive check even without a socket review', async () => {
  const h = streamingHarness(), older = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.me = () => older.promise;
  h.bridge.handle({ type: 'presence.set', data: { online: true, visible: true } });
  h.overrides.me = () => ({ ...account(), user: { ...account().user, hostStatus: 'suspended', isVerifiedHost: false } });
  h.bridge.handle({ type: 'stream.start', data: { title: 'Denied', category: 'Music' } }); await settle();
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  older.resolve(approvedAccount()); await settle();
  assert.equal(h.count('startStream'), 0); assert.equal(h.count('setPresence'), 0);
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  h.bridge.close();
});

test('an approval notification alone never grants host capability without confirmed account metadata', async () => {
  const h = harness(), refresh = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.me = () => refresh.promise;
  h.live[0].onEvent({ type: 'verification.status', data: { status: 'verified', hostStatus: 'approved' } });
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  refresh.resolve({ ...approvedAccount(), user: { ...approvedAccount().user, isVerifiedHost: false } }); await settle();
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  h.bridge.close();
});

test('reconnect revalidates approval while preserving an established host call until a confirmed denial', async () => {
  const h = harness(), reconnect = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.acceptCall = () => ({ peerId: 'member', voice: false });
  h.bridge.handle({ type: 'call.accept', data: { callId: 'active-host-call' } }); await settle();
  h.overrides.me = () => reconnect.promise;
  const before = h.count('me');
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: false } });
  let access = h.find('host.access').at(-1).data;
  assert.equal(access.approved, false); assert.equal(access.checking, true); assert.equal(access.role, 'host');
  assert.equal(h.count('endCall'), 0, 'Temporary transport loss does not terminate an authorized active call');
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } }); await settle();
  assert.equal(h.count('me'), before + 1, 'Reconnect must fetch the current account even when no review event was received');
  assert.equal(h.calls.filter(call => call.name === 'me').at(-1).args[0], true);
  assert.equal(h.find('host.access').at(-1).data.approved, false, 'New hosting remains unavailable while approval is unknown');
  reconnect.resolve(approvedAccount()); await settle();
  access = h.find('host.access').at(-1).data;
  assert.equal(access.approved, true); assert.equal(access.checking, false); assert.equal(h.count('endCall'), 0);
  const denied = deferred(); h.overrides.me = () => denied.promise;
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: false } });
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } });
  assert.equal(h.count('endCall'), 0);
  denied.resolve({ ...account(), user: { ...account().user, hostStatus: 'suspended', isVerifiedHost: false } }); await settle();
  access = h.find('host.access').at(-1).data;
  assert.equal(access.approved, false); assert.equal(access.checking, false); assert.equal(access.hostStatus, 'suspended');
  assert.equal(h.find('call.ended').at(-1).data.callId, 'active-host-call'); assert.equal(h.count('endCall'), 1);
  h.bridge.close();
});

test('a recovered incoming ring waits for reconnect approval instead of being declined', async () => {
  const h = harness(), checking = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.me = () => checking.promise;
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: false } });
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } });
  const ring = { type: 'call.incoming', data: { callId: 'recovered-ring', from: { id: 'member', name: 'Member' }, voice: false } };
  h.live[0].onEvent(ring); await settle();
  assert.equal(h.count('declineCall'), 0, 'Checking approval is not a decline');
  assert.equal(h.find('call.incoming').length, 0, 'Unknown approval cannot display a new ring');
  checking.resolve(approvedAccount()); await settle();
  assert.equal(h.find('call.incoming').at(-1).data.callId, 'recovered-ring');
  assert.equal(h.count('declineCall'), 0);
  h.bridge.close();
});

test('a failed reconnect approval check stays closed to new hosting without ending the existing broadcast', async () => {
  const h = streamingHarness(), checking = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startStream = () => ({ id: 'existing-live' }); h.overrides.streamMessages = () => [];
  h.bridge.handle({ type: 'stream.start', data: { title: 'Live', category: 'Music' } }); await settle();
  h.overrides.me = () => checking.promise;
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } });
  checking.reject(new h.ApiError('Connection unavailable', 503)); await settle();
  const access = h.find('host.access').at(-1).data;
  assert.equal(access.approved, false); assert.equal(access.checking, true);
  assert.equal(h.count('endStream'), 0); assert.equal(h.find('stream.ended').length, 0);
  assert.equal(h.find('operation.error').at(-1).data.action, 'host.refresh');
  h.bridge.close();
});

test('profile responses crossing an admin review refetch authority before acknowledging the saved profile', async () => {
  for (const approved of [false, true]) {
    const h = harness(), saved = deferred();
    const initial = approved ? { ...account(), requiresOnboarding: false } : approvedAccount();
    await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => initial;
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.overrides.saveProfile = () => saved.promise;
    h.bridge.handle({ type: 'profile.save', data: { name: 'Saved Name', requestId: 27 } });
    const latest = approved ? approvedAccount() : { ...account(), user: { ...account().user, hostStatus: 'suspended', isVerifiedHost: false }, requiresOnboarding: false };
    latest.user.name = 'Saved Name'; h.overrides.me = () => latest;
    h.live[0].onEvent({ type: 'verification.status', data: { status: approved ? 'verified' : 'rejected', hostStatus: approved ? 'approved' : 'suspended' } }); await settle();
    const readsAfterReview = h.count('me');
    saved.resolve(initial); await settle();
    const delivered = h.find('profile.saved').at(-1).data;
    assert.equal(delivered.requestId, 27); assert.equal(delivered.account.user.name, 'Saved Name', 'Ordinary profile data is retained from the current saved account');
    assert.equal(delivered.account.user.role, approved ? 'host' : 'sender');
    assert.equal(delivered.account.user.isVerifiedHost, approved);
    assert.equal(delivered.account.user.hostStatus, approved ? 'approved' : 'suspended');
    assert.equal(h.count('me'), readsAfterReview + 1, 'A stale save response is replaced by a fresh account read');
    h.bridge.close();
  }
});

test('a delayed session restore cannot regrant an approval revoked while the account request was pending', async () => {
  const h = harness(), older = deferred();
  await h.session.setSessionTokens(tokenPair()); h.overrides.me = () => approvedAccount();
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.me = () => older.promise;
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.me = () => ({ ...account(), user: { ...account().user, hostStatus: 'rejected', isVerifiedHost: false }, requiresOnboarding: false });
  h.live[0].onEvent({ type: 'verification.status', data: { status: 'rejected', hostStatus: 'rejected' } }); await settle();
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  older.resolve(approvedAccount()); await settle();
  const restored = h.find('session').at(-1).data;
  assert.equal(restored.user.role, 'sender'); assert.equal(restored.user.hostStatus, 'rejected'); assert.equal(restored.user.isVerifiedHost, false);
  assert.equal(h.find('session').length, 2, 'Restore completes normally using current account state');
  assert.equal(h.find('host.access').at(-1).data.approved, false);
  h.bridge.close();
});

test('resource loading starts before list reads and settles failures with an explicit error', async () => {
  const h = harness(), chats = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.chats = () => {
    assert.equal(h.find('data.loading').filter(event => event.data.resource === 'chats').at(-1).data.loading, true);
    return chats.promise;
  };
  h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
  const resources = ['home', 'notifications', 'catalog', 'chats', 'missed', 'calls', 'transactions', 'posts', 'wallet', 'profileSettings'];
  for (const resource of resources) {
    const loading = h.find('data.loading').filter(event => event.data.resource === resource);
    assert.equal(loading[0].data.loading, true, `${resource} begins loading`);
    assert.equal(loading.at(-1).data.loading, resource === 'chats', `${resource} tracks actual completion`);
  }
  chats.reject(new h.ApiError('Chat history is temporarily unavailable', 503)); await settle();
  const ended = h.find('data.loading').filter(event => event.data.resource === 'chats').at(-1).data;
  assert.equal(ended.loading, false); assert.equal(ended.error, 'Chat history is temporarily unavailable');
  assert.equal(h.find('data.chats').length, 0, 'A failed read must not masquerade as an empty list');
  h.bridge.close();
});

test('chat pagination retires appended pages superseded by a fresh inbox snapshot', async () => {
  for (const outcome of ['success', 'error']) {
    const h = harness(), append = deferred(), refresh = deferred();
    await h.session.setSessionTokens(tokenPair());
    h.overrides.chats = page => page === 2 ? append.promise : refresh.promise;
    try {
      h.bridge.handle({ type: 'chats.reload', data: { page: 2 } }); await settle();
      h.bridge.handle({ type: 'chats.reload', data: { page: 1 } }); await settle();
      const snapshot = { chats: [], total: 0, page: 1, limit: 20, unreadCount: 0, unreadConversations: 0 };
      refresh.resolve(snapshot); await settle();
      const loadingCount = h.find('data.loading').filter(event => event.data.resource === 'chats').length;
      if (outcome === 'success') append.resolve({ ...snapshot, chats: [{ user: { id: 'retired-peer' }, unread: 1 }], page: 2, total: 21 });
      else append.reject(new h.ApiError('Retired page failed', 503));
      await settle();
      assert.deepEqual(h.find('data.chats').map(event => event.data.page), [1], 'An old append cannot restore rows after an authoritative refresh');
      assert.equal(h.find('data.loading').filter(event => event.data.resource === 'chats').length, loadingCount, 'A stale append cannot settle newer loading state');
      assert.equal(h.find('operation.error').length, 0, 'Stale page failures remain silent');
    } finally { h.bridge.close(); }
  }
});

test('chat pagination results cannot cross an authenticated account change', async () => {
  const h = harness(), append = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.chats = () => append.promise;
  try {
    h.bridge.handle({ type: 'chats.reload', data: { page: 2 } }); await settle();
    await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('next'));
    const loadingCount = h.find('data.loading').filter(event => event.data.resource === 'chats').length;
    append.resolve({ chats: [{ user: { id: 'previous-account-peer' }, unread: 1 }], total: 21, page: 2, limit: 20 }); await settle();
    assert.equal(h.find('data.chats').length, 0, 'Previous account conversations must never enter the new inbox');
    assert.equal(h.find('data.loading').filter(event => event.data.resource === 'chats').length, loadingCount);
  } finally { h.bridge.close(); }
});

test('stale home and search reads cannot finish or error a newer skeleton', async () => {
  for (const [type, resource] of [['home.reload', 'home'], ['hosts.search', 'search']]) {
    const h = harness(), older = deferred(), newer = deferred();
    h.overrides.home = query => query.q === 'old' ? older.promise : newer.promise;
    h.bridge.handle({ type, data: { q: 'old', page: 1 } });
    h.bridge.handle({ type, data: { q: 'latest', page: 2 } });
    older.reject(new h.ApiError('Old request failed', 503)); await settle();
    let loading = h.find('data.loading').filter(event => event.data.resource === resource);
    assert.equal(loading.length, 2); assert.ok(loading.every(event => event.data.loading));
    assert.equal(h.find('operation.error').length, 0, 'Stale failures cannot show over the current request');
    newer.resolve({ hosts: [], total: 0, page: 2 }); await settle();
    loading = h.find('data.loading').filter(event => event.data.resource === resource);
    assert.equal(loading.length, 3); assert.equal(loading[2].data.loading, false);
    assert.equal(loading[2].data.q, 'latest'); assert.equal(loading[2].data.page, 2);
    assert.equal(loading[2].data.error, undefined);
    h.bridge.close();
  }
});

test('thread loading follows the newest conversation and ends after its messages arrive', async () => {
  const h = harness(), older = deferred(), newer = deferred();
  h.overrides.thread = id => id === 'old-peer' ? older.promise : newer.promise;
  h.bridge.handle({ type: 'chat.open', data: { with: 'old-peer' } });
  h.bridge.handle({ type: 'chat.open', data: { with: 'new-peer' } });
  older.resolve({ messages: [{ text: 'old private message' }] }); await settle();
  assert.equal(h.find('data.thread').length, 0);
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'thread' && !event.data.loading).length, 0);
  newer.resolve({ messages: [{ text: 'new message' }] }); await settle();
  const thread = h.find('data.thread')[0]; assert.equal(thread.data.with, 'new-peer');
  const done = h.find('data.loading').filter(event => event.data.resource === 'thread').at(-1);
  assert.equal(done.data.loading, false); assert.ok(h.posts.indexOf(done) > h.posts.indexOf(thread));
  h.bridge.close();
});

test('conversation reload validates page requests and keeps the latest response authoritative', async () => {
  const h = harness(), old = deferred(), latest = deferred();
  for (const page of [0, -1, 1.5, '2', 10001]) {
    const message = { type: 'chats.reload', data: { page } };
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify(message)), null);
    h.bridge.handle(message);
  }
  assert.equal(h.count('chats'), 0);
  h.overrides.chats = page => page === 1 ? old.promise : latest.promise;
  h.bridge.handle({ type: 'chats.reload', data: {} });
  h.bridge.handle({ type: 'chats.reload', data: { page: 2 } });
  old.resolve({ chats: [{ last: 'Stale first page' }], page: 1 }); await settle();
  assert.equal(h.find('data.chats').length, 0);
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'chats' && !event.data.loading).length, 0);
  latest.resolve({ chats: [{ last: 'Current second page' }], page: 2, unreadCount: 8 }); await settle();
  assert.equal(h.find('data.chats')[0].data.page, 2);
  assert.equal(h.find('data.chats')[0].data.unreadCount, 8);
  assert.equal(h.find('data.loading').at(-1).data.page, 2);
  assert.equal(h.find('data.loading').at(-1).data.loading, false);
  h.bridge.close();
});

test('mark all read waits for the server, rejects duplicate submissions and reloads real unread counts', async () => {
  const h = harness(), write = deferred(), reload = deferred();
  h.overrides.readAllChats = () => write.promise;
  h.overrides.chats = () => reload.promise;
  h.bridge.handle({ type: 'chats.readAll', data: {} });
  h.bridge.handle({ type: 'chats.readAll', data: {} });
  await settle();
  assert.equal(h.count('readAllChats'), 1);
  assert.equal(h.find('chats.readAll').length, 0, 'A tap is not a read acknowledgment');
  assert.equal(h.find('data.chats').length, 0);
  write.resolve({ updated: 9, readAt: '2026-10-13T09:00:00.000Z' }); await settle();
  assert.equal(h.find('chats.readAll')[0].data.updated, 9);
  assert.equal(h.count('chats'), 1);
  assert.equal(h.find('data.chats').length, 0, 'Do not fabricate zero unread after acknowledgment');
  reload.resolve({ chats: [{ unread: 1 }], unreadCount: 1, unreadConversations: 1 }); await settle();
  assert.equal(h.find('data.chats')[0].data.unreadCount, 1, 'A message arriving during read-all stays unread');
  assert.equal(h.find('data.loading').at(-1).data.loading, false);
  h.bridge.close();
});

test('failed or retired read-all work cannot acknowledge or clear unread conversations', async () => {
  const h = harness();
  h.overrides.readAllChats = () => { throw new h.ApiError('Read status could not be saved', 503); };
  h.bridge.handle({ type: 'chats.readAll', data: {} }); await settle();
  assert.equal(h.find('chats.readAll').length, 0);
  assert.equal(h.count('chats'), 0);
  assert.equal(h.find('operation.error')[0].data.action, 'chats.readAll');
  const pending = deferred(); h.overrides.readAllChats = () => pending.promise;
  h.bridge.handle({ type: 'chats.readAll', data: {} });
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  pending.resolve({ updated: 3, readAt: '2026-10-13T09:00:00.000Z' }); await settle();
  assert.equal(h.find('chats.readAll').length, 0);
  assert.equal(h.count('chats'), 0);
  h.bridge.close();
});

test('thread loads preserve unread state and never substitute for visible-message acknowledgment', async () => {
  const h = harness(), pending = deferred();
  h.overrides.thread = () => pending.promise;
  h.overrides.chats = () => ({ chats: [{ user: { id: 'peer' }, unread: 7 }], unreadCount: 7 });
  h.bridge.handle({ type: 'chat.open', data: { with: 'peer' } });
  assert.equal(h.count('chats'), 0, 'Opening a thread must not optimistically reset counts');
  pending.resolve({ messages: [{ id: 'message-id', text: 'Fetched message', mine: false }] }); await settle();
  assert.equal(h.find('data.thread')[0].data.messages[0].readAt, undefined);
  assert.equal(h.count('readChatMessages'), 0, 'Loading history never marks an unseen fetched row read');
  assert.equal(h.count('chats'), 0, 'History loading does not announce changed unread counts');
  h.overrides.thread = () => { throw new h.ApiError('Messages unavailable', 503); };
  h.bridge.handle({ type: 'chat.open', data: { with: 'other-peer' } }); await settle();
  assert.equal(h.find('data.thread').length, 1);
  assert.equal(h.count('chats'), 0, 'Failed history does not announce a read');
  h.bridge.close();
});

test('read receipt and reconnect invalidations reload conversations and stop after logout', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const initial = h.count('chats');
  h.overrides.chats = () => ({ chats: [], unreadCount: 4, unreadConversations: 2 });
  h.live[0].onEvent({ type: 'chats.updated', data: {} }); await settle();
  assert.equal(h.count('chats'), initial + 1);
  assert.equal(h.find('data.chats').at(-1).data.unreadCount, 4);
  assert.equal(h.find('chats.updated').length, 0, 'Internal invalidations are consumed by the native bridge');
  h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } }); await settle();
  assert.equal(h.count('chats'), initial + 2);
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  h.live[0].onEvent({ type: 'chats.updated', data: {} }); await settle();
  assert.equal(h.count('chats'), initial + 2);
  h.bridge.close();
});

test('a successful message send refreshes conversations while failed sends leave server unread state intact', async () => {
  const h = harness(), pending = deferred();
  h.overrides.sendMessage = () => pending.promise;
  h.bridge.handle({ type: 'chat.send', data: { to: 'peer', text: 'Hello' } });
  assert.equal(h.count('chats'), 0);
  pending.resolve({}); await settle();
  assert.equal(h.count('chats'), 1);
  h.overrides.sendMessage = () => { throw new h.ApiError('Message could not be sent', 503); };
  h.bridge.handle({ type: 'chat.send', data: { to: 'peer', text: 'Try again' } }); await settle();
  assert.equal(h.count('chats'), 1);
  assert.equal(h.find('operation.error').at(-1).data.action, 'chat.send');
  h.bridge.close();
});

test('approved hosts message other hosts, while unapproved hosts are stopped before the API', async () => {
  for (const status of ['approved', 'pending', 'suspended']) {
    const h = harness();
    h.overrides.me = () => ({ ...approvedAccount(), user: { ...approvedAccount().user, serverRole: 'host', role: status === 'approved' ? 'host' : 'sender', hostStatus: status, isVerifiedHost: status === 'approved' }, verification: status === 'approved' ? 'verified' : 'pending' });
    h.overrides.home = () => ({ hosts: [{ id: 'other-host', verified: true }], stage: [] });
    await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
    h.bridge.handle({ type: 'chat.open', data: { with: 'other-host' } }); await settle();
    h.bridge.handle({ type: 'chat.send', data: { to: 'other-host', text: 'Hello' } }); await settle();
    if (status === 'approved') {
      assert.equal(h.count('thread'), 1, 'The open conversation is read before the first send');
      assert.equal(h.count('sendMessage'), 1, 'Approved hosts message other hosts');
    } else {
      assert.equal(h.count('thread'), 0); assert.equal(h.count('sendMessage'), 0);
      assert.match(h.find('operation.error').at(-1).data.message, /Host profile is not active/);
    }
    h.bridge.close();
  }
});

test('members applying to host still load and send valid member conversations', async () => {
  const h = harness();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false, user: { ...account().user, serverRole: 'user', hostStatus: 'pending' } });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  assert.ok(h.count('chats') > 0, 'A pending application does not hide a member inbox');
  h.bridge.handle({ type: 'chat.send', data: { to: 'approved-host', text: 'Hello' } }); await settle();
  assert.equal(h.count('thread'), 1, 'A normal send checks the conversation when there is no loaded thread');
  assert.equal(h.count('sendMessage'), 1);
  h.bridge.close();
});

test('read-only host welcomes cannot send until an authoritative member reply unlocks the conversation', async () => {
  const h = harness();
  h.overrides.me = () => ({ ...approvedAccount(), user: { ...approvedAccount().user, serverRole: 'host' } });
  h.overrides.thread = () => ({ messages: [], canSend: false, sendDisabledReason: 'Wait for this member to reply.' });
  h.overrides.chats = () => ({ chats: [{ user: { id: 'member', role: 'sender', serverRole: 'user' }, canSend: false }] });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.bridge.handle({ type: 'chat.open', data: { with: 'member' } }); await settle();
  assert.equal(h.find('data.thread').at(-1).data.canSend, false);
  h.bridge.handle({ type: 'chat.send', data: { to: 'member', text: 'Hello' } }); await settle();
  assert.equal(h.count('sendMessage'), 0);
  h.overrides.chats = () => ({ chats: [{ user: { id: 'member', role: 'sender', serverRole: 'user' }, canSend: true }] });
  h.live[0].onEvent({ type: 'chats.updated', data: {} }); await settle();
  h.bridge.handle({ type: 'chat.send', data: { to: 'member', text: 'Thanks for replying' } }); await settle();
  assert.equal(h.count('sendMessage'), 1, 'A member reply unlocks the cached read-only thread');
  h.bridge.close();
});

test('failed thread authorization never sends and a retired authorization cannot borrow a new login', async () => {
  const h = harness(), pending = deferred();
  h.overrides.thread = () => { throw new h.ApiError('Conversation unavailable', 403); };
  h.bridge.handle({ type: 'chat.send', data: { to: 'peer', text: 'Hello' } }); await settle();
  assert.equal(h.count('sendMessage'), 0);
  h.overrides.thread = () => pending.promise;
  h.bridge.handle({ type: 'chat.send', data: { to: 'peer', text: 'Pending' } }); await settle();
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  pending.resolve({ messages: [], canSend: true }); await settle();
  assert.equal(h.count('sendMessage'), 0);
  h.bridge.close();
});

test('profile settings and privacy messages accept only supported preferences, never account authority or call availability', async () => {
  const h = harness();
  const invalid = [
    { type: 'profile.settings.save', data: {} }, { type: 'profile.settings.save', data: { requestId: 1 } },
    { type: 'profile.settings.save', data: { role: 'host', hostStatus: 'approved' } },
    { type: 'profile.settings.save', data: { appearance: 'javascript:alert(1)' } },
    { type: 'profile.settings.save', data: { pushNotifications: 1 } },
    { type: 'profile.settings.save', data: { matchCategory: 'Fake category' } },
    { type: 'profile.settings.save', data: { languages: ['English', ' english '] } },
    { type: 'profile.settings.save', data: { languages: ['<script>'] } },
    { type: 'profile.settings.save', data: { city: 'x'.repeat(101) } },
    { type: 'privacy.save', data: { allowRequests: true } }, { type: 'privacy.save', data: { showActivity: 'true' } },
    { type: 'settings.set', data: { showMvps: true } }, { type: 'blocked.load', data: { page: -1 } },
    { type: 'block.set', data: { id: '../other-user', blocked: true } }, { type: 'block.set', data: { id: 'user', blocked: 'false' } },
  ];
  for (const message of invalid) { assert.equal(h.webMessages.parseWebMessage(JSON.stringify(message)), null); h.bridge.handle(message); }
  for (const data of [{ matchCategory: null }, { appearance: 'system' }, { languages: ['English', 'हिन्दी'] }, { city: '' }]) assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'profile.settings.save', data })));
  await settle(); assert.equal(h.calls.length, 0); h.bridge.close();
});

test('notification filters and mutations reject malformed data before making requests', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  for (const category of ['all', 'gifts', 'calls', 'follows', 'payments']) assert.ok(parse({ type: 'notifications.load', data: { category } }));
  for (const category of ['followers', 'messages', ['gifts'], 1, null]) assert.equal(parse({ type: 'notifications.load', data: { category } }), null);
  for (const data of [{ page: 0 }, { page: 1.5 }, { page: 10001 }, { limit: 0 }, { limit: 101 }, { q: 'x'.repeat(101) }, { status: 'archived' }, { audience: 'admin' }, { since: 'yesterday' }, { since: '2026-99-99T00:00:00Z' }, { since: '2026-02-31T00:00:00Z' }, { sort: 'random' }, { userId: 'other-user' }, { requestId: -1 }]) {
    const message = { type: 'notifications.load', data }; assert.equal(parse(message), null); h.bridge.handle(message);
  }
  for (const type of ['notifications.read', 'notifications.unread']) {
    for (const ids of [[], ['../note'], ['note', 'note'], Array.from({ length: 101 }, (_, i) => `note-${i}`)]) assert.equal(parse({ type, data: { ids, requestId: 1 } }), null);
    assert.equal(parse({ type, data: { ids: ['note'], requestId: 1, userId: 'other-user' } }), null);
  }
  assert.equal(parse({ type: 'notifications.unread', data: { ids: ['note'] } }), null);
  assert.equal(parse({ type: 'notifications.readAll', data: {} }), null);
  assert.equal(parse({ type: 'notifications.readAll', data: { requestId: 1, ids: ['note'] } }), null);
  assert.ok(parse({ type: 'notifications.read', data: { ids: ['note'] } }), 'Legacy read messages remain valid');
  assert.ok(parse({ type: 'notifications.load', data: { page: 2, limit: 20, q: 'music', status: 'unread', audience: 'personal', since: '2026-10-01T00:00:00.000Z', sort: 'oldest', requestId: 4 } }));
  assert.ok(parse({ type: 'notifications.load', data: { since: '2026-10-01T05:30:00+05:30' } }));
  for (const data of [
    { before: 'yesterday' }, { before: '2026-02-31T00:00:00Z' },
    { since: '2026-10-02T00:00:00Z', before: '2026-10-01T00:00:00Z' },
    { since: '2026-10-01T00:00:00Z', before: '2026-10-01T05:30:00+05:30' },
  ]) { const message = { type: 'notifications.load', data }; assert.equal(parse(message), null); h.bridge.handle(message); }
  assert.ok(parse({ type: 'notifications.load', data: { before: '2026-10-01T00:00:00.000Z' } }));
  assert.ok(parse({ type: 'notifications.load', data: { since: '2026-10-01T05:30:00+05:30', before: '2026-10-02T00:00:00.000Z' } }));
  assert.equal(h.calls.length, 0); h.bridge.close();
});

test('notification queries correlate load states and discard stale filters, accounts and documents', async () => {
  const h = harness(), old = deferred(), next = deferred();
  h.overrides.notifications = query => query.status === 'read' ? old.promise : next.promise;
  h.bridge.handle({ type: 'notifications.load', data: { status: 'read', page: 1, requestId: 1 } });
  h.bridge.handle({ type: 'notifications.load', data: { status: 'unread', page: 2, requestId: 2 } });
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'notifications').map(call => call.args)), [[{ status: 'read', page: 1 }], [{ status: 'unread', page: 2 }]], 'Request metadata is not sent to the API');
  old.resolve({ items: [{ id: 'old' }] }); await settle(); assert.equal(h.find('data.notifications').length, 0);
  next.resolve({ items: [{ id: 'new' }], page: 2 }); await settle();
  assert.equal(h.find('data.notifications')[0].data.requestId, 2); assert.equal(h.find('data.notifications')[0].data.items[0].id, 'new');
  assert.deepEqual(h.find('data.loading').map(event => [event.data.requestId, event.data.page, event.data.loading]), [[1, 1, true], [2, 2, true], [2, 2, false]]);
  const lateDocument = deferred(); h.overrides.notifications = () => lateDocument.promise;
  h.bridge.handle({ type: 'notifications.load', data: { requestId: 3 } }); h.bridge.documentLoading(); lateDocument.resolve({ items: [{ id: 'retired-document' }] }); await settle();
  assert.equal(h.find('data.notifications').length, 1);
  const lateAccount = deferred(); h.overrides.notifications = () => lateAccount.promise;
  h.bridge.handle({ type: 'notifications.load', data: { requestId: 4 } }); await h.session.clearToken(); lateAccount.resolve({ items: [{ id: 'retired-account' }] }); await settle();
  assert.equal(h.find('data.notifications').length, 1); h.bridge.close();
});

test('global notification refresh preserves the owned filter and request while refreshing from page one', async () => {
  const h = harness(), older = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'notifications').at(-1).args), [null], 'Legacy background loads have no filter before the inbox owns one');
  h.overrides.notifications = query => query?.page === 3 ? older.promise : { items: [{ id: 'matching-note' }], page: query?.page || 1, unreadCount: 4 };
  const query = { q: 'my update', status: 'unread', audience: 'personal', since: '2026-10-01T00:00:00.000Z', before: '2026-10-02T00:00:00.000Z', sort: 'oldest', page: 3, limit: 20 };
  h.bridge.handle({ type: 'notifications.load', data: { ...query, requestId: 15 } });
  h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'notifications').at(-1).args), [{ ...query, page: 1 }]);
  assert.equal(h.find('data.notifications').at(-1).data.requestId, 15); assert.equal(h.find('data.notifications').at(-1).data.page, 1);
  const states = h.find('data.loading').filter(event => event.data.resource === 'notifications').slice(-2);
  assert.deepEqual(states.map(event => [event.data.requestId, event.data.page, event.data.loading]), [[15, 1, true], [15, 1, false]]);
  const delivered = h.find('data.notifications').length;
  older.resolve({ items: [{ id: 'old-page' }], page: 3 }); await settle();
  assert.equal(h.find('data.notifications').length, delivered, 'The older page cannot append after background refresh restarts the filter'); h.bridge.close();
});

test('notification query ownership is cleared by document, logout and account replacement', async () => {
  for (const retirement of ['document', 'logout', 'account']) {
    const h = harness(); await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({ type: 'notifications.load', data: { q: 'private previous search', status: 'read', requestId: 20 } }); await settle();
    if (retirement === 'document') h.bridge.documentLoading();
    else if (retirement === 'logout') { h.bridge.handle({ type: 'auth.logout', data: {} }); await settle(); await h.session.setSessionTokens(tokenPair('bob')); }
    else { await h.session.clearToken(); await h.session.setSessionTokens(tokenPair('bob')); }
    h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
    assert.deepEqual(plain(h.calls.filter(call => call.name === 'notifications').at(-1).args), [null], `${retirement} retires the prior inbox query`);
    assert.equal(h.find('data.notifications').at(-1).data.requestId, undefined); h.bridge.close();
  }
});

test('notification load failures stay correlated instead of sending an unkeyed stale search error', async () => {
  const h = harness(); h.overrides.notifications = () => { throw new h.ApiError('Prior search unavailable', 503); };
  h.bridge.handle({ type: 'notifications.load', data: { q: 'previous query', requestId: 27 } }); await settle();
  const failed = h.find('data.loading').at(-1).data;
  assert.equal(failed.requestId, 27); assert.equal(failed.error, 'Prior search unavailable'); assert.equal(failed.loading, false);
  assert.equal(h.find('operation.error').length, 0, 'A debouncing UI can ignore the retired request without a generic error ending its new skeleton');
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'notifications.load', data: { q: 'owned retry', requestId: 28 } }); await settle();
  h.bridge.handle({ type: 'data.reload', data: {} }); await settle();
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'notifications').at(-1).data.requestId, 28);
  assert.equal(h.find('operation.error').length, 0, 'Background failures keep the same inbox request correlation');
  assert.ok(h.find('data.error').length, 'Global refresh can still report an aggregate failure');
  h.bridge.handle({ type: 'notifications.load', data: {} }); await settle();
  assert.equal(h.find('operation.error').at(-1).data.action, 'notifications.load', 'Legacy messages retain generic error behavior'); h.bridge.close();
});

test('notification read actions wait for acknowledgement, preserve write failures and keep inbox loads independent', async () => {
  const h = harness(), write = deferred(); h.overrides.updateNotificationRead = () => write.promise;
  const message = { type: 'notifications.unread', data: { ids: ['note'], requestId: 5 } };
  h.bridge.handle(message); h.bridge.handle(message); await settle();
  assert.equal(h.count('updateNotificationRead'), 1); assert.equal(h.find('notifications.saved').length, 0);
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'notifications').length, 0);
  write.resolve({ count: 1, unreadCount: 3, totalCount: 8 }); await settle();
  assert.deepEqual(plain(h.find('notifications.saved')[0].data), { ids: ['note'], read: false, requestId: 5, count: 1, unreadCount: 3, totalCount: 8 });
  assert.equal(h.count('home'), 1); assert.equal(h.count('notifications'), 0, 'The web inbox owns its current query');
  h.overrides.updateNotificationRead = () => ({ count: 3, unreadCount: 0, totalCount: 8 });
  h.bridge.handle({ type: 'notifications.readAll', data: { requestId: 6 } }); await settle();
  assert.deepEqual(plain(h.calls.filter(call => call.name === 'updateNotificationRead').at(-1).args), [{ all: true, read: true }]);
  assert.equal(h.find('notifications.saved').at(-1).data.all, true);
  h.overrides.updateNotificationRead = () => { throw new h.ApiError('Notification update unavailable', 503); };
  h.bridge.handle({ type: 'notifications.read', data: { ids: ['note'], requestId: 7 } }); await settle();
  assert.deepEqual(plain(h.find('notifications.error')[0].data), { requestId: 7, message: 'Notification update unavailable' });
  assert.equal(h.find('operation.error').length, 0); assert.equal(h.find('data.loading').filter(event => event.data.resource === 'notifications').length, 0);
  h.overrides.readNotifications = () => ({ items: [{ id: 'legacy', read: true }], unreadCount: 0 });
  h.bridge.handle({ type: 'notifications.read', data: { ids: ['legacy'] } }); await settle();
  assert.equal(h.count('readNotifications'), 1); assert.equal(h.find('data.notifications').at(-1).data.items[0].id, 'legacy'); h.bridge.close();
});

test('notification mutation results and failures never leak to replacement documents or accounts', async () => {
  for (const retirement of ['document', 'account']) {
    for (const failure of [false, true]) {
      const h = harness(), write = deferred(); h.overrides.updateNotificationRead = () => write.promise;
      h.bridge.handle({ type: 'notifications.read', data: { ids: ['note'], requestId: 8 } });
      if (retirement === 'document') h.bridge.documentLoading(); else await h.session.clearToken();
      if (failure) write.reject(new h.ApiError('Old error', 503)); else write.resolve({ count: 1, unreadCount: 0, totalCount: 1 });
      await settle(); assert.equal(h.find('notifications.saved').length, 0); assert.equal(h.find('notifications.error').length, 0); assert.equal(h.count('home'), 0); h.bridge.close();
    }
  }
});

test('public profiles and posts validate target IDs and keep target/request metadata through loading and failure', async () => {
  const h = harness();
  for (const message of [
    { type: 'profile.load', data: { id: '../member' } }, { type: 'profile.load', data: { id: 'host', url: 'https://example.test' } },
    { type: 'profile.posts.load', data: { id: 'host', page: 0 } }, { type: 'profile.posts.load', data: { id: 'host', page: 1.5 } },
    { type: 'profile.posts.load', data: { id: 'host', requestId: -1 } }, { type: 'follow.set', data: { id: 'host', on: true, role: 'host' } },
  ]) { assert.equal(h.webMessages.parseWebMessage(JSON.stringify(message)), null); h.bridge.handle(message); }
  assert.equal(h.calls.length, 0);
  h.overrides.publicProfile = id => ({ id, name: 'Aster', role: 'host', serverRole: 'host', followingCount: 3, followers: 42, following: false, joined: '', interests: [] });
  h.bridge.handle({ type: 'profile.load', data: { id: 'host', requestId: 5 } }); await settle();
  assert.equal(h.find('data.publicProfile')[0].data.id, 'host'); assert.equal(h.find('data.publicProfile')[0].data.requestId, 5);
  assert.deepEqual(h.find('data.loading').map(event => [event.data.resource, event.data.id, event.data.requestId, event.data.loading]), [['publicProfile', 'host', 5, true], ['publicProfile', 'host', 5, false]]);
  h.overrides.publicPosts = () => { throw new h.ApiError('Posts are temporarily unavailable', 503); };
  h.bridge.handle({ type: 'profile.posts.load', data: { id: 'host', page: 2, requestId: 6 } }); await settle();
  const failure = h.find('data.loading').at(-1).data;
  assert.equal(failure.id, 'host'); assert.equal(failure.page, 2); assert.equal(failure.requestId, 6); assert.equal(failure.loading, false); assert.equal(failure.error, 'Posts are temporarily unavailable');
  assert.equal(h.find('data.publicPosts').length, 0, 'Media failure does not fabricate an empty gallery');
  assert.equal(h.find('data.publicProfile').length, 1, 'A failed gallery does not remove the loaded identity');
  h.bridge.close();
});

test('profile MVP requests validate periods and correlate real supporters, stale reads and failures', async () => {
  const h = harness(), target = '507f1f77bcf86cd799439021', supporter = '507f1f77bcf86cd799439022';
  const parse = data => h.webMessages.parseWebMessage(JSON.stringify({ type: 'profile.mvps.load', data }));
  for (const period of ['week', 'all']) assert.ok(parse({ id: target, period, requestId: 1 }));
  for (const data of [
    {}, { id: target, period: 'week' }, { id: target, period: 'week', requestId: 0 },
    { id: target, period: 'daily', requestId: 1 }, { id: '../profile', period: 'week', requestId: 1 },
    { id: target, period: 'all', requestId: 1, userId: target },
  ]) {
    assert.equal(parse(data), null, JSON.stringify(data));
    h.bridge.handle({ type: 'profile.mvps.load', data });
  }
  assert.equal(h.count('profileMvps'), 0, 'Rejected WebMessages never reach the API');
  const supporters = [{ id: supporter, name: 'Riya', avatarUrl: null, coins: 12500, serverRole: 'user', verified: false }];
  h.overrides.profileMvps = (id, period) => ({ id, period, supporters });
  h.bridge.handle({ type: 'profile.mvps.load', data: { id: target, period: 'week', requestId: 7 } }); await settle();
  assert.deepEqual(plain(h.calls.find(call => call.name === 'profileMvps').args), [target, 'week']);
  assert.deepEqual(plain(h.find('data.profileMvps')[0].data), { id: target, period: 'week', supporters, requestId: 7 });
  assert.deepEqual(plain(h.find('data.loading').map(event => event.data)), [
    { resource: 'profileMvps', loading: true, id: target, period: 'week', requestId: 7 },
    { resource: 'profileMvps', loading: false, id: target, period: 'week', requestId: 7 },
  ]);

  const old = deferred(), latest = deferred();
  h.overrides.profileMvps = (_id, period) => period === 'week' ? old.promise : latest.promise;
  h.bridge.handle({ type: 'profile.mvps.load', data: { id: target, period: 'week', requestId: 8 } });
  h.bridge.handle({ type: 'profile.mvps.load', data: { id: target, period: 'all', requestId: 9 } });
  old.resolve({ id: target, period: 'week', supporters: [{ ...supporters[0], coins: 500 }] });
  latest.resolve({ id: target, period: 'all', supporters: [{ ...supporters[0], coins: 15000 }] }); await settle();
  assert.deepEqual(plain(h.find('data.profileMvps').map(event => [event.data.period, event.data.requestId, event.data.supporters[0].coins])),
    [['week', 7, 12500], ['all', 9, 15000]], 'A superseded period cannot replace the latest tab');

  h.overrides.profileMvps = () => { throw new h.ApiError('Supporters are temporarily unavailable', 503); };
  h.bridge.handle({ type: 'profile.mvps.load', data: { id: target, period: 'week', requestId: 10 } }); await settle();
  const failure = h.find('data.loading').at(-1).data;
  assert.deepEqual(plain(failure), { resource: 'profileMvps', loading: false, id: target, period: 'week', requestId: 10, error: 'Supporters are temporarily unavailable' });
  assert.equal(h.find('data.profileMvps').length, 2, 'A failed refresh never fabricates an empty ranking');
  h.bridge.close();
});

test('public profile and gallery reads suppress earlier people and previous sessions', async () => {
  const h = harness(), old = deferred(), next = deferred(), oldPosts = deferred(), nextPosts = deferred();
  h.overrides.publicProfile = id => id === 'old' ? old.promise : next.promise;
  h.overrides.publicPosts = id => id === 'old' ? oldPosts.promise : nextPosts.promise;
  for (const [id, requestId] of [['old', 1], ['next', 2]]) {
    h.bridge.handle({ type: 'profile.load', data: { id, requestId } });
    h.bridge.handle({ type: 'profile.posts.load', data: { id, requestId } });
  }
  old.resolve({ id: 'old' }); oldPosts.resolve({ posts: [], total: 0, page: 1, limit: 12 }); await settle();
  assert.equal(h.find('data.publicProfile').length, 0); assert.equal(h.find('data.publicPosts').length, 0);
  next.resolve({ id: 'next', name: 'Next' }); nextPosts.resolve({ posts: [{ id: 'next-post' }], total: 1, page: 1, limit: 12 }); await settle();
  assert.equal(h.find('data.publicProfile')[0].data.id, 'next'); assert.equal(h.find('data.publicPosts')[0].data.posts[0].id, 'next-post');
  const late = deferred(); h.overrides.publicProfile = () => late.promise;
  h.bridge.handle({ type: 'profile.load', data: { id: 'late', requestId: 3 } });
  await h.session.clearToken(); late.resolve({ id: 'late' }); await settle();
  assert.equal(h.find('data.publicProfile').length, 1, 'Account changes retire profile reads'); h.bridge.close();
});

test('follow waits for acknowledgement, protects in-flight relationship reads and exposes recoverable write failures', async () => {
  const h = harness(), write = deferred(), oldRead = deferred();
  h.overrides.publicProfile = () => oldRead.promise;
  h.overrides.follow = () => write.promise;
  h.bridge.handle({ type: 'profile.load', data: { id: 'host', requestId: 3 } });
  const message = { type: 'follow.set', data: { id: 'host', on: true, requestId: 4 } };
  h.bridge.handle(message); h.bridge.handle(message); await settle();
  assert.equal(h.count('follow'), 1, 'Duplicate pending follows are serialized per target'); assert.equal(h.find('follow.saved').length, 0);
  write.resolve({ following: true }); await settle();
  const saved = h.find('follow.saved')[0].data;
  assert.equal(saved.id, 'host'); assert.equal(saved.on, true); assert.equal(saved.requestId, 4);
  assert.equal(h.count('publicProfile'), 1, 'Acknowledging a follow does not start another profile skeleton'); assert.equal(h.count('profileSettings'), 1); assert.equal(h.count('home'), 1);
  oldRead.resolve({ id: 'host', following: false, followers: 41 }); await settle();
  assert.equal(h.find('data.publicProfile')[0].data.profile.following, true, 'An old relationship read cannot undo the acknowledged follow');
  assert.equal(h.find('data.publicProfile')[0].data.profile.followers, 42, 'The acknowledged relationship updates the count once');
  assert.equal(h.find('data.publicProfile')[0].data.requestId, 3);
  h.overrides.follow = () => { throw new h.ApiError('Follow unavailable', 503); };
  h.bridge.handle({ type: 'follow.set', data: { id: 'host', on: false, requestId: 5 } }); await settle();
  const failure = h.find('follow.error')[0].data;
  assert.equal(failure.id, 'host'); assert.equal(failure.on, false); assert.equal(failure.requestId, 5); assert.equal(failure.message, 'Follow unavailable');
  assert.equal(h.find('follow.saved').length, 1); h.bridge.close();
});

test('a fresh follow request during an existing write receives a correlated retry instead of hanging', async () => {
  const h = harness(), write = deferred(); h.overrides.follow = () => write.promise;
  const first = { type: 'follow.set', data: { id: 'host', on: true, requestId: 41 } };
  h.bridge.handle(first); h.bridge.handle(first); await settle();
  assert.equal(h.find('follow.error').length, 0, 'An exact duplicate remains silently coalesced');
  h.bridge.handle({ type: 'follow.set', data: { id: 'host', on: true, requestId: 42 } }); await settle();
  assert.equal(h.count('follow'), 1, 'Reopening another screen does not create a second write');
  const failure = h.find('follow.error').at(-1).data;
  assert.equal(failure.id, 'host'); assert.equal(failure.requestId, 42); assert.equal(failure.on, true);
  assert.match(failure.message, /still finishing/);
  write.resolve({ following: true }); await settle();
  assert.equal(h.find('follow.saved').at(-1).data.requestId, 41, 'The original acknowledgment keeps its owner');
  h.overrides.follow = () => ({ following: true });
  h.bridge.handle({ type: 'follow.set', data: { id: 'host', on: true, requestId: 43 } }); await settle();
  assert.equal(h.count('follow'), 2); assert.equal(h.find('follow.saved').at(-1).data.requestId, 43, 'Retry succeeds after the earlier request settles');
  h.bridge.close();
});

test('follow acknowledgements never leak into a replacement account', async () => {
  const h = harness(), write = deferred(); h.overrides.follow = () => write.promise;
  h.bridge.handle({ type: 'follow.set', data: { id: 'host', on: true, requestId: 9 } });
  await h.session.clearToken(); write.resolve({ following: true }); await settle();
  assert.equal(h.find('follow.saved').length, 0); assert.equal(h.count('home'), 0); h.bridge.close();
});

test('profile settings reads report actual loading and never allow stale responses to replace the current summary', async () => {
  const h = harness(), old = deferred(), latest = deferred(); let reads = 0;
  h.overrides.profileSettings = () => ++reads === 1 ? old.promise : latest.promise;
  h.bridge.handle({ type: 'profile.settings.load', data: {} });
  h.bridge.handle({ type: 'profile.settings.load', data: {} });
  old.resolve(profileSettings('dark')); await settle();
  assert.equal(h.find('data.profileSettings').length, 0);
  assert.equal(h.find('data.loading').filter(event => !event.data.loading).length, 0);
  latest.resolve(profileSettings('light')); await settle();
  assert.equal(h.find('data.profileSettings')[0].data.preferences.appearance, 'light');
  assert.equal(h.find('data.loading').at(-1).data.resource, 'profileSettings'); assert.equal(h.find('data.loading').at(-1).data.loading, false);
  h.overrides.profileSettings = () => { throw new h.ApiError('Settings unavailable', 503); };
  h.bridge.handle({ type: 'profile.settings.load', data: {} }); await settle();
  assert.equal(h.find('data.loading').at(-1).data.error, 'Settings unavailable');
  assert.equal(h.find('data.profileSettings').length, 1, 'A failed read never fabricates empty statistics or defaults');
  h.bridge.close();
});

test('profile edits retire settings reads from before and during the write, then reload the saved fields', async () => {
  const h = harness(), before = deferred(), during = deferred(), saved = deferred(), fresh = deferred(); let reads = 0;
  h.overrides.profileSettings = () => [before, during, fresh][reads++].promise;
  h.overrides.saveProfile = () => saved.promise;
  h.bridge.handle({ type: 'profile.settings.load', data: {} });
  h.bridge.handle({ type: 'profile.save', data: { name: 'Updated Name', requestId: 29 } });
  before.resolve(profileSettings()); await settle();
  assert.equal(h.find('data.profileSettings').length, 0, 'A read begun before editing is retired immediately');
  h.bridge.handle({ type: 'profile.settings.load', data: {} });
  saved.resolve({ ...account(), user: { ...account().user, name: 'Updated Name', city: 'Delhi' } }); await settle();
  assert.equal(h.find('profile.saved')[0].data.account.user.name, 'Updated Name');
  assert.equal(reads, 3, 'Successful profile save reloads the canonical settings summary');
  during.resolve(profileSettings()); await settle();
  assert.equal(h.find('data.profileSettings').length, 0, 'A read begun during the write cannot overwrite saved fields');
  const summary = profileSettings(); summary.profile.name = 'Updated Name'; summary.profile.city = 'Delhi';
  fresh.resolve(summary); await settle();
  assert.equal(h.find('data.profileSettings')[0].data.profile.name, 'Updated Name');
  assert.equal(h.find('data.profileSettings')[0].data.profile.city, 'Delhi');
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'profileSettings').at(-1).data.loading, false);
  h.bridge.close();
});

test('settings saves acknowledge server values once and retire an older summary read', async () => {
  const h = harness(), oldRead = deferred(), save = deferred();
  h.overrides.profileSettings = () => oldRead.promise; h.overrides.saveProfileSettings = () => save.promise;
  h.bridge.handle({ type: 'profile.settings.load', data: {} });
  const mutation = { type: 'profile.settings.save', data: { appearance: 'light', requestId: 7 } };
  h.bridge.handle(mutation); h.bridge.handle(mutation); h.bridge.handle({ type: 'settings.set', data: mutation.data }); await settle();
  assert.equal(h.count('saveProfileSettings'), 1, 'New and legacy aliases share the same mutation lock');
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.find(call => call.name === 'saveProfileSettings').args[0])), { appearance: 'light' }, 'The correlation ID is never persisted as a preference');
  assert.equal(h.find('profile.settings.saved').length, 0); assert.equal(h.find('data.profileSettings').length, 0);
  save.resolve(profileSettings('light')); await settle();
  assert.equal(h.find('profile.settings.saved')[0].data.requestId, 7);
  assert.equal(h.find('profile.settings.saved')[0].data.settings.preferences.appearance, 'light');
  oldRead.resolve(profileSettings('dark')); await settle();
  assert.equal(h.find('data.profileSettings').length, 1); assert.equal(h.find('data.profileSettings')[0].data.preferences.appearance, 'light');
  assert.equal(h.find('data.loading').at(-1).data.loading, false);
  h.bridge.close();
});

test('settings write failures retain the previous server summary and account changes suppress late acknowledgments', async () => {
  const h = harness();
  h.overrides.saveProfileSettings = () => { throw new h.ApiError('Could not save preferences', 503); };
  h.bridge.handle({ type: 'profile.settings.save', data: { pushNotifications: false, requestId: 11 } }); await settle();
  assert.equal(h.find('profile.settings.error')[0].data.requestId, 11); assert.equal(h.find('profile.settings.saved').length, 0); assert.equal(h.find('data.profileSettings').length, 0);
  const save = deferred(); h.overrides.saveProfileSettings = () => save.promise;
  h.bridge.handle({ type: 'profile.settings.save', data: { appearance: 'light', requestId: 12 } });
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  save.resolve(profileSettings('light')); await settle();
  assert.equal(h.find('profile.settings.saved').length, 0); assert.equal(h.find('data.profileSettings').length, 0);
  h.bridge.close();
});

test('privacy updates send only the selected public preference and acknowledge effective server privacy', async () => {
  const h = harness(), write = deferred(); h.overrides.savePrivacy = () => write.promise;
  h.bridge.handle({ type: 'privacy.save', data: { discoverable: false, requestId: 4 } }); await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.find(call => call.name === 'savePrivacy').args[0])), { discoverable: false });
  assert.equal(h.find('privacy.saved').length, 0);
  write.resolve({ discoverable: false, showActivity: true, allowRequests: false }); await settle();
  assert.equal(h.find('privacy.saved')[0].data.privacy.allowRequests, false); assert.equal(h.find('privacy.saved')[0].data.requestId, 4);
  assert.equal(h.count('profileSettings'), 1); assert.equal(h.count('home'), 1);
  h.overrides.savePrivacy = () => { throw new h.ApiError('Privacy could not be saved', 503); };
  h.bridge.handle({ type: 'privacy.save', data: { showActivity: false, requestId: 5 } }); await settle();
  assert.equal(h.find('privacy.error')[0].data.requestId, 5); assert.equal(h.find('privacy.saved').length, 1);
  h.bridge.close();
});

test('blocking waits for server success and refreshes real lists while failures retain the existing block state', async () => {
  const h = harness(), write = deferred(); h.overrides.setBlocked = () => write.promise;
  h.overrides.blockedUsers = page => ({ users: [{ id: 'blocked-user', name: 'Blocked User' }], total: 1, page, limit: 20 });
  h.bridge.handle({ type: 'block.set', data: { id: 'blocked-user', blocked: true, requestId: 14 } }); await settle();
  assert.equal(h.find('block.saved').length, 0); assert.equal(h.count('blockedUsers'), 0);
  write.resolve(); await settle();
  assert.equal(h.find('block.saved')[0].data.id, 'blocked-user'); assert.equal(h.find('block.saved')[0].data.blocked, true);
  assert.equal(h.find('data.blocked')[0].data.users[0].id, 'blocked-user');
  for (const name of ['blockedUsers', 'profileSettings', 'home', 'chats']) assert.equal(h.count(name), 1);
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'blocked').at(-1).data.loading, false);
  h.overrides.setBlocked = () => { throw new h.ApiError('Unblock failed', 503); };
  h.bridge.handle({ type: 'block.set', data: { id: 'blocked-user', blocked: false, requestId: 15 } }); await settle();
  assert.equal(h.find('block.error')[0].data.id, 'blocked-user'); assert.equal(h.find('block.error')[0].data.blocked, false);
  assert.equal(h.find('block.saved').length, 1); assert.equal(h.count('blockedUsers'), 1);
  h.bridge.handle({ type: 'blocked.load', data: { page: 2 } }); await settle();
  assert.equal(h.find('data.blocked').at(-1).data.page, 2); assert.equal(h.find('data.loading').filter(event => event.data.resource === 'blocked').at(-1).data.page, 2);
  h.bridge.close();
});

test('account preference events reload the summary without changing host authority and stop after logout', async () => {
  const h = harness(); await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const reads = h.count('profileSettings'), authority = h.find('host.access').length;
  h.overrides.profileSettings = () => profileSettings('system');
  h.live[0].onEvent({ type: 'account.updated', data: {} }); await settle();
  assert.equal(h.count('profileSettings'), reads + 1); assert.equal(h.find('data.profileSettings').at(-1).data.preferences.appearance, 'system');
  assert.equal(h.find('host.access').length, authority);
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  h.live[0].onEvent({ type: 'account.updated', data: {} }); await settle();
  assert.equal(h.count('profileSettings'), reads + 1); h.bridge.close();
});

test('theme messages reject injected authority, arbitrary styles and malformed purchase requests', async () => {
  const h = harness();
  const invalid = [
    { type: 'themes.select', data: { themeId: '000000000000000000000001', premium: true } },
    { type: 'themes.select', data: { themeId: 'default', requestId: 1 } },
    { type: 'themes.select', data: { themeId: '000000000000000000000001', colors: { background: '#000000' } } },
    { type: 'themes.premium.checkout', data: { idempotencyKey: 'attempt-123', pricePaise: 1 } },
    { type: 'themes.premium.checkout', data: { idempotencyKey: 'short' } },
    { type: 'themes.premium.verify', data: { merchantOrderId: 'order', status: 'SUCCESS' } },
  ];
  for (const message of invalid) { assert.equal(h.webMessages.parseWebMessage(JSON.stringify(message)), null); h.bridge.handle(message); }
  await settle(); assert.equal(h.calls.length, 0);
  h.bridge.close();
});

test('theme selection waits for the server and retires preexisting catalog reads', async () => {
  const h = harness(), older = deferred(), selection = deferred();
  h.overrides.themes = () => older.promise;
  h.overrides.selectTheme = () => selection.promise;
  h.bridge.handle({ type: 'themes.load', data: {} });
  h.bridge.handle({ type: 'themes.select', data: { themeId: '000000000000000000000002', requestId: 27 } });
  assert.equal(h.find('themes.selected').length, 0);
  selection.resolve(themeCatalog(false, '000000000000000000000002')); await settle();
  assert.equal(h.find('themes.selected')[0].data.requestId, 27);
  older.resolve(themeCatalog()); await settle();
  assert.equal(h.find('data.themes').length, 1);
  assert.equal(h.find('data.themes')[0].data.selectedThemeId, '000000000000000000000002');
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'themes').at(-1).data.loading, false);
  h.bridge.close();
});

test('the admin default reaches signed-out screens and each account theme is cached until sign-out', async () => {
  const h = harness(), cache = () => h.load('src/theme-cache.ts').readThemeCache();
  const theme = (id, name, mode) => ({ id, slug: '', name, description: '', isPremium: false, active: true, isDefault: false, sortOrder: 0, mode,
    colors: { background: '#fbf5ee', surface: '#fffcf8', surfaceElevated: '#f8e3e5', text: '#3a272e', textMuted: '#76606a', primary: '#b03d66', primaryContrast: '#ffffff', secondary: '#933459', border: '#ead3d2', success: '#2b7a57', danger: '#b5364c' },
    typography: { fontFamily: 'system', fontScale: 1, fontWeight: '400', headingWeight: '700' } });
  h.overrides.defaultTheme = () => theme('000000000000000000000005', 'Blush & Cream', 'light');
  h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  assert.equal(h.find('theme.default')[0].data.name, 'Blush & Cream', 'Signed-out screens receive the admin default');
  assert.equal(cache().default.name, 'Blush & Cream', 'The default is kept for the next launch');
  const rose = theme('000000000000000000000002', 'Soft Rose', 'light');
  h.overrides.themes = () => ({ ...themeCatalog(false, rose.id), items: [rose] });
  h.overrides.verifyOtp = () => ({ ...account(), requiresOnboarding: false, tokens: tokenPair(), isNew: false });
  h.bridge.handle(verifyMessage()); await settle(); await settle();
  assert.deepEqual([cache().account.id, cache().account.theme.name], ['alice', 'Soft Rose'], 'The signed-in theme is kept for the next launch');
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle(); await settle();
  assert.equal(cache().account, undefined, 'Signing out forgets the account theme');
  assert.equal(cache().default.name, 'Blush & Cream', 'Signing out keeps the admin default');
  h.disk.set('zimi.theme.v1', '{"default":{"id":"x","colors":{"primary":"red;position:fixed"}}');
  assert.equal(JSON.stringify(cache()), '{}', 'A corrupt or unsafe entry reads as empty');
  h.bridge.close();
});

test('premium selection rejection reloads authoritative fallback and never acknowledges success', async () => {
  const h = harness();
  h.overrides.selectTheme = () => { throw new h.ApiError('Premium access is required', 403); };
  h.bridge.handle({ type: 'themes.select', data: { themeId: '000000000000000000000004', requestId: 9 } }); await settle();
  assert.equal(h.find('themes.selected').length, 0);
  assert.equal(h.find('themes.error')[0].data.requestId, 9);
  assert.equal(h.find('data.themes')[0].data.premium.active, false);
  h.bridge.close();
});

test('premium checkout preserves terminal API codes without treating network failures as terminal', async () => {
  const h = harness();
  h.overrides.checkoutPremium = () => { throw new h.ApiError('Payment setup failed. Start a new checkout.', 502, 'PAYIN_PROVISIONING_FAILED'); };
  const checkout = { type: 'themes.premium.checkout', data: { idempotencyKey: 'premium-attempt-1' } };
  h.bridge.handle(checkout); await settle();
  assert.equal(h.find('themes.error')[0].data.action, 'themes.premium.checkout');
  assert.equal(h.find('themes.error')[0].data.code, 'PAYIN_PROVISIONING_FAILED');
  assert.equal(h.find('themes.error')[0].data.message, 'Payment setup failed. Start a new checkout.');
  h.overrides.checkoutPremium = () => { throw new Error('Network connection lost'); };
  h.bridge.handle(checkout); await settle();
  assert.equal(h.find('themes.error')[1].data.code, undefined);
  assert.equal(h.find('themes.premium.checkout').length, 0);
  assert.equal(h.opened.length, 0);
  h.bridge.close();
});

test('premium checkout opens once, verifies on resume and derives access only from refreshed catalog', async () => {
  const h = harness(), checkout = deferred();
  h.overrides.checkoutPremium = () => checkout.promise;
  h.overrides.verifyPremium = () => ({ purchaseId: 'premium-purchase', merchantOrderId: 'premium_order', kind: 'premium', status: 'SUCCESS' });
  const message = { type: 'themes.premium.checkout', data: { idempotencyKey: 'premium-attempt-1' } };
  h.bridge.handle(message); h.bridge.handle(message);
  assert.equal(h.count('checkoutPremium'), 1);
  checkout.resolve({ purchaseId: 'premium-purchase', merchantOrderId: 'premium_order', kind: 'premium', status: 'PENDING', paymentUrl: 'https://checkout.example.test/premium' }); await settle();
  assert.deepEqual(h.opened, ['https://checkout.example.test/premium']);
  assert.equal(h.find('data.themes').length, 0, 'Opening the provider does not grant theme access');
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.calls.find(call => call.name === 'verifyPremium').args[0], 'premium_order');
  assert.equal(h.find('themes.premium.purchase')[0].data.status, 'SUCCESS');
  assert.equal(h.find('data.themes')[0].data.premium.active, false, 'A payment event alone cannot grant entitlement');
  assert.equal(h.count('wallet'), 0, 'Premium payment does not fabricate wallet credits');
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.count('verifyPremium'), 1);
  h.bridge.close();
});

test('foreground and realtime refresh theme entitlement while logout suppresses late purchase work', async () => {
  const h = harness(), pending = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  assert.ok(h.count('themes') >= 1);
  const before = h.count('themes');
  h.activities.forEach(listener => listener('active')); await settle();
  h.live[0].onEvent({ type: 'themes.updated', data: { active: true } }); await settle();
  assert.equal(h.count('themes'), before + 2);
  assert.equal(h.find('data.themes').at(-1).data.premium.active, false);
  h.overrides.checkoutPremium = () => pending.promise;
  h.bridge.handle({ type: 'themes.premium.checkout', data: { idempotencyKey: 'premium-attempt-2' } });
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  pending.resolve({ purchaseId: 'late', merchantOrderId: 'late_order', status: 'PENDING', paymentUrl: 'https://checkout.example.test/late' }); await settle();
  assert.equal(h.opened.length, 0);
  assert.equal(h.find('themes.premium.checkout').length, 0);
  h.bridge.close();
});

test('realtime wallet reads use loading events and logout suppresses old completion', async () => {
  const h = harness(), wallet = deferred(), catalog = deferred();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.wallet = () => wallet.promise;
  h.live[0].onEvent({ type: 'wallet.refresh', data: {} });
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'wallet').at(-1).data.loading, true);
  wallet.resolve({ coins: 42, earningsPaise: 0 }); await settle();
  assert.equal(h.find('wallet.balance').at(-1).data.coins, 42);
  assert.equal(h.find('data.loading').filter(event => event.data.resource === 'wallet').at(-1).data.loading, false);
  h.overrides.catalog = () => catalog.promise;
  h.bridge.handle({ type: 'catalog.load', data: {} });
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  const previous = h.posts.length;
  catalog.reject(new h.ApiError('Old account catalog failed', 503)); await settle();
  assert.equal(h.posts.length, previous, 'An old session cannot finish a new screen loading state');
  h.bridge.close();
});

test('live queue refreshes from actual requests and ignores completion after leaving the room', async () => {
  const h = streamingHarness(), pending = deferred();
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.joinStream = id => ({ id }); h.overrides.streamMessages = () => [];
  h.bridge.handle({ type: 'stream.join', data: { streamId: 'room-one' } }); await settle();
  assert.equal(h.find('stream.requests').at(-1).data.count, 0);
  const item = { id: 'request-one', streamId: 'room-one', userId: 'alice', name: 'Alice', status: 'pending', createdAt: '2026-10-16T10:00:00Z' };
  h.overrides.requestStreamCall = streamId => ({ streamId, requests: [item], count: 1, ownRequestId: item.id });
  h.bridge.handle({ type: 'stream.request', data: { streamId: 'room-one' } }); await settle();
  assert.equal(h.find('stream.requests').at(-1).data.ownRequestId, item.id);
  assert.equal(h.count('startCall'), 0, 'Queueing must not ring or reserve a real call');
  h.overrides.streamRequests = () => pending.promise;
  h.live[0].onEvent({ type: 'stream.requests.changed', data: { streamId: 'room-one' } }); await settle();
  h.bridge.handle({ type: 'stream.leave', data: { streamId: 'room-one' } }); await settle();
  const delivered = h.find('stream.requests').length;
  pending.resolve({ streamId: 'room-one', requests: [item], count: 1, ownRequestId: item.id }); await settle();
  assert.equal(h.find('stream.requests').length, delivered, 'An old room cannot restore its queue after leave');
  h.bridge.close();
});

test('queued acceptance checks host access and never emits connected before UI media preparation', async () => {
  const denied = streamingHarness(); denied.overrides.me = () => account();
  denied.bridge.handle({ type: 'stream.request.accept', data: { streamId: 'room', id: 'entry' } }); await settle();
  assert.equal(denied.count('acceptStreamRequest'), 0); denied.bridge.close();
  const h = streamingHarness(); h.overrides.me = () => approvedAccount();
  h.overrides.acceptStreamRequest = () => ({ streamId: 'room', requestId: 'entry', callId: 'private-call', peerId: 'member', initiator: false, voice: false, peer: { id: 'member', name: 'Member' } });
  h.bridge.handle({ type: 'stream.request.accept', data: { streamId: 'room', id: 'entry' } }); await settle();
  assert.equal(h.count('acceptStreamRequest'), 1); assert.equal(h.find('stream.privateCall').length, 1);
  assert.equal(h.find('call.connected').length, 0, 'The UI acquires private media before connecting');
  h.bridge.handle({ type: 'call.end', data: {} }); await settle();
  assert.equal(h.calls.find(call => call.name === 'endCall').args[0], 'private-call', 'Private transitions retain normal call cleanup');
  h.bridge.close();
});

test('leaving during queued acceptance cancels a late call instead of reopening media', async () => {
  const h = streamingHarness(), pending = deferred(); h.overrides.me = () => approvedAccount();
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startStream = () => ({ id: 'room' }); h.overrides.streamMessages = () => [];
  h.bridge.handle({ type: 'stream.start', data: { title: 'Music', category: 'Music' } }); await settle();
  h.overrides.acceptStreamRequest = () => pending.promise;
  h.bridge.handle({ type: 'stream.request.accept', data: { streamId: 'room', id: 'entry' } }); await settle();
  h.bridge.handle({ type: 'stream.end', data: { streamId: 'room' } }); await settle();
  const result = { streamId: 'room', requestId: 'entry', callId: 'late-private', peerId: 'member', initiator: false, voice: false, peer: { id: 'member', name: 'Member' } };
  h.live[0].onEvent({ type: 'stream.privateCall', data: result }); pending.resolve(result); await settle();
  assert.equal(h.find('stream.privateCall').length, 0);
  assert.ok(h.calls.filter(call => call.name === 'endCall').every(call => call.args[0] === result.callId));
  assert.ok(h.count('endCall') >= 1); h.bridge.close();
});

const linkedStream = id => ({ id, hostId: 'linked-host', host: { id: 'linked-host', name: 'Linked Creator' }, title: 'Live music', category: 'Music', kind: 'video', viewers: 3, createdAt: '', status: 'live' });

test('native live links and share messages reject arbitrary URLs, injected fields and malformed room IDs', () => {
  const h = harness();
  assert.equal(h.webMessages.parseLiveLink('binzolive://live/room_123-abc'), 'room_123-abc');
  for (const url of [null, {}, 'https://evil.test/live/room', 'javascript:alert(1)', 'binzolive://live.evil.test/room', 'binzolive://user@live/room', 'binzolive://live:443/room', 'binzolive://live/../room', 'binzolive://live/%2e%2e', 'binzolive://live/room?token=secret', 'binzolive://live/room#host', 'binzolive://live/room/extra', 'binzolive://live/', 'binzolive://live/'+ 'x'.repeat(129), ' binzolive://live/room']) assert.equal(h.webMessages.parseLiveLink(url), null);
  for (const data of [{streamId:'room',url:'https://evil.test'}, {streamId:'../room'}, {streamId:'room',hosting:true}]) assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'stream.share',data})),null);
  h.bridge.close(); assert.equal(h.links.length,0,'Native URL subscriptions stop with the bridge');
});

test('a cold live link waits for WebView readiness, login and onboarding before selecting the server room', async () => {
  const h = streamingHarness('active','binzolive://live/cold-room'); h.overrides.stream = linkedStream;
  await settle(); assert.equal(h.count('stream'),0);
  h.bridge.handle({type:'ready',data:{demo:false}});await settle();assert.equal(h.find('session.none').length,1);assert.equal(h.count('stream'),0);
  h.bridge.handle(verifyMessage());await settle();assert.equal(h.count('stream'),0,'Onboarding is not interrupted by a live invite');
  h.overrides.saveProfile=()=>({...account(),requiresOnboarding:false});
  h.bridge.handle({type:'profile.save',data:{name:'Alice',onboarding:true}});await settle();
  assert.equal(h.find('stream.link')[0].data.stream.id,'cold-room');assert.equal(h.find('stream.link')[0].data.stream.host.name,'Linked Creator');
  assert.deepEqual(h.find('stream.link.loading').map(event=>event.data.loading),[true,false]);
  assert.equal(h.count('joinStream'),0,'An external link selects the room for confirmation without opening media');h.bridge.close();
});

test('warm live links use the latest selection and discard older responses and delayed cold URLs', async () => {
  const initial=deferred(), first=deferred(),second=deferred(),h=streamingHarness('active',()=>initial.promise);
  h.overrides.me=()=>({...account(),requiresOnboarding:false});h.overrides.stream=id=>id==='first'?first.promise:second.promise;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.links.forEach(listener=>listener({url:'binzolive://live/first'}));await settle();
  h.links.forEach(listener=>listener({url:'binzolive://live/second'}));await settle();
  initial.resolve('binzolive://live/stale-cold-room');second.resolve(linkedStream('second'));await settle();first.resolve(linkedStream('first'));await settle();
  assert.deepEqual(h.calls.filter(call=>call.name==='stream').map(call=>call.args[0]),['first','second']);
  assert.deepEqual(h.find('stream.link').map(event=>event.data.stream.id),['second']);
  h.bridge.documentLoading();h.links.forEach(listener=>listener({url:'binzolive://live/reloaded'}));await settle();assert.equal(h.count('stream'),2);
  h.overrides.stream=linkedStream;h.bridge.handle({type:'ready',data:{demo:false}});await settle();assert.equal(h.find('stream.link').at(-1).data.stream.id,'reloaded');h.bridge.close();
});

test('logout suppresses pending live-link results and new signed-out links wait for the next login', async () => {
  const h=streamingHarness(), pending=deferred();h.overrides.me=()=>({...account(),requiresOnboarding:false});h.overrides.stream=()=>pending.promise;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.links.forEach(listener=>listener({url:'binzolive://live/old-account-room'}));await settle();
  h.bridge.handle({type:'auth.logout',data:{}});await settle();pending.resolve(linkedStream('old-account-room'));await settle();assert.equal(h.find('stream.link').length,0);
  h.links.forEach(listener=>listener({url:'binzolive://live/new-room'}));await settle();assert.equal(h.count('stream'),1);
  h.overrides.stream=linkedStream;h.overrides.verifyOtp=()=>({...account('next'),requiresOnboarding:false,tokens:tokenPair('next'),isNew:false});
  h.bridge.handle(verifyMessage(7));await settle();assert.equal(h.find('stream.link')[0].data.stream.id,'new-room');h.bridge.close();
});

test('unavailable live links report an error and always settle their loading state', async () => {
  const h=streamingHarness();h.overrides.me=()=>({...account(),requiresOnboarding:false});h.overrides.stream=id=>({...linkedStream(id),status:'ended'});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.links.forEach(listener=>listener({url:'binzolive://live/ended-room'}));await settle();
  assert.equal(h.find('stream.link').length,0);assert.equal(h.find('operation.error').at(-1).data.action,'stream.link');assert.equal(h.find('stream.link.loading').at(-1).data.loading,false);
  assert.equal(h.count('joinStream'),0);h.bridge.close();
});

test('ads load and count quietly, and a tap opens its counted link once', async () => {
  const h=harness(),id='6a0000000000000000000001',url='https://play.google.com/store/apps/details?id=com.zimi.studio';
  const feed={adFree:false,items:[{id,format:'banner'}]};h.overrides.me=()=>({...account(),requiresOnboarding:false});h.overrides.ads=()=>feed;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'session.resume',data:{}});await settle();
  assert.equal(h.count('ads'),1,'Ads load with the account');assert.deepEqual(h.find('data.ads').at(-1).data,feed);
  const errors=()=>h.find('operation.error').length+h.find('data.error').length,quiet=errors();
  h.overrides.ads=()=>{throw new h.ApiError('Service unavailable',503)};h.bridge.handle({type:'ads.load',data:{}});await settle();
  assert.equal(errors(),quiet,'An unavailable ad list never interrupts with an error');
  h.overrides.adImpression=()=>({counted:false,servable:false});h.bridge.handle({type:'ads.impression',data:{id,placement:'home'}});await settle();
  assert.equal(h.find('ads.retired').at(-1).data.id,id,'A campaign the server stops serving leaves rotation');
  h.overrides.adImpression=()=>{throw new h.ApiError('Too many requests',429)};h.bridge.handle({type:'ads.impression',data:{id,placement:'home'}});await settle();
  assert.equal(errors(),quiet,'A missed view is never an error message');
  const click={type:'ads.click',data:{id,placement:'chats'}};h.overrides.adClick=()=>url;
  h.bridge.handle(click);h.bridge.handle(click);await settle();
  assert.equal(h.count('adClick'),1,'A double tap counts and opens once');assert.deepEqual([...h.calls.find(call=>call.name==='adClick').args],[id,'chats']);
  assert.deepEqual(h.opened,[url]);assert.deepEqual(h.find('ads.opened').map(post=>post.data.id),[id]);
  h.overrides.adClick=()=>{throw new h.ApiError('This promotion has ended.',410)};h.bridge.handle(click);await settle();
  const failure=h.find('operation.error').at(-1).data;assert.deepEqual([failure.action,failure.id,failure.message],['ads.click',id,'This promotion has ended.']);
  assert.equal(h.find('ads.retired').length,2);assert.equal(h.opened.length,1,'Nothing opens without a counted link');
  const reads=h.count('ads');h.live[0].onEvent({type:'ads.updated',data:{}});await settle();assert.equal(h.count('ads'),reads+1,'Campaign and premium changes refresh the ad list');
  for(const data of [{id:'not-an-id',placement:'home'},{id,placement:'feed'},{id,placement:'home',url},{id}])assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'ads.click',data})),null);
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'ads.load',data:{page:2}})),null);h.bridge.close();
});

test('share live opens one native share sheet with the active room link and returns selectable link text', async () => {
  const h=streamingHarness(),share=deferred();h.overrides.me=()=>({...account(),requiresOnboarding:false});h.overrides.joinStream=linkedStream;h.overrides.streamMessages=()=>[];h.overrides.share=()=>share.promise;
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.bridge.handle({type:'stream.join',data:{streamId:'shared-room'}});await settle();
  const message={type:'stream.share',data:{streamId:'shared-room'}};h.bridge.handle(message);h.bridge.handle(message);await settle();
  assert.equal(h.shares.length,1);assert.equal(h.shares[0].message,'Join this live on BinzoLive: binzolive://live/shared-room');
  assert.equal(h.find('stream.shareLink')[0].data.url,'binzolive://live/shared-room');share.resolve({action:'dismissedAction'});await settle();
  h.bridge.handle({type:'stream.share',data:{streamId:'another-room'}});await settle();assert.equal(h.shares.length,1);assert.equal(h.find('operation.error').at(-1).data.action,'stream.share');h.bridge.close();
});

test('accepted calls allow the first host message with server-verified call context without unlocking normal text chat', async () => {
  const h=harness();h.overrides.me=()=>approvedAccount();h.overrides.thread=()=>({messages:[],canSend:false});h.overrides.chats=()=>({chats:[{user:{id:'member',role:'sender',serverRole:'user'},canSend:false}]});
  await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'session.resume',data:{}});await settle();
  h.bridge.handle({type:'chat.open',data:{with:'member'}});await settle();
  h.bridge.handle({type:'chat.send',data:{to:'member',text:'No active call',inCall:true}});await settle();assert.equal(h.count('sendMessage'),0);
  h.live[0].onEvent({type:'call.connected',data:{callId:'accepted-call',initiator:false,peerId:'member',voice:false}});
  h.bridge.handle({type:'chat.send',data:{to:'member',text:'Hello on our call',inCall:true}});await settle();
  assert.equal(h.count('sendMessage'),1);assert.deepEqual(h.calls.find(call=>call.name==='sendMessage').args,['member','Hello on our call','accepted-call',undefined]);
  assert.equal(h.count('thread'),1,'The active call bypasses only the cached conversation restriction');
  h.live[0].onEvent({type:'call.ended',data:{callId:'accepted-call'}});
  h.bridge.handle({type:'chat.send',data:{to:'member',text:'After call',inCall:true}});h.bridge.handle({type:'chat.send',data:{to:'member',text:'Ordinary message'}});await settle();
  assert.equal(h.count('sendMessage'),1,'Ending the call does not grant permission to start ordinary text chat');h.bridge.close();
});

test('a finished, declined or missed call refreshes call history and missed calls in the background', async () => {
  const h=harness();await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'session.resume',data:{}});await settle();
  const before={history:h.count('callHistory'),missed:h.count('missedCalls')};
  h.overrides.callHistory=()=>({calls:[{user:{id:'host-id',name:'Mira'},time:'Now',duration:'0:00',kind:'video',direction:'incoming',status:'missed'}]});
  h.live[0].onEvent({type:'call.ended',data:{callId:'missed-call'}});await settle();
  assert.deepEqual([h.count('callHistory')-before.history,h.count('missedCalls')-before.missed],[1,1],'Both call lists are read again');
  const loads=h.find('data.loading').filter(message=>['calls','missed'].includes(message.data.resource)).slice(-4);
  assert.ok(loads.length===4&&loads.every(message=>message.data.background===true),'The refresh is a background read');
  assert.equal(h.find('data.calls').at(-1).data.calls[0].status,'missed');h.bridge.close();
});

async function recoveryCallHarness(callId) {
  const h = harness();
  h.overrides.me = () => ({...account(),requiresOnboarding:false});
  h.overrides.startCall = () => ({callId});
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({type:'ready',data:{demo:false}});await settle();
  h.bridge.handle({type:'call.start',data:{to:'host-id',voice:false}});await settle();
  h.live[0].onEvent({type:'call.connected',data:{callId,initiator:true,peerId:'host-id',voice:false}});await settle();
  assert.equal(h.find('call.created').at(-1).data.callId,callId);
  assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),true);
  return h;
}

test('call recovery reconciles a lost remote hangup on reconnect and retires the active call once', async () => {
  const callId='lost-terminal-call',h=await recoveryCallHarness(callId);
  try {
    const before={history:h.count('callHistory'),missed:h.count('missedCalls')};
    h.overrides.callState=()=>({callId,status:'ended',coins:42,reason:'switch'});
    h.live[0].onEvent({type:'realtime.status',data:{connected:false}});
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
    assert.deepEqual(plain(h.calls.filter(call=>call.name==='callState').at(-1).args),[callId],'Reconnection checks the exact currently active call');
    assert.deepEqual(plain(h.find('call.ended').map(event=>event.data)),[{callId,coins:42,reason:'switch'}]);
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),false,'An authoritative remote hangup releases the native call lease');
    assert.deepEqual([h.count('callHistory')-before.history,h.count('missedCalls')-before.missed],[1,1]);
    const reads=h.count('callState');
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});
    for(const listener of [...h.activities])listener('active');await settle();
    assert.equal(h.count('callState'),reads,'Once ended, foreground/reconnect does not continue querying the retired call');
    assert.equal(h.find('call.ended').length,1);
    const connections=h.find('call.connected').length;
    h.live[0].onEvent({type:'call.connected',data:{callId,initiator:true,peerId:'host-id'}});await settle();
    assert.equal(h.find('call.connected').length,connections,'A delayed accepted event cannot reopen the call after reconciliation');
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),false);
  } finally {h.bridge.close();}
});

test('call recovery checks a background call on foreground without waiting for a socket reconnect', async () => {
  const callId='foreground-terminal-call',h=await recoveryCallHarness(callId);
  try {
    h.overrides.callState=()=>({callId,status:'ended'});
    for(const listener of [...h.activities])listener('background');await settle();
    assert.equal(h.find('call.ended').length,0);
    for(const listener of [...h.activities])listener('active');await settle();
    assert.deepEqual(plain(h.find('call.ended').map(event=>event.data)),[{callId}]);
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),false);
    assert.equal(h.count('endCall'),0,'Recovering a server hangup does not issue a second hangup mutation');
  } finally {h.bridge.close();}
});

test('call recovery connects an outgoing call when the realtime answer was lost', async () => {
  const h = harness(), callId = 'missed-accept-event', peerId = 'host-id';
  try {
    h.overrides.me = () => ({...account(),requiresOnboarding:false});
    h.overrides.startCall = () => ({callId});
    await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({type:'ready',data:{demo:false}});await settle();
    h.bridge.handle({type:'call.start',data:{to:peerId,voice:true}});await settle();
    h.overrides.callState = () => ({callId,status:'accepted',connection:{peerId:'different-host',voice:true}});
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
    assert.equal(h.find('call.connected').length,0,'A different peer cannot start media');
    h.overrides.callState = () => ({callId,status:'accepted',connection:{peerId,voice:true,rate:35}});
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
    assert.deepEqual(plain(h.find('call.connected').map(event=>event.data)),[{callId,initiator:true,peerId,voice:true,rate:35}]);
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
    assert.equal(h.find('call.connected').length,1,'More status reads do not restart media');
  } finally {h.bridge.close();}
});

test('call recovery retains healthy media through failed and accepted state checks, then recovers a terminal state', async () => {
  const callId='uncertain-call',h=await recoveryCallHarness(callId);
  try {
    h.overrides.callState=()=>{throw new h.ApiError('State check offline',503)};
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
    assert.equal(h.find('call.ended').length,0);
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),true,'An HTTP failure is uncertainty, never proof of a remote hangup');
    h.overrides.callState=()=>({callId,status:'accepted'});
    for(const listener of [...h.activities])listener('active');await settle();
    assert.equal(h.find('call.ended').length,0);
    assert.equal(h.find('call.connected').length,1,'Confirming an existing accepted call never restarts its media');
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),true);
    h.overrides.callState=()=>({callId,status:'missed',reason:'host_unavailable'});
    h.connection.emit({connected:true});await settle();
    assert.deepEqual(plain(h.find('call.ended').map(event=>event.data)),[{callId,reason:'host_unavailable'}],'HTTP connection recovery also reconciles the terminal snapshot');
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),false);
    assert.equal(h.count('endCall'),0);
  } finally {h.bridge.close();}
});

test('call recovery ignores an old pending snapshot after a new call replaces it', async () => {
  const oldCall='old-recovery-call',newCall='new-recovery-call',h=await recoveryCallHarness(oldCall),pending=deferred();
  try {
    h.overrides.callState=callId=>callId===oldCall?pending.promise:{callId,status:'accepted'};
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
    assert.equal(h.count('callState'),1);
    h.bridge.handle({type:'call.end',data:{callId:oldCall}});await settle();
    h.overrides.startCall=()=>({callId:newCall});
    h.bridge.handle({type:'call.start',data:{to:'second-host',voice:true}});await settle();
    h.live[0].onEvent({type:'call.connected',data:{callId:newCall,initiator:true,peerId:'second-host',voice:true}});await settle();
    pending.resolve({callId:oldCall,status:'ended'});await settle();
    assert.equal(h.find('call.ended').length,0,'A late terminal snapshot belongs to the former call, not its replacement');
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),true);
    assert.equal(h.find('call.connected').at(-1).data.callId,newCall);
    h.overrides.callState=callId=>({callId,status:'ended'});
    h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
    assert.deepEqual(plain(h.find('call.ended').map(event=>event.data)),[{callId:newCall}]);
    assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(),false);
  } finally {pending.resolve({callId:oldCall,status:'ended'});h.bridge.close();}
});

test('call recovery discards pending results after document, account and bridge retirement', async () => {
  for(const change of ['document','account','close']) {
    const callId=`retired-${change}-call`,h=await recoveryCallHarness(callId),pending=deferred();
    try {
      h.overrides.callState=()=>pending.promise;
      h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
      assert.equal(h.count('callState'),1);
      if(change==='document')h.bridge.documentLoading();
      else if(change==='account') {
        h.bridge.handle({type:'auth.logout',data:{}});await settle();
        h.overrides.verifyOtp=()=>({...account('bob'),requiresOnboarding:false,tokens:tokenPair('bob'),isNew:false});
        h.bridge.handle(verifyMessage(88));await settle();
      } else h.bridge.close();
      const before=h.posts.length;
      pending.resolve({callId,status:'ended',coins:90});await settle();
      assert.equal(h.find('call.ended').length,0,`A stale ${change} snapshot cannot end or reopen content`);
      assert.equal(h.posts.length,before,'No retired call-state callback publishes a late result');
    } finally {pending.resolve({callId,status:'ended'});h.bridge.close();}
  }
});

const nativeRecipient='507f1f77bcf86cd799439101',nativePeer='507f1f77bcf86cd799439102',nativeCallId='507f1f77bcf86cd799439103';
const nativeHint=(extra={})=>({actionId:'native-queued-action',action:'open',recipientId:nativeRecipient,callId:nativeCallId,expiresAt:new Date(Date.now()+30000).toISOString(),callerName:'Mira',callKind:'video',...extra});
const nativeSnapshot=(extra={})=>({callId:nativeCallId,recipientId:nativeRecipient,expiresAt:new Date(Date.now()+30000).toISOString(),from:{id:nativePeer,name:'Verified Mira',avatarUrl:'',city:'Pune'},voice:false,fromHost:false,rate:0,entryFee:0,feeHoldSeconds:0,...extra});
async function nativeIncomingHarness() {
  const h=harness();h.overrides.me=()=>approvedAccount(nativeRecipient);h.overrides.notificationCall=()=>nativeSnapshot();
  await h.session.setSessionTokens(tokenPair(nativeRecipient));h.bridge.handle({type:'ready',data:{demo:false}});await settle();return h;
}

test('native Answer waits through reconnect approval checking instead of consuming the gesture', async () => {
  for (const waiting of [false, true]) {
    const h=await nativeIncomingHarness(),snapshot=deferred(),approval=deferred(),action=nativeHint({action:'answer'});
    try {
      if(waiting)h.live[0].onEvent({type:'call.connected',data:{callId:'existing-host-call',initiator:false,peerId:nativePeer,voice:true}});
      h.overrides.notificationCall=()=>snapshot.promise;
      h.incomingActions.emit(action);await settle();
      h.overrides.me=()=>approval.promise;
      h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();
      snapshot.resolve(nativeSnapshot());await settle();
      assert.equal(h.incomingActions.cleared.includes(action.actionId),false,'Checking cannot consume the explicit answer');
      assert.equal(h.find('call.nativeAction').length,0,'The server approval check still gates host capability');
      approval.resolve(approvedAccount(nativeRecipient));await settle();
      assert.deepEqual(h.find('call.nativeAction').map(event=>event.data.action),['answer']);
      assert.equal(h.count('acceptCall'),0,'Media preparation and the original waiting choice remain web-owned');
    } finally {snapshot.resolve(nativeSnapshot());approval.resolve(approvedAccount(nativeRecipient));h.bridge.close()}
  }
});

test('native incoming bridge queues before readiness, reuses verified startup data and waits for the web acceptance path', async()=>{
  const action=nativeHint(),restore=deferred(),h=harness('active',null,false,action);
  try {
    h.overrides.me=()=>restore.promise;
    await settle();assert.equal(h.count('notificationCall'),0);assert.equal(h.find('call.nativeAction').length,0);
    await h.session.setSessionTokens(tokenPair(nativeRecipient));
    h.incomingActions.verified.set(`${action.actionId}:${h.session.getSessionVersion()}`,nativeSnapshot());
    h.bridge.handle({type:'ready',data:{demo:false}});await settle();
    assert.equal(h.count('notificationCall'),0);assert.equal(h.find('call.incoming').length,0,'Account restoration must finish before showing an actionable incoming ring');
    restore.resolve(approvedAccount(nativeRecipient));await settle();
    assert.equal(h.count('notificationCall'),0,'The root’s verified snapshot is reused without another HTTP lookup');
    assert.equal(h.find('call.incoming').length,1);assert.deepEqual(plain(h.find('call.nativeAction').map(event=>event.data)),[{callId:nativeCallId,actionId:action.actionId,action:'open'}]);
    assert.ok(h.posts.findIndex(event=>event.type==='session')<h.posts.findIndex(event=>event.type==='call.incoming'));
    assert.ok(h.posts.findIndex(event=>event.type==='call.incoming')<h.posts.findIndex(event=>event.type==='call.nativeAction'),'The verified ring is delivered before its requested UI action');
    h.incomingActions.emit({...action});h.incomingActions.emit({...action});await settle();assert.equal(h.find('call.nativeAction').length,1);
    h.incomingActions.emit({...action,action:'answer'});h.incomingActions.emit({...action,action:'answer'});await settle();
    assert.deepEqual(h.find('call.nativeAction').map(event=>event.data.action),['open','answer']);assert.equal(h.count('notificationCall'),0);assert.equal(h.count('acceptCall'),0,'Neither capture startup nor native Answer can accept before the web prepares media');
    h.overrides.acceptCall=()=>({peerId:nativePeer,voice:false});
    h.bridge.handle({type:'call.accept',data:{callId:nativeCallId}});await settle();
    assert.equal(h.count('acceptCall'),1,'The existing explicit web acceptance message owns the server mutation');
    assert.equal(h.find('call.connected').at(-1).data.callId,nativeCallId);
  } finally {restore.resolve(approvedAccount(nativeRecipient));h.bridge.close();}
});

test('native incoming bridge rejects wrong owners, expired hints, completed calls and unsupported recipient roles', async()=>{
  for(const condition of ['wrong-owner','expired','already-ended','not-ringing','wrong-server-owner','member-from-member']) {
    const h=await nativeIncomingHarness();
    try {
      let action=nativeHint();
      if(condition==='wrong-owner')action={...action,recipientId:'507f1f77bcf86cd799439104'};
      if(condition==='expired')action={...action,expiresAt:new Date(0).toISOString()};
      if(condition==='already-ended')h.live[0].onEvent({type:'call.ended',data:{callId:nativeCallId}});
      if(condition==='not-ringing')h.overrides.notificationCall=()=>null;
      if(condition==='wrong-server-owner')h.overrides.notificationCall=()=>nativeSnapshot({recipientId:'507f1f77bcf86cd799439104'});
      if(condition==='member-from-member'){
        h.overrides.me=()=>({...account(nativeRecipient),requiresOnboarding:false});h.bridge.handle({type:'session.resume',data:{}});await settle();
      }
      h.incomingActions.emit(action);await settle();
      assert.equal(h.find('call.nativeAction').length,0,condition);assert.equal(h.find('call.incoming').length,0,condition);assert.equal(h.count('acceptCall'),0,condition);assert.ok(h.incomingActions.cleared.includes(action.actionId),condition);
      if(['wrong-owner','expired','already-ended'].includes(condition))assert.equal(h.count('notificationCall'),0,'A known unusable hint does not make an incoming lookup');
    } finally {h.bridge.close();}
  }
});

test('native incoming bridge ignores notification actions while a member call is active, creating or verifying', async()=>{
  for(const activity of ['active','creating','verifying']) {
    const h=await nativeIncomingHarness(),created=deferred();
    try {
      if(activity==='active'){h.overrides.me=()=>({...account(nativeRecipient),requiresOnboarding:false});h.bridge.handle({type:'session.resume',data:{}});await settle();}
      if(activity==='active')h.live[0].onEvent({type:'call.connected',data:{callId:'507f1f77bcf86cd799439105',initiator:true,peerId:nativePeer}});
      if(activity==='creating'){h.overrides.startCall=()=>created.promise;h.bridge.handle({type:'call.start',data:{to:nativePeer}});await settle();}
      if(activity==='verifying')h.live[0].onEvent({type:'verify.updated',data:{callId:'507f1f77bcf86cd799439106',status:'ringing'}});
      h.incomingActions.emit(nativeHint({action:'answer'}));await settle();
      assert.equal(h.count('notificationCall'),0,activity);assert.equal(h.find('call.nativeAction').length,0,activity);assert.equal(h.find('call.incoming').length,0,activity);assert.equal(h.count('acceptCall'),0,activity);
      assert.ok(h.incomingActions.cleared.includes('native-queued-action'),activity);
    } finally {created.resolve({callId:'507f1f77bcf86cd799439105'});await settle();h.bridge.close();}
  }
});

test('native incoming bridge coalesces pending lookups and discards late terminal, busy, document and account results', async()=>{
  for(const change of ['terminal','busy','document','account']) {
    const h=await nativeIncomingHarness(),lookup=deferred();
    try {
      h.overrides.notificationCall=()=>lookup.promise;const action=nativeHint({action:'answer'});
      h.incomingActions.emit(action);h.incomingActions.emit({...action});await settle();assert.equal(h.count('notificationCall'),1,'Repeated native events share the same pending lookup');
      if(change==='terminal')h.live[0].onEvent({type:'call.ended',data:{callId:nativeCallId}});
      if(change==='busy')h.live[0].onEvent({type:'verify.updated',data:{callId:'507f1f77bcf86cd799439106',status:'ringing'}});
      if(change==='document')h.bridge.documentLoading();
      if(change==='account'){h.bridge.handle({type:'auth.logout',data:{}});await settle();}
      lookup.resolve(nativeSnapshot());await settle();
      assert.equal(h.find('call.nativeAction').length,0,change);assert.equal(h.find('call.incoming').length,0,change);assert.equal(h.count('acceptCall'),0,change);
      if(change==='terminal'||change==='busy')assert.ok(h.incomingActions.cleared.includes(action.actionId),'The stale native surface is removed when its in-flight lookup becomes terminal or busy');
    } finally {lookup.resolve(null);h.bridge.close();}
  }
});

test('native host call waiting retains the connected call and hands the new caller to the existing choice UI', async()=>{
  const h=await nativeIncomingHarness(),currentCall='507f1f77bcf86cd799439105';
  try {
    h.live[0].onEvent({type:'call.connected',data:{callId:currentCall,initiator:false,peerId:nativePeer}});
    h.incomingActions.emit(nativeHint({action:'answer'}));await settle();
    assert.equal(h.find('call.incoming').at(-1).data.callId,nativeCallId);
    assert.equal(h.find('call.nativeAction').at(-1).data.action,'answer');
    assert.equal(h.count('acceptCall'),0,'A notification cannot decide which host call to keep');
    assert.equal(h.count('endCall'),0,'The original call keeps its media and server session');
    h.overrides.acceptCall=()=>{throw new h.ApiError('Caller left',409)};
    h.bridge.handle({type:'call.accept',data:{callId:nativeCallId}});await settle();
    assert.equal(h.find('call.failed').at(-1).data.callId,nativeCallId);
    h.bridge.handle({type:'call.end',data:{}});await settle();
    assert.equal(h.calls.filter(call=>call.name==='endCall').at(-1).args[0],currentCall,'A refused switch preserves ownership of the original call');
  } finally {h.bridge.close();}
});

const pushSettings = (serverPush = true) => { const settings = profileSettings(); settings.capabilities.pushNotifications = serverPush; return settings; };
const signedIn = (id = 'alice') => ({ ...account(id), requiresOnboarding: false, tokens: tokenPair(id), isNew: false });
const pushCapability = h => h.find('data.profileSettings').at(-1).data.capabilities;

test('native push ownership and authoritative preferences are committed before capable-device registration', async () => {
  const h=harness(), preferencesSaved=deferred();
  h.push.protocol='binzo.push.v1';h.overrides.verifyOtp=()=>signedIn();h.overrides.profileSettings=()=>pushSettings(true);
  h.overrides.syncPushAccount=async(_owner,preferences)=>{if(preferences)await preferencesSaved.promise;};
  h.bridge.handle(verifyMessage());await settle();
  assert.equal(h.push.owners[0].owner,'alice');assert.equal(h.push.owners[0].preferences,undefined,'A changed owner starts without enabled native display');
  assert.ok(h.push.owners.at(-1).preferences);assert.equal(h.count('registerPushDevice'),0,'No capable token is activated before native settings persist');
  preferencesSaved.resolve();await settle();
  assert.deepEqual(h.calls.filter(call=>call.name==='registerPushDevice').at(-1).args,['fcm:device-token','binzo.push.v1']);
  h.overrides.saveProfileSettings=()=>({...pushSettings(true),preferences:{...profileSettings().preferences,pushNotifications:false}});
  h.bridge.handle({type:'profile.settings.save',data:{pushNotifications:false,requestId:2}});await settle();
  assert.equal(h.push.owners.at(-1).preferences.pushNotifications,false,'Background rendering receives the committed opt-out');
  h.bridge.handle({type:'auth.logout',data:{}});await settle();assert.equal(h.push.owners.at(-1).owner,null);h.bridge.close();
});

test('incoming call notifications dismiss on connection, decline and terminal events without auto-answering', async () => {
  const h=harness();h.overrides.verifyOtp=()=>signedIn();h.bridge.handle(verifyMessage());await settle();
  const callId='507f1f77bcf86cd799439011';
  h.live[0].onEvent({type:'call.ended',data:{callId,reason:'host_unavailable'}});await settle();
  assert.equal(h.find('call.ended').at(-1).data.reason,'host_unavailable');assert.deepEqual(h.push.dismissed,[callId]);
  h.bridge.handle({type:'call.decline',data:{callId:'507f1f77bcf86cd799439012'}});await settle();
  assert.equal(h.push.dismissed.at(-1),'507f1f77bcf86cd799439012');assert.equal(h.count('acceptCall'),0);h.bridge.close();
});

test('registration permission setup waits for server-confirmed profile completion and only prompts after Allow', async () => {
  const h=harness();
  h.overrides.profileSettings=()=>pushSettings(true); h.push.status='denied';
  h.bridge.handle(verifyMessage()); await settle();
  h.bridge.handle({type:'permissions.request',data:{requestId:1}}); await settle();
  assert.equal(h.devicePermissions.actions.length,0,'Unfinished registration cannot trigger the setup prompt');
  assert.match(h.find('permissions.error').at(-1).data.message,/Finish your profile/);
  h.bridge.handle({type:'permissions.load',data:{requestId:2}}); await settle();
  assert.deepEqual(h.devicePermissions.actions,['read'],'Status reads never request access');
  h.overrides.saveProfile=()=>({...account(),requiresOnboarding:false});
  h.bridge.handle({type:'profile.save',data:{onboarding:true,name:'Alice'}}); await settle();
  assert.deepEqual(h.push.modes,['silent'],'Completion does not race the explanation screen with an OS prompt');
  h.devicePermissions.value={camera:'denied',microphone:'granted',notifications:'granted'}; h.push.status='registered';
  h.bridge.handle({type:'permissions.request',data:{requestId:3}}); await settle();
  assert.deepEqual(h.devicePermissions.actions,['read','request']);
  assert.deepEqual(plain(h.find('permissions.status').at(-1).data),{permissions:h.devicePermissions.value,requestId:3});
  assert.ok(h.push.modes.every(mode=>mode==='silent'),'FCM registration reuses the explicit permission grant');
  assert.equal(h.count('registerPushDevice'),1); h.bridge.close();
});

test('permission setup cancellation retires later dialogs and ignores late results without blocking account access', async () => {
  const h=harness(),request=deferred(); let isCurrent;
  h.overrides.verifyOtp=()=>signedIn();
  h.overrides.requestDevicePermissions=current=>{isCurrent=current;return request.promise;};
  h.bridge.handle(verifyMessage()); await settle();
  h.bridge.handle({type:'permissions.request',data:{requestId:4}}); await settle();
  assert.equal(isCurrent(),true);
  h.bridge.handle({type:'permissions.request',data:{requestId:5}}); await settle();
  assert.deepEqual(h.devicePermissions.actions,['request'],'Repeated taps cannot start another prompt');
  h.bridge.handle({type:'permissions.cancel',data:{requestId:99}}); assert.equal(isCurrent(),true,'An unrelated request cannot cancel this action');
  h.bridge.handle({type:'permissions.cancel',data:{requestId:4}}); assert.equal(isCurrent(),false);
  request.resolve({camera:'granted',microphone:'granted',notifications:'granted'}); await settle();
  assert.equal(h.find('permissions.status').length,0,'A skipped screen cannot be reopened by a late result');
  assert.equal(h.count('registerPushDevice'),0); assert.ok(h.session.getCachedToken(),'Skipping keeps the authenticated session');
  h.bridge.close();
});

test('permission results are owned by the signed-in account and WebView document', async () => {
  const h=harness(),request=deferred(); let isCurrent;
  h.overrides.verifyOtp=()=>signedIn();
  h.overrides.requestDevicePermissions=current=>{isCurrent=current;return request.promise;};
  h.bridge.handle(verifyMessage()); await settle();
  h.bridge.handle({type:'permissions.request',data:{requestId:8}}); await settle();
  h.bridge.documentLoading(); assert.equal(isCurrent(),false,'Reload retires queued permission dialogs');
  request.resolve({camera:'granted',microphone:'granted',notifications:'granted'}); await settle();
  assert.equal(h.find('permissions.status').length,0); assert.equal(h.count('registerPushDevice'),0);
  const second=deferred(); h.overrides.requestDevicePermissions=current=>{isCurrent=current;return second.promise;};
  h.bridge.handle({type:'permissions.request',data:{requestId:9}}); await settle();
  h.bridge.handle({type:'auth.logout',data:{}}); await settle(); assert.equal(isCurrent(),false);
  h.overrides.verifyOtp=()=>signedIn('bob'); h.bridge.handle(verifyMessage(2)); await settle();
  second.resolve({camera:'granted',microphone:'granted',notifications:'granted'}); await settle();
  assert.equal(h.find('permissions.status').length,0); assert.equal(h.count('registerPushDevice'),0); h.bridge.close();
});

test('permission Settings is explicit, signed-in and foreground-only; protocol accepts only correlated known actions', async () => {
  const h=harness();
  for(const type of ['permissions.load','permissions.request','permissions.settings','permissions.cancel']) {
    assert.ok(h.webMessages.parseWebMessage(JSON.stringify({type,data:{requestId:1}})));
    for(const data of [{},{requestId:0},{requestId:-1},{requestId:1,permission:'contacts'},{requestId:1,userId:'forged'}]) assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type,data})),null);
  }
  h.bridge.handle({type:'permissions.request',data:{requestId:1}}); await settle();
  assert.equal(h.devicePermissions.actions.length,0);
  h.overrides.verifyOtp=()=>signedIn(); h.bridge.handle(verifyMessage()); await settle();
  h.devicePermissions.value={camera:'blocked',microphone:'blocked',notifications:'blocked'};
  h.bridge.handle({type:'permissions.load',data:{requestId:2}}); await settle();
  assert.deepEqual(h.devicePermissions.actions,['read'],'Blocked permissions never auto-open Settings');
  h.activities.forEach(listener=>listener('background'));
  h.bridge.handle({type:'permissions.settings',data:{requestId:3}}); await settle();
  assert.deepEqual(h.devicePermissions.actions,['read']);
  h.activities.forEach(listener=>listener('active'));
  h.bridge.handle({type:'permissions.settings',data:{requestId:4}}); await settle();
  assert.deepEqual(h.devicePermissions.actions,['read','settings','read']); h.bridge.close();
});

test('retired FCM registration cannot save a device to a different account after a delayed permission/token result', async () => {
  const h=harness(),registration=deferred(); let save,isCurrent;
  h.overrides.verifyOtp=()=>signedIn(); h.overrides.profileSettings=()=>pushSettings(true);
  h.overrides.registerPush=async(callback,_mode,current)=>{save=callback;isCurrent=current;await registration.promise;try{await callback('late-token');return 'registered';}catch{return 'unavailable';}};
  h.bridge.handle(verifyMessage()); await settle(); assert.equal(isCurrent(),true);
  h.bridge.handle({type:'auth.logout',data:{}}); await settle(); assert.equal(isCurrent(),false);
  registration.resolve(); await settle();
  assert.equal(h.count('registerPushDevice'),0); assert.ok(save); h.bridge.close();
});

test('push registers each session only when the server can send, and settings report this device', async () => {
  const h = harness();
  h.overrides.verifyOtp = () => signedIn();
  h.overrides.profileSettings = () => pushSettings(false);
  h.bridge.handle(verifyMessage()); await settle();
  assert.deepEqual(h.push.modes, [], 'Never spend the permission prompt while the server cannot send');
  assert.deepEqual([pushCapability(h).nativePushRegistered, pushCapability(h).nativePushStatus], [false, 'unavailable']);

  h.overrides.profileSettings = () => pushSettings(true);
  h.bridge.handle({ type: 'profile.settings.load', data: {} }); await settle();
  assert.deepEqual(h.push.modes, ['silent']);
  assert.deepEqual(h.calls.filter(call => call.name === 'registerPushDevice').map(call => call.args), [['fcm:device-token']]);
  assert.deepEqual([pushCapability(h).nativePushRegistered, pushCapability(h).nativePushStatus], [true, 'registered']);
  h.bridge.handle({ type: 'profile.settings.load', data: {} }); await settle();
  assert.equal(h.count('registerPushDevice'), 1, 'Settings reloads do not re-register the same session');

  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  assert.equal(h.push.cleared, 1, 'The previous account leaves nothing in the tray');
  h.push.tokenListener('fcm:rotated-after-logout'); await settle();
  assert.equal(h.count('registerPushDevice'), 1, 'A signed-out device registers nothing');

  h.overrides.verifyOtp = () => signedIn('bob');
  h.bridge.handle(verifyMessage(2)); await settle();
  assert.deepEqual(h.push.modes, ['silent', 'silent'], 'Each account re-registers without prompting on login');
  assert.equal(h.count('registerPushDevice'), 2);
  h.push.tokenListener('fcm:rotated'); await settle();
  assert.deepEqual(h.calls.filter(call => call.name === 'registerPushDevice').at(-1).args, ['fcm:rotated']);
  h.bridge.close();
  assert.equal(h.push.stopped, 1);
  assert.equal(h.push.tokenListener, undefined);
});

test('failed FCM token rotation retires registered status and recovers silently on foreground', async () => {
  const h = harness();
  try {
    h.overrides.verifyOtp = () => signedIn(); h.overrides.profileSettings = () => pushSettings(true);
    h.bridge.handle(verifyMessage()); await settle();
    h.overrides.registerPushDevice = () => { throw new Error('temporary network failure'); };
    h.push.token = 'fcm:rotated-offline'; h.push.tokenListener(h.push.token); await settle();
    assert.equal(pushCapability(h).nativePushRegistered, false, 'A failed upload cannot retain a registered badge');
    delete h.overrides.registerPushDevice;
    h.activities.forEach(listener => listener('background'));
    h.activities.forEach(listener => listener('active')); await settle();
    assert.equal(pushCapability(h).nativePushRegistered, true);
    assert.equal(h.calls.filter(call => call.name === 'registerPushDevice').at(-1).args[0], 'fcm:rotated-offline');
    assert.equal(h.count('registerPushDevice'), 3);
    assert.ok(h.push.modes.every(mode => mode === 'silent'));
  } finally { h.bridge.close(); }
});

test('transient push registration retries silently with bounded delay and retires on background or logout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness('active', null, false, null, 'android');
  try {
    h.overrides.verifyOtp = () => signedIn(); h.overrides.profileSettings = () => pushSettings(true);
    h.overrides.registerPushDevice = () => { throw new Error('offline'); };
    h.bridge.handle(verifyMessage()); await settle();
    assert.equal(h.count('registerPushDevice'), 1);
    t.mock.timers.tick(4999); await settle(); assert.equal(h.count('registerPushDevice'), 1);
    t.mock.timers.tick(1); await settle(); assert.equal(h.count('registerPushDevice'), 2);
    t.mock.timers.tick(9999); await settle(); assert.equal(h.count('registerPushDevice'), 2);
    delete h.overrides.registerPushDevice;
    t.mock.timers.tick(1); await settle(); assert.equal(h.count('registerPushDevice'), 3);
    assert.equal(pushCapability(h).nativePushRegistered, true);
    h.overrides.registerPushDevice = () => { throw new Error('offline'); };
    h.push.token = 'fcm:new-background-token'; h.push.tokenListener(h.push.token); await settle();
    const attempts = h.count('registerPushDevice');
    h.activities.forEach(listener => listener('background'));
    t.mock.timers.tick(60000); await settle(); assert.equal(h.count('registerPushDevice'), attempts);
    h.activities.forEach(listener => listener('active')); await settle(); assert.equal(h.count('registerPushDevice'), attempts + 1);
    h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
    t.mock.timers.tick(120000); await settle(); assert.equal(h.count('registerPushDevice'), attempts + 1);
    assert.ok(h.push.modes.every(mode => mode === 'silent'));
  } finally { h.bridge.close(); }
});

test('an older registration success cannot hide a newer failed token rotation', async () => {
  const h = harness(), first = deferred();
  try {
    h.overrides.verifyOtp = () => signedIn(); h.overrides.profileSettings = () => pushSettings(true);
    h.overrides.registerPushDevice = token => token === 'fcm:device-token' ? first.promise : Promise.reject(new Error('offline'));
    h.bridge.handle(verifyMessage()); await settle();
    h.push.token = 'fcm:latest-token'; h.push.tokenListener(h.push.token); await settle();
    first.resolve(); await settle();
    h.bridge.handle({ type: 'profile.settings.load', data: {} }); await settle();
    assert.equal(pushCapability(h).nativePushRegistered, false);
    delete h.overrides.registerPushDevice;
    h.activities.forEach(listener => listener('active')); await settle();
    assert.equal(pushCapability(h).nativePushRegistered, true);
    assert.equal(h.calls.filter(call => call.name === 'registerPushDevice').at(-1).args[0], 'fcm:latest-token');
  } finally { first.resolve(); h.bridge.close(); }
});

test('notification permission denial never schedules automatic registration retries', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness('active', null, false, null, 'android');
  try {
    h.push.status = 'denied'; h.overrides.verifyOtp = () => signedIn(); h.overrides.profileSettings = () => pushSettings(true);
    h.bridge.handle(verifyMessage()); await settle();
    t.mock.timers.tick(120000); await settle();
    assert.deepEqual(h.push.modes, ['silent']); assert.equal(h.count('registerPushDevice'), 0);
    assert.equal(pushCapability(h).nativePushStatus, 'denied');
  } finally { h.bridge.close(); }
});

test('unsupported push platforms do not schedule unavailable-registration retries', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness('active', null, false, null, 'ios');
  try {
    h.push.status = 'unavailable'; h.overrides.verifyOtp = () => signedIn(); h.overrides.profileSettings = () => pushSettings(true);
    h.bridge.handle(verifyMessage()); await settle();
    t.mock.timers.tick(120000); await settle();
    assert.deepEqual(h.push.modes, ['silent']); assert.equal(h.count('registerPushDevice'), 0);
  } finally { h.bridge.close(); }
});

test('foreground reconciliation catches an FCM token rotated while JavaScript was suspended without duplicate uploads', async () => {
  const h = harness();
  try {
    h.overrides.verifyOtp = () => signedIn(); h.overrides.profileSettings = () => pushSettings(true);
    h.bridge.handle(verifyMessage()); await settle();
    h.activities.forEach(listener => listener('background'));
    h.push.token = 'fcm:rotation-without-js-event';
    h.activities.forEach(listener => listener('active')); await settle();
    assert.equal(h.count('registerPushDevice'), 2, 'A current registered flag cannot hide a different native token');
    h.activities.forEach(listener => listener('active')); await settle();
    assert.equal(h.count('registerPushDevice'), 2, 'An unchanged token reuses its recent successful server registration');
  } finally { h.bridge.close(); }
});

test('denied permission is reported, retried silently in the foreground and can be asked again from settings', async () => {
  const h = harness();
  h.push.status = 'denied';
  h.overrides.verifyOtp = () => signedIn();
  h.overrides.profileSettings = () => pushSettings(true);
  h.bridge.handle(verifyMessage()); await settle();
  assert.deepEqual([pushCapability(h).nativePushRegistered, pushCapability(h).nativePushStatus], [false, 'denied']);
  h.activities.forEach(listener => listener('active')); await settle();
  assert.deepEqual(h.push.modes, ['silent', 'silent']);

  assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'push.enable', data: {} })));
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'push.enable', data: { token: 'injected' } })), null);
  h.push.status = 'registered';
  h.bridge.handle({ type: 'push.enable', data: {} }); await settle();
  assert.equal(h.push.modes.at(-1), 'settings');
  assert.deepEqual([pushCapability(h).nativePushRegistered, pushCapability(h).nativePushStatus], [true, 'registered']);
  h.activities.forEach(listener => listener('active')); await settle();
  assert.equal(h.push.modes.length, 4, 'Foreground silently reconciles the native token and permission');
  assert.equal(h.push.modes.at(-1), 'silent');
  assert.equal(h.count('registerPushDevice'), 1, 'An unchanged recently registered token is not uploaded twice');

  h.overrides.saveProfileSettings = () => pushSettings(true);
  h.bridge.handle({ type: 'profile.settings.save', data: { pushNotifications: true, requestId: 4 } }); await settle();
  const saved = h.find('profile.settings.saved').at(-1);
  assert.equal(saved?.data.settings.capabilities.nativePushStatus, 'registered', 'Saved settings keep the device status');
  h.bridge.close();
});

test('a tapped notification opens the verified official conversation once a signed-in, onboarded screen can show it', async () => {
  const h = harness();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false });
  await h.session.setSessionTokens(tokenPair());
  h.push.open({ targetType: 'official' }); await settle();
  assert.equal(h.find('official.open').length, 0, 'The app launched from a notification waits for its document');
  h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  assert.equal(h.find('official.open').length, 1);
  assert.ok(h.posts.findIndex(post => post.type === 'session') < h.posts.findIndex(post => post.type === 'official.open'));
  h.push.open({ targetType: 'official' }); await settle();
  assert.equal(h.find('official.open').length, 2);

  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  h.push.open({ targetType: 'official' }); await settle();
  assert.equal(h.find('official.open').length, 2, 'Signed out: nothing opens');
  h.overrides.verifyOtp = () => ({ ...account(), tokens: tokenPair(), isNew: true });
  h.bridge.handle(verifyMessage()); await settle();
  assert.equal(h.find('official.open').length, 2, 'Onboarding is never interrupted');
  h.overrides.saveProfile = () => ({ ...account(), requiresOnboarding: false });
  h.bridge.handle({ type: 'profile.save', data: { name: 'Alice', onboarding: true } }); await settle();
  assert.equal(h.find('official.open').length, 3);
  h.bridge.close();
});

test('notification navigation resolves server-owned targets, checks recipient and discards work after logout', async () => {
  const h = harness(), self = '507f1f77bcf86cd799439011', peer = '507f1f77bcf86cd799439012', postId = '507f1f77bcf86cd799439013';
  h.overrides.me = () => ({ ...account(self), requiresOnboarding: false });
  h.overrides.publicProfile = id => ({ id, name: 'Verified peer', role: 'host' });
  h.overrides.notificationPost = id => ({ ownerId: peer, post: { id, kind: 'photo', url: 'https://cdn.example.test/photo.jpg' } });
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.push.open({ targetType: 'thread', targetId: peer, recipientId: peer, category: 'messages' }); await settle();
  assert.equal(h.count('publicProfile'), 0, 'Another account cannot resolve this notification');
  h.push.open({ targetType: 'thread', targetId: peer, recipientId: self, category: 'messages' }); await settle();
  assert.equal(h.find('push.opened').at(-1).data.targetId, peer);
  assert.equal(h.count('publicProfile'), 0, 'The destination opens immediately and owns its loading skeleton');
  h.bridge.handle({ type: 'notifications.open', data: { targetType: 'post', targetId: postId, category: 'likes' } }); await settle();
  assert.equal(h.find('push.opened').at(-1).data.post.id, postId);
  assert.equal(h.find('push.opened').at(-1).data.ownerId, peer);
  for (const notificationPreferences of [{ messages: false }, { quietHours: { enabled: true, timeZone: 'Asia/Kolkata', startHour: 22, endHour: 8 } }]) assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'profile.settings.save', data: { notificationPreferences, requestId: 1 } })));
  for (const notificationPreferences of [{ calls: 1 }, { quietHours: { startHour: 24 } }, { quietHours: { timeZone: 'Invalid/Time' } }, { admin: true }]) assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'profile.settings.save', data: { notificationPreferences, requestId: 1 } })), null);
  const pending = deferred(); h.overrides.notificationCall = () => pending.promise;
  h.push.open({ targetType: 'call', targetId: postId, recipientId: self }); await settle();
  const opened = h.find('push.opened').length;
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle(); pending.resolve({ callId: postId, recipientId: self, from: { id: peer, name: 'Late peer' } }); await settle();
  assert.equal(h.find('push.opened').length, opened, 'A late legacy caller lookup cannot navigate the replacement signed-out session'); h.bridge.close();
});

test('notification call body taps open the caller profile even while ringing and never prepare or accept a call', async () => {
  const h = harness(), self = '507f1f77bcf86cd799439011', peer = '507f1f77bcf86cd799439012', callId = '507f1f77bcf86cd799439013';
  h.overrides.me = () => ({ ...approvedAccount(self), requiresOnboarding: false });
  h.overrides.notificationCall = id => ({ callId: id, recipientId: self, from: { id: peer, name: 'Caller' }, voice: true });
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.push.open({ targetType: 'call', targetId: callId, recipientId: self, category: 'calls', expiresAt: new Date(Date.now() + 30000).toISOString() }); await settle();
  assert.equal(h.count('notificationCall'), 1); assert.equal(h.find('call.incoming').length, 0);
  assert.deepEqual(['targetType','targetId'].map(key => h.find('push.opened').at(-1).data[key]), ['creator',peer]);
  assert.equal(h.find('call.nativeAction').length, 0);
  assert.equal(h.count('acceptCall'), 0); assert.equal(h.count('startCall'), 0);
  h.overrides.notificationCall = () => null;
  h.push.open({ targetType: 'call', targetId: callId, recipientId: self, category: 'calls' }); await settle();
  assert.equal(h.find('push.opened').at(-1).data.targetType, 'call', 'A finished call opens history');
  h.overrides.publicProfile = id => ({ id, name: 'Missed caller', role: 'sender' });
  h.push.open({ targetType: 'call', targetId: callId, actorId: peer, recipientId: self, category: 'calls' }); await settle();
  assert.equal(h.find('push.opened').at(-1).data.targetType, 'creator');assert.equal(h.find('push.opened').at(-1).data.targetId, peer);
  const count = h.count('notificationCall');
  h.push.open({ targetType: 'call', targetId: callId, recipientId: self, category: 'calls', expiresAt: new Date(0).toISOString() }); await settle();
  assert.equal(h.count('notificationCall'), count); assert.equal(h.find('push.opened').at(-1).data.targetType, 'inbox');
  h.push.open({ targetType: 'call', targetId: callId, actorId: peer, recipientId: self, category: 'calls', expiresAt: new Date(0).toISOString() }); await settle();
  assert.equal(h.count('notificationCall'), count, 'An expired ring is not re-read');
  assert.deepEqual(['targetType', 'targetId', 'expiresAt'].map(key => h.find('push.opened').at(-1).data[key]), ['creator', peer, undefined], 'An expired call opens the caller profile');
  h.bridge.close();
});

test('call body navigation retires an incidental native Open but never replaces explicit Answer or Decline', async () => {
  for (const action of ['open', 'answer', 'decline']) {
    const h = await nativeIncomingHarness();
    h.incomingActions.emit(nativeHint({ action })); await settle();
    const incomingCount = h.find('call.incoming').length, nativeCount = h.find('call.nativeAction').length;
    h.push.open({ targetType: 'call', targetId: nativeCallId, actorId: nativePeer, recipientId: nativeRecipient, category: 'calls' }); await settle();
    if (action === 'open') {
      assert.equal(h.incomingActions.current, null, 'The native startup overlay leaves the profile visible');
      assert.equal(h.find('push.opened').at(-1).data.targetId, nativePeer);
      assert.equal(h.incomingActions.resolved.length, 0, 'Opening a profile never retires the live call');
    } else {
      assert.equal(h.incomingActions.current.action, action);
      assert.equal(h.find('push.opened').length, 0, `${action} keeps priority over an incidental body tap`);
    }
    assert.equal(h.find('call.incoming').length, incomingCount);
    assert.equal(h.find('call.nativeAction').length, nativeCount);
    assert.equal(h.count('acceptCall') + h.count('declineCall') + h.count('startCall'), 0);
    h.bridge.close();
  }
});

test('every notification about another person opens that person profile', async () => {
  const h = harness(), self = '507f1f77bcf86cd799439011', peer = '507f1f77bcf86cd799439012', postId = '507f1f77bcf86cd799439013';
  h.overrides.me = () => ({ ...account(self), requiresOnboarding: false });
  h.overrides.publicProfile = id => ({ id, name: 'Sender', role: 'host' });
  h.overrides.notificationPost = id => ({ ownerId: self, post: { id, kind: 'photo', url: 'https://cdn.example.test/photo.jpg' } });
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  const last = () => h.find('push.opened').at(-1).data;
  for (const target of [
    { targetType: 'thread', targetId: peer, actorId: peer, category: 'gifts' },
    { targetType: 'thread', targetId: peer, actorId: peer, category: 'messages' },
    { targetType: 'call', targetId: postId, actorId: peer, category: 'calls' },
    { targetType: 'post', targetId: postId, actorId: peer, category: 'likes' },
    { targetType: 'post', targetId: postId, actorId: peer, category: 'comments' },
    { targetType: 'creator', targetId: peer, actorId: peer, category: 'follows' },
    { targetType: 'creator', targetId: peer, actorId: peer, category: 'calls', expiresAt: new Date(Date.now() - 1000).toISOString() },
  ]) {
    const opened = h.find('push.opened').length;
    h.push.open({ ...target, recipientId: self, notificationId: '507f1f77bcf86cd799439014' }); await settle();
    assert.equal(h.find('push.opened').length, opened + 1, `${target.category} opens once`);
    assert.deepEqual([last().targetType, last().targetId], ['creator', peer], `${target.category} opens the sender profile`);
  }
  assert.equal(h.count('notificationPost'), 0, 'A like or comment does not open the recipient post');
  assert.equal(h.count('notificationCall'), 0, 'A known caller profile never waits for ringing-state validation');
  assert.equal(h.count('publicProfile'), 0, 'Known person navigation never waits for a network prefetch');
  h.bridge.handle({ type: 'notifications.open', data: { targetType: 'thread', targetId: peer, actorId: peer, category: 'gifts' } }); await settle();
  assert.deepEqual([last().targetType, last().targetId], ['creator', peer], 'An inbox gift opens the sender profile');
  h.overrides.publicProfile = () => { throw new Error('offline'); };
  h.push.open({ targetType: 'thread', targetId: peer, actorId: peer, recipientId: self, category: 'gifts' }); await settle();
  assert.deepEqual([last().targetType, last().targetId, last().profile], ['creator', peer, undefined], 'The profile screen loads it again when the prefetch fails');
  h.push.open({ targetType: 'host', targetId: self, actorId: self, recipientId: self, category: 'earningsAlerts' }); await settle();
  assert.equal(last().targetType, 'host', 'A notice about the account itself keeps its own screen');
  h.push.open({ targetType: 'creator', targetId: self, actorId: self, recipientId: self, category: 'follows' }); await settle();
  assert.equal(last().targetType, 'creator'); assert.equal(last().profile, undefined, 'The account itself is never resolved as another person');
  h.bridge.close();
});

test('automatic invitations use a strict quoted endpoint and never start or accept on wallet refresh', async () => {
  const h = harness(), created = deferred();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false, user: { ...account().user, serverRole: 'user' } });
  h.overrides.automaticCallInvitation = active => ({ id: 'invite', active });
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.bridge.handle({ type: 'call.invitation.load', data: { requestId: 1 } }); await settle();
  assert.deepEqual(plain(h.find('call.invitation.loaded').at(-1).data), { invitation: { id: 'invite', active: false }, requestId: 1 });
  const message = { type: 'call.invitation.connect', data: { id: 'invite', requestId: 2, expectedCoinsPerMinute: 60, expectedEntryFeeCoins: 10 } };
  assert.ok(h.webMessages.parseWebMessage(JSON.stringify(message)));
  for (const bad of [{ to: 'forged-host' }, { source: 'manual' }, { expectedCoinsPerMinute: -1 }, { expectedEntryFeeCoins: '10' }, { expectedCoinsPerMinute: 1000001 }]) {
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ ...message, data: { ...message.data, ...bad } })), null);
  }
  h.live[0].onEvent({ type: 'wallet.refresh', data: {} }); await settle();
  assert.equal(h.count('startCall') + h.count('connectAutomaticInvitation') + h.count('acceptCall'), 0);
  h.overrides.connectAutomaticInvitation = () => created.promise;
  h.bridge.handle(message); h.bridge.handle(message); await settle();
  assert.equal(h.count('connectAutomaticInvitation'), 1, 'Concurrent taps share one native write');
  assert.deepEqual(plain(h.calls.find(call => call.name === 'connectAutomaticInvitation').args), ['invite', 60, 10]);
  assert.equal(h.count('startCall'), 0, 'Automatic Connect cannot fall back to the normal busy-host queue endpoint');
  created.resolve({ callId: 'real-call', to: 'real-host', voice: false, connected: false, source: 'automatic', automaticInvitationId: 'invite' }); await settle();
  assert.equal(h.find('call.created').at(-1).data.invitationId, 'invite'); assert.equal(h.find('call.connected').length, 0);
  h.bridge.close();
});

test('automatic invitation callbacks retire with their document and terminal call replay never reconnects', async () => {
  const h = harness(), loaded = deferred();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false, user: { ...account().user, serverRole: 'user' } });
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.overrides.automaticCallInvitation = () => loaded.promise;
  h.bridge.handle({ type: 'call.invitation.load', data: { requestId: 3 } }); await settle();
  h.bridge.documentLoading(); loaded.resolve({ id: 'stale-invite' }); await settle();
  assert.equal(h.find('call.invitation.loaded').length, 0);
  h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.overrides.connectAutomaticInvitation = () => { throw new h.ApiError('The original call ended.', 409, 'INVITATION_CALL_ENDED'); };
  h.bridge.handle({ type: 'call.invitation.connect', data: { id: 'invite', requestId: 4, expectedCoinsPerMinute: 60, expectedEntryFeeCoins: 10 } }); await settle();
  assert.equal(h.find('call.failed').at(-1).data.code, 'INVITATION_CALL_ENDED');
  assert.equal(h.find('call.created').length + h.find('call.connected').length + h.count('startCall'), 0);
  for (const listener of [...h.activities]) listener('background');
  h.bridge.handle({ type: 'call.invitation.load', data: { requestId: 5 } }); await settle();
  assert.equal(h.count('automaticCallInvitation'), 1, 'Background discovery cannot contact the invitation endpoint');
  assert.equal(h.find('call.invitation.loaded').at(-1).data.invitation, null); h.bridge.close();
});

test('genuine incoming top-up waits for a bounded server hold and explicit review, preserving cancellation', async () => {
  const h = harness(), held = deferred(), until = new Date(Date.now() + 300000).toISOString();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false, user: { ...account().user, serverRole: 'user' } });
  await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'real-incoming', from: { id: 'real-host', host: true }, fromHost: true, rate: 60 } });
  h.overrides.holdIncomingForTopup = () => held.promise;
  h.bridge.handle({ type: 'call.topup.hold', data: { callId: 'real-incoming', requestId: 10 } }); await settle();
  assert.equal(h.find('call.topup.held').length, 0, 'The UI receives no checkout permission before server acknowledgement');
  assert.equal(h.count('declineCall') + h.count('endCall') + h.count('acceptCall'), 0);
  held.resolve({ callId: 'real-incoming', until }); await settle();
  assert.deepEqual(plain(h.find('call.topup.held').at(-1).data), { callId: 'real-incoming', until, requestId: 10 });
  h.overrides.reviewIncomingTopup = () => ({ callId: 'real-incoming', ringing: false, rate: 60 });
  const walletBefore = h.count('wallet');
  h.bridge.handle({ type: 'call.topup.review', data: { callId: 'real-incoming', requestId: 11 } }); await settle();
  assert.equal(h.count('wallet'), walletBefore + 1); assert.equal(h.find('call.topup.reviewed').at(-1).data.ringing, false);
  assert.equal(h.count('acceptCall') + h.count('connectAutomaticInvitation'), 0, 'Even a funded verified return only reviews the real call');
  h.overrides.holdIncomingForTopup = () => { throw new h.ApiError('Your balance is already sufficient. Return and choose Accept.', 409, 'TOPUP_NOT_REQUIRED'); };
  const fundedWalletBefore = h.count('wallet'), holdsBefore = h.find('call.topup.held').length;
  h.overrides.wallet = () => ({ coins: 100, earningsPaise: 0 });
  h.bridge.handle({ type: 'call.topup.hold', data: { callId: 'real-incoming', requestId: 13 } }); await settle();
  assert.equal(h.count('wallet'), fundedWalletBefore + 1, 'A server-funded refusal corrects a stale displayed balance');
  assert.equal(h.find('wallet.balance').at(-1).data.coins, 100);
  assert.equal(h.find('call.topup.held').length, holdsBefore, 'Already funded calls receive no checkout permission');
  assert.equal(h.count('acceptCall') + h.count('declineCall'), 0, 'The corrected balance still needs explicit Accept');
  assert.equal(h.find('call.topup.error').at(-1).data.requestId, 13);
  const late = deferred(); h.overrides.holdIncomingForTopup = () => late.promise;
  h.bridge.handle({ type: 'call.topup.hold', data: { callId: 'real-incoming', requestId: 12 } }); await settle();
  h.bridge.handle({ type: 'auth.logout', data: {} }); await settle();
  late.resolve({ callId: 'real-incoming', until }); await settle();
  assert.equal(h.find('call.topup.held').length, 1, 'An old account cannot receive a late checkout intent'); h.bridge.close();
});

test('members answer a verified host\'s call, and a refused answer keeps the call ringing', async () => {
  const h = harness();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false, user: { ...account().user, serverRole: 'user' } });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'from-host', from: { id: 'host-1', name: 'Ananya', host: true }, voice: true, fromHost: true, rate: 60 } }); await settle();
  assert.equal(h.find('call.incoming').at(-1).data.callId, 'from-host', 'A host\'s call reaches the member');
  assert.equal(h.count('declineCall'), 0);
  h.live[0].onEvent({ type: 'call.incoming', data: { callId: 'not-from-host', from: { id: 'member-2' } } }); await settle();
  assert.equal(h.count('declineCall'), 1, 'Only calls a host started ring a member');

  h.overrides.acceptCall = () => { throw new h.ApiError('You need at least 60 coins to answer this call (one minute). Recharge to answer.', 402, 'INSUFFICIENT_COINS'); };
  h.bridge.handle({ type: 'call.accept', data: { callId: 'from-host' } }); await settle();
  const refused = h.find('call.failed').at(-1).data;
  assert.deepEqual([refused.callId, refused.code], ['from-host', 'INSUFFICIENT_COINS']);
  assert.match(refused.message, /60 coins/);
  assert.equal(h.find('call.ended').length, 0, 'A refused answer does not end the ringing call');
  assert.equal(h.load('src/app-update-activity.ts').isUpdateActivityBusy(), true, 'Recharge recovery still belongs to the same protected ringing call');

  h.overrides.acceptCall = () => ({ peerId: 'host-1', voice: true, rate: 60 });
  h.bridge.handle({ type: 'call.accept', data: { callId: 'from-host' } }); await settle();
  assert.equal(h.count('acceptCall'), 2, 'The member can answer again after recharging');
  const connected = h.find('call.connected').at(-1).data;
  assert.deepEqual([connected.callId, connected.initiator, connected.peerId], ['from-host', false, 'host-1']);
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'from-host', initiator: false, peerId: 'host-1', voice: true } }); await settle();
  assert.equal(h.find('call.connected').length, 2, 'The server event for an answered host call is not treated as a stray host call');
  assert.equal(h.count('endCall'), 0);
  h.bridge.close();
});

test('verified members publish photos and delete their own posts through correlated native events',async()=>{
  const h=harness();
  h.overrides.me=()=>({...account(),user:{...account().user,serverRole:'user'},requiresOnboarding:false});
  await h.session.setSessionTokens(tokenPair());
  h.overrides.createPost=()=>({id:'member-photo',kind:'photo',mediaUrl:'https://media.example.test/photo.jpg'});
  h.bridge.handle({type:'media.post.create',data:{photo:'data:image/png;base64,AAAA',caption:'A member photo',requestId:11}});await settle();
  assert.equal(h.count('createPost'),1);assert.equal(h.find('post.saved').at(-1).data.requestId,11);
  h.bridge.handle({type:'media.post.delete',data:{id:'member-photo',requestId:12}});await settle();
  assert.deepEqual({...h.find('post.deleted').at(-1).data},{id:'member-photo',requestId:12});
  h.overrides.deletePost=()=>{throw new h.ApiError('Not your post',404)};
  h.bridge.handle({type:'media.post.delete',data:{id:'other-photo',requestId:13}});await settle();
  assert.equal(h.find('post.delete.error').at(-1).data.requestId,13);
  h.bridge.close();
});

test('connection list loads validate payloads, read any profile owner and retire stale tab/account reads',async()=>{
  const h=harness();await h.session.setSessionTokens(tokenPair());
  h.overrides.me=()=>({...account(),requiresOnboarding:false});
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  for(const data of [{kind:'followers',requestId:0},{kind:'other',requestId:1},{kind:'followers',page:0,requestId:1},{kind:'followers',page:1.5,requestId:1},{kind:'following',requestId:1,id:'../someone-else'},{kind:'following',requestId:1,id:''},{kind:'following',requestId:1,owner:'someone-else'}]){
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'relationships.load',data})),null);
    h.bridge.handle({type:'relationships.load',data});
  }
  assert.equal(h.count('relationships'),0);
  const old=deferred(),latest=deferred();h.overrides.relationships=kind=>kind==='followers'?old.promise:latest.promise;
  h.bridge.handle({type:'relationships.load',data:{kind:'followers',requestId:1}});
  h.bridge.handle({type:'relationships.load',data:{kind:'following',page:2,requestId:2}});
  old.resolve({users:[{id:'retired'}],total:1,page:1,limit:20});await settle();
  assert.equal(h.find('data.relationships').length,0);
  latest.resolve({users:[{id:'current'}],total:21,page:2,limit:20});await settle();
  const delivered=h.find('data.relationships').at(-1).data;
  assert.equal(delivered.id,'alice');assert.equal(delivered.kind,'following');assert.equal(delivered.requestId,2);assert.equal(delivered.page,2);
  let args;const other=deferred();h.overrides.relationships=(...values)=>{args=values;return other.promise};
  h.bridge.handle({type:'relationships.load',data:{id:'bob',kind:'followers',requestId:4}});await settle();
  assert.deepEqual(args,['followers',1,'bob'],'Another profile’s list is read for that owner');
  other.resolve({users:[{id:'bob-fan',name:'Fan'}],total:1,page:1,limit:20});await settle();
  const otherList=h.find('data.relationships').at(-1).data;
  assert.deepEqual({id:otherList.id,kind:otherList.kind,requestId:otherList.requestId},{id:'bob',kind:'followers',requestId:4});
  h.overrides.relationships=(...values)=>{args=values;return {users:[],total:0,page:1,limit:20}};
  h.bridge.handle({type:'relationships.load',data:{id:'alice',kind:'following',requestId:5}});await settle();
  assert.deepEqual(args,['following',1,undefined],'The signed-in owner keeps the self read');
  const delivered_count=h.find('data.relationships').length;
  const late=deferred();h.overrides.relationships=()=>late.promise;
  h.bridge.handle({type:'relationships.load',data:{kind:'followers',requestId:6}});await settle();
  await h.session.clearToken();late.resolve({users:[{id:'old-private-follower'}],total:1,page:1,limit:20});await settle();
  assert.equal(h.find('data.relationships').length,delivered_count,'A signed-out account cannot receive a late list');h.bridge.close();
});

test('deactivation waits for a confirmed API result, deduplicates requests and preserves a newer login',async()=>{
  const h=harness(),pending=deferred();await h.session.setSessionTokens(tokenPair());
  h.overrides.deactivateAccount=()=>{throw new h.ApiError('Please retry',503)};
  h.bridge.handle({type:'account.deactivate',data:{confirmed:true,requestId:1}});await settle();
  assert.equal(h.find('account.deactivate.error').at(-1).data.requestId,1);
  assert.ok(await h.session.getToken(),'A failed request keeps the session');
  h.overrides.deactivateAccount=()=>pending.promise;
  h.bridge.handle({type:'account.deactivate',data:{confirmed:true,requestId:2}});
  h.bridge.handle({type:'account.deactivate',data:{confirmed:true,requestId:2}});await settle();
  assert.equal(h.count('deactivateAccount'),2,'One failed attempt and one pending retry');
  pending.resolve({deactivated:true});await settle();
  assert.equal(h.find('account.deactivated').at(-1).data.requestId,2);
  assert.equal(await h.session.getToken(),null,'Successful deactivation clears stored credentials');
  await h.session.setSessionTokens(tokenPair());const stale=deferred();h.overrides.deactivateAccount=()=>stale.promise;
  h.bridge.handle({type:'account.deactivate',data:{confirmed:true,requestId:3}});await settle();
  h.bridge.handle({type:'auth.logout',data:{}});await settle();await h.session.setSessionTokens(tokenPair('bob'));
  stale.resolve({deactivated:true});await settle();
  assert.equal(await h.session.getToken(),tokenPair('bob').accessToken,'An old completion cannot clear another account');
  assert.equal(h.find('account.deactivated').length,1);h.bridge.close();
});

test('inline cover changes support members, correlate retry errors and deduplicate pending saves without generic profile events',async()=>{
  const h=harness(),saved=deferred();
  const member={...account(),requiresOnboarding:false,user:{...account().user,serverRole:'user'}};
  h.overrides.me=()=>member;await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  h.overrides.saveCoverPhoto=()=>{throw new h.ApiError('Cover storage unavailable',503)};
  h.bridge.handle({type:'profile.cover.save',data:{photo:'data:image/png;base64,AAAA',requestId:11}});await settle();
  assert.deepEqual(plain(h.find('profile.cover.error').at(-1).data),{message:'Cover storage unavailable',requestId:11});
  h.overrides.saveCoverPhoto=()=>saved.promise;
  const retry={type:'profile.cover.save',data:{photo:'data:image/png;base64,AAAA',requestId:12}};
  h.bridge.handle(retry);h.bridge.handle(retry);await settle();
  assert.equal(h.count('saveCoverPhoto'),2,'One failed attempt plus one pending retry; duplicate taps do not upload twice');
  const covered={...member,user:{...member.user,coverUrl:'https://media.example.test/cover.jpg'}};
  saved.resolve(covered);await settle();
  assert.deepEqual(plain(h.find('profile.cover.saved').at(-1).data),{account:covered,requestId:12});
  assert.equal(h.find('profile.saved').length,0,'Inline cover acknowledgements cannot navigate the generic editor');
  assert.equal(h.find('profile.error').length,0);
  assert.equal(h.find('session').length,1,'A cover save does not emit a session that would clear unrelated edit drafts');
  for(const data of [{photo:'https://media.example.test/x.jpg',requestId:1},{photo:'data:image/png;base64,AAAA',requestId:0},{photo:'data:image/png;base64,AAAA',requestId:1,userId:'someone-else'}])
    assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'profile.cover.save',data})),null);
  h.bridge.close();
});

test('inline cover saves ignore late successes and errors after a session change or document reload',async()=>{
  for(const change of ['session','document'])for(const fail of [false,true]){
    const h=harness(),saved=deferred();
    const member={...account(),requiresOnboarding:false};
    h.overrides.me=()=>member;await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({type:'session.resume',data:{}});await settle();
    h.overrides.saveCoverPhoto=()=>saved.promise;
    h.bridge.handle({type:'profile.cover.save',data:{photo:'data:image/png;base64,AAAA',requestId:21}});await settle();
    if(change==='session')await h.session.setSessionTokens(tokenPair('bob'));else h.bridge.documentLoading();
    if(fail)saved.reject(new h.ApiError('Old upload failed',503));else saved.resolve(member);
    await settle();
    assert.equal(h.find('profile.cover.saved').length,0,`${change}: old success cannot repaint a newer account/document`);
    assert.equal(h.find('profile.cover.error').length,0,`${change}: old failure cannot replace a newer draft`);
    h.bridge.close();
  }
});

test('inline cover saves retire stale summaries while keeping another profile read independent',async()=>{
  const h=harness(),before=deferred(),during=deferred(),fresh=deferred(),peer=deferred(),saved=deferred();
  const member={...account(),requiresOnboarding:false};
  h.overrides.me=()=>member;await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  const summariesBefore=h.find('data.profileSettings').length;let reads=0;
  h.overrides.profileSettings=()=>[before,during,fresh][reads++].promise;
  h.overrides.saveCoverPhoto=()=>saved.promise;h.overrides.publicProfile=()=>peer.promise;
  h.bridge.handle({type:'profile.settings.load',data:{}});
  h.bridge.handle({type:'profile.cover.save',data:{photo:'data:image/png;base64,AAAA',requestId:31}});
  before.resolve(profileSettings());await settle();
  assert.equal(h.find('data.profileSettings').length,summariesBefore,'Pre-save summaries cannot restore old cover-related data');
  h.bridge.handle({type:'profile.settings.load',data:{}});
  h.bridge.handle({type:'profile.load',data:{id:'other-profile',requestId:44}});
  saved.resolve({...member,user:{...member.user,coverUrl:'https://media.example.test/new.jpg'}});await settle();
  during.resolve(profileSettings());await settle();
  assert.equal(h.find('data.profileSettings').length,summariesBefore,'Summaries begun during the mutation are retired too');
  peer.resolve({id:'other-profile',name:'Other person'});await settle();
  assert.equal(h.find('data.publicProfile').at(-1).data.id,'other-profile','Another open profile settles without interference from the cover save');
  fresh.resolve({...profileSettings(),profile:{...profileSettings().profile,city:'Saved city'}});await settle();
  assert.equal(h.find('data.profileSettings').at(-1).data.profile.city,'Saved city');
  h.bridge.close();
});

test('inline cover saves re-read account authority after an admin review without granting host access',async()=>{
  const h=harness(),saved=deferred();
  h.overrides.me=()=>approvedAccount();await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  h.overrides.saveCoverPhoto=()=>saved.promise;
  h.bridge.handle({type:'profile.cover.save',data:{photo:'data:image/png;base64,AAAA',requestId:51}});
  const latest={...account(),requiresOnboarding:false,user:{...account().user,serverRole:'host',hostStatus:'suspended',isVerifiedHost:false,coverUrl:'https://media.example.test/saved-cover.jpg'}};
  h.overrides.me=()=>latest;
  h.live[0].onEvent({type:'verification.status',data:{status:'rejected',hostStatus:'suspended'}});await settle();
  const reads=h.count('me');saved.resolve(approvedAccount());await settle();
  const delivered=h.find('profile.cover.saved').at(-1).data;
  assert.equal(delivered.account.user.hostStatus,'suspended');
  assert.equal(delivered.account.user.isVerifiedHost,false);
  assert.equal(delivered.account.user.coverUrl,latest.user.coverUrl);
  assert.equal(h.count('me'),reads+1,'A response crossing a review uses fresh account authority');
  h.bridge.close();
});

test('inline cover responses publish changed host authority without resetting media drafts through a session event',async()=>{
  const h=harness();h.overrides.me=()=>approvedAccount();await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  const sessions=h.find('session').length;
  h.overrides.saveCoverPhoto=()=>({...account(),requiresOnboarding:false,user:{...account().user,serverRole:'host',hostStatus:'suspended',isVerifiedHost:false,coverUrl:'https://media.example.test/new-cover.jpg'}});
  h.bridge.handle({type:'profile.cover.save',data:{photo:'data:image/png;base64,AAAA',requestId:61}});await settle();
  assert.equal(h.find('profile.cover.saved').at(-1).data.requestId,61);
  assert.equal(h.find('host.access').at(-1).data.approved,false);
  assert.equal(h.find('host.access').at(-1).data.hostStatus,'suspended');
  assert.equal(h.find('session').length,sessions,'Authority refresh cannot clear unrelated editor drafts');
  h.bridge.close();
});

test('creator card saves require current approved access and their bridge messages reject forged payloads',async()=>{
  const h=harness();await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({type:'creator.card.save',data:{photo:'data:image/png;base64,AAAA',requestId:1}});await settle();
  assert.equal(h.count('saveCreatorCard'),0);
  h.overrides.me=()=>approvedAccount();h.overrides.saveCreatorCard=()=>({...approvedAccount(),user:{...approvedAccount().user,creatorCardUrl:'https://media.example.test/card.jpg'}});
  h.bridge.handle({type:'creator.card.save',data:{photo:'data:image/png;base64,AAAA',requestId:2}});await settle();
  assert.equal(h.find('creator.card.saved').at(-1).data.requestId,2);
  for(const message of [{type:'account.deactivate',data:{confirmed:false,requestId:1}},{type:'media.post.delete',data:{id:'post',requestId:1,userId:'someone-else'}},{type:'creator.card.save',data:{photo:'https://untrusted.example/image.jpg',requestId:1}}])assert.equal(h.webMessages.parseWebMessage(JSON.stringify(message)),null);
  h.bridge.close();
});

test('card and cover saves use distinct methods and return independently persisted images without resetting the session',async()=>{
  const h=harness();
  const original={...approvedAccount(),user:{...approvedAccount().user,coverUrl:'https://media.example.test/original-cover.jpg',creatorCardUrl:'https://media.example.test/original-card.jpg'}};
  h.overrides.me=()=>original;await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  const sessionCount=h.find('session').length;
  const cardSaved={...original,user:{...original.user,creatorCardUrl:'https://media.example.test/new-card.jpg',creatorCardKey:'creator-cards/alice/new.jpg'}};
  h.overrides.saveCreatorCard=()=>cardSaved;
  h.bridge.handle({type:'creator.card.save',data:{photo:'data:image/png;base64,AAAA',requestId:71}});await settle();
  assert.equal(h.count('saveCreatorCard'),1);assert.equal(h.count('saveCoverPhoto'),0);
  assert.deepEqual(plain(h.find('creator.card.saved').at(-1).data),{account:cardSaved,requestId:71});
  assert.equal(h.find('creator.card.saved').at(-1).data.account.user.coverUrl,original.user.coverUrl);
  const coverSaved={...cardSaved,user:{...cardSaved.user,coverUrl:'https://media.example.test/new-cover.jpg',coverKey:'covers/alice/new.jpg'}};
  h.overrides.saveCoverPhoto=()=>coverSaved;
  h.bridge.handle({type:'profile.cover.save',data:{photo:'data:image/png;base64,BBBB',requestId:72}});await settle();
  assert.equal(h.count('saveCreatorCard'),1);assert.equal(h.count('saveCoverPhoto'),1);
  assert.deepEqual(plain(h.find('profile.cover.saved').at(-1).data),{account:coverSaved,requestId:72});
  assert.equal(h.find('profile.cover.saved').at(-1).data.account.user.creatorCardUrl,cardSaved.user.creatorCardUrl);
  assert.equal(h.find('session').length,sessionCount,'Image-specific saves cannot reset unrelated profile drafts');
  h.bridge.close();
});

test('creator card acknowledgements cannot replace images after the document or account changes',async()=>{
  for(const change of ['session','document'])for(const fail of [false,true]){
    const h=harness(),pending=deferred();
    h.overrides.me=()=>approvedAccount();await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({type:'session.resume',data:{}});await settle();
    h.overrides.saveCreatorCard=()=>pending.promise;
    h.bridge.handle({type:'creator.card.save',data:{photo:'data:image/png;base64,AAAA',requestId:81}});await settle();
    assert.equal(h.count('saveCreatorCard'),1);
    if(change==='session')await h.session.setSessionTokens(tokenPair('bob'));else h.bridge.documentLoading();
    if(fail)pending.reject(new h.ApiError('Retired image upload failed',503));
    else pending.resolve({...approvedAccount(),user:{...approvedAccount().user,creatorCardUrl:'https://media.example.test/retired-card.jpg'}});
    await settle();
    assert.equal(h.find('creator.card.saved').length,0,`${change}: an old image cannot replace the current card`);
    assert.equal(h.find('creator.card.error').length,0,`${change}: an old error cannot interrupt the current selection`);
    h.bridge.close();
  }
});

test('post likes and comments go through the server and report failures', async () => {
  const h = harness();
  h.overrides.me = () => ({ ...account(), requiresOnboarding: false, user: { ...account().user, serverRole: 'user' } });
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const json = value => JSON.parse(JSON.stringify(value));
  h.overrides.likePost = (id, liked) => ({ liked, likes: 5 });
  h.bridge.handle({ type: 'post.like', data: { id: 'post-1', liked: true, requestId: 3 } }); await settle();
  assert.deepEqual(json(h.find('post.liked').at(-1).data), { id: 'post-1', liked: true, likes: 5, requestId: 3 });
  h.overrides.likePost = () => { throw new h.ApiError('Your like could not be confirmed. Try again.', 502); };
  h.bridge.handle({ type: 'post.like', data: { id: 'post-1', liked: false, requestId: 4 } }); await settle();
  assert.deepEqual(json(h.find('post.like.error').at(-1).data), { id: 'post-1', liked: false, message: 'Your like could not be confirmed. Try again.', requestId: 4 });
  h.overrides.postComments = (id, page) => ({ id, comments: [], total: 0, page, limit: 20 });
  h.bridge.handle({ type: 'post.comments.load', data: { id: 'post-1', page: 2, requestId: 5 } }); await settle();
  assert.deepEqual(json(h.find('data.postComments').at(-1).data), { id: 'post-1', comments: [], total: 0, page: 2, limit: 20, requestId: 5 });
  h.overrides.addPostComment = (id, text) => ({ id: 'comment-1', text, user: { id: 'alice', name: 'alice', avatarUrl: '' } });
  h.bridge.handle({ type: 'post.comment.add', data: { id: 'post-1', text: 'Nice', requestId: 6 } }); await settle();
  assert.equal(h.find('post.comment.saved').at(-1).data.comment.text, 'Nice');
  h.bridge.handle({ type: 'post.comment.add', data: { id: 'post-1', text: '   ', requestId: 7 } }); await settle();
  assert.equal(h.count('addPostComment'), 1, 'Blank comments never reach the server');
  h.bridge.handle({ type: 'post.comment.delete', data: { id: 'post-1', commentId: 'comment-1', requestId: 8 } }); await settle();
  assert.deepEqual(json(h.find('post.comment.deleted').at(-1).data), { id: 'post-1', commentId: 'comment-1', requestId: 8 });
  h.bridge.close();
});

test('profile invalidations refresh the authenticated owner and ignore earlier identity reads', async () => {
  const h=harness();
  await h.session.setSessionTokens(tokenPair());
  h.overrides.me=()=>({...account(),requiresOnboarding:false});
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  const old=deferred(),latest=deferred();let reads=0;
  h.overrides.me=()=>++reads===1?old.promise:latest.promise;
  h.live[0].onEvent({type:'profile.updated',data:{user:{id:'forged',name:'Untrusted socket name'}}});
  h.live[0].onEvent({type:'profile.updated',data:{}});
  const updated={...account(),user:{...account().user,name:'Saved remotely',country:'India',gender:'undisclosed'},requiresOnboarding:false};
  latest.resolve(updated);await settle();
  assert.equal(h.find('profile.account').at(-1).data.user.name,'Saved remotely');
  assert.equal(h.find('profile.account').at(-1).data.user.country,'India');
  const delivered=h.find('profile.account').length;
  old.resolve(account());await settle();
  assert.equal(h.find('profile.account').length,delivered,'An earlier identity read cannot undo a later profile update');
  h.bridge.close();
});

test('a local profile save invalidates earlier background identity reads',async()=>{
  const h=harness();await h.session.setSessionTokens(tokenPair());
  h.overrides.me=()=>({...account(),requiresOnboarding:false});
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  const old=deferred(),save=deferred();
  h.overrides.me=()=>old.promise;h.overrides.saveProfile=()=>save.promise;
  h.live[0].onEvent({type:'profile.updated',data:{}});
  const before=h.find('profile.account').length;
  h.bridge.handle({type:'profile.save',data:{name:'Latest saved name',country:'India',requestId:901}});
  save.resolve({...account(),user:{...account().user,name:'Latest saved name',country:'India'}});await settle();
  assert.equal(h.find('profile.saved').at(-1).data.account.user.name,'Latest saved name');
  old.resolve(account());await settle();
  assert.equal(h.find('profile.account').length,before,'A pre-save account read cannot repaint previous personal details');
  h.bridge.close();
});

test('a profile save from a retired WebView cannot complete a new editor with a reused request ID',async()=>{
  const h=harness(),save=deferred();h.overrides.saveProfile=()=>save.promise;
  h.bridge.handle({type:'profile.save',data:{name:'Older edit',requestId:1}});
  h.bridge.documentLoading();
  save.resolve({...account(),user:{...account().user,name:'Older edit'}});await settle();
  assert.equal(h.find('profile.saved').length,0);
  assert.equal(h.find('profile.error').length,0);
  h.bridge.close();
});

test('profile invalidations received during a settings write are replayed after it settles',async()=>{
  const h=harness();await h.session.setSessionTokens(tokenPair());
  h.overrides.me=()=>({...account(),requiresOnboarding:false});
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  const save=deferred();h.overrides.saveProfileSettings=()=>save.promise;
  const initialReads=h.count('me');
  h.bridge.handle({type:'profile.settings.save',data:{languages:['English'],requestId:903}});
  const remote={...account(),user:{...account().user,avatarUrl:'https://media.example.test/new-avatar.jpg',country:'India'},requiresOnboarding:false};
  h.overrides.me=()=>remote;
  h.live[0].onEvent({type:'profile.updated',data:{}});await settle();
  assert.equal(h.count('me'),initialReads,'Identity refresh waits for pending owner writes');
  save.resolve(profileSettings());await settle();
  assert.equal(h.count('me'),initialReads+1,'An invalidation is not lost behind an owner write');
  assert.equal(h.find('profile.account').at(-1).data.user.avatarUrl,remote.user.avatarUrl);
  h.bridge.close();
});

test('retired document settings writes and identity reads cannot update a replacement screen',async()=>{
  const h=harness(),save=deferred();h.overrides.saveProfileSettings=()=>save.promise;
  h.bridge.handle({type:'profile.settings.save',data:{city:'Older choice',requestId:1}});
  h.bridge.documentLoading();save.resolve(profileSettings());await settle();
  assert.equal(h.find('profile.settings.saved').length,0);
  assert.equal(h.find('data.profileSettings').length,0);
  await h.session.setSessionTokens(tokenPair());h.overrides.me=()=>({...account(),requiresOnboarding:false});
  h.bridge.handle({type:'session.resume',data:{}});await settle();
  const read=deferred();h.overrides.me=()=>read.promise;
  const before=h.find('profile.account').length;
  h.live[0].onEvent({type:'profile.updated',data:{}});
  h.bridge.documentLoading();read.resolve(account());await settle();
  assert.equal(h.find('profile.account').length,before);
  h.bridge.close();
});

test('Home feeds, the leaderboard and Refer a Friend pass the message check and reach the server', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  // The feeds and the country filter the Home header sends.
  for (const mode of ['following', 'popular', 'foryou', 'new']) assert.ok(parse({ type: 'home.reload', data: { page: 1, mode } }), mode);
  assert.ok(parse({ type: 'home.reload', data: { page: 1, mode: 'new', country: 'India' } }));
  for (const data of [{ mode: 'trending' }, { country: '' }, { country: 'x'.repeat(101) }, { country: 7 }]) assert.equal(parse({ type: 'home.reload', data }), null);
  for (const period of ['daily', 'weekly', 'monthly']) assert.ok(parse({ type: 'leaderboard.load', data: { period } }));
  for (const page of [1, 2, 1000]) assert.ok(parse({ type: 'leaderboard.load', data: { period: 'weekly', page } }));
  for (const data of [{}, { period: 'all' }, { period: ['monthly'] }, { period: 'daily', extra: true },
    ...[0, 1.5, '2', 1001].map(page => ({ period: 'daily', page }))]) assert.equal(parse({ type: 'leaderboard.load', data }), null);
  for (const type of ['referral.load', 'referral.share']) { assert.ok(parse({ type, data: {} })); assert.equal(parse({ type, data: { code: 'AB2CD3' } }), null); }
  assert.ok(parse({ type: 'referral.apply', data: { code: 'ab2-cd3', requestId: 4 } }));
  for (const data of [{ code: 'AB2CD3' }, { code: ' ', requestId: 1 }, { code: 'x'.repeat(21), requestId: 1 }, { code: 'AB2CD3', requestId: 1, extra: true }])
    assert.equal(parse({ type: 'referral.apply', data }), null);

  const leaderboard = (period, page) => ({ period, page, items: [], total: 0, sampleItems: [], sampleTotal: 0 });
  const slowPage = deferred();
  h.overrides.leaderboard = (period, page) => page === 2 ? slowPage.promise : leaderboard(period, page);
  h.bridge.handle({ type: 'leaderboard.load', data: { period: 'monthly' } }); await settle();
  assert.deepEqual(plain(h.find('data.leaderboard').at(-1).data), leaderboard('monthly', 1));
  h.bridge.handle({ type: 'leaderboard.load', data: { period: 'monthly', page: 2 } }); await settle();
  assert.deepEqual(plain(h.find('data.loading').at(-1).data), { resource: 'leaderboard', loading: true, period: 'monthly', page: 2 });
  h.bridge.handle({ type: 'leaderboard.load', data: { period: 'weekly' } }); await settle();
  slowPage.resolve(leaderboard('monthly', 2)); await settle();
  assert.deepEqual(plain(h.find('data.leaderboard').map(message => message.data)), [leaderboard('monthly', 1), leaderboard('weekly', 1)]);
  assert.deepEqual(plain(h.find('data.loading').at(-1).data), { resource: 'leaderboard', loading: false, period: 'weekly', page: 1 });
  h.overrides.leaderboard = () => { throw new h.ApiError('Leaderboard temporarily unavailable.', 503); };
  h.bridge.handle({ type: 'leaderboard.load', data: { period: 'weekly', page: 2 } }); await settle();
  assert.deepEqual(plain(h.find('data.loading').at(-1).data), {
    resource: 'leaderboard', loading: false, period: 'weekly', page: 2, error: 'Leaderboard temporarily unavailable.',
  });
  assert.equal(h.find('operation.error').filter(message => message.data.action === 'leaderboard.load').length, 0);

  const summary = { code: 'AB2CD3', shareUrl: 'https://binzolive.com/?ref=AB2CD3', rewardCoins: 1000, friendBonusCoins: 100, applyDays: 7, friendsJoined: 0, friendsRewarded: 0, coinsEarned: 0, appliedCode: null, canApplyCode: true };
  h.overrides.referral = () => summary;
  h.overrides.applyReferral = code => ({ ...summary, appliedCode: code, canApplyCode: false });
  h.bridge.handle({ type: 'referral.load', data: {} }); await settle();
  assert.deepEqual(plain(h.find('data.referral').at(-1).data), summary);
  const wallets = h.count('wallet');
  h.bridge.handle({ type: 'referral.apply', data: { code: 'XY7ZK9', requestId: 3 } }); await settle();
  assert.deepEqual(plain(h.find('referral.applied').at(-1).data), { ...summary, appliedCode: 'XY7ZK9', canApplyCode: false, requestId: 3 });
  assert.equal(h.count('wallet'), wallets + 1, 'The friend bonus refreshes the balance');
  h.overrides.applyReferral = () => { throw new h.ApiError("You have already used a friend's code.", 409); };
  h.bridge.handle({ type: 'referral.apply', data: { code: 'XY7ZK9', requestId: 5 } }); await settle();
  assert.deepEqual(plain(h.find('referral.error').at(-1).data), { message: "You have already used a friend's code.", requestId: 5, status: 409 }, 'A refused code is answered beside the field, not as a toast');
  assert.equal(h.find('operation.error').filter(item => item.data.action === 'referral.apply').length, 0);
  h.bridge.handle({ type: 'referral.share', data: {} }); await settle();
  assert.equal(h.shares.length, 1);
  assert.equal(h.shares[0].message, 'Join me on BinzoLive! Use my code AB2CD3 when you sign up and get 100 free coins. https://binzolive.com/?ref=AB2CD3');
  h.bridge.close();
});

test('profile sharing passes native validation and opens the phone share sheet', async () => {
  const h = harness(), parse = message => h.webMessages.parseWebMessage(JSON.stringify(message));
  const message = { type: 'profile.share', data: { id: '507f1f77bcf86cd799439011', name: 'Kashvi' } };
  assert.ok(parse(message), 'A real profile share request passes the WebView boundary');
  for (const data of [
    { id: '', name: 'Kashvi' },
    { id: '   ', name: 'Kashvi' },
    { id: 'x'.repeat(129), name: 'Kashvi' },
    { id: message.data.id, name: 'x'.repeat(101) },
    { id: message.data.id, name: 'Kashvi', extra: true },
  ]) assert.equal(parse({ type: 'profile.share', data }), null, 'Malformed profile share data is rejected');
  h.bridge.handle(message); await settle();
  assert.equal(h.shares.length, 1);
  assert.deepEqual(plain(h.shares[0]), { title: 'BinzoLive', message: 'Find Kashvi on BinzoLive. Profile ID: 507f1f77bcf86cd799439011' });
  h.bridge.close();
});

test('call targets reach only the call on screen and target messages need that active call', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  const targets = { callId: 'target-call', gift: null, giftCount: 10, giftProgress: 2, goalCoins: 1000000, earnedCoins: 300 };
  h.live[0].onEvent({ type: 'call.targets', data: targets });
  assert.equal(h.find('call.targets').length, 0, 'Targets before the call connects are dropped');
  h.bridge.handle({ type: 'call.targets.load', data: { callId: 'target-call' } }); await settle();
  assert.equal(h.count('callTargets'), 0, 'No target read without an active call');
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'target-call', initiator: true } });
  h.live[0].onEvent({ type: 'call.targets', data: targets });
  h.live[0].onEvent({ type: 'call.targets', data: { ...targets, callId: 'old-call' } });
  assert.deepEqual(h.find('call.targets').map(post => post.data.callId), ['target-call'], 'Only the active call hears its targets');
  h.overrides.callTargets = () => ({ ...targets, earnedCoins: 900 });
  h.bridge.handle({ type: 'call.targets.load', data: { callId: 'target-call' } }); await settle();
  assert.equal(h.find('call.targets').at(-1).data.earnedCoins, 900, 'A member reopening the call reads the latest targets');
  const input = { giftId: '507f1f77bcf86cd799439031', giftCount: 10, giftProgress: 2, goalCoins: 1000000, earnedCoins: 300 };
  h.overrides.setCallTargets = () => { throw new h.ApiError('Only the host shares call targets', 403); };
  const before = h.posts.length;
  h.bridge.handle({ type: 'call.targets.set', data: { callId: 'target-call', ...input } }); await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls.find(call => call.name === 'setCallTargets').args)), ['target-call', input]);
  assert.equal(h.find('call.targets.error').at(-1).data.action, 'set');
  assert.equal(h.find('call.targets.error').at(-1).data.retryable, false, 'A permission refusal releases the request without retrying');
  assert.equal(h.posts.length, before + 1, 'Target errors do not disturb the running call');
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'call.targets.set', data: { callId: 'target-call', ...input, giftCount: 0 } })), null);
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'call.targets.set', data: { callId: 'target-call', ...input, extra: 1 } })), null);
  assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'call.targets.load', data: { callId: 'target-call', extra: 1 } })), null);
  h.bridge.close();
});

test('call targets return committed host saves, empty reads, and retryable failures', async () => {
  const h = harness(); await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'target-call', initiator: true } });
  const targets = { callId:'target-call',gift:null,giftCount:10,giftProgress:3,goalCoins:10000,earnedCoins:297,progressSource:'receipts',revision:6 };
  h.overrides.setCallTargets=()=>targets;
  h.bridge.handle({type:'call.targets.set',data:{callId:'target-call',giftId:null,giftCount:10,giftProgress:0,goalCoins:10000,earnedCoins:0}});await settle();
  assert.equal(h.find('call.targets').at(-1).data.revision,6,'HTTP save confirms the authoritative counter even if socket delivery was missed');
  assert.deepEqual(plain(h.find('call.targets.result').at(-1).data),{callId:'target-call',action:'set',targets});
  h.overrides.callTargets=()=>null;
  h.bridge.handle({type:'call.targets.load',data:{callId:'target-call'}});await settle();
  assert.deepEqual(plain(h.find('call.targets.result').at(-1).data),{callId:'target-call',action:'load',targets:null},'No saved target still completes the read');
  h.overrides.callTargets=()=>{throw new h.ApiError('Try again',503)};
  h.bridge.handle({type:'call.targets.load',data:{callId:'target-call'}});await settle();
  assert.equal(h.find('call.targets.error').at(-1).data.retryable,true);
  assert.equal(h.find('call.ended').length,0);h.bridge.close();
});

test('call targets retire HTTP results on document, session, or active-call changes', async () => {
  for (const retirement of ['document','session','call']) {
    const h=harness(),pending=deferred();await h.session.setSessionTokens(tokenPair());
    h.bridge.handle({type:'session.resume',data:{}});await settle();
    h.live[0].onEvent({type:'call.connected',data:{callId:'target-call',initiator:true}});
    h.overrides.callTargets=()=>pending.promise;
    h.bridge.handle({type:'call.targets.load',data:{callId:'target-call'}});await settle();
    if(retirement==='document')h.bridge.documentLoading();
    else if(retirement==='session'){await h.session.clearToken();await h.session.setSessionTokens(tokenPair('next'));}
    else h.live[0].onEvent({type:'call.ended',data:{callId:'target-call'}});
    pending.resolve({callId:'target-call',gift:null,giftCount:10,giftProgress:1,goalCoins:10000,earnedCoins:99,progressSource:'receipts',revision:1});await settle();
    assert.equal(h.find('call.targets').length+h.find('call.targets.result').length+h.find('call.targets.error').length,0,retirement);h.bridge.close();
  }
});


test('reward restart requires fresh approved host authority and an explicit reviewed bonus proof',async()=>{
 const h=harness();await h.session.setSessionTokens(tokenPair());
 const valid=rewardRestartMessage();
 for(const patch of [{confirmed:false},{expectedPendingDiamonds:-1},{expectedPendingDiamonds:0.5},{periodId:'bad'},{requestId:0},{coins:99}])assert.equal(h.webMessages.parseWebMessage(JSON.stringify({...valid,data:{...valid.data,...patch}})),null);
 h.overrides.me=()=>account();h.bridge.handle(valid);await settle();assert.equal(h.count('restartHostReward'),0);assert.equal(h.find('host.reward.error').at(-1).data.status,403);
 h.overrides.me=()=>approvedAccount();const pending=deferred();h.overrides.restartHostReward=()=>pending.promise;
 h.bridge.handle(rewardRestartMessage(2));h.bridge.handle(rewardRestartMessage(2));await settle();assert.equal(h.count('restartHostReward'),1);
 assert.deepEqual(plain(h.calls.find(row=>row.name==='restartHostReward').args),[valid.data.periodId,valid.data.idempotencyKey,80]);
 const receipt={periodId:valid.data.periodId,idempotencyKey:valid.data.idempotencyKey,restartId:'507f1f77bcf86cd799439088',nextPeriodStart:'2026-11-15T18:30:00.000Z',cancelledPendingDiamonds:80};
 pending.resolve(receipt);await settle();assert.equal(h.find('host.reward.restarted').at(-1).data.requestId,2);assert.deepEqual(plain(h.find('host.reward.restarted').at(-1).data.receipt),receipt);assert.ok(h.count('wallet')>0);h.bridge.close();
});

test('reward restart completion cannot cross a replaced document or account',async()=>{
 for(const retirement of ['document','account']){
  const h=harness(),pending=deferred();await h.session.setSessionTokens(tokenPair());h.overrides.me=()=>approvedAccount();h.overrides.restartHostReward=()=>pending.promise;
  h.bridge.handle(rewardRestartMessage());await settle();assert.equal(h.count('restartHostReward'),1);
  if(retirement==='document')h.bridge.documentLoading();else{await h.session.clearToken();await h.session.setSessionTokens(tokenPair('bob'))}
  pending.resolve({});await settle();assert.equal(h.find('host.reward.restarted').length+h.find('host.reward.error').length,0);h.bridge.close();
 }
});

test('a call answered over the lock screen keeps showing until no call remains, across call-waiting switches', async () => {
  const h = harness();
  await h.session.setSessionTokens(tokenPair());
  h.bridge.handle({ type: 'session.resume', data: {} }); await settle();
  h.overrides.startCall = () => ({ callId: 'lock-call-a' });
  h.bridge.handle({ type: 'call.start', data: { to: 'host-id', voice: false } }); await settle();
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'lock-call-a', initiator: true } }); await settle();
  assert.equal(h.find('call.connected').at(-1)?.data.callId, 'lock-call-a');
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'lock-call-a', reason: 'switch' } }); await settle();
  assert.deepEqual(h.push.released ?? [], [], 'A call-waiting switch hands the lock-screen exception to the next call');
  h.live[0].onEvent({ type: 'call.connected', data: { callId: 'lock-call-b', initiator: true } }); await settle();
  assert.equal(h.find('call.connected').at(-1)?.data.callId, 'lock-call-b');
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'lock-call-b' } }); await settle();
  assert.deepEqual(h.push.released, [null], 'The last call ending returns the lock screen');
  h.live[0].onEvent({ type: 'call.ended', data: { callId: 'lock-call-b' } }); await settle();
  assert.deepEqual(h.push.released, [null], 'A repeated ending does not release twice');
  h.bridge.close();
});


test('incoming recovery restores a missed host ring on startup and foreground without repeated Answer screens', async () => {
  const h = harness(), self = '507f1f77bcf86cd799439101';
  const call = { callId: '507f1f77bcf86cd799439102', recipientId: self, expiresAt: new Date(Date.now() + 60000).toISOString(),
    from: { id: '507f1f77bcf86cd799439103', name: 'Caller' }, voice: true, fromHost: false, rate: 20, entryFee: 0, feeHoldSeconds: 0 };
  h.overrides.me = () => approvedAccount(self); h.overrides.incomingCalls = () => [call];
  try {
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
    assert.equal(h.find('call.incoming').length, 1); assert.equal(h.find('call.incoming')[0].data.callId, call.callId);
    assert.equal(h.count('acceptCall'), 0); assert.equal(h.count('declineCall'), 0);
    for (const listener of [...h.activities]) listener('background');
    for (const listener of [...h.activities]) listener('active'); await settle();
    assert.equal(h.count('incomingCalls'), 2); assert.equal(h.find('call.incoming').length, 1);
    h.overrides.incomingCalls = () => [call, { ...call, callId: '507f1f77bcf86cd799439104' }];
    h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } }); await settle();
    assert.equal(h.find('call.incoming').length, 2, 'Reconnect recovers waiting calls too');
  } finally { h.bridge.close(); }
});

test('incoming recovery is recipient scoped and discards background, document and logout races', async () => {
  for (const retire of ['background', 'document', 'logout']) {
    const h = harness(), self = '507f1f77bcf86cd799439111', pending = deferred();
    h.overrides.me = () => approvedAccount(self); h.overrides.incomingCalls = () => pending.promise;
    try {
      await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
      if (retire === 'background') for (const listener of [...h.activities]) listener('background');
      if (retire === 'document') h.bridge.documentLoading();
      if (retire === 'logout') { h.bridge.handle({ type: 'auth.logout', data: {} }); await settle(); }
      pending.resolve([{ callId: '507f1f77bcf86cd799439112', recipientId: self, expiresAt: new Date(Date.now() + 60000).toISOString(), from: { id: 'caller', name: 'Caller' }, fromHost: false }]);
      await settle(); assert.equal(h.find('call.incoming').length, 0, retire);
    } finally { h.bridge.close(); }
  }
});

test('incoming recovery shows host-to-member calls and rejects another recipient or member caller', async () => {
  const h = harness(), self = '507f1f77bcf86cd799439121';
  const call = { callId: '507f1f77bcf86cd799439122', recipientId: self, expiresAt: new Date(Date.now() + 60000).toISOString(), from: { id: 'host', name: 'Host' }, fromHost: true };
  h.overrides.me = () => ({ ...account(self), requiresOnboarding: false });
  h.overrides.incomingCalls = () => [call, { ...call, callId: 'other-owner', recipientId: 'someone-else' }, { ...call, callId: 'member-caller', fromHost: false }];
  try {
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
    assert.deepEqual(h.find('call.incoming').map(event => event.data.callId), [call.callId]); assert.equal(h.count('acceptCall'), 0);
  } finally { h.bridge.close(); }
});


test('incoming recovery waits for reconnect host approval instead of causing the web to decline a real ring', async () => {
  const h = harness(), self = '507f1f77bcf86cd799439131', approval = deferred();
  const call = { callId: '507f1f77bcf86cd799439132', recipientId: self, expiresAt: new Date(Date.now() + 60000).toISOString(), from: { id: 'caller', name: 'Caller' }, fromHost: false };
  h.overrides.me = () => approvedAccount(self);
  try {
    await h.session.setSessionTokens(tokenPair()); h.bridge.handle({ type: 'ready', data: { demo: false } }); await settle();
    h.overrides.me = () => approval.promise; h.overrides.incomingCalls = () => [call];
    h.live[0].onEvent({ type: 'realtime.status', data: { connected: true } }); await settle();
    assert.equal(h.find('host.access').at(-1).data.checking, true); assert.equal(h.find('call.incoming').length, 0);
    approval.resolve(approvedAccount(self)); await settle();
    assert.equal(h.find('host.access').at(-1).data.approved, true);
    assert.equal(h.find('call.incoming').length, 1, 'Approval publishes before the recovered ring and triggers immediate retry');
    assert.equal(h.count('declineCall'), 0);
  } finally { h.bridge.close(); }
});


test('incoming ringing selection accepts only a call ID and cannot import unverified presentation authority', () => {
  const h = harness();
  try {
    const id = '507f1f77bcf86cd799439141';
    assert.ok(h.webMessages.parseWebMessage(JSON.stringify({ type: 'call.ringing', data: { callId: id } })));
    for (const data of [{}, { callId: 'bad' }, { callId: id, recipientId: id }, { callId: id, expiresAt: new Date().toISOString() }])
      assert.equal(h.webMessages.parseWebMessage(JSON.stringify({ type: 'call.ringing', data })), null);
  } finally { h.bridge.close(); }
});

test('peer presence watches validate bounded IDs and never accept client online authority', async () => {
  const h=harness(),id='507f1f77bcf86cd799439181';
  try {
    for(const ids of [[],[id]])assert.ok(h.webMessages.parseWebMessage(JSON.stringify({type:'presence.watch',data:{ids}})));
    for(const data of [{},{ids:'bad'},{ids:['bad']},{ids:[id],online:true},{ids:Array(51).fill(id)}]){
      assert.equal(h.webMessages.parseWebMessage(JSON.stringify({type:'presence.watch',data})),null);h.bridge.handle({type:'presence.watch',data});
    }
    h.bridge.handle({type:'presence.watch',data:{ids:[id]}});await settle();assert.equal(h.count('peerPresence'),0,'Unsigned and unready surfaces do not read presence');
  } finally {h.bridge.close()}
});
test('peer presence bridge refreshes on resume and reconnect, and retires document and logout reads', async () => {
  const h=harness(),self='507f1f77bcf86cd799439180',peer='507f1f77bcf86cd799439181';
  h.overrides.me=()=>({...account(self),requiresOnboarding:false});h.overrides.peerPresence=()=>[{id:peer,online:true}];
  try {
    await h.session.setSessionTokens(tokenPair());h.bridge.handle({type:'ready',data:{demo:false}});await settle();
    h.bridge.handle({type:'presence.watch',data:{ids:[self,peer]}});await settle();
    assert.deepEqual(plain(h.calls.find(call=>call.name==='peerPresence').args),[[peer]]);assert.equal(h.find('presence.peers').at(-1).data.items[0].online,true);
    h.activities[0]('background');const reads=h.count('peerPresence');h.live[0].onEvent({type:'realtime.status',data:{connected:true}});await settle();assert.equal(h.count('peerPresence'),reads);
    h.overrides.peerPresence=()=>[{id:peer,online:false}];h.activities[0]('active');await settle();assert.equal(h.find('presence.peers').at(-1).data.items[0].online,false);
    const pending=deferred();h.overrides.peerPresence=()=>pending.promise;h.connection.emit({connected:true,checking:false});await settle();
    const events=h.find('presence.peers').length;h.bridge.documentLoading();pending.resolve([{id:peer,online:true}]);await settle();assert.equal(h.find('presence.peers').length,events);
    h.bridge.handle({type:'ready',data:{demo:false}});await settle();
    const retired=deferred();h.overrides.peerPresence=()=>retired.promise;h.bridge.handle({type:'presence.watch',data:{ids:[peer]}});await settle();
    h.bridge.handle({type:'auth.logout',data:{}});await settle();retired.resolve([{id:peer,online:true}]);await settle();assert.equal(h.find('presence.peers').length,events);
  } finally {h.bridge.close()}
});
