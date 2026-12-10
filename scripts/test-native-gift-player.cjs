/* Real-device check of the native VAP gift player (modules/binzo-gift-player).
   Run: node scripts/test-native-gift-player.cjs <serial> [vap-dir]

   Builds a small self-instrumented APK (com.binzolive.giftsmoke) from the
   module's compiled classes, plays VAP fixtures with the phone's hardware
   decoder, prints first-frame time, dropped frames, process CPU and memory and
   pixel checks, then uninstalls it. The installed BinzoLive app is not touched.

   - Build the app once first (any Gradle build that compiles the module, for
     example `npx expo run:android` or `gradlew :app:assembleDebug`).
   - vap-dir: VAP MP4s to measure, e.g. real gifts converted by the backend
     (processGiftVideo). Synthetic fixtures are always generated with ffmpeg:
     files packed and colour-encoded like the server's at each size class
     must read back with their exact colours.
   - GIFT_SMOKE_MATRIX_SURVEY=1 also reports which YCbCr matrix the phone
     applies at each size when a file is tagged BT.709, tagged BT.601 or
     untagged (see vapColourMatrix in the backend's gift-vap.ts).
   - The cache test downloads Tencent's public VAP demo over HTTPS on the PC
     and on the phone. GIFT_SMOKE_NETWORK=0 skips it. GIFT_SMOKE_RUNS sets
     the plays per file (default 3).
   Requires Android SDK 36 build tools, Java 17, ffmpeg with libx264. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const serial = process.argv[2];
const vapDir = process.argv[3] ? path.resolve(process.argv[3]) : null;
assert.ok(serial, 'Pass the device serial from `adb devices`');
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'AppData/Local/Android/Sdk');
const build = path.join(sdk, 'build-tools/36.0.0');
const androidJar = path.join(sdk, 'platforms/android-36/android.jar');
const javaBin = path.join(process.env.JAVA_HOME || 'C:/Program Files/Microsoft/jdk-17.0.20.101-hotspot', 'bin');
const exe = name => process.platform === 'win32' ? `${name}.exe` : name;
const adb = path.join(sdk, 'platform-tools', exe('adb'));
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const packageName = 'com.binzolive.giftsmoke';
const moduleJar = path.join(root, 'modules/binzo-gift-player/android/build/intermediates/runtime_library_classes_jar/debug/bundleLibRuntimeToJarDebug/classes.jar');
const demo = {
  url: 'https://raw.githubusercontent.com/Tencent/vap/master/Android/VapProDemo/app/src/main/assets/demo.mp4',
};
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-gift-smoke-'));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, timeout: 180_000, maxBuffer: 64 * 1024 * 1024, ...options });
  assert.equal(result.status, 0, `${path.basename(command)} failed: ${result.error || ''}\n${result.stdout || ''}${result.stderr || ''}`);
  return result.stdout;
}

function kotlinStdlib() {
  const cache = path.join(process.env.GRADLE_USER_HOME || path.join(os.homedir(), '.gradle'), 'caches/modules-2/files-2.1/org.jetbrains.kotlin/kotlin-stdlib');
  const jars = [];
  if (fs.existsSync(cache)) {
    for (const version of fs.readdirSync(cache)) {
      for (const hash of fs.readdirSync(path.join(cache, version))) {
        for (const file of fs.readdirSync(path.join(cache, version, hash))) {
          if (/^kotlin-stdlib-[\d.]+\.jar$/.test(file)) jars.push({ version, file: path.join(cache, version, hash, file) });
        }
      }
    }
  }
  assert.ok(jars.length, 'Build the app first so Gradle caches kotlin-stdlib');
  const numeric = version => version.split('.').map(Number);
  jars.sort((a, b) => { const x = numeric(a.version), y = numeric(b.version); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (y[i] || 0) - (x[i] || 0); return 0; });
  return jars[0].file;
}

/** ISO-BMFF box with a 32-bit size. */
function box(type, body) {
  const bytes = Buffer.concat([Buffer.alloc(4), Buffer.from(type, 'latin1'), body]);
  bytes.writeUInt32BE(bytes.length, 0);
  return bytes;
}

