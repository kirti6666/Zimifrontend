/* Builds the Google Play app bundle: npm run build:play

   1. Generates android/ with EXPO_PUBLIC_DISTRIBUTION=play (app.config.js): no
      APK self-updater, none of the permissions Google Play refuses for this app,
      and Google Play Billing for Coins and premium themes. `expo prebuild` runs
      in a temporary copy of the app config, and android/ is then updated file
      by file to match it: only files whose content differs are written, and
      Gradle/IDE caches and build outputs stay. A running Gradle daemon (Android
      Studio, VS Code's Java tooling) keeps files open in those caches and in the
      unchanged gradle/wrapper, so deleting android/ would stop halfway.
   2. Builds a release bundle signed with the Google Play upload key. The key
      lives outside the repository: ~/.binzolive/upload-keystore.properties
      (storeFile, storePassword, keyAlias, keyPassword), or the file named by
      BINZO_UPLOAD_KEY_PROPERTIES. Google Play re-signs the app for devices.
   3. Checks the bundle's manifest, version and signer, and copies it to
      release/BinzoLive-<version>-play.aab with its SHA-256.
   4. Generates android/ again as the direct APK, so `npm run build:apk` keeps
      producing the binzolive.com APK, signed as before. Only this step:
      node scripts/build-play-aab.cjs --restore */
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

// What `expo prebuild` reads: the app config, its plugins and the icon/splash assets.
const PREBUILD_INPUTS = ['app.json', 'app.config.js', 'package.json', 'package-lock.json', 'google-services.json', '.env', '.gitignore',
  'index.js', 'App.tsx', 'tsconfig.json', 'eas.json', 'plugins', 'assets', 'modules', 'src'];
let androidReplaced = false;

// Caches and build outputs, at any depth of android/: never compared or removed.
// Gradle tracks the generated sources, so it rebuilds only what they change.
const ANDROID_CACHES = new Set(['.gradle', '.kotlin', '.cxx', '.idea', 'build']);
// Machine settings that are not generated (Android SDK path), top level only.
const ANDROID_LOCAL = new Set(['local.properties']);

function projectFiles(directory, skipCaches, prefix = '') {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (skipCaches && (ANDROID_CACHES.has(entry.name) || (!prefix && ANDROID_LOCAL.has(entry.name)))) continue;
    const relative = prefix ? path.join(prefix, entry.name) : entry.name;
    if (entry.isDirectory()) files.push(...projectFiles(path.join(directory, entry.name), skipCaches, relative));
    else files.push(relative);
  }
  return files;
}

function removeEmptyFolders(directory, top = true) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && !ANDROID_CACHES.has(entry.name)) removeEmptyFolders(path.join(directory, entry.name), false);
  }
  if (!top && fs.readdirSync(directory).length === 0) fs.rmdirSync(directory);
}

/* Makes android/ match the generated project. Unchanged files are never
   touched, so a file another program holds open only matters if it changes. */
function syncAndroid(generated) {
  const wanted = projectFiles(generated, false);
  const keep = new Set(wanted);
  const stale = fs.existsSync(ANDROID) ? projectFiles(ANDROID, true).filter(file => !keep.has(file)) : [];
  const changed = wanted.filter(file => {
    const target = path.join(ANDROID, file);
    return !fs.existsSync(target) || !fs.readFileSync(target).equals(fs.readFileSync(path.join(generated, file)));
  });
  if (stale.length || changed.length) androidReplaced = true;
  for (const file of stale) fs.rmSync(path.join(ANDROID, file), { force: true, maxRetries: 3 });
  for (const file of changed) {
    const target = path.join(ANDROID, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(generated, file), target);
  }
  if (fs.existsSync(ANDROID)) removeEmptyFolders(ANDROID);
  console.log(`android/: ${changed.length} file(s) written, ${stale.length} removed, ${wanted.length - changed.length} unchanged.`);
}

