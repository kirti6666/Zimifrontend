package expo.modules.binzogiftplayer

import android.graphics.SurfaceTexture
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.os.Process
import android.os.SystemClock
import android.util.Log
import android.view.Surface
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.math.ceil

/** Plays one VAP file once into a transparent TextureView surface.
 *
 * One thread owns everything: MediaExtractor -> hardware MediaCodec -> decoder
 * SurfaceTexture (external OES texture) -> GLES2 shader that joins the colour
 * and alpha regions -> EGL window surface of the TextureView. Frames are paced
 * by their presentation timestamps; a frame later than one interval is skipped
 * (counted as dropped) so the animation keeps its real duration.
 *
 * Colour is premultiplied in the file (VapTool convention), and TextureView
 * composites premultiplied RGBA, so the shader writes it without blending.
 * The process-wide EGL display is never terminated: WebRTC and the beauty
 * engine use it too. */
class GiftPlayer(private val listener: Listener) {
  interface Listener {
    fun onStarted(info: Map<String, Any>)
    fun onEnded(info: Map<String, Any>)
    fun onError(code: String, message: String)
  }

  class PlaybackException(val code: String, message: String, cause: Throwable? = null) : Exception(message, cause)

  companion object {
    private const val TAG = "BinzoGift"
    private const val TIMEOUT_US = 10_000L
    private val frameHandler: Handler by lazy { Handler(HandlerThread("BinzoGiftFrames").apply { start() }.looper) }
    // Compression leaves alpha a few levels away from 0 and 255 in flat areas.
    private const val ALPHA_LOW = 3f / 255f
    private const val ALPHA_HIGH = 252f / 255f

    private const val VERTEX_SHADER = """
      uniform mat4 uTexMatrix;
      attribute vec4 aPosition;
      attribute vec4 aRgbCoord;
      attribute vec4 aAlphaCoord;
      varying GIFT_COORD_PRECISION vec2 vRgb;
      varying GIFT_COORD_PRECISION vec2 vAlpha;
      void main() {
        gl_Position = aPosition;
        vRgb = (uTexMatrix * aRgbCoord).xy;
        vAlpha = (uTexMatrix * aAlphaCoord).xy;
      }
    """

    private const val FRAGMENT_SHADER = """
      #extension GL_OES_EGL_image_external : require
      precision mediump float;
      uniform samplerExternalOES uTexture;
      uniform vec2 uAlphaRange;
      varying GIFT_COORD_PRECISION vec2 vRgb;
      varying GIFT_COORD_PRECISION vec2 vAlpha;
      void main() {
        vec3 colour = texture2D(uTexture, vRgb).rgb;
        float matte = texture2D(uTexture, vAlpha).g;
        float alpha = clamp((matte - uAlphaRange.x) / (uAlphaRange.y - uAlphaRange.x), 0.0, 1.0);
        // Keep the colour premultiplied by the cleaned alpha, and never brighter
        // than it: compression overshoot would otherwise glow on light screens.
        vec3 premultiplied = colour * (alpha / max(matte, 1.0 / 255.0));
        gl_FragColor = vec4(min(premultiplied, vec3(alpha)), alpha);
      }
    """
  }

  @Volatile private var stopRequested = false
  private var thread: Thread? = null

