import { NativeModules, Platform } from "react-native";

type VerifiedRing = { callId: string; recipientId: string; expiresAt: string };
type RingMessage = { type: string; data?: Record<string, unknown> };
type RingNative = { startIncomingRinging(id: string, recipientId: string, remainingMs: number): void; stopIncomingRinging(id: string | null): void };
const native = Platform?.OS === "android" ? NativeModules?.BinzoNotifications as RingNative | undefined : undefined;
const available = typeof native?.startIncomingRinging === "function" && typeof native?.stopIncomingRinging === "function";
const validId = (value: unknown): value is string => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
const overlayOwner = Symbol("incoming-overlay");
const nativeOwners = new Map<symbol, VerifiedRing>();

function playOwned(owner: symbol, call: VerifiedRing): void {
  const remaining = Date.parse(call.expiresAt) - Date.now();
  if (!available || !validId(call.callId) || !validId(call.recipientId) || !Number.isFinite(remaining) || remaining <= 0 || remaining > 180000) return;
  nativeOwners.delete(owner); nativeOwners.set(owner, call);
  native!.startIncomingRinging(call.callId, call.recipientId, remaining);
}
function releaseOwned(owner: symbol): void {
  const previous = nativeOwners.get(owner);
  nativeOwners.delete(owner);
  if (!previous || !available) return;
  const next = [...nativeOwners.values()].reverse().find(call => Date.parse(call.expiresAt) > Date.now());
  if (next) native!.startIncomingRinging(next.callId, next.recipientId, Date.parse(next.expiresAt) - Date.now());
  else native!.stopIncomingRinging(previous.callId);
}

/** Only verified incoming-call snapshots may reach the foreground native tone. */
export function startVerifiedIncomingRinging(call: VerifiedRing): void {
  playOwned(overlayOwner, call);
}
export function releaseVerifiedIncomingRinging(): void { releaseOwned(overlayOwner); }
export function stopIncomingRinging(callId?: string): void {
  for (const [owner, call] of nativeOwners) if (callId === undefined || call.callId === callId) nativeOwners.delete(owner);
  if (available && (callId === undefined || validId(callId))) native!.stopIncomingRinging(callId ?? null);
}

/** Observe authenticated bridge events, independently of host/member UI routes.
 * Late verification, old documents and failed answer attempts cannot revive an
 * ended call. Native code owns foreground/ringer/channel and push-audio handoff. */
