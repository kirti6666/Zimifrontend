import type { api } from "./api/endpoints";

type Incoming = Awaited<ReturnType<typeof api.incomingCalls>>[number];
type Snapshot = { key: string; available: boolean };

/** Incoming socket events have no replay guarantee. Read current rings while
 * foregrounded, including calls waiting behind another caller. FCM owns wakeup
 * while backgrounded; polling never keeps the phone awake. */
export function createIncomingCallRecovery(options: {
  snapshot: () => Snapshot;
  read: () => Promise<Incoming[]>;
  verified?: (call: Incoming) => void;
  deliver: (call: Incoming) => void;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flight: { key: string } | undefined;
  let closed = false, key = "", failures = 0;
  const delivered = new Map<string, number>();
  const clear = () => { clearTimeout(timer); timer = undefined; };
  const align = (snapshot: Snapshot) => {
    if (key !== snapshot.key) { clear(); flight = undefined; delivered.clear(); failures = 0; key = snapshot.key; }
  };
  const observe = (callId: string, expiresAt?: string) => {
    const snapshot = options.snapshot(); align(snapshot);
    if (!snapshot.available) return;
    delivered.set(callId, expiresAt ? Date.parse(expiresAt) : Date.now() + 180000);
    if (delivered.size > 128) delivered.delete(delivered.keys().next().value!);
  };
  const sync = (immediate = false) => {
    const snapshot = options.snapshot(); align(snapshot);
    if (closed || !snapshot.available) { clear(); flight = undefined; return; }
    if (flight) return;
    if (immediate) { clear(); void check(snapshot); }
    else if (!timer) timer = setTimeout(() => { timer = undefined; sync(true); }, Math.min(30000, 5000 * 2 ** Math.min(failures, 3)));
  };
  const check = async (snapshot: Snapshot) => {
    const request = { key: snapshot.key }; flight = request;
    const current = () => !closed && flight === request && options.snapshot().available && options.snapshot().key === snapshot.key;
    try {
      const calls = await options.read();
      if (!current()) return;
      failures = 0;
      for (const [id, expiry] of delivered) if (expiry <= Date.now()) delivered.delete(id);
      for (const call of calls) {
        if (!current()) return;
        if (Date.parse(call.expiresAt) <= Date.now()) continue;
        // Repeated authenticated evidence can repair a failed ringtone lookup
        // without replaying the incoming screen or its Answer action.
        options.verified?.(call);
        if (delivered.has(call.callId)) continue;
        // The bridge observes successful emission; a call skipped while local
        // authority is unsettled remains eligible for the next check.
        options.deliver(call);
      }
    } catch { if (current()) failures++; /* Network uncertainty is never a decline. */ }
    finally { if (flight === request) { flight = undefined; sync(); } }
  };
  return { sync, observe,
    reset() { clear(); flight = undefined; delivered.clear(); failures = 0; },
    close() { closed = true; clear(); flight = undefined; delivered.clear(); },
  };
}
