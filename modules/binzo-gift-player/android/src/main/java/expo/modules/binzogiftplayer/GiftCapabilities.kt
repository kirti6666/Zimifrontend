package expo.modules.binzogiftplayer

import android.app.ActivityManager
import android.content.Context
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.os.Build
import android.util.Log

/** What this phone can play: hardware H.264 decoders and their size limits,
 * plus the device class used to pick a quality tier. Results are cached. */
object GiftCapabilities {
  private const val TAG = "BinzoGift"
  private val sizeCache = HashMap<String, String?>()

  /** Software codecs keep the CPU busy during calls; VAP uses hardware only. */
  private fun isHardware(info: MediaCodecInfo): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return info.isHardwareAccelerated && !info.isAlias
    val name = info.name.lowercase()
    return !(name.startsWith("omx.google.") || name.startsWith("c2.android.") || name.contains(".sw.") || name.endsWith(".sw"))
  }

  private val hardwareAvc: List<MediaCodecInfo> by lazy {
    try {
      MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.filter { info ->
        !info.isEncoder && isHardware(info) && info.supportedTypes.any { it.equals(MediaFormat.MIMETYPE_VIDEO_AVC, ignoreCase = true) }
      }
    } catch (error: RuntimeException) {
      Log.w(TAG, "Codec list unavailable", error)
      emptyList()
    }
  }

  /** Name of a hardware H.264 decoder that supports this packed size and rate, or null. */
  @Synchronized
  fun decoderFor(width: Int, height: Int, fps: Int): String? {
    val key = "${width}x${height}@$fps"
    if (sizeCache.containsKey(key)) return sizeCache[key]
    val name = hardwareAvc.firstOrNull { info ->
      try {
        val video = info.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).videoCapabilities
        video != null && video.areSizeAndRateSupported(width, height, fps.toDouble().coerceAtLeast(1.0))
      } catch (_: RuntimeException) { false }
    }?.name
    sizeCache[key] = name
    return name
  }

  fun describe(context: Context): Map<String, Any> {
    val activity = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
    val memory = ActivityManager.MemoryInfo().also { activity?.getMemoryInfo(it) }
    val metrics = context.resources.displayMetrics
    val largest = hardwareAvc.mapNotNull { info ->
      try {
        val video = info.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).videoCapabilities ?: return@mapNotNull null
        mapOf("name" to info.name, "maxWidth" to video.supportedWidths.upper, "maxHeight" to video.supportedHeights.upper)
      } catch (_: RuntimeException) { null }
    }
    return mapOf(
      "sdk" to Build.VERSION.SDK_INT,
      "lowRam" to (activity?.isLowRamDevice ?: false),
      "totalRamMb" to (memory.totalMem / (1024 * 1024)),
      "memoryClassMb" to (activity?.memoryClass ?: 0),
      "cores" to Runtime.getRuntime().availableProcessors(),
      "screenWidth" to metrics.widthPixels,
      "screenHeight" to metrics.heightPixels,
      "hardwareAvc" to largest.isNotEmpty(),
      "decoders" to largest,
    )
  }
}
