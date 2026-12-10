import {
  cachedGiftAsset, ensureGiftAsset, giftCacheStats, giftCapabilities, giftNetworkMetered, giftVideoSupported, pruneGiftAssets,
  type GiftViewEvent,
} from "../../modules/binzo-gift-player";
import type { Catalog } from "../api/types";
import { reportDiagnostic } from "../diagnostics";
import type {
  GiftAnimation, GiftAnimationVariant, GiftAppMessage, GiftPlaybackErrorCode, GiftRect, GiftViewport, GiftWebMessage,
} from "./protocol";
import { chooseGiftVariant, giftDeviceClass, type GiftDeviceClass } from "./quality";

/** What the native layer draws: one VAP file, placed in page coordinates. */
export type GiftLayerState = {
  playId: string;
  path: string;
  sha256: string;
  rect: GiftRect;
  viewport: GiftViewport;
  hidden: boolean;
  width: number;
  height: number;
};

export type GiftPlaybackRecord = {
  quality: string;
  bytes: number;
  cached: boolean;
  firstFrameMs?: number;
  frames?: number;
  dropped?: number;
  playedMs?: number;
  maxLateMs?: number;
  error?: GiftPlaybackErrorCode;
  decoder?: string;
};

/* A cold download longer than this falls back to the page's own playback,
   while the file keeps downloading for the next time. */
export const GIFT_DOWNLOAD_WAIT_MS = 8000;
/* A shown surface that never paints its first frame is abandoned. */
export const GIFT_START_LIMIT_MS = 4000;
/* Dropping more than this share of frames moves later gifts one quality down. */
const DROP_DOWNGRADE_RATIO = 0.12;
/* Background preloading keeps to part of the cache and to unmetered networks. */
const PRELOAD_CACHE_SHARE = 0.6;
const HISTORY = 30;

type Active = {
  playId: string;
  animation: GiftAnimation;
  variant: GiftAnimationVariant;
  layout: { rect: GiftRect; viewport: GiftViewport; hidden: boolean };
  receivedAt: number;
  cached: boolean;
  path: string | null;
  started: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  record: GiftPlaybackRecord;
};

const NATIVE_ERRORS = new Set<GiftPlaybackErrorCode>(["unsupported", "invalid-file", "decoder-error", "decoder-stalled", "gl-error", "playback-failed", "no-frames"]);
const nativeCode = (code: string): GiftPlaybackErrorCode => NATIVE_ERRORS.has(code as GiftPlaybackErrorCode) ? code as GiftPlaybackErrorCode : "playback-failed";
const diagnosticCode = (code: GiftPlaybackErrorCode) => `GIFT_VAP_${code.toUpperCase().replace(/-/g, "_")}`;

/** Plays catalog VAP animations natively for the page's gift queue.
 *
 * The page keeps ownership of ordering, identity and timing; this only
 * prepares a verified file and reports started/ended/error so the page can
 * fall back to its own WebM/MP4/image playback whenever native cannot play. */
