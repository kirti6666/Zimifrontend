package com.binzolive.orientationsmoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.graphics.Matrix;
import android.opengl.GLES20;
import android.os.Bundle;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.nio.ByteBuffer;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.webrtc.EglBase;
import org.webrtc.GlRectDrawer;
import org.webrtc.GlUtil;
import org.webrtc.PeerConnectionFactory;
import org.webrtc.SurfaceTextureHelper;
import org.webrtc.TextureBufferImpl;
import org.webrtc.ThreadUtils;
import org.webrtc.VideoFrame;
import org.webrtc.VideoFrameDrawer;
import org.webrtc.VideoProcessor;
import org.webrtc.YuvConverter;

/** Runs real GLES rendering through the installed app's camera processor.
 * The asymmetrical texture and non-square frame catch rotation-axis mistakes;
 * existing texture transforms catch incorrect matrix multiplication order.
 * No Activity, real capture device, account, or beauty SDK session is opened. */
public final class VideoOrientationSmoke extends Instrumentation {
  private static final int WIDTH = 32, HEIGHT = 24;
  private static final long TIMESTAMP = 1234567890123L;
  private Object beauty, frontProcessor, rearProcessor;
  private Method setBeautyEnabled;
  private Constructor<?> effectChain;
  private int caseCount;
  private VideoFrameDrawer frameDrawer;
  private GlRectDrawer rectDrawer;
  private YuvConverter converter;

  @Override public void onCreate(Bundle arguments) {
    super.onCreate(arguments);
    start();
  }

  private static void check(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }

  private void prepareProcessor() throws Exception {
    ClassLoader loader = getTargetContext().getClassLoader();
    Class<?> controller = loader.loadClass("expo.modules.binzomedia.BeautyController");
    beauty = controller.getField("INSTANCE").get(null);
    setBeautyEnabled = controller.getMethod("setEnabled", boolean.class);
    // This deliberately tests unsupported-SDK pass-through on x86 emulators.
    // Refuse an ARM environment so enabling beauty cannot create an SDK session.
    check(!(Boolean) controller.getMethod("getSupported").invoke(beauty),
        "Use an x86 emulator: this fixture must not start a licensed beauty SDK session");
    Class<?> processor = loader.loadClass("expo.modules.binzomedia.FacebetterFrameProcessor");
    Constructor<?> constructor = processor.getDeclaredConstructor(boolean.class);
    constructor.setAccessible(true);
    frontProcessor = constructor.newInstance(true);
    rearProcessor = constructor.newInstance(false);
    effectChain = loader.loadClass("com.oney.WebRTCModule.videoEffects.VideoEffectProcessor")
        .getConstructor(List.class, SurfaceTextureHelper.class);
  }

  private static Matrix sourceTransform(int transform) {
    Matrix matrix = new Matrix();
    if (transform == 1) {
      matrix.setScale(1f, -1f, .5f, .5f);
    } else if (transform == 2) {
      matrix.setScale(.75f, .625f);
      matrix.postTranslate(.125f, .1875f);
    } else if (transform == 3) {
      matrix.setRotate(90f, .5f, .5f);
    }
    return matrix;
  }

