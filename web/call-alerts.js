/* Calls when BinzoLive is closed or the phone is locked. Android phones
   (Xiaomi, Realme/OPPO, vivo, Samsung, ...) can stop a background app or keep
   a call screen off the lock screen, and then a call cannot ring until the app
   is opened. This sheet lists every setting a call needs and opens each one.
   Native reports what Android (and MIUI) expose; manufacturer switches without
   a status API need the person's confirmation after checking the setting.
   Everyone is asked on Home each app start; hosts are also asked when going
   online. Both roles keep a warning banner
   on the main screens until every required step is done. */
window.ZimiCallAlerts = (() => {
  const KEY = 'binzolive.callAlerts.';
  const CALL_VIEWS = new Set(['ring', 'incoming', 'call', 'voice', 'hcall', 'dial', 'dialback', 'live']);
  const CA = { status: null, supported: false, open: false, waiting: '', unavailable: '', note: '', deliveryError: false, account: null, busy: '', requestId: 0, homeShown: false, owner: '', reviewing: '', reviewed: '', readFailed: false };
  // Above the registration flow's own permission request numbers.
  let requests = 1e9, bannerKey = '';
  let homeArmed = false, homeReady = false, homeTimer;
  const owner = () => (typeof S === 'object' && S.user?.id) || (DEMO ? 'preview' : '');
  function memory() { try { return JSON.parse(localStorage.getItem(KEY + owner()) || '{}') || {}; } catch { return {}; } }
  function remember(change) { try { localStorage.setItem(KEY + owner(), JSON.stringify({ ...memory(), ...change })); } catch { /* Optional convenience only. */ } }
  const confirmed = kind => !!memory().confirmed?.[kind];
  const vivo = s => ['vivo', 'iqoo'].includes(s.manufacturer);
  const mediaBlocked = s => [s.camera, s.microphone].includes('blocked');
  const text = (value, s) => typeof value === 'function' ? value(s) : value;
  /* ok(): true/false when the phone reports the state, null when it cannot. */
  const ROWS = [
    { kind: 'notifications', icon: () => hi('bell', 20), title: 'Notifications', copy: 'Show incoming calls on your screen', action: 'Turn on', ok: s => s.notifications },
    { kind: 'account', icon: () => I('ph', 20), title: 'Call alerts in BinzoLive', copy: () => CA.account?.push && CA.account?.calls ? 'Call notifications are enabled in BinzoLive' : 'Call notifications are turned off in BinzoLive', action: 'Turn on',
      ok: () => !CA.account || CA.account.push && CA.account.calls, show: () => !!CA.account?.server },
    { kind: 'delivery', icon: () => hi('bell', 20), title: 'Call delivery',
      copy: () => CA.account?.server ? 'Connect this phone to receive incoming calls' : 'Call delivery is unavailable. Retry to check the service.', action: 'Retry',
      ok: () => CA.account?.server === true && CA.account?.registered === true, show: s => !!CA.account && s.notifications },
    { kind: 'fullScreen', icon: () => I('lock', 20), title: 'Full-screen calls', copy: 'Show the caller on your lock screen', action: 'Allow', ok: s => s.fullScreen, show: s => s.fullScreenSetting },
    { kind: 'popups', icon: () => I('grid', 20), title: 'Lock screen & pop-ups',
      copy: s => vivo(s) ? 'Allow "Display on lock screen" and background pop-ups' : 'Allow "Show on lock screen" and pop-up windows', action: 'Allow',
      ok: s => s.popupsState === 'allowed' ? true : s.popupsState === 'blocked' ? false : null, show: s => s.popups },
    { kind: 'callChannel', icon: () => I('vol', 20), title: 'Call ringtone', copy: 'Ring loudly with a pop-up banner', action: 'Fix', ok: s => s.callChannel },
    { kind: 'battery', icon: () => I('pow', 20), title: 'Battery', copy: s => s.backgroundRestricted ? 'Set battery use to Unrestricted' : 'Stop battery optimization for calls', action: 'Allow', ok: s => s.battery },
    { kind: 'autostart', icon: () => hi('bolt', 20), title: 'Auto-launch', copy: 'Let BinzoLive start in the background', action: 'Open', ok: () => null, show: s => s.autostart },
    { kind: 'media', icon: () => I('vid', 20), title: 'Camera & microphone',
      copy: s => mediaBlocked(s) ? "Allow both in BinzoLive's app permissions" : [s.camera, s.microphone].includes('unavailable') ? 'Access could not be checked. Open app permissions to allow both.' : 'Needed to answer video calls', action: s => mediaBlocked(s) || [s.camera, s.microphone].includes('unavailable') ? 'Open' : 'Allow',
      ok: s => s.camera === 'granted' && s.microphone === 'granted' },
  ];
  const visible = s => ROWS.filter(row => !row.show || row.show(s));
  const known = (row, s) => { const value = row.ok(s); return typeof value === 'boolean' ? value : null; };
  /* Opening Settings is not a grant. Unreadable OEM switches need confirmation. */
  const done = (row, s) => known(row, s) ?? confirmed(row.kind);
  const missing = s => s ? visible(s).filter(row => !done(row, s)) : [];
  function view() {
    const s = CA.status; if (!CA.open || !s) return '';
    const items = visible(s), left = items.filter(row => !done(row, s)).length;
    const lead = CA.readFailed ? 'Your call settings could not be checked. Try again to confirm the current permissions.' : left ? `Calls may not ring when BinzoLive is closed or your phone is locked. Complete ${left === 1 ? 'this last step' : `these ${left} steps`}.`
      : 'Call permissions are ready. Keep BinzoLive allowed to run in the background.';
    return `<div class="zca-backdrop" onclick="ZimiCallAlerts.backdrop(event)"><section class="zca-sheet" role="dialog" aria-modal="true" aria-labelledby="zca-title">
      <span class="zca-grip" aria-hidden="true"></span>
      <div class="zca-hero${left ? ' is-warning' : ''}" aria-hidden="true">${I('ph', 26)}</div>
      <h2 id="zca-title" tabindex="-1">${CA.readFailed ? 'Check call permissions' : left ? 'Allow these so you never miss a call' : "You're ready for calls"}</h2>
      <p class="zca-lead">${esc(lead)}</p>
      <ul class="zca-list">${items.map(row => {
        const ok = done(row, s), unknown = known(row, s) === null, busy = CA.busy === row.kind, title = text(row.title, s), action = text(row.action, s);
        return `<li class="zca-row${ok ? ' is-ok' : ''}"><span class="zca-icon">${row.icon()}</span><span class="zca-copy"><b>${esc(title)}</b><small>${esc(text(row.copy, s))}</small></span>${
          ok && !unknown ? `<span class="zca-state">${I('check', 16)}On</span>`
          : `<span class="zca-actions"><button type="button" class="zca-fix${ok ? ' is-quiet' : ''}"${busy ? ' disabled aria-busy="true"' : ''} aria-label="${esc(`${ok ? 'Open again' : action}: ${title}`)}" onclick="ZimiCallAlerts.fix('${row.kind}')">${busy ? '…' : ok ? 'Open again' : esc(action)}</button>${unknown && ok ? '<small>Confirmed by you</small>' : unknown && CA.reviewed === row.kind ? `<button type="button" class="zca-confirm" onclick="ZimiCallAlerts.confirm('${row.kind}')" aria-label="I enabled ${esc(title)}">I enabled it</button>` : ''}</span>`}</li>`;
      }).join('')}</ul>
      ${items.some(row => known(row, s) === null) ? '<p class="zca-note">Android cannot check every manufacturer setting. After enabling it in Settings, tap “I enabled it” here.</p>' : ''}
      ${CA.readFailed ? '<button type="button" class="zca-done" onclick="ZimiCallAlerts.refresh()">Try again</button>' : ''}
      ${CA.unavailable ? '<p class="zca-note" role="status">That screen could not be opened. Open Settings &gt; Apps &gt; BinzoLive.</p>' : ''}
      ${CA.note ? `<p class="zca-note is-error" role="alert">${esc(CA.note)}</p>` : ''}
      <button type="button" class="zca-done" onclick="ZimiCallAlerts.close()">${left ? 'Later' : 'Done'}</button>
    </section></div>`;
  }
  function paint() {
    let root = document.getElementById('zca-root');
    if (!CA.open) { root?.remove(); return; }
    if (!root) { root = document.createElement('div'); root.id = 'zca-root'; document.body.appendChild(root); }
    root.innerHTML = view();
  }
  /* Everyone's standing warning: under the header of the main screens, never
     over a call, and gone as soon as every step is done. */
  function paintBanner() {
    const scroller = document.getElementById('scroll-root'); if (!scroller) return;
    let banner = document.getElementById('zca-banner');
    const eligible = CA.supported && typeof S === 'object' && S.loggedIn && S.v !== 'login' && !CALL_VIEWS.has(S.v) && !S.bgCall;
    const steps = eligible ? missing(CA.status) : [];
    if (!eligible || !steps.length && !CA.readFailed) { banner?.remove(); bannerKey = ''; return; }
    if (!banner) {
      banner = document.createElement('aside'); banner.id = 'zca-banner'; banner.className = 'zca-banner'; banner.setAttribute('aria-labelledby', 'zca-banner-title');
      scroller.before(banner); bannerKey = '';
    }
    const left = steps.length, ringing = steps.some(row => row.kind !== 'media'), deliveryOnly = left === 1 && steps[0].kind === 'delivery';
    const key = `${left}:${ringing}:${CA.readFailed}:${deliveryOnly}:${CA.account?.server}`;
    if (key === bannerKey) return;
    bannerKey = key;
    const detail = CA.readFailed ? 'Call permissions could not be checked. Tap Fix now to try again.' : deliveryOnly ? (CA.account?.server ? 'This phone is not connected to call delivery. Tap Fix now to retry.' : 'Call delivery is unavailable. Tap Fix now to check the service.') : ringing ? `${left === 1 ? '1 setting needs' : `${left} settings need`} attention. Calls may not ring on your lock screen or in the background.`
      : 'Allow your camera and microphone to answer video calls.';
    banner.innerHTML = `<span class="zca-banner-icon" aria-hidden="true">${I('ph', 20)}</span><div><strong id="zca-banner-title">You may miss calls</strong><p>${esc(detail)}</p></div><button type="button" class="zca-banner-fix" aria-label="Fix call settings" onclick="ZimiCallAlerts.prompt('banner')">Fix now</button>`;
  }
  function paintAll() { if (CA.open) paint(); paintBanner(); }
  function show() {
    CA.homeShown = true; homeArmed = false; clearTimeout(homeTimer); homeTimer = undefined;
    const wasOpen = CA.open; CA.open = true; paint();
    if (!wasOpen) requestAnimationFrame(() => document.getElementById('zca-title')?.focus?.());
  }
  function busyElsewhere() {
    return typeof S !== 'object' || !S.loggedIn || CALL_VIEWS.has(S.v) || !!S.bgCall ||
      !!document.querySelector('[aria-modal="true"]:not(.zca-sheet)');
  }
  const manual = source => source === 'settings' || source === 'banner';
  /** Whether an automatic prompt may open the sheet now. */
  function due(source) {
    if (source === 'online') return true;
    if (source === 'home') return !CA.homeShown;
    return false;
  }
  function refresh() { if (owner() && !DEMO) Native.send('callAlerts.load'); }
  /** source: 'settings'/'banner' always open; 'online' (a host going online) and 'home' only when something is missing. */
  function prompt(source) {
    if (!owner()) return;
    if (!manual(source) && (DEMO || busyElsewhere() || !due(source))) { refresh(); return; }
    CA.waiting = source; CA.unavailable = ''; CA.note = '';
    if (DEMO) {
      receive({ supported: true, status: CA.status || { notifications: true, callChannel: true, fullScreen: false, fullScreenSetting: true, battery: false, backgroundRestricted: false,
        autostart: true, popups: true, popupsState: 'blocked', camera: 'granted', microphone: 'denied', manufacturer: 'xiaomi', sdk: 34 } });
      return;
    }
    Native.send('callAlerts.load');
  }
  function receive(data) {
    CA.supported = !!data?.supported; CA.readFailed = CA.supported && !data?.status;
    if (data?.status) CA.status = data.status;
    else if (!CA.supported) CA.status = null;
    if (data?.unavailable) CA.unavailable = data.unavailable;
    if (CA.reviewing && data?.status) {
      CA.reviewed = data?.unavailable === CA.reviewing ? '' : CA.reviewing;
      CA.reviewing = '';
    }
    const source = CA.waiting; CA.waiting = '';
    paintBanner();
    if (CA.open) { CA.status ? paint() : close(); return; }
    if (!source) return;
    if (!CA.supported || !CA.status) { if (manual(source)) appNotice(CA.readFailed ? 'Call permissions could not be checked. Try again.' : 'These settings are available in the Android app.'); return; }
    if (manual(source) || missing(CA.status).length && !busyElsewhere() && due(source)) {
      if (source === 'home') CA.homeShown = true;
      show();
    }
  }
  function settings(data) {
    const preferences = data?.preferences; if (!preferences || typeof preferences !== 'object') return;
    CA.account = { server: data.capabilities?.pushNotifications === true, push: preferences.pushNotifications !== false, calls: preferences.notificationPreferences?.calls !== false,
      registered: typeof data.capabilities?.nativePushRegistered === 'boolean' ? data.capabilities.nativePushRegistered : undefined };
    if (CA.busy === 'delivery') {
      CA.busy = '';
      CA.deliveryError = !CA.account.server || !CA.account.registered;
      if (!CA.account.server) CA.note = 'Call delivery is unavailable. Please try again later.';
      else if (!CA.account.registered) CA.note = 'Call delivery is not connected yet. Check your internet connection and try again.';
    }
    if (CA.deliveryError && CA.account.server && CA.account.registered) { CA.deliveryError = false; CA.note = ''; }
    paintAll();
  }
  /* A request whose answer never comes (a retired document or session) must not
     leave its button waiting forever. */
  function begin(kind) {
    const requestId = CA.requestId = ++requests; CA.busy = kind;
    setTimeout(() => { if (CA.requestId === requestId && CA.busy === kind) { CA.busy = ''; paintAll(); } }, 60000);
  }
  /* The account's own call switch, saved like Notification preferences does. */
  function turnOnCalls() {
    begin('account');
    if (DEMO) { CA.account = { ...CA.account, push: true, calls: true }; CA.busy = ''; paintAll(); return; }
    Native.send('profile.settings.save', { pushNotifications: true, notificationPreferences: { calls: true }, requestId: CA.requestId }); paint();
  }
  /* Camera and microphone use the shared permission flow: the phone's dialog,
     or the app's permission page once Android stopped asking. */
  function allowPermissions(kind) {
    // A granted runtime permission can coexist with disabled app alerts on
    // some ROMs. Re-requesting that grant would do nothing: open Settings.
    const blocked = kind === 'notifications' ? ['blocked', 'unavailable', 'granted'].includes(CA.status.notificationPermission) : mediaBlocked(CA.status) || [CA.status.camera, CA.status.microphone].includes('unavailable'); begin(kind);
    if (DEMO) { CA.status = { ...CA.status, camera: 'granted', microphone: 'granted', notifications: true, notificationPermission: 'granted' }; CA.busy = ''; paintAll(); return; }
    Native.send(blocked ? 'permissions.settings' : 'permissions.request', { requestId: CA.requestId }); paint();
  }
  function fix(kind) {
    const row = ROWS.find(item => item.kind === kind);
    if (!CA.open || !CA.status || !row || CA.busy) return;
    CA.unavailable = ''; CA.note = ''; CA.deliveryError = false;
    if (kind === 'account') return turnOnCalls();
    if (kind === 'media' || kind === 'notifications') return allowPermissions(kind);
    if (kind === 'delivery') { begin('delivery'); Native.send('push.enable'); paint(); return; }
    if (known(row, CA.status) === null) {
      // The person can revoke the switch after choosing Open again. Retire
      // their old confirmation until they check and confirm the new value.
      remember({ confirmed: { ...memory().confirmed, [kind]: null } });
      CA.reviewing = kind; CA.reviewed = '';
    }
    if (DEMO) {
      CA.status = { ...CA.status, ...(kind === 'battery' ? { battery: true } : kind === 'fullScreen' ? { fullScreen: true } : kind === 'popups' ? { popupsState: 'allowed' } : {}) };
      if (CA.reviewing) { CA.reviewed = CA.reviewing; CA.reviewing = ''; }
      paintAll(); return;
    }
    Native.send('callAlerts.open', { kind }); paintAll();
  }
  function confirm(kind) {
    const row = ROWS.find(item => item.kind === kind);
    if (!CA.open || CA.reviewed !== kind || !CA.status || CA.readFailed || !row || known(row, CA.status) !== null) return;
    remember({ confirmed: { ...memory().confirmed, [kind]: Date.now() } }); CA.reviewed = ''; paintAll();
  }
  function finish(requestId, kind) {
    if (requestId !== CA.requestId || CA.busy !== kind) return false;
    CA.busy = ''; return true;
  }
  function close() {
    if (['media', 'notifications'].includes(CA.busy)) { if (!DEMO) Native.send('permissions.cancel', { requestId: CA.requestId }); CA.busy = ''; }
    CA.open = false; CA.waiting = ''; CA.unavailable = ''; CA.note = ''; CA.deliveryError = false; paint();
  }
  function reset() {
    clearTimeout(homeTimer); homeTimer = undefined; homeArmed = false; homeReady = false;
    Object.assign(CA, { status: null, supported: false, waiting: '', account: null, busy: '', homeShown: false, owner: '', reviewing: '', reviewed: '', readFailed: false });
    close(); paintBanner();
  }
  Native.on('data.callAlerts', receive);
  Native.on('data.profileSettings', settings);
  Native.on('profile.settings.saved', data => { if (finish(data?.requestId, 'account')) { if (data.settings) settings(data.settings); else paintAll(); } });
  Native.on('profile.settings.error', data => { if (finish(data?.requestId, 'account')) { CA.note = data.message || 'Call alerts could not be turned on. Try again.'; paintAll(); } });
  Native.on('permissions.status', data => {
    if (!['media', 'notifications'].includes(CA.busy) || !finish(data?.requestId, CA.busy)) return;
    const p = data.permissions;
    if (CA.status && p) CA.status = { ...CA.status, camera: p.camera, microphone: p.microphone, notificationPermission: p.notifications, notifications: p.notifications === 'granted' };
    paintAll(); refresh();
  });
  Native.on('permissions.error', data => { if (['media', 'notifications'].includes(CA.busy) && finish(data?.requestId, CA.busy)) { CA.note = data.message || 'Device access could not be checked.'; paintAll(); } });
  for (const type of ['session.none', 'session.expired']) Native.on(type, reset);
  // Every sign-in reads the phone immediately. The checklist opens once Home
  // settles, while the warning remains for both roles after dismissal.
  function activate(data) {
    const id = data?.user?.id || '';
    // The auth/onboarding handlers run first. Ignore an account result they
    // rejected rather than arming warnings for a stale sign-in.
    if (!id || id !== S.user?.id) return;
    if (id !== CA.owner) { reset(); CA.owner = id; }
    homeArmed = !CA.homeShown; if (!data?.requiresOnboarding) refresh();
    scheduleHome();
  }
  function scheduleHome() {
    if (DEMO || homeTimer || !homeArmed || !homeReady || S.v !== 'home' || busyElsewhere()) return;
    homeTimer = setTimeout(() => {
      homeTimer = undefined;
      if (!homeArmed || S.v !== 'home' || busyElsewhere()) return;
      homeArmed = false; prompt('home');
    }, 2500);
  }
  for (const type of ['session', 'auth.ok']) Native.on(type, activate);
  Native.on('profile.saved', data => { if (data?.onboarding && data.account) activate(data.account); });
  // Home can load while the registration permission intro is still visible.
  // Keep the pending checklist until that flow renders the authenticated Home.
  Native.on('data.home', () => { homeReady = true; scheduleHome(); });
  // An incoming call always takes the screen; the sheet waits for another time.
  Native.on('call.incoming', close);
  if (DEMO && /[?&]callAlerts=1/.test(location.search)) setTimeout(() => prompt('settings'), 300);
  return {
    prompt, fix, confirm, close, refresh, isOpen: () => CA.open, afterRender() { if (CA.open && busyElsewhere()) close(); paintBanner(); scheduleHome(); },
    backdrop(event) { if (event.target === event.currentTarget) close(); },
  };
})();
