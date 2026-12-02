import * as Notifications from "expo-notifications";
import { AppState, Linking, Platform } from "react-native";
import { notificationTargetFrom, type NotificationTarget } from "./notification-target";
import { queuePermissionRequest } from "./permission-requests";
import { reportDiagnostic } from "./diagnostics";
export { syncPushAccount, syncPushConversation, dismissIncomingCallNotification, pushDeliveryProtocol, releaseLockScreenCall } from "./native-push-notifications";

/* Device push through Firebase Cloud Messaging. The backend sends notification
   messages to this channel (backend/src/services/push/fcm.client.ts), so
   Android shows them in the tray while the app is closed. Registration needs
   google-services.json in the native build; without it the device reports
   "unavailable". iOS would also need APNs and the Firebase iOS SDK, which
   this build does not include. */

export type PushStatus = "registered" | "denied" | "unavailable";
/** Device permission is separate from having a registered FCM token. */
export type PushPermissionStatus = "granted" | "denied" | "blocked" | "unavailable";
/** silent: never prompt. prompt: ask if Android still allows it. settings: ask, else open system settings. */
export type PushMode = "silent" | "prompt" | "settings";

const CHANNEL = "default";
const DEVELOPMENT = typeof __DEV__ !== "undefined" && __DEV__;
const supported = () => Platform.OS === "android";
let channelsReady: Promise<void> | undefined;
/** Android 13 needs channels before permission/token registration. The OS lets
 * people independently change sound and visibility for each kind of alert. */
function ensureChannels(): Promise<void> {
  if (!supported()) return Promise.resolve();
  if (!channelsReady) channelsReady = Promise.all([
    [CHANNEL, "General", Notifications.AndroidImportance.DEFAULT],
    ["calls", "Incoming calls", Notifications.AndroidImportance.MAX],
    ["messages", "Messages", Notifications.AndroidImportance.HIGH],
    ["activity", "Likes, comments and gifts", Notifications.AndroidImportance.DEFAULT],
    ["updates", "App updates", Notifications.AndroidImportance.DEFAULT],
    ["live-alerts", "Creator availability", Notifications.AndroidImportance.DEFAULT],
    ["earnings-alerts", "Creator earning inspiration", Notifications.AndroidImportance.DEFAULT],
  ].map(([channel, name, importance]) => Notifications.setNotificationChannelAsync(String(channel), {
    name: String(name), importance: importance as Notifications.AndroidImportance,
    // Expo 57 treats a sound string as a bundled filename. Omit it to keep
    // Android's default system notification sound; null would make it silent.
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    ...(channel === "calls" ? { vibrationPattern: [0, 300, 200, 300] } : {}),
  }))).then(() => {}).catch(error => { channelsReady = undefined; throw error; });
  return channelsReady;
}

/** Creates the channel and reports notification taps, including the one that launched the app. */
export function startPush(onOpen: (target: NotificationTarget) => void, belongsToCurrentAccount?: (recipientId?: string) => boolean,
  visibleConversation?: (target: NotificationTarget) => boolean): () => void {
  if (!supported()) return () => {};
  // Android channel settings still control sound/DND. Valid messages and calls
  // need visible heads-up alerts while another app screen is in the foreground.
  Notifications.setNotificationHandler({
    handleNotification: async notification => {
      const data = notification.request.content.data;
      const target = notificationTargetFrom(data);
      const validExpiry = data?.expiresAt === undefined || !!target?.expiresAt;
      const validCall = data?.category !== "calls" || data?.targetType !== "call" || target?.targetType === "call" && !!target.expiresAt;
      const current = !!target && validExpiry && validCall && data?.action !== "call-ended" && (!belongsToCurrentAccount || belongsToCurrentAccount(target.recipientId));
      const expired = !!target?.expiresAt && Date.parse(target.expiresAt) <= Date.now();
      const visible = !!target && !!visibleConversation?.(target);
      return { shouldShowBanner: current && !expired && !visible, shouldShowList: current && !expired && !visible,
        shouldPlaySound: current && !expired && !visible, shouldSetBadge: false,
        ...(target?.category === "calls" || target?.category === "messages" ? { priority: target.category === "calls" ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH } : {}) };
    },
  });
  void ensureChannels().catch(() => {});
  const handled = new Set<string>();
  const opened = (response: Notifications.NotificationResponse | null) => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    // The launch response can arrive through both the listener and the query.
    const id = response.notification.request.identifier;
    if (handled.has(id)) return;
    handled.add(id);if (handled.size > 128) handled.delete(handled.values().next().value!);
    void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    const target = notificationTargetFrom(response.notification.request.content.data);
    if (target) onOpen(target);
  };
  const subscription = Notifications.addNotificationResponseReceivedListener(opened);
  void Notifications.getLastNotificationResponseAsync().then(opened).catch(() => {});
  return () => subscription.remove();
}

