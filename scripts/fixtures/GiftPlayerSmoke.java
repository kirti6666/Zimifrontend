package com.binzolive.giftsmoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.ContextWrapper;
import android.graphics.SurfaceTexture;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLSurface;
import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.os.Bundle;
import android.os.Debug;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Process;
import android.os.SystemClock;
import expo.modules.binzogiftplayer.GiftAssetCache;
import expo.modules.binzogiftplayer.GiftCapabilities;
import expo.modules.binzogiftplayer.GiftPlayer;
import expo.modules.binzogiftplayer.VapLayout;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Arrays;
import java.util.Collections;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Real-device check of the native VAP gift player (modules/binzo-gift-player).
 *
 * VAP files play through the phone's hardware decoder into a SurfaceTexture
 * that a separate GL thread consumes, as TextureView's compositor does. The
 * test reports first-frame time, frame pacing, dropped frames, process CPU and
 * memory, and reads back composited pixels of a synthetic file to prove
 * colour, alpha and orientation. No account, camera, call or server is used;
 * the only network request is the optional HTTPS cache download. */
public final class GiftPlayerSmoke extends Instrumentation {
  private Bundle arguments;
  private File work;
  private int checks;

  @Override public void onCreate(Bundle arguments) {
    super.onCreate(arguments);
    this.arguments = arguments;
    start();
  }

  private void log(String text) {
    Bundle status = new Bundle();
    status.putString("stream", "GIFT " + text + "\n");
    sendStatus(1, status);
  }

  private void check(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
    checks++;
  }

  private static int number(Map<String, ?> map, String key) {
    Object value = map.get(key);
    return value instanceof Number ? ((Number) value).intValue() : -1;
  }

  private String argument(String name, String fallback) {
    String value = arguments == null ? null : arguments.getString(name);
    return value == null || value.isEmpty() ? fallback : value;
  }

  /** Copies the bundled fixtures out of the test APK's assets. */
  private File asset(String name) throws Exception {
    File file = new File(work, name);
    try (InputStream input = getContext().getAssets().open(name); OutputStream output = new FileOutputStream(file)) {
      byte[] buffer = new byte[64 * 1024];
      for (int read; (read = input.read(buffer)) > 0;) output.write(buffer, 0, read);
    }
    return file;
  }

  private static final String CONSUMER_VERTEX =
      "uniform mat4 uMatrix;\n" +
      "attribute vec4 aPosition;\n" +
      "attribute vec4 aCoord;\n" +
      "varying highp vec2 vCoord;\n" +
      "void main() { gl_Position = aPosition; vCoord = (uMatrix * aCoord).xy; }\n";
  private static final String CONSUMER_FRAGMENT =
      "#extension GL_OES_EGL_image_external : require\n" +
      "precision highp float;\n" +
      "uniform samplerExternalOES uTexture;\n" +
      "varying highp vec2 vCoord;\n" +
      "void main() { gl_FragColor = texture2D(uTexture, vCoord); }\n";

