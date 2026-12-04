/* The member's call screen shows the host's gift and mission targets in place of the call
   rate, so gifts visibly help the host. Hosts share their targets whenever they change.
   Target Coin totals measure member gift spending, never the host's earnings.
   Staff set when the low-balance Recharge pop-up appears; the server sends the threshold. */
const CallTargets = { data: null, callId: '', loading: '', reload: false, sent: '', inFlight: null, dirty: false, shareTimer: 0, loadTimer: 0, retryTimer: 0, loadRetries: 0, setRetries: 0, giftReads: new Set(), recharge: null, shownAt: 0 };
const CT_PREVIEW_RECHARGE = { enabled: true, thresholdCoins: 500, lastRechargeCoins: 0, delaySeconds: 10, repeatSeconds: 180 };

function ctMemberCall() { return ['call', 'voice'].includes(S.v) && (!!S.callId || DEMO); }
function ctActiveCall() {
  const parked = S.bgCall, view = parked?.view || S.v;
  if (parked?.ringing || !['hcall', 'call', 'voice'].includes(view) || S.answering || S.connecting) return null;
  const host = view === 'hcall', caller = parked?.caller || S.caller;
  const callId = parked?.callId || S.callId || (host ? caller?.callId : '');
  return callId ? { callId, host, peerId: host ? caller?.id : parked?.h || S.h } : null;
}
function ctSyncCall() {
  const call = ctActiveCall(); if (!call) return null;
  if (CallTargets.callId !== call.callId) {
    clearTimeout(CallTargets.shareTimer); clearTimeout(CallTargets.loadTimer); clearTimeout(CallTargets.retryTimer);
    Object.assign(CallTargets, { callId: call.callId, data: null, loading: '', reload: false, sent: '', inFlight: null, loadRetries: 0, setRetries: 0, giftReads: new Set() });
    if (call.host) hsEnsureCallProgress(call.callId);
  }
  return call;
}
function ctHostPayload(callId) {
  const gift = hsTargetGift();
  return { callId, giftId: /^[a-f\d]{24}$/i.test(gift?.id || '') ? gift.id : null, giftCount: HostStudio.giftCount,
    giftProgress: Math.min(1000000, hsGiftProgress(gift)), goalCoins: HostStudio.goal, earnedCoins: Math.max(0, Math.floor(HostStudio.receivedCoins)) };
}
function ctShareKey(targets) {
  const { giftProgress, earnedCoins, ...configuration } = targets;
  return JSON.stringify(CallTargets.data?.progressSource === 'receipts' ? configuration : targets);
}
function ctConfigurationMatches(data, targets) {
  return data.giftCount === targets.giftCount && data.goalCoins === targets.goalCoins &&
    ((data.gift?.id || null) === targets.giftId || !!data.gift?.name && data.gift.name === hsTargetGift()?.name);
}
function ctTargetChanged() { CallTargets.dirty = true; CallTargets.setRetries = 0; ctShareTargets(); }
function ctLoadTargets(followup = false) {
  const call = ctSyncCall();
  if (DEMO || !call) return;
  if (CallTargets.loading === call.callId) { if (followup) CallTargets.reload = true; return; }
  CallTargets.loading = call.callId; Native.send('call.targets.load', { callId: call.callId });
}

/* Host: called while the targets render, so every change reaches the member once. */
function ctShareTargets() {
  const call = ctSyncCall();
  if (DEMO || !call?.host || !isApprovedHost()) return;
  clearTimeout(CallTargets.shareTimer);
  CallTargets.shareTimer = setTimeout(() => {
    const current = ctActiveCall();
    if (!current?.host || current.callId !== call.callId || CallTargets.inFlight || CallTargets.loading && !CallTargets.data || CallTargets.setRetries > 2) return;
    const targets = ctHostPayload(call.callId), key = ctShareKey(targets);
    if (key === CallTargets.sent) return;
    CallTargets.inFlight = { callId: call.callId, key, targets }; Native.send('call.targets.set', targets);
  }, 500);
}
function ctAcceptTargets(data) {
  const call = ctSyncCall(); if (!data || !call || data.callId !== call.callId) return;
  const previous = CallTargets.data;
  if (previous?.progressSource === 'receipts' && (data.progressSource !== 'receipts' || data.revision < previous.revision)) return;
  CallTargets.data = data;
  if (call.host) {
    const pending = CallTargets.dirty && !ctConfigurationMatches(data, ctHostPayload(call.callId));
    hsApplyTargetSnapshot(data, pending);
    if (!pending) {
      CallTargets.dirty = false;
      CallTargets.sent = ctShareKey({ callId: data.callId, giftId: data.gift?.id || null, giftCount: data.giftCount,
        giftProgress: data.giftProgress, goalCoins: data.goalCoins, earnedCoins: data.earnedCoins });
    }
    if (S.v === 'hcall') hsPaintTargets();
  } else if (ctMemberCall()) ctPaintTargets();
}

