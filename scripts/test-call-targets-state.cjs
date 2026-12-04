const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const rose = { id: '507f1f77bcf86cd799439021', name: 'Rose', coins: 99 };
const free = { id: '507f1f77bcf86cd799439022', name: 'Wave', coins: 0 };
const plain = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
function fixture(host = true) {
  const listeners = new Map(), navigation = new Map(), sent = [], timers = new Map();
  let now = 0, sequence = 0;
  const context = { S: { v: host ? 'hcall' : 'call', callId: 'call-A', caller: { id: 'member-A', callId: 'call-A' }, h: 'host-A', user: { id: host ? 'host-A' : 'member-A' } },
    Home: { gifts: [rose, free] }, DEMO: false, CoinUI: {}, ContentLoading: { catalog: {} },
    isApprovedHost: () => host, contentPending: () => false, contentStart() {}, r() {},
    setTimeout(fn, delay) { const id = ++sequence; timers.set(id, { fn, at: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); }, setInterval() {}, console,
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
      addEventListener(type, listener) { const handlers = navigation.get(type) || []; handlers.push(listener); navigation.set(type, handlers); } },
    Native: { on(type, listener) { const handlers = listeners.get(type) || []; handlers.push(listener); listeners.set(type, handlers); }, send(type, data) { sent.push({ type, data: plain(data) }); } },
  };
  context.window = context;
  vm.createContext(context);
  for (const file of ['host-studio.js', 'call-targets.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../web', file), 'utf8'), context, { filename: file });
  const run = source => vm.runInContext(source, context);
  const emit = (type, data) => listeners.get(type)?.forEach(listener => listener(data));
  const advance = delay => {
    const end = now + delay;
    for (let guard = 0; guard < 1000; guard++) {
      const entry = [...timers].sort((a, b) => a[1].at - b[1].at).find(item => item[1].at <= end);
      if (!entry) break;
      const [id, task] = entry; now = task.at; timers.delete(id); task.fn();
    }
    now = end;
  };
  const snapshot = (change = {}) => ({ callId: 'call-A', gift: rose, giftCount: 10, giftProgress: 4, goalCoins: 10000, earnedCoins: 400,
    progressSource: 'receipts', revision: 10, ...change });
  const result = (action, targets = null) => { if (targets) emit('call.targets', targets); emit('call.targets.result', { callId: 'call-A', action, targets }); };
  const totals = () => plain(run('({coins:HostStudio.receivedCoins,gifts:hsGiftProgress(),callId:HostStudio.progressCallId,authoritative:HostStudio.authoritative})'));
  const messages = type => sent.filter(message => message.type === type).map(message => message.data);
  return { context, run, emit, advance, snapshot, result, totals, messages,
    navigate: () => navigation.get('aurora:navigate')?.forEach(listener => listener({})),
    receive: (change = {}) => emit('gift.received', { id: 'gift-receipt-A', callId: 'call-A', scope: 'call', from: 'member-A', giftId: rose.id, giftName: rose.name, quantity: 1, coins: 99, ...change }),
  };
}

test('authoritative snapshots own host totals regardless of receipt order, duplicates or older GETs', () => {
  const h = fixture(); h.run('ctLoadTargets()'); h.result('load', h.snapshot()); h.advance(500);
  assert.deepEqual(h.totals(), { coins: 400, gifts: 4, callId: 'call-A', authoritative: true });
  assert.equal(h.messages('call.targets.set').length, 0, 'Hydration never writes server counters back');
  h.receive(); h.receive();
  assert.equal(h.totals().coins, 400, 'An animation receipt cannot increment authoritative counts');
  h.emit('call.targets', h.snapshot({ revision: 11, giftProgress: 5, earnedCoins: 499 }));
  h.receive({ id: 'gift-receipt-B' });
  h.emit('call.targets', h.snapshot({ revision: 9, giftProgress: 0, earnedCoins: 0 }));
  h.emit('call.targets', { ...h.snapshot({ giftProgress: 0, earnedCoins: 0 }), progressSource: undefined, revision: undefined });
  assert.equal(h.totals().coins, 499);
  assert.equal(h.totals().gifts, 5);
  h.advance(1000);
  assert.equal(h.messages('call.targets.set').length, 0, 'New receipt-derived progress is never treated as target configuration');
});

test('committed zero-Coin gifts during an in-flight GET force one follow-up read and stay call/peer scoped', () => {
  const h = fixture(false); h.run('ctLoadTargets()');
  h.emit('gift.sent', { id: 'free-receipt', callId: 'call-A', scope: 'call', to: 'host-A', coins: 0 });
  h.emit('gift.sent', { id: 'other-receipt', callId: 'call-B', scope: 'call', to: 'host-A', coins: 999 });
  h.emit('gift.sent', { id: 'wrong-peer', callId: 'call-A', scope: 'call', to: 'host-B', coins: 999 });
  h.advance(150);
  assert.equal(h.messages('call.targets.load').length, 1);
  h.result('load', h.snapshot({ gift: free, giftProgress: 0, earnedCoins: 0 }));
  assert.equal(h.messages('call.targets.load').length, 2, 'A receipt observed while loading cannot lose its refresh');
  h.result('load', h.snapshot({ gift: free, revision: 11, giftProgress: 3, earnedCoins: 0 }));
  assert.equal(h.run('CallTargets.data.giftProgress'), 3);
  assert.equal(h.run('CallTargets.data.earnedCoins'), 0);
  h.emit('gift.sent', { id: 'free-receipt', callId: 'call-A', scope: 'call', to: 'host-A', coins: 0 });
  h.advance(150); assert.equal(h.messages('call.targets.load').length, 2, 'Repeated acknowledgment is not a new receipt');
});

