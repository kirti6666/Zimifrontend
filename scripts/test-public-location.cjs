const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { test } = require('node:test');
const root = path.resolve(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));
const settle = async () => { for(let i=0;i<5;i++) await new Promise(resolve=>setImmediate(resolve)); };
const deferred = () => { let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve}; };
function load(file, modules={}, globals={}) {
  const exports={};
  const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(`(function(require,exports){${code}\n})`,{setTimeout,clearTimeout,console,...globals})(id=>{if(id in modules)return modules[id];throw Error('Unexpected import '+id)},exports);
  return exports;
}
const {createPublicLocation}=load('src/public-location.ts');
const location={city:'Pune',country:'India'};
function controller() {
  let scope={userId:'alice',session:1,document:1,eligible:true},time=1000;
  const results=[],writes=[],reads=[];
  const overrides={};
  const sync=createPublicLocation({scope:()=>scope,now:()=>time,
    read:async (...args)=>{reads.push(args);return overrides.read?overrides.read(...args):{status:'found',location}},
    save:async value=>{writes.push(value);return overrides.save?overrides.save(value):value},
    publish:value=>results.push(plain(value))});
  return {sync,results,writes,reads,overrides,setScope:value=>scope=value,scope:()=>scope,advance:ms=>time+=ms};
}
test('location controller coalesces foreground lookups, throttles automatic reads and sends only city/country',async()=>{
  const h=controller(),pending=deferred();h.overrides.read=()=>pending.promise;
  const first=h.sync.sync();const explicit=h.sync.sync(true);assert.equal(h.reads.length,1);
  pending.resolve({status:'found',location:{...location,latitude:18.5,longitude:73.8,address:'private'}});
  await Promise.all([first,explicit]);
  assert.deepEqual(plain(h.writes),[location]);
  assert.deepEqual(h.results,[{userId:'alice',requested:true,status:'updated',...location}]);
  await h.sync.sync();assert.equal(h.reads.length,1);
  h.advance(30*60*1000);await h.sync.sync();assert.equal(h.reads.length,2);
  h.sync.close();
});
test('an explicit retry joining an automatic denial gets its permission request',async()=>{
  const h=controller(),pending=deferred();
  h.overrides.read=(_owner,requested)=>requested?Promise.resolve({status:'found',location}):pending.promise;
  const automatic=h.sync.sync();const retry=h.sync.sync(true);pending.resolve({status:'denied'});
  await Promise.all([automatic,retry]);assert.equal(h.reads.length,2);assert.equal(h.reads[1][1],true);
  assert.equal(h.writes.length,1);assert.equal(h.results.at(-1).status,'updated');h.sync.close();
});
test('location controller retires account, document, logout and background reads before writing',async()=>{
  for(const mutation of [h=>h.setScope({...h.scope(),userId:'bob',session:2}),h=>h.setScope({...h.scope(),document:2}),h=>h.setScope(null),h=>h.setScope({...h.scope(),eligible:false})]){
    const h=controller(),pending=deferred();h.overrides.read=()=>pending.promise;
    const task=h.sync.sync();mutation(h);pending.resolve({status:'found',location});await task;
    assert.equal(h.writes.length,0);assert.equal(h.results.length,0);h.sync.close();
  }
});
test('location controller ignores late saves and settles explicit denied/failed requests without automatic errors',async()=>{
  const h=controller(),pending=deferred();h.overrides.save=()=>pending.promise;
  const task=h.sync.sync(true);await settle();h.setScope({...h.scope(),userId:'bob',session:2});pending.resolve(location);await task;
  assert.equal(h.results.length,0);
  h.overrides.read=async()=>({status:'denied'});await h.sync.sync();assert.equal(h.results.length,0);
  await h.sync.sync(true);assert.deepEqual(h.results.at(-1),{userId:'bob',requested:true,status:'denied'});
  h.overrides.read=async()=>{throw Error('GPS disabled')};await h.sync.sync(true);
  assert.equal(h.results.at(-1).status,'unavailable');h.sync.close();
});
function device(os='android',initial={}) {
  const disk=new Map(),listeners=new Set(),calls=[],prompts=[],timers=new Map();let timerId=0;
  const state={active:true,nativeModule:true,locationImports:0,failImport:false,granted:false,grant:true,consent:true,services:true,sample:true,addresses:[{...location,street:'Secret street',postalCode:'123',district:'Private area'}],...initial};
  const rn={Platform:{OS:os},AppState:{addEventListener:(_,fn)=>{listeners.add(fn);return{remove:()=>listeners.delete(fn)}}},
    Alert:{alert:(title,body,buttons)=>{prompts.push({title,body});buttons[state.consent?1:0].onPress()}},
    PermissionsAndroid:{PERMISSIONS:{ACCESS_COARSE_LOCATION:'coarse'},RESULTS:{GRANTED:'granted',DENIED:'denied'},check:async()=>state.granted,request:async value=>{calls.push(['permission',value]);state.granted=state.grant;return state.granted?'granted':'denied'}}};
  let removeCount=0;
  const expo={Accuracy:{Low:2},hasServicesEnabledAsync:async()=>state.services,
    getForegroundPermissionsAsync:async()=>({granted:state.granted,canAskAgain:true}),requestForegroundPermissionsAsync:async()=>{calls.push(['permission','ios']);state.granted=state.grant;return{granted:state.granted}},
    watchPositionAsync:async(options,receive)=>{calls.push(['watch',options]);state.receive=receive;if(state.sample)receive({coords:{latitude:18.5,longitude:73.8}});return{remove:()=>removeCount++}},
    reverseGeocodeAsync:async coords=>{calls.push(['reverse',coords]);return state.addresses}};
  const module=load('src/public-location-device.ts',{'react-native':rn,'expo':{requireOptionalNativeModule:name=>{assert.equal(name,'ExpoLocation');return state.nativeModule?{}:null}},get 'expo-location'(){state.locationImports++;if(!state.nativeModule||state.failImport)throw Error("Cannot find native module 'ExpoLocation'");return expo},'expo-secure-store':{WHEN_UNLOCKED_THIS_DEVICE_ONLY:1,getItemAsync:async key=>disk.get(key)??null,setItemAsync:async(key,value)=>disk.set(key,value)},'./permission-requests':{queuePermissionRequest:fn=>fn()}},
    {setTimeout:fn=>{timers.set(++timerId,fn);return timerId},clearTimeout:id=>timers.delete(id)});
  return {module,state,calls,prompts,disk,read:(requested=false)=>module.readDeviceCity('alice',requested,()=>state.active),
    background:()=>{state.active=false;for(const fn of [...listeners])fn('background')},timeout:()=>{for(const fn of [...timers.values()])fn()},removed:()=>removeCount,listeners,timers};
}
test('old native binaries load safely without evaluating expo-location or prompting for location',async()=>{
  const h=device('android',{nativeModule:false});
  assert.equal(h.state.locationImports,0,'Loading the bridge dependency does not evaluate expo-location');
  for(const requested of [false,true,false])assert.equal((await h.read(requested)).status,'unavailable');
  assert.equal(h.state.locationImports,0,'A missing ExpoLocation native module never reaches its throwing JS import');
  assert.equal(h.prompts.length,0);assert.equal(h.calls.length,0);assert.equal(h.disk.size,0);
});
test('a failed lazy native API load is unavailable without crashing or asking for permission',async()=>{
  const h=device('android',{failImport:true});
  assert.equal(h.state.locationImports,0);
  assert.equal((await h.read()).status,'unavailable');assert.equal(h.state.locationImports,1);
  assert.equal(h.prompts.length,0);assert.equal(h.calls.length,0);assert.equal(h.disk.size,0);
});
test('device location asks public-sharing consent once, requests coarse foreground only, strips address and releases sensor',async()=>{
  const h=device();const found=await h.read();
  assert.equal(h.state.locationImports,1,'The installed native module enables the high-level API lazily');
  assert.deepEqual(plain(found),{status:'found',location});assert.equal(h.prompts.length,1);
  assert.match(h.prompts[0].body,/profile and in chats/);
  assert.deepEqual(h.calls.filter(call=>call[0]==='permission'),[['permission','coarse']]);
  assert.equal(h.removed(),1);assert.equal(h.listeners.size,0);assert.equal(h.timers.size,0);
  await h.read();assert.equal(h.prompts.length,1);assert.equal(h.calls.filter(call=>call[0]==='permission').length,1);
});
test('declined consent and permission never read GPS or silently prompt again; explicit retry recovers',async()=>{
  for(const decline of ['consent','grant']){
    const h=device();h.state[decline]=false;
    assert.equal((await h.read()).status,'denied');const prompts=h.prompts.length,requests=h.calls.length;
    await h.read();assert.equal(h.prompts.length,prompts);assert.equal(h.calls.length,requests);
    assert.equal(h.calls.filter(call=>call[0]==='watch').length,0);
    h.state[decline]=true;assert.equal((await h.read(true)).status,'found');
  }
});
test('missing city never becomes street/district location, and background/timeout release the one-shot watch',async()=>{
  const h=device();h.state.addresses=[{city:null,country:'India',district:'Private area',street:'Secret street'}];
  assert.equal((await h.read()).status,'unavailable');
  for(const stop of ['background','timeout']){
    const next=device();next.state.sample=false;const task=next.read();await settle();next[stop]();
    assert.equal((await task).status,'unavailable');assert.equal(next.removed(),1);
    assert.equal(next.calls.some(call=>call[0]==='reverse'),false);
    assert.equal(next.listeners.size,0);assert.equal(next.timers.size,0);
  }
});
test('iOS uses when-in-use permission and location-disabled devices remain usable',async()=>{
  const h=device('ios');assert.equal((await h.read()).status,'found');
  assert.deepEqual(plain(h.module.cityFromAddress({city:'Pune',country:'भारत',isoCountryCode:'IN'})),location,'Device country codes normalize localized labels without phone inference');
  assert.deepEqual(h.calls.filter(call=>call[0]==='permission'),[['permission','ios']]);
  const off=device();off.state.services=false;assert.equal((await off.read()).status,'unavailable');assert.equal(off.calls.some(call=>call[0]==='watch'),false);
});
