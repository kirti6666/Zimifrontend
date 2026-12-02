package __PACKAGE__

import android.animation.Animator
import android.animation.Keyframe
import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Activity
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Person
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.RenderEffect
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.TextUtils
import android.util.LruCache
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.ImageView
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.util.UUID
import java.io.ByteArrayOutputStream
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.Future
import javax.net.ssl.HttpsURLConnection
import expo.modules.notifications.notifications.model.Notification as ExpoNotification
import expo.modules.notifications.notifications.model.NotificationAction
import expo.modules.notifications.notifications.model.NotificationResponse
import expo.modules.notifications.service.NotificationsService

/** A native ringing surface and owner-bound navigation hints, never call authority. */
internal object BinzoIncomingCalls {
  const val EVENT = "BinzoIncomingCallAction"
  const val RECIPIENT = "binzo.recipientId"
  private const val ACTION = "binzo.incomingAction"
  private val main = Handler(Looper.getMainLooper())
  private var screen: WeakReference<BinzoIncomingCallActivity>? = null
  private var react: WeakReference<ReactApplicationContext>? = null
  // During the native-to-app transition, neither an event nor a concurrent JS
  // pending query may acknowledge the action before the lock-screen hook runs.
  // Process-local only: a process restart still recovers the persisted action.
  private var launchingAction: String? = null
  private fun prefs(context: Context) = context.getSharedPreferences("binzo-incoming-calls-v1", Context.MODE_PRIVATE)

  fun attach(context: ReactApplicationContext) { react = WeakReference(context) }
  fun detach(context: ReactApplicationContext) { if (react?.get() === context) react = null }
  fun attach(activity: BinzoIncomingCallActivity) { screen = WeakReference(activity) }
  fun detach(activity: BinzoIncomingCallActivity) { if (screen?.get() === activity) screen = null }
  private fun json(value: String?): JSONObject? = runCatching { value?.let(::JSONObject) }.getOrNull()
  private fun text(value: String?, fallback: String): String = value?.replace(Regex("[\\p{Cntrl}]"), " ")?.trim()?.take(100)?.takeIf { it.isNotEmpty() } ?: fallback
  private fun valid(context: Context, value: JSONObject, action: String = "open"): Boolean =
    BinzoNotifications.validCallAction(context, value.optString("callId"), value.optString("recipientId"), value.optString("expiresAt"), action)
  private fun map(value: JSONObject): Map<String, Any> = listOf("actionId", "action", "recipientId", "callId", "expiresAt", "callerName", "callKind").associateWith { value.optString(it) } +
    (BinzoNotificationPolicy.callerAvatarUrl(value.optString("callerAvatarUrl"))?.let { mapOf("callerAvatarUrl" to it) } ?: emptyMap())
  private fun emit(event: Map<String, Any>) {
    react?.get()?.takeIf { it.hasActiveReactInstance() }?.let { context ->
      runCatching { context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(EVENT, Arguments.makeNativeMap(event)) }
    }
  }

