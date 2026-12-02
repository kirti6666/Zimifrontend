/* Emulator-only GPU regression against an already installed debug app.
   Run: node scripts/test-native-video-orientation.cjs emulator-5554
   No account, camera, microphone, license, network request, or app reinstall.
   Requires Android SDK 36, Java 17, and the cached WebRTC AAR from the app build. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const serial = process.argv[2];
assert.match(serial || '', /^emulator-\d+$/, 'Pass an explicit emulator serial; physical devices are refused');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'AppData/Local/Android/Sdk');
const build = path.join(sdk, 'build-tools/36.0.0');
const androidJar = path.join(sdk, 'platforms/android-36/android.jar');
const javaBin = path.join(process.env.JAVA_HOME || 'C:/Program Files/Microsoft/jdk-17.0.20.101-hotspot', 'bin');
const adb = path.join(sdk, 'platform-tools/adb.exe');
const packageName = 'com.binzolive.orientationsmoke';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-orientation-smoke-'));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, timeout: 120_000, ...options });
  assert.equal(result.status, 0, `${path.basename(command)} failed: ${result.error || ''}\n${result.stdout || ''}${result.stderr || ''}`);
  return result.stdout;
}

function findCachedWebRtc() {
  if (process.env.WEBRTC_AAR) return path.resolve(process.env.WEBRTC_AAR);
  const cache = path.join(process.env.GRADLE_USER_HOME || path.join(os.homedir(), '.gradle'), 'caches/modules-2/files-2.1/org.jitsi/webrtc');
  const candidates = [];
  if (fs.existsSync(cache)) {
    for (const version of fs.readdirSync(cache, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
      for (const hash of fs.readdirSync(path.join(cache, version.name), { withFileTypes: true }).filter(entry => entry.isDirectory())) {
        const folder = path.join(cache, version.name, hash.name);
        for (const file of fs.readdirSync(folder).filter(name => name.endsWith('.aar'))) {
          candidates.push(path.join(folder, file));
        }
      }
    }
  }
  assert.ok(candidates.length, 'Build the app first to cache org.jitsi:webrtc, or set WEBRTC_AAR');
  return candidates.sort((left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs)[0];
}

let testInstalled = false;
try {
  assert.ok(run(adb, ['devices']).includes(`${serial}\tdevice`), 'Requested emulator must be connected');
  assert.match(run(adb, ['-s', serial, 'shell', 'pm', 'path', 'com.aurora.liveapp']), /package:/, 'Install the newly built app before running this test');
  const classes = path.join(temp, 'classes');
  const dex = path.join(temp, 'dex');
  fs.mkdirSync(classes);
  fs.mkdirSync(dex);
  // Only libwebrtc.jar is a compile dependency; it is not bundled in the fixture.
  // At runtime the instrumentation uses the exact WebRTC classes in the target app.
  run(path.join(javaBin, 'jar.exe'), ['xf', findCachedWebRtc(), 'libs/libwebrtc.jar'], { cwd: temp });
  const webRtcJar = path.join(temp, 'libs/libwebrtc.jar');
  assert.ok(fs.existsSync(webRtcJar), 'WebRTC AAR must contain libs/libwebrtc.jar');
  const manifest = path.join(temp, 'AndroidManifest.xml');
  fs.writeFileSync(manifest, `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${packageName}"><uses-sdk android:minSdkVersion="31" android:targetSdkVersion="36"/><application android:debuggable="true" android:label="Native video orientation smoke"/><instrumentation android:name="${packageName}.VideoOrientationSmoke" android:targetPackage="com.aurora.liveapp"/></manifest>`);
  run(path.join(javaBin, 'javac.exe'), ['-source', '8', '-target', '8', '-classpath', [androidJar, webRtcJar].join(path.delimiter), '-d', classes, path.join(__dirname, 'fixtures/VideoOrientationSmoke.java')]);
  const jar = path.join(temp, 'classes.jar');
  run(path.join(javaBin, 'jar.exe'), ['cf', jar, '-C', classes, '.']);
  run(path.join(javaBin, 'java.exe'), ['-cp', path.join(build, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--lib', androidJar, '--classpath', webRtcJar, '--min-api', '31', '--output', dex, jar]);
  const unsigned = path.join(temp, 'unsigned.apk');
  const apk = path.join(temp, 'smoke.apk');
  run(path.join(build, 'aapt.exe'), ['package', '-f', '-M', manifest, '-I', androidJar, '-F', unsigned]);
  run(path.join(build, 'aapt.exe'), ['add', unsigned, 'classes.dex'], { cwd: dex });
  run(path.join(javaBin, 'java.exe'), ['-jar', path.join(build, 'lib/apksigner.jar'), 'sign', '--ks', path.join(root, 'android/app/debug.keystore'), '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', apk, unsigned]);
  run(adb, ['-s', serial, 'install', '-r', apk]);
  testInstalled = true;
  const output = run(adb, ['-s', serial, 'shell', 'am', 'instrument', '-w', '-r', `${packageName}/${packageName}.VideoOrientationSmoke`]);
  process.stdout.write(output);
  assert.match(output, /PASS native video orientation: 64 GPU cases/);
  assert.match(output, /INSTRUMENTATION_CODE: -1/);
  fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'artifacts/orientation-gpu-tests.log'), output);
} finally {
  if (testInstalled) spawnSync(adb, ['-s', serial, 'uninstall', packageName], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
  const absoluteTemp = path.resolve(temp);
  assert.ok(absoluteTemp.startsWith(path.resolve(os.tmpdir()) + path.sep), 'Cleanup must stay inside the temporary directory');
  assert.ok(path.basename(absoluteTemp).startsWith('binzo-orientation-smoke-'), 'Only remove this test fixture directory');
  fs.rmSync(absoluteTemp, { recursive: true, force: true });
}
