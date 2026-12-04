/* Optional emulator-only native smoke. Requires :app:assembleDebug and a local
   Android SDK. It blocks MainActivity, restores notification preferences, and
   never uses an account token or sends an accept/decline request. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const serial = process.argv[2];
assert.match(serial || '', /^emulator-\d+$/, 'Pass an explicit emulator serial; physical devices are refused');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'AppData/Local/Android/Sdk');
const build = path.join(sdk, 'build-tools/36.0.0'), androidJar = path.join(sdk, 'platforms/android-36/android.jar');
const javaBin = path.join(process.env.JAVA_HOME || 'C:/Program Files/Microsoft/jdk-17.0.20.101-hotspot', 'bin');
const adb = path.join(sdk, 'platform-tools/adb.exe'), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-ring-smoke-'));
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, ...options });
  assert.equal(result.status, 0, `${path.basename(command)} failed: ${result.stdout || ''}${result.stderr || ''}`); return result.stdout;
}
const source = `package com.binzolive.ringsmoke;
import android.app.*;import android.content.*;import android.graphics.*;import android.os.*;import android.view.*;import org.json.*;import java.io.*;import java.lang.reflect.*;import java.util.*;
public class Smoke extends Instrumentation {
 static final String OWNER="507f1f77bcf86cd799439011";static String CALL="507f1f77bcf86cd799439012";int callNumber=20;
 Context context;Class<?> callsClass,notificationsClass;Object calls,notifications;Activity activity;boolean testPinCreated=false;static final String TEST_PIN="482631";
 @Override public void onCreate(Bundle arguments){super.onCreate(arguments);start();}
 void check(boolean okay,String message){if(!okay)throw new AssertionError(message);}
 Object call(String name,Object...args)throws Exception {for(Method method:callsClass.getMethods())if(method.getName().equals(name)&&method.getParameterCount()==args.length)return method.invoke(calls,args);throw new NoSuchMethodException(name);}
 Object notifyCall(String name,Object...args)throws Exception {for(Method method:notificationsClass.getMethods())if(method.getName().equals(name)&&method.getParameterCount()==args.length)return method.invoke(notifications,args);throw new NoSuchMethodException(name);}
 Map<?,?> pending()throws Exception{return (Map<?,?>)call("pending",context);}
 void nextRing()throws Exception{CALL=String.format(java.util.Locale.US,"%024x",++callNumber);check(call("remember",context,incoming())!=null,"a different waiting call remains eligible");}
 void releaseLaunch()throws Exception{runOnMainSync(()->{try{call("showOverLockScreen",activity,new Intent().putExtra("binzo.overLockScreen",CALL));}catch(Exception failure){throw new RuntimeException(failure);}});waitForIdleSync();}
 String expiry(){return new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",java.util.Locale.US){{setTimeZone(java.util.TimeZone.getTimeZone("UTC"));}}.format(new Date(System.currentTimeMillis()+90_000));}
 Object incoming()throws Exception {
  ClassLoader loader=context.getClassLoader();Class<?> builder=loader.loadClass("com.google.firebase.messaging.RemoteMessage$Builder");Object value=builder.getConstructor(String.class).newInstance("native-smoke");
  Map<String,String> data=new HashMap<>();data.put("protocol","binzo.push.v1");data.put("action","notify");data.put("recipientId",OWNER);data.put("targetType","call");data.put("targetId",CALL);data.put("category","calls");data.put("expiresAt",expiry());data.put("callerName","Native Call Test");data.put("callKind","video");
  for(Map.Entry<String,String> entry:data.entrySet())builder.getMethod("addData",String.class,String.class).invoke(value,entry.getKey(),entry.getValue());Object message=builder.getMethod("build").invoke(value);
  Class<?> triggerClass=loader.loadClass("expo.modules.notifications.notifications.model.triggers.FirebaseNotificationTrigger");Object trigger=triggerClass.getConstructor(loader.loadClass("com.google.firebase.messaging.RemoteMessage")).newInstance(message);
  Class<?> requestClass=loader.loadClass("expo.modules.notifications.notifications.model.NotificationRequest");Object request=requestClass.getConstructors()[0].newInstance("native-smoke",null,trigger);
  Class<?> notification=loader.loadClass("expo.modules.notifications.notifications.model.Notification");return notification.getConstructor(requestClass).newInstance(request);
 }
 View find(View view,String description){if(description.equals(String.valueOf(view.getContentDescription())))return view;if(view instanceof ViewGroup)for(int i=0;i<((ViewGroup)view).getChildCount();i++){View match=find(((ViewGroup)view).getChildAt(i),description);if(match!=null)return match;}return null;}
 void gesture(View button,float distance,boolean cancel){long now=SystemClock.uptimeMillis();float x=button.getWidth()/2f,y=button.getHeight()/2f;for(int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_MOVE,cancel?MotionEvent.ACTION_CANCEL:MotionEvent.ACTION_UP}){MotionEvent event=MotionEvent.obtain(now,now+(action==MotionEvent.ACTION_DOWN?0:100),action,x,action==MotionEvent.ACTION_DOWN?y:y-distance,0);button.dispatchTouchEvent(event);event.recycle();}}
 void capture()throws Exception {
  final Throwable[] error={null};runOnMainSync(()->{try{View view=activity.getWindow().getDecorView();Bitmap bitmap=Bitmap.createBitmap(view.getWidth(),view.getHeight(),Bitmap.Config.ARGB_8888);view.draw(new Canvas(bitmap));try(FileOutputStream out=new FileOutputStream(new File(context.getCacheDir(),"binzo-native-ring-smoke.png"))){bitmap.compress(Bitmap.CompressFormat.PNG,100,out);}bitmap.recycle();}catch(Throwable value){error[0]=value;}});if(error[0]!=null)throw new RuntimeException(error[0]);
 }
 Activity launch()throws Exception{return launch("open");}
 Activity launch(String action)throws Exception {Intent intent=new Intent().setClassName(context.getPackageName(),context.getPackageName()+".BinzoIncomingCallActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("binzo.callId",CALL).putExtra("binzo.recipientId",OWNER).putExtra("binzo.incomingAction",action);Activity result=startActivitySync(intent);waitForIdleSync();return result;}
 void reopen()throws Exception{runOnMainSync(()->{try{Method method=activity.getClass().getDeclaredMethod("onNewIntent",Intent.class);method.setAccessible(true);method.invoke(activity,new Intent().putExtra("binzo.callId",CALL).putExtra("binzo.recipientId",OWNER));}catch(Exception failure){throw new RuntimeException(failure);}});waitForIdleSync();}
 void restore(SharedPreferences prefs,Map<String,?> backup){SharedPreferences.Editor edit=prefs.edit().clear();for(Map.Entry<String,?> row:backup.entrySet()){Object v=row.getValue();if(v instanceof String)edit.putString(row.getKey(),(String)v);else if(v instanceof Boolean)edit.putBoolean(row.getKey(),(Boolean)v);else if(v instanceof Long)edit.putLong(row.getKey(),(Long)v);else if(v instanceof Integer)edit.putInt(row.getKey(),(Integer)v);}edit.commit();}
 String shell(String command)throws Exception{try(ParcelFileDescriptor descriptor=getUiAutomation().executeShellCommand(command);InputStream input=new ParcelFileDescriptor.AutoCloseInputStream(descriptor);ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] buffer=new byte[1024];int count;while((count=input.read(buffer))!=-1)output.write(buffer,0,count);return output.toString("UTF-8");}}
 boolean locked(){return ((KeyguardManager)context.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardLocked();}
 void await(java.util.concurrent.Callable<Boolean> condition,String message)throws Exception{long until=SystemClock.elapsedRealtime()+7000;while(SystemClock.elapsedRealtime()<until){if(condition.call())return;SystemClock.sleep(100);}check(false,message);}
 Object unlocking()throws Exception{final Object[] result={null};runOnMainSync(()->{try{Field field=activity.getClass().getDeclaredField("unlockAction");field.setAccessible(true);result[0]=field.get(activity);}catch(Exception failure){throw new RuntimeException(failure);}});return result[0];}
 void lock()throws Exception{shell("input keyevent 223");SystemClock.sleep(400);shell("input keyevent 224");await(()->locked(),"emulator locks before secure answer test");}
 void answer()throws Exception{await(()->activity.hasWindowFocus(),"private ring regains focus before user action");runOnMainSync(()->{View button=find(activity.getWindow().getDecorView(),"Answer call");check(button!=null,"native answer present");button.performClick();});SystemClock.sleep(500);}
 void fullScreenFallback()throws Exception{
  if(Build.VERSION.SDK_INT<34)return;
  String operation=shell("cmd appops get "+context.getPackageName()+" USE_FULL_SCREEN_INTENT");
  java.util.regex.Matcher mode=java.util.regex.Pattern.compile("USE_FULL_SCREEN_INTENT: (allow|ignore|deny|default|foreground)").matcher(operation);
  String previous=mode.find()?mode.group(1):"default";
  NotificationManager manager=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
  try{
   shell("cmd appops set "+context.getPackageName()+" USE_FULL_SCREEN_INTENT ignore");
   check(!manager.canUseFullScreenIntent(),"fixture has denied full-screen access");
   Object envelope=incoming();Notification fallback=(Notification)call("notification",context,envelope,null);
   check(fallback!=null&&fallback.fullScreenIntent!=null,"denied full-screen access retains intent for Android lock-screen heads-up fallback");
   check(fallback.actions!=null&&fallback.actions.length==2,"fallback keeps Answer and Decline");
   check(fallback.getTimeoutAfter()>0&&fallback.getTimeoutAfter()<=90_000,"fallback remains bounded by live call expiry");
  }finally{shell("cmd appops set "+context.getPackageName()+" USE_FULL_SCREEN_INTENT "+previous);}
 }
 void awaitTestPin()throws Exception{await(()->{if(!locked())return true;android.view.accessibility.AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();return root!=null&&!root.findAccessibilityNodeInfosByViewId("com.android.systemui:id/pinEntry").isEmpty();},"system PIN entry is ready");}
 void enterTestPin()throws Exception{awaitTestPin();if(!locked())return;shell("input text "+TEST_PIN);shell("input keyevent 66");await(()->!locked(),"correct test credential unlocks through Android");}
 void secureChecks(ActivityMonitor monitor)throws Exception{
  KeyguardManager manager=(KeyguardManager)context.getSystemService(Context.KEYGUARD_SERVICE);android.accessibilityservice.AccessibilityServiceInfo info=getUiAutomation().getServiceInfo();info.flags|=android.accessibilityservice.AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;getUiAutomation().setServiceInfo(info);
  check(!manager.isKeyguardSecure(),"secure smoke refuses to change an existing device credential");
  shell("locksettings set-pin "+TEST_PIN);testPinCreated=true;await(()->manager.isKeyguardSecure(),"temporary emulator PIN created");
  nextRing();lock();activity=launch();int launches=monitor.getHits();answer();check(unlocking()!=null,"Answer waits for system credential");check(pending()==null,"locked pending cannot expose Answer/Open");check(monitor.getHits()==launches,"MainActivity never launches before unlock");
  shell("input keyevent 4");await(()->unlocking()==null,"cancelled system unlock returns to the original ring");check(monitor.getHits()==launches,"cancelled unlock never launches or accepts");
  JSONObject cancelled=new JSONObject(context.getSharedPreferences("binzo-incoming-calls-v1",0).getString("ring:"+CALL,"{}"));check(!cancelled.has("decision"),"cancelled unlock leaves no remembered Answer");
  await(()->activity.hasWindowFocus(),"ring regains focus after cancelled system UI");runOnMainSync(()->manager.requestDismissKeyguard(activity,null));SystemClock.sleep(700);enterTestPin();SystemClock.sleep(300);check(monitor.getHits()==launches,"unrelated later unlock cannot replay the cancelled Answer");
  lock();final int expectedLaunches=launches+1;answer();enterTestPin();await(()->monitor.getHits()==expectedLaunches,"one native launch after successful system unlock");releaseLaunch();check(pending()!=null&&pending().get("action").equals("answer"),"same Answer is published after unlock without another tap");call("clear",context,pending().get("actionId"));
  // Each cold Answer starts a new window while Android is transitioning out of
  // sleep. Repeat to expose a keyguard request racing the initial occlusion.
  for(int attempt=0;attempt<3;attempt++){
   nextRing();lock();activity=launch("answer");final int beforeCold=monitor.getHits();await(()->unlocking()!=null,"cold notification Answer retains its explicit choice while the window becomes visible");check(pending()==null&&monitor.getHits()==beforeCold,"cold Answer cannot launch or publish before authentication");enterTestPin();await(()->monitor.getHits()==beforeCold+1,"cold Answer hands off once after Android authentication");releaseLaunch();check(pending()!=null&&pending().get("action").equals("answer"),"cold Answer needs no second app tap");call("clear",context,pending().get("actionId"));
  }
  nextRing();lock();activity=launch("answer");launches=monitor.getHits();await(()->unlocking()!=null,"cold notification Answer waits for resumed native activity");awaitTestPin();notifyCall("dismiss",context,CALL);waitForIdleSync();shell("wm dismiss-keyguard");enterTestPin();SystemClock.sleep(400);check(monitor.getHits()==launches,"call ended during unlock cannot accept after authentication");check(pending()==null,"terminal unlock leaves no pending action");
 }
 @Override public void onStart(){Bundle result=new Bundle();int outcome=Activity.RESULT_OK;Map<SharedPreferences,Map<String,?>> backups=new HashMap<>();try{
  context=getTargetContext();check(!((KeyguardManager)context.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardSecure(),"secure smoke refuses any existing device credential");shell("input keyevent 224");shell("wm dismiss-keyguard");await(()->!locked(),"unsecured emulator is unlocked for baseline smoke");ClassLoader loader=context.getClassLoader();callsClass=loader.loadClass(context.getPackageName()+".BinzoIncomingCalls");calls=callsClass.getField("INSTANCE").get(null);notificationsClass=loader.loadClass(context.getPackageName()+".BinzoNotifications");notifications=notificationsClass.getField("INSTANCE").get(null);
  for(String name:new String[]{"binzo-notifications-v1","binzo-incoming-calls-v1","binzo-ended-calls-v1"}){SharedPreferences prefs=context.getSharedPreferences(name,0);backups.put(prefs,new HashMap<>(prefs.getAll()));prefs.edit().clear().commit();}
  context.getSharedPreferences("binzo-notifications-v1",0).edit().putString("owner",OWNER).putBoolean("enabled",true).putBoolean("calls",true).commit();
  ActivityMonitor mainMonitor=addMonitor(context.getPackageName()+".MainActivity",new ActivityResult(Activity.RESULT_CANCELED,null),true);
  fullScreenFallback();
  Notification notice=(Notification)call("notification",context,incoming(),null);check(notice!=null,"valid incoming call builds");check(notice.category.equals(Notification.CATEGORY_CALL),"call category");check(notice.actions.length==2,"native Answer/Decline actions");check(notice.extras.getString(Notification.EXTRA_TEMPLATE).contains("CallStyle"),"Android31+ CallStyle");check(notice.contentIntent!=null&&!notice.contentIntent.equals(notice.fullScreenIntent),"body profile intent stays distinct from full-screen ring");
  activity=launch();check(!activity.isFinishing(),"ring appears without MainActivity");capture();Map<?,?> opened=pending();check(opened!=null&&opened.get("action").equals("open"),"open action queued");String old=(String)opened.get("actionId");
  check((Boolean)call("queue",context,CALL,OWNER,"answer"),"answer queued");String next=(String)pending().get("actionId");check(!old.equals(next),"explicit action has new id");call("clear",context,old);check(pending().get("actionId").equals(next),"old ack preserves newer answer");call("clear",context,next);check(pending()==null,"matching ack clears");
  check(!(Boolean)call("queue",context,CALL,OWNER,"open"),"late open cannot recreate acknowledged answer");check(!(Boolean)call("queue",context,CALL,OWNER,"answer"),"late answer cannot create a second handoff");check(call("notification",context,incoming(),null)==null,"acknowledged answer suppresses repeated incoming FCM");
  reopen();check(activity.isFinishing(),"stale full-screen open closes instead of showing Answer again");
  nextRing();
  check((Boolean)call("queue",context,CALL,OWNER,"answer",false),"native answer staged for app launch");check(pending()==null,"JS pending query cannot consume answer before lock-screen launch hook");call("clear",context,old);
  releaseLaunch();check(pending()!=null&&pending().get("action").equals("answer"),"launch hook releases answer on locked or unlocked devices");call("clear",context,pending().get("actionId"));
  nextRing();activity=launch();String gestureOpen=(String)pending().get("actionId");
  runOnMainSync(()->{View answer=find(activity.getWindow().getDecorView(),"Answer call");check(answer!=null,"answer button visible");float distance=100*context.getResources().getDisplayMetrics().density;gesture(answer,distance,true);});waitForIdleSync();check(pending().get("actionId").equals(gestureOpen)&&pending().get("action").equals("open"),"cancelled swipe does not answer");
  runOnMainSync(()->gesture(find(activity.getWindow().getDecorView(),"Answer call"),-100*context.getResources().getDisplayMetrics().density,false));waitForIdleSync();check(pending().get("actionId").equals(gestureOpen)&&pending().get("action").equals("open"),"downward swipe does not answer");
  runOnMainSync(()->gesture(find(activity.getWindow().getDecorView(),"Answer call"),100*context.getResources().getDisplayMetrics().density,false));waitForIdleSync();releaseLaunch();check(pending().get("action").equals("answer"),"upward native answer swipe routes explicit choice beyond button bounds");
  int beforeAnswerReplay=mainMonitor.getHits();reopen();check(mainMonitor.getHits()==beforeAnswerReplay+1,"replayed open resumes the existing answer directly");releaseLaunch();check(pending().get("action").equals("answer"),"replayed open cannot downgrade answer");
  call("clear",context,pending().get("actionId"));
  nextRing();activity=launch();runOnMainSync(()->find(activity.getWindow().getDecorView(),"Decline call").performClick());waitForIdleSync();check(pending().get("action").equals("decline"),"native decline routes explicit choice");
  int beforeDeclineReplay=mainMonitor.getHits();reopen();check(mainMonitor.getHits()==beforeDeclineReplay,"a replayed declined call does not launch the app or over-lock flow");check(pending().get("action").equals("decline"),"replayed open preserves decline");
  notifyCall("dismiss",context,CALL);waitForIdleSync();check(pending()==null,"terminal notification clears queued choice");check(call("notification",context,incoming(),null)==null,"ended tombstone suppresses replay");
  nextRing();activity=launch();check(pending()!=null&&pending().get("action").equals("open"),"profile fixture owns only an incidental Open");
  call("openProfile",context,CALL,OWNER);waitForIdleSync();check(pending()==null,"profile tap clears only the Open overlay");check(activity.isFinishing(),"profile tap closes the native ringing overlay");check(call("current",context,CALL,OWNER)!=null,"profile tap preserves the live unanswered call");
  check((Boolean)call("queue",context,CALL,OWNER,"answer"),"Answer still works after viewing caller profile");String profileAnswer=(String)pending().get("actionId");call("openProfile",context,CALL,OWNER);waitForIdleSync();check(pending()!=null&&pending().get("actionId").equals(profileAnswer),"body tap never clears an explicit Answer");call("clear",context,profileAnswer);
  secureChecks(mainMonitor);
  result.putString("stream","PASS native incoming UI: denied full-screen access retains fallback intent/actions/timeout, CallStyle actions, immediate private ring screen, exact acknowledgments, gesture routing, terminal replay protection, and real Android secure unlock success/cancellation/terminal cancellation.\\n");
 }catch(Throwable failure){StringWriter out=new StringWriter();failure.printStackTrace(new PrintWriter(out));result.putString("stream",out.toString());outcome=Activity.RESULT_CANCELED;}finally{if(activity!=null)runOnMainSync(()->activity.finish());if(testPinCreated)try{shell("locksettings clear --old "+TEST_PIN);await(()->!((KeyguardManager)context.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardSecure(),"temporary emulator PIN removed");shell("input keyevent 224");shell("wm dismiss-keyguard");}catch(Throwable cleanup){result.putString("stream",result.getString("stream","")+"Temporary emulator PIN cleanup failed: "+cleanup.getClass().getSimpleName());outcome=Activity.RESULT_CANCELED;}for(Map.Entry<SharedPreferences,Map<String,?>> row:backups.entrySet())restore(row.getKey(),row.getValue());}finish(outcome,result);}
}`;
try {
  const connected = run(adb, ['devices']);assert.ok(connected.includes(serial + '\tdevice'), 'Requested emulator must be connected');
  const manifest = path.join(temp, 'AndroidManifest.xml'), java = path.join(temp, 'Smoke.java'), classes = path.join(temp, 'classes'), dex = path.join(temp, 'dex');fs.mkdirSync(classes);fs.mkdirSync(dex);
  fs.writeFileSync(java, source);
  fs.writeFileSync(manifest, '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.binzolive.ringsmoke"><uses-sdk android:minSdkVersion="31" android:targetSdkVersion="36"/><application android:debuggable="true" android:label="Native ring smoke"/><instrumentation android:name="com.binzolive.ringsmoke.Smoke" android:targetPackage="com.aurora.liveapp"/></manifest>');
  run(path.join(javaBin, 'javac.exe'), ['-source', '8', '-target', '8', '-classpath', androidJar, '-d', classes, java]);
  const jar = path.join(temp, 'classes.jar');run(path.join(javaBin, 'jar.exe'), ['cf', jar, '-C', classes, '.']);
  run(path.join(javaBin, 'java.exe'), ['-cp', path.join(build, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--lib', androidJar, '--min-api', '31', '--output', dex, jar]);
  const unsigned = path.join(temp, 'unsigned.apk'), apk = path.join(temp, 'smoke.apk');
  run(path.join(build, 'aapt.exe'), ['package', '-f', '-M', manifest, '-I', androidJar, '-F', unsigned]);
  run(path.join(build, 'aapt.exe'), ['add', unsigned, 'classes.dex'], { cwd: dex });
  run(path.join(javaBin, 'java.exe'), ['-jar', path.join(build, 'lib/apksigner.jar'), 'sign', '--ks', path.join(root, 'android/app/debug.keystore'), '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', apk, unsigned]);
  run(adb, ['-s', serial, 'install', '-r', path.join(root, 'android/app/build/outputs/apk/debug/app-debug.apk')]);
  run(adb, ['-s', serial, 'install', '-r', apk]);
  const output = run(adb, ['-s', serial, 'shell', 'am', 'instrument', '-w', '-r', 'com.binzolive.ringsmoke/com.binzolive.ringsmoke.Smoke'], { timeout: 90_000 });process.stdout.write(output);
  assert.match(output, /PASS native incoming UI/);assert.match(output, /INSTRUMENTATION_CODE: -1/);
  const screenshot = run(adb, ['-s', serial, 'exec-out', 'run-as', 'com.aurora.liveapp', 'cat', 'cache/binzo-native-ring-smoke.png'], { encoding: null });
  fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });fs.writeFileSync(path.join(root, 'artifacts/native-incoming-call.png'), screenshot);
} finally {
  spawnSync(adb, ['-s', serial, 'uninstall', 'com.binzolive.ringsmoke'], { encoding: 'utf8', windowsHide: true });
  assert.ok(path.resolve(temp).startsWith(path.resolve(os.tmpdir()) + path.sep));fs.rmSync(temp, { recursive: true, force: true });
}