/* Member */
function ctTargets() {
  const data = CallTargets.data?.callId === S.callId ? CallTargets.data : null;
  if (data || !DEMO) return data;
  const gift = (Array.isArray(Home.gifts) && Home.gifts[0]) || { id: 'preview-rose', name: 'Rose', emoji: '🌹', coins: 99 };
  return { callId: S.callId, gift, giftCount: 10, giftProgress: 3, goalCoins: 1000000, earnedCoins: 420000 };
}
function ctSenderTargets() {
  const data = ctTargets(), host = zrPerson();
  if (!data || !host) return '<div class="zr-call-stats ct-call-targets"></div>';
  const gift = data.gift, name = esc(first(host.n)), mission = hsPercent(data.earnedCoins, data.goalCoins);
  const giftCard = gift ? `<button type="button" class="hs-target-card" onclick="ctGive()" aria-label="Send ${esc(gift.name)} to help ${name} reach the gift target, ${n(data.giftProgress)} of ${n(data.giftCount)}"><span class="hs-target-art">${hsGiftArt(gift)}</span><span class="hs-target-copy"><span class="hs-target-label">GIFT TARGET <b>${n(data.giftProgress)}/${n(data.giftCount)}</b></span><strong>${giftPriceMarkup(gift, 10)}</strong><i class="hs-target-track"><em style="width:${hsPercent(data.giftProgress, data.giftCount)}%"></em></i></span></button>` : '';
  return `<div class="zr-call-stats ct-call-targets"><div class="hs-targets ${gift ? '' : 'ct-mission-only'}">${giftCard}<button type="button" class="hs-target-card" onclick="ctGive(true)" aria-label="Send a gift to help ${name} reach the mission, ${Math.floor(mission)}% done, user gift spending in Coins"><span class="hs-target-copy"><span class="hs-target-label">MISSION <b>${Math.floor(mission)}%</b></span><strong>${coinIcon(10)} ${kfmt(data.earnedCoins)}<small> / ${kfmt(data.goalCoins)}</small></strong><i class="hs-target-track"><em style="width:${mission}%"></em></i></span></button></div></div>`;
}
/* Opens the gift panel, with the target gift chosen when the member tapped that card. */
function ctGive(mission = false) {
  const host = zrPerson(), gift = ctTargets()?.gift;
  if (!host) return;
  homeGifts(host.id);
  if (!mission && gift?.id && !Home.giftBusy) homeSelectGift(gift.id);
}
function ctPaintTargets() {
  const node = document.querySelector('.ct-call-targets');
  if (node) node.outerHTML = ctSenderTargets(); else r();
}

/* Recharge pop-up: at or under the staff threshold, after the call's first seconds, and again
   only once the repeat time has passed since it was last shown or dismissed. */
function ctRechargeRule() { return CallTargets.recharge || (DEMO ? CT_PREVIEW_RECHARGE : null); }
function ctRechargeCheck() {
  if (CoinUI.rechargePrompt) { ctRechargeClose(); return; }
  const rule = ctRechargeRule(), dialog = document.getElementById('ct-recharge');
  if (!ctMemberCall() || !rule?.enabled || !coinWalletReady()) { ctRechargeClose(); return; }
  if (dialog) { if (S.bal > rule.thresholdCoins) ctRechargeClose(); else ctRechargePaint(dialog); return; }
  if (S.bal > rule.thresholdCoins || S.sec < rule.delaySeconds || Date.now() - CallTargets.shownAt < rule.repeatSeconds * 1000) return;
  // Someone already adding coins or answering another prompt is not interrupted.
  if (Home.giftTo || document.querySelector('dialog[open]')) return;
  const next = document.createElement('dialog');
  next.id = 'ct-recharge'; next.className = 'ct-recharge';
  next.setAttribute('aria-labelledby', 'ct-recharge-title'); next.setAttribute('aria-describedby', 'ct-recharge-text');
  next.addEventListener('cancel', event => { event.preventDefault(); ctRechargeLater(); });
  ctRechargePaint(next); document.body.append(next);
  CallTargets.shownAt = Date.now();
  next.showModal(); next.querySelector('.ct-recharge-primary')?.focus();
}
function ctRechargePaint(dialog) {
  const host = zrPerson(), rate = S.callRate || 0, key = `${S.bal}:${rate}:${host?.id || ''}`;
  if (dialog.dataset.key === key) return;
  const minutes = rate ? Math.floor(S.bal / rate) : 0, focused = dialog.contains(document.activeElement) ? document.activeElement.className : '';
  const left = rate ? (minutes < 1 ? 'Less than a minute of calling left.' : `About ${n(minutes)} min of calling left.`) : '';
  dialog.dataset.key = key;
  dialog.innerHTML = `<span class="ct-recharge-coin" aria-hidden="true">${coinIcon(40)}</span><h2 id="ct-recharge-title">Recharge to keep talking</h2><p id="ct-recharge-text">Only <b>${n(S.bal)} coins</b> left. ${left} Add coins so your call with ${esc(first(host?.n || 'your host'))} doesn't end.</p><button type="button" class="ct-recharge-primary" onclick="ctRecharge()">Recharge</button><button type="button" class="ct-recharge-later" onclick="ctRechargeLater()">Not now</button>`;
  if (focused) dialog.querySelector(`.${focused.split(' ')[0]}`)?.focus();
}
function ctRechargeClose() {
  const dialog = document.getElementById('ct-recharge');
  if (!dialog) return;
  if (dialog.open) dialog.close();
  dialog.remove();
}
function ctRechargeLater() { CallTargets.shownAt = Date.now(); ctRechargeClose(); }
function ctRecharge() { CallTargets.shownAt = Date.now(); ctRechargeClose(); zrCallTopup(); }

