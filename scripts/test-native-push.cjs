/* Native boundary and real Kotlin envelope-policy checks. No FCM/device/network use. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const plugin = require('../plugins/with-notifications');
const root = path.resolve(__dirname, '..'), owner = '507f1f77bcf86cd799439011', call = '507f1f77bcf86cd799439012';
const plain = value => JSON.parse(JSON.stringify(value));
function wrapper(osName = 'android', available = true, prepare = true) {
  const calls = [], native = { protocol: 'binzo.push.v1', ...(prepare ? { prepareAccount: async id => calls.push(['prepare', id]), releaseLockScreenCall: id => calls.push(['release', id]) } : {}), setAccount: async (...args) => calls.push(['account', ...plain(args)]), setActiveConversation: async (...args) => calls.push(['conversation', ...plain(args)]), dismissCall: async id => calls.push(['dismiss', id]) };
  const cache = new Map();
  const load = relative => {
    const filename = path.resolve(root, relative);if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };cache.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const requireMock = name => name === 'react-native' ? { Platform: { OS: osName }, NativeModules: available ? { BinzoNotifications: native } : {} } : load(path.relative(root, path.resolve(path.dirname(filename), name + '.ts')));
    vm.runInNewContext(code, { module, exports: module.exports, require: requireMock, console });return module.exports;
  };
  return { api: load('src/native-push-notifications.ts'), calls };
}
function jar(group, artifact, version) {
  const folder = path.join(process.env.GRADLE_USER_HOME || path.join(os.homedir(), '.gradle'), 'caches/modules-2/files-2.1', group, artifact, version);
  assert.ok(fs.existsSync(folder), `Run the Android Gradle build first to cache ${artifact}:${version}`);
  const expected = `${artifact}-${version}.jar`;
  for (const hash of fs.readdirSync(folder)) for (const file of fs.readdirSync(path.join(folder, hash))) if (file === expected) return path.join(folder, hash, file);
  throw new Error(`Missing cached ${artifact}:${version}`);
}
(async () => {
  const h = wrapper();assert.equal(h.api.pushDeliveryProtocol(), 'binzo.push.v1');
  await h.api.syncPushAccount(owner);assert.deepEqual(h.calls[0], ['prepare', owner], 'Cold restoration preserves only native-confirmed same-owner settings');
  await h.api.syncPushAccount(owner, { pushNotifications: true, notificationPreferences: { calls: true, messages: false, earningsAlerts: false } });
  assert.equal(h.calls[1][1], owner);assert.equal(h.calls[1][2], true);assert.equal(h.calls[1][3].messages, false);assert.equal('quietHours' in h.calls[1][3], false);
  await h.api.syncPushAccount(null);assert.deepEqual(h.calls[2], ['prepare', null]);
  await h.api.syncPushAccount(owner, { pushNotifications: false });assert.equal(h.calls.at(-1)[0], 'account');assert.equal(h.calls.at(-1)[2], false, 'Explicit opt-out must replace saved settings');
  await h.api.syncPushAccount('invalid');assert.deepEqual(h.calls.at(-1), ['prepare', null]);
  const legacy = wrapper('android', true, false);await legacy.api.syncPushAccount(owner);assert.equal(legacy.calls[0][0], 'account');assert.equal(legacy.calls[0][2], false, 'Older native modules retain their safe compatibility path');
  await h.api.dismissIncomingCallNotification(call);await h.api.dismissIncomingCallNotification('invalid');assert.deepEqual(h.calls.at(-1), ['dismiss', call]);
  await h.api.syncPushConversation(owner, call);assert.deepEqual(h.calls.at(-1), ['conversation', owner, call]);
  await h.api.syncPushConversation(owner, 'invalid');assert.deepEqual(h.calls.at(-1), ['conversation', null, null]);
  await h.api.syncPushConversation(null, call);assert.deepEqual(h.calls.at(-1), ['conversation', null, null]);
  for (const fixture of [wrapper('ios'), wrapper('android', false)]) { assert.equal(fixture.api.pushDeliveryProtocol(), undefined);await fixture.api.syncPushAccount(owner);assert.deepEqual(fixture.calls, []); }
  const manifest = { application: [{ $: {} }] };plugin.configureManifest(manifest);plugin.configureManifest(manifest);
  assert.equal(manifest.application[0].receiver.length, 2);assert.equal(manifest.application[0].receiver[0].$['tools:node'], 'remove');
  const receiver = manifest.application[0].receiver[1];assert.equal(receiver.$['android:exported'], 'false');assert.ok(receiver['intent-filter'][0].action.some(action => action.$['android:name'] === 'expo.modules.notifications.NOTIFICATION_EVENT'));
  assert.deepEqual(manifest['uses-permission'].map(item => item.$['android:name']), ['android.permission.USE_FULL_SCREEN_INTENT', 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'],
    'Only the full-screen call and battery-exemption request permissions are added');
  // FCM's own service rings a call: Expo's service is replaced, exactly once.
  const services = manifest.application[0].service;
  assert.deepEqual(services.map(item => [item.$['android:name'], item.$['tools:node'] ?? null]), [['expo.modules.notifications.service.ExpoFirebaseMessagingService', 'remove'], ['.BinzoFirebaseMessagingService', null]]);
  assert.equal(services[1].$['android:exported'], 'false');
  assert.deepEqual(services[1]['intent-filter'][0].action.map(action => action.$['android:name']), ['com.google.firebase.MESSAGING_EVENT']);
  // Manufacturer auto-launch screens must be visible to Android 11+ package queries.
  assert.deepEqual(manifest.queries[0].package.map(item => item.$['android:name']), plugin.AUTOSTART_PACKAGES);
  const kotlinAlerts = fs.readFileSync(path.join(root, 'plugins/android/BinzoCallAlerts.kt'), 'utf8');
  for (const name of plugin.AUTOSTART_PACKAGES) assert.ok(kotlinAlerts.includes(`"${name}/`), `${name} is queried only for a screen BinzoCallAlerts opens`);
  assert.equal(manifest.application[0].activity.length, 1, 'The native ringing activity is registered once');
  const incoming = manifest.application[0].activity[0].$;
  assert.equal(incoming['android:name'], '.BinzoIncomingCallActivity');assert.equal(incoming['android:exported'], 'false');
  assert.equal(incoming['android:showWhenLocked'], 'true');assert.equal(incoming['android:turnScreenOn'], 'true');assert.equal(incoming['android:excludeFromRecents'], 'true');
  const application = plugin.registerPackage('PackageList(this).packages.apply {\n}');assert.equal(plugin.registerPackage(application), application);
  const gradle = plugin.configureGradle('dependencies {}');assert.equal(plugin.configureGradle(gradle), gradle);
  // A call answered on a locked phone shows the app over the lock screen for that call only.
  h.api.releaseLockScreenCall(call);assert.deepEqual(h.calls.at(-1), ['release', call]);
  h.api.releaseLockScreenCall();assert.deepEqual(h.calls.at(-1), ['release', null]);
  const released = h.calls.length;h.api.releaseLockScreenCall('invalid');assert.equal(h.calls.length, released, 'Malformed call IDs never reach native');
  assert.doesNotThrow(() => legacy.api.releaseLockScreenCall(call), 'Older native modules without the method are ignored');
  const template = 'class MainActivity : ReactActivity() {\n  override fun onCreate(savedInstanceState: Bundle?) {\n    SplashScreenManager.registerOnActivity(this)\n    super.onCreate(null)\n  }\n\n  override fun getMainComponentName(): String = "main"\n}\n';
  const activity = plugin.configureMainActivity(template);
  assert.equal(plugin.configureMainActivity(activity), activity, 'MainActivity wiring is idempotent');
  assert.equal(activity.split('BinzoIncomingCalls.showOverLockScreen(this, intent)').length - 1, 2, 'Cold (onCreate) and warm (onNewIntent) launches are both handled');
  assert.match(activity, /super\.onCreate\(null\)\n    BinzoIncomingCalls\.showOverLockScreen\(this, intent\)\n  \}/);
  assert.match(activity, /override fun onNewIntent\(intent: android\.content\.Intent\) \{\n    super\.onNewIntent\(intent\)\n    BinzoIncomingCalls\.showOverLockScreen/);
  assert.throws(() => plugin.configureMainActivity('class MainActivity : ReactActivity() {}'), /onCreate/, 'An unexpected template fails the build instead of silently skipping');
  const kotlinCalls = fs.readFileSync(path.join(root, 'plugins/android/BinzoIncomingCalls.kt'), 'utf8');
  assert.match(kotlinCalls, /createNotificationResponseIntent\(context, notification,\s*NotificationAction\(NotificationResponse\.DEFAULT_ACTION_IDENTIFIER, null, true\)\)/, 'The call card body uses Expo person navigation');
  assert.match(kotlinCalls, /setContentIntent\(profile\)/);
  assert.match(kotlinCalls, /setFullScreenIntent\(open, true\)/, 'The existing full-screen ringing surface remains separate');
  assert.doesNotMatch(kotlinCalls, /canUseFullScreenIntent/, 'Android must receive the full-screen intent even when access is denied, so it can provide its lock-screen heads-up fallback');
  const profileTap = kotlinCalls.slice(kotlinCalls.indexOf('fun openProfile('), kotlinCalls.indexOf('@JvmOverloads'));
  assert.match(profileTap, /pending\.optString\("action"\) != "open"/);
  assert.doesNotMatch(profileTap, /dismiss\(|decision",|queue\(/, 'A body tap neither ends the call nor chooses Answer/Decline');
  const kotlinNotifications=fs.readFileSync(path.join(root,'plugins/android/BinzoNotifications.kt'),'utf8');
  const responseHook=kotlinNotifications.slice(kotlinNotifications.indexOf('override fun handleNotificationResponse('),kotlinNotifications.indexOf('override fun handleNotificationsDropped()'));
  assert.match(responseHook,/if \(response\.actionIdentifier == NotificationResponse\.DEFAULT_ACTION_IDENTIFIER\)\s*BinzoIncomingCalls\.openProfile[^\n]*\n\s*else BinzoNotifications\.closeRing/, 'A cold body tap keeps the native CallStyle Answer available without waiting for socket replay');
  assert.match(kotlinCalls, /if \(action != "decline"\) launch\.putExtra\(BinzoIncomingCalls\.OVER_LOCK, callId\)/, 'Only Answer/Open carries the unlock-verified handoff');
  assert.match(kotlinCalls, /it\.optString\("callId"\) == id &&\s*it\.optString\("actionId"\)\.isNotEmpty\(\) && valid\(activity, it, it\.optString\("action"\)\)/, 'Only the live owner-bound action queued by the ringing screen can show over the lock screen');
  assert.match(kotlinCalls, /if \(launchingAction == value\.optString\("actionId"\)\) return@synchronized null/, 'A concurrent JS pending query cannot acknowledge an action before native launch completes');
  assert.match(kotlinCalls, /queue\(this, callId, recipient, action, dispatch = action == "decline"\)/, 'Answer/Open defer JS delivery until the app launch hook; Decline keeps its existing delivery');
  const launchHook = kotlinCalls.slice(kotlinCalls.indexOf('fun showOverLockScreen('), kotlinCalls.indexOf('/** Retained for older JS bridges'));
  assert.ok(launchHook.indexOf('isLocked(activity)') < launchHook.indexOf('launchingAction = null'), 'A relock routes back to native authentication before queries/events can consume the answer');
  assert.doesNotMatch(launchHook, /setShowWhenLocked|showWhenLocked/, 'MainActivity never exposes private app screens over a secure lock');
  assert.match(launchHook, /main\.post \{ if \(pending\(activity\)\?\.get\("actionId"\) == action\.optString\("actionId"\)\) emit\(map\(action\)\) \}/, 'Only the still-current launch action is emitted after lock-screen setup');
  assert.match(kotlinCalls, /value\.optString\("action"\) != "decline" && isLocked\(context\)/, 'Pending Answer/Open cannot leak across process recreation while locked');
  assert.match(kotlinCalls, /override fun onDismissCancelled\(\) \{ completed\(false\) \}/, 'System unlock cancellation does not accept');
  assert.match(kotlinCalls, /revision != unlockRevision/, 'Late unlock callbacks cannot operate on a newer or terminal call');
  assert.match(kotlinCalls, /if \(!resumed \|\| !hasWindowFocus\(\) \|\| unlockStarted/, 'System unlock waits for the resumed, focused native window and only requests once');
  // The direct native foreground path relies on Expo not also presenting these
  // envelopes. An Expo upgrade changing that contract needs deliberate review.
  const expoHandler = fs.readFileSync(path.join(root, 'node_modules/expo-notifications/android/src/main/java/expo/modules/notifications/notifications/handling/NotificationsHandler.kt'), 'utf8');
  assert.match(expoHandler, /if \(content is RemoteNotificationContent && content\.isDataOnly\)\s*\{[^}]*return/s, 'Pinned Expo skips its JS presentation handler for foreground data-only notifications');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-native-push-'));
  try {
    plugin.writeNativeFiles(root, temp, 'com.example.push');
    const policy = path.join(temp, 'app/src/main/java/com/example/push/BinzoNotificationPolicy.kt');
    const main = path.join(temp, 'PolicyChecks.kt'), classes = path.join(temp, 'classes');
    fs.writeFileSync(main, `package com.example.push
fun main() {
 val now = 1_800_000_000_000L
 val owner = "${owner}"
 val call = "${call}"
 val swipe = BinzoNotificationPolicy.AnswerGesture(40f)
 swipe.begin(0, 100f, 200f);check(swipe.end(0, 105f, 140f))
 check(!swipe.end(0, 105f, 100f)) // A gesture only answers once.
 swipe.begin(0, 100f, 200f);check(!swipe.end(0, 100f, 200f)) // Tap stays on Android's click path.
 swipe.begin(0, 100f, 200f);check(!swipe.end(0, 100f, 170f)) // Small movement is not a swipe.
 swipe.begin(0, 100f, 200f);check(!swipe.end(0, 100f, 260f)) // Downward drag never answers.
 swipe.begin(0, 100f, 200f);check(!swipe.end(0, 200f, 150f)) // Horizontal drag never answers.
 swipe.begin(0, 100f, 200f);swipe.cancel();check(!swipe.end(0, 100f, 100f))
 swipe.begin(0, 100f, 200f);check(!swipe.end(1, 100f, 100f)) // Another finger cannot finish it.
 swipe.begin(3, 100f, 200f);check(swipe.end(3, 100f, 160f)) // Density-scaled threshold is inclusive.
 check(BinzoNotificationPolicy.preservesAccountPreferences(owner, owner))
 check(!BinzoNotificationPolicy.preservesAccountPreferences(owner, call))
 check(!BinzoNotificationPolicy.preservesAccountPreferences(null, owner))
 check(!BinzoNotificationPolicy.preservesAccountPreferences(owner, null))
 check(!BinzoNotificationPolicy.preservesAccountPreferences(null, null))
 check(!BinzoNotificationPolicy.preservesAccountPreferences("invalid", "invalid"))
 val tag = BinzoNotificationPolicy.callNotificationTag(owner, call)
 check(tag == "binzo.call:$owner:$call")
 check(tag == BinzoNotificationPolicy.callNotificationTag(owner, call))
 check(tag != BinzoNotificationPolicy.callNotificationTag(call, owner))
 check(BinzoNotificationPolicy.callNotificationTag(null, call) == null)
 check(BinzoNotificationPolicy.callNotificationTag(owner, "invalid") == null)
 val avatar = "https://images.example.test/caller.jpg?signature=one&expires=two"
 check(BinzoNotificationPolicy.callerAvatarUrl(avatar) == avatar)
 for (bad in listOf(null, "", "http://images.example.test/a.jpg", "file:///private/avatar.jpg", "https://user:secret@images.example.test/a.jpg", "https://images.example.test/a.jpg#fragment", "https://images.example.test/a b.jpg", "https://images.example.test/" + "a".repeat(2048))) check(BinzoNotificationPolicy.callerAvatarUrl(bad) == null)
 val expires = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.format(java.util.Date(now + 30_000))
 val data = mapOf("protocol" to "binzo.push.v1", "action" to "notify", "recipientId" to owner, "category" to "calls", "targetType" to "call", "targetId" to call, "expiresAt" to expires)
 fun valid(change: Map<String,String> = emptyMap(), account: String? = owner, enabled: Boolean = true, allowed: Set<String> = setOf("calls", "messages")) = BinzoNotificationPolicy.validate(data + change, account, enabled, allowed, now)
 check(valid()?.incoming == true)
 check(valid(account = null) == null)
 check(valid(account = call) == null)
 check(valid(enabled = false) == null)
 check(valid(allowed = emptySet()) == null)
 for (change in listOf(mapOf("protocol" to "bad"), mapOf("targetId" to "invalid"), mapOf("category" to "admin"), mapOf("expiresAt" to "bad"), mapOf("expiresAt" to "1970-01-01T00:00:00.000Z"), mapOf("expiresAt" to "2099-01-01T00:00:00.000Z"))) check(valid(change) == null)
 check(BinzoNotificationPolicy.validate(data - "expiresAt", owner, true, setOf("calls"), now) == null)
 val message = data + mapOf("category" to "messages", "targetType" to "thread")
 check(BinzoNotificationPolicy.validate(message, owner, true, setOf("messages"), now)?.incoming == false)
 check(BinzoNotificationPolicy.validate(message, owner, true, setOf("calls"), now) == null)
 val visible = BinzoNotificationPolicy.VisibleConversation()
 visible.set(owner, call);check(!visible.suppresses(message, owner))
 visible.foreground(true);visible.set(owner, call);check(visible.suppresses(message, owner))
 check(!visible.suppresses(message + mapOf("targetId" to owner), owner))
 check(!visible.suppresses(message + mapOf("recipientId" to call), owner))
 check(!visible.suppresses(data, owner));check(!visible.suppresses(message, call))
 visible.foreground(false);check(!visible.suppresses(message, owner))
 visible.set(owner, call);visible.foreground(true);check(!visible.suppresses(message, owner))
 visible.set(owner, call);check(visible.suppresses(message, owner))
 visible.clear();check(!visible.suppresses(message, owner))
 visible.set(owner, "invalid");check(!visible.suppresses(message, owner))
 val announcement = data + mapOf("category" to "announcements", "targetType" to "inbox")
 check(BinzoNotificationPolicy.validate(announcement, owner, true, emptySet(), now) != null)
 check(BinzoNotificationPolicy.validate(announcement, owner, false, setOf("announcements"), now) == null)
 check(BinzoNotificationPolicy.validate(announcement, call, true, emptySet(), now) == null)
 val ended = data + mapOf("action" to "call-ended", "expiresAt" to "1970-01-01T00:00:00.000Z")
 check(BinzoNotificationPolicy.validate(ended, owner, false, emptySet(), now)?.ended == true)
 check(BinzoNotificationPolicy.validate(ended, call, true, setOf("calls"), now) == null)
 check(BinzoNotificationPolicy.expiry("2026-02-30T12:00:00.000Z") == null)
 fun callAction(account: String? = owner, target: String? = call, recipient: String? = owner, action: String? = "answer", expiry: String? = expires, enabled: Boolean = true, calls: Boolean = true, ended: Long = 0L, at: Long = now) = BinzoNotificationPolicy.validCallAction(target, recipient, expiry, action, account, enabled, calls, ended, at)
 for (action in listOf("open", "answer", "decline")) check(callAction(action = action))
 check(!callAction(account = null));check(!callAction(account = call));check(!callAction(recipient = call))
 check(!callAction(target = "invalid"));check(!callAction(action = "accept-payment"));check(!callAction(enabled = false));check(!callAction(calls = false))
 check(!callAction(expiry = null));check(!callAction(expiry = "bad"));check(!callAction(expiry = "2099-01-01T00:00:00.000Z"))
 check(!callAction(ended = now + 1000));check(!callAction(at = now + 30_001));check(callAction(ended = now - 1))
 val terminal = mapOf("action" to "ended", "callId" to call, "recipientId" to owner)
 check(BinzoNotificationPolicy.terminalCallAction(call, owner, call) == terminal)
 check(BinzoNotificationPolicy.terminalCallAction(call, owner, null) == terminal)
 check(BinzoNotificationPolicy.terminalCallAction(call, owner, owner) == null)
 check(BinzoNotificationPolicy.terminalCallAction(null, owner, call) == null)
 check(BinzoNotificationPolicy.terminalCallAction(call, "invalid", null) == null)
 println("PASS actual Kotlin policy: recipient, category/master prefs, mandatory call expiry, malformed/stale targets, messages, announcements and terminal controls")
}`);
    const stdlib = jar('org.jetbrains.kotlin', 'kotlin-stdlib', '2.1.20');
    const compiler = [jar('org.jetbrains.kotlin', 'kotlin-compiler-embeddable', '2.1.20'), stdlib, jar('org.jetbrains.kotlin', 'kotlin-script-runtime', '2.1.20'), jar('org.jetbrains.kotlin', 'kotlin-reflect', '1.6.10'), jar('org.jetbrains.kotlin', 'kotlin-daemon-embeddable', '2.1.20'), jar('org.jetbrains.intellij.deps', 'trove4j', '1.0.20200330'), jar('org.jetbrains.kotlinx', 'kotlinx-coroutines-core-jvm', '1.8.0'), jar('org.jetbrains', 'annotations', '13.0')];
    const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') : 'java';
    const compile = spawnSync(java, ['-cp', compiler.join(path.delimiter), 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-no-reflect', '-classpath', stdlib, '-d', classes, policy, main], { encoding: 'utf8' });
    assert.equal(compile.status, 0, compile.stdout + compile.stderr);
    const run = spawnSync(java, ['-cp', [classes, stdlib].join(path.delimiter), 'com.example.push.PolicyChecksKt'], { encoding: 'utf8' });assert.equal(run.status, 0, run.stdout + run.stderr);process.stdout.write(run.stdout);
    console.log('PASS native push wrapper/plugin: capability negotiation, owner/category/action/expiry/tombstone guards, safe dismissal, private lock-screen call activity and idempotent native wiring');
  } finally { assert.ok(path.resolve(temp).startsWith(path.resolve(os.tmpdir()) + path.sep));fs.rmSync(temp, { recursive: true, force: true }); }
})().catch(error => { console.error(error);process.exitCode = 1; });
