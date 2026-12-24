/* Builds the Google Play app bundle: npm run build:play

   1. Prebuilds android/ with EXPO_PUBLIC_DISTRIBUTION=play (app.config.js): no
      APK self-updater, none of the permissions Google Play refuses for this app,
      and Google Play Billing for Coins and premium themes.
   2. Builds a release bundle signed with the Google Play upload key. The key
      lives outside the repository: ~/.binzolive/upload-keystore.properties
      (storeFile, storePassword, keyAlias, keyPassword), or the file named by
      BINZO_UPLOAD_KEY_PROPERTIES. Google Play re-signs the app for devices.
   3. Checks the bundle's manifest, version and signer, and copies it to
      release/BinzoLive-<version>-play.aab with its SHA-256.
   4. Prebuilds android/ again as the direct APK, so `npm run build:apk` keeps
      producing the binzolive.com APK, signed as before. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const ANDROID = path.join(ROOT, 'android');
const windows = process.platform === 'win32';
const KEY_PROPERTIES = process.env.BINZO_UPLOAD_KEY_PROPERTIES || path.join(os.homedir(), '.binzolive', 'upload-keystore.properties');
const DIRECT_SIGNER = 'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';
const PLAY_REFUSED = [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_AUDIO',
];

function fail(message) { throw new Error(message); }

function run(command, args, options = {}) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(windows ? 'cmd.exe' : command, windows ? ['/d', '/s', '/c', [command, ...args].join(' ')] : args,
    { cwd: ROOT, stdio: 'inherit', windowsHide: true, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(`${command} ${args[0] ?? ''} failed with exit code ${result.status}`);
}

function capture(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  return `${result.stdout}${result.stderr}`;
}

function readProperties(file) {
  if (!fs.existsSync(file)) fail(`Upload key settings not found: ${file}`);
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]] = match[2];
  }
  for (const key of ['storeFile', 'storePassword', 'keyAlias', 'keyPassword']) if (!values[key]) fail(`${file} has no ${key}.`);
  if (!fs.existsSync(values.storeFile)) fail(`Upload keystore not found: ${values.storeFile}`);
  return values;
}

function keytool() {
  const home = process.env.JAVA_HOME;
  const candidate = home && path.join(home, 'bin', windows ? 'keytool.exe' : 'keytool');
  return candidate && fs.existsSync(candidate) ? candidate : 'keytool';
}

const sha256Line = text => /SHA256:\s*([0-9A-F:]{95})/i.exec(text)?.[1]?.toUpperCase();

/* `prebuild --clean` deletes android/ file by file; a Gradle daemon (Android
   Studio, the VS Code Java extension or an earlier build) that still holds
   android/.gradle makes it stop halfway and leaves a broken project. Moving the
   cache folder first fails cleanly while it is locked, before anything is deleted. */
function releaseGradleCache() {
  const cache = path.join(ANDROID, '.gradle');
  if (!fs.existsSync(cache)) return;
  const stale = path.join(ROOT, `.gradle-stale-${process.pid}`);
  try { fs.renameSync(cache, stale); }
  catch (error) {
    fail(`android/.gradle is in use (${error.code}). Close Android Studio and VS Code's Java/Gradle tooling, or stop the Gradle daemons (android> gradlew --stop), then run this again. Nothing was changed.`);
  }
  fs.rmSync(stale, { recursive: true, force: true });
}

function prebuild(env) {
  releaseGradleCache();
  run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install'], { env });
  // The direct APK must stay signed with the same certificate as every installed copy.
  const signer = sha256Line(capture(keytool(), ['-list', '-v', '-keystore', path.join(ANDROID, 'app', 'debug.keystore'), '-storepass', 'android', '-alias', 'androiddebugkey']));
  if (signer !== DIRECT_SIGNER) fail(`android/app/debug.keystore changed (SHA-256 ${signer}); the direct APK signer must stay ${DIRECT_SIGNER}.`);
}

function newestFile(directory, name) {
  if (!fs.existsSync(directory)) return null;
  let newest = null;
  const visit = folder => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.name === name && (!newest || fs.statSync(full).mtimeMs > fs.statSync(newest).mtimeMs)) newest = full;
    }
  };
  visit(directory);
  return newest;
}

