package expo.modules.binzomedia

import android.opengl.EGL14
import com.oney.WebRTCModule.videoEffects.VideoFrameProcessor
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoFrame

/**
 * Beauty and outgoing orientation share a processor because WebRTC stops its
 * effect chain on a null result. A missing/failed beauty effect must therefore
 * still reflect the front camera, keeping preview and transmitted video alike.
 */
internal class FacebetterFrameProcessor(private val mirrorSelfie: Boolean = false) : VideoFrameProcessor {
  override fun process(frame: VideoFrame, textureHelper: SurfaceTextureHelper): VideoFrame? {
    val processed = processBeauty(frame)
    if (!mirrorSelfie) return processed
    val mirrored = CameraFrameOrientation.mirror(processed ?: frame) ?: return processed
    // The new wrapper retained this output. Relinquish our original reference
    // while its native texture remains alive for preview and encoding.
    processed?.release()
    return mirrored
  }

  private fun processBeauty(frame: VideoFrame): VideoFrame? {
    if (!BeautyController.enabled || !BeautyController.supported) return null
    val token = BeautyController.licenseToken ?: return null
    val context = EGL14.eglGetCurrentContext()
    if (context == EGL14.EGL_NO_CONTEXT) return null
    return BeautyController.sessionFor(context, token)?.process(frame, token)
  }
}
