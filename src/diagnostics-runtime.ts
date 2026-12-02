import { AppState, Platform } from "react-native";
import { API_CONFIGURATION_ERROR, API_URL } from "./config";
import { getCachedToken, getSessionVersion, getToken, onTokenChanged } from "./session";
import { getInstalledApp } from "./native-apk-updater";
import { getAppUpdateHeaders } from "./app-update-events";
import { createDiagnosticsReporter, installDiagnosticSink, reportDiagnostic } from "./diagnostics";

export function startDiagnostics() {
  let active = AppState.currentState === "active", version: string | undefined;
  const reporter = createDiagnosticsReporter({
    owner: () => getCachedToken() ? getSessionVersion() : null,
    active: () => active && !API_CONFIGURATION_ERROR,
    identity: () => ({ appVersion: version, platform: Platform.OS }),
    uuid: () => globalThis.expo?.uuidv4?.(),
    send: async (event, owner, signal) => {
      const token = getCachedToken();
      if (!token || getSessionVersion() !== owner) return "discard";
      // Separate transport: no refresh, UI errors or diagnostic recursion.
      const response = await fetch(`${API_URL}/diagnostics/events`, { method: "POST", signal,
        headers: { Accept: "application/json", "Content-Type": "application/json", ...getAppUpdateHeaders(), Authorization: `Bearer ${token}` },
        body: JSON.stringify(event), credentials: "omit", redirect: "error", cache: "no-store" });
      // Ordinary API requests own token refresh. Keep queued events through a
      // stale access token; token rotation resumes delivery under the same owner.
      if (response.status === 401 || response.status === 408 || response.status === 429 || response.status >= 500) return "retry";
      if (!response.ok) return "discard";
      const result = await response.json();
      return result?.success === true && result?.data?.accepted === true ? "accepted" : "discard";
    },
  });
  const unsubscribe = installDiagnosticSink(event => reporter.capture(event));
  const tokens = onTokenChanged(() => reporter.resume());
  const activity = AppState.addEventListener("change", state => { active = state === "active"; reporter.resume(); });
  void getToken().then(() => reporter.resume()).catch(() => {});
  void getInstalledApp().then(app => { version = app.versionName; }).catch(() => {});
  type Handler = (error: Error, fatal?: boolean) => void;
  const errors = (globalThis as unknown as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(handler: Handler): void } }).ErrorUtils;
  const previous = errors?.getGlobalHandler();
  const handler: Handler = (error, fatal) => {
    reportDiagnostic({ category: "runtime", severity: "error", code: fatal ? "NATIVE_FATAL_JS_ERROR" : "NATIVE_JS_ERROR", action: "native.runtime" });
    previous?.(error, fatal);
  };
  if (previous) errors?.setGlobalHandler(handler);
  return () => {
    unsubscribe(); tokens(); activity.remove(); reporter.close();
    if (previous && errors?.getGlobalHandler() === handler) errors.setGlobalHandler(previous);
  };
}
