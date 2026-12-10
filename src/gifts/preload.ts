import { cachedGiftAsset, cancelGiftAsset, ensureGiftAsset, giftCacheStats, setGiftCacheLimit } from "../../modules/binzo-gift-player";
import type { GiftAnimationVariant } from "./protocol";

const MB = 1024 * 1024;
export const GIFT_PRELOAD_IDLE_MS = 100;
export const GIFT_PRELOAD_RETRY_MS = 30_000;
const MAX_CACHE_BYTES = 1024 * MB;
const RESERVE_BYTES = 20 * MB;

/** Download the catalog to disk, not decoded frames to RAM. One background
 * transfer leaves the native cache's other slot available for a selected gift.
 * Mobile data is allowed; calling and application visibility take priority. */
export function createGiftPreloader() {
  let catalog = new Map<string, GiftAnimationVariant>();
  let queue: GiftAnimationVariant[] = [];
  const failures = new Map<string, number>();
  let flight: { variant: GiftAnimationVariant; cancelled: boolean } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let paused = false;
  let closed = false;
  let deferred = 0;

  function clearTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }
  function schedule(delay = GIFT_PRELOAD_IDLE_MS) {
    if (closed || paused || flight || timer || !queue.length) return;
    timer = setTimeout(() => { timer = null; next(); }, delay);
  }
  function scheduleNext() {
    if (!queue.length) {
      // Native already retries each request three times. One later round
      // recovers a brief offline launch without hammering a broken asset.
      queue = [...catalog.values()].filter(item => failures.get(item.sha256) === 1);
      schedule(GIFT_PRELOAD_RETRY_MS);
    } else schedule();
  }
  function next() {
    if (closed || paused || flight) return;
    let variant: GiftAnimationVariant | undefined;
    while ((variant = queue.shift())) {
      if (!catalog.has(variant.sha256)) continue;
      if (cachedGiftAsset(variant.sha256, variant.bytes)) { failures.delete(variant.sha256); continue; }
      const job = { variant, cancelled: false };
      flight = job;
      void ensureGiftAsset(variant.url, variant.sha256, variant.bytes).then(() => {
        failures.delete(job.variant.sha256);
      }, () => {
        if (!job.cancelled && catalog.has(job.variant.sha256)) {
          failures.set(job.variant.sha256, (failures.get(job.variant.sha256) ?? 0) + 1);
        }
      }).finally(() => {
        if (flight !== job) return;
        flight = null;
        if (job.cancelled && catalog.has(job.variant.sha256) && !queue.some(item => item.sha256 === job.variant.sha256)) queue.unshift(job.variant);
        scheduleNext();
      });
      return;
    }
    scheduleNext();
  }
  function cancel(keepHash?: string) {
    clearTimer();
    if (flight && !flight.cancelled && flight.variant.sha256 !== keepHash) {
      flight.cancelled = true;
      cancelGiftAsset(flight.variant.sha256);
    }
  }

  return {
    /** Caller orders call variants first, then optional sharper chat variants. */
    catalog(variants: GiftAnimationVariant[]) {
      if (closed) return;
      clearTimer();
      const unique = new Map(variants.map(item => [item.sha256, item]));
      const bytes = [...unique.values()].reduce((sum, item) => sum + item.bytes, 0);
      setGiftCacheLimit(Math.min(MAX_CACHE_BYTES, Math.max(200 * MB, bytes + RESERVE_BYTES)));
      const limit = giftCacheStats()?.limitBytes ?? 200 * MB;
      // Never rotate an oversized catalog through the LRU forever. Leave room
      // for a received gift's variant and expose how many did not fit.
      const budget = Math.max(0, limit - Math.min(RESERVE_BYTES, limit * 0.1));
      let used = 0;
      deferred = 0;
      catalog = new Map();
      for (const [hash, item] of unique) {
        if (used + item.bytes > budget) { deferred++; continue; }
        used += item.bytes;
        catalog.set(hash, item);
      }
      for (const hash of failures.keys()) if (!catalog.has(hash)) failures.delete(hash);
      queue = [...catalog.values()].filter(item => item.sha256 !== flight?.variant.sha256 && (failures.get(item.sha256) ?? 0) < 2);
      if (flight && !catalog.has(flight.variant.sha256)) cancel();
      schedule();
    },
    pause(value: boolean, keepHash?: string) {
      if (closed) return;
      paused = value;
      if (paused) cancel(keepHash);
      else schedule();
    },
    /** A new foreground/network opportunity retries failed entries once again. */
    resume() {
      if (closed) return;
      clearTimer();
      failures.clear();
      queue = [...catalog.values()].filter(item => item.sha256 !== flight?.variant.sha256);
      schedule();
    },
    close() { closed = true; queue = []; catalog.clear(); cancel(); },
    /** The live catalog-owned transfer; another consumer must not cancel it. */
    activeHash: () => flight && !flight.cancelled ? flight.variant.sha256 : null,
    status: () => ({ total: catalog.size, pending: queue.length, downloading: !!flight, failed: failures.size, deferred }),
  };
}
