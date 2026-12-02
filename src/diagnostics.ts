// Diagnostics contain codes and application actions only: never Error.message,
// stack traces, request bodies, query strings, tokens or conversation content.
export type Diagnostic = {
  category: "api" | "runtime" | "media";
  severity: "warning" | "error";
  code: string;
  action?: string;
  screen?: string;
  statusCode?: number;
};
export type DiagnosticEvent = Diagnostic & { eventId: string; occurredAt: string; appVersion?: string; platform?: string };
let sink: ((event: Diagnostic) => void) | undefined;
const seenErrors = new WeakSet<object>();
export function diagnosticFrom(value: unknown): Diagnostic | undefined {
  if (!value || typeof value !== "object") return;
  const data = value as Record<string, unknown>;
  if (!["api", "runtime", "media"].includes(String(data.category)) || !["warning", "error"].includes(String(data.severity))) return;
  const code = typeof data.code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(data.code) ? data.code : undefined;
  if (!code) return;
  return { category: data.category as Diagnostic["category"], severity: data.severity as Diagnostic["severity"], code,
    ...(typeof data.action === "string" && /^[a-z][a-z0-9_.-]{0,99}$/.test(data.action) ? { action: data.action } : {}),
    ...(typeof data.screen === "string" && /^[a-z][a-z-]{0,39}$/.test(data.screen) ? { screen: data.screen } : {}),
    ...(Number.isInteger(data.statusCode) && Number(data.statusCode) >= 100 && Number(data.statusCode) <= 599 ? { statusCode: Number(data.statusCode) } : {}) };
}
export function installDiagnosticSink(next: (event: Diagnostic) => void) {
  sink = next;
  return () => { if (sink === next) sink = undefined; };
}
export function reportDiagnostic(input: Diagnostic) {
  try { const event = diagnosticFrom(input); if (event) sink?.(event); } catch { /* Diagnostics cannot break the app. */ }
}
export function retireDiagnosticError(error: unknown) {
  if (error && typeof error === "object") seenErrors.add(error);
}
export function reportDiagnosticError(error: unknown, action: string) {
  if (!sink || !error || typeof error !== "object" || seenErrors.has(error)) return;
  const data = error as { status?: unknown; code?: unknown };
  const status = typeof data.status === "number" ? data.status : undefined;
  const code = typeof data.code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(data.code) ? data.code : undefined;
  // Validation, account policy and normal authentication failures are not bugs.
  if (status !== undefined && status > 0 && status < 500 && code !== "INVALID_RESPONSE") return;
  seenErrors.add(error);
  reportDiagnostic({ category: status === undefined ? "runtime" : "api", severity: status === 0 ? "warning" : "error",
    code: code ?? (status === undefined ? "UNEXPECTED_APP_ERROR" : "API_FAILURE"), action,
    ...(status === undefined || status < 100 ? {} : { statusCode: status }) });
}
// Only known static route segments survive; account IDs/search values do not.
const routeWords = new Set("auth otp request verify refresh logout users hosts me profile settings home catalog themes wallet transactions calls missed notifications read unread read-all chats messages media posts comments likes support tickets official gifts payments checkout presence safety privacy ads facebetter rtc config agency agencies payouts withdrawals statistics rewards referrals devices push app".split(" "));
export function diagnosticApiAction(method: string, path: string) {
  return [method.toLowerCase(), ...path.split("?")[0].split("/").filter(Boolean).slice(0, 6).map(part => routeWords.has(part) ? part : "item")].join(".").slice(0, 100);
}

type ReporterDeps = {
  owner: () => number | null;
  active: () => boolean;
  send: (event: DiagnosticEvent, owner: number, signal: AbortSignal) => Promise<"accepted" | "discard" | "retry">;
  identity: () => { appVersion?: string; platform?: string };
  uuid: () => string | undefined;
  now?: () => number;
};
/** A small, session-owned, memory-only queue. Offline failures retry on resume;
 *  sign-out discards them instead of attributing them to the next account. */
export function createDiagnosticsReporter(deps: ReporterDeps) {
  const now = deps.now ?? Date.now;
  let owner = deps.owner(), closed = false, running = false, failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined, abort: AbortController | undefined;
  const queue: DiagnosticEvent[] = [], fingerprints = new Map<string, number>();
  let windowStart = now(), accepted = 0;
  function resetOwner() {
    const current = deps.owner();
    if (current === owner) return;
    owner = current; queue.length = 0; fingerprints.clear(); failures = 0; accepted = 0; windowStart = now(); abort?.abort();
  }
  function schedule(delay = 0) {
    if (closed || timer || !queue.length || !deps.active()) return;
    timer = setTimeout(() => { timer = undefined; void flush(); }, delay);
  }
  async function flush() {
    resetOwner();
    if (closed || running || owner === null || !deps.active()) return;
    running = true;
    const captured = owner;
    let retry = false;
    try {
      while (!closed && owner === captured && deps.owner() === captured && deps.active() && queue.length) {
        const event = queue[0];
        if (now() - Date.parse(event.occurredAt) > 30 * 60_000) { queue.shift(); continue; }
        abort = new AbortController();
        // A diagnostic upload must never hold the application or queue forever.
        let deadline: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<"retry">(resolve => { deadline = setTimeout(() => { abort?.abort(); resolve("retry"); }, 8000); });
        let outcome: "accepted" | "discard" | "retry";
        try { outcome = await Promise.race([deps.send(event, captured, abort.signal), timeout]); }
        catch { outcome = "retry"; }
        finally { clearTimeout(deadline); }
        if (closed || deps.owner() !== captured) { resetOwner(); break; }
        if (outcome === "retry") { failures++; retry = true; break; }
        if (queue[0] === event) queue.shift();
        failures = 0;
      }
    } finally { running = false; abort = undefined; schedule(retry ? Math.min(60_000, 15_000 * 2 ** Math.min(failures - 1, 2)) : 0); }
  }
  return {
    capture(input: Diagnostic) {
      resetOwner();
      if (closed || owner === null) return;
      const event = diagnosticFrom(input), time = now();
      if (!event) return;
      if (time - windowStart >= 60_000) { windowStart = time; accepted = 0; }
      for (const [key, at] of fingerprints) if (time - at >= 60_000) fingerprints.delete(key);
      const fingerprint = JSON.stringify(event);
      if (fingerprints.has(fingerprint) || accepted >= 20 || queue.length >= 40) return;
      const id = deps.uuid();
      if (!id || !/^[A-Za-z0-9_-]{8,100}$/.test(id)) return;
      const identity = deps.identity();
      queue.push({ ...event, eventId: id, occurredAt: new Date(time).toISOString(),
        ...(/^\d{1,5}\.\d{1,5}\.\d{1,5}(?:[-+][A-Za-z0-9.-]{1,20})?$/.test(identity.appVersion ?? "") && (identity.appVersion?.length ?? 0) <= 40 ? { appVersion: identity.appVersion } : {}),
        ...(["android", "ios", "web"].includes(identity.platform ?? "") ? { platform: identity.platform } : {}) });
      fingerprints.set(fingerprint, time); accepted++; schedule();
    },
    resume() { resetOwner(); if (timer) { clearTimeout(timer); timer = undefined; } schedule(); },
    close() { closed = true; clearTimeout(timer); abort?.abort(); queue.length = 0; fingerprints.clear(); },
    flush,
  };
}