Native.on('call.connected', d => { if (ctActiveCall()?.callId === d.callId) ctLoadTargets(); });
Native.on('call.targets', ctAcceptTargets);
Native.on('call.targets.result', data => {
  if (ctActiveCall()?.callId !== data.callId) return;
  if (data.targets) ctAcceptTargets(data.targets);
  CallTargets[data.action === 'load' ? 'loadRetries' : 'setRetries'] = 0;
  if (data.action === 'load') {
    CallTargets.loading = '';
    if (CallTargets.reload) { CallTargets.reload = false; ctLoadTargets(); }
  } else if (data.action === 'set') {
    const pending = CallTargets.inFlight;
    if (pending?.callId !== data.callId) return;
    CallTargets.inFlight = null;
    // Keep the accepted server configuration key. A live catalog can have
    // supplied a default/replacement gift while this request was in flight;
    // that new selection still needs its own save so both callers agree.
    if (!(CallTargets.data?.progressSource === 'receipts' && !CallTargets.dirty)) CallTargets.sent = ctShareKey(pending.targets);
  }
  ctShareTargets();
});
Native.on('call.targets.error', data => {
  if (ctActiveCall()?.callId !== data.callId) return;
  if (data.action === 'load') CallTargets.loading = ''; else CallTargets.inFlight = null;
  clearTimeout(CallTargets.retryTimer);
  const counter = data.action === 'load' ? 'loadRetries' : 'setRetries';
  const retries = CallTargets[counter] = data.retryable ? CallTargets[counter] + 1 : 3;
  if (data.retryable && retries <= 2) CallTargets.retryTimer = setTimeout(() => {
    if (ctActiveCall()?.callId !== data.callId) return;
    if (data.action === 'load') ctLoadTargets(); else ctShareTargets();
  }, 1000 * retries);
});
function ctRecoverTargets() { CallTargets.loadRetries = CallTargets.setRetries = 0; ctLoadTargets(true); }
Native.on('app.foreground', ctRecoverTargets);
Native.on('realtime.status', data => { if (data.connected) ctRecoverTargets(); });
document.addEventListener('aurora:navigate', () => {
  if (!S.bgCall && ['hcall', 'call', 'voice'].includes(S.v)) ctLoadTargets();
});
for (const type of ['gift.sent', 'gift.received']) Native.on(type, data => {
  const call = ctSyncCall();
  if (DEMO || !call || data.callId !== call.callId || data.scope && data.scope !== 'call') return;
  const peer = type === 'gift.sent' ? data.to : data.senderId || data.from?.id || data.from;
  if (!call.peerId || peer !== call.peerId) return;
  const id = data.id || data._id || data.transactionId;
  if (!id || CallTargets.giftReads.has(id)) return;
  CallTargets.giftReads.add(id);
  if (CallTargets.giftReads.size > 1000) CallTargets.giftReads.delete(CallTargets.giftReads.values().next().value);
  clearTimeout(CallTargets.loadTimer);
  CallTargets.loadTimer = setTimeout(() => { if (ctActiveCall()?.callId === call.callId) ctLoadTargets(true); }, 150);
});
Native.on('wallet.balance', d => { if (d.rechargePrompt) CallTargets.recharge = d.rechargePrompt; ctRechargeCheck(); });
function ctReset(owner = '') {
  ctRechargeClose(); clearTimeout(CallTargets.shareTimer); clearTimeout(CallTargets.loadTimer); clearTimeout(CallTargets.retryTimer);
  Object.assign(CallTargets, { owner, data: null, callId: '', loading: '', reload: false, sent: '', inFlight: null, dirty: false, loadRetries: 0, setRetries: 0, giftReads: new Set(), recharge: null, shownAt: 0 });
}
Native.on('session', d => { if (CallTargets.owner !== d.user?.id) ctReset(d.user?.id); });
['session.none', 'session.expired'].forEach(type => Native.on(type, () => ctReset()));
setInterval(ctRechargeCheck, 1000);