const align16 = value => Math.ceil(value / 16) * 16;

/** The backend's vap-v1 packing (vapLayout in backend gift-vap.ts): alpha
   16 px right of portrait/square colour, below landscape colour. */
function vapLayout(width, height) {
  if (height >= width) {
    const alphaX = align16(width + 16);
    return { videoWidth: align16(alphaX + width), videoHeight: align16(height), alphaX, alphaY: 0 };
  }
  const alphaY = align16(height + 16);
  return { videoWidth: align16(width), videoHeight: align16(alphaY + height), alphaX: 0, alphaY };
}

/** The matrix the backend encodes a packed video size with (vapColourMatrix
   in backend gift-vap.ts): BT.601 for sizes Android treats as SD, which
   decoders convert with BT.601 whatever the stream says, else BT.709. */
function serverMatrix(videoWidth, videoHeight) {
  const sd = (videoWidth <= 720 && videoHeight <= 576) || (videoHeight <= 720 && videoWidth <= 576);
  return sd ? 'bt601' : 'bt709';
}

const COLOUR_TAGS = {
  bt709: ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
  bt601: ['-colorspace', 'bt470bg', '-color_primaries', 'bt470bg', '-color_trc', 'smpte170m', '-color_range', 'tv'],
};

/** One second of red, transparent, green and half-alpha blue quadrants with
   premultiplied colour, packed like the server's files. `matrix` is the
   limited-range encoding; untagged bt601 is what VapTool's ffmpeg produces. */
