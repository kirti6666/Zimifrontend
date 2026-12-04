export type PeerPresence = { id: string; online: boolean };

/** Watch only people on screen. A failed read is uncertainty, never Offline.
 * Session/document ownership and watch revisions retire late responses. */
export function createPeerPresence(options: {
  snapshot: () => { key: string; available: boolean };
  read: (ids: string[]) => Promise<PeerPresence[]>;
  deliver: (data: { ids: string[]; items: PeerPresence[] }) => void;
}) {
  let ids: string[] = [], revision = 0, failures = 0, closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flight: object | undefined;
  let pending = false;
  let owner = "", available = false;
  const clear = () => { clearTimeout(timer); timer = undefined; };
  const sync = (immediate = false) => {
    const snapshot = options.snapshot();
    if (owner !== snapshot.key || available !== snapshot.available) {
      owner = snapshot.key; available = snapshot.available; revision++; failures = 0;
    }
    if (closed || !ids.length || !snapshot.available) { clear(); return; }
    if (flight) { pending ||= immediate; return; }
    if (immediate) { clear(); void check(); }
    else if (!timer) timer = setTimeout(() => { timer = undefined; sync(true); }, Math.min(30000, 5000 * 2 ** Math.min(failures, 3)));
  };
  const check = async () => {
    const snapshot = options.snapshot(), request = {}, version = revision, wanted = [...ids];
    flight = request; pending = false;
    const current = () => !closed && flight === request && revision === version &&
      options.snapshot().available && options.snapshot().key === snapshot.key;
    try {
      const result = await options.read(wanted);
      if (!current()) return;
      failures = 0;
      options.deliver({ ids: wanted, items: result.filter(item => wanted.includes(item.id)) });
    } catch { if (current()) failures++; }
    finally {
      if (flight === request) { flight = undefined; const immediate = pending; pending = false; sync(immediate); }
    }
  };
  return {
    watch(next: string[]) {
      const wanted = [...new Set(next.filter(id => /^[a-f\d]{24}$/i.test(id)).map(id => id.toLowerCase()))].slice(0, 50).sort();
      if (wanted.join() === ids.join()) return;
      ids = wanted; revision++; failures = 0; sync(true);
    },
    sync,
    reset() { clear(); ids = []; revision++; failures = 0; pending = false; },
    close() { closed = true; clear(); ids = []; revision++; pending = false; },
  };
}