  /** Starts playback on its own thread; `surface` is the TextureView's SurfaceTexture.
   * A surface takes one producer at a time, so the thread first waits (off the
   * UI thread) for `after`, a stopped player on the same surface, to let go. */
  @JvmOverloads
  fun start(surface: SurfaceTexture, file: File, layout: VapLayout, requestedAt: Long, after: GiftPlayer? = null, playbackRate: Float = 1f) {
    check(thread == null) { "A GiftPlayer plays once" }
    val rate = if (playbackRate.isFinite()) playbackRate.coerceIn(0.5f, 2f) else 1f
    thread = Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_DISPLAY)
      after?.thread?.join(1500)
      if (stopRequested) return@Thread
      try { play(surface, file, layout, requestedAt, rate) }
      catch (error: PlaybackException) { if (!stopRequested) listener.onError(error.code, error.message ?: error.code) }
      catch (error: Throwable) {
        Log.w(TAG, "playback failed", error)
        if (!stopRequested) listener.onError("playback-failed", error.message ?: "Playback failed")
      }
    }, "BinzoGiftPlayer").apply { start() }
  }

  /** Stops decoding; the thread releases the decoder and GL objects itself. */
  fun stop(waitMs: Long = 0) {
    stopRequested = true
    if (waitMs > 0) thread?.join(waitMs)
  }

  private fun play(output: SurfaceTexture, file: File, layout: VapLayout, requestedAt: Long, playbackRate: Float) {
    val egl = Egl(output)
    var extractor: MediaExtractor? = null
    var codec: MediaCodec? = null
    var decoderTexture: SurfaceTexture? = null
    var decoderSurface: Surface? = null
    var program = 0
    var texture = 0
    try {
      texture = createExternalTexture()
      program = createProgram()
      val frameLock = ReentrantLock()
      val frameReady = frameLock.newCondition()
      var frameAvailable = false
      decoderTexture = SurfaceTexture(texture).apply {
        // Callbacks on a dedicated thread: a busy UI thread must not delay frames.
        setOnFrameAvailableListener({ frameLock.withLock { frameAvailable = true; frameReady.signalAll() } }, frameHandler)
      }
      decoderSurface = Surface(decoderTexture)

      extractor = MediaExtractor().apply { setDataSource(file.path) }
      val track = (0 until extractor.trackCount).firstOrNull { index ->
        extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_VIDEO_AVC
      } ?: throw PlaybackException("invalid-file", "No H.264 video track")
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val videoWidth = format.getInteger(MediaFormat.KEY_WIDTH)
      val videoHeight = format.getInteger(MediaFormat.KEY_HEIGHT)
      if (videoWidth != layout.videoWidth || videoHeight != layout.videoHeight)
        throw PlaybackException("invalid-file", "Video size does not match its VAP layout")
      val decoderName = GiftCapabilities.decoderFor(videoWidth, videoHeight, ceil(layout.fps * playbackRate).toInt())
        ?: throw PlaybackException("unsupported", "No hardware decoder for ${videoWidth}x$videoHeight")
      codec = MediaCodec.createByCodecName(decoderName).apply {
        configure(format, decoderSurface, null, 0)
        start()
      }

      val geometry = Geometry(layout)
      val bindings = ShaderBindings(program, texture, geometry)
      val matrix = FloatArray(16)
      val info = MediaCodec.BufferInfo()
      val frameIntervalNs = (1_000_000_000.0 / layout.fps.coerceIn(1, 60) / playbackRate).toLong()
      var inputDone = false
      var outputDone = false
      var clockStart = -1L
      var firstPtsUs = 0L
      var rendered = 0
      var dropped = 0
      var lastDueNs = 0L
      var maxLateMs = 0L
      while (!outputDone && !stopRequested) {
        if (!inputDone) {
          val inputIndex = codec.dequeueInputBuffer(TIMEOUT_US)
          if (inputIndex >= 0) {
            val buffer = codec.getInputBuffer(inputIndex)!!
            val size = extractor.readSampleData(buffer, 0)
            if (size < 0) {
              codec.queueInputBuffer(inputIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(inputIndex, 0, size, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val outputIndex = codec.dequeueOutputBuffer(info, TIMEOUT_US)
        if (outputIndex < 0) continue
        val endOfStream = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
        if (endOfStream && info.size == 0) {
          codec.releaseOutputBuffer(outputIndex, false)
          outputDone = true
          continue
        }
        val now = System.nanoTime()
        if (clockStart < 0) { clockStart = now; firstPtsUs = info.presentationTimeUs }
        val dueNs = clockStart + ((info.presentationTimeUs - firstPtsUs) * 1000.0 / playbackRate).toLong()
        val lateNs = now - dueNs
        if (rendered > 0 && lateNs > frameIntervalNs) {
          codec.releaseOutputBuffer(outputIndex, false)
          dropped++
          maxLateMs = maxOf(maxLateMs, lateNs / 1_000_000)
        } else {
          if (dueNs > now) sleepUntil(dueNs)
          codec.releaseOutputBuffer(outputIndex, true)
          frameLock.withLock {
            // Short waits keep stop() responsive; 500 ms without a frame is a stall.
            val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(500)
            while (!frameAvailable && !stopRequested && System.nanoTime() < deadline) frameReady.awaitNanos(TimeUnit.MILLISECONDS.toNanos(20))
            if (!frameAvailable && !stopRequested) throw PlaybackException("decoder-stalled", "The decoder stopped producing frames")
            frameAvailable = false
          }
          if (stopRequested) break
          decoderTexture.updateTexImage()
          decoderTexture.getTransformMatrix(matrix)
          draw(egl, bindings, matrix, layout)
          egl.swap()
          rendered++
          // Decoder/driver setup can delay the first presentation. Start the
          // animation's timeline when it is actually visible, so cold shader
          // initialization does not immediately skip the following frames.
          if (rendered == 1) clockStart = System.nanoTime()
          lastDueNs = if (rendered == 1) clockStart else dueNs
          if (rendered == 1) listener.onStarted(mapOf(
            "firstFrameMs" to (SystemClock.elapsedRealtime() - requestedAt),
            "decoder" to decoderName, "videoWidth" to videoWidth, "videoHeight" to videoHeight, "playbackRate" to playbackRate,
          ))
        }
        if (endOfStream) outputDone = true
      }
      if (!stopRequested && rendered == 0) throw PlaybackException("no-frames", "The animation has no playable frames")
      if (!stopRequested) {
        // Show the last frame for its full interval, then leave the surface clear.
        sleepUntil(lastDueNs + frameIntervalNs)
        egl.clear()
        val playedMs = (System.nanoTime() - clockStart) / 1_000_000
        Log.i(TAG, "played ${layout.width}x${layout.height} rate=$playbackRate frames=$rendered dropped=$dropped maxLateMs=$maxLateMs ms=$playedMs decoder=$decoderName")
        listener.onEnded(mapOf("frames" to rendered, "dropped" to dropped, "playedMs" to playedMs, "maxLateMs" to maxLateMs))
      }
    } catch (error: PlaybackException) {
      throw error
    } catch (error: MediaCodec.CodecException) {
      throw PlaybackException("decoder-error", "The hardware decoder failed", error)
    } catch (error: java.io.IOException) {
      throw PlaybackException("invalid-file", "The animation file could not be read", error)
    } finally {
      try { codec?.stop() } catch (_: Throwable) {}
      try { codec?.release() } catch (_: Throwable) {}
      try { extractor?.release() } catch (_: Throwable) {}
      decoderSurface?.release()
      decoderTexture?.release()
      if (program != 0) GLES20.glDeleteProgram(program)
      if (texture != 0) GLES20.glDeleteTextures(1, intArrayOf(texture), 0)
      egl.release()
    }
  }

  private fun sleepUntil(targetNs: Long) {
    while (!stopRequested) {
      val remainingMs = (targetNs - System.nanoTime()) / 1_000_000
      if (remainingMs <= 0) return
      Thread.sleep(minOf(remainingMs, 20))
    }
  }

  private fun draw(egl: Egl, bindings: ShaderBindings, matrix: FloatArray, layout: VapLayout) {
    egl.updateSize()
    val surfaceWidth = egl.width
    val surfaceHeight = egl.height
    GLES20.glViewport(0, 0, surfaceWidth, surfaceHeight)
    GLES20.glClearColor(0f, 0f, 0f, 0f)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
    // Contain: the whole canvas, centred, with its own proportions.
    val scale = minOf(surfaceWidth.toFloat() / layout.width, surfaceHeight.toFloat() / layout.height)
    val width = Math.round(layout.width * scale)
    val height = Math.round(layout.height * scale)
    GLES20.glViewport((surfaceWidth - width) / 2, (surfaceHeight - height) / 2, width, height)
    GLES20.glUniformMatrix4fv(bindings.matrix, 1, false, matrix, 0)
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    checkGl("draw")
  }

  /** This context belongs to one player. Resolve names and bind immutable
   * geometry once, keeping allocations and driver lookups out of every frame. */
  private class ShaderBindings(program: Int, texture: Int, geometry: Geometry) {
    val matrix = GLES20.glGetUniformLocation(program, "uTexMatrix")

    init {
      GLES20.glDisable(GLES20.GL_BLEND)
      GLES20.glUseProgram(program)
      GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
      GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture)
      GLES20.glUniform1i(GLES20.glGetUniformLocation(program, "uTexture"), 0)
      GLES20.glUniform2f(GLES20.glGetUniformLocation(program, "uAlphaRange"), ALPHA_LOW, ALPHA_HIGH)
      for ((name, buffer) in listOf("aPosition" to geometry.position, "aRgbCoord" to geometry.rgb, "aAlphaCoord" to geometry.alpha)) {
        val location = GLES20.glGetAttribLocation(program, name)
        GLES20.glEnableVertexAttribArray(location)
        buffer.position(0)
        GLES20.glVertexAttribPointer(location, 2, GLES20.GL_FLOAT, false, 0, buffer)
      }
    }
  }

  /** Quad and texture coordinates. Texture space has its origin at the bottom
   * left (the SurfaceTexture matrix maps it to the decoded buffer, including
   * any crop); coordinates sit on texel centres so the gap is never sampled. */
  private class Geometry(layout: VapLayout) {
    val position: FloatBuffer = floats(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)
    val rgb: FloatBuffer = region(layout.rgbFrame, layout)
    val alpha: FloatBuffer = region(layout.alphaFrame, layout)

    companion object {
      fun floats(vararg values: Float): FloatBuffer = ByteBuffer.allocateDirect(values.size * 4).order(ByteOrder.nativeOrder())
        .asFloatBuffer().apply { put(values); position(0) }

      fun region(frame: IntArray, layout: VapLayout): FloatBuffer {
        val (x, y, width, height) = frame.toList()
        val left = (x + 0.5f) / layout.videoWidth
        val right = (x + width - 0.5f) / layout.videoWidth
        val top = 1f - (y + 0.5f) / layout.videoHeight
        val bottom = 1f - (y + height - 0.5f) / layout.videoHeight
        // Vertex order: bottom-left, bottom-right, top-left, top-right.
        return floats(left, bottom, right, bottom, left, top, right, top)
      }
    }
  }

  private fun createExternalTexture(): Int {
    val ids = IntArray(1)
    GLES20.glGenTextures(1, ids, 0)
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, ids[0])
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    checkGl("texture")
    return ids[0]
  }

  private fun createProgram(): Int {
    fun compile(type: Int, source: String): Int {
      val shader = GLES20.glCreateShader(type)
      GLES20.glShaderSource(shader, source)
      GLES20.glCompileShader(shader)
      val status = IntArray(1)
      GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0)
      if (status[0] == 0) {
        val log = GLES20.glGetShaderInfoLog(shader)
        GLES20.glDeleteShader(shader)
        throw PlaybackException("gl-error", "Shader compile failed: $log")
      }
      return shader
    }
    // Packed colour + alpha can exceed 2048 texels. mediump coordinates can
    // quantize neighbouring pixels there, losing fine petals and matte edges.
    // GLES2 allows fragment highp to be absent, so use the same supported
    // precision in both shaders and retain mediump on those older GPUs.
    val precision = IntArray(1)
    GLES20.glGetShaderPrecisionFormat(GLES20.GL_FRAGMENT_SHADER, GLES20.GL_HIGH_FLOAT, IntArray(2), 0, precision, 0)
    val coordinatePrecision = if (precision[0] > 0) "highp" else "mediump"
    val vertex = compile(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER.replace("GIFT_COORD_PRECISION", coordinatePrecision))
    val fragment = try { compile(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER.replace("GIFT_COORD_PRECISION", coordinatePrecision)) }
      catch (error: Throwable) { GLES20.glDeleteShader(vertex); throw error }
    val program = GLES20.glCreateProgram()
    GLES20.glAttachShader(program, vertex)
    GLES20.glAttachShader(program, fragment)
    GLES20.glLinkProgram(program)
    GLES20.glDeleteShader(vertex)
    GLES20.glDeleteShader(fragment)
    val status = IntArray(1)
    GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, status, 0)
    if (status[0] == 0) {
      val log = GLES20.glGetProgramInfoLog(program)
      GLES20.glDeleteProgram(program)
      throw PlaybackException("gl-error", "Program link failed: $log")
    }
    return program
  }

  private fun checkGl(step: String) {
    val error = GLES20.glGetError()
    if (error != GLES20.GL_NO_ERROR) throw PlaybackException("gl-error", "GL error 0x${Integer.toHexString(error)} at $step")
  }

  /** EGL context + window surface for the TextureView, current on this thread. */
  private class Egl(output: SurfaceTexture) {
    private val display: EGLDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    private val context: EGLContext
    private val surface: EGLSurface
    private val sizeValue = IntArray(1)
    var width = 0
      private set
    var height = 0
      private set

    init {
      if (display == EGL14.EGL_NO_DISPLAY) throw PlaybackException("gl-error", "No EGL display")
      val version = IntArray(2)
      if (!EGL14.eglInitialize(display, version, 0, version, 1)) throw PlaybackException("gl-error", "EGL initialize failed")
      val configs = arrayOfNulls<EGLConfig>(1)
      val count = IntArray(1)
      val attributes = intArrayOf(
        EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
        EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT, EGL14.EGL_NONE,
      )
      if (!EGL14.eglChooseConfig(display, attributes, 0, configs, 0, 1, count, 0) || count[0] == 0 || configs[0] == null)
        throw PlaybackException("gl-error", "No RGBA8888 EGL config")
      context = EGL14.eglCreateContext(display, configs[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
      if (context == EGL14.EGL_NO_CONTEXT) throw PlaybackException("gl-error", "EGL context failed")
      surface = EGL14.eglCreateWindowSurface(display, configs[0], output, intArrayOf(EGL14.EGL_NONE), 0)
      if (surface == EGL14.EGL_NO_SURFACE) {
        EGL14.eglDestroyContext(display, context)
        throw PlaybackException("gl-error", "EGL window surface failed")
      }
      if (!EGL14.eglMakeCurrent(display, surface, surface, context)) {
        EGL14.eglDestroySurface(display, surface)
        EGL14.eglDestroyContext(display, context)
        throw PlaybackException("gl-error", "EGL make current failed")
      }
    }

    fun updateSize() {
      EGL14.eglQuerySurface(display, surface, EGL14.EGL_WIDTH, sizeValue, 0)
      width = sizeValue[0]
      EGL14.eglQuerySurface(display, surface, EGL14.EGL_HEIGHT, sizeValue, 0)
      height = sizeValue[0]
    }

    fun swap() {
      if (!EGL14.eglSwapBuffers(display, surface)) throw PlaybackException("gl-error", "The gift surface went away")
    }

    fun clear() {
      updateSize()
      GLES20.glViewport(0, 0, width, height)
      GLES20.glClearColor(0f, 0f, 0f, 0f)
      GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
      EGL14.eglSwapBuffers(display, surface)
    }

    fun release() {
      EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      EGL14.eglDestroySurface(display, surface)
      EGL14.eglDestroyContext(display, context)
      EGL14.eglReleaseThread()
    }
  }
}
