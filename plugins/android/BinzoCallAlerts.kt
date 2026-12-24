package __PACKAGE__

import android.app.Activity
import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat

/** Device settings that decide whether a call can ring while BinzoLive is closed.
 * Reads are best effort. OEM auto-launch switches have no public status API, so
 * the app can only open their screen; it never claims they are enabled. */
internal object BinzoCallAlerts {
  // Manufacturer screens that control auto-launch/background start. Each is
  // tried in order; a missing or protected screen falls through to app info.
  private val autostart = listOf(
    "com.miui.securitycenter/com.miui.permcenter.autostart.AutoStartManagementActivity",
    "com.coloros.safecenter/com.coloros.safecenter.permission.startup.StartupAppListActivity",
    "com.coloros.safecenter/com.coloros.safecenter.startupapp.StartupAppListActivity",
    "com.oplus.safecenter/com.oplus.safecenter.startupapp.StartupAppListActivity",
    "com.oppo.safe/com.oppo.safe.permission.startup.StartupAppListActivity",
    "com.coloros.oppoguardelf/com.coloros.powermanager.fuelgaue.PowerUsageModelActivity",
    "com.oneplus.security/com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity",
    "com.vivo.permissionmanager/com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
    "com.iqoo.secure/com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
    "com.iqoo.secure/com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity",
    "com.huawei.systemmanager/com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
    "com.huawei.systemmanager/com.huawei.systemmanager.optimize.process.ProtectActivity",
    "com.hihonor.systemmanager/com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
    "com.samsung.android.lool/com.samsung.android.sm.battery.ui.BatteryActivity",
    "com.asus.mobilemanager/com.asus.mobilemanager.entry.FunctionActivity",
    "com.letv.android.letvsafe/com.letv.android.letvsafe.AutobootManageActivity",
    "com.transsion.phonemaster/com.cyin.himgr.autostart.AutoStartActivity",
  ).mapNotNull { ComponentName.unflattenFromString(it) }
  /** Packages named in the plugin's manifest queries, so Android 11+ can resolve them. */
  val queriedPackages: List<String> get() = autostart.map { it.packageName }.distinct()
  private val xiaomi get() = Build.MANUFACTURER.lowercase() in setOf("xiaomi", "redmi", "poco")
  private val vivo get() = Build.MANUFACTURER.lowercase() in setOf("vivo", "iqoo")
  // vivo keeps "Display on lock screen" and "Background pop-ups" on one per-app page.
  private val vivoPermissions = listOf(
    "com.vivo.permissionmanager/com.vivo.permissionmanager.activity.SoftPermissionDetailActivity",
    "com.iqoo.secure/com.iqoo.secure.safecenter.SoftPermissionDetailActivity",
  ).mapNotNull { ComponentName.unflattenFromString(it) }

  private fun resolves(context: Context, component: ComponentName) =
    runCatching { context.packageManager.getActivityInfo(component, 0).exported }.getOrDefault(false)

  /** MIUI's own app ops: 10020 "Show on lock screen", 10021 "Display pop-up
   * windows while running in the background". Both must be allowed for a call
   * screen to open over the lock screen. Null when this ROM does not expose them. */
  private fun miuiPopups(context: Context): Boolean? {
    if (!xiaomi) return null
    return runCatching {
      val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val check = AppOpsManager::class.java.getMethod("checkOpNoThrow", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java)
      listOf(10020, 10021).all { op -> check.invoke(ops, op, Process.myUid(), context.packageName) as Int == AppOpsManager.MODE_ALLOWED }
    }.getOrNull()
  }

  fun status(context: Context): Map<String, Any> {
    BinzoNotifications.channel(context)
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channel = if (Build.VERSION.SDK_INT >= 26) manager.getNotificationChannel(BinzoNotifications.CHANNEL) else null
    val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    val restricted = Build.VERSION.SDK_INT >= 28 && (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).isBackgroundRestricted
    return mapOf(
      "notifications" to NotificationManagerCompat.from(context).areNotificationsEnabled(),
      // A muted or silent channel shows calls without a ringtone or banner.
      "callChannel" to (Build.VERSION.SDK_INT < 26 || channel != null &&
        channel.importance >= NotificationManager.IMPORTANCE_HIGH && channel.sound != null),
      "fullScreen" to (Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()),
      "fullScreenSetting" to (Build.VERSION.SDK_INT >= 34),
      "battery" to (power.isIgnoringBatteryOptimizations(context.packageName) && !restricted),
      "backgroundRestricted" to restricted,
      "autostart" to autostart.any { resolves(context, it) },
      "popups" to (xiaomi || vivo && vivoPermissions.any { resolves(context, it) }),
      // "allowed"/"blocked" when the ROM reports it; "unknown" means only opening the screen is possible.
      "popupsState" to when (miuiPopups(context)) { true -> "allowed"; false -> "blocked"; null -> "unknown" },
      "manufacturer" to Build.MANUFACTURER.lowercase().take(40),
      "sdk" to Build.VERSION.SDK_INT,
    )
  }

  /** The Google Play build does not declare REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
   * so it opens the battery settings list instead of the one-tap dialog. */
  private fun declares(context: Context, permission: String): Boolean = runCatching {
    val info = if (Build.VERSION.SDK_INT >= 33)
      context.packageManager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS.toLong()))
    else @Suppress("DEPRECATION") context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
    info.requestedPermissions?.contains(permission) == true
  }.getOrDefault(false)

  /** Opens the closest screen for one setting. Returns false if nothing opened. */
  fun open(context: Context, activity: Activity?, kind: String): Boolean {
    val pkg = context.packageName
    val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg"))
    val restricted = Build.VERSION.SDK_INT >= 28 && (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).isBackgroundRestricted
    val intents = when (kind) {
      "notifications" -> listOf(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg))
      "callChannel" -> if (Build.VERSION.SDK_INT >= 26) { BinzoNotifications.channel(context)
        listOf(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg).putExtra(Settings.EXTRA_CHANNEL_ID, BinzoNotifications.CHANNEL)) }
        else listOf(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg))
      "fullScreen" -> if (Build.VERSION.SDK_INT >= 34) listOf(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$pkg"))) else emptyList()
      // "Restricted" battery use is changed on the app's own battery page;
      // otherwise Android shows its one-tap "stop optimizing" dialog.
      "battery" -> if (restricted) emptyList()
        else if (declares(context, "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS")) listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$pkg")), Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        else listOf(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
      "autostart" -> autostart.filter { resolves(context, it) }.map { Intent().setComponent(it).putExtra("package_name", pkg).putExtra("packageName", pkg).putExtra("extra_pkgname", pkg) }
      "popups" -> when {
        xiaomi -> listOf(Intent("miui.intent.action.APP_PERM_EDITOR").setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity").putExtra("extra_pkgname", pkg))
        vivo -> vivoPermissions.filter { resolves(context, it) }.map { Intent().setComponent(it).putExtra("packagename", pkg).putExtra("packageName", pkg) }
        else -> emptyList()
      }
      else -> emptyList()
    } + details
    for (intent in intents) {
      if (activity == null) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (runCatching { (activity ?: context).startActivity(intent) }.isSuccess) return true
    }
    return false
  }
}
