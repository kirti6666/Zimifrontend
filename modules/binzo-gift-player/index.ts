import type { ComponentType } from "react";
import type { NativeSyntheticEvent, ViewProps } from "react-native";
import { NativeModule, requireNativeView, requireOptionalNativeModule } from "expo";

/** What the device reports once per app start (see GiftCapabilities.kt). */
export type GiftDeviceCapabilities = {
  version: number;
  sdk: number;
  lowRam: boolean;
  totalRamMb: number;
  memoryClassMb: number;
  cores: number;
  screenWidth: number;
  screenHeight: number;
  hardwareAvc: boolean;
  decoders: string[];
};

export type GiftCacheStats = { files: number; bytes: number; limitBytes: number; pinned: number; downloading: number };

/** One event from the native player view. */
export type GiftViewEvent =
  | { playId: string; type: "started"; firstFrameMs: number; decoder: string; videoWidth: number; videoHeight: number; playbackRate?: number }
  | { playId: string; type: "ended"; frames: number; dropped: number; playedMs: number; maxLateMs: number }
  | { playId: string; type: "error"; code: string; message: string; started?: boolean };

export type GiftViewSource = { playId: string; path: string; sha256: string; playbackRate?: number };

export type GiftViewProps = ViewProps & {
  source: GiftViewSource | null;
  onGiftEvent?: (event: NativeSyntheticEvent<GiftViewEvent>) => void;
};

declare class BinzoGiftPlayerNative extends NativeModule {
  capabilities(): GiftDeviceCapabilities;
  supportsVideo(width: number, height: number, fps: number): boolean;
  cachedAsset(sha256: string): string | null;
  cachedAssetChecked?(sha256: string, bytes: number): string | null;
  ensureAsset(url: string, sha256: string, bytes: number): Promise<string>;
  cancelAsset(sha256: string): void;
  pruneAssets(keep: string[]): Promise<GiftCacheStats | null>;
  setCacheLimit(bytes: number): void;
  cacheStats(): GiftCacheStats;
  networkMetered?(): boolean;
}

// Absent in iOS, web previews and Android builds made before this module.
const native = requireOptionalNativeModule<BinzoGiftPlayerNative>("BinzoGiftPlayer");

export const giftPlayerAvailable = !!native;

/** The native view; only resolved when the module itself is installed. */
export const BinzoGiftView: ComponentType<GiftViewProps> | null = native ? requireNativeView<GiftViewProps>("BinzoGiftPlayer") : null;

let capabilityCache: GiftDeviceCapabilities | null | undefined;
export function giftCapabilities(): GiftDeviceCapabilities | null {
  if (capabilityCache !== undefined) return capabilityCache;
  try { capabilityCache = native ? native.capabilities() : null; } catch { capabilityCache = null; }
  return capabilityCache;
}

const supportCache = new Map<string, boolean>();
/** True when a hardware H.264 decoder accepts this packed size and frame rate. */
export function giftVideoSupported(width: number, height: number, fps: number): boolean {
  const key = `${width}x${height}@${fps}`;
  const known = supportCache.get(key);
  if (known !== undefined) return known;
  let supported = false;
  try { supported = !!native?.supportsVideo(width, height, fps); } catch { supported = false; }
  supportCache.set(key, supported);
  return supported;
}

/** A verified local file for this hash, or null. Never downloads. */
export function cachedGiftAsset(sha256: string, bytes?: number): string | null {
  try {
    if (bytes !== undefined && native?.cachedAssetChecked) return native.cachedAssetChecked(sha256, bytes);
    return native?.cachedAsset(sha256) ?? null;
  } catch { return null; }
}

/** Resolves with the verified local path; rejects with code GIFT_ASSET_*. */
export function ensureGiftAsset(url: string, sha256: string, bytes: number): Promise<string> {
  if (!native) return Promise.reject(Object.assign(new Error("Native gift player unavailable"), { code: "GIFT_ASSET_UNAVAILABLE" }));
  return native.ensureAsset(url, sha256, bytes);
}

export function cancelGiftAsset(sha256: string): void {
  try { native?.cancelAsset(sha256); } catch { /* Nothing is downloading. */ }
}

/** Deletes cached files the catalog no longer lists (after a day) and trims to the limit. */
export async function pruneGiftAssets(keep: string[]): Promise<void> {
  if (native) await native.pruneAssets(keep);
}

export function giftCacheStats(): GiftCacheStats | null {
  try { return native ? native.cacheStats() : null; } catch { return null; }
}

/** Catalog-sized disk budget; native clamps it between 16 MiB and 1 GiB. */
export function setGiftCacheLimit(bytes: number): void {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  try { native?.setCacheLimit(bytes); } catch { /* Older builds keep their default limit. */ }
}

/** True on mobile data and other metered links; unknown counts as metered. */
export function giftNetworkMetered(): boolean {
  try { return native?.networkMetered ? native.networkMetered() : true; } catch { return true; }
}
