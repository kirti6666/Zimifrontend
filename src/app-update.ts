import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { API_CONFIGURATION_ERROR, API_URL } from "./config";
import { configureAppUpdates, onAppUpdate } from "./app-update-events";
import { fetchUpdatePolicy, parseUpdatePolicy } from "./app-update-policy";
import { AppUpdateController, INITIAL_UPDATE_STATE, type UpdateState } from "./app-update-controller";
import * as updater from "./native-apk-updater";
import { hasUpdateActivity, isUpdateActivityBusy, onUpdateActivityChanged } from "./app-update-activity";
import { getSessionVersion, getToken } from "./session";
import { getIncomingCallAction, getVerifiedIncomingCall } from "./incoming-call-actions";
import { request } from "./api/client";
import { PLAY_DISTRIBUTION, PLAY_STORE_URL, PLAY_STORE_WEB_URL } from "./distribution";
import type { UpdateIdentity } from "./app-update-events";
import { expo as appExpo } from "../app.json";

const POLICY_KEY = "binzo.app.update-policy.v1";
const ANDROID = Platform?.OS === "android";

/* The Google Play build has no APK updater. Its identity comes from the app
   config it was built with, so every request carries its version. */
const PLAY_IDENTITY: UpdateIdentity = { packageName: appExpo.android.package, versionName: appExpo.version, versionCode: appExpo.android.versionCode };
if (PLAY_DISTRIBUTION && ANDROID) configureAppUpdates(PLAY_IDENTITY);

async function playUpdateRequired(): Promise<boolean> {
  if (API_CONFIGURATION_ERROR) return false;
  const response = await fetch(`${API_URL}/app/update-check?platform=android&versionCode=${PLAY_IDENTITY.versionCode}&distribution=play`,
    { headers: { Accept: "application/json" }, credentials: "omit", redirect: "error", cache: "no-store" });
  if (!response.ok) return false;
  const body = await response.json() as { data?: { updateRequired?: unknown } };
  return body?.data?.updateRequired === true;
}

/** Google Play build: open the app; lock it only when the server's Google Play floor is above this build. */
function usePlayUpdates() {
  const [state, setState] = useState<UpdateState>({ ...INITIAL_UPDATE_STATE, status: "allowed", checking: false, installed: PLAY_IDENTITY });
  const check = useCallback(async () => {
    try {
      const required = await playUpdateRequired();
      setState(previous => required ? { ...previous, status: "required", checking: false, error: undefined, store: { name: "Google Play", url: PLAY_STORE_URL } }
        : previous.status === "required" ? { ...previous, status: "allowed", store: undefined } : previous);
    } catch { /* Offline: keep the app open. A 426 reply re-checks. */ }
  }, []);
  useEffect(() => {
    void check();
    const stop = onAppUpdate(required => { if (required) void check(); });
    const activity = AppState.addEventListener("change", next => { if (next === "active") void check(); });
    return () => { stop(); activity.remove(); };
  }, [check]);
  const update = useCallback(() => { void Linking.openURL(PLAY_STORE_URL).catch(() => Linking.openURL(PLAY_STORE_WEB_URL)).catch(() => {}); }, []);
  return { state, resumeIncomingCall: () => {}, check: () => { void check(); }, update };
}

export const useAppUpdates = PLAY_DISTRIBUTION && ANDROID ? usePlayUpdates : useDirectUpdates;

function useDirectUpdates() {
  const [state, setState] = useState<UpdateState>(ANDROID ? INITIAL_UPDATE_STATE : { ...INITIAL_UPDATE_STATE, status: "allowed", checking: false });
  const controller = useMemo(() => ANDROID ? new AppUpdateController({
    installed: updater.getInstalledApp,
    configure: configureAppUpdates,
    check: installed => {
      if (API_CONFIGURATION_ERROR) return Promise.reject(new Error("Server connection unavailable. Please try again later."));
      return fetchUpdatePolicy(API_URL, installed);
    },
    load: async installed => {
      const cached = await SecureStore.getItemAsync(POLICY_KEY);
      return cached ? parseUpdatePolicy(JSON.parse(cached), installed) : null;
    },
    save: policy => SecureStore.setItemAsync(POLICY_KEY, JSON.stringify(policy), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
    url: release => new URL(release.downloadPath, API_URL).href,
    download: updater.downloadRelease, receipt: updater.getVerifiedRelease,
    install: updater.installRelease, cancel: updater.cancelDownload,
    verifiedIncoming: () => {
      const action = getIncomingCallAction();
      return !!action && action.action !== "decline" && hasUpdateActivity("call", action.callId) &&
        !!getVerifiedIncomingCall(action.actionId, getSessionVersion());
    },
    grace: async () => {
      if (!await getToken()) return { deferUntil: null, activities: [] };
      return request("GET", "/app/update-session");
    },
  }, setState) : undefined, []);
  useEffect(() => {
    if (!controller) return;
    let active = AppState.currentState === "active";
    controller.setBusy(isUpdateActivityBusy());
    const stopActivity = onUpdateActivityChanged(busy => controller.setBusy(busy));
    const stopProgress = updater.addDownloadProgressListener(event => controller.progress(event));
    const stopUpdates = onAppUpdate(required => { if (active || required) void controller.check(required); });
    const activity = AppState.addEventListener("change", next => {
      active = next === "active";
      if (active) void controller.check();
    });
    // Poll also covers signed-out users and devices whose socket is unavailable.
    const timer = setInterval(() => { if (active) void controller.check(); }, 30000);
    void controller.start();
    return () => { clearInterval(timer); stopProgress(); stopUpdates(); stopActivity(); activity.remove(); controller.close(); };
  }, [controller]);
  const resumeIncomingCall = useCallback(() => controller?.resumeIncomingCall(), [controller]);
  return { state, resumeIncomingCall, check: () => { void controller?.check(true); }, update: () => { void controller?.update(); } };
}