  fun remember(context: Context, notification: ExpoNotification): JSONObject? = synchronized(BinzoNotifications) {
    val envelope = BinzoNotifications.envelope(context, notification)?.takeIf { it.incoming } ?: return@synchronized null
    val data = BinzoNotifications.data(notification) ?: return@synchronized null
    // JS acknowledges the pending handoff before media necessarily connects.
    // Keep the user's decision with the expiring ring hint so a late FCM/open
    // cannot recreate Answer after that acknowledgment, even after process death.
    val remembered = json(prefs(context).getString("ring:${envelope.targetId}", null))
    if (remembered != null && remembered.optString("decision") in setOf("answer", "decline") && valid(context, remembered)) return@synchronized null
    val selected = json(prefs(context).getString("pending", null))
    if (selected != null && selected.optString("callId") == envelope.targetId && selected.optString("action") in setOf("answer", "decline") && valid(context, selected, selected.optString("action"))) return@synchronized null
    val value = JSONObject().put("recipientId", data["recipientId"]).put("callId", envelope.targetId).put("expiresAt", data["expiresAt"])
      .put("callerName", text(data["callerName"] ?: data["senderName"], "Incoming caller"))
      .put("callKind", if (data["callKind"] == "audio" || data["callKind"] == "voice") "audio" else "video")
    BinzoNotificationPolicy.callerAvatarUrl(data["callerAvatarUrl"])?.let { value.put("callerAvatarUrl", it) }
    val store = prefs(context)
    val edit = store.edit()
    // Keep only a bounded set of live, validated call hints. No credentials or
    // arbitrary push payload fields are copied to Android preferences.
    val live = store.all.filterKeys { it.startsWith("ring:") }.filter { (_, row) -> json(row as? String)?.let { valid(context, it) } == true }
    store.all.keys.filter { it.startsWith("ring:") && !live.containsKey(it) }.forEach { edit.remove(it) }
    live.entries.sortedBy { json(it.value as? String)?.optString("expiresAt") }.take((live.size - 15).coerceAtLeast(0)).forEach { edit.remove(it.key) }
    edit.putString("ring:${envelope.targetId}", value.toString()).commit()
    value
  }
  fun current(context: Context, id: String, recipient: String?): JSONObject? = synchronized(BinzoNotifications) {
    if (!BinzoNotificationPolicy.validId(id)) return@synchronized null
    val value = json(prefs(context).getString("ring:$id", null)) ?: return@synchronized null
    if (value.optString("recipientId") != recipient || !valid(context, value)) {
      prefs(context).edit().remove("ring:$id").commit(); return@synchronized null
    }
    value
  }
  fun pending(context: Context): Map<String, Any>? = synchronized(BinzoNotifications) {
    val value = json(prefs(context).getString("pending", null)) ?: return@synchronized null
    if (value.optString("actionId").isEmpty() || !valid(context, value, value.optString("action"))) {
      prefs(context).edit().remove("pending").commit(); return@synchronized null
    }
    if (launchingAction == value.optString("actionId")) return@synchronized null
    if (value.optString("action") != "decline" && isLocked(context)) return@synchronized null
    map(value)
  }
  fun isLocked(context: Context): Boolean = (context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager)?.isKeyguardLocked == true
  // Only an unconsumed handoff can be withdrawn when system unlock is cancelled.
  // A stale cancellation must never undo an acknowledged or newer call decision.
  fun cancelHandoff(context: Context, id: String, actionId: String?) = synchronized(BinzoNotifications) {
    val store = prefs(context)
    val value = json(store.getString("pending", null)) ?: return@synchronized
    if (actionId.isNullOrEmpty() || value.optString("actionId") != actionId || value.optString("callId") != id) return@synchronized
    val edit = store.edit().remove("pending")
    val ring = json(store.getString("ring:$id", null))
    if (ring?.optString("actionId") == actionId) {
      ring.remove("decision"); ring.remove("action"); ring.remove("actionId")
      edit.putString("ring:$id", ring.toString())
    }
    edit.commit()
    if (launchingAction == actionId) launchingAction = null
  }
  fun clear(context: Context, actionId: String) = synchronized(BinzoNotifications) {
    val store = prefs(context)
    if (json(store.getString("pending", null))?.optString("actionId") == actionId) {
      store.edit().remove("pending").commit()
      if (launchingAction == actionId) launchingAction = null
    }
  }
  /** A tray body tap opens the caller profile without declining/answering the
   * call. Clear only an incidental Open; explicit choices retain priority. */
  fun openProfile(context: Context, id: String, recipient: String?) = synchronized(BinzoNotifications) {
    val ring = current(context, id, recipient) ?: return@synchronized
    if (ring.optString("decision") in setOf("answer", "decline")) return@synchronized
    val pending = json(prefs(context).getString("pending", null))
    if (pending?.optString("callId") == id && pending.optString("recipientId") == recipient) {
      if (pending.optString("action") != "open") return@synchronized
      clear(context, pending.optString("actionId"))
    }
    main.post { screen?.get()?.closeForProfile(id) }
  }
  @JvmOverloads
  fun queue(context: Context, id: String, recipient: String?, action: String, dispatch: Boolean = true): Boolean = synchronized(BinzoNotifications) {
    if (action !in setOf("open", "answer", "decline")) return@synchronized false
    val value = current(context, id, recipient) ?: return@synchronized false
    // A re-created native activity must not replace an explicit answer/decline
    // with an incidental open. Exact action acknowledgments cannot clear newer actions.
    val previous = json(prefs(context).getString("pending", null))
    val pendingMatches = previous?.optString("callId") == id && valid(context, previous, previous.optString("action"))
    val decision = value.optString("decision").takeIf { it in setOf("answer", "decline") }
    if (decision != null && (!pendingMatches || action != "open" && action != decision)) return@synchronized false
    val preserve = pendingMatches && (action == "open" || decision != null)
    if (preserve && dispatch) return@synchronized true
    // An explicit Open gets a fresh acknowledgment identity too, so an older
    // in-flight Open result cannot consume this launch. It never undoes Answer.
    value.put("actionId", UUID.randomUUID().toString()).put("action", if (preserve) previous!!.optString("action") else action)
    if (value.optString("action") in setOf("answer", "decline")) value.put("decision", value.optString("action"))
    val edit = prefs(context).edit().putString("pending", value.toString())
    if (value.has("decision")) edit.putString("ring:$id", value.toString())
    if (!edit.commit()) return@synchronized false
    launchingAction = if (dispatch) null else value.optString("actionId")
    val event = map(value)
    if (dispatch) main.post {
      if (pending(context)?.get("actionId") != event["actionId"]) return@post
      emit(event)
    }
    true
  }
  fun dismiss(context: Context, id: String?) = synchronized(BinzoNotifications) {
    val store = prefs(context); val edit = store.edit()
    val pending = json(store.getString("pending", null))
    val terminal = BinzoNotificationPolicy.terminalCallAction(pending?.optString("callId"), pending?.optString("recipientId"), id)
    if (id == null) edit.clear() else {
      edit.remove("ring:$id")
      if (pending?.optString("callId") == id) edit.remove("pending")
    }
    if (id == null || pending?.optString("callId") == id) launchingAction = null
    edit.commit()
    main.post {
      screen?.get()?.closeIfMatches(id)
      // This also closes a warm RN ringing overlay while offline. Identity is
      // captured before logout/terminal cleanup removes its native pending row.
      if (terminal != null) emit(terminal)
    }
  }
  private fun intent(context: Context, id: String, recipient: String, action: String): Intent =
    Intent(context, BinzoIncomingCallActivity::class.java).setData(Uri.parse("binzolive-incoming://call/$id/$action"))
      .putExtra(BinzoNotifications.CALL_ID, id).putExtra(RECIPIENT, recipient).putExtra(ACTION, action)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
  private fun pendingIntent(context: Context, value: JSONObject, action: String): PendingIntent = PendingIntent.getActivity(context,
    (value.optString("callId") + ":" + action).hashCode(), intent(context, value.optString("callId"), value.optString("recipientId"), action),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  // A few recent caller photos, shared by the ringing notification and screen.
  private val photos = LruCache<String, Bitmap>(4)
  fun cachedPhoto(url: String?): Bitmap? = BinzoNotificationPolicy.callerAvatarUrl(url)?.let { synchronized(photos) { photos.get(it) } }
  /** An optional caller picture: HTTPS only, at most three redirects, 1 MiB,
   * sources up to 4096px decoded to at most 384px, all within [timeoutMs].
   * Artwork never holds the receiver, ringtone or call controls. */
  fun callerPhoto(context: Context, url: String?, timeoutMs: Long): Bitmap? {
    val safe = BinzoNotificationPolicy.callerAvatarUrl(url) ?: return null
    cachedPhoto(safe)?.let { return it }
    val bitmap = runCatching { fetchPhoto(safe, SystemClock.elapsedRealtime() + timeoutMs) }.getOrNull() ?: return null
    synchronized(photos) { photos.put(safe, bitmap) }
    return bitmap
  }
  private fun fetchPhoto(initial: String, deadline: Long): Bitmap? {
    var url = initial
    repeat(4) {
      if (Thread.currentThread().isInterrupted || SystemClock.elapsedRealtime() >= deadline) return null
      val connection = URL(url).openConnection() as? HttpsURLConnection ?: return null
      try {
        val budget = (deadline - SystemClock.elapsedRealtime()).coerceIn(1, 1500).toInt()
        connection.connectTimeout = budget; connection.readTimeout = budget; connection.instanceFollowRedirects = false
        connection.setRequestProperty("Accept", "image/*")
        val status = connection.responseCode
        if (status in 300..399) {
          val next = connection.getHeaderField("Location") ?: return null
          url = BinzoNotificationPolicy.callerAvatarUrl(URL(URL(url), next).toExternalForm()) ?: return null
        } else {
          if (status != 200 || connection.contentLengthLong > 1_048_576 || connection.contentType?.substringBefore(';')?.trim()?.startsWith("image/") != true) return null
          val bytes = connection.inputStream.use { input ->
            val output = ByteArrayOutputStream(); val buffer = ByteArray(8192)
            while (true) {
              if (Thread.currentThread().isInterrupted || SystemClock.elapsedRealtime() >= deadline) return null
              val count = input.read(buffer); if (count < 0) break
              if (output.size() + count > 1_048_576) return null
              output.write(buffer, 0, count)
            }
            output.toByteArray()
          }
          val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
          if (bounds.outWidth !in 1..4096 || bounds.outHeight !in 1..4096) return null
          val options = BitmapFactory.Options().apply { inSampleSize = 1; while (maxOf(bounds.outWidth, bounds.outHeight) / inSampleSize > 384) inSampleSize *= 2 }
          return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        }
      } finally { connection.disconnect() }
    }
    return null
  }
  fun drawable(context: Context, name: String): Int = context.resources.getIdentifier(name, "drawable", context.packageName)

  fun notification(context: Context, notification: ExpoNotification, photo: Bitmap? = null): Notification? {
    val value = remember(context, notification) ?: return null
    if (BinzoCallRinging.suppressed(value.optString("callId"))) return null
    BinzoNotifications.channel(context)
    val remaining = (BinzoNotificationPolicy.expiry(value.optString("expiresAt"))!! - System.currentTimeMillis()).coerceIn(1, 180_000)
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, BinzoNotifications.CHANNEL) else Notification.Builder(context)
    val icon = drawable(context, "notification_icon").takeIf { it != 0 } ?: context.applicationInfo.icon
    val open = pendingIntent(context, value, "open")
    // The card body is ordinary person navigation. Full-screen presentation and
    // explicit Answer/Decline keep their native activity and secure-unlock flow.
    val profile = NotificationsService.createNotificationResponseIntent(context, notification,
      NotificationAction(NotificationResponse.DEFAULT_ACTION_IDENTIFIER, null, true))
    val answer = pendingIntent(context, value, "answer")
    val decline = pendingIntent(context, value, "decline")
    val name = value.optString("callerName")
    val video = value.optString("callKind") == "video"
    val picture = photo ?: cachedPhoto(value.optString("callerAvatarUrl"))
    builder.setSmallIcon(icon).setContentTitle(name)
      .setContentText(if (video) "Incoming video call" else "Incoming voice call")
      .setContentIntent(profile).setCategory(Notification.CATEGORY_CALL).setOngoing(true).setAutoCancel(false)
      .setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE).setPriority(Notification.PRIORITY_MAX)
      .setColor(Color.rgb(236, 7, 133)).setColorized(true)
    picture?.let { builder.setLargeIcon(it) }
    if (Build.VERSION.SDK_INT >= 31) {
      // The caller's photo appears in the system call card when it arrived in time.
      val person = Person.Builder().setName(name).setImportant(true).apply { picture?.let { setIcon(Icon.createWithBitmap(it)) } }.build()
      builder.setStyle(Notification.CallStyle.forIncomingCall(person, decline, answer).setIsVideo(video))
    } else {
      val actionIcon = { resource: String -> drawable(context, resource).takeIf { it != 0 }?.let { Icon.createWithResource(context, it) } }
      builder.addAction(Notification.Action.Builder(actionIcon("binzo_call_end"), "Decline", decline).build())
      builder.addAction(Notification.Action.Builder(actionIcon(if (video) "binzo_videocam" else "binzo_call"), "Answer", answer).build())
    }
    // Android 14 can withhold this special access. The same CallStyle heads-up
    // notification and explicit actions remain usable without it.
    if (Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()) builder.setFullScreenIntent(open, true)
    if (Build.VERSION.SDK_INT >= 26) builder.setTimeoutAfter(remaining)
    else builder.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_RINGTONE))
    return builder.build().apply { flags = flags or Notification.FLAG_INSISTENT; extras.putString(BinzoNotifications.CALL_ID, value.optString("callId"))
      BinzoNotifications.timeout(context, value.optString("callId"), remaining) }
  }
  fun action(intent: Intent): String = intent.getStringExtra(ACTION)?.takeIf { it in setOf("answer", "decline") } ?: "open"

  /** Extra on the app launch from the ringing screen: the call it was answered or opened for. */
  const val OVER_LOCK = "binzo.overLockScreen"
  /** Release the exact native handoff after unlock. The private ringing
   * activity owns system authentication; MainActivity never exposes the app
   * over a secure lock. A lock racing with launch returns to that same action. */
  fun showOverLockScreen(activity: Activity, intent: Intent?) {
    val id = intent?.getStringExtra(OVER_LOCK) ?: return
    intent.removeExtra(OVER_LOCK)
    val action = synchronized(BinzoNotifications) {
      json(prefs(activity).getString("pending", null))?.takeIf { BinzoNotificationPolicy.validId(id) && it.optString("callId") == id &&
        it.optString("actionId").isNotEmpty() && valid(activity, it, it.optString("action")) }
    } ?: return
    if (action.optString("action") != "decline" && isLocked(activity)) {
      activity.moveTaskToBack(true)
      activity.startActivity(intent(activity, id, action.optString("recipientId"), action.optString("action")))
      return
    }
    synchronized(BinzoNotifications) {
      if (launchingAction == action.optString("actionId")) launchingAction = null
    }
    main.post { if (pending(activity)?.get("actionId") == action.optString("actionId")) emit(map(action)) }
  }
  /** Retained for older JS bridges; the main app no longer has a lock exception. */
  fun releaseLockScreen(callId: String?) = Unit
}

