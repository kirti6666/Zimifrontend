import { NativeModules, Platform } from "react-native";
import type { DevicePermissionStatus } from "./device-permissions";

/** Android settings that decide whether a call can ring while BinzoLive is
 * closed or the phone is locked. Auto-launch/pop-up switches belong to the
 * manufacturer; native reports their state only where the ROM exposes it
 * (`popupsState`), otherwise only whether their screen exists. */
export const CALL_ALERT_SETTINGS = ["notifications", "callChannel", "fullScreen", "battery", "autostart", "popups"] as const;
export type CallAlertSetting = typeof CALL_ALERT_SETTINGS[number];
export type PopupsState = "allowed" | "blocked" | "unknown";
export interface CallAlertStatus {
  notifications: boolean; callChannel: boolean; fullScreen: boolean; fullScreenSetting: boolean;
  battery: boolean; backgroundRestricted: boolean; autostart: boolean; popups: boolean; popupsState: PopupsState;
  /** Answering a video call needs both; read through the shared permission queue. */
  camera: DevicePermissionStatus; microphone: DevicePermissionStatus;
  notificationPermission: DevicePermissionStatus;
  manufacturer: string; sdk: number;
}
type NativeCallAlerts = { getCallAlertStatus?(): Promise<unknown>; openCallAlertSetting?(kind: string): Promise<unknown> };
const native = Platform?.OS === "android" ? NativeModules?.BinzoNotifications as NativeCallAlerts | undefined : undefined;

export const callAlertsSupported = () => typeof native?.getCallAlertStatus === "function" && typeof native?.openCallAlertSetting === "function";
export const validCallAlertSetting = (value: unknown): value is CallAlertSetting => (CALL_ALERT_SETTINGS as readonly unknown[]).includes(value);
const POPUPS_STATES: readonly PopupsState[] = ["allowed", "blocked", "unknown"];

export async function readCallAlerts(media?: () => Promise<{ camera: DevicePermissionStatus; microphone: DevicePermissionStatus; notifications?: DevicePermissionStatus }>): Promise<CallAlertStatus | null> {
  if (!callAlertsSupported()) return null;
  try {
    const [raw, sensors] = await Promise.all([native!.getCallAlertStatus!(), media ? media().catch(() => null) : Promise.resolve(null)]);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>, flag = (key: string) => row[key] === true;
    return {
      notifications: flag("notifications"), callChannel: flag("callChannel"), fullScreen: flag("fullScreen"), fullScreenSetting: flag("fullScreenSetting"),
      battery: flag("battery"), backgroundRestricted: flag("backgroundRestricted"), autostart: flag("autostart"), popups: flag("popups"),
      // Older binaries need explicit user confirmation after opening Settings.
      popupsState: POPUPS_STATES.includes(row.popupsState as PopupsState) ? row.popupsState as PopupsState : "unknown",
      camera: sensors?.camera ?? "unavailable", microphone: sensors?.microphone ?? "unavailable",
      notificationPermission: sensors?.notifications ?? "unavailable",
      manufacturer: typeof row.manufacturer === "string" ? row.manufacturer.replace(/[^\w .-]/g, "").slice(0, 40) : "",
      sdk: typeof row.sdk === "number" && Number.isSafeInteger(row.sdk) ? row.sdk : 0,
    };
  } catch { return null; }
}

/** Opens one setting's screen (falling back to the app's info page). */
export async function openCallAlertSetting(kind: CallAlertSetting): Promise<boolean> {
  if (!callAlertsSupported() || !validCallAlertSetting(kind)) return false;
  try { return await native!.openCallAlertSetting!(kind) === true; } catch { return false; }
}
