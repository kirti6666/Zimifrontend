import { NativeModules, Platform } from "react-native";
import { NOTIFICATION_CATEGORIES, notificationPreferencesFrom } from "./notification-preferences";
import type { ProfileSettings } from "./api/types";

export const NATIVE_PUSH_PROTOCOL = "binzo.push.v1" as const;
interface NativePush {
  protocol: string;
  prepareAccount?(accountId: string | null): Promise<void>;
  setAccount(accountId: string | null, enabled: boolean, categories: Record<string, boolean>): Promise<void>;
  dismissCall(callId: string | null): Promise<void>;
  setActiveConversation?(accountId: string | null, peerId: string | null): Promise<void>;
  releaseLockScreenCall?(callId: string | null): void;
}
const native = Platform.OS === "android" ? NativeModules?.BinzoNotifications as NativePush | undefined : undefined;
const validId = (id: string) => /^[a-f\d]{24}$/i.test(id);
export function pushDeliveryProtocol(): typeof NATIVE_PUSH_PROTOCOL | undefined {
  return native?.protocol === NATIVE_PUSH_PROTOCOL ? NATIVE_PUSH_PROTOCOL : undefined;
}
/** Native presentation needs only the category switches. Read them leniently:
 * a quiet-hours field this runtime cannot validate, or a category added by a
 * newer server, must never silently disable every background call and message. */
function nativeSwitches(value: unknown): Record<string, boolean> {
  const defaults = notificationPreferencesFrom(undefined)!;
  const input = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return Object.fromEntries(NOTIFICATION_CATEGORIES.map(key => [key, typeof input[key] === "boolean" ? input[key] as boolean : defaults[key]]));
}
/** Only ownership and category switches are persisted. Credentials stay in SecureStore. */
export async function syncPushAccount(accountId: string | null, preferences?: ProfileSettings["preferences"]): Promise<void> {
  if (!native) return;
  const owner = accountId && validId(accountId) ? accountId : null;
  // Cold session restoration must not erase this same account's last confirmed
  // switches while a settings request is offline. Native owns that comparison.
  if (preferences === undefined && native.prepareAccount) {
    await native.prepareAccount(owner); return;
  }
  await native.setAccount(owner, !!owner && preferences?.pushNotifications === true, nativeSwitches(preferences?.notificationPreferences));
}
export async function dismissIncomingCallNotification(callId?: string): Promise<void> {
  if (native && (callId === undefined || validId(callId))) await native.dismissCall(callId ?? null);
}
/** A call answered on a locked phone showed the app over the lock screen; when
 * that call ends (or never starts) the lock screen covers the app again. */
export function releaseLockScreenCall(callId?: string): void {
  if (native?.releaseLockScreenCall && (callId === undefined || validId(callId))) native.releaseLockScreenCall(callId ?? null);
}
/** Ephemeral screen context only; never persist it across process restarts. */
export async function syncPushConversation(accountId: string | null, peerId: string | null): Promise<void> {
  if (!native?.setActiveConversation) return;
  const owner = accountId && validId(accountId) ? accountId : null;
  const peer = owner && peerId && validId(peerId) ? peerId : null;
  await native.setActiveConversation(peer ? owner : null, peer);
}