  private static int makeTexture() {
    int id = GlUtil.generateTexture(GLES20.GL_TEXTURE_2D);
    ByteBuffer pixels = ByteBuffer.allocateDirect(WIDTH * HEIGHT * 4);
    for (int y = 0; y < HEIGHT; y++) {
      for (int x = 0; x < WIDTH; x++) {
        // A distinct gradient in every channel, with an off-centre bright marker.
        // No pair of rows/columns is reflection-symmetric.
        boolean marker = x >= 3 && x <= 8 && y >= 14 && y <= 18;
        pixels.put((byte) (marker ? 241 : 17 + x * 5));
        pixels.put((byte) (marker ? 33 : 23 + y * 7));
        pixels.put((byte) (marker ? 97 : 11 + ((x * 7 + y * 3) % 211)));
        pixels.put((byte) 255);
      }
    }
    pixels.rewind();
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, id);
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, WIDTH, HEIGHT,
        0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixels);
    GlUtil.checkNoGLES2Error("create asymmetric texture");
    return id;
  }

  private byte[] render(VideoFrame frame) {
    int width = frame.getRotatedWidth(), height = frame.getRotatedHeight();
    int destination = GlUtil.generateTexture(GLES20.GL_TEXTURE_2D);
    int[] framebuffer = new int[1];
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, destination);
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, width, height,
        0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null);
    GLES20.glGenFramebuffers(1, framebuffer, 0);
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, framebuffer[0]);
    GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0,
        GLES20.GL_TEXTURE_2D, destination, 0);
    try {
      check(GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE,
          "complete output framebuffer");
      GLES20.glDisable(GLES20.GL_BLEND);
      GLES20.glClearColor(0f, 0f, 0f, 0f);
      GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
      frameDrawer.drawFrame(frame, rectDrawer, null, 0, 0, width, height);
      ByteBuffer buffer = ByteBuffer.allocateDirect(width * height * 4);
      GLES20.glReadPixels(0, 0, width, height, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, buffer);
      GlUtil.checkNoGLES2Error("render and read orientation pixels");
      byte[] output = new byte[buffer.capacity()];
      buffer.rewind();
      buffer.get(output);
      return output;
    } finally {
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);
      GLES20.glDeleteFramebuffers(1, framebuffer, 0);
      GLES20.glDeleteTextures(1, new int[] { destination }, 0);
    }
  }

  private static void comparePixels(byte[] expected, byte[] actual, int width, int height,
      boolean mirrored, String label) {
    check(expected.length == actual.length, label + ": output dimensions");
    for (int y = 0; y < height; y++) {
      for (int x = 0; x < width; x++) {
        int source = (y * width + (mirrored ? width - 1 - x : x)) * 4;
        int destination = (y * width + x) * 4;
        for (int channel = 0; channel < 4; channel++) {
          int difference = Math.abs((expected[source + channel] & 255) - (actual[destination + channel] & 255));
          check(difference <= 2, label + ": unexpected pixel at " + x + "," + y
              + " channel " + channel + "; error=" + difference + "; expected horizontal reflection=" + mirrored);
        }
      }
    }
  }

  private static void checkAsymmetric(byte[] pixels, int width, int height, String label) {
    int differences = 0, visiblePixels = 0;
    for (int y = 0; y < height; y++) {
      for (int x = 0; x < width; x++) {
        int here = (y * width + x) * 4, opposite = (y * width + width - 1 - x) * 4;
        if ((pixels[here + 3] & 255) > 250) visiblePixels++;
        for (int channel = 0; channel < 3; channel++) {
          if (Math.abs((pixels[here + channel] & 255) - (pixels[opposite + channel] & 255)) > 8) {
            differences++;
            break;
          }
        }
      }
    }
    check(visiblePixels == width * height, label + ": fixture must fill the frame");
    check(differences > width * height / 2, label + ": fixture must visibly distinguish a horizontal reflection");
  }

  private void runCase(SurfaceTextureHelper helper, boolean enabled, boolean front,
      int rotation, int transform) throws Exception {
    String label = "beauty=" + enabled + " front=" + front + " rotation=" + rotation + " sourceTransform=" + transform;
    int texture = makeTexture();
    AtomicInteger releases = new AtomicInteger();
    TextureBufferImpl buffer = new TextureBufferImpl(WIDTH, HEIGHT, VideoFrame.TextureBuffer.Type.RGB,
        texture, sourceTransform(transform), helper.getHandler(), converter, () -> {
          releases.incrementAndGet();
          GLES20.glDeleteTextures(1, new int[] { texture }, 0);
        });
    VideoFrame input = new VideoFrame(buffer, rotation, TIMESTAMP);
    VideoFrame output = null;
    boolean inputReleased = false;
    try {
      byte[] original = render(input);
      checkAsymmetric(original, input.getRotatedWidth(), input.getRotatedHeight(), label);
      float[] initialMatrix = new float[9];
      buffer.getTransformMatrix().getValues(initialMatrix);
      VideoProcessor chain = (VideoProcessor) effectChain.newInstance(
          Collections.singletonList(front ? frontProcessor : rearProcessor), helper);
      final VideoFrame[] received = new VideoFrame[1];
      chain.setSink(frame -> {
        check(received[0] == null, label + ": exactly one sink frame");
        frame.retain();
        received[0] = frame;
      });
      chain.onFrameCaptured(input);
      output = received[0];
      check(output != null, label + ": effect chain must deliver an owned sink frame");
      check(output.getTimestampNs() == TIMESTAMP, label + ": timestamp preserved");
      check(output.getRotation() == rotation, label + ": rotation metadata preserved");
      check(output.getBuffer().getWidth() == WIDTH && output.getBuffer().getHeight() == HEIGHT,
          label + ": source dimensions preserved");
      check(output.getBuffer() instanceof VideoFrame.TextureBuffer, label + ": texture remains on GPU");
      check(((VideoFrame.TextureBuffer) output.getBuffer()).getTextureId() == texture,
          label + ": transform must reuse the source texture");
      float[] afterMatrix = new float[9];
      buffer.getTransformMatrix().getValues(afterMatrix);
      for (int index = 0; index < 9; index++) check(initialMatrix[index] == afterMatrix[index], label + ": input transform untouched");
      comparePixels(original, render(input), input.getRotatedWidth(), input.getRotatedHeight(), false,
          label + " original remains intact");
      input.release();
      inputReleased = true;
      check(releases.get() == 0, label + ": returned frame retains the input texture");
      comparePixels(original, render(output), output.getRotatedWidth(), output.getRotatedHeight(), front, label);
      output.release();
      output = null;
      check(releases.get() == 1, label + ": texture released exactly once");
      caseCount++;
    } finally {
      if (output != null) output.release();
      if (!inputReleased) input.release();
    }
  }

  @Override public void onStart() {
    Bundle result = new Bundle();
    int outcome = Activity.RESULT_OK;
    EglBase rootEgl = null;
    SurfaceTextureHelper helper = null;
    Boolean previousEnabled = null;
    try {
      prepareProcessor();
      previousEnabled = (Boolean) beauty.getClass().getMethod("getEnabled").invoke(beauty);
      PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(getTargetContext()).createInitializationOptions());
      rootEgl = EglBase.create();
      helper = SurfaceTextureHelper.create("BinzoOrientationGpuTest", rootEgl.getEglBaseContext());
      check(helper != null, "create offscreen WebRTC GL thread");
      final SurfaceTextureHelper glHelper = helper;
      final Throwable[] failure = new Throwable[1];
      ThreadUtils.invokeAtFrontUninterruptibly(helper.getHandler(), () -> {
        frameDrawer = new VideoFrameDrawer();
        rectDrawer = new GlRectDrawer();
        converter = new YuvConverter();
        try {
          for (boolean enabled : new boolean[] { false, true }) {
            setBeautyEnabled.invoke(beauty, enabled);
            for (boolean front : new boolean[] { false, true }) {
              for (int rotation : new int[] { 0, 90, 180, 270 }) {
                for (int transform = 0; transform < 4; transform++) runCase(glHelper, enabled, front, rotation, transform);
              }
            }
          }
        } catch (Throwable error) {
          failure[0] = error;
        } finally {
          frameDrawer.release();
          rectDrawer.release();
          converter.release();
        }
      });
      if (failure[0] != null) throw new RuntimeException("GPU orientation regression", failure[0]);
      check(caseCount == 64, "all rotation, facing, source-transform, and beauty fallback cases ran");
      result.putString("stream", "PASS native video orientation: 64 GPU cases through installed WebRTC effect chain; front frames horizontally reflected in display space; rear unchanged; rotations 0/90/180/270; identity, vertical, cropped, and rotated texture transforms; beauty disabled/unavailable; upright post-beauty-shaped RGB input; preserved timestamp/rotation/dimensions; source intact; zero-copy textures released exactly once.\n");
    } catch (Throwable failure) {
      StringWriter detail = new StringWriter();
      failure.printStackTrace(new PrintWriter(detail));
      result.putString("stream", detail.toString());
      outcome = Activity.RESULT_CANCELED;
    } finally {
      if (previousEnabled != null) {
        try { setBeautyEnabled.invoke(beauty, previousEnabled); } catch (Exception ignored) { }
      }
      if (helper != null) helper.dispose();
      if (rootEgl != null) rootEgl.release();
    }
    finish(outcome, result);
  }
}
