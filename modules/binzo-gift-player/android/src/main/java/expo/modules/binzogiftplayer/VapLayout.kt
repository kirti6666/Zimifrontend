package expo.modules.binzogiftplayer

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.nio.charset.StandardCharsets

/** Layout of a VAP file: where the colour and the alpha matte sit in each
 * decoded video frame. Read from the file's top-level "vapc" box (the same
 * box Tencent's VapTool writes), never from the network response. */
data class VapLayout(
  val width: Int,
  val height: Int,
  val videoWidth: Int,
  val videoHeight: Int,
  val rgbFrame: IntArray,
  val alphaFrame: IntArray,
  val fps: Int,
  val frames: Int,
) {
  companion object {
    private const val MAX_BOX = 64 * 1024
    private const val MAX_VIDEO = 4096
    private const val MAX_CANVAS = 2048

    /** Parses and checks the vapc box; throws IllegalArgumentException when absent or unplayable. */
    fun read(file: File): VapLayout {
      RandomAccessFile(file, "r").use { input ->
        val length = input.length()
        var offset = 0L
        var boxes = 0
        while (offset + 8 <= length && boxes++ < 10_000) {
          input.seek(offset)
          var size = input.readInt().toLong() and 0xffffffffL
          val typeBytes = ByteArray(4)
          input.readFully(typeBytes)
          val type = String(typeBytes, StandardCharsets.ISO_8859_1)
          var header = 8L
          if (size == 1L) { size = input.readLong(); header = 16L } else if (size == 0L) size = length - offset
          require(size >= header && offset + size <= length) { "Damaged MP4 box" }
          if (type == "vapc") {
            val bodySize = size - header
            require(bodySize in 2..MAX_BOX) { "vapc box size" }
            val body = ByteArray(bodySize.toInt())
            input.readFully(body)
            return parse(JSONObject(String(body, StandardCharsets.UTF_8)))
          }
          offset += size
        }
      }
      throw IllegalArgumentException("Not a VAP file (no vapc box)")
    }

    private fun rect(array: JSONArray?, name: String): IntArray {
      require(array != null && array.length() == 4) { "$name must list x, y, width and height" }
      return IntArray(4) { index -> array.getInt(index).also { require(it >= (if (index < 2) 0 else 1) && it <= MAX_VIDEO) { "$name out of range" } } }
    }

    fun parse(json: JSONObject): VapLayout {
      val info = json.getJSONObject("info")
      require(info.optInt("v", -1) == 2) { "Only VAP format version 2 is supported" }
      require(info.optInt("isVapx", 0) == 0) { "Fusion (vapx) animations are not supported" }
      val layout = VapLayout(
        width = info.getInt("w"), height = info.getInt("h"),
        videoWidth = info.getInt("videoW"), videoHeight = info.getInt("videoH"),
        rgbFrame = rect(info.optJSONArray("rgbFrame"), "rgbFrame"),
        alphaFrame = rect(info.optJSONArray("aFrame"), "aFrame"),
        fps = info.optInt("fps", 0), frames = info.optInt("f", 0),
      )
      require(layout.width in 2..MAX_CANVAS && layout.height in 2..MAX_CANVAS) { "Canvas size out of range" }
      require(layout.videoWidth in 16..MAX_VIDEO && layout.videoHeight in 16..MAX_VIDEO) { "Video size out of range" }
      for ((name, frame) in listOf("rgbFrame" to layout.rgbFrame, "aFrame" to layout.alphaFrame))
        require(frame[0] + frame[2] <= layout.videoWidth && frame[1] + frame[3] <= layout.videoHeight) { "$name lies outside the video" }
      require(layout.rgbFrame[2] == layout.width && layout.rgbFrame[3] == layout.height) { "rgbFrame must match w and h" }
      require(layout.fps in 1..60) { "fps out of range" }
      return layout
    }
  }

  override fun equals(other: Any?) = other is VapLayout && width == other.width && height == other.height &&
    videoWidth == other.videoWidth && videoHeight == other.videoHeight && rgbFrame.contentEquals(other.rgbFrame) &&
    alphaFrame.contentEquals(other.alphaFrame) && fps == other.fps && frames == other.frames

  override fun hashCode() = arrayOf(width, height, videoWidth, videoHeight, rgbFrame.contentHashCode(), alphaFrame.contentHashCode(), fps, frames).contentHashCode()
}