function quadrants(file, width, height, matrix, tagged) {
  const { videoWidth, videoHeight, alphaX, alphaY } = vapLayout(width, height), frames = 24;
  const frame = Buffer.alloc(videoWidth * videoHeight * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const top = y < height / 2, left = x < width / 2;
      const [rgb, alpha] = top ? (left ? [[255, 0, 0], 255] : [[0, 0, 0], 0]) : (left ? [[0, 255, 0], 255] : [[0, 0, 128], 128]);
      const colour = (y * videoWidth + x) * 3, matte = ((y + alphaY) * videoWidth + x + alphaX) * 3;
      frame[colour] = rgb[0]; frame[colour + 1] = rgb[1]; frame[colour + 2] = rgb[2];
      frame[matte] = frame[matte + 1] = frame[matte + 2] = alpha;
    }
  }
  const raw = path.join(temp, 'frame.rgb');
  fs.writeFileSync(raw, frame);
  run(ffmpeg, ['-v', 'error', '-y', '-stream_loop', String(frames - 1), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${videoWidth}x${videoHeight}`, '-r', '24', '-i', raw,
    '-vf', `scale=out_color_matrix=${matrix}:out_range=tv,format=yuv420p`, '-frames:v', String(frames), '-c:v', 'libx264', '-preset', 'medium', '-crf', '12',
    '-profile:v', 'high', ...(tagged ? COLOUR_TAGS[matrix] : []), '-movflags', '+faststart', '-an', file]);
  fs.rmSync(raw);
  return { v: 2, f: frames, w: width, h: height, videoW: videoWidth, videoH: videoHeight, orien: 0, fps: 24, isVapx: 0,
    aFrame: [alphaX, alphaY, width, height], rgbFrame: [0, 0, width, height] };
}

function withVapc(file, info) {
  fs.writeFileSync(file, Buffer.concat([fs.readFileSync(file), box('vapc', Buffer.from(JSON.stringify({ info })))]));
}

/** Canvas sizes the server produces: a small sticker (SD video), the three
   9:16 tiers, a 512 px square and landscape art. */
const PIXEL_SIZES = [[300, 300], [540, 960], [720, 1280], [1080, 1920], [512, 512], [640, 360]];

/** Pixel fixtures for GiftPlayerSmoke's `pixels` argument ("file:matrix:required").
   Files encoded like the server's must show their exact colours; a VapTool-
   style export is reported only. GIFT_SMOKE_MATRIX_SURVEY=1 also reports how
   the phone converts every size when tagged BT.709, tagged BT.601 and untagged.
   Also writes two files the player must refuse (fusion vapx, no vapc box). */
function syntheticFixtures(assets) {
  const pixels = [];
  const add = (name, width, height, matrix, tagged, required) => {
    const file = path.join(assets, name);
    withVapc(file, quadrants(file, width, height, matrix, tagged));
    pixels.push(`${name}:${matrix}:${required ? 1 : 0}`);
  };
  for (const [width, height] of PIXEL_SIZES) {
    const { videoWidth, videoHeight } = vapLayout(width, height);
    add(`server-${width}x${height}.vap.mp4`, width, height, serverMatrix(videoWidth, videoHeight), true, true);
  }
  add('vaptool-720x1280.vap.mp4', 720, 1280, 'bt601', false, false);
  if (process.env.GIFT_SMOKE_MATRIX_SURVEY === '1') {
    for (const [width, height] of PIXEL_SIZES) {
      add(`survey-${width}x${height}-bt709.vap.mp4`, width, height, 'bt709', true, false);
      add(`survey-${width}x${height}-bt601.vap.mp4`, width, height, 'bt601', true, false);
      add(`survey-${width}x${height}-untagged.vap.mp4`, width, height, 'bt601', false, false);
    }
  }
  const plain = path.join(assets, 'synthetic-plain.mp4');
  const info = quadrants(plain, 128, 256, 'bt709', true);
  fs.writeFileSync(path.join(assets, 'synthetic-vapx.mp4'), fs.readFileSync(plain));
  withVapc(path.join(assets, 'synthetic-vapx.mp4'), { ...info, isVapx: 1 });
  return pixels;
}

function download(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { timeout: 60_000 }, response => {
      if (response.statusCode !== 200) { response.resume(); reject(new Error(`HTTP ${response.statusCode}`)); return; }
      const parts = [];
      response.on('data', part => parts.push(part)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject);
    }).on('error', reject).on('timeout', function () { this.destroy(new Error('timeout')); });
  });
}

(async () => {
  let installed = false;
  try {
    assert.match(run(adb, ['devices']), new RegExp(`^${serial}\\s+device`, 'm'), 'The requested device must be connected');
    assert.ok(fs.existsSync(moduleJar), 'Build the app first: the gift player module is not compiled yet');
    const assets = path.join(temp, 'assets');
    fs.mkdirSync(assets);
    const pixels = syntheticFixtures(assets);
    const fixtures = [];
    if (vapDir) {
      for (const name of fs.readdirSync(vapDir).filter(file => /\.mp4$/i.test(file)).sort()) {
        const safe = name.replace(/[^A-Za-z0-9._-]+/g, '_');
        fs.copyFileSync(path.join(vapDir, name), path.join(assets, safe));
        fixtures.push(safe);
      }
    }
    if (process.env.GIFT_SMOKE_NETWORK !== '0') {
      try {
        const bytes = await download(demo.url);
        Object.assign(demo, { bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
        fs.writeFileSync(path.join(assets, 'tencent-demo.mp4'), bytes);
        fixtures.push('tencent-demo.mp4');
      } catch (error) {
        console.log(`Skipping the Tencent demo and cache download test: ${error.message}`);
      }
    }

    // Compile the test against the module classes and Kotlin's runtime; ship
    // only the plain player classes (the Expo view/module need the app).
    const stdlib = kotlinStdlib();
    const classes = path.join(temp, 'classes'), moduleClasses = path.join(temp, 'module'), dex = path.join(temp, 'dex');
    for (const folder of [classes, moduleClasses, dex]) fs.mkdirSync(folder);
    run(path.join(javaBin, exe('jar')), ['xf', moduleJar], { cwd: moduleClasses });
    const playerClasses = path.join(moduleClasses, 'expo/modules/binzogiftplayer');
    for (const file of fs.readdirSync(playerClasses)) if (/^(BinzoGift|BuildConfig)/.test(file)) fs.rmSync(path.join(playerClasses, file));
    fs.rmSync(path.join(moduleClasses, 'META-INF'), { recursive: true, force: true });
    const classpath = [androidJar, moduleJar, stdlib].join(path.delimiter);
    run(path.join(javaBin, exe('javac')), ['-source', '11', '-target', '11', '-nowarn', '-classpath', classpath, '-d', classes, path.join(__dirname, 'fixtures/GiftPlayerSmoke.java')]);
    const testJar = path.join(temp, 'test.jar'), playerJar = path.join(temp, 'player.jar');
    run(path.join(javaBin, exe('jar')), ['cf', testJar, '-C', classes, '.']);
    run(path.join(javaBin, exe('jar')), ['cf', playerJar, '-C', moduleClasses, '.']);
    run(path.join(javaBin, exe('java')), ['-cp', path.join(build, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--lib', androidJar, '--min-api', '24',
      '--output', dex, testJar, playerJar, stdlib]);
    const manifest = path.join(temp, 'AndroidManifest.xml');
    fs.writeFileSync(manifest, `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${packageName}"><uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36"/><uses-permission android:name="android.permission.INTERNET"/><application android:debuggable="true" android:label="Native gift player smoke"/><instrumentation android:name="${packageName}.GiftPlayerSmoke" android:targetPackage="${packageName}"/></manifest>`);
    const unsigned = path.join(temp, 'unsigned.apk'), aligned = path.join(temp, 'aligned.apk'), apk = path.join(temp, 'smoke.apk');
    run(path.join(build, exe('aapt')), ['package', '-f', '-0', 'mp4', '-M', manifest, '-I', androidJar, '-A', assets, '-F', unsigned]);
    run(path.join(build, exe('aapt')), ['add', unsigned, ...fs.readdirSync(dex).filter(file => file.endsWith('.dex'))], { cwd: dex });
    run(path.join(build, exe('zipalign')), ['-f', '-p', '4', unsigned, aligned]);
    // A throwaway key per run: the app's own keystore signs only the app.
    const keystore = path.join(temp, 'smoke.p12');
    run(path.join(javaBin, exe('keytool')), ['-genkeypair', '-keystore', keystore, '-storetype', 'PKCS12', '-storepass', 'giftsmoke', '-keypass', 'giftsmoke',
      '-alias', 'giftsmoke', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '2', '-dname', 'CN=BinzoLive gift player smoke test', '-noprompt']);
    run(path.join(javaBin, exe('java')), ['-jar', path.join(build, 'lib/apksigner.jar'), 'sign', '--ks', keystore,
      '--ks-key-alias', 'giftsmoke', '--ks-pass', 'pass:giftsmoke', '--key-pass', 'pass:giftsmoke', '--out', apk, aligned]);
    // A copy left by an interrupted run has another key and would block the install.
    spawnSync(adb, ['-s', serial, 'uninstall', packageName], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
    run(adb, ['-s', serial, 'install', '-r', apk]);
    installed = true;

    // adb joins these into one device shell command: an empty value would vanish.
    const args = ['-s', serial, 'shell', 'am', 'instrument', '-w', '-r', '-e', 'pixels', pixels.join(','), '-e', 'runs', process.env.GIFT_SMOKE_RUNS || '3'];
    if (fixtures.length) args.push('-e', 'fixtures', fixtures.join(','));
    if (demo.sha256) args.push('-e', 'download_url', demo.url, '-e', 'download_sha256', demo.sha256, '-e', 'download_bytes', String(demo.bytes));
    const output = run(adb, [...args, `${packageName}/${packageName}.GiftPlayerSmoke`], { timeout: 900_000 });
    const lines = output.split(/\r?\n/).map(line => line.replace(/^INSTRUMENTATION_(?:STATUS|RESULT): stream=/, '')).filter(line => /^(GIFT |PASS |FAIL|\s+at |[A-Za-z.]+(Error|Exception))/.test(line));
    const report = lines.join('\n');
    console.log(report);
    fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'artifacts/native-gift-player-device.log'), `${new Date().toISOString()} ${serial}\n${report}\n`);
    assert.match(output, /PASS native gift player: \d+ checks/);
    assert.match(output, /INSTRUMENTATION_CODE: -1/);
  } finally {
    if (installed) spawnSync(adb, ['-s', serial, 'uninstall', packageName], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
    const absolute = path.resolve(temp);
    assert.ok(absolute.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(absolute).startsWith('binzo-gift-smoke-'), 'Cleanup stays in the temporary directory');
    fs.rmSync(absolute, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