function generateAndroid(env) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-prebuild-'));
  const link = path.join(temp, 'node_modules');
  let linked = false;
  try {
    for (const entry of PREBUILD_INPUTS) {
      if (fs.existsSync(path.join(ROOT, entry))) fs.cpSync(path.join(ROOT, entry), path.join(temp, entry), { recursive: true });
    }
    fs.symlinkSync(path.join(ROOT, 'node_modules'), link, windows ? 'junction' : 'dir');
    linked = true;
    // No telemetry: Expo flushes it from a detached process that keeps the temporary folder open.
    run('npx', ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install'], { cwd: temp, env: { ...env, EXPO_NO_TELEMETRY: '1' } });
    const generated = path.join(temp, 'android');
    if (!fs.existsSync(path.join(generated, 'app', 'build.gradle'))) fail('expo prebuild did not generate android/app/build.gradle.');
    syncAndroid(generated);
  } finally {
    // Remove the link itself (never through it: it points at the real node_modules).
    if (linked) { if (windows) fs.rmdirSync(link); else fs.unlinkSync(link); }
    if (fs.existsSync(link)) console.error(`Left ${temp} in place: its node_modules link could not be removed.`);
    else {
      try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); }
      catch (error) { console.warn(`Could not remove ${temp} (${error.code}); delete it later.`); }
    }
  }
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

function directEnv() {
  const direct = {
    ...process.env,
    NODE_ENV: 'production',
    EXPO_PUBLIC_API_URL: 'https://api.binzolive.com/api/v1',
    EXPO_PUBLIC_SOCKET_URL: 'https://api.binzolive.com',
  };
  delete direct.EXPO_PUBLIC_DISTRIBUTION;
  delete direct.CI; // In CI, Expo skips the release bundler's cache reset; every build here must re-inline its variables.
  return direct;
}

function updaterFile(packageName) {
  return path.join(ANDROID, 'app', 'src', 'main', 'java', ...packageName.split('.'), 'BinzoApkUpdaterModule.kt');
}

// --restore: only step 4, for an android/ that a stopped build left as the Google Play project.
function restore() {
  const { package: packageName } = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo.android;
  generateAndroid(directEnv());
  if (!fs.existsSync(updaterFile(packageName))) fail('android/ still has no APK updater after the restore.');
  console.log('android/ is the direct APK project ("npm run build:apk").');
}

function main() {
  const signing = readProperties(KEY_PROPERTIES);
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo;
  const { version } = app, { versionCode, package: packageName } = app.android;
  const direct = directEnv();
  const play = { ...direct, EXPO_PUBLIC_DISTRIBUTION: 'play' };
  const uploadSigner = sha256Line(capture(keytool(), ['-list', '-v', '-keystore', signing.storeFile, '-storepass', signing.storePassword, '-alias', signing.keyAlias]));
  if (!uploadSigner) fail('Could not read the upload key certificate.');
  console.log(`Google Play bundle ${version} (${versionCode}) for ${packageName}; upload key SHA-256 ${uploadSigner}`);

  let restored = false;
  try {
    generateAndroid(play);
    if (fs.existsSync(updaterFile(packageName))) fail('The Google Play project still contains the APK updater.');

    const gradleEnv = {
      ...play,
      'ORG_GRADLE_PROJECT_android.injected.signing.store.file': signing.storeFile,
      'ORG_GRADLE_PROJECT_android.injected.signing.store.password': signing.storePassword,
      'ORG_GRADLE_PROJECT_android.injected.signing.key.alias': signing.keyAlias,
      'ORG_GRADLE_PROJECT_android.injected.signing.key.password': signing.keyPassword,
    };
    // No daemon: this build leaves nothing running that holds the project's files.
    // The JS bundle task tracks only source files, not EXPO_PUBLIC_DISTRIBUTION:
    // --rerun bundles again, so the last direct build's bundle is never reused.
    const tasks = [':app:createBundleReleaseJsAndAssets', '--rerun', ':app:bundleRelease',
      '-PreactNativeArchitectures=armeabi-v7a,arm64-v8a', '--no-daemon', '--console=plain'];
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

    generateAndroid(direct);
    restored = true;
  } finally {
    if (androidReplaced && !restored) {
      console.error('\nRestoring android/ to the direct APK configuration...');
      try { generateAndroid(direct); } catch (error) { console.error(`Restore failed: ${error.message}. Close what holds that file, then run "node scripts/build-play-aab.cjs --restore" before "npm run build:apk".`); }
    }
  }
}

try { if (process.argv.includes('--restore')) restore(); else main(); } catch (error) { console.error(`\n${error.message}`); process.exitCode = 1; }