const permissionStatus = (permission: { granted: boolean; canAskAgain: boolean }): PushPermissionStatus =>
  permission.granted ? "granted" : permission.canAskAgain ? "denied" : "blocked";

/** Reads the phone's notification permission without prompting or requiring FCM. */
export async function readPushPermission(): Promise<PushPermissionStatus> {
  if (!supported()) return "unavailable";
  try {
    return permissionStatus(await Notifications.getPermissionsAsync());
  } catch { return "unavailable"; }
}

/** Prompt/settings modes may open a dialog when their caller still owns it.
 * Requests re-read permission inside the shared queue so callers cannot
 * display multiple camera/microphone/notification dialogs at the same time. */
export function requestPushPermission(
  mode: PushMode,
  isCurrent: () => boolean = () => true,
  waitForForeground?: () => Promise<boolean>,
): Promise<PushPermissionStatus> {
  return queuePermissionRequest(async () => {
    if (!supported()) return "unavailable";
    try {
      await ensureChannels();
      let permission = await Notifications.getPermissionsAsync();
      if (permission.granted || mode === "silent" || !isCurrent()) return permissionStatus(permission);
      if (waitForForeground && !await waitForForeground()) return permissionStatus(permission);
      if (AppState.currentState === "active" && isCurrent()) {
        if (permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
        else if (mode === "settings") await Linking.openSettings();
      }
      return permissionStatus(permission);
    } catch { return "unavailable"; }
  });
}

/** Gets this device's FCM token and hands it to `save`. Never throws. */
export async function registerPush(save: (token: string) => Promise<void>, mode: PushMode, isCurrent: () => boolean = () => true): Promise<PushStatus> {
  const permission = await requestPushPermission(mode, isCurrent);
  if (permission !== "granted") {
    if (permission === "unavailable" && supported() && isCurrent()) reportDiagnostic({ category: "runtime", severity: "warning", code: "PUSH_PERMISSION_UNAVAILABLE", action: "push.registration" });
    return permission === "unavailable" ? "unavailable" : "denied";
  }
  let token: string;
  try {
    if (!isCurrent()) return "unavailable";
    const { data } = await Notifications.getDevicePushTokenAsync();
    if (!isCurrent()) return "unavailable";
    if (typeof data !== "string" || !data) throw new Error("Device push token unavailable");
    token = data;
  } catch {
    if (isCurrent()) reportDiagnostic({ category: "runtime", severity: "warning", code: "PUSH_TOKEN_UNAVAILABLE", action: "push.registration" });
    return "unavailable";
  }
  try {
    if (!isCurrent()) return "unavailable";
    await save(token);
    return "registered";
  } catch (error) {
    // The API client already reports upload failures with post.notifications.devices.
    // Native failures above use fixed codes, never token values or SDK messages.
    if (DEVELOPMENT) console.warn("Push registration failed", error);
    return "unavailable";
  }
}

/** FCM can rotate a device's token; the new one must replace the old registration. */
export function onPushTokenChange(listener: (token: string) => void): () => void {
  if (!supported()) return () => {};
  const subscription = Notifications.addPushTokenListener(token => {
    if (typeof token.data === "string" && token.data) listener(token.data);
  });
  return () => subscription.remove();
}

/** Removes the previous account's notifications from the tray. */
export function clearDeliveredPush() {
  if (supported()) void Notifications.dismissAllNotificationsAsync().catch(() => {});
}
