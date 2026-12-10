/* Real Android WebView CacheStorage check at the RN shell's exact origin.
   Run: node scripts/test-gift-web-cache-device.cjs <adb-serial>
   Builds a disposable instrumentation APK; the installed app is not touched.
   Allows 3s for Chromium's asynchronous disk commit before process restart. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const serial = process.argv[2];
assert.ok(serial, 'Pass a connected Android device serial');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'AppData/Local/Android/Sdk');
const build = path.join(sdk, 'build-tools/36.0.0');
const androidJar = path.join(sdk, 'platforms/android-36/android.jar');
const javaBin = path.join(process.env.JAVA_HOME || 'C:/Program Files/Microsoft/jdk-17.0.20.101-hotspot', 'bin');
const exe = name => name + (process.platform === 'win32' ? '.exe' : '');
const adb = path.join(sdk, 'platform-tools', exe('adb'));
const testPackage = 'com.binzolive.giftwebcachesmoke';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-web-cache-smoke-'));
let installed = false;
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, timeout: 60000, ...options });
  assert.equal(result.status, 0, `${path.basename(command)}: ${result.error || ''}\n${result.stdout || ''}${result.stderr || ''}`);
  return result.stdout;
}
try {
  assert.ok(run(adb, ['devices']).split(/\r?\n/).some(line => line.startsWith(serial + '\tdevice')), 'Device must be connected');
  const classes = path.join(temp, 'classes'), dex = path.join(temp, 'dex');
  fs.mkdirSync(classes); fs.mkdirSync(dex);
  run(path.join(javaBin, exe('javac')), ['-source', '11', '-target', '11', '-nowarn', '-classpath', androidJar, '-d', classes,
    path.join(__dirname, 'fixtures/GiftWebCacheSmoke.java')]);
  const jar = path.join(temp, 'test.jar');
  run(path.join(javaBin, exe('jar')), ['cf', jar, '-C', classes, '.']);
  run(path.join(javaBin, exe('java')), ['-cp', path.join(build, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--lib', androidJar,
    '--min-api', '24', '--output', dex, jar]);
  const manifest = path.join(temp, 'AndroidManifest.xml');
  fs.writeFileSync(manifest, `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${testPackage}"><uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36"/><uses-permission android:name="android.permission.INTERNET"/><application android:debuggable="true" android:label="Gift WebView cache test"/><instrumentation android:name="${testPackage}.GiftWebCacheSmoke" android:targetPackage="${testPackage}"/></manifest>`);
  const unsigned = path.join(temp, 'unsigned.apk'), aligned = path.join(temp, 'aligned.apk'), apk = path.join(temp, 'smoke.apk');
  run(path.join(build, exe('aapt')), ['package', '-f', '-M', manifest, '-I', androidJar, '-F', unsigned]);
  run(path.join(build, exe('aapt')), ['add', unsigned, ...fs.readdirSync(dex).filter(name => name.endsWith('.dex'))], { cwd: dex });
  run(path.join(build, exe('zipalign')), ['-f', '-p', '4', unsigned, aligned]);
  const key = path.join(temp, 'smoke.p12');
  run(path.join(javaBin, exe('keytool')), ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass', 'cachetest', '-keypass', 'cachetest',
    '-alias', 'cachetest', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '2', '-dname', 'CN=Gift WebView cache test', '-noprompt']);
  run(path.join(javaBin, exe('java')), ['-jar', path.join(build, 'lib/apksigner.jar'), 'sign', '--ks', key, '--ks-key-alias', 'cachetest',
    '--ks-pass', 'pass:cachetest', '--key-pass', 'pass:cachetest', '--out', apk, aligned]);
  spawnSync(adb, ['-s', serial, 'uninstall', testPackage], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  run(adb, ['-s', serial, 'install', '-r', apk]);
  installed = true;
  const reports = [];
  for (const phase of ['initial', 'resume']) {
    if (phase === 'resume') run(adb, ['-s', serial, 'shell', 'am', 'force-stop', testPackage]);
    const output = run(adb, ['-s', serial, 'shell', 'am', 'instrument', '-w', '-r', '-e', 'phase', phase,
      `${testPackage}/${testPackage}.GiftWebCacheSmoke`], { timeout: 90000 });
    const report = output.split(/\r?\n/).filter(line => /(?:PASS|FAIL) gift WebView cache/.test(line)).join('\n');
    console.log(report);
    reports.push(report);
    fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'artifacts/gift-web-cache-device.log'), `${new Date().toISOString()} ${serial}\n${reports.join('\n')}\n`);
    assert.match(output, /PASS gift WebView cache/);
    assert.match(output, /INSTRUMENTATION_CODE: -1/);
  }
} finally {
  if (installed) spawnSync(adb, ['-s', serial, 'uninstall', testPackage], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(path.dirname(temp), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temp).startsWith('binzo-web-cache-smoke-'));
  fs.rmSync(temp, { recursive: true, force: true });
}