function main() {
  const signing = readProperties(KEY_PROPERTIES);
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo;
  const { version } = app, { versionCode, package: packageName } = app.android;
  const production = {
    NODE_ENV: 'production',
    EXPO_PUBLIC_API_URL: 'https://api.binzolive.com/api/v1',
    EXPO_PUBLIC_SOCKET_URL: 'https://api.binzolive.com',
  };
  const direct = { ...process.env, ...production };
  delete direct.EXPO_PUBLIC_DISTRIBUTION;
  delete direct.CI; // In CI, Expo skips the release bundler's cache reset; every build here must re-inline its variables.
  const play = { ...direct, EXPO_PUBLIC_DISTRIBUTION: 'play' };
  const uploadSigner = sha256Line(capture(keytool(), ['-list', '-v', '-keystore', signing.storeFile, '-storepass', signing.storePassword, '-alias', signing.keyAlias]));
  if (!uploadSigner) fail('Could not read the upload key certificate.');
  console.log(`Google Play bundle ${version} (${versionCode}) for ${packageName}; upload key SHA-256 ${uploadSigner}`);

  let restored = false;
  try {
    prebuild(play);
    if (fs.existsSync(path.join(ANDROID, 'app', 'src', 'main', 'java', ...packageName.split('.'), 'BinzoApkUpdaterModule.kt'))) fail('The Google Play project still contains the APK updater.');

    const gradleEnv = {
      ...play,
      'ORG_GRADLE_PROJECT_android.injected.signing.store.file': signing.storeFile,
      'ORG_GRADLE_PROJECT_android.injected.signing.store.password': signing.storePassword,
      'ORG_GRADLE_PROJECT_android.injected.signing.key.alias': signing.keyAlias,
      'ORG_GRADLE_PROJECT_android.injected.signing.key.password': signing.keyPassword,
    };
    // No daemon: one left running keeps android/.gradle locked, and the clean prebuild below would fail.
    const tasks = [':app:bundleRelease', '-PreactNativeArchitectures=armeabi-v7a,arm64-v8a', '--no-daemon', '--console=plain'];
    run(windows ? '.\\gradlew.bat' : './gradlew', tasks, { cwd: ANDROID, env: gradleEnv });

    const bundle = path.join(ANDROID, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
    if (!fs.existsSync(bundle)) fail(`Bundle not found: ${bundle}`);

    const signer = sha256Line(capture(keytool(), ['-printcert', '-jarfile', bundle]));
    if (signer !== uploadSigner) fail(`The bundle is signed with ${signer}, not the upload key ${uploadSigner}.`);

    const manifestFile = newestFile(path.join(ANDROID, 'app', 'build', 'intermediates', 'merged_manifests', 'release'), 'AndroidManifest.xml');
    if (!manifestFile) fail('Merged release manifest not found.');
    const manifest = fs.readFileSync(manifestFile, 'utf8');
    const declared = [...manifest.matchAll(/<uses-permission(?:-sdk-23)?\b[^>]*android:name="([^"]+)"/g)].map(match => match[1]);
    const refused = PLAY_REFUSED.filter(permission => declared.includes(permission));
    if (refused.length) fail(`The Google Play manifest still declares ${refused.join(', ')}.`);
    if (!declared.includes('com.android.vending.BILLING')) fail('The Google Play manifest has no com.android.vending.BILLING permission.');
    if (!manifest.includes(`android:versionCode="${versionCode}"`)) fail(`The manifest is not versionCode ${versionCode}.`);
    if (/android:debuggable="true"/.test(manifest)) fail('The release manifest is debuggable.');

    fs.mkdirSync(path.join(ROOT, 'release'), { recursive: true });
    const name = `BinzoLive-${version}-play.aab`;
    const output = path.join(ROOT, 'release', name);
    fs.copyFileSync(bundle, output);
    const digest = crypto.createHash('sha256').update(fs.readFileSync(output)).digest('hex');
    const sums = path.join(ROOT, 'release', 'SHA256SUMS');
    const kept = fs.existsSync(sums) ? fs.readFileSync(sums, 'utf8').split(/\r?\n/).filter(line => line && !line.endsWith(`  ${name}`)) : [];
    fs.writeFileSync(sums, [...kept, `${digest}  ${name}`].join('\n') + '\n');
    const sizeMb = (fs.statSync(output).size / 1048576).toFixed(1);
    console.log(`\nGoogle Play bundle: release/${name} (${sizeMb} MB)\nSHA-256 ${digest}\nUpload key ${uploadSigner}\nPermissions: ${declared.length}, none of ${PLAY_REFUSED.length} refused; BILLING declared.`);

    prebuild(direct);
    restored = true;
  } finally {
    if (!restored) {
      console.error('\nRestoring android/ to the direct APK configuration...');
      try { prebuild(direct); } catch (error) { console.error(`Restore failed: ${error.message}. Run "npx expo prebuild --platform android --clean --no-install" before "npm run build:apk".`); }
    }
  }
}

try { main(); } catch (error) { console.error(`\n${error.message}`); process.exitCode = 1; }
