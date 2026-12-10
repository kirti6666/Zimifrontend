package expo.modules.binzogiftplayer

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.SurfaceTexture
import android.os.SystemClock
import android.util.Log
import android.view.MotionEvent
import android.view.TextureView
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs

/** Transparent native surface for one VAP gift at a time.
 *
 * A TextureView composites inside the normal view hierarchy, so the gift sits
 * above the WebView (and the call's SurfaceView videos behind it) and below
 * later React Native views. It never takes touches or accessibility focus:
 * calls stay usable while a gift plays.
 *
 * React Native sizes this view to the animation's own proportions. When the
 * animation is smaller than the view, its buffers keep the animation's size
 * and the compositor scales them: less GPU memory and shader work during a
 * call, with the same bilinear result as scaling in the shader. */
@SuppressLint("ViewConstructor")
class BinzoGiftView(context: Context, appContext: AppContext) : ExpoView(context, appContext), TextureView.SurfaceTextureListener {
  private companion object { const val TAG = "BinzoGift" }

  private val onGiftEvent by EventDispatcher()
  private val textureView = TextureView(context).apply {
    isOpaque = false
    surfaceTextureListener = this@BinzoGiftView
    isClickable = false
    isFocusable = false
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
  }
  private var surface: SurfaceTexture? = null
  private var request: Request? = null
  private var player: GiftPlayer? = null
  // A stopped player may still be releasing its decoder and EGL surface.
  private var retiring: GiftPlayer? = null
  private var playingId: String? = null
  private var canvas: VapLayout? = null

  private class Request(val playId: String, val path: String, val sha256: String?, val requestedAt: Long, val playbackRate: Float) {
    val pinned = AtomicBoolean(false)
    var consumed = false
    val started = AtomicBoolean(false)
    val finished = AtomicBoolean(false)
  }

  init {
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    isClickable = false
    isFocusable = false
    addView(textureView)
  }

  /** `source`: { playId, path, sha256, playbackRate? }. A new playId plays once. */
  fun setSource(source: Map<String, Any?>?) {
    val playId = source?.get("playId") as? String
    val path = source?.get("path") as? String
    if (playId == null || path == null) { stopPlayback(); request = null; return }
    if (playId == request?.playId) return
    stopPlayback()
    val rate = (source["playbackRate"] as? Number)?.toFloat()?.takeIf { it.isFinite() }?.coerceIn(0.5f, 2f) ?: 1f
    request = Request(playId, path, source["sha256"] as? String, SystemClock.elapsedRealtime(), rate)
    startIfReady()
  }

  private fun startIfReady() {
    val next = request ?: return
    val output = surface ?: return
    if (playingId == next.playId || next.consumed) return
    // A recreated TextureView must never restart an already consumed gift.
    // A new server event supplies a new playId and therefore a new Request.
    next.consumed = true
    playingId = next.playId
    val file = File(next.path)
    val layout = try { VapLayout.read(file) } catch (error: Exception) {
      finish(next, "error", mapOf("code" to "invalid-file", "message" to (error.message ?: "Not a VAP file")))
      return
    }
    canvas = layout
    applyBufferSize(output)
    // A playing file is never evicted from the cache.
    next.sha256?.let { BinzoGiftPlayerModule.cache?.pin(it); next.pinned.set(true) }
    val created = GiftPlayer(object : GiftPlayer.Listener {
      override fun onStarted(info: Map<String, Any>) {
        next.started.set(true)
        if (!next.finished.get()) emit(next.playId, "started", info)
      }
      override fun onEnded(info: Map<String, Any>) = finish(next, "ended", info)
      override fun onError(code: String, message: String) {
        Log.w(TAG, "gift ${next.playId} failed: $code $message")
        finish(next, "error", mapOf("code" to code, "message" to message))
      }
    })
    player = created
    created.start(output, file, layout, next.requestedAt, after = retiring, playbackRate = next.playbackRate)
  }

  /** Smaller buffers only when this view has the animation's proportions;
   * otherwise the view's own size, and the shader letterboxes (contain). */
  private fun applyBufferSize(output: SurfaceTexture) {
    val layout = canvas ?: return
    val width = textureView.width
    val height = textureView.height
    if (width <= 0 || height <= 0) return
    val aspect = layout.width.toFloat() / layout.height
    val sameShape = abs(width.toFloat() / height - aspect) < 0.02f * aspect
    if (sameShape && layout.width < width && layout.height < height) output.setDefaultBufferSize(layout.width, layout.height)
    else output.setDefaultBufferSize(width, height)
  }

  private fun release(request: Request) {
    if (request.pinned.compareAndSet(true, false)) request.sha256?.let { BinzoGiftPlayerModule.cache?.unpin(it) }
  }

  private fun emit(playId: String, type: String, info: Map<String, Any>) {
    post { onGiftEvent(mapOf("playId" to playId, "type" to type) + info) }
  }

  private fun finish(request: Request, type: String, info: Map<String, Any>) {
    if (!request.finished.compareAndSet(false, true)) return
    release(request)
    post {
      // The first-frame JS event may still be queued when a surface disappears.
      // Report the native fact at dispatch time so the page cannot replay it
      // through a fallback just because its started callback arrived late.
      val status = if (type == "error") mapOf("started" to request.started.get()) else emptyMap()
      onGiftEvent(mapOf("playId" to request.playId, "type" to type) + info + status)
    }
  }

  private fun stopPlayback() {
    val current = player ?: return
    player = null
    playingId = null
    retiring = current
    current.stop()
    request?.let { it.finished.set(true); release(it) }
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val width = right - left
    val height = bottom - top
    textureView.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    textureView.layout(0, 0, width, height)
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent?) = false
  override fun onInterceptTouchEvent(event: MotionEvent?) = false

  override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
    surface = texture
    startIfReady()
  }

  // TextureView resets its buffer size to the view's on every resize.
  override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = applyBufferSize(texture)

  override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
    // Stop and wait briefly so the decoder never draws into a released surface.
    val current = player ?: retiring
    request?.takeIf { it.consumed }?.let {
      finish(it, "error", mapOf("code" to "playback-failed", "message" to "The gift surface was destroyed"))
    }
    stopPlayback()
    current?.stop(waitMs = 300)
    retiring = null
    surface = null
    return true
  }

  override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit

  fun destroy() {
    stopPlayback()
    request = null
  }
}
