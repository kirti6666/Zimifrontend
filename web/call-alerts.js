/* Calls when BinzoLive is closed. Android phones (Xiaomi, Realme/OPPO, vivo,
   Samsung, ...) can stop a background app, and then a call cannot ring until
   the app is opened. This sheet shows the phone settings that matter and opens
   each one. Native reports what Android exposes; manufacturer auto-launch has
   no status API, so it stays an "Open" step that is only remembered locally. */
window.ZimiCallAlerts = (() => {
  const KEY = 'binzolive.callAlerts.';
  const DAY = 86400000;
  const CA = { status: null, supported: false, open: false, waiting: '', unavailable: '' };
  const owner = () => (typeof S === 'object' && S.user?.id) || (DEMO ? 'preview' : '');
  function memory() { try { return JSON.parse(localStorage.getItem(KEY + owner()) || '{}') || {}; } catch { return {}; } }
  function remember(change) { try { localStorage.setItem(KEY + owner(), JSON.stringify({ ...memory(), ...change })); } catch { /* Optional convenience only. */ } }
  const opened = kind => !!memory().opened?.[kind];
  const ROWS = [
    ['notifications', () => hi('bell', 20), 'Notifications', 'Show incoming calls and messages', 'Turn on', s => s.notifications],
    ['callChannel', () => I('vol', 20), 'Call ringtone', 'Ring loudly with a pop-up banner', 'Fix', s => s.callChannel],
    ['fullScreen', () => I('lock', 20), 'Full-screen calls', 'Show the caller on your lock screen', 'Allow', s => s.fullScreen, s => s.fullScreenSetting],
    ['battery', () => I('pow', 20), 'Battery', s => s.backgroundRestricted ? 'Set battery use to Unrestricted' : 'Stop battery optimization for calls', 'Allow', s => s.battery],
    ['autostart', () => hi('bolt', 20), 'Auto-launch', 'Let BinzoLive start in the background', 'Open', null, s => s.autostart],
    ['popups', () => I('grid', 20), 'Lock screen & pop-ups', 'Allow "Show on lock screen" and pop-up windows', 'Open', null, s => s.popups],
  ];
  const rows = s => ROWS.filter(row => !row[6] || row[6](s));
  /* Unknown OEM switches count as done once the person has opened them. */
  const done = (row, s) => row[5] ? row[5](s) : opened(row[0]);
  const needsHelp = s => !!s && rows(s).some(row => !done(row, s));
  function view() {
    const s = CA.status; if (!CA.open || !s) return '';
    const items = rows(s), left = items.filter(row => !done(row, s)).length;
    return `<div class="zca-backdrop" onclick="ZimiCallAlerts.backdrop(event)"><section class="zca-sheet" role="dialog" aria-modal="true" aria-labelledby="zca-title">
      <span class="zca-grip" aria-hidden="true"></span>
      <div class="zca-hero" aria-hidden="true">${I('ph', 26)}</div>
      <h2 id="zca-title">Get calls when BinzoLive is closed</h2>
      <p class="zca-lead">${left ? 'Your phone can stop BinzoLive in the background. Turn these on once so calls ring like a normal phone call.' : 'All set. Calls can ring even when BinzoLive is closed.'}</p>
      <ul class="zca-list">${items.map(row => {
        const ok = done(row, s), copy = typeof row[3] === 'function' ? row[3](s) : row[3], unknown = !row[5];
        return `<li class="zca-row${ok ? ' is-ok' : ''}"><span class="zca-icon">${row[1]()}</span><span class="zca-copy"><b>${esc(row[2])}</b><small>${esc(copy)}</small></span>${
          ok && !unknown ? `<span class="zca-state">${I('check', 16)}On</span>`
          : `<button type="button" class="zca-fix${ok ? ' is-quiet' : ''}" aria-label="${esc(`${ok ? 'Open again' : row[4]}: ${row[2]}`)}" onclick="ZimiCallAlerts.fix('${row[0]}')">${ok ? `${I('check', 14)}Done` : esc(row[4])}</button>`}</li>`;
      }).join('')}</ul>
      ${CA.unavailable ? '<p class="zca-note" role="status">That screen could not be opened. Open Settings &gt; Apps &gt; BinzoLive.</p>' : ''}
      <button type="button" class="zca-done" onclick="ZimiCallAlerts.close()">${left ? 'Later' : 'Done'}</button>
    </section></div>`;
  }
  function paint() {
    let host = document.getElementById('zca-root');
    if (!CA.open) { host?.remove(); return; }
    if (!host) { host = document.createElement('div'); host.id = 'zca-root'; document.body.appendChild(host); }
    host.innerHTML = view();
  }
  function show() {
    const wasOpen = CA.open; CA.open = true; paint();
    if (!wasOpen) requestAnimationFrame(() => document.getElementById('zca-title')?.focus?.());
  }
  function busyElsewhere() {
    return typeof S !== 'object' || !S.loggedIn || ['ring', 'incoming', 'call', 'voice', 'hcall', 'dial', 'dialback', 'live'].includes(S.v) || !!S.bgCall ||
      !!document.querySelector('[aria-modal="true"]:not(.zca-sheet)');
  }
  /** source: 'settings' always opens; 'online' (a host going online) and 'home' respect a cooldown. */
  function prompt(source) {
    if (!owner()) return;
    if (source !== 'settings') {
      if (DEMO || busyElsewhere()) return;
      const last = Number(memory().prompted) || 0, cooldown = source === 'online' ? DAY : 7 * DAY;
      if (Date.now() - last < cooldown) return;
    }
    CA.waiting = source; CA.unavailable = '';
    if (DEMO) { receive({ supported: true, status: { notifications: true, callChannel: true, fullScreen: false, fullScreenSetting: true, battery: false, backgroundRestricted: false, autostart: true, popups: false } }); return; }
    Native.send('callAlerts.load');
  }
  function receive(data) {
    CA.supported = !!data?.supported; CA.status = data?.status || null;
    if (data?.unavailable) CA.unavailable = data.unavailable;
    const source = CA.waiting; CA.waiting = '';
    if (CA.open) { CA.status ? paint() : close(); return; }
    if (!source || !CA.supported || !CA.status) { if (source === 'settings') appNotice('These settings are available in the Android app.'); return; }
    if (source === 'settings' || (needsHelp(CA.status) && !busyElsewhere())) { if (source !== 'settings') remember({ prompted: Date.now() }); show(); }
  }
  function fix(kind) {
    if (!CA.open || !ROWS.some(row => row[0] === kind)) return;
    if (!ROWS.find(row => row[0] === kind)[5]) remember({ opened: { ...memory().opened, [kind]: Date.now() } });
    CA.unavailable = '';
    if (DEMO) { CA.status = { ...CA.status, ...(kind === 'battery' ? { battery: true } : kind === 'fullScreen' ? { fullScreen: true } : {}) }; paint(); return; }
    Native.send('callAlerts.open', { kind }); paint();
  }
  function close() { CA.open = false; CA.unavailable = ''; paint(); }
  Native.on('data.callAlerts', receive);
  for (const type of ['session.none', 'session.expired']) Native.on(type, close);
  // Once per sign-in, after Home has settled, check whether calls can ring while
  // the app is closed (at most weekly, and only when something needs fixing).
  let homeArmed = false;
  Native.on('session', () => { homeArmed = true; });
  Native.on('data.home', () => {
    if (!homeArmed) return; homeArmed = false;
    setTimeout(() => { if (S.v === 'home') prompt('home'); }, 2500);
  });
  // An incoming call always takes the screen; the sheet waits for another time.
  Native.on('call.incoming', close);
  if (DEMO && /[?&]callAlerts=1/.test(location.search)) setTimeout(() => prompt('settings'), 300);
  return {
    prompt, fix, close, isOpen: () => CA.open,
    backdrop(event) { if (event.target === event.currentTarget) close(); },
  };
})();
