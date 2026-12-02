import { AppState, Linking, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { API_CONFIGURATION_ERROR, API_URL } from "./config";
import { getInstalledApp } from "./native-apk-updater";
import { acquisitionToken, createAcquisitionTracker, installAcquisitionContext } from "./acquisition";

// Separate from zimi.installation.v1: creating the financial/permission identity
// here would incorrectly skip the app's existing first-launch permission flow.
const KEY = "zimi.acquisition.v1";
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export function startAcquisition(): () => void {
  if (Platform.OS !== "android" || API_CONFIGURATION_ERROR) return () => {};
  let closed = false, version: string | undefined, runtimeLinkReceived = false;
  const tracker = createAcquisitionTracker({
    read: () => SecureStore.getItemAsync(KEY, OPTIONS),
    write: value => SecureStore.setItemAsync(KEY, value, OPTIONS),
    uuid: () => globalThis.expo?.uuidv4?.(),
    appVersion: () => version,
    send: async (value, signal) => {
      // Public, isolated transport: no cookies, bearer token, refresh, navigation,
      // UI errors or diagnostic recursion, and no new web bridge surface.
      const response = await fetch(`${API_URL}/acquisition/first-open`, { method: "POST", signal,
        headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(value),
        credentials: "omit", redirect: "error", cache: "no-store" });
      if ([400, 403, 404, 405, 422].includes(response.status)) return "unsupported";
      if (response.status !== 202) return "retry";
      const result = await response.json();
      return result?.success === true && result?.data?.accepted === true && result?.data?.trackingVersion === 1 ? "accepted" : "unsupported";
    },
  });
  const uninstall = installAcquisitionContext(tracker.context);
  const links = Linking.addEventListener("url", event => {
    if (!acquisitionToken(event.url)) return;
    runtimeLinkReceived = true;
    void tracker.capture(event.url);
  });
  void Linking.getInitialURL().then(url => {
    if (!closed && !runtimeLinkReceived) void tracker.capture(url);
  }).catch(() => {});
  const activity = AppState.addEventListener("change", state => tracker.setActive(state === "active"));
  void getInstalledApp().then(app => { if (!closed) version = app.versionName || undefined; }).catch(() => {});
  tracker.setActive(AppState.currentState === "active");
  return () => { closed = true; links.remove(); activity.remove(); uninstall(); tracker.close(); };
}
