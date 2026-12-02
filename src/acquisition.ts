/** First-party acquisition evidence, independent of authentication and device
 * permissions. This measures first observed app instances, not unique people or
 * proven new installs. The server owns attribution and registration counts. */
export type AcquisitionContext = { appInstanceId: string; touchToken?: string; method?: "app_link" };
type FirstOpen = AcquisitionContext & { platform: "android"; appVersion?: string };
type StoredInstance = { version: 1; appInstanceId: string; firstObservedAt: string; appVersion?: string; touchToken?: string; touchCapturedAt?: number };
type Delivery = "accepted" | "retry" | "unsupported";
type Dependencies = {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  uuid(): string | undefined;
  appVersion(): string | undefined;
  send(value: FirstOpen, signal: AbortSignal): Promise<Delivery>;
  now?(): number;
};
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TOKEN_LIFETIME = 30 * 86400_000;
const RETRY_DELAYS = [5000, 30000, 120000, 600000];
const MAX_ATTEMPTS = RETRY_DELAYS.length + 1;
let contextProvider: (() => AcquisitionContext | undefined) | undefined;

/** Synchronous and optional: sign-in never waits for analytics or storage. */
export function getAcquisitionContext(): AcquisitionContext | undefined {
  try { return contextProvider?.(); } catch { return undefined; }
}
export function installAcquisitionContext(provider: () => AcquisitionContext | undefined): () => void {
  contextProvider = provider;
  return () => { if (contextProvider === provider) contextProvider = undefined; };
}

/** Only the explicit website hand-off is accepted; no arbitrary URL/UTM data is
 * retained, and handling a campaign link never navigates away from a call. */
export function acquisitionToken(url: unknown): string | undefined {
  if (typeof url !== "string" || url.length > 256) return undefined;
  const match = /^binzolive:\/\/acquisition\?token=([A-Za-z0-9_-]{43})$/.exec(url);
  return match?.[1];
}

