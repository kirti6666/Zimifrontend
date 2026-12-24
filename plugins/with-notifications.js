const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withMainActivity, withMainApplication, withDangerousMod, withAppBuildGradle } = require('expo/config-plugins');
// A call answered or opened on a locked phone shows the app over the lock
// screen for that call (cold start: onCreate; warm singleTask: onNewIntent).
const LOCK_SCREEN_HOOK = 'BinzoIncomingCalls.showOverLockScreen(this, intent)';
function configureMainActivity(source) {
  if (source.includes(LOCK_SCREEN_HOOK)) return source;
  const create = /super\.onCreate\((?:null|savedInstanceState)\)\n(\s*)\}/;
  if (!create.test(source) || /override fun onNewIntent\(/.test(source))
    throw new Error('Lock-screen calls require the Kotlin MainActivity onCreate without its own onNewIntent.');
  return source.replace(create, (line, indent) => `${line.slice(0, line.lastIndexOf('\n'))}\n    ${LOCK_SCREEN_HOOK}\n${indent}}\n\n` +
    `  override fun onNewIntent(intent: android.content.Intent) {\n    super.onNewIntent(intent)\n    ${LOCK_SCREEN_HOOK}\n  }`);
}
function configureGradle(source) {
  if (source.includes('// Binzo notification delegate dependencies')) return source;
  // Match the existing, pinned Expo 57 implementation dependencies; these are
  // required on the app compile classpath when subclassing its public hooks.
  return source + '\n// Binzo notification delegate dependencies\ndependencies {\n    implementation("com.google.firebase:firebase-messaging:25.0.1")\n    implementation("io.github.lukmccall.pika:pika-api:0.3.2")\n}\n';
}
function registerPackage(source) {
  if (source.includes('add(BinzoNotificationsPackage())')) return source;
  const anchor = /PackageList\(this\)\.packages\.apply\s*\{/;
  if (!anchor.test(source)) throw new Error('Native notifications require the Kotlin MainApplication package list.');
  return source.replace(anchor, '$&\n          add(BinzoNotificationsPackage())');
}
// Manufacturer auto-launch screens opened by BinzoCallAlerts.kt. Android 11+
// can only resolve another app's activity when its package is declared here.
const AUTOSTART_PACKAGES = ['com.miui.securitycenter', 'com.coloros.safecenter', 'com.oplus.safecenter', 'com.oppo.safe', 'com.coloros.oppoguardelf',
  'com.oneplus.security', 'com.vivo.permissionmanager', 'com.iqoo.secure', 'com.huawei.systemmanager', 'com.hihonor.systemmanager',
  'com.samsung.android.lool', 'com.asus.mobilemanager', 'com.letv.android.letvsafe', 'com.transsion.phonemaster'];
const EXPO_FCM_SERVICE = 'expo.modules.notifications.service.ExpoFirebaseMessagingService';
function configureManifest(manifest) {
  manifest.$ ||= {};manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
  manifest['uses-permission'] ||= [];
  // Full-screen call screens, and (direct APK only) the system "stop optimizing
  // battery" dialog that keeps FCM call alerts deliverable while the app is closed.
  // Google Play allows that dialog only for a few app types, so the Play build
  // opens the battery settings list instead.
  const play = process.env.EXPO_PUBLIC_DISTRIBUTION === 'play';
  for (const name of ['android.permission.USE_FULL_SCREEN_INTENT', ...(play ? [] : ['android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'])])
    if (!manifest['uses-permission'].some(permission => permission.$?.['android:name'] === name)) manifest['uses-permission'].push({ $: { 'android:name': name } });
  manifest.queries ||= [{}];
  const queries = manifest.queries[0];queries.package ||= [];
  for (const name of AUTOSTART_PACKAGES) if (!queries.package.some(entry => entry.$?.['android:name'] === name)) queries.package.push({ $: { 'android:name': name } });
  const app = manifest.application?.[0];if (!app) throw new Error('Native notifications require an Android application.');
  // FCM's own service rings a call before Expo's receiver broadcasts run.
  app.service ||= [];
  if (!app.service.some(service => service.$?.['android:name'] === EXPO_FCM_SERVICE)) app.service.push({ $: { 'android:name': EXPO_FCM_SERVICE, 'tools:node': 'remove' } });
  if (!app.service.some(service => service.$?.['android:name'] === '.BinzoFirebaseMessagingService')) app.service.push({
    $: { 'android:name': '.BinzoFirebaseMessagingService', 'android:exported': 'false' },
    'intent-filter': [{ action: [{ $: { 'android:name': 'com.google.firebase.MESSAGING_EVENT' } }] }],
  });
  app.activity ||= [];
  if (!app.activity.some(activity => activity.$?.['android:name'] === '.BinzoIncomingCallActivity')) app.activity.push({ $: {
    'android:name': '.BinzoIncomingCallActivity', 'android:exported': 'false', 'android:launchMode': 'singleTop',
    'android:excludeFromRecents': 'true', 'android:showWhenLocked': 'true', 'android:turnScreenOn': 'true',
    'android:taskAffinity': '${applicationId}.incomingcall', 'android:theme': '@android:style/Theme.Material.NoActionBar',
  } });
  app.receiver ||= [];
  const original = 'expo.modules.notifications.service.NotificationsService';
  if (!app.receiver.some(receiver => receiver.$?.['android:name'] === original)) app.receiver.push({ $: { 'android:name': original, 'tools:node': 'remove' } });
  if (!app.receiver.some(receiver => receiver.$?.['android:name'] === '.BinzoNotificationsService')) app.receiver.push({
    $: { 'android:name': '.BinzoNotificationsService', 'android:enabled': 'true', 'android:exported': 'false' },
    'intent-filter': [{ $: { 'android:priority': '1' }, action: ['expo.modules.notifications.NOTIFICATION_EVENT','android.intent.action.BOOT_COMPLETED','android.intent.action.REBOOT','android.intent.action.QUICKBOOT_POWERON','com.htc.intent.action.QUICKBOOT_POWERON','android.intent.action.MY_PACKAGE_REPLACED'].map(name => ({ $: { 'android:name': name } })) }],
  });return manifest;
}
function writeNativeFiles(projectRoot, androidRoot, packageName) {
  if (!/^[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)+$/.test(packageName)) throw new Error('Native notifications require a valid Android package.');
  const target = path.join(androidRoot, 'app/src/main/java', ...packageName.split('.'));fs.mkdirSync(target, { recursive: true });
  for (const name of NATIVE_FILES) fs.writeFileSync(path.join(target, name), fs.readFileSync(path.join(projectRoot, 'plugins/android', name), 'utf8').replaceAll('__PACKAGE__', packageName));
  // Call/answer glyphs for the native ring screen and pre-Android 12 call actions.
  const drawables = path.join(androidRoot, 'app/src/main/res/drawable');fs.mkdirSync(drawables, { recursive: true });
  for (const name of NATIVE_DRAWABLES) fs.copyFileSync(path.join(projectRoot, 'plugins/android/res/drawable', name), path.join(drawables, name));
}
const NATIVE_FILES = ['BinzoNotifications.kt','BinzoNotificationPolicy.kt','BinzoIncomingCalls.kt','BinzoCallRinging.kt','BinzoCallAlerts.kt'];
const NATIVE_DRAWABLES = ['binzo_call.xml','binzo_call_end.xml','binzo_videocam.xml'];
module.exports = config => {
  config = withAndroidManifest(config, mod => { configureManifest(mod.modResults.manifest);return mod; });
  config = withMainApplication(config, mod => { mod.modResults.contents = registerPackage(mod.modResults.contents);return mod; });
  config = withMainActivity(config, mod => {
    if (mod.modResults.language !== 'kt') throw new Error('Lock-screen calls require a Kotlin MainActivity.');
    mod.modResults.contents = configureMainActivity(mod.modResults.contents);return mod;
  });
  config = withAppBuildGradle(config, mod => { mod.modResults.contents = configureGradle(mod.modResults.contents);return mod; });
  return withDangerousMod(config, ['android', async mod => { writeNativeFiles(mod.modRequest.projectRoot, mod.modRequest.platformProjectRoot, mod.android.package);return mod; }]);
};
Object.assign(module.exports, { registerPackage, configureManifest, configureMainActivity, configureGradle, writeNativeFiles, AUTOSTART_PACKAGES, NATIVE_FILES, NATIVE_DRAWABLES });
