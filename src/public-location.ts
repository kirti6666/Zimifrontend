import type { PublicLocation } from "./api/types";

export type LocationRead = { status: "found"; location: PublicLocation } | { status: "denied" | "unavailable" };
export type LocationResult = { userId: string; requested: boolean } &
  ({ status: "updated" } & PublicLocation | { status: "denied" | "unavailable" });
export interface LocationScope { userId: string; session: number; document: number; eligible: boolean }
interface Options {
  scope(): LocationScope | null;
  read(userId: string, requested: boolean, current: () => boolean): Promise<LocationRead>;
  save(location: PublicLocation): Promise<PublicLocation>;
  publish(result: LocationResult): void;
  now?: () => number;
}
const REFRESH_MS = 30 * 60 * 1000;
const RETRY_MS = 60 * 1000;

/** One foreground lookup at a time. Coordinates never enter this controller. */
export function createPublicLocation(options: Options) {
  const now = options.now ?? Date.now;
  let closed = false, generation = 0, nextAt = 0, owner = "";
  let flight: { key: string; requested: boolean; promise: Promise<void> } | undefined;
  function sync(requested = false): Promise<void> {
    const scope = options.scope();
    if (closed || !scope) return Promise.resolve();
    const key = `${scope.userId}:${scope.session}:${scope.document}`;
    if (!scope.eligible) {
      if (requested) options.publish({ userId: scope.userId, requested, status: "unavailable" });
      return Promise.resolve();
    }
    if (flight?.key === key) { flight.requested ||= requested; return flight.promise; }
    if (owner !== key) { owner = key; nextAt = 0; generation++; }
    if (!requested && now() < nextAt) return Promise.resolve();
    const revision = generation;
    const belongs = () => {
      const current = options.scope();
      return !closed && revision === generation && !!current && current.userId === scope.userId &&
        current.session === scope.session && current.document === scope.document;
    };
    const current = () => belongs() && options.scope()?.eligible === true;
    const request = { key, requested, promise: Promise.resolve() };
    flight = request;
    request.promise = (async () => {
      let result: LocationResult = { userId: scope.userId, requested, status: "unavailable" };
      try {
        let read = await options.read(scope.userId, requested, current);
        // A user tap may join a silent automatic permission check. Honor that
        // explicit retry instead of returning its earlier no-prompt denial.
        if (current() && read.status !== "found" && !requested && request.requested)
          read = await options.read(scope.userId, true, current);
        if (!current()) return;
        if (read.status !== "found") {
          nextAt = now() + (read.status === "denied" ? REFRESH_MS : RETRY_MS);
          result = { userId: scope.userId, requested, status: read.status };
        } else {
          const saved = await options.save({ city: read.location.city, country: read.location.country });
          if (!belongs()) return;
          nextAt = now() + REFRESH_MS;
          result = { userId: scope.userId, requested, status: "updated", city: saved.city, country: saved.country };
        }
      } catch { if (belongs()) nextAt = now() + RETRY_MS; }
      finally {
        if (flight === request) flight = undefined;
        if (belongs() && (request.requested || result.status === "updated"))
          options.publish({ ...result, requested: request.requested });
      }
    })();
    return request.promise;
  }
  return { sync, reset() { generation++; owner = ""; nextAt = 0; flight = undefined; },
    close() { closed = true; generation++; flight = undefined; } };
}