/** Draws before React/Expo/the WebView or update-network checks are started.
 * A full-screen ring for a locked phone: the caller, animated ripples, and
 * large Decline/Answer controls. Answer and Decline remain server-verified. */
class BinzoIncomingCallActivity : Activity() {
  private val handler = Handler(Looper.getMainLooper())
  private var callId = ""
  private var recipient: String? = null
  private var decided = false
  private var resumed = false
  private var unlockAction: String? = null
  private var unlockRevision = 0
  private var unlockStarted = false
  private var unlockHandoffId: String? = null
  private var legacyUnlockResult: ((Boolean) -> Unit)? = null
  private val unlockCheck = object : Runnable {
    override fun run() {
      if (unlockAction == null) return
      if (BinzoIncomingCalls.current(this@BinzoIncomingCallActivity, callId, recipient) == null) { cancelUnlock(); finish() }
      else handler.postDelayed(this, 250)
    }
  }
  private val loader = Executors.newSingleThreadExecutor()
  private var photoWork: Future<*>? = null
  private var photoRevision = 0
  private val motion = mutableListOf<Animator>()
  private val check = object : Runnable {
    override fun run() { if (BinzoIncomingCalls.current(this@BinzoIncomingCallActivity, callId, recipient) == null) finish() else handler.postDelayed(this, 500) }
  }
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
    else window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    @Suppress("DEPRECATION") run { window.statusBarColor = TOP; window.navigationBarColor = BOTTOM }
    BinzoIncomingCalls.attach(this); showCall(intent)
  }
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (unlockAction != null && BinzoIncomingCalls.action(intent) != "decline" && intent.getStringExtra(BinzoNotifications.CALL_ID) == callId && intent.getStringExtra(BinzoIncomingCalls.RECIPIENT) == recipient) return
    setIntent(intent); showCall(intent)
  }
  override fun onResume() { super.onResume(); resumed = true; handler.removeCallbacks(check); check.run(); handler.post { beginUnlock() } }
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) handler.post { beginUnlock() }
  }
  override fun onPause() { resumed = false; handler.removeCallbacks(check); super.onPause() }
  @Deprecated("Legacy Android credential result")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == UNLOCK_REQUEST) { val completion = legacyUnlockResult; legacyUnlockResult = null; completion?.invoke(resultCode == RESULT_OK) }
  }
  override fun onDestroy() { cancelUnlock(); handler.removeCallbacks(check); cancelPhoto(); loader.shutdownNow(); stopMotion(); BinzoIncomingCalls.detach(this); super.onDestroy() }
  fun closeIfMatches(id: String?) { if (id == null || callId == id) { cancelUnlock(); finish() } }
  fun closeForProfile(id: String) { if (callId == id && !decided && unlockAction == null) finish() }
  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
  private fun label(value: String, size: Float, color: Int = Color.WHITE) = TextView(this).apply {
    text = value; textSize = size; setTextColor(color); gravity = Gravity.CENTER; fontFeatureSettings = "kern"; setPadding(dp(12), dp(4), dp(12), dp(4))
  }
  private fun glyph(name: String, color: Int) = ImageView(this).apply {
    val resource = BinzoIncomingCalls.drawable(this@BinzoIncomingCallActivity, name)
    setImageResource(if (resource != 0) resource else android.R.drawable.sym_action_call); setColorFilter(color)
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
  }
  private fun circle(color: Int, stroke: Int = 0, strokeColor: Int = 0) = GradientDrawable().apply {
    shape = GradientDrawable.OVAL; setColor(color); if (stroke > 0) setStroke(stroke, strokeColor)
  }
  /** Looped motion is reserved for a ringing call; Android's animator scale
   * (including "Remove animations") still applies to every animator here. */
  private fun loop(target: View, delay: Long, duration: Long, vararg values: PropertyValuesHolder) {
    ObjectAnimator.ofPropertyValuesHolder(target, *values).apply {
      this.duration = duration; startDelay = delay; repeatCount = ValueAnimator.INFINITE; interpolator = DecelerateInterpolator()
      motion.add(this); start()
    }
  }
  private fun stopMotion() { motion.forEach { it.cancel() }; motion.clear() }
  private fun pressable(view: View, swipeToAnswer: Boolean = false) {
    val swipe = BinzoNotificationPolicy.AnswerGesture(dp(40).toFloat())
    var multiplePointers = false
    view.setOnTouchListener { target, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          multiplePointers = false
          if (swipeToAnswer) swipe.begin(event.getPointerId(0), event.rawX, event.rawY)
          target.animate().scaleX(.92f).scaleY(.92f).setDuration(90).start()
        }
        MotionEvent.ACTION_POINTER_DOWN -> { multiplePointers = true; swipe.cancel() }
        MotionEvent.ACTION_CANCEL -> { swipe.cancel(); target.animate().scaleX(1f).scaleY(1f).setDuration(160).start() }
        MotionEvent.ACTION_UP -> {
          target.animate().scaleX(1f).scaleY(1f).setDuration(160).start()
          if (swipeToAnswer && multiplePointers) { target.isPressed = false; return@setOnTouchListener true }
          if (swipeToAnswer && swipe.end(event.getPointerId(0), event.rawX, event.rawY)) {
            // Android cancels a normal click when the finger leaves the button.
            // Complete that deliberate upward swipe through the same one-shot
            // click handler, including its haptic and authenticated handoff.
            target.isPressed = false
            target.performClick()
            return@setOnTouchListener true
          }
        }
      }
      false
    }
  }
  private fun showCall(intent: Intent) {
    cancelUnlock(); cancelPhoto(); stopMotion()
    callId = intent.getStringExtra(BinzoNotifications.CALL_ID) ?: ""; recipient = intent.getStringExtra(BinzoIncomingCalls.RECIPIENT); decided = false
    val value = BinzoIncomingCalls.current(this, callId, recipient) ?: run { finish(); return }
    val action = BinzoIncomingCalls.action(intent)
    // Android may recreate an old full-screen intent while the Answer handoff
    // is in progress. Resume that choice (or close after acknowledgment), never
    // render another pair of Answer/Decline controls for the same call.
    if (value.optString("decision") == "decline") { finish(); return }
    val selection = if (value.optString("decision") == "answer") "answer" else action.takeIf { it != "open" }
    if (selection == "decline") { select(selection); return }
    if (selection == null) BinzoIncomingCalls.queue(this, callId, recipient, "open")
    val video = value.optString("callKind") != "audio"
    val name = value.optString("callerName")
    val root = FrameLayout(this).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(TOP, Color.rgb(28, 10, 30), BOTTOM)) }
    // The caller's photo, softly blurred behind everything (Android 12+).
    val backdrop = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP; alpha = 0f; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }
    root.addView(backdrop, FrameLayout.LayoutParams(-1, -1))
    root.addView(View(this).apply { background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
      intArrayOf(Color.argb(120, 10, 6, 14), Color.argb(90, 10, 6, 14), Color.argb(235, 8, 8, 12))) }, FrameLayout.LayoutParams(-1, -1))
    val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL; setPadding(dp(24), dp(40), dp(24), dp(28)) }
    root.addView(column, FrameLayout.LayoutParams(-1, -1))
    root.setOnApplyWindowInsetsListener { _, insets ->
      @Suppress("DEPRECATION") val top = insets.systemWindowInsetTop
      @Suppress("DEPRECATION") val bottom = insets.systemWindowInsetBottom
      column.setPadding(dp(24), dp(24) + top, dp(24), dp(20) + bottom); insets
    }
    column.addView(label("BinzoLive", 13f, MUTED).apply { letterSpacing = .04f })
    val chip = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(dp(14), dp(8), dp(14), dp(8))
      background = GradientDrawable().apply { cornerRadius = dp(10).toFloat(); setColor(Color.argb(40, 255, 255, 255)) }
    }
    val kindIcon = glyph(if (video) "binzo_videocam" else "binzo_call", Color.WHITE)
    chip.addView(kindIcon, LinearLayout.LayoutParams(dp(18), dp(18)))
    chip.addView(label(if (video) "Incoming video call" else "Incoming voice call", 15f).apply { setPadding(dp(8), 0, 0, 0) })
    column.addView(chip, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(10) })
    column.addView(View(this), LinearLayout.LayoutParams(1, 0, 1f))
    // Caller identity with two expanding ripples, like a ringing phone.
    val stage = FrameLayout(this).apply { clipChildren = false }
    val face = dp(136)
    for (delay in longArrayOf(0, 1200)) {
      val ring = View(this).apply { background = circle(Color.argb(28, 255, 92, 170), dp(2), Color.argb(170, 255, 92, 170)); alpha = 0f }
      stage.addView(ring, FrameLayout.LayoutParams(face, face, Gravity.CENTER))
      loop(ring, delay, 2400, PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.6f), PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.6f), PropertyValuesHolder.ofFloat(View.ALPHA, .85f, 0f))
    }
    val initials = name.split(Regex("\\s+")).filter { it.isNotBlank() }.take(2).joinToString("") { it.take(1) }.uppercase()
    val avatar = FrameLayout(this).apply {
      background = circle(Color.rgb(58, 38, 66), dp(3), Color.argb(200, 255, 255, 255)); clipToOutline = true; outlineProvider = ViewOutlineProvider.BACKGROUND
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    avatar.addView(label(initials.ifEmpty { "B" }, 44f).apply { setTypeface(typeface, Typeface.BOLD) }, FrameLayout.LayoutParams(-1, -1))
    val photo = ImageView(this).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
    avatar.addView(photo, FrameLayout.LayoutParams(-1, -1))
    stage.addView(avatar, FrameLayout.LayoutParams(face, face, Gravity.CENTER))
    column.addView(stage, LinearLayout.LayoutParams(dp(236), dp(236)))
    column.addView(label(name, 30f).apply { setTypeface(typeface, Typeface.BOLD); maxLines = 2; ellipsize = TextUtils.TruncateAt.END; if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true },
      LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
    column.addView(label(if (video) "wants to video call you" else "wants to voice call you", 15f, MUTED))
    column.addView(View(this), LinearLayout.LayoutParams(1, 0, 1.3f))
    val actions = LinearLayout(this).apply { gravity = Gravity.CENTER; orientation = LinearLayout.HORIZONTAL }
    actions.addView(control("decline", "Decline", Color.rgb(229, 72, 77), "binzo_call_end", false), LinearLayout.LayoutParams(0, -2, 1f))
    actions.addView(control("answer", "Answer", Color.rgb(22, 163, 74), if (video) "binzo_videocam" else "binzo_call", true), LinearLayout.LayoutParams(0, -2, 1f))
    column.addView(actions, LinearLayout.LayoutParams(-1, -2))
    column.addView(label("Open BinzoLive", 14f, MUTED).apply { contentDescription = "Open the call in BinzoLive"; isClickable = true; isFocusable = true; setOnClickListener { select("open") } },
      LinearLayout.LayoutParams(-1, dp(48)).apply { topMargin = dp(16) })
    setContentView(root)
    root.requestApplyInsets()
    showPhoto(value.optString("callerAvatarUrl"), photo, backdrop)
    if (selection != null) select(selection)
  }
  /** One large round action with its label; Answer invites the tap with a halo and a ringing handset. */
  private fun control(actionName: String, title: String, color: Int, icon: String, invite: Boolean): View {
    val column = LinearLayout(this).apply { gravity = Gravity.CENTER_HORIZONTAL; orientation = LinearLayout.VERTICAL; clipChildren = false }
    val holder = FrameLayout(this).apply { clipChildren = false }
    val size = dp(76)
    if (invite) {
      val halo = View(this).apply { background = circle(color); alpha = 0f }
      holder.addView(halo, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
      loop(halo, 0, 1600, PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.45f), PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.45f), PropertyValuesHolder.ofFloat(View.ALPHA, .5f, 0f))
    }
    val button = FrameLayout(this).apply {
      background = circle(color); isClickable = true; isFocusable = true
      contentDescription = if (actionName == "answer") "Answer call" else "Decline call"
      setOnClickListener { it.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); select(actionName) }
    }
    val mark = glyph(icon, Color.WHITE)
    button.addView(mark, FrameLayout.LayoutParams(dp(34), dp(34), Gravity.CENTER))
    if (invite) loop(mark, 400, 1600, PropertyValuesHolder.ofKeyframe(View.ROTATION, Keyframe.ofFloat(0f, 0f), Keyframe.ofFloat(.08f, -14f),
      Keyframe.ofFloat(.16f, 14f), Keyframe.ofFloat(.24f, -10f), Keyframe.ofFloat(.32f, 10f), Keyframe.ofFloat(.4f, 0f), Keyframe.ofFloat(1f, 0f)))
    pressable(button, swipeToAnswer = actionName == "answer")
    holder.addView(button, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
    column.addView(holder, LinearLayout.LayoutParams(dp(112), dp(112)))
    column.addView(label(title, 14f).apply { setTypeface(typeface, Typeface.BOLD); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO })
    return column
  }
  private fun cancelPhoto() { photoRevision++; photoWork?.cancel(true); photoWork = null }
  private fun showPhoto(url: String, photo: ImageView, backdrop: ImageView) {
    val apply = { bitmap: Bitmap ->
      photo.setImageBitmap(bitmap)
      if (Build.VERSION.SDK_INT >= 31) {
        backdrop.setImageBitmap(bitmap); backdrop.setRenderEffect(RenderEffect.createBlurEffect(56f, 56f, Shader.TileMode.CLAMP))
        backdrop.animate().alpha(.55f).setDuration(240).start()
      }
    }
    BinzoIncomingCalls.cachedPhoto(url)?.let { apply(it); return }
    if (BinzoNotificationPolicy.callerAvatarUrl(url) == null) return
    val revision = photoRevision; val expectedCall = callId; val expectedOwner = recipient
    photoWork = loader.submit {
      val bitmap = BinzoIncomingCalls.callerPhoto(this, url, 4000) ?: return@submit
      handler.post {
        // Cached pictures are shared with the notification, so a stale result is dropped, never recycled.
        if (revision == photoRevision && !isFinishing && !isDestroyed && callId == expectedCall && recipient == expectedOwner &&
          BinzoIncomingCalls.current(this, expectedCall, expectedOwner) != null) apply(bitmap)
      }
    }
  }
  private fun select(action: String) {
    if (decided || unlockAction != null) return
    if (action != "decline" && BinzoIncomingCalls.isLocked(this)) {
      unlockAction = action; unlockRevision++; unlockStarted = false
      unlockHandoffId = BinzoIncomingCalls.current(this, callId, recipient)?.optString("actionId")
      unlockCheck.run(); handler.post { beginUnlock() }
      return
    }
    launchSelected(action)
  }
  private fun cancelUnlock(rollback: Boolean = true) {
    if (rollback && unlockAction != null) BinzoIncomingCalls.cancelHandoff(this, callId, unlockHandoffId)
    unlockHandoffId = null; legacyUnlockResult = null
    if (Build.VERSION.SDK_INT < 26 && unlockAction != null) {
      @Suppress("DEPRECATION") window.clearFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD)
      @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
    }
    unlockRevision++; unlockAction = null; unlockStarted = false; handler.removeCallbacks(unlockCheck)
  }
  private fun beginUnlock() {
    val action = unlockAction ?: return
    // A cold notification can resume before its show-when-locked window is
    // focused. Requesting dismissal then races Android's occlusion transition,
    // which can cancel the credential prompt and lose the explicit Answer.
    // Resume from window focus instead of adding a fixed startup delay.
    if (!resumed || !hasWindowFocus() || unlockStarted || isFinishing || isDestroyed) return
    val value = BinzoIncomingCalls.current(this, callId, recipient) ?: run { cancelUnlock(); finish(); return }
    unlockStarted = true
    val revision = unlockRevision; val expectedCall = callId; val expectedOwner = recipient
    fun completed(success: Boolean) {
      if (revision != unlockRevision || expectedCall != callId || expectedOwner != recipient || isFinishing || isDestroyed) return
      cancelUnlock(rollback = !success)
      if (BinzoIncomingCalls.current(this, expectedCall, expectedOwner) == null) { finish(); return }
      if (success && !BinzoIncomingCalls.isLocked(this)) launchSelected(action)
      else {
        BinzoIncomingCalls.cancelHandoff(this, expectedCall, value.optString("actionId"))
        // Cancellation never leaves an Answer to replay on a later unlock.
        setIntent(Intent(intent).apply { removeExtra("binzo.incomingAction") }); showCall(intent)
        Toast.makeText(this, "Unlock your phone to open the call", Toast.LENGTH_SHORT).show()
      }
    }
    val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
    if (!keyguard.isKeyguardLocked) { completed(true); return }
    if (Build.VERSION.SDK_INT >= 26) {
      try {
        keyguard.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
          override fun onDismissSucceeded() { completed(true) }
          override fun onDismissCancelled() { completed(false) }
          override fun onDismissError() { completed(false) }
        })
      } catch (_: RuntimeException) { completed(false) }
    } else {
      // Android 7 uses the system credential Activity and its explicit result.
      // No later incidental device unlock can stand in for cancelled auth.
      legacyUnlockResult = { success ->
        if (!success) completed(false) else {
          @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD)
          @Suppress("DEPRECATION") window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
          handler.postDelayed({ completed(!BinzoIncomingCalls.isLocked(this)) }, 250)
        }
      }
      @Suppress("DEPRECATION") val credential = keyguard.createConfirmDeviceCredentialIntent("Unlock phone", "Unlock to open the call")
      if (credential == null) legacyUnlockResult?.invoke(true)
      else try { @Suppress("DEPRECATION") startActivityForResult(credential, UNLOCK_REQUEST) } catch (_: RuntimeException) { completed(false) }
    }
  }
  private fun launchSelected(action: String) {
    if (decided || !BinzoIncomingCalls.queue(this, callId, recipient, action, dispatch = action == "decline")) { if (!decided) finish(); return }
    decided = true
    // Launch from this visible user-selected activity; tokens remain in the RN
    // session and accept/decline still require the authenticated server check.
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: run { finish(); return }
    if (action != "open") BinzoCallRinging.stop(this, callId)
    BinzoNotifications.closeRing(this, callId)
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    // The same explicit choice reaches the call after OS authentication, once.
    if (action != "decline") launch.putExtra(BinzoIncomingCalls.OVER_LOCK, callId)
    startActivity(launch); finish()
  }
  private companion object {
    const val UNLOCK_REQUEST = 7451
    val TOP = Color.rgb(78, 12, 54)
    val BOTTOM = Color.rgb(8, 8, 12)
    val MUTED = Color.argb(190, 255, 255, 255)
  }
}