  private static FloatBuffer floats(float... values) {
    FloatBuffer buffer = ByteBuffer.allocateDirect(values.length * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
    buffer.put(values).position(0);
    return buffer;
  }

  /** Stands in for TextureView's compositor: latches every frame of the
   * producer's SurfaceTexture on its own GL thread and can copy one chosen
   * frame into an RGBA framebuffer to read exact pixel values. */
  private static final class Consumer implements SurfaceTexture.OnFrameAvailableListener {
    final int width, height;
    final HandlerThread thread = new HandlerThread("GiftSmokeConsumer");
    final Handler handler;
    final float[] matrix = new float[16];
    EGLDisplay display;
    EGLContext context;
    EGLSurface pbuffer;
    int texture, program, framebuffer, target;
    SurfaceTexture surface;
    volatile int frames;
    volatile int sampleFrame = -1;
    volatile int[][] points;
    volatile int[][] sampled;
    volatile CountDownLatch sampledLatch = new CountDownLatch(1);

    Consumer(int width, int height) throws InterruptedException {
      this.width = width;
      this.height = height;
      thread.start();
      handler = new Handler(thread.getLooper());
      run(this::setUp);
    }

    void run(Runnable task) throws InterruptedException {
      CountDownLatch done = new CountDownLatch(1);
      AtomicReference<Throwable> failure = new AtomicReference<>();
      handler.post(() -> {
        try { task.run(); } catch (Throwable error) { failure.set(error); } finally { done.countDown(); }
      });
      if (!done.await(10, TimeUnit.SECONDS)) throw new AssertionError("consumer GL task timed out");
      if (failure.get() != null) throw new RuntimeException("consumer GL task failed", failure.get());
    }

    void sampleAt(int frame, int[][] where) {
      sampled = null;
      sampledLatch = new CountDownLatch(1);
      points = where;
      sampleFrame = frames + frame;
    }

    private static int compile(int type, String source) {
      int shader = GLES20.glCreateShader(type);
      GLES20.glShaderSource(shader, source);
      GLES20.glCompileShader(shader);
      int[] status = new int[1];
      GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0);
      if (status[0] == 0) throw new IllegalStateException("consumer shader: " + GLES20.glGetShaderInfoLog(shader));
      return shader;
    }

    private void setUp() {
      display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
      int[] version = new int[2];
      if (!EGL14.eglInitialize(display, version, 0, version, 1)) throw new IllegalStateException("eglInitialize");
      int[] attributes = {
        EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
        EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT, EGL14.EGL_NONE,
      };
      EGLConfig[] configs = new EGLConfig[1];
      int[] count = new int[1];
      if (!EGL14.eglChooseConfig(display, attributes, 0, configs, 0, 1, count, 0) || count[0] == 0)
        throw new IllegalStateException("no pbuffer config");
      context = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT,
          new int[] { EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE }, 0);
      pbuffer = EGL14.eglCreatePbufferSurface(display, configs[0], new int[] { EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE }, 0);
      if (!EGL14.eglMakeCurrent(display, pbuffer, pbuffer, context)) throw new IllegalStateException("consumer make current");
      int[] ids = new int[1];
      GLES20.glGenTextures(1, ids, 0);
      texture = ids[0];
      GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture);
      // Nearest sampling: read-back values are the producer's own pixels.
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_NEAREST);
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_NEAREST);
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
      GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
      surface = new SurfaceTexture(texture);
      surface.setDefaultBufferSize(width, height);
      surface.setOnFrameAvailableListener(this, handler);
      GLES20.glGenTextures(1, ids, 0);
      target = ids[0];
      GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, target);
      GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, width, height, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null);
      GLES20.glGenFramebuffers(1, ids, 0);
      framebuffer = ids[0];
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, framebuffer);
      GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, target, 0);
      if (GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) != GLES20.GL_FRAMEBUFFER_COMPLETE)
        throw new IllegalStateException("consumer framebuffer incomplete");
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);
      program = GLES20.glCreateProgram();
      GLES20.glAttachShader(program, compile(GLES20.GL_VERTEX_SHADER, CONSUMER_VERTEX));
      GLES20.glAttachShader(program, compile(GLES20.GL_FRAGMENT_SHADER, CONSUMER_FRAGMENT));
      GLES20.glLinkProgram(program);
      int[] linked = new int[1];
      GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, linked, 0);
      if (linked[0] == 0) throw new IllegalStateException("consumer link: " + GLES20.glGetProgramInfoLog(program));
    }

    @Override public void onFrameAvailable(SurfaceTexture ignored) {
      try {
        surface.updateTexImage();
      } catch (RuntimeException released) {
        return;
      }
      int frame = ++frames;
      if (frame == sampleFrame && points != null) sample();
    }

    private void sample() {
      surface.getTransformMatrix(matrix);
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, framebuffer);
      GLES20.glViewport(0, 0, width, height);
      GLES20.glDisable(GLES20.GL_BLEND);
      GLES20.glUseProgram(program);
      GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
      GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture);
      GLES20.glUniform1i(GLES20.glGetUniformLocation(program, "uTexture"), 0);
      GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(program, "uMatrix"), 1, false, matrix, 0);
      int position = GLES20.glGetAttribLocation(program, "aPosition");
      int coord = GLES20.glGetAttribLocation(program, "aCoord");
      GLES20.glEnableVertexAttribArray(position);
      GLES20.glVertexAttribPointer(position, 2, GLES20.GL_FLOAT, false, 0, floats(-1, -1, 1, -1, -1, 1, 1, 1));
      GLES20.glEnableVertexAttribArray(coord);
      GLES20.glVertexAttribPointer(coord, 2, GLES20.GL_FLOAT, false, 0, floats(0, 0, 1, 0, 0, 1, 1, 1));
      GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
      int[][] where = points;
      int[][] values = new int[where.length][];
      ByteBuffer pixel = ByteBuffer.allocateDirect(4).order(ByteOrder.nativeOrder());
      for (int index = 0; index < where.length; index++) {
        pixel.clear();
        // Points count rows from the top; GL rows count from the bottom.
        GLES20.glReadPixels(where[index][0], height - 1 - where[index][1], 1, 1, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixel);
        values[index] = new int[] { pixel.get(0) & 255, pixel.get(1) & 255, pixel.get(2) & 255, pixel.get(3) & 255 };
      }
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);
      sampled = values;
      sampledLatch.countDown();
    }

    void release() throws InterruptedException {
      run(() -> {
        surface.setOnFrameAvailableListener(null);
        surface.release();
        GLES20.glDeleteFramebuffers(1, new int[] { framebuffer }, 0);
        GLES20.glDeleteTextures(2, new int[] { texture, target }, 0);
        GLES20.glDeleteProgram(program);
        EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
        EGL14.eglDestroySurface(display, pbuffer);
        EGL14.eglDestroyContext(display, context);
        EGL14.eglReleaseThread();
      });
      thread.quitSafely();
    }
  }

  /** Collects one player's callbacks. */
  private static final class Events implements GiftPlayer.Listener {
    final CountDownLatch done = new CountDownLatch(1);
    volatile Map<String, ?> started, ended;
    volatile String error;

    @Override public void onStarted(Map<String, ?> info) { started = info; }
    @Override public void onEnded(Map<String, ?> info) { ended = info; done.countDown(); }
    @Override public void onError(String code, String message) { error = code + ": " + message; done.countDown(); }
  }

  private static final class Memory {
    final int pssMb, graphicsMb;
    Memory() {
      Debug.MemoryInfo info = new Debug.MemoryInfo();
      Debug.getMemoryInfo(info);
      pssMb = info.getTotalPss() / 1024;
      int graphics = 0;
      try { graphics = Integer.parseInt(info.getMemoryStat("summary.graphics")) / 1024; } catch (RuntimeException ignored) { }
      graphicsMb = graphics;
    }
    @Override public String toString() { return "pss=" + pssMb + "MB graphics=" + graphicsMb + "MB"; }
  }

  private static final class Played {
    Events events;
    GiftPlayer player;
    long cpuMs;
    Memory during;
    int consumed;
  }

  private Played play(String name, File file, VapLayout layout, Consumer consumer, GiftPlayer after, boolean measureMemory) throws Exception {
    Played played = new Played();
    played.events = new Events();
    played.player = new GiftPlayer(played.events);
    long durationMs = layout.getFrames() * 1000L / layout.getFps();
    int consumedBefore = consumer.frames;
    long cpuBefore = Process.getElapsedCpuTime();
    played.player.start(consumer.surface, file, layout, SystemClock.elapsedRealtime(), after);
    if (measureMemory) {
      Thread.sleep(Math.min(durationMs / 2, 3000));
      played.during = new Memory();
    }
    check(played.events.done.await(durationMs + 15000, TimeUnit.MILLISECONDS), name + ": playback did not finish");
    played.cpuMs = Process.getElapsedCpuTime() - cpuBefore;
    Thread.sleep(100);
    played.consumed = consumer.frames - consumedBefore;
    return played;
  }

  private String describe(String name, VapLayout layout, Played played) {
    Events events = played.events;
    if (events.error != null) return name + " ERROR " + events.error;
    Map<String, ?> started = events.started, ended = events.ended;
    long durationMs = layout.getFrames() * 1000L / layout.getFps();
    return String.format(Locale.US,
        "%s firstFrameMs=%d frames=%d/%d dropped=%d playedMs=%d (file %dms) maxLateMs=%d consumerFrames=%d cpuMs=%d (%.0f%% of one core) %s decoder=%s",
        name, number(started, "firstFrameMs"), number(ended, "frames"), layout.getFrames(), number(ended, "dropped"),
        number(ended, "playedMs"), durationMs, number(ended, "maxLateMs"), played.consumed, played.cpuMs,
        100.0 * played.cpuMs / Math.max(1, number(ended, "playedMs")), played.during == null ? "" : played.during.toString(),
        started.get("decoder"));
  }

  /** Normal playback: every frame decoded once, real duration, few drops. */
  private void checkPlayback(String name, VapLayout layout, Played played, double maxDropShare) {
    Events events = played.events;
    check(events.error == null, name + ": " + events.error);
    check(events.started != null && events.ended != null, name + ": started and ended reported");
    int frames = number(events.ended, "frames"), dropped = number(events.ended, "dropped");
    check(frames + dropped == layout.getFrames(), name + ": every frame decoded once (" + frames + "+" + dropped + ")");
    long durationMs = layout.getFrames() * 1000L / layout.getFps();
    int playedMs = number(events.ended, "playedMs");
    check(Math.abs(playedMs - durationMs) <= durationMs * 0.15 + 150, name + ": plays in real time (" + playedMs + " ms)");
    check(dropped <= layout.getFrames() * maxDropShare, name + ": dropped " + dropped + " frames");
    check(played.consumed >= frames * 0.9, name + ": compositor received " + played.consumed + " of " + frames + " frames");
  }

  private static boolean near(int[] actual, int[] expected, int tolerance) {
    for (int index = 0; index < 4; index++) if (Math.abs(actual[index] - expected[index]) > tolerance) return false;
    return true;
  }

  /** Kr and Kb of the two YCbCr matrices phones use for 8-bit video. */
  private static final double[] BT709 = { 0.2126, 0.0722 }, BT601 = { 0.299, 0.114 };

  private static int channel(double value) {
    return (int) Math.round(Math.max(0, Math.min(1, value)) * 255);
  }

  /** RGBA a phone shows for a flat colour that the file encoded as 8-bit
   * limited-range YCbCr with one matrix and the decoder converted back with
   * another. Inside a flat quadrant only rounding and clamping remain. */
  private static int[] decoded(int[] rgba, double[] encodedWith, double[] decodedWith) {
    double r = rgba[0] / 255.0, g = rgba[1] / 255.0, b = rgba[2] / 255.0;
    double kr = encodedWith[0], kb = encodedWith[1];
    double luma = kr * r + (1 - kr - kb) * g + kb * b;
    double y = (Math.round(16 + 219 * luma) - 16) / 219.0;
    double cb = (Math.round(128 + 224 * (b - luma) / (2 * (1 - kb))) - 128) / 224.0;
    double cr = (Math.round(128 + 224 * (r - luma) / (2 * (1 - kr))) - 128) / 224.0;
    double dr = decodedWith[0], db = decodedWith[1];
    double red = y + 2 * (1 - dr) * cr, blue = y + 2 * (1 - db) * cb, green = (y - dr * red - db * blue) / (1 - dr - db);
    return new int[] { channel(red), channel(green), channel(blue), rgba[3] };
  }

  /** Which matrix the phone used, judged from every quadrant, or null. */
  private static String matrixOf(int[][] actual, int[][] colours, double[] encodedWith) {
    String[] names = { "BT.709", "BT.601" };
    double[][] matrices = { BT709, BT601 };
    for (int option = 0; option < 2; option++) {
      boolean all = true;
      for (int index = 0; index < colours.length; index++) all &= near(actual[index], decoded(colours[index], encodedWith, matrices[option]), 8);
      if (all) return names[option];
    }
    return null;
  }

  /** The synthetic quadrants: red, transparent, green, half-alpha blue.
   * Alpha, transparency, premultiplication and orientation must be exact;
   * the colour must match one of the two matrices, which the log names.
   * `required` (or null) is the matrix this file must decode with. */
  private void pixelTest(File file, String label, double[] encodedWith, String required) throws Exception {
    VapLayout layout = VapLayout.Companion.read(file);
    Consumer consumer = new Consumer(layout.getWidth(), layout.getHeight());
    try {
      int width = layout.getWidth(), height = layout.getHeight();
      int[][] points = { { width / 4, height / 4 }, { width * 3 / 4, height / 4 }, { width / 4, height * 3 / 4 }, { width * 3 / 4, height * 3 / 4 } };
      int[][] colours = { { 255, 0, 0, 255 }, { 0, 0, 0, 0 }, { 0, 255, 0, 255 }, { 0, 0, 128, 128 } };
      String[] labels = { "top-left red", "top-right transparent", "bottom-left green", "bottom-right half-alpha blue" };
      consumer.sampleAt(6, points);
      Played played = play(label, file, layout, consumer, null, false);
      checkPlayback(label, layout, played, 0.2);
      check(consumer.sampledLatch.await(2, TimeUnit.SECONDS), label + ": a frame was read back");
      int[][] actual = consumer.sampled;
      StringBuilder line = new StringBuilder(String.format(Locale.US, "pixels %s video %dx%d (premultiplied RGBA):", label, layout.getVideoWidth(), layout.getVideoHeight()));
      for (int index = 0; index < points.length; index++) {
        line.append(String.format(Locale.US, " %s=(%d,%d,%d,%d)", labels[index], actual[index][0], actual[index][1], actual[index][2], actual[index][3]));
        check(Math.abs(actual[index][3] - colours[index][3]) <= 6, label + " " + labels[index] + ": alpha " + actual[index][3] + ", expected " + colours[index][3]);
      }
      check(near(actual[1], colours[1], 2), label + ": the transparent quadrant stays fully transparent, got " + Arrays.toString(actual[1]));
      for (int[] pixel : actual) check(pixel[0] <= pixel[3] + 1 && pixel[1] <= pixel[3] + 1 && pixel[2] <= pixel[3] + 1, label + ": colour is premultiplied, got " + Arrays.toString(pixel));
      String matrix = matrixOf(actual, colours, encodedWith);
      check(matrix != null, label + ": colours match neither BT.709 nor BT.601 decoding (wrong channel order, range or orientation): " + line);
      log(line + " decoded as " + matrix);
      if (required != null) check(required.equals(matrix), label + ": decoded as " + matrix + ", expected " + required);
    } finally {
      consumer.release();
    }
  }

  private void invalidFiles(File vapx, File plain) throws Exception {
    for (File file : new File[] { vapx, plain }) {
      String message = null;
      try { VapLayout.Companion.read(file); } catch (IllegalArgumentException expected) { message = expected.getMessage(); }
      check(message != null, file.getName() + ": refused before playback");
      log("refused " + file.getName() + ": " + message);
    }
  }

  /** A newer gift replaces a playing one on the same surface, as BinzoGiftView does. */
  private void stopAndReplace(File file, VapLayout layout) throws Exception {
    Consumer consumer = new Consumer(layout.getWidth(), layout.getHeight());
    try {
      Events first = new Events();
      GiftPlayer player = new GiftPlayer(first);
      player.start(consumer.surface, file, layout, SystemClock.elapsedRealtime(), null);
      Thread.sleep(1500);
      long stopAt = SystemClock.elapsedRealtime();
      player.stop(2000);
      long stopMs = SystemClock.elapsedRealtime() - stopAt;
      Thread.sleep(300);
      check(first.started != null, "replace: the first gift was playing");
      check(first.ended == null && first.error == null, "replace: a stopped gift reports nothing more");
      check(stopMs < 500, "replace: the decoder thread stopped in " + stopMs + " ms");
      Played next = play("replacement", file, layout, consumer, player, false);
      checkPlayback("replacement", layout, next, 0.1);
      log("PASS stop and replace: stopped in " + stopMs + " ms; the next gift played on the same surface (" + describe("replacement", layout, next) + ")");
    } finally {
      consumer.release();
    }
  }

  /** Two gifts decode at once (for example a gift while another decoder is busy). */
  private void concurrent(File first, File second) throws Exception {
    VapLayout one = VapLayout.Companion.read(first), two = VapLayout.Companion.read(second);
    Consumer a = new Consumer(one.getWidth(), one.getHeight()), b = new Consumer(two.getWidth(), two.getHeight());
    try {
      Events eventsA = new Events(), eventsB = new Events();
      GiftPlayer playerA = new GiftPlayer(eventsA), playerB = new GiftPlayer(eventsB);
      long cpuBefore = Process.getElapsedCpuTime();
      playerA.start(a.surface, first, one, SystemClock.elapsedRealtime(), null);
      playerB.start(b.surface, second, two, SystemClock.elapsedRealtime(), null);
      long waitMs = one.getFrames() * 1000L / one.getFps() + 15000;
      check(eventsA.done.await(waitMs, TimeUnit.MILLISECONDS) && eventsB.done.await(waitMs, TimeUnit.MILLISECONDS), "concurrent: both finished");
      check(eventsA.error == null && eventsB.error == null, "concurrent: " + eventsA.error + " / " + eventsB.error);
      long cpuMs = Process.getElapsedCpuTime() - cpuBefore;
      log(String.format(Locale.US, "concurrent %s + %s: dropped %d and %d frames, maxLateMs %d and %d, process cpuMs=%d",
          first.getName(), second.getName(), number(eventsA.ended, "dropped"), number(eventsB.ended, "dropped"),
          number(eventsA.ended, "maxLateMs"), number(eventsB.ended, "maxLateMs"), cpuMs));
    } finally {
      a.release();
      b.release();
    }
  }

  private static boolean failedWith(CompletableFuture<File> future, String code) throws Exception {
    try {
      future.get(120, TimeUnit.SECONDS);
      return false;
    } catch (ExecutionException failure) {
      Throwable cause = failure.getCause();
      return cause instanceof GiftAssetCache.DownloadException && code.equals(((GiftAssetCache.DownloadException) cause).getCode());
    }
  }

  /** Verified HTTPS download, shared requests, refusals, pinning and eviction. */
  private void cacheTest(String url, String sha256, long bytes) throws Exception {
    final File root = new File(work, "cache-test");
    deleteTree(root);
    check(root.mkdirs(), "cache test directory");
    Context context = new ContextWrapper(getContext()) {
      @Override public File getCacheDir() { return root; }
    };
    GiftAssetCache cache = new GiftAssetCache(context);
    check(failedWith(cache.ensure(url.replace("https://", "http://"), sha256, bytes), "invalid-asset"), "cache: plain http is refused");
    check(failedWith(cache.ensure(url, sha256, 30L * 1024 * 1024), "invalid-asset"), "cache: files above 20 MB are refused");
    long started = SystemClock.elapsedRealtime();
    CompletableFuture<File> first = cache.ensure(url, sha256, bytes), second = cache.ensure(url, sha256, bytes);
    check(first == second, "cache: concurrent requests share one download");
    File file = first.get(120, TimeUnit.SECONDS);
    long downloadMs = SystemClock.elapsedRealtime() - started;
    check(file.length() == bytes && file.getName().equals(sha256 + ".mp4"), "cache: verified file stored by hash");
    check(cache.ensure(url, sha256, bytes).isDone(), "cache: a cached file resolves at once");
    StringBuilder wrong = new StringBuilder();
    for (int index = 0; index < 64; index++) wrong.append('0');
    long wrongAt = SystemClock.elapsedRealtime();
    check(failedWith(cache.ensure(url, wrong.toString(), bytes), "hash-mismatch"), "cache: a checksum mismatch is never stored");
    long wrongMs = SystemClock.elapsedRealtime() - wrongAt;
    check(cache.cached(wrong.toString()) == null, "cache: nothing stored for the wrong checksum");
    check(failedWith(cache.ensure(url, "1" + sha256.substring(1), bytes - 1), "size-mismatch"), "cache: a size mismatch is never stored");
    cache.pin(sha256);
    cache.trim(0);
    check(cache.cached(sha256) != null, "cache: a playing (pinned) file survives eviction");
    cache.unpin(sha256);
    cache.trim(0);
    check(cache.cached(sha256) == null, "cache: an unpinned file is evicted above the limit");
    log("PASS cache: HTTPS download " + bytes + " bytes in " + downloadMs + " ms, SHA-256 verified; shared request; http, oversize, checksum ("
        + wrongMs + " ms with retries) and size mismatches refused; pinned file kept, unpinned evicted");
    deleteTree(root);
  }

  private static void deleteTree(File file) {
    File[] children = file.listFiles();
    if (children != null) for (File child : children) deleteTree(child);
    file.delete();
  }

  @Override public void onStart() {
    Bundle result = new Bundle();
    int outcome = Activity.RESULT_OK;
    try {
      work = new File(getContext().getFilesDir(), "giftsmoke");
      deleteTree(work);
      check(work.mkdirs(), "work directory");
      Map<String, Object> device = GiftCapabilities.INSTANCE.describe(getContext());
      log("device " + android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL + " " + device);

      String[] fixtures = argument("fixtures", "").split(",");
      int runs = Integer.parseInt(argument("runs", "3"));
      invalidFiles(asset("synthetic-vapx.mp4"), asset("synthetic-plain.mp4"));
      // "file:matrix:required": required files must decode with the matrix
      // they were encoded with (the server's files); others are reported.
      int pixelFiles = 0;
      for (String entry : argument("pixels", "").split(",")) {
        if (entry.isEmpty()) continue;
        String[] parts = entry.split(":");
        boolean bt709 = parts[1].equals("bt709");
        pixelTest(asset(parts[0]), parts[0], bt709 ? BT709 : BT601, parts[2].equals("1") ? (bt709 ? "BT.709" : "BT.601") : null);
        pixelFiles++;
      }
      check(pixelFiles > 0, "pixel fixtures were provided");
      log("PASS pixels: " + pixelFiles + " files; alpha, transparency, premultiplication and orientation match; server files show their exact colours");

      Memory baseline = new Memory();
      log("memory before gifts " + baseline);
      File standard = null, low = null;
      for (String name : fixtures) {
        if (name.isEmpty()) continue;
        File file = asset(name);
        VapLayout layout = VapLayout.Companion.read(file);
        String decoder = GiftCapabilities.INSTANCE.decoderFor(layout.getVideoWidth(), layout.getVideoHeight(), layout.getFps());
        log(String.format(Locale.US, "fixture %s canvas %dx%d video %dx%d %dfps %d frames %d bytes; hardware decoder: %s",
            name, layout.getWidth(), layout.getHeight(), layout.getVideoWidth(), layout.getVideoHeight(), layout.getFps(), layout.getFrames(), file.length(), decoder));
        if (decoder == null) { log("skip " + name + ": no hardware decoder accepts this size (the app picks a smaller size)"); continue; }
        if (name.contains(".standard.")) standard = file;
        if (name.contains(".low.")) low = file;
        // The consumer buffer is the canvas size, as when the view matches it.
        Consumer consumer = new Consumer(layout.getWidth(), layout.getHeight());
        try {
          for (int run = 1; run <= runs; run++) {
            Played played = play(name, file, layout, consumer, null, true);
            log("play " + describe(name + " #" + run, layout, played));
            checkPlayback(name + " #" + run, layout, played, name.contains(".high.") || name.startsWith("tencent") ? 0.5 : 0.1);
          }
        } finally {
          consumer.release();
        }
      }
      if (standard != null) stopAndReplace(standard, VapLayout.Companion.read(standard));
      if (standard != null && low != null) concurrent(standard, low);
      System.gc();
      Thread.sleep(1000);
      Memory after = new Memory();
      log("memory after gifts " + after + " (before " + baseline + ")");
      check(after.graphicsMb - baseline.graphicsMb < 24, "graphics memory returns after playback");

      String url = argument("download_url", "");
      if (!url.isEmpty()) cacheTest(url, argument("download_sha256", ""), Long.parseLong(argument("download_bytes", "0")));
      else log("skip cache download test (no download_url)");
      log("PASS native gift player: " + checks + " checks");
      result.putString("stream", "PASS native gift player: " + checks + " checks\n");
    } catch (Throwable failure) {
      StringWriter detail = new StringWriter();
      failure.printStackTrace(new PrintWriter(detail));
      result.putString("stream", "FAIL " + detail + "\n");
      outcome = Activity.RESULT_CANCELED;
    } finally {
      if (work != null) deleteTree(work);
    }
    finish(outcome, result);
  }
}
