package expo.modules.binzogiftplayer

import android.content.Context
import android.net.ConnectivityManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.CompletionException

/** Native VAP gift playback for the WebView UI: a download/verify cache for
 * the catalog's VAP files and a transparent player view. Commerce and gift
 * delivery stay where they are; this only draws animations. */
class BinzoGiftPlayerModule : Module() {
  companion object {
    @Volatile var cache: GiftAssetCache? = null
      private set
  }

  override fun definition() = ModuleDefinition {
    Name("BinzoGiftPlayer")

    OnCreate {
      val context = appContext.reactContext?.applicationContext
      if (context != null && cache == null) cache = GiftAssetCache(context)
    }

    Function("capabilities") {
      val context = appContext.reactContext?.applicationContext
      (context?.let { GiftCapabilities.describe(it) } ?: emptyMap()) + mapOf("version" to 1)
    }

    /** True when a hardware H.264 decoder accepts this packed video size and rate. */
    Function("supportsVideo") { width: Int, height: Int, fps: Int ->
      GiftCapabilities.decoderFor(width, height, fps) != null
    }

    /** Local path of a verified file, or null (never downloads). */
    Function("cachedAsset") { sha256: String -> cache?.cached(sha256)?.path }
    Function("cachedAssetChecked") { sha256: String, bytes: Double -> cache?.cached(sha256, bytes.toLong())?.path }

    /** Downloads (or joins the download of) one VAP file and resolves its local path. */
    AsyncFunction("ensureAsset") { url: String, sha256: String, bytes: Double, promise: Promise ->
      val assets = cache ?: return@AsyncFunction promise.reject("GIFT_CACHE_UNAVAILABLE", "Gift cache unavailable", null)
      assets.ensure(url, sha256, bytes.toLong()).whenComplete { file, error ->
        if (file != null) promise.resolve(file.path)
        else {
          val cause = (error as? CompletionException)?.cause ?: error
          val code = (cause as? GiftAssetCache.DownloadException)?.code ?: "network"
          promise.reject("GIFT_ASSET_${code.uppercase().replace('-', '_')}", cause?.message ?: "Download failed", null)
        }
      }
    }

    Function("cancelAsset") { sha256: String -> cache?.cancel(sha256) }

    /** Deletes files the catalog no longer lists (after a day) and trims to the limit. */
    AsyncFunction("pruneAssets") { keep: List<String>, promise: Promise ->
      val assets = cache ?: return@AsyncFunction promise.resolve(null)
      Thread {
        try { assets.prune(keep.toSet()); promise.resolve(assets.trim()) }
        catch (error: Throwable) { promise.reject("GIFT_CACHE_PRUNE_FAILED", error.message ?: "Prune failed", null) }
      }.apply { name = "BinzoGiftPrune"; isDaemon = true }.start()
    }

    Function("setCacheLimit") { bytes: Double ->
      cache?.limitBytes = bytes.toLong().coerceIn(16L * 1024 * 1024, 1024L * 1024 * 1024)
    }

    Function("cacheStats") { cache?.stats() ?: emptyMap<String, Any>() }

    /** Network cost information for callers; an unknown network counts as metered. */
    Function("networkMetered") {
      val context = appContext.reactContext?.applicationContext
      val connectivity = context?.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
      try { connectivity?.isActiveNetworkMetered ?: true } catch (_: SecurityException) { true }
    }

    View(BinzoGiftView::class) {
      Events("onGiftEvent")
      Prop("source") { view: BinzoGiftView, source: Map<String, Any?>? -> view.setSource(source) }
      OnViewDestroys { view: BinzoGiftView -> view.destroy() }
    }
  }
}
