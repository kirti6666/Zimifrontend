package expo.modules.binzogiftplayer

import android.content.Context
import android.os.Process
import android.util.Log
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Content-addressed disk cache for VAP files: `<cacheDir>/gift-vap/<sha256>.mp4`.
 *
 * - A file is published only after its SHA-256 and size match the catalog, so a
 *   changed asset is a new file (versioned keys) and a damaged download is never played.
 * - Downloads stream to disk (no bytes in JS), two at a time, deduplicated by
 *   hash, with bounded retries and exponential backoff; each can be cancelled.
 * - Least recently used files are evicted above the limit, except files that
 *   are playing (pinned) or still downloading. */
class GiftAssetCache(context: Context) {
  companion object {
    private const val TAG = "BinzoGift"
    const val DEFAULT_LIMIT_BYTES = 200L * 1024 * 1024
    private const val MAX_FILE_BYTES = 20L * 1024 * 1024
    private const val ATTEMPTS = 3
    private const val FREE_SPACE_RESERVE = 32L * 1024 * 1024
    private val SHA256 = Regex("^[a-f0-9]{64}$")
  }

  class DownloadException(val code: String, message: String) : IOException(message)

  private val directory = File(context.cacheDir, "gift-vap")
  private val executor = Executors.newFixedThreadPool(2) { runnable ->
    Thread({ Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND); runnable.run() }, "BinzoGiftDownload").apply { isDaemon = true }
  }
  private class Download {
    val future = CompletableFuture<File>()
    val cancelled = AtomicBoolean(false)
    @Volatile var connection: HttpURLConnection? = null
  }
  private val inflight = ConcurrentHashMap<String, Download>()
  private val pins = ConcurrentHashMap<String, Int>()
  @Volatile var limitBytes = DEFAULT_LIMIT_BYTES

  private fun fileFor(sha256: String) = File(directory, "$sha256.mp4")

  /** A verified local copy, or null. Touching it marks it recently used. */
  fun cached(sha256: String): File? {
    if (!SHA256.matches(sha256)) return null
    val file = fileFor(sha256)
    if (!file.isFile || file.length() !in 1..MAX_FILE_BYTES) return null
    file.setLastModified(System.currentTimeMillis())
    return file
  }

  /** Optional catalog size validation stays a stat(), never a full file read. */
  fun cached(sha256: String, bytes: Long): File? =
    if (bytes in 1..MAX_FILE_BYTES) cached(sha256)?.takeIf { it.length() == bytes } else null

  fun pin(sha256: String) { pins.merge(sha256, 1, Int::plus) }
  fun unpin(sha256: String) { pins.computeIfPresent(sha256) { _, count -> if (count <= 1) null else count - 1 } }

  /** Starts (or joins) the download of one VAP file. */
  fun ensure(url: String, sha256: String, bytes: Long): CompletableFuture<File> {
    val invalid = when {
      !SHA256.matches(sha256) -> "invalid hash"
      bytes <= 0 || bytes > MAX_FILE_BYTES -> "invalid size"
      !url.startsWith("https://") -> "only https downloads are allowed"
      else -> null
    }
    if (invalid != null) return CompletableFuture<File>().apply { completeExceptionally(DownloadException("invalid-asset", invalid)) }
    cached(sha256)?.let { file ->
      if (file.length() == bytes) return CompletableFuture.completedFuture(file)
      // A partial/truncated local file must not poison every subsequent play.
      // The full digest was checked before publication; this cheap length check
      // catches disk damage without rereading entire videos on the JS thread.
      if (pins.containsKey(sha256) || !file.delete())
        return CompletableFuture<File>().apply { completeExceptionally(DownloadException("size-mismatch", "Cached animation size changed")) }
    }
    var created: Download? = null
    val task = inflight.computeIfAbsent(sha256) { Download().also { created = it } }
    if (created == null) {
      // A foreground play can immediately follow a pause that cancelled this
      // background job. Wait for its cleanup, then start/join a fresh job.
      if (task.cancelled.get()) return task.future.handle { _, _ -> Unit }.thenCompose { ensure(url, sha256, bytes) }
      return task.future
    }
    executor.execute {
      var result: File? = null
      var failure: Throwable? = null
      try { result = download(url, sha256, bytes, task) }
      catch (error: Throwable) { failure = error }
      finally { inflight.remove(sha256, task) }
      // Complete only after removing the retired job: promise continuations
      // may request this exact asset again synchronously.
      if (failure != null) task.future.completeExceptionally(failure)
      else task.future.complete(result!!)
    }
    return task.future
  }

  fun cancel(sha256: String) {
    val task = inflight[sha256] ?: return
    task.cancelled.set(true)
    // Interrupt a blocked network read instead of waiting up to its timeout.
    task.connection?.disconnect()
  }

  private fun download(url: String, sha256: String, bytes: Long, task: Download): File {
    val cancel = task.cancelled
    directory.mkdirs()
    val free = directory.usableSpace
    val required = bytes + FREE_SPACE_RESERVE
    if (free in 1 until required) {
      val stored = directory.listFiles { file -> file.name.endsWith(".mp4") }?.sumOf { it.length() } ?: 0L
      trim(maxOf(0L, stored - (required - free)))
      if (directory.usableSpace < required) throw DownloadException("storage-full", "Not enough free space for this animation")
    }
    var lastError: IOException? = null
    for (attempt in 1..ATTEMPTS) {
      if (cancel.get()) throw DownloadException("cancelled", "Download cancelled")
      val started = System.nanoTime()
      try {
        val file = downloadOnce(url, sha256, bytes, task)
        Log.i(TAG, "asset ${sha256.take(12)} downloaded bytes=$bytes ms=${(System.nanoTime() - started) / 1_000_000} attempt=$attempt")
        trim()
        return file
      } catch (error: DownloadException) {
        if (error.code == "cancelled" || error.code == "http-client" || error.code == "storage-full") throw error
        lastError = error
      } catch (error: IOException) {
        lastError = error
      }
      Log.w(TAG, "asset ${sha256.take(12)} attempt $attempt failed: ${lastError?.message}")
      if (cancel.get()) throw DownloadException("cancelled", "Download cancelled")
      if (attempt < ATTEMPTS) {
        // 0.5 s, 2 s backoff, but a pause/cancel releases this worker promptly.
        repeat((5L * (1L shl ((attempt - 1) * 2))).toInt()) {
          if (cancel.get()) throw DownloadException("cancelled", "Download cancelled")
          Thread.sleep(100)
        }
      }
    }
    throw lastError ?: DownloadException("network", "Download failed")
  }

  private fun downloadOnce(url: String, sha256: String, bytes: Long, task: Download): File {
    val cancel = task.cancelled
    val part = File(directory, "$sha256.part")
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = 10_000
    connection.readTimeout = 15_000
    connection.instanceFollowRedirects = true
    connection.setRequestProperty("Accept", "video/mp4")
    task.connection = connection
    try {
      if (cancel.get()) throw DownloadException("cancelled", "Download cancelled")
      val status = connection.responseCode
      if (status !in 200..299) throw DownloadException(if (status in 400..499) "http-client" else "http-server", "HTTP $status")
      if (connection.url.protocol != "https") throw DownloadException("http-client", "Redirected away from https")
      val digest = MessageDigest.getInstance("SHA-256")
      var total = 0L
      connection.inputStream.use { input ->
        FileOutputStream(part).use { output ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            if (cancel.get()) throw DownloadException("cancelled", "Download cancelled")
            val read = input.read(buffer)
            if (read < 0) break
            total += read
            if (total > bytes) throw DownloadException("size-mismatch", "Larger than the catalog says")
            digest.update(buffer, 0, read)
            output.write(buffer, 0, read)
          }
          output.fd.sync()
        }
      }
      val actual = digest.digest().joinToString("") { "%02x".format(it) }
      if (cancel.get()) throw DownloadException("cancelled", "Download cancelled")
      if (total != bytes) throw DownloadException("size-mismatch", "Expected $bytes bytes, got $total")
      if (actual != sha256) throw DownloadException("hash-mismatch", "Checksum does not match the catalog")
      val target = fileFor(sha256)
      if (!part.renameTo(target)) throw IOException("Could not store the animation")
      return target
    } finally {
      task.connection = null
      connection.disconnect()
      if (part.exists()) part.delete()
    }
  }

  /** Evicts least recently used files above the limit; never pinned or downloading ones. */
  @Synchronized
  fun trim(limit: Long = limitBytes): Map<String, Any> {
    val files = directory.listFiles { file -> file.name.endsWith(".mp4") }?.sortedBy { it.lastModified() } ?: return stats()
    var total = files.sumOf { it.length() }
    var removed = 0
    for (file in files) {
      if (total <= limit) break
      val sha = file.name.removeSuffix(".mp4")
      if (pins.containsKey(sha) || inflight.containsKey(sha)) continue
      val size = file.length()
      if (file.delete()) { total -= size; removed++ }
    }
    if (removed > 0) Log.i(TAG, "cache trimmed removed=$removed bytes=$total limit=$limit")
    return stats()
  }

  /** Removes files the catalog no longer lists, once they are a day old. */
  @Synchronized
  fun prune(keep: Set<String>, minAgeMs: Long = 24L * 60 * 60 * 1000): Map<String, Any> {
    val now = System.currentTimeMillis()
    var removed = 0
    directory.listFiles()?.forEach { file ->
      val sha = file.name.substringBefore('.')
      val stale = file.name.endsWith(".part") && now - file.lastModified() > 60 * 60 * 1000
      val unlisted = file.name.endsWith(".mp4") && sha !in keep && now - file.lastModified() > minAgeMs
      if ((stale || unlisted) && !pins.containsKey(sha) && !inflight.containsKey(sha) && file.delete()) removed++
    }
    if (removed > 0) Log.i(TAG, "cache pruned removed=$removed")
    return stats() + mapOf("removed" to removed)
  }

  fun stats(): Map<String, Any> {
    val files = directory.listFiles { file -> file.name.endsWith(".mp4") } ?: emptyArray()
    return mapOf("files" to files.size, "bytes" to files.sumOf { it.length() }, "limitBytes" to limitBytes,
      "downloading" to inflight.size, "pinned" to pins.size)
  }
}
