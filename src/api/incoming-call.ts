import { genderOf, idOf, record } from "./adapters";

/** Both push-open and missed-event recovery use the same authenticated shape. */
export function incomingCallFrom(raw: unknown, expectedId?: string) {
  if (!raw || typeof raw !== "object") return null;
  const call = record(raw), from = record(call.from), id = call.callId;
  const expiry = typeof call.expiresAt === "string" ? Date.parse(call.expiresAt) : NaN;
  if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id) || (expectedId !== undefined && id !== expectedId) ||
    typeof call.recipientId !== "string" || !/^[a-f\d]{24}$/i.test(call.recipientId) || !/^[a-f\d]{24}$/i.test(idOf(from)) ||
    idOf(from) === call.recipientId || typeof from.name !== "string" || !from.name.trim() || from.name.length > 100 ||
    typeof call.voice !== "boolean" || typeof call.fromHost !== "boolean" ||
    !Number.isFinite(expiry) || expiry <= Date.now() || expiry > Date.now() + 3 * 60000 ||
    ![call.rate, call.entryFee, call.feeHoldSeconds].every(value => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 1_000_000)) return null;
  return { callId: id, recipientId: call.recipientId, expiresAt: call.expiresAt as string,
    from: { id: idOf(from), name: from.name,
      avatarUrl: typeof from.avatarUrl === "string" && from.avatarUrl.length <= 2048 && /^https:\/\/[^\s<>"'\\]+$/.test(from.avatarUrl) ? from.avatarUrl : "",
      city: typeof from.city === "string" ? from.city : "", gender: genderOf(from.gender).gender },
    voice: call.voice, fromHost: call.fromHost, rate: call.rate as number, entryFee: call.entryFee as number, feeHoldSeconds: call.feeHoldSeconds as number };
}