export function createAcquisitionTracker(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  let state: StoredInstance | undefined, revision = 0, deliveredRevision = -1;
  let active = false, closed = false, capable = false, attempts = 0, retryAt = 0;
  let mutations: Promise<unknown> = Promise.resolve(), sending: Promise<void> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined, request: AbortController | undefined;
  let pendingTouch: { token: string; capturedAt: number } | undefined;

  function serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = mutations.catch(() => {}).then(work);
    mutations = next;
    return next;
  }
  function savedInstance(raw: string | null): StoredInstance | undefined {
    if (!raw || raw.length > 2048) return undefined;
    try {
      const value = JSON.parse(raw);
      if (!value || value.version !== 1 || typeof value.appInstanceId !== "string" || !UUID.test(value.appInstanceId) ||
        typeof value.firstObservedAt !== "string" || !Number.isFinite(Date.parse(value.firstObservedAt))) return undefined;
      const result: StoredInstance = { version: 1, appInstanceId: value.appInstanceId.toLowerCase(), firstObservedAt: value.firstObservedAt };
      if (typeof value.appVersion === "string" && value.appVersion.length > 0 && value.appVersion.length <= 100) result.appVersion = value.appVersion;
      if (typeof value.touchToken === "string" && TOKEN.test(value.touchToken) && Number.isFinite(value.touchCapturedAt) &&
        value.touchCapturedAt <= now() && now() - value.touchCapturedAt < TOKEN_LIFETIME) {
        result.touchToken = value.touchToken; result.touchCapturedAt = value.touchCapturedAt;
      }
      return result;
    } catch { return undefined; }
  }
  async function load() {
    if (state || closed) return;
    const raw = await deps.read();
    if (closed) return;
    let value = savedInstance(raw);
    if (!value) {
      const id = deps.uuid();
      if (!id || !UUID.test(id)) throw new Error("Acquisition storage is unavailable");
      const version = deps.appVersion();
      value = { version: 1, appInstanceId: id.toLowerCase(), firstObservedAt: new Date(now()).toISOString(),
        ...(version && version.length <= 100 ? { appVersion: version } : {}) };
    }
    // Never transmit an unpersisted UUID. A failed write must not count another
    // instance on every startup. Sanitizing also retires expired local tokens.
    if (JSON.stringify(value) !== raw) await deps.write(JSON.stringify(value));
    if (!closed) { state = value; revision++; }
  }
  async function syncState() {
    await load();
    while (!closed && state && pendingTouch) {
      const pending = pendingTouch;
      if (state.touchToken !== pending.token) {
        const next = { ...state, touchToken: pending.token, touchCapturedAt: pending.capturedAt };
        await deps.write(JSON.stringify(next));
        if (closed) return;
        state = next; revision++;
      }
      if (pendingTouch === pending) pendingTouch = undefined;
    }
  }
  function context(): AcquisitionContext | undefined {
    if (closed || !capable || !state) return undefined;
    const token = state.touchToken && state.touchCapturedAt !== undefined && now() - state.touchCapturedAt < TOKEN_LIFETIME
      ? state.touchToken : undefined;
    return { appInstanceId: state.appInstanceId, ...(token ? { touchToken: token, method: "app_link" as const } : {}) };
  }
  function clearRetry() { if (retryTimer !== undefined) clearTimeout(retryTimer); retryTimer = undefined; }
  function schedule() {
    clearRetry();
    if (closed || !active || attempts >= MAX_ATTEMPTS || deliveredRevision === revision && !pendingTouch) return;
    retryTimer = setTimeout(() => { retryTimer = undefined; void flush(); }, Math.max(0, retryAt - now()));
  }
  async function transmit(payload: FirstOpen, controller: AbortController): Promise<Delivery> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let stop: () => void = () => {};
    try {
      return await Promise.race([
        deps.send(payload, controller.signal),
        new Promise<Delivery>(resolve => {
          stop = () => resolve("retry");
          controller.signal.addEventListener("abort", stop, { once: true });
          timeout = setTimeout(() => controller.abort(), 8000);
          if (controller.signal.aborted) stop();
        }),
      ]);
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
      controller.signal.removeEventListener("abort", stop);
    }
  }
  function flush(): Promise<void> {
    if (sending) return sending;
    if (closed || !active || attempts >= MAX_ATTEMPTS || deliveredRevision === revision && !pendingTouch) return Promise.resolve();
    if (retryAt > now()) { schedule(); return Promise.resolve(); }
    clearRetry();
    const task = (async () => {
      attempts++;
      try {
        await serialize(syncState);
        if (closed || !active || !state) return;
        const payloadRevision = revision, value = state;
        const token = value.touchToken && value.touchCapturedAt !== undefined && now() - value.touchCapturedAt < TOKEN_LIFETIME ? value.touchToken : undefined;
        const payload: FirstOpen = { appInstanceId: value.appInstanceId, platform: "android",
          ...(value.appVersion ? { appVersion: value.appVersion } : {}), ...(token ? { touchToken: token, method: "app_link" } : {}) };
        const controller = new AbortController(); request = controller;
        const result = await transmit(payload, controller);
        if (closed) return;
        if (controller.signal.aborted) {
          if (active) retryAt = now() + RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)];
          return;
        }
        if (result === "accepted") {
          // Capability is deliberately process-local: never add fields to an
          // older strict OTP endpoint based only on a past app session's receipt.
          capable = true; deliveredRevision = payloadRevision; attempts = 0; retryAt = 0;
        } else if (result === "unsupported") {
          capable = false; attempts = MAX_ATTEMPTS; retryAt = now() + 60000;
        } else retryAt = now() + RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)];
      } catch {
        retryAt = now() + RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)];
      } finally { request = undefined; }
    })();
    sending = task;
    void task.finally(() => { if (sending === task) sending = undefined; schedule(); });
    return task;
  }
  async function capture(url: unknown): Promise<boolean> {
    const token = acquisitionToken(url);
    if (!token || closed) return false;
    pendingTouch = { token, capturedAt: now() };
    try {
      await serialize(syncState);
      if (!closed) void flush();
      return !closed;
    } catch { if (!closed) void flush(); return false; }
  }
  function setActive(value: boolean) {
    if (closed) return;
    const resumed = value && !active;
    active = value;
    if (!active) { clearRetry(); request?.abort(); }
    else {
      if (resumed) attempts = 0;
      void flush();
    }
  }
  function close() { closed = true; capable = false; clearRetry(); request?.abort(); }
  return { capture, context, flush, setActive, close };
}
