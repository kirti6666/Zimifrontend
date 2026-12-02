const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const {test}=require('node:test');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/incoming-call-screen.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}};
const callId='507f1f77bcf86cd799439011',recipientId='507f1f77bcf86cd799439012';
const hint=(action='open')=>({actionId:'native-action-1',action,callId,recipientId,expiresAt:new Date(Date.now()+60000).toISOString(),callerName:'Caller',callKind:'video'});
const incoming=()=>({callId,recipientId,expiresAt:new Date(Date.now()+60000).toISOString(),from:{id:'507f1f77bcf86cd799439013',name:'Verified caller'},voice:false,fromHost:false,rate:0,entryFee:0,feeHoldSeconds:0});
const nodes=tree=>!tree||typeof tree!=='object'?[]:[tree,...[tree.props?.children].flat(Infinity).flatMap(nodes)];
const screenText=tree=>nodes(tree).filter(node=>node.type==='Text').map(node=>[node.props.children].flat(Infinity).filter(value=>typeof value==='string').join('')).join(' ');
const screenButton=(tree,label)=>nodes(tree).find(node=>node.type==='Pressable'&&node.props.accessibilityLabel===label);
function harness(initial=hint(),status='checking',options={}){
  const values=[],effects=[],timers=new Map(),reads=[],declines=[],dismissed=[],ringing=[],released=[];
  let cursor=0,dirty=false,latest=initial,listener,cache,version=1,busy=0,output,sequence=0;
  const update={status,installed:options.installed===false?null:{versionCode:15},checking:status==='checking'};
  const react={useState(initial){const i=cursor++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],next=>{const value=typeof next==='function'?next(values[i]):next;if(value!==values[i]){values[i]=value;dirty=true}}]},useRef(initial){const i=cursor++;return values[i]??(values[i]={current:initial})},useCallback(fn){cursor++;return fn},useEffect(fn,deps){const i=cursor++,old=values[i];if(!old||deps.some((value,index)=>value!==old.deps[index])){values[i]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();values[i].cleanup=fn()})}}};
  class ApiError extends Error{constructor(message,status){super(message);this.status=status}}
  const actions={getIncomingCallAction:()=>latest,startIncomingCallActions:()=>()=>{},onIncomingCallAction:fn=>{listener=fn;fn(latest);return()=>{listener=null}},clearIncomingCallAction:id=>{if(latest?.actionId===id){latest=null;cache=null;listener?.(null)}},requestIncomingCallAction:(id,action)=>{if(latest?.actionId===id){latest={...latest,action};listener?.(latest)}},retryIncomingCallAction:id=>{if(latest?.actionId===id)listener?.({...latest})},getVerifiedIncomingCall:(id,session)=>cache?.id===id&&cache.session===session?cache.value:null,setVerifiedIncomingCall:(id,value,session)=>{cache={id,value,session}}};
  const module={exports:{}};
  const mocks={'react':react,'react-native':{ActivityIndicator:'ActivityIndicator',Image:'Image',Pressable:'Pressable',ScrollView:'ScrollView',Text:'Text',View:'View',StyleSheet:{create:x=>x},BackHandler:{addEventListener:()=>({remove(){}})}},'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},'react-native-safe-area-context':{SafeAreaProvider:'SafeAreaProvider',SafeAreaView:'SafeAreaView'},'expo-status-bar':{StatusBar:'StatusBar'},'expo-splash-screen':{hideAsync:async()=>{}},'./api/endpoints':{api:{notificationCall:id=>{const pending={id,...deferred()};reads.push(pending);return pending.promise},declineCall:async id=>{declines.push(id);if(options.decline)await options.decline.promise}}},'./api/client':{ApiError},'./session':{getSessionVersion:()=>version,getToken:async()=> 'account-token'},'./app-update-activity':{beginUpdateActivity:()=>{busy++;let ended=false;return()=>{if(!ended){ended=true;busy--}}}},'./native-push-notifications':{dismissIncomingCallNotification:async id=>dismissed.push(id),releaseLockScreenCall:id=>released.push(id)},'./incoming-call-actions':actions};
  mocks['./call-ringing']={startVerifiedIncomingRinging:value=>ringing.push(['start',value.callId]),releaseVerifiedIncomingRinging:()=>ringing.push(['release']),stopIncomingRinging:id=>ringing.push(['stop',id])};
  mocks['./theme-cache']={readThemeCache:()=>({})};
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`,{setTimeout:(fn,delay)=>{timers.set(++sequence,{fn,delay});return sequence},clearTimeout:id=>timers.delete(id),Date,console})(id=>{if(!(id in mocks))throw new Error(id);return mocks[id]},module,module.exports);
  function render(){cursor=0;dirty=false;output=module.exports.useIncomingCall(update);while(effects.length)effects.shift()();return output}
  async function flush(){for(let i=0;i<8;i++){await new Promise(resolve=>setImmediate(resolve));if(dirty)render()}return output}
  render();
  const screenOffset=values.length;
  function screen(){cursor=screenOffset;const tree=module.exports.IncomingCallScreen({...output,allowed:status==='allowed'});while(effects.length)effects.shift()();return tree}
  return{reads,declines,dismissed,ringing,released,timers,ApiError,actions,flush,screen,get output(){return output},get latest(){return latest},get busy(){return busy},setVersion:next=>{version=next},close(){for(const value of values)value?.cleanup?.();timers.clear()}};
}

test('incoming surface exists during update check and verification never accepts or captures',async()=>{
  const h=harness();assert.equal(h.output.action.callId,callId);assert.equal(h.output.verified,null);await h.flush();assert.equal(h.reads.length,1);
  assert.equal(h.ringing.length,0,'An unverified notification hint cannot start sound');
  h.reads[0].resolve(incoming());await h.flush();assert.equal(h.output.verified.from.name,'Verified caller');assert.equal(h.busy,1);assert.deepEqual(h.declines,[]);
  h.output.choose('answer');await h.flush();assert.equal(h.output.action.action,'answer');assert.equal(h.reads.length,1,'Verified server snapshot is reused while startup continues');h.close();assert.equal(h.busy,0);
  assert.ok(h.ringing.some(row=>row[0]==='start'),'Verified foreground overlay rings even before the WebView mounts');
  assert.ok(h.ringing.some(row=>row[0]==='stop'),'Answer silences the ring immediately');
});

test('incoming verification starts before native installed-build metadata is ready',async()=>{
  const h=harness(hint('answer'),'loading',{installed:false});await h.flush();
  assert.equal(h.reads.length,1,'Saved-session call lookup must not wait for updater metadata');
  h.reads[0].resolve(incoming());await h.flush();assert.equal(h.output.verified.callId,callId);assert.equal(h.busy,1);h.close();
});

test('a late Open verification cannot restart ringing after an immediate Answer choice',async()=>{
  const h=harness();await h.flush();
  h.output.choose('answer');
  h.reads[0].resolve(incoming());await h.flush();
  assert.equal(h.ringing.filter(row=>row[0]==='start').length,0,'The stale Open response is no longer applicable');
  assert.equal(h.latest.action,'answer');h.close();
});

test('decline is terminal cleanup even while a mandatory update blocks the app',async()=>{
  const h=harness(hint('decline'),'required');await h.flush();assert.deepEqual(h.declines,[callId]);assert.equal(h.reads.length,0);assert.equal(h.output.action,null);assert.equal(h.busy,0);
  assert.deepEqual(h.released,[callId],'A declined call never keeps the app over the lock screen');h.close();
});

test('stale handoff replies cannot consume a newer explicit answer and terminal events release ring lease',async()=>{
  const h=harness();await h.flush();h.reads[0].resolve(incoming());await h.flush();h.output.choose('answer');await h.flush();
  h.output.onResult({callId,actionId:'native-action-1',action:'open',outcome:'handedOff'});await h.flush();assert.equal(h.latest.action,'answer');
  h.output.onEvent({type:'call.ended',data:{callId:'507f1f77bcf86cd799439099'}});await h.flush();assert.equal(h.busy,1);
  h.output.onEvent({type:'call.ended',data:{callId}});await h.flush();assert.equal(h.output.action,null);assert.equal(h.busy,0);h.close();
});

test('wrong account, completed and late-session verification cannot authorize an incoming call',async()=>{
  for(const result of [null,{...incoming(),recipientId:'507f1f77bcf86cd799439099'}]){
    const h=harness();await h.flush();h.reads[0].resolve(result);await h.flush();assert.equal(h.output.action,null);assert.equal(h.busy,0);h.close();
  }
  const h=harness();await h.flush();h.setVersion(2);h.reads[0].resolve(incoming());await h.flush();assert.equal(h.output.verified,null);assert.equal(h.busy,0);h.close();
});

test('network retry preserves Open intent and never turns a navigation tap into acceptance',async()=>{
  const h=harness();await h.flush();h.reads[0].reject(new h.ApiError('Offline',0));await h.flush();assert.match(h.output.error,/Couldn't connect/);assert.equal(h.latest.action,'open');
  h.output.retry();await h.flush();assert.equal(h.latest.action,'open');assert.equal(h.reads.length,2);h.reads[1].resolve(incoming());await h.flush();assert.equal(h.output.error,'');assert.equal(h.output.verified.callId,callId);h.close();
});
test('another connected call removes the incoming overlay and its temporary update lease',async()=>{
  const h=harness();await h.flush();h.reads[0].resolve(incoming());await h.flush();assert.equal(h.busy,1);
  h.output.onEvent({type:'call.connected',data:{callId:'507f1f77bcf86cd799439099'}});await h.flush();assert.equal(h.output.action,null);assert.equal(h.busy,0);h.close();
});

test('accepted startup surface is the call stage with End, never another Incoming or Answer screen',async()=>{
  const decline=deferred(),h=harness(hint('answer'),'allowed',{decline});await h.flush();
  const tree=h.screen();
  assert.doesNotMatch(screenText(tree),/Incoming|Answer|BinzoLive/,'Already answered calls do not repeat the invitation');
  assert.equal(screenButton(tree,'Answer call'),undefined);assert.equal(screenButton(tree,'Decline call'),undefined);
  const end=screenButton(tree,'End call');assert.ok(end,'The preparing call retains a usable hangup');
  end.props.onPress();await h.flush();
  assert.deepEqual(h.declines,[callId],'Hangup before acceptance uses the terminal decline path');
  assert.match(screenText(h.screen()),/Ending call/);assert.doesNotMatch(screenText(h.screen()),/Incoming|Answer/);
  decline.resolve();await h.flush();
  assert.equal(h.output.action,null);h.close();
});

test('unanswered Open retains its ring controls, while Answer keeps errors and retry inside the call stage',async()=>{
  const open=harness();await open.flush();const invitation=open.screen();
  assert.match(screenText(invitation),/Incoming video call/);assert.ok(screenButton(invitation,'Answer call'));open.close();
  const h=harness(hint('answer'),'allowed');await h.flush();h.reads[0].reject(new h.ApiError('Offline',0));await h.flush();
  const tree=h.screen();assert.doesNotMatch(screenText(tree),/Incoming|Answer/);
  assert.match(screenText(tree),/Couldn't connect/);assert.ok(screenButton(tree,'End call'));
  const retry=screenButton(tree,'Retry call connection');assert.ok(retry);retry.props.onPress();await h.flush();
  assert.equal(h.latest.action,'answer');assert.equal(h.reads.length,2);h.close();
});

test('startup Answer accepts an upward swipe once and ignores cancelled, horizontal and multitouch gestures',async()=>{
  const touch=(x,y,count=1,id=1)=>({nativeEvent:{pageX:x,pageY:y,identifier:id,touches:Array.from({length:count},()=>({identifier:id}))}});
  for (const kind of ['cancel','horizontal','down','multi','wrong-pointer']) {
    const h=harness();await h.flush();const button=screenButton(h.screen(),'Answer call');
    assert.equal(button.props.cancelable,false,'The ring button owns its gesture instead of scrolling the startup surface');
    button.props.onTouchStart(touch(100,400));
    if(kind==='cancel')button.props.onTouchCancel();
    if(kind==='multi')button.props.onTouchStart(touch(100,400,2));
    button.props.onTouchEnd(kind==='horizontal'?touch(230,380):kind==='down'?touch(100,500):touch(100,300,0,kind==='wrong-pointer'?2:1));
    if(kind==='multi')button.props.onPress(touch(100,300,0));
    await h.flush();assert.equal(h.latest.action,'open',kind);h.close();
  }
  const h=harness();await h.flush();const button=screenButton(h.screen(),'Answer call');
  button.props.onTouchStart(touch(100,400));button.props.onTouchEnd(touch(110,300,0));button.props.onPress(touch(110,300,0));
  await h.flush();assert.equal(h.latest.action,'answer');assert.equal(h.ringing.filter(row=>row[0]==='stop').length,1,'Swipe and subsequent press share one explicit Answer');
  assert.ok(screenButton(h.screen(),'End call'));assert.equal(screenButton(h.screen(),'Answer call'),undefined);h.close();
  const tapped=harness();await tapped.flush();screenButton(tapped.screen(),'Answer call').props.onPress({nativeEvent:{}});await tapped.flush();assert.equal(tapped.latest.action,'answer','Accessibility activation remains a direct answer');tapped.close();
});

test('only the matching mounted Answer-stage handoff clears the overlay, verification poll and temporary lease',async()=>{
  const h=harness(hint('answer'),'allowed');await h.flush();h.reads[0].resolve(incoming());await h.flush();
  assert.equal(h.busy,1);assert.equal(h.timers.size,1);
  for(const result of [
    {callId,actionId:'native-action-1',action:'open',outcome:'handedOff'},
    {callId:'507f1f77bcf86cd799439099',actionId:'native-action-1',action:'answer',outcome:'handedOff'},
    {callId,actionId:'older-action',action:'answer',outcome:'handedOff'},
  ]){h.output.onResult(result);await h.flush();assert.equal(h.latest.action,'answer');assert.equal(h.busy,1)}
  h.output.onResult({callId,actionId:'native-action-1',action:'answer',outcome:'handedOff'});await h.flush();
  assert.equal(h.output.action,null);assert.equal(h.busy,0);assert.equal(h.timers.size,0);
  assert.deepEqual(h.released,[],'A visual handoff must not re-lock or terminate the accepted call');h.close();
});
