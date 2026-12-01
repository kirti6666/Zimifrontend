package expo.modules.binzomedia

import android.graphics.Matrix
import org.webrtc.TextureBufferImpl
import org.webrtc.VideoFrame

/** Reflect the transmitted texture in displayed coordinates, without copying pixels. */
internal object CameraFrameOrientation {
  private val horizontal = Matrix().apply { setScale(-1f, 1f, 0.5f, 0.5f) }
  private val vertical = Matrix().apply { setScale(1f, -1f, 0.5f, 0.5f) }

  fun mirror(frame: VideoFrame): VideoFrame? {
    // Both WebRTC camera capture and BeautySession return TextureBufferImpl.
    // An unexpected buffer still passes through rather than interrupting a call.
    val texture = frame.buffer as? TextureBufferImpl ?: return null
    // Raw camera frames carry rotation metadata; beauty frames are already
    // upright (rotation=0). Reflect the axis that becomes horizontal on display.
    val transform = if (frame.rotation % 180 == 0) horizontal else vertical
    // applyTransformMatrix retains the source until every preview/encoder
    // consumer releases this wrapper; its GL thread and converter stay owned.
    val mirrored = texture.applyTransformMatrix(transform, texture.width, texture.height)
    return VideoFrame(mirrored, frame.rotation, frame.timestampNs)
  }
}
