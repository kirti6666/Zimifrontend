/* Native VAP gift playback: catalog data and the messages between the page
   and the app. The page names a gift by its catalog media URL. The app plays
   only VAP files listed in the catalog it fetched itself, so a page can never
   make the app download an arbitrary address. Animations are presentation
   only: wallets, receipts and earnings never depend on these messages. */

export type VapQuality = "high" | "standard" | "low";
export const VAP_QUALITIES: readonly VapQuality[] = ["high", "standard", "low"];
/** A small speed increase, shared with the web gift player's presentation policy. */
export const GIFT_PLAYBACK_RATE = 1.25;

/** One encoded size of a VAP animation (the server's media.animation.variants). */
export interface GiftAnimationVariant {
  quality: VapQuality;
  url: string;
  bytes: number;
  sha256: string;
  width: number;
  height: number;
  videoWidth: number;
  videoHeight: number;
  fps: number;
  frames: number;
  durationMs: number;
}

/** A catalog gift's transparent H.264 animation in Tencent's VAP layout. */
export interface GiftAnimation {
  type: "vap";
  version: 1;
  width: number;
  height: number;
  fps: number;
  frames: number;
  durationMs: number;
  /** Largest first: high, standard, low (whichever exist). */
  variants: GiftAnimationVariant[];
}

export const GIFT_ANIMATION_MAX_BYTES = 20 * 1024 * 1024;

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const httpsUrl = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length > 2048 || !/^https:\/\/[^\s"'<>\\]+$/.test(value)) return false;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
};

function variantFrom(value: unknown): GiftAnimationVariant | null {
  if (!record(value)) return null;
  const { quality, url, bytes, sha256, width, height, videoWidth, videoHeight, fps, frames, durationMs } = value;
  if (!VAP_QUALITIES.includes(quality as VapQuality) || !httpsUrl(url) || !integer(bytes, 1, GIFT_ANIMATION_MAX_BYTES) ||
    typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256) || !integer(width, 2, 2048) || !integer(height, 2, 2048) ||
    !integer(videoWidth, 16, 4096) || !integer(videoHeight, 16, 4096) || videoWidth * videoHeight > 4096 * 2304 ||
    !integer(fps, 1, 60) || !integer(frames, 1, 1800) || !integer(durationMs, 1, 60_000)) return null;
  return { quality: quality as VapQuality, url, bytes, sha256, width, height, videoWidth, videoHeight, fps, frames, durationMs };
}

/** Parses the server's optional media.animation. Anything unexpected is dropped:
 * the gift keeps its existing WebM/MP4/WebP/GIF playback. */
export function giftAnimationFrom(value: unknown): GiftAnimation | undefined {
  if (!record(value) || value.type !== "vap" || value.version !== 1 || !Array.isArray(value.variants)) return undefined;
  const { width, height, fps, frames, durationMs } = value;
  if (!integer(width, 2, 2048) || !integer(height, 2, 2048) || !integer(fps, 1, 60) || !integer(frames, 1, 1800) || !integer(durationMs, 1, 60_000)) return undefined;
  const seen = new Set<VapQuality>();
  const variants = value.variants.slice(0, 3).map(variantFrom).filter((variant): variant is GiftAnimationVariant => {
    if (!variant || seen.has(variant.quality)) return false;
    // Every size draws the same canvas shape; another shape would stretch.
    if (Math.abs(variant.width / variant.height - width / height) > 0.02 * (width / height)) return false;
    seen.add(variant.quality);
    return true;
  }).sort((a, b) => VAP_QUALITIES.indexOf(a.quality) - VAP_QUALITIES.indexOf(b.quality));
  return variants.length ? { type: "vap", version: 1, width, height, fps, frames, durationMs, variants } : undefined;
}

export type GiftRect = { x: number; y: number; width: number; height: number };
export type GiftViewport = { width: number; height: number };
export type GiftPlayContext = "call" | "chat";

export type GiftWebMessage =
  | { type: "gift.play"; data: { playId: string; mediaUrl: string; rect: GiftRect; viewport: GiftViewport; hidden: boolean; context: GiftPlayContext } }
  | { type: "gift.layout"; data: { playId: string; rect: GiftRect; viewport: GiftViewport; hidden: boolean } }
  | { type: "gift.stop"; data: { playId: string } }
  | { type: "gift.preload"; data: { mediaUrl: string } };

/** Why native playback did not happen; the page then plays its own copy. */
export type GiftPlaybackErrorCode =
  | "no-animation" | "unsupported" | "download-failed" | "download-timeout" | "invalid-file"
  | "decoder-error" | "decoder-stalled" | "gl-error" | "playback-failed" | "no-frames" | "busy";

export type GiftPlaybackEvent =
  | { playId: string; type: "started"; quality: VapQuality; firstFrameMs: number; durationMs: number }
  | { playId: string; type: "ended"; frames: number; dropped: number; playedMs: number }
  | { playId: string; type: "error"; code: GiftPlaybackErrorCode; started: boolean };

export type GiftAppMessage = { type: "gift.playback"; data: GiftPlaybackEvent };

export const GIFT_MESSAGE_TYPES = ["gift.play", "gift.layout", "gift.stop", "gift.preload"] as const;
export const isGiftMessage = (message: { type: string }): message is GiftWebMessage =>
  (GIFT_MESSAGE_TYPES as readonly string[]).includes(message.type);

const keys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key));
const finite = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const playId = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9:_-]{1,128}$/.test(value);
const rect = (value: unknown) => record(value) && keys(value, ["x", "y", "width", "height"]) &&
  finite(value.x, -10000, 10000) && finite(value.y, -10000, 10000) && finite(value.width, 0, 10000) && finite(value.height, 0, 10000);
const viewport = (value: unknown) => record(value) && keys(value, ["width", "height"]) && finite(value.width, 1, 10000) && finite(value.height, 1, 10000);

/** Validates one gift.* message body from the page. */
export function validGiftMessage(type: string, data: Record<string, unknown>): boolean {
  switch (type) {
    case "gift.play":
      return keys(data, ["playId", "mediaUrl", "rect", "viewport", "hidden", "context"]) && playId(data.playId) && httpsUrl(data.mediaUrl) &&
        rect(data.rect) && viewport(data.viewport) && typeof data.hidden === "boolean" && (data.context === "call" || data.context === "chat");
    case "gift.layout":
      return keys(data, ["playId", "rect", "viewport", "hidden"]) && playId(data.playId) && rect(data.rect) && viewport(data.viewport) && typeof data.hidden === "boolean";
    case "gift.stop":
      return keys(data, ["playId"]) && playId(data.playId);
    case "gift.preload":
      return keys(data, ["mediaUrl"]) && httpsUrl(data.mediaUrl);
    default:
      return false;
  }
}
