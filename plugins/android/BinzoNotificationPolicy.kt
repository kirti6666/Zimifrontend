package __PACKAGE__

import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/** Pure envelope validation, shared by receiving and final presentation. */
internal object BinzoNotificationPolicy {
  const val PROTOCOL = "binzo.push.v1"
  val categories = setOf("calls", "messages", "likes", "comments", "gifts", "appUpdates", "liveAlerts", "earningsAlerts", "announcements")
  private val id = Regex("^[a-fA-F0-9]{24}$")
  fun validId(value: String?) = value != null && id.matches(value)
  fun preservesAccountPreferences(currentOwner: String?, nextOwner: String?): Boolean = validId(nextOwner) && currentOwner == nextOwner
  fun callNotificationTag(recipient: String?, callId: String?): String? =
    if (validId(recipient) && validId(callId)) "binzo.call:$recipient:$callId" else null
  /** A single upward answer gesture. Taps still use Android's normal click and
   * accessibility path; cancelled or multi-touch gestures never answer. */
  class AnswerGesture(private val minimumDistance: Float) {
    private var pointer = -1
    private var startX = 0f
    private var startY = 0f
    fun begin(id: Int, x: Float, y: Float) { pointer = id; startX = x; startY = y }
    fun cancel() { pointer = -1 }
    fun end(id: Int, x: Float, y: Float): Boolean {
      val matches = pointer >= 0 && pointer == id
      cancel()
      val rise = startY - y
      return matches && rise >= minimumDistance && rise > kotlin.math.abs(x - startX)
    }
  }
  fun callerAvatarUrl(value: String?): String? {
    if (value == null || value.length > 2048 || value.any { it.isWhitespace() || it.isISOControl() }) return null
    return runCatching { java.net.URI(value).takeIf {
      it.scheme == "https" && !it.host.isNullOrBlank() && it.rawUserInfo == null && it.rawFragment == null
    }?.toASCIIString() }.getOrNull()
  }
  /** A process-local screen hint. A paused/destroyed activity cannot keep it. */
  class VisibleConversation {
    private var foreground = false
    private var owner: String? = null
    private var peer: String? = null
    @Synchronized fun foreground(active: Boolean) { foreground = active;if (!active) clear() }
    @Synchronized fun clear() { owner = null;peer = null }
    @Synchronized fun set(accountId: String?, peerId: String?) {
      if (!foreground || !validId(accountId) || !validId(peerId)) { clear();return }
      owner = accountId;peer = peerId
    }
    @Synchronized fun suppresses(data: Map<String, String>, accountId: String?): Boolean = foreground && validId(owner) &&
      owner == accountId && data["recipientId"] == owner && data["targetType"] == "thread" && data["targetId"] == peer
  }
  fun validCallAction(callId: String?, recipientId: String?, expiresAt: String?, action: String?, owner: String?, enabled: Boolean, callsAllowed: Boolean, endedUntil: Long, now: Long): Boolean {
    val expires = expiry(expiresAt) ?: return false
    return validId(callId) && validId(recipientId) && recipientId == owner && enabled && callsAllowed &&
      action in setOf("open", "answer", "decline") && expires > now && expires - now <= 180_000 && endedUntil <= now
  }
  fun terminalCallAction(callId: String?, recipientId: String?, dismissedId: String?): Map<String, String>? {
    if (!validId(callId) || !validId(recipientId) || dismissedId != null && dismissedId != callId) return null
    return mapOf("action" to "ended", "callId" to callId!!, "recipientId" to recipientId!!)
  }
  data class Envelope(val category: String, val targetId: String?, val incoming: Boolean, val ended: Boolean, val expiresAt: Long?)

  fun expiry(value: String?): Long? {
    if (value == null) return null
    val pattern = when {
      Regex("^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{3}Z$").matches(value) -> "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"
      Regex("^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ$").matches(value) -> "yyyy-MM-dd'T'HH:mm:ss'Z'"
      else -> return null
    }
    return runCatching { SimpleDateFormat(pattern, Locale.US).apply { isLenient = false;timeZone = TimeZone.getTimeZone("UTC") }.parse(value)?.time }.getOrNull()
  }
  fun validate(data: Map<String, String>, owner: String?, enabled: Boolean, allowed: Set<String>, now: Long): Envelope? {
    if (data["protocol"] != PROTOCOL || !validId(owner) || data["recipientId"] != owner) return null
    val category = data["category"] ?: return null
    if (!categories.contains(category)) return null
    val target = data["targetId"]
    val type = data["targetType"]
    if (data["action"] == "call-ended") {
      return if (category == "calls" && type == "call" && validId(target)) Envelope(category, target, false, true, null) else null
    }
    if (data["action"] != "notify" || !enabled || category != "announcements" && !allowed.contains(category)) return null
    if (type !in setOf("inbox", "thread", "call", "post", "creator", "host", "appUpdate")) return null
    if (type in setOf("thread", "call", "post", "creator") && !validId(target)) return null
    val expires = expiry(data["expiresAt"])
    if (data.containsKey("expiresAt") && (expires == null || expires <= now)) return null
    val incoming = category == "calls" && type == "call"
    if (incoming && (expires == null || expires - now > 180_000)) return null
    return Envelope(category, target, incoming, false, expires)
  }
}