export function createCallRinging(options: {
  owner(): string | undefined; key(): string;
  verify(id: string): Promise<VerifiedRing | null>;
  available?: boolean; play?(call: VerifiedRing): void; stop?(id?: string): void;
}) {
  const ringOwner = Symbol("bridge-ringing");
  const enabled = options.available ?? available, play = options.play ?? ((call: VerifiedRing) => playOwned(ringOwner, call));
  const stop = options.stop ?? (() => releaseOwned(ringOwner)), pause = options.stop ?? stopIncomingRinging;
  let current: { id: string; paused: boolean; verified?: VerifiedRing } | null = null;
  let revision = 0, foreground = true, owner: string | undefined;
  let authority = options.key(), authorityOwner = options.owner();
  let checking: { id: string; revision: number } | undefined;
  const trusted = new Map<string, { call: VerifiedRing; key: string; at: number }>();
  const retired = new Set<string>();
  let expiry: ReturnType<typeof setTimeout> | undefined;
  function stopCurrent(terminal = false) { revision++; clearTimeout(expiry); expiry = undefined; const id = current?.id; current = null; if (id) (terminal ? pause : stop)(id); }
  function reset(terminal = false) { stopCurrent(terminal); trusted.clear(); retired.clear(); authority = options.key(); authorityOwner = options.owner(); }
  function align() { if (authority !== options.key() || authorityOwner !== options.owner()) reset(true); }
  function retire(id: string) {
    trusted.delete(id); retired.add(id);
    if (retired.size > 128) retired.delete(retired.values().next().value!);
  }
  function valid(call: VerifiedRing | null | undefined, id: string, recipient = options.owner()): call is VerifiedRing {
    const remaining = call && typeof call.expiresAt === "string" ? Date.parse(call.expiresAt) - Date.now() : NaN;
    return !!call && validId(call.callId) && validId(call.recipientId) && call.callId === id && call.recipientId === recipient &&
      Number.isFinite(remaining) && remaining > 0 && remaining <= 180000;
  }
  function apply(verified: VerifiedRing) {
    if (!current || current.id !== verified.callId) return;
    current.paused = false; current.verified = verified;
    clearTimeout(expiry);
    expiry = setTimeout(() => { if (current?.id === verified.callId) { retire(verified.callId); stopCurrent(); } }, Date.parse(verified.expiresAt) - Date.now());
    if (foreground) play(verified);
  }
  /** Native callers only: an authenticated /calls/incoming response has already
   * verified ownership and ring state. Web messages never enter this cache. */
  function rememberVerified(call: VerifiedRing) {
    align();
    if (!enabled || !valid(call, call?.callId) || retired.has(call.callId)) return;
    trusted.delete(call.callId); trusted.set(call.callId, { call, key: authority, at: Date.now() });
    if (trusted.size > 128) trusted.delete(trusted.keys().next().value!);
    // A previous socket lookup may have failed or still be in flight. Fresh
    // server evidence repairs that ring without another network dependency.
    if (current?.id === call.callId && !current.paused && !current.verified) { revision++; apply(call); }
  }
  function select(id: string) {
    align();
    if (!enabled || retired.has(id) || current?.id === id && (current.paused || current.verified)) return;
    if (current?.id !== id) { if (current) stop(current.id); current = { id, paused: false }; }
    const cached = trusted.get(id);
    if (cached && cached.key === options.key() && Date.now() - cached.at <= 5000 && valid(cached.call, id)) {
      revision++; apply(cached.call);
    } else { trusted.delete(id); void check(id); }
  }
  async function check(id: string) {
    if (!enabled || !current || current.id !== id) return;
    if (checking?.id === id && checking.revision === revision) return;
    const version = ++revision, key = options.key(), recipient = options.owner();
    if (!recipient) return reset();
    const request = { id, revision: version }; checking = request;
    try {
      const verified = await options.verify(id);
      if (version !== revision || options.key() !== key || options.owner() !== recipient || current?.id !== id) return;
      if (!valid(verified, id, recipient)) { retire(id); return stopCurrent(true); }
      apply(verified);
    } catch { /* Keep a failed verification silent; a fresh incoming event can retry. */ }
    finally { if (checking === request) checking = undefined; }
  }
  function observe(message: RingMessage) {
    if (!enabled) return;
    align();
    if (["session.none", "session.expired", "session.restoring"].includes(message.type)) return reset(true);
    if (message.type === "session") {
      const next = (message.data?.user as { id?: string } | undefined)?.id;
      if (owner !== next) reset(true); owner = next; return;
    }
    const id = message.data?.callId;
    if (["call.ended", "call.connected"].includes(message.type) && validId(id)) retire(id);
    if (message.type === "call.nativeAction" && message.data?.action === "answer" && id === current?.id) {
      revision++; clearTimeout(expiry); current!.paused = true; pause(current!.id); return;
    }
    if (message.type === "call.incoming" && validId(id)) {
      // A burst can contain several waiting calls. Keep the tone owned by the
      // displayed call until the UI explicitly presents its next queue entry.
      if (current && current.id !== id) return;
      select(id); return;
    }
    if (!current) return;
    if (message.type === "call.failed" && id === current.id && current.paused) { void check(current.id); return; }
    if (["call.connected", "call.created", "verify.connected"].includes(message.type) ||
      ["call.ended", "verify.ended"].includes(message.type) && id === current.id) return stopCurrent(true);
  }
  function handle(message: RingMessage) {
    if (!enabled) return;
    align();
    if (message.type === "auth.logout" || message.type === "account.deactivate") { pause(); return reset(); }
    const id = message.data?.callId;
    if (message.type === "call.ringing" && validId(id)) { select(id); return; }
    if (["call.decline", "call.end"].includes(message.type) && validId(id)) retire(id);
    if (!current) return;
    if (id === current.id || message.type === "call.end" && id === undefined) {
      if (["call.accept", "call.decline", "call.end", "verify.accept", "verify.end"].includes(message.type)) {
        revision++; clearTimeout(expiry); current.paused = true; pause(current.id);
        if (!["call.accept", "verify.accept"].includes(message.type)) current = null;
      }
    }
  }
  return { observe, handle, rememberVerified, reset,
    foreground(active: boolean) { align(); foreground = active; if (!active) { revision++; trusted.clear(); nativeOwners.clear(); } if (active && current && !current.paused) void check(current.id); },
  };
}
