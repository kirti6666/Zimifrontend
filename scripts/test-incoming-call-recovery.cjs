const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/incoming-call-recovery.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
const ring = id => ({ callId: id, expiresAt: new Date(Date.now() + 60000).toISOString() });
function fixture() {
  const timers = new Map(), requests = [], delivered = [], verified = []; let id = 0;
  let snapshot = { key: 'account:document', available: true };
  const exports = {};
  vm.runInNewContext(source, { exports, Date, setTimeout: (work, delay) => { timers.set(++id, { work, delay }); return id; }, clearTimeout: timer => timers.delete(timer) });
  const recovery = exports.createIncomingCallRecovery({ snapshot: () => ({ ...snapshot }),
    read: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    verified: call => verified.push(call.callId),
    deliver: call => { delivered.push(call.callId); recovery.observe(call.callId, call.expiresAt); },
  });
  return { recovery, requests, delivered, verified, timers, set: value => { snapshot = { ...snapshot, ...value }; },
    tick: () => { const [timer, { work, delay }] = timers.entries().next().value; timers.delete(timer); work(); return delay; } };
}
test('missed incoming and waiting calls recover without a socket event; repeated lists do not ring twice', async () => {
  const h = fixture(); h.recovery.sync(true); h.recovery.sync(true); assert.equal(h.requests.length, 1);
  h.requests[0].resolve([ring('one'), ring('two')]); await settle(); assert.deepEqual(h.delivered, ['one', 'two']);
  assert.equal(h.tick(), 5000); h.requests[1].resolve([ring('one'), ring('two'), ring('three')]); await settle();
  assert.deepEqual(h.delivered, ['one', 'two', 'three']); h.recovery.close(); assert.equal(h.timers.size, 0);
});
test('socket rings and expired snapshots are not replayed by polling', async () => {
  const h = fixture(); h.recovery.observe('socket'); h.recovery.sync(true);
  h.requests[0].resolve([ring('socket'), { ...ring('expired'), expiresAt: new Date(Date.now() - 1).toISOString() }]);
  await settle(); assert.deepEqual(h.delivered, []);
  assert.deepEqual(h.verified, ['socket'], 'Existing rings receive fresh server evidence without a duplicate screen'); h.recovery.close();
});
test('foreground return invalidates old reads, recovers immediately and keeps duplicate protection', async () => {
  const h = fixture(); h.recovery.observe('known'); h.recovery.sync(true);
  h.set({ available: false }); h.recovery.sync(); assert.equal(h.timers.size, 0);
  h.set({ available: true }); h.recovery.sync(true); assert.equal(h.requests.length, 2);
  h.requests[0].resolve([ring('old')]); await settle(); assert.deepEqual(h.delivered, []);
  h.requests[1].resolve([ring('known'), ring('new')]); await settle(); assert.deepEqual(h.delivered, ['new']); h.recovery.close();
});
test('account/document retirement and close discard late call snapshots', async () => {
  for (const retirement of ['account', 'document', 'reset', 'close']) {
    const h = fixture(); h.recovery.sync(true);
    if (['reset', 'close'].includes(retirement)) h.recovery[retirement](); else h.set({ key: retirement });
    h.requests[0].resolve([ring('old')]); await settle(); assert.deepEqual(h.delivered, [], retirement);
    h.recovery.close(); assert.equal(h.timers.size, 0);
  }
});
test('failed reads back off but resume rechecks immediately, without dismissing calls', async () => {
  const h = fixture(); h.recovery.sync(true); h.requests[0].reject(new Error('offline')); await settle();
  assert.equal(h.tick(), 10000); h.requests[1].reject(new Error('offline')); await settle();
  assert.equal(h.tick(), 20000); h.requests[2].resolve([ring('recovered')]); await settle();
  assert.deepEqual(h.delivered, ['recovered']); assert.equal(h.tick(), 5000);
  h.recovery.close(); h.requests[3].resolve([]); await settle(); assert.equal(h.timers.size, 0);
});
