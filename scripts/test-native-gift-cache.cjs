/* Runs the compiled Android cache on the JVM with tiny platform stubs and a
   controlled HTTPS transport. No device, internet, account or app data used.
   Prerequisite: android/gradlew :binzo-gift-player:bundleLibRuntimeToJarDebug */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const moduleJar = path.join(root, 'modules/binzo-gift-player/android/build/intermediates/runtime_library_classes_jar/debug/bundleLibRuntimeToJarDebug/classes.jar');
assert.ok(fs.existsSync(moduleJar), 'Compile the gift module first');
const javaBin = path.join(process.env.JAVA_HOME || 'C:/Program Files/Microsoft/jdk-17.0.20.101-hotspot', 'bin');
const kotlinRoot = path.join(process.env.GRADLE_USER_HOME || path.join(os.homedir(), '.gradle'), 'caches/modules-2/files-2.1/org.jetbrains.kotlin/kotlin-stdlib');
const kotlin = fs.readdirSync(kotlinRoot).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).flatMap(version =>
  fs.readdirSync(path.join(kotlinRoot, version)).flatMap(hash => fs.readdirSync(path.join(kotlinRoot, version, hash))
    .filter(name => /^kotlin-stdlib-[\d.]+\.jar$/.test(name)).map(name => path.join(kotlinRoot, version, hash, name))))[0];
assert.ok(kotlin, 'Compile the gift module first to cache kotlin-stdlib');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'binzo-gift-cache-test-'));
const sources = [];
function source(name, content) {
  const file = path.join(temp, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  sources.push(file);
}
function run(name, args) {
  const command = path.join(javaBin, name + (process.platform === 'win32' ? '.exe' : ''));
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(result.status, 0, `${name}: ${result.error || ''}\n${result.stdout || ''}${result.stderr || ''}`);
  return result.stdout;
}
try {
  source('android/content/Context.java', 'package android.content; public abstract class Context { public abstract java.io.File getCacheDir(); }');
  source('android/util/Log.java', 'package android.util; public class Log { public static int i(String t,String s){return 0;} public static int w(String t,String s){return 0;} }');
  source('android/os/Process.java', 'package android.os; public class Process { public static final int THREAD_PRIORITY_BACKGROUND=10; public static void setThreadPriority(int n){} }');
  source('GiftCacheRegression.java', String.raw`
import android.content.Context;
import expo.modules.binzogiftplayer.GiftAssetCache;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

public class GiftCacheRegression {
  private static final byte[] DATA = new byte[4096];
  private static final CountDownLatch READING = new CountDownLatch(1);
  private static final CountDownLatch DISCONNECTED = new CountDownLatch(1);
  private static final AtomicInteger REQUESTS = new AtomicInteger();
  private static int checks;
  private static void check(boolean yes, String message) { if (!yes) throw new AssertionError(message); checks++; }
  private static String sha(byte[] value) throws Exception {
    StringBuilder hash = new StringBuilder();
    for (byte b : MessageDigest.getInstance("SHA-256").digest(value)) hash.append(String.format("%02x", b));
    return hash.toString();
  }
  private static boolean failed(CompletableFuture<File> future, String code) throws Exception {
    try { future.get(10, TimeUnit.SECONDS); return false; }
    catch (ExecutionException error) { return error.getCause() instanceof GiftAssetCache.DownloadException
      && code.equals(((GiftAssetCache.DownloadException) error.getCause()).getCode()); }
  }
  public static void main(String[] args) throws Exception {
    for (int i = 0; i < DATA.length; i++) DATA[i] = (byte) i;
    URL.setURLStreamHandlerFactory(protocol -> "https".equals(protocol) ? new URLStreamHandler() {
      protected URLConnection openConnection(URL url) {
        final int request = REQUESTS.incrementAndGet();
        return new HttpURLConnection(url) {
          public void connect() {}
          public boolean usingProxy() { return false; }
          public int getResponseCode() { return 200; }
          public void disconnect() { if (request == 1) DISCONNECTED.countDown(); }
          public InputStream getInputStream() {
            if (request != 1) return new ByteArrayInputStream(DATA);
            return new InputStream() {
              public int read() throws IOException {
                READING.countDown();
                try { if (!DISCONNECTED.await(5, TimeUnit.SECONDS)) throw new IOException("not cancelled"); }
                catch (InterruptedException e) { throw new IOException(e); }
                throw new IOException("cancelled read");
              }
            };
          }
        };
      }
    } : null);
    File root = new File(args[0]); root.mkdirs();
    GiftAssetCache cache = new GiftAssetCache(new Context() { public File getCacheDir() { return root; } });
    String hash = sha(DATA), url = "https://fixture.test/animation.mp4";
    CompletableFuture<File> background = cache.ensure(url, hash, DATA.length);
    check(READING.await(5, TimeUnit.SECONDS), "background read started");
    check(background == cache.ensure(url, hash, DATA.length), "concurrent requests share a job");
    cache.cancel(hash);
    CompletableFuture<File> foreground = cache.ensure(url, hash, DATA.length);
    File file = foreground.get(10, TimeUnit.SECONDS);
    check(failed(background, "cancelled"), "cancelled download reports cancellation");
    check(file.length() == DATA.length && REQUESTS.get() == 2, "immediate foreground request retries the cancelled job once");
    check(cache.cached(hash, DATA.length) != null, "valid cached size is accepted");
    check(cache.cached(hash, DATA.length + 1) == null, "wrong cached size is rejected");
    check(cache.ensure(url, hash, DATA.length).isDone(), "cached playback resolves synchronously");
    check(failed(cache.ensure("http://fixture.test/a", hash, DATA.length), "invalid-asset"), "cache hits still validate HTTPS");
    try (RandomAccessFile damaged = new RandomAccessFile(file, "rw")) { damaged.setLength(20); }
    check(cache.cached(hash, DATA.length) == null, "truncated persistent asset is a cache miss");
    check(cache.ensure(url, hash, DATA.length).get(10, TimeUnit.SECONDS).length() == DATA.length, "truncated asset redownloads");
    cache.pin(hash); cache.trim(0);
    check(cache.cached(hash, DATA.length) != null, "active animation is protected from eviction");
    cache.unpin(hash); cache.trim(0);
    check(cache.cached(hash) == null, "unused asset can be evicted");
    System.out.println("PASS native gift cache: " + checks + " checks");
  }
}
`);
  const classes = path.join(temp, 'classes');
  fs.mkdirSync(classes);
  const classpath = [moduleJar, kotlin].join(path.delimiter);
  run('javac', ['-source', '11', '-target', '11', '-nowarn', '-classpath', classpath, '-d', classes, ...sources]);
  process.stdout.write(run('java', ['-classpath', [classes, classpath].join(path.delimiter), 'GiftCacheRegression', path.join(temp, 'cache')]));
} finally {
  // This is the explicit mkdtemp test workspace, never the app's real cache.
  assert.equal(path.dirname(temp), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temp).startsWith('binzo-gift-cache-test-'));
  fs.rmSync(temp, { recursive: true, force: true });
}