test('minimized host progress and direct return remain on the same call; a new call or account resets them', () => {
  const h = fixture(); h.run('ctLoadTargets()'); h.result('load', h.snapshot());
  h.run("S.bgCall={view:'hcall',callId:'call-A',caller:S.caller};S.v='home'"); h.navigate();
  h.emit('call.targets', h.snapshot({ revision: 12, giftProgress: 8, earnedCoins: 900 }));
  h.run("S.bgCall=null;S.v='hcall'"); h.navigate();
  assert.equal(h.totals().coins, 900); assert.equal(h.totals().gifts, 8);
  assert.equal(h.messages('call.targets.load').length, 2, 'Restoring the call revalidates progress');
  h.run("S.callId='call-B';S.caller={id:'member-B',callId:'call-B'}"); h.navigate();
  assert.deepEqual(h.totals(), { coins: 0, gifts: 0, callId: 'call-B', authoritative: false });
  h.emit('call.targets', h.snapshot({ revision: 99, earnedCoins: 9000 }));
  assert.equal(h.totals().coins, 0, 'Old-call receipts and snapshots cannot leak');
  h.emit('session', { user: { id: 'another-host' } });
  assert.equal(h.run('CallTargets.data'), null); assert.equal(h.run('HostStudio.receivedCoins'), 0);
});

test('host edits serialize and coalesce while snapshots cannot replace a newer selected target', () => {
  const h = fixture(); h.run('ctLoadTargets()'); h.result('load', h.snapshot());
  h.run(`HostStudio.giftId='${free.id}';HostStudio.giftName='Wave';ctTargetChanged()`); h.advance(500);
  assert.equal(h.messages('call.targets.set').length, 1);
  h.run('HostStudio.giftCount=20;ctTargetChanged()'); h.advance(500);
  assert.equal(h.messages('call.targets.set').length, 1, 'Only one configuration request owns the call');
  h.result('set', h.snapshot({ gift: free, revision: 11, giftCount: 10, giftProgress: 3 }));
  assert.equal(h.run('HostStudio.giftCount'), 20, 'An older selection acknowledgment cannot replace the pending edit');
  h.advance(500); assert.equal(h.messages('call.targets.set').length, 2);
  assert.equal(h.messages('call.targets.set').at(-1).giftCount, 20);
  h.result('set', h.snapshot({ gift: free, revision: 12, giftCount: 20, giftProgress: 3 }));
  h.emit('call.targets', h.snapshot({ gift: free, revision: 13, giftCount: 20, giftProgress: 6, earnedCoins: 2000 }));
  h.advance(1000);
  assert.equal(h.messages('call.targets.set').length, 2);
  assert.equal(h.totals().gifts, 6); assert.equal(h.totals().coins, 2000);
});

test('legacy committed receipt fallback counts matching minimized gifts once and shares only after read completion', () => {
  const h = fixture(); h.run('ctLoadTargets()'); h.advance(500);
  assert.equal(h.messages('call.targets.set').length, 0);
  h.result('load'); h.advance(500);
  assert.equal(h.messages('call.targets.set').length, 1);
  h.result('set', h.snapshot({ progressSource: undefined, revision: undefined, giftProgress: 0, earnedCoins: 0, goalCoins: 1000000 }));
  h.run("S.bgCall={view:'hcall',callId:'call-A',caller:S.caller};S.v='home'");
  h.receive({ quantity: 2, coins: 198 }); h.receive({ quantity: 2, coins: 198 });
  h.receive({ id: 'foreign', from: 'other-member', coins: 999 });
  assert.equal(h.totals().coins, 198); assert.equal(h.totals().gifts, 2);
  h.advance(500); assert.equal(h.messages('call.targets.set').at(-1).earnedCoins, 198);
});

test('failed target writes retry within a bound, then a fresh edit can recover', () => {
  const h = fixture(); h.run('ctLoadTargets()'); h.result('load', h.snapshot());
  h.run('HostStudio.giftCount=20;ctTargetChanged()'); h.advance(500);
  for (let attempt = 0; attempt < 3; attempt++) {
    h.emit('call.targets.error', { callId: 'call-A', action: 'set', retryable: true });
    h.advance(3000);
  }
  assert.equal(h.messages('call.targets.set').length, 3);
  h.run('ctShareTargets()'); h.advance(1000);
  assert.equal(h.messages('call.targets.set').length, 3, 'Ordinary redraw cannot restart an exhausted retry');
  h.run('HostStudio.giftCount=50;ctTargetChanged()'); h.advance(500);
  assert.equal(h.messages('call.targets.set').length, 4);
  h.emit('call.targets.error', { callId: 'call-A', action: 'set', retryable: false });
  h.run('ctShareTargets()'); h.advance(5000);
  assert.equal(h.messages('call.targets.set').length, 4, 'A nonretryable refusal waits for a new explicit edit/recovery');
});

test('catalog arriving during a mission-only save deliberately shares its selected default gift', () => {
  const h = fixture(); h.context.Home.gifts = []; h.run('ctLoadTargets()'); h.result('load'); h.advance(500);
  assert.equal(h.messages('call.targets.set')[0].giftId, null);
  h.context.Home.gifts = [rose, free];
  h.emit('data.catalog', {});
  h.result('set', h.snapshot({ gift: null, giftProgress: 0, earnedCoins: 0, goalCoins: 1000000 }));
  h.advance(500);
  assert.equal(h.messages('call.targets.set').length, 2);
  assert.equal(h.messages('call.targets.set')[1].giftId, rose.id, 'The host must actually save the visible fallback instead of silently diverging from the member');
});
