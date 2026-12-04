const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test'),ts=require('typescript');
const source=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/peer-presence.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const id=n=>n.toString(16).padStart(24,'0'),plain=value=>JSON.parse(JSON.stringify(value));
const settle=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve))};
function fixture(){
  const timers=new Map(),requests=[],events=[],exports={};let clock=0,snapshot={key:'owner:document',available:true};
  vm.runInNewContext(source,{exports,setTimeout:(work,delay)=>{timers.set(++clock,{work,delay});return clock},clearTimeout:timer=>timers.delete(timer)});
  const presence=exports.createPeerPresence({snapshot:()=>({...snapshot}),read:ids=>new Promise((resolve,reject)=>requests.push({ids:plain(ids),resolve,reject})),deliver:data=>events.push(plain(data))});
  return {presence,requests,events,timers,set:value=>{snapshot={...snapshot,...value}},tick:()=>{const [key,{work,delay}]=timers.entries().next().value;timers.delete(key);work();return delay}};
}
test('visible peers refresh every five seconds and identical watch/render calls never duplicate reads',async()=>{
  const h=fixture();h.presence.watch([id(1),id(2)]);h.presence.watch([id(2),id(1),id(1)]);assert.equal(h.requests.length,1);
  h.requests[0].resolve([{id:id(1),online:true},{id:id(2),online:false},{id:id(9),online:true}]);await settle();
  assert.deepEqual(h.events[0],{ids:[id(1),id(2)],items:[{id:id(1),online:true},{id:id(2),online:false}]});
  assert.equal(h.tick(),5000);h.requests[1].resolve([{id:id(1),online:false}]);await settle();assert.equal(h.events[1].items[0].online,false);
  h.presence.watch([]);assert.equal(h.timers.size,0);h.presence.close();
});
test('navigation coalesces pending reads and rejects old screen snapshots',async()=>{
  const h=fixture();h.presence.watch([id(1)]);h.presence.watch([id(2)]);h.presence.watch([id(3)]);
  assert.equal(h.requests.length,1);h.requests[0].resolve([{id:id(1),online:true}]);await settle();
  assert.deepEqual(h.events,[]);assert.deepEqual(h.requests[1].ids,[id(3)]);
  h.requests[1].resolve([]);await settle();assert.deepEqual(h.events,[{ids:[id(3)],items:[]}]);h.presence.close();
});
test('background stops polling and late pre-background data cannot repaint after resume',async()=>{
  const h=fixture();h.presence.watch([id(1)]);h.set({available:false});h.presence.sync();assert.equal(h.timers.size,0);
  h.set({available:true});h.presence.sync(true);assert.equal(h.requests.length,1,'At most one network request remains in flight');
  h.requests[0].resolve([{id:id(1),online:false}]);await settle();assert.equal(h.events.length,0);assert.equal(h.requests.length,2);
  h.requests[1].resolve([{id:id(1),online:true}]);await settle();assert.equal(h.events[0].items[0].online,true);h.presence.close();
});
test('network errors retain the last snapshot and retry with bounded backoff; reconnect reads immediately',async()=>{
  const h=fixture();h.presence.watch([id(1)]);h.requests[0].resolve([{id:id(1),online:true}]);await settle();
  h.tick();h.requests[1].reject(new Error('offline'));await settle();assert.equal(h.events.length,1);assert.equal(h.tick(),10000);
  h.requests[2].reject(new Error('offline'));await settle();h.presence.sync(true);assert.equal(h.requests.length,4);
  h.requests[3].resolve([{id:id(1),online:false}]);await settle();assert.equal(h.events.length,2);assert.equal(h.tick(),5000);h.presence.close();h.requests[4].resolve([]);await settle();assert.equal(h.timers.size,0);
});
test('logout, account/document replacement and close retire pending responses',async()=>{
  for(const action of ['reset','close','owner','document']){
    const h=fixture();h.presence.watch([id(1)]);
    if(['reset','close'].includes(action))h.presence[action]();else h.set({key:action});
    h.requests[0].resolve([{id:id(1),online:true}]);await settle();assert.deepEqual(h.events,[],action);h.presence.close();
  }
});
test('watch scope is valid unique canonical identifiers bounded to fifty',()=>{
  const h=fixture();h.presence.watch(['bad',...Array.from({length:70},(_,n)=>id(n+1)),id(1).toUpperCase()]);
  assert.equal(h.requests[0].ids.length,50);assert.equal(new Set(h.requests[0].ids).size,50);h.presence.close();
});
