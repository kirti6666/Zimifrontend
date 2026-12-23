import {
  cachedGiftAsset, cancelGiftAsset, ensureGiftAsset, giftCapabilities, giftVideoSupported, pruneGiftAssets,
  type GiftViewEvent,
} from "../../modules/binzo-gift-player";
import type { Catalog } from "../api/types";
import { reportDiagnostic } from "../diagnostics";
import type {
  GiftAnimation, GiftAnimationVariant, GiftAppMessage, GiftPlaybackErrorCode, GiftRect, GiftViewport, GiftWebMessage,
} from "./protocol";
import { chooseGiftVariant, giftDeviceClass, type GiftDeviceClass } from "./quality";
import { createGiftPreloader } from "./preload";
import { GIFT_PLAYBACK_RATE } from "./protocol";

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
  playbackRate?: number;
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
/* In a call the page's copy is a WebM about three times larger, on the call's
   own connection, so a cold call gift waits longer for its smaller native file
   (the page still stops waiting after its own 60-second limit). */
export const GIFT_CALL_DOWNLOAD_WAIT_MS = 30_000;
/* A shown surface that never paints its first frame is abandoned. */
export const GIFT_START_LIMIT_MS = 4000;
/* Dropping more than this share of frames moves later gifts one quality down. */
const DROP_DOWNGRADE_RATIO = 0.12;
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
  const seenPlays = new Set<string>();
  let active: Active | null = null;
  let deviceClass: GiftDeviceClass | null = null;
  let downgrade = 0;
  let callActive = false;
  const calls = new Set<string>();
  let foreground = true;
  let connected = true;
  const preloader = createGiftPreloader();
  let selected: { variant: GiftAnimationVariant } | null = null;
  let closed = false;

  const device = () => deviceClass ??= giftDeviceClass(giftCapabilities());
  const supported = (variant: GiftAnimationVariant) => giftVideoSupported(variant.videoWidth, variant.videoHeight, Math.ceil(variant.fps * GIFT_PLAYBACK_RATE));
  const variantFor = (animation: GiftAnimation, inCall: boolean) => chooseGiftVariant(animation, device(), { inCall, downgrade, supported });
  const syncPreload = () => preloader.pause(!foreground || !connected || callActive || !!active, active?.variant.sha256);

  /** The size a call plays. Background preloading stops during calls, so a
   * member's first gifts are often not on disk yet: use a size that already is,
   * or join one that is downloading, else fetch the smallest size, which
   * arrives about twice as fast on the call's shared connection. Never larger
   * than the device/session choice, so downgrades still hold. */
  function callVariant(animation: GiftAnimation) {
    const preferred = variantFor(animation, true);
    if (!preferred || cachedGiftAsset(preferred.sha256, preferred.bytes)) return preferred;
    const usable = animation.variants.filter(item => item.bytes <= preferred.bytes && supported(item));
    const downloading = [selected?.variant.sha256, preloader.activeHash()];
    return usable.find(item => cachedGiftAsset(item.sha256, item.bytes))
      ?? usable.find(item => downloading.includes(item.sha256))
      ?? usable.reduce((smallest, item) => item.bytes < smallest.bytes ? item : smallest, preferred);
  }

  function cancelSelected(keepHash?: string) {
    const previous = selected;
    selected = null;
    if (!previous) return;
    const hash = previous.variant.sha256;
    // Native cancellation is hash-wide. A shared catalog transfer or current
    // play still owns this download even when selection moves elsewhere.
    if (hash !== keepHash && hash !== active?.variant.sha256 && hash !== preloader.activeHash()) cancelGiftAsset(hash);
  }

  function preloadSelected(variant: GiftAnimationVariant | undefined) {
    if (!foreground || !connected || !variant) { cancelSelected(); return; }
    if (selected?.variant.sha256 === variant.sha256) return;
    cancelSelected(variant.sha256);
    if (active?.variant.sha256 === variant.sha256 || cachedGiftAsset(variant.sha256, variant.bytes)) return;
    const job = { variant };
    selected = job;
    void ensureGiftAsset(variant.url, variant.sha256, variant.bytes).catch(() => undefined).finally(() => {
      if (selected === job) selected = null;
    });
  }
  function lowerQuality() {
    if (downgrade >= 2) return;
    downgrade++;
    schedulePreload();
  }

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
    syncPreload();
  }

  function fail(play: Active, code: GiftPlaybackErrorCode, report = true) {
    if (active !== play) return;
    end(play);
    play.record.error = code;
    if (report) reportDiagnostic({ category: "media", severity: "warning", code: diagnosticCode(code), action: "gift.play" });
    if (["decoder-error", "decoder-stalled", "gl-error", "no-frames"].includes(code)) lowerQuality();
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
    // Repeated bridge delivery, layout or late callbacks must not restart a
    // gift that is already loading/playing or has finished in this document.
    if (seenPlays.has(data.playId)) return;
    seenPlays.add(data.playId);
    if (seenPlays.size > 500) seenPlays.delete(seenPlays.values().next().value!);
    if (active) end(active);
    const reply = (code: GiftPlaybackErrorCode) => post({ type: "gift.playback", data: { playId: data.playId, type: "error", code, started: false } });
    const animation = animations.get(data.mediaUrl);
    if (!animation) { cancelSelected(); reply("no-animation"); return; }
    const variant = data.context === "call" ? callVariant(animation) : variantFor(animation, false);
    if (!variant) {
      cancelSelected();
      record({ quality: "none", bytes: 0, cached: false, error: "unsupported" });
      reply("unsupported");
      return;
    }
    if (!foreground) { cancelSelected(); reply("busy"); return; }
    // The committed gift takes priority over speculative picker selections.
    // Keep a matching in-flight file: ensureGiftAsset will join that request.
    cancelSelected(variant.sha256);
    const path = cachedGiftAsset(variant.sha256, variant.bytes);
    const current: Active = {
      playId: data.playId, animation, variant, layout: { rect: data.rect, viewport: data.viewport, hidden: data.hidden },
      receivedAt: Date.now(), cached: !!path, path: null, started: false, timer: null,
      record: record({ quality: variant.quality, bytes: variant.bytes, cached: !!path }),
    };
    active = current;
    syncPreload();
    if (path) { present(current, path); return; }
    current.timer = setTimeout(() => fail(current, "download-timeout", false), data.context === "call" ? GIFT_CALL_DOWNLOAD_WAIT_MS : GIFT_DOWNLOAD_WAIT_MS);
    ensureGiftAsset(variant.url, variant.sha256, variant.bytes).then(
      file => { if (active === current && !current.path) present(current, file); },
      () => fail(current, "download-failed"),
    );
  }

  function viewEvent(event: GiftViewEvent) {
    const current = active;
    if (!current || event.playId !== current.playId) return;
    if (event.type === "started") {
      if (current.started) return;
      current.started = true;
      clearTimer(current);
      // Older installed modules do not report the speed and still play at 1x.
      const playbackRate = typeof event.playbackRate === "number" && Number.isFinite(event.playbackRate) && event.playbackRate >= 1 && event.playbackRate <= 2 ? event.playbackRate : 1;
      const durationMs = Math.ceil(current.variant.durationMs / playbackRate);
      // The native player ends on the decoder's last frame; this only covers a stall.
      current.timer = setTimeout(() => fail(current, "decoder-stalled"), durationMs + 5000);
      const firstFrameMs = Date.now() - current.receivedAt;
      Object.assign(current.record, { firstFrameMs, decoder: event.decoder, playbackRate });
      post({ type: "gift.playback", data: { playId: current.playId, type: "started", quality: current.variant.quality, firstFrameMs, durationMs } });
    } else if (event.type === "ended") {
      end(current);
      Object.assign(current.record, { frames: event.frames, dropped: event.dropped, playedMs: event.playedMs, maxLateMs: event.maxLateMs });
      if (event.frames > 0 && event.dropped / (event.frames + event.dropped) > DROP_DOWNGRADE_RATIO) {
        lowerQuality();
        reportDiagnostic({ category: "media", severity: "warning", code: "GIFT_VAP_FRAMES_DROPPED", action: "gift.play" });
      }
      post({ type: "gift.playback", data: { playId: current.playId, type: "ended", frames: event.frames, dropped: event.dropped, playedMs: event.playedMs } });
    } else {
      // Surface teardown may outrun delivery of its posted first-frame event.
      // Once native displayed pixels, an error must finish, never replay a fallback.
      if (event.started) current.started = true;
      fail(current, nativeCode(event.code));
    }
  }

  /** Prepare every gift's call size first, then its sharper chat size if different. */
  function schedulePreload() {
    const variants: GiftAnimationVariant[] = [];
    for (const inCall of [true, false]) {
      for (const animation of animations.values()) {
        const variant = variantFor(animation, inCall);
        if (variant) variants.push(variant);
      }
    }
    preloader.catalog(variants);
    syncPreload();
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
          // During a call, warm exactly the size a committed call gift will play.
          const variant = animation && (callActive ? callVariant(animation) : variantFor(animation, true));
          preloadSelected(variant || undefined);
          break;
        }
      }
    },
    viewEvent,
    /** The app's own catalog: the only source of playable VAP files. */
    catalog(catalog: Catalog) {
      if (closed) return;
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
    /** Catalog downloads yield to calls, app switching and authentication changes. */
    event(message: { type: string; data?: unknown }) {
      if (closed) return;
      const data = message.data as { callId?: string; connected?: boolean } | undefined;
      const callId = typeof data?.callId === "string" ? data.callId : "pending";
      if (["call.connected", "verify.connected", "call.created"].includes(message.type)) calls.add(callId);
      else if (["call.ended", "verify.ended", "call.failed", "verify.error"].includes(message.type)) calls.delete(callId);
      else if (message.type === "app.background") { foreground = false; cancelSelected(); if (active) end(active); }
      else if (message.type === "app.foreground") { foreground = true; preloader.resume(); }
      else if (message.type === "connection.status" && typeof data?.connected === "boolean") {
        const recovered = !connected && data.connected;
        connected = data.connected;
        if (!connected) cancelSelected();
        if (recovered) preloader.resume();
      }
      else if (["session.none", "session.expired", "session.restoring"].includes(message.type)) {
        cancelSelected();
        animations.clear(); calls.clear();
        preloader.catalog([]);
        if (active) end(active);
      }
      callActive = calls.size > 0;
      syncPreload();
    },
    /** Page reloads, backgrounding and sign-out stop the current animation. */
    stop() { cancelSelected(); if (active) end(active); },
    close() { closed = true; cancelSelected(); preloader.close(); if (active) end(active); },
    /** Recent plays (quality, timing, drops) for diagnostics screens and tests. */
    history: () => history.map(entry => ({ ...entry })),
    preloadStatus: preloader.status,
  };
}

export type GiftPlayback = ReturnType<typeof createGiftPlayback>;
