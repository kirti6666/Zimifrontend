package __PACKAGE__

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.Looper
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.RemoteMessage
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.common.LifecycleState
import com.facebook.react.uimanager.ViewManager
import expo.modules.notifications.notifications.model.Notification as ExpoNotification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.notifications.model.NotificationResponse
import expo.modules.notifications.notifications.model.RemoteNotificationContent
import expo.modules.notifications.notifications.model.triggers.FirebaseNotificationTrigger
import expo.modules.notifications.service.ExpoFirebaseMessagingService
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoHandlingDelegate
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import expo.modules.notifications.service.interfaces.HandlingDelegate
import expo.modules.notifications.service.interfaces.PresentationDelegate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Date
import java.util.UUID

internal object BinzoNotifications {
  const val CHANNEL = "incoming-calls-v2"
  const val EXPIRE = "com.binzolive.notifications.EXPIRE_CALL"
  const val CALL_ID = "binzo.callId"
  /** Every ring is keyed by its owner/call tag; one id lets both delivery paths update, not duplicate, it. */
  const val CALL_NOTIFICATION_ID = 9201
  val visibleConversation = BinzoNotificationPolicy.VisibleConversation()
  fun suppressesConversation(context: Context, notification: ExpoNotification): Boolean =
    data(notification)?.let { visibleConversation.suppresses(it, owner(context)) } == true
  @Synchronized fun setActiveConversation(context: Context, accountId: String?, peerId: String?) {
    visibleConversation.set(accountId?.takeIf { it == owner(context) }, peerId)
  }
  private fun settings(context: Context) = context.getSharedPreferences("binzo-notifications-v1", Context.MODE_PRIVATE)
  private fun endedCalls(context: Context) = context.getSharedPreferences("binzo-ended-calls-v1", Context.MODE_PRIVATE)
  fun owner(context: Context): String? = settings(context).getString("owner", null)
  fun callAlertsEnabled(context: Context): Boolean = settings(context).let {
    owner(context) != null && it.getBoolean("enabled", false) && it.getBoolean("calls", false)
  }
  fun callEnded(context: Context, id: String): Boolean = endedCalls(context).getLong("${owner(context)}:$id", 0) > System.currentTimeMillis()
  fun data(notification: ExpoNotification): Map<String, String>? = (notification.notificationRequest.trigger as? FirebaseNotificationTrigger)?.remoteMessage?.data
  fun validCallAction(context: Context, callId: String?, recipientId: String?, expiresAt: String?, action: String?): Boolean {
    val prefs = settings(context)
    return BinzoNotificationPolicy.validCallAction(callId, recipientId, expiresAt, action, owner(context), prefs.getBoolean("enabled", false),
      prefs.getBoolean("calls", false), endedCalls(context).getLong("${owner(context)}:$callId", 0), System.currentTimeMillis())
  }
  fun envelope(context: Context, notification: ExpoNotification): BinzoNotificationPolicy.Envelope? {
    val data = data(notification) ?: return null
    val prefs = settings(context)
    val envelope = BinzoNotificationPolicy.validate(data, prefs.getString("owner", null), prefs.getBoolean("enabled", false),
      BinzoNotificationPolicy.categories.filter { prefs.getBoolean(it, false) }.toSet(), System.currentTimeMillis()) ?: return null
    if (envelope.incoming && endedCalls(context).getLong("${owner(context)}:${envelope.targetId}", 0) > System.currentTimeMillis()) return null
    return envelope
  }
  fun remote(notification: ExpoNotification) = notification.notificationRequest.trigger is FirebaseNotificationTrigger
  fun callTag(context: Context, callId: String): String? = BinzoNotificationPolicy.callNotificationTag(owner(context), callId)
  fun callShowing(context: Context, callId: String): Boolean {
    val tag = callTag(context, callId) ?: return false
    return runCatching { (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).activeNotifications
      .any { it.tag == tag && it.id == CALL_NOTIFICATION_ID } }.getOrDefault(false)
  }
  /** The final check and post, serialized with logout, category changes and call dismissal. */
  fun post(context: Context, notification: ExpoNotification, result: Notification, notifyId: Int): Boolean {
    synchronized(this) {
      if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
      if (remote(notification) && envelope(context, notification)?.let { !it.ended } != true) return false
      if (suppressesConversation(context, notification)) return false
      val ringingCall = result.extras.getString(CALL_ID)
      if (ringingCall != null && BinzoCallRinging.suppressed(ringingCall)) return false
      val tag = if (ringingCall != null) callTag(context, ringingCall) ?: return false else notification.notificationRequest.identifier
      ringingCall?.let { BinzoCallRinging.notificationWillRing(context, it) }
      return runCatching { NotificationManagerCompat.from(context).notify(tag, if (ringingCall != null) CALL_NOTIFICATION_ID else notifyId, result) }.isSuccess
    }
  }
  /** Rings synchronously, inside the caller's own process lifetime. OEM builds
   * can freeze or reclaim a background app as soon as its receiver or FCM
   * service returns, so a ring must never wait for a later coroutine or broadcast. */
  fun presentIncomingCall(context: Context, notification: ExpoNotification, avatar: Bitmap? = null): Boolean {
    val callId = envelope(context, notification)?.takeIf { it.incoming }?.targetId ?: return false
    if (avatar == null && callShowing(context, callId)) return true
    val result = runCatching { BinzoIncomingCalls.notification(context, notification, avatar) }.getOrNull() ?: return false
    return post(context, notification, result, CALL_NOTIFICATION_ID)
  }
  /** FCM's own service window: calls ring and terminal controls stop a ring
   * before Expo's receiver broadcasts run. Expo still receives the message. */
  fun handleRemoteCall(context: Context, message: RemoteMessage) {
    val data = message.data
    if (data["protocol"] != BinzoNotificationPolicy.PROTOCOL || data["category"] != "calls" || data["targetType"] != "call") return
    val identifier = data["tag"] ?: message.messageId ?: UUID.randomUUID().toString()
    val notification = ExpoNotification(NotificationRequest(identifier, RemoteNotificationContent(message), FirebaseNotificationTrigger(message)), Date(message.sentTime))
    val envelope = envelope(context, notification) ?: return
    if (envelope.ended) { dismiss(context, envelope.targetId); return }
    if (!envelope.incoming || !presentIncomingCall(context, notification)) return
    // The ring is already sounding. Spend a bounded part of the remaining
    // service window on the caller's photo; a slow image never delays the ring.
    val photo = BinzoIncomingCalls.callerPhoto(context, data["callerAvatarUrl"], 2500) ?: return
    if (callShowing(context, envelope.targetId!!)) presentIncomingCall(context, notification, photo)
  }
  @Synchronized fun prepareAccount(context: Context, owner: String?) {
    if (BinzoNotificationPolicy.preservesAccountPreferences(BinzoNotifications.owner(context), owner)) return
    setAccount(context, owner, false, Arguments.createMap())
  }
  @Synchronized fun setAccount(context: Context, owner: String?, enabled: Boolean, categories: ReadableMap) {
    val prefs = settings(context)
    val oldOwner = prefs.getString("owner", null)
    val edit = prefs.edit().clear().putString("owner", owner).putBoolean("enabled", enabled)
    BinzoNotificationPolicy.categories.forEach { key -> edit.putBoolean(key, categories.hasKey(key) && !categories.isNull(key) && categories.getBoolean(key)) }
    check(edit.commit()) { "Could not save notification settings" }
    if (oldOwner != owner) { visibleConversation.clear();BinzoCallRinging.reset(context);(context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancelAll();BinzoIncomingCalls.dismiss(context, null) }
    else if (!enabled || !categories.hasKey("calls") || !categories.getBoolean("calls")) dismiss(context, null)
  }
  fun channel(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val channel = NotificationChannel(CHANNEL, "Incoming calls", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Incoming voice and video calls"
      lockscreenVisibility = Notification.VISIBILITY_PRIVATE
      setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
      enableVibration(true);vibrationPattern = longArrayOf(0, 300, 200, 300)
    }
    (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
  }
  private fun timeoutIntent(context: Context, id: String): PendingIntent = PendingIntent.getBroadcast(context, id.hashCode(),
    Intent(context, BinzoNotificationsService::class.java).setAction(EXPIRE).putExtra(CALL_ID, id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  fun timeout(context: Context, id: String, remaining: Long) {
    if (Build.VERSION.SDK_INT < 26) (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + remaining, timeoutIntent(context, id))
  }
  @Synchronized fun dismiss(context: Context, id: String?) {
    BinzoCallRinging.stop(context, id)
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val tombstones = endedCalls(context)
    val edit = tombstones.edit()
    val now = System.currentTimeMillis()
    tombstones.all.filterValues { it is Long && it <= now }.keys.forEach { edit.remove(it) }
    if (id != null) edit.putLong("${owner(context)}:$id", now + 180_000)
    closeRing(context, id)
    BinzoIncomingCalls.dismiss(context, id)
    edit.commit()
    if (id != null && Build.VERSION.SDK_INT < 26) (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(timeoutIntent(context, id))
  }
  @Synchronized fun closeRing(context: Context, id: String?) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.activeNotifications.filter { it.notification.extras.getString(CALL_ID)?.let { call -> id == null || call == id } == true }.forEach { manager.cancel(it.tag, it.id) }
  }
}

/** Keeps Expo's pending-intent and cold-launch response path intact. */
class BinzoNotificationsService : NotificationsService() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action == BinzoNotifications.EXPIRE) {
      intent.getStringExtra(BinzoNotifications.CALL_ID)?.takeIf { BinzoNotificationPolicy.validId(it) }?.let { BinzoNotifications.dismiss(context, it) };return
    }
    super.onReceive(context, intent)
  }
  override fun getHandlingDelegate(context: Context): HandlingDelegate {
    val delegate = ExpoHandlingDelegate(context)
    return object : HandlingDelegate {
      override fun handleNotification(notification: ExpoNotification) {
        if (BinzoNotifications.remote(notification)) {
          val envelope = BinzoNotifications.envelope(context, notification) ?: return
          if (envelope.ended) { BinzoNotifications.dismiss(context, envelope.targetId);return }
          // Expo 57 deliberately skips its JS presentation handler for data-only
          // notifications in the foreground. Present our validated envelope here;
          // retain the normal listener dispatch below for received/tap events.
          // A call rings here in every app state (deduplicated with the FCM
          // service), without another broadcast hop.
          val content = notification.notificationRequest.content
          if (envelope.incoming) BinzoNotifications.presentIncomingCall(context, notification)
          else if (content is RemoteNotificationContent && content.isDataOnly && delegate.isAppInForeground() && !BinzoNotifications.suppressesConversation(context, notification)) NotificationsService.present(context, notification)
        }
        delegate.handleNotification(notification)
      }
      override fun handleNotificationResponse(response: NotificationResponse) {
        BinzoNotifications.envelope(context, response.notification)?.takeIf { it.incoming }?.let {
          val callId = it.targetId ?: return@let
          if (response.actionIdentifier == NotificationResponse.DEFAULT_ACTION_IDENTIFIER)
            BinzoIncomingCalls.openProfile(context, callId, BinzoNotifications.data(response.notification)?.get("recipientId"))
          else BinzoNotifications.closeRing(context, callId)
        }
        delegate.handleNotificationResponse(response)
      }
      override fun handleNotificationsDropped() = delegate.handleNotificationsDropped()
    }
  }
  override fun getPresentationDelegate(context: Context): PresentationDelegate = object : ExpoPresentationDelegate(context) {
    override fun presentNotification(notification: ExpoNotification, behavior: NotificationBehaviorRecord?) {
      if (behavior?.shouldPresentAlert == false) return
      if (BinzoNotifications.remote(notification)) {
        val envelope = BinzoNotifications.envelope(context, notification) ?: return
        if (envelope.ended) { BinzoNotifications.dismiss(context, envelope.targetId);return }
        if (BinzoNotifications.suppressesConversation(context, notification)) return
        // Expo invokes this on its goAsync receiver worker. Finish the small,
        // network-free call post before that lifetime ends.
        if (envelope.incoming) { BinzoNotifications.presentIncomingCall(context, notification);return }
      }
      if (Looper.myLooper() != Looper.getMainLooper()) {
        // Still on that receiver worker: an untracked coroutine can be frozen or
        // killed as soon as a cold/background receiver returns, losing the
        // message. Wait (bounded) for an optional sender picture, then post.
        val result = runCatching { runBlocking(Dispatchers.IO) { withTimeoutOrNull(8000) { createNotification(notification, behavior) } } }.getOrNull() ?: return
        // Recheck after icon loading and serialize with logout.
        BinzoNotifications.post(context, notification, result, getNotifyId(notification.notificationRequest))
        return
      }
      CoroutineScope(Dispatchers.IO).launch {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return@launch
        val result = runCatching { createNotification(notification, behavior) }.getOrNull() ?: return@launch
        BinzoNotifications.post(context, notification, result, getNotifyId(notification.notificationRequest))
      }
    }
    override suspend fun createNotification(notification: ExpoNotification, notificationBehavior: NotificationBehaviorRecord?): Notification {
      val envelope = BinzoNotifications.envelope(context, notification)
      if (envelope?.incoming == true) return BinzoIncomingCalls.notification(context, notification) ?: throw IllegalStateException("Incoming call expired")
      return super.createNotification(notification, notificationBehavior)
    }
  }
}

class BinzoNotificationsModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context), LifecycleEventListener {
  init { BinzoIncomingCalls.attach(context);BinzoCallRinging.attach(context);context.addLifecycleEventListener(this);BinzoNotifications.visibleConversation.foreground(context.lifecycleState == LifecycleState.RESUMED) }
  override fun getName() = "BinzoNotifications"
  override fun getConstants(): Map<String, Any?> = mapOf("protocol" to BinzoNotificationPolicy.PROTOCOL, "initialCallAction" to BinzoIncomingCalls.pending(reactApplicationContext))
  override fun invalidate() { BinzoNotifications.visibleConversation.foreground(false);reactApplicationContext.removeLifecycleEventListener(this);BinzoCallRinging.detach(reactApplicationContext);BinzoIncomingCalls.detach(reactApplicationContext);super.invalidate() }
  override fun onHostResume() { BinzoNotifications.visibleConversation.foreground(true) }
  override fun onHostPause() { BinzoNotifications.visibleConversation.foreground(false) }
  override fun onHostDestroy() { BinzoNotifications.visibleConversation.foreground(false) }
  @ReactMethod fun setActiveConversation(accountId: String?, peerId: String?, promise: Promise) {
    BinzoNotifications.setActiveConversation(reactApplicationContext, accountId, peerId);promise.resolve(null)
  }
  @ReactMethod fun startIncomingRinging(callId: String, recipientId: String, remainingMs: Double) {
    if (remainingMs.isFinite() && BinzoNotificationPolicy.validId(callId) && BinzoNotificationPolicy.validId(recipientId)) BinzoCallRinging.start(reactApplicationContext, callId, recipientId, remainingMs.toLong())
  }
  @ReactMethod fun stopIncomingRinging(callId: String?) { BinzoCallRinging.stop(reactApplicationContext, callId) }
  @ReactMethod fun addListener(eventName: String) {}
  @ReactMethod fun removeListeners(count: Double) {}
  @ReactMethod fun getPendingCallAction(promise: Promise) {
    try { promise.resolve(BinzoIncomingCalls.pending(reactApplicationContext)?.let { Arguments.makeNativeMap(it) }) }
    catch (_: Exception) { promise.reject("CALL_ACTION", "Incoming call could not be restored.") }
  }
  @ReactMethod fun clearPendingCallAction(actionId: String, promise: Promise) {
    try { BinzoIncomingCalls.clear(reactApplicationContext, actionId);promise.resolve(null) }
    catch (_: Exception) { promise.reject("CALL_ACTION", "Incoming call action could not be cleared.") }
  }
  @ReactMethod fun setAccount(accountId: String?, enabled: Boolean, categories: ReadableMap, promise: Promise) {
    try { val owner = accountId?.takeIf { BinzoNotificationPolicy.validId(it) };BinzoNotifications.setAccount(reactApplicationContext, owner, enabled && owner != null, categories);BinzoNotifications.channel(reactApplicationContext);promise.resolve(null) }
    catch (_: Exception) { promise.reject("NOTIFICATIONS_SETTINGS", "Notification settings could not be saved.") }
  }
  @ReactMethod fun prepareAccount(accountId: String?, promise: Promise) {
    try { BinzoNotifications.prepareAccount(reactApplicationContext, accountId?.takeIf { BinzoNotificationPolicy.validId(it) });BinzoNotifications.channel(reactApplicationContext);promise.resolve(null) }
    catch (_: Exception) { promise.reject("NOTIFICATIONS_SETTINGS", "Notification settings could not be restored.") }
  }
  /** The answered lock-screen call ended: the keyguard covers the app again. */
  @ReactMethod fun releaseLockScreenCall(callId: String?) {
    if (callId == null || BinzoNotificationPolicy.validId(callId)) BinzoIncomingCalls.releaseLockScreen(callId)
  }
  @ReactMethod fun dismissCall(callId: String?, promise: Promise) {
    try { if (callId == null || BinzoNotificationPolicy.validId(callId)) BinzoNotifications.dismiss(reactApplicationContext, callId);promise.resolve(null) }
    catch (_: Exception) { promise.reject("NOTIFICATIONS_DISMISS", "The call notification could not be dismissed.") }
  }
  @ReactMethod fun getCallAlertStatus(promise: Promise) {
    try { promise.resolve(Arguments.makeNativeMap(BinzoCallAlerts.status(reactApplicationContext))) }
    catch (_: Exception) { promise.reject("CALL_ALERTS", "Call alert settings could not be read.") }
  }
  @ReactMethod fun openCallAlertSetting(kind: String, promise: Promise) {
    try { promise.resolve(BinzoCallAlerts.open(reactApplicationContext, reactApplicationContext.currentActivity, kind)) }
    catch (_: Exception) { promise.reject("CALL_ALERTS", "That setting could not be opened.") }
  }
}

/** FCM's own service: a call rings, and a terminal control stops a ring, in the
 * message's service window before Expo's receiver broadcasts. Expo's delegate
 * still runs for JavaScript listeners, taps and every other notification. */
class BinzoFirebaseMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    runCatching { BinzoNotifications.handleRemoteCall(applicationContext, remoteMessage) }
    super.onMessageReceived(remoteMessage)
  }
}
class BinzoNotificationsPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext) = listOf(BinzoNotificationsModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