export function createGiftPlayback(post: (message: GiftAppMessage) => void, show: (state: GiftLayerState | null) => void) {
  const animations = new Map<string, GiftAnimation>();
  const history: GiftPlaybackRecord[] = [];
  let active: Active | null = null;
  let deviceClass: GiftDeviceClass | null = null;
  let downgrade = 0;
  let callActive = false;
  let preloadQueue: GiftAnimationVariant[] = [];
  let preloading = false;
  let closed = false;

  const device = () => deviceClass ??= giftDeviceClass(giftCapabilities());
  const supported = (variant: GiftAnimationVariant) => giftVideoSupported(variant.videoWidth, variant.videoHeight, variant.fps);
  const variantFor = (animation: GiftAnimation, inCall: boolean) => chooseGiftVariant(animation, device(), { inCall, downgrade, supported });

  function record(entry: GiftPlaybackRecord) {
    history.push(entry);
    if (history.length > HISTORY) history.shift();
    return entry;
  }
  const layerOf = (play: Active, path: string): GiftLayerState =>
    ({ playId: play.playId, path, sha256: play.variant.sha256, ...play.layout, width: play.animation.width, height: play.animation.height });

  function clearTimer(play: Active) {
    if (play.timer) clearTimeout(play.timer);
    play.timer = null;
  }

  function end(play: Active) {
    clearTimer(play);
    if (active !== play) return;
    active = null;
    show(null);
  }

  function fail(play: Active, code: GiftPlaybackErrorCode, report = true) {
    if (active !== play) return;
    end(play);
    play.record.error = code;
    if (report) reportDiagnostic({ category: "media", severity: "warning", code: diagnosticCode(code), action: "gift.play" });
    if (["decoder-error", "decoder-stalled", "gl-error", "no-frames"].includes(code)) downgrade = Math.min(2, downgrade + 1);
    post({ type: "gift.playback", data: { playId: play.playId, type: "error", code, started: play.started } });
  }

  function present(play: Active, path: string) {
    if (active !== play || closed) return;
    play.path = path;
    show(layerOf(play, path));
    clearTimer(play);
    play.timer = setTimeout(() => fail(play, "decoder-stalled"), GIFT_START_LIMIT_MS);
  }

  function play(data: Extract<GiftWebMessage, { type: "gift.play" }>["data"]) {
    if (active) end(active);
    const reply = (code: GiftPlaybackErrorCode) => post({ type: "gift.playback", data: { playId: data.playId, type: "error", code, started: false } });
    const animation = animations.get(data.mediaUrl);
    if (!animation) { reply("no-animation"); return; }
    const variant = variantFor(animation, data.context === "call");
    if (!variant) {
      record({ quality: "none", bytes: 0, cached: false, error: "unsupported" });
      reply("unsupported");
      return;
    }
    const path = cachedGiftAsset(variant.sha256);
    const current: Active = {
      playId: data.playId, animation, variant, layout: { rect: data.rect, viewport: data.viewport, hidden: data.hidden },
      receivedAt: Date.now(), cached: !!path, path: null, started: false, timer: null,
      record: record({ quality: variant.quality, bytes: variant.bytes, cached: !!path }),
    };
    active = current;
    if (path) { present(current, path); return; }
    current.timer = setTimeout(() => fail(current, "download-timeout", false), GIFT_DOWNLOAD_WAIT_MS);
    ensureGiftAsset(variant.url, variant.sha256, variant.bytes).then(
      file => { if (active === current && !current.path) present(current, file); },
      () => fail(current, "download-failed"),
    );
  }

  function viewEvent(event: GiftViewEvent) {
    const current = active;
    if (!current || event.playId !== current.playId) return;
    if (event.type === "started") {
      current.started = true;
      clearTimer(current);
      // The native player ends on the decoder's last frame; this only covers a stall.
      current.timer = setTimeout(() => fail(current, "decoder-stalled"), current.variant.durationMs + 5000);
      const firstFrameMs = Date.now() - current.receivedAt;
      Object.assign(current.record, { firstFrameMs, decoder: event.decoder });
      post({ type: "gift.playback", data: { playId: current.playId, type: "started", quality: current.variant.quality, firstFrameMs, durationMs: current.variant.durationMs } });
    } else if (event.type === "ended") {
      end(current);
      Object.assign(current.record, { frames: event.frames, dropped: event.dropped, playedMs: event.playedMs, maxLateMs: event.maxLateMs });
      if (event.frames > 0 && event.dropped / (event.frames + event.dropped) > DROP_DOWNGRADE_RATIO) {
        downgrade = Math.min(2, downgrade + 1);
        reportDiagnostic({ category: "media", severity: "warning", code: "GIFT_VAP_FRAMES_DROPPED", action: "gift.play" });
      }
      post({ type: "gift.playback", data: { playId: current.playId, type: "ended", frames: event.frames, dropped: event.dropped, playedMs: event.playedMs } });
    } else {
      fail(current, nativeCode(event.code));
    }
  }

  function preloadNext() {
    if (preloading || closed || callActive) return;
    const variant = preloadQueue.shift();
    if (!variant) return;
    if (cachedGiftAsset(variant.sha256)) { preloadNext(); return; }
    preloading = true;
    ensureGiftAsset(variant.url, variant.sha256, variant.bytes).catch(() => undefined).finally(() => { preloading = false; preloadNext(); });
  }

  /** Background preload: one file at a time, on unmetered networks, never during calls. */
  function schedulePreload() {
    preloadQueue = [];
    if (giftNetworkMetered()) return;
    const limit = (giftCacheStats()?.limitBytes ?? 200 * 1024 * 1024) * PRELOAD_CACHE_SHARE;
    let budget = 0;
    for (const animation of animations.values()) {
      const variant = variantFor(animation, true);
      if (!variant || budget + variant.bytes > limit) continue;
      budget += variant.bytes;
      preloadQueue.push(variant);
    }
    preloadNext();
  }

  return {
    handle(message: GiftWebMessage) {
      if (closed) return;
      switch (message.type) {
        case "gift.play": play(message.data); break;
        case "gift.layout": {
          const current = active;
          if (!current || current.playId !== message.data.playId) return;
          current.layout = { rect: message.data.rect, viewport: message.data.viewport, hidden: message.data.hidden };
          if (current.path) show(layerOf(current, current.path));
          break;
        }
        case "gift.stop": if (active?.playId === message.data.playId) end(active); break;
        case "gift.preload": {
          const animation = animations.get(message.data.mediaUrl);
          const variant = animation && variantFor(animation, true);
          if (variant && !cachedGiftAsset(variant.sha256)) ensureGiftAsset(variant.url, variant.sha256, variant.bytes).catch(() => undefined);
          break;
        }
      }
    },
    viewEvent,
    /** The app's own catalog: the only source of playable VAP files. */
    catalog(catalog: Catalog) {
      animations.clear();
      const keep: string[] = [];
      for (const gift of catalog.gifts) {
        if (!gift.animation || !gift.mediaUrl) continue;
        animations.set(gift.mediaUrl, gift.animation);
        keep.push(...gift.animation.variants.map(variant => variant.sha256));
      }
      void pruneGiftAssets(keep).catch(() => undefined);
      schedulePreload();
    },
    /** Server events: background downloads pause while a call is connected. */
    event(message: { type: string }) {
      if (message.type === "call.connected" || message.type === "verify.connected") callActive = true;
      else if (["call.ended", "verify.ended", "call.failed"].includes(message.type)) { callActive = false; preloadNext(); }
    },
    /** Page reloads, backgrounding and sign-out stop the current animation. */
    stop() { if (active) end(active); },
    close() { closed = true; preloadQueue = []; if (active) end(active); },
    /** Recent plays (quality, timing, drops) for diagnostics screens and tests. */
    history: () => history.map(entry => ({ ...entry })),
  };
}

export type GiftPlayback = ReturnType<typeof createGiftPlayback>;
