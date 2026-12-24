const fs = require("node:fs");
const path = require("node:path");

/* Extends app.json. Firebase Cloud Messaging needs google-services.json from
   the Firebase console (Android app com.aurora.liveapp). It is not committed:
   put it next to this file for local builds, or point GOOGLE_SERVICES_JSON at
   it (an EAS file environment variable). Without it the app still builds, and
   push reports "unavailable" on the device. */

/* EXPO_PUBLIC_DISTRIBUTION=play builds the Google Play app (npm run build:play).
   Google Play updates it, so it has no APK self-updater and no install-packages
   permission, and it leaves out permissions Play allows only for other app types.
   Anything else is the directly installed APK from binzolive.com. */
const PLAY = process.env.EXPO_PUBLIC_DISTRIBUTION === "play";
const PLAY_BLOCKED_PERMISSIONS = [
  "android.permission.REQUEST_INSTALL_PACKAGES",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
  // Saving a chat photo uses MediaStore inserts, which need no read access.
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO",
];

function playConfig(config) {
  const plugins = (config.plugins ?? []).filter(plugin => (Array.isArray(plugin) ? plugin[0] : plugin) !== "./plugins/with-apk-updater");
  const blocked = [...new Set([...(config.android?.blockedPermissions ?? []), ...PLAY_BLOCKED_PERMISSIONS])];
  return {
    ...config,
    plugins,
    android: { ...config.android, blockedPermissions: blocked },
    extra: { ...config.extra, distribution: "play" },
  };
}

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || path.join(__dirname, "google-services.json");
  const withFirebase = fs.existsSync(file) ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
  return PLAY ? playConfig(withFirebase) : withFirebase;
};
