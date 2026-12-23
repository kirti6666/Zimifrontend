import { io } from "socket.io-client";
import { SOCKET_URL } from "../config";
import { getToken, onTokenChanged } from "../session";
import { api } from "./endpoints";
import { callerFrom, callPrice, callTargetsFrom, chatGiftFrom, coinCount, genderOf, giftArtworkFrom, giftDurationFrom, idOf, messageFrom, notificationsFrom, record, streamChatFrom, string, verificationOf } from "./adapters";
import type { RtcPayload } from "./types";
import { ApiError } from "./client";
import { getAppUpdateAuth, notifyAppUpdate } from "../app-update-events";

export interface ServerEvent { type: string; data?: Record<string, unknown> }
type ReliableEvent = "webrtc:signal" | "gift:sent" | "gift:received";
type ReliableEnvelope = { deliveryId: string; event: ReliableEvent; data: unknown };
const RELIABLE_DELIVERY_LIMIT = 2048;
const RELIABLE_DELIVERY_TTL_MS = 10000;
const SIGNAL_RETRY_WINDOW_MS = 3000;
const SIGNAL_ACK_TIMEOUT_MS = 750;
const SIGNAL_RETRY_DELAY_MS = 50;
const reliableEvent = (value: unknown): value is ReliableEvent => value === "webrtc:signal" || value === "gift:sent" || value === "gift:received";
const signalRequestId = () => {
  const value = globalThis.expo?.uuidv4?.();
  if (typeof value !== "string" || !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value))
    throw new ApiError("Secure signaling is unavailable. Reconnect and try again.", 503);
  return value.toLowerCase();
};
const pause = (delay: number) => new Promise<void>(resolve => setTimeout(resolve, delay));
/** What an ended call cost, and whether it ended because the caller's coins ran out. */
const callCharge = (call: Record<string, unknown>) => ({
  ...(coinCount(call.coinsPerMinute) && typeof call.coinsCharged === "number" && Number.isSafeInteger(call.coinsCharged) && call.coinsCharged >= 0 ? { coins: call.coinsCharged } : {}),
  ...(call.endReason === "out_of_coins" || call.endReason === "switch" || call.endReason === "host_unavailable" ? { reason: call.endReason } : {}),
});
/** The staff side of a verification call, as the call's media peer. */
export const VERIFY_PEER = "zimi-team";
export type RealtimeConnection = (() => void) & { setActive?: (active: boolean) => void; send?: (event: "webrtc:signal" | "stream:signal" | "stream:ready", data: RtcPayload & { callId?: string; streamId?: string; to?: string }) => Promise<void> };

// Socket.IO authentication lives in its handshake, never in a URL or the WebView.
export function connectRealtime(_initialToken: string, onEvent: (event: ServerEvent) => void, initialUserId?: string, initiallyActive = true): RealtimeConnection {
  if (!SOCKET_URL) return () => {};
  let closed = false, recovering = false, userId = initialUserId, lastRecovery = 0;
  let appActive = initiallyActive;
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  const socket = io(SOCKET_URL, {
    autoConnect: false, forceNew: true, transports: ["websocket", "polling"], tryAllTransports: true,
    reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 30000, timeout: 15000,
    auth: callback => {
      void getToken().then(token => { if (!closed && token) callback({ token, ...getAppUpdateAuth(), reliableEvents: 1 }); else socket.disconnect(); }).catch(() => socket.disconnect());
    },
  });
  const reliableDeliveries = new Map<string, number>();
  const emit = (type: string, data: Record<string, unknown>) => { if (!closed) onEvent({ type, data }); };
  const refreshWallet = () => emit("wallet.refresh", {});
  const recover = async () => {
    if (closed || recovering) return;
    if (Date.now() - lastRecovery < 30000) {
      if (!recoveryTimer) recoveryTimer = setTimeout(() => { recoveryTimer = undefined; void recover(); }, 30000 - (Date.now() - lastRecovery));
      return;
    }
    lastRecovery = Date.now();
    recovering = true;
    try {
      const account = await api.me(); // A revoked/expired session follows the same refresh policy as HTTP.
      if (closed) return;
      userId = account.user.id;
      socket.connect();
    } catch { emit("realtime.status", { connected: false, message: "Live updates are unavailable. Check your connection." }); }
    finally { recovering = false; }
  };
  socket.on("connect", () => {
    if (closed) return;
    socket.emit("app:activity", { active: appActive });
    emit("realtime.status", { connected: true });
  });
  socket.on("disconnect", reason => {
    emit("realtime.status", { connected: false });
    // The backend closes sockets when access tokens expire. Normal transport failures
    // are retried by the Socket.IO manager; server disconnects need fresh auth.
    if (reason === "io server disconnect") void recover();
  });
  socket.on("app:release-updated", () => notifyAppUpdate(true));
  socket.on("connect_error", error => {
    if (error?.data?.code === "APP_UPDATE_REQUIRED" || error?.data?.code === "APP_VERSION_REQUIRED") {
      notifyAppUpdate(true); socket.disconnect(); return;
    }
    emit("realtime.status", { connected: false, message: "Reconnecting to live updates…" });
    if (!socket.active) void recover();
  });
  socket.on("call:updated", payload => {
    try {
      const call = record(payload), callId = idOf(call);
      if (!callId || !userId) return;
      if (call.status === "ringing" && (idOf(call.callerId) === userId || idOf(call.calleeId) === userId) && call.waitingForTopup === true && typeof call.topupHoldUntil === "string" && Number.isFinite(Date.parse(call.topupHoldUntil)))
        emit("call.topup.waiting", { callId, until: call.topupHoldUntil });
      if (call.status === "ringing" && idOf(call.calleeId) === userId) emit("call.incoming", { callId, from: callerFrom(call), ...(typeof call.expiresAt === "string" && Number.isFinite(Date.parse(call.expiresAt)) ? { expiresAt: call.expiresAt } : {}), kind: call.kind, voice: call.kind === "audio", ...(call.hostInitiated === true ? { fromHost: true } : {}), ...callPrice(call) });
      else if (call.status === "accepted") emit("call.connected", { callId, initiator: idOf(call.callerId) === userId, peerId: idOf(call.callerId) === userId ? idOf(call.calleeId) : idOf(call.callerId), voice: call.kind === "audio", ...callPrice(call) });
      else if (["ended", "missed", "declined"].includes(string(call.status))) emit("call.ended", { callId, ...callCharge(call) });
    } catch { /* Ignore malformed events instead of corrupting screen state. */ }
  });
  socket.on("chat:message", payload => {
    try {
      const message = record(payload), from = idOf(message.senderId), to = idOf(message.recipientId);
      if (!from || !to || !userId || (from !== userId && to !== userId) || typeof message.text !== "string") return;
      const normalized = messageFrom(message, userId);
        // A message may arrive before this host exists in the current inbox/home
        // page. The server supplies display metadata, never presence or access.
        const senderName = string(message.senderName).trim();
        const name = senderName.length <= 100 && !/[\u0000-\u001f\u007f]/.test(senderName) ? senderName : "";
        const avatarUrl = typeof message.senderAvatarUrl === "string" && message.senderAvatarUrl.length <= 2048 ? giftArtworkFrom(message.senderAvatarUrl) : "";
        if (from !== userId) emit("chat.message", { from, name, ...(avatarUrl ? { avatarUrl } : {}), text: message.text.slice(0, 4000), id: idOf(message), createdAt: string(message.createdAt),
        ...(normalized.sequence !== undefined ? { sequence: normalized.sequence } : {}), ...(normalized.clientId ? { clientId: normalized.clientId } : {}),
        ...(normalized.orderAfterSequence !== undefined ? { orderAfterSequence: normalized.orderAfterSequence } : {}),
        kind: normalized.kind, ...(normalized.imageUrl ? { imageUrl: normalized.imageUrl } : {}),
        ...(normalized.gift ? { gift: normalized.gift } : {}),
        ...(normalized.kind === "gift" && idOf(message.giftCallId) ? { giftCallId: idOf(message.giftCallId) } : {}),
        ...(normalized.audioUrl ? { audioUrl: normalized.audioUrl, durationMs: normalized.durationMs } : {}), automated: message.automated === true,
        ...(normalized.reply ? { reply: normalized.reply } : {}),
        ...(idOf(message.callId) ? { callId: idOf(message.callId), inCall: true } : message.inCall === true ? { inCall: true } : {}),
      });
      // An own message sent during a call belongs to the call feed, not the chat thread.
      else if (normalized.id && !idOf(message.callId) && message.inCall !== true) emit("chat.updated", { with: to, message: normalized });
      // Sender echoes also update the list, including messages sent on another device.
      emit("chats.updated", {});
    } catch { /* Ignore malformed events. */ }
  });
  // An edit or a delete for everyone, from either person.
  socket.on("chat:message-updated", payload => {
    try {
      const message = record(payload), from = idOf(message.senderId), to = idOf(message.recipientId);
      if (!userId || !idOf(message) || (from !== userId && to !== userId)) return;
      emit("chat.updated", { with: from === userId ? to : from, message: messageFrom(message, userId) });
      emit("chats.updated", {});
    } catch { /* Ignore malformed events. */ }
  });
  // A message this account deleted for itself on another device.
  socket.on("chat:message-hidden", payload => {
    try { const id = idOf(record(payload)); if (id) { emit("chat.removed", { id }); emit("chats.updated", {}); } } catch { /* Ignore malformed events. */ }
  });
  socket.on("chat:read", payload => {
    try {
      const receipt = record(payload);
      const withId = idOf(receipt.userId), conversationIds = receipt.conversationIds;
      const messageIds = receipt.messageIds;
      const ids = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.length <= 200 &&
        value.every(id => typeof id === "string" && id.length > 0 && id.length <= 128) && new Set(value).size === value.length;
      if (!withId || !ids(conversationIds) || typeof receipt.readAt !== "string" || !Number.isFinite(Date.parse(receipt.readAt)) ||
        (messageIds !== undefined && !ids(messageIds))) return;
      emit("chat.read", { with: withId, conversationIds: [...conversationIds], readAt: receipt.readAt,
        ...(messageIds !== undefined ? { messageIds: [...messageIds] } : {}) });
      emit("chats.updated", {});
    } catch { /* Ignore malformed read receipts. */ }
  });
  socket.on("chat:typing", payload => {
    try {
      const presence = record(payload), from = idOf(presence.userId);
      if (!from || typeof presence.typing !== "boolean" || from === userId) return;
      if (!presence.typing) { emit("chat.typing", { from, typing: false }); return; }
      if (typeof presence.expiresAt !== "string") return;
      const expires = Date.parse(presence.expiresAt), now = Date.now();
      // Typing is intentionally short-lived; reject stale or accidentally durable presence.
      if (!Number.isFinite(expires) || expires <= now || expires > now + 15000) return;
      emit("chat.typing", { from, typing: true, expiresAt: presence.expiresAt });
    } catch { /* Ignore malformed typing presence. */ }
  });
  const receiveGift = (payload: unknown) => {
    try {
      const gift = record(payload);
      const durationMs = giftDurationFrom(gift.durationMs);
      if (idOf(gift.recipientId) !== userId) return;
      if (typeof gift.coins !== "number" || !Number.isSafeInteger(gift.coins) || gift.coins < 0) return;
      if (gift.scope === "call" && !idOf(gift.callId)) return;
      emit("gift.received", {
        gift: string(gift.giftName) || idOf(gift.giftId) || "Gift", coins: gift.coins, from: idOf(gift.senderId),
        id: idOf(gift), streamId: idOf(gift.streamId), giftId: idOf(gift.giftId), giftName: string(gift.giftName),
        ...(Number.isSafeInteger(gift.quantity) && Number(gift.quantity) >= 1 && Number(gift.quantity) <= 100 ? { quantity: Number(gift.quantity) } : {}),
        ...(idOf(gift.callId) ? { callId: idOf(gift.callId) } : {}),
        ...(["call", "stream", "chat"].includes(string(gift.scope)) ? { scope: string(gift.scope) } : {}),
        ...(string(gift.createdAt) ? { createdAt: string(gift.createdAt) } : {}), ...(string(gift.emittedAt) ? { emittedAt: string(gift.emittedAt) } : {}),
        senderName: string(gift.senderName), emoji: string(gift.emoji), mediaUrl: string(gift.mediaUrl), senderAvatarUrl: string(gift.senderAvatarUrl),
        ...(giftArtworkFrom(gift.coverUrl) ? { coverUrl: giftArtworkFrom(gift.coverUrl) } : {}),
        ...(durationMs !== undefined ? { durationMs } : {}),
        ...(gift.diamondScale === 1000000 && Number.isSafeInteger(gift.diamondUnits) && Number(gift.diamondUnits) >= 0 ? { diamondUnits: Number(gift.diamondUnits), diamondScale: 1000000 } : {}),
        senderGender: genderOf(gift.senderGender).gender,
      });
      if (gift.coins > 0) refreshWallet();
    } catch { /* Ignore malformed events. */ }
  };
  socket.on("gift:received", receiveGift);
  const receiveSentGift = (payload: unknown) => {
    try {
      const gift = record(payload), transferId = idOf(gift), recipientId = idOf(gift.recipientId);
      if (!userId || idOf(gift.senderId) !== userId || !recipientId || !transferId ||
        typeof gift.idempotencyKey !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(gift.idempotencyKey)) return;
      if (gift.scope === "call" && !idOf(gift.callId)) return;
      const snapshot = chatGiftFrom({ ...gift, name: gift.giftName, transferId });
      if (!snapshot) return;
      const rawMessage = gift.message && typeof gift.message === "object" && !Array.isArray(gift.message) ? record(gift.message) : {}, message = messageFrom(rawMessage, userId);
      emit("gift.sent", {
        id: transferId, to: recipientId, gift: snapshot.giftId, idempotencyKey: gift.idempotencyKey, coins: snapshot.coins,
        ...(idOf(gift.streamId) ? { streamId: idOf(gift.streamId) } : {}),
        ...(idOf(gift.callId) ? { callId: idOf(gift.callId) } : {}),
        ...(["call", "stream", "chat"].includes(string(gift.scope)) ? { scope: string(gift.scope) } : {}),
        ...(string(gift.createdAt) ? { createdAt: string(gift.createdAt) } : {}), ...(string(gift.emittedAt) ? { emittedAt: string(gift.emittedAt) } : {}),
        giftDetails: { ...snapshot, id: snapshot.giftId },
        ...(message.id && message.kind === "gift" && message.gift?.transferId === transferId && idOf(rawMessage.recipientId) === recipientId ? { message } : gift.message === null ? { message: null } : {}),
      });
      if (snapshot.coins > 0) refreshWallet();
    } catch { /* A malformed socket is never a financial confirmation. */ }
  };
  socket.on("gift:sent", receiveSentGift);
  socket.on("call:targets", payload => {
    try { const targets = callTargetsFrom(payload); if (targets) emit("call.targets", { ...targets }); } catch { /* Ignore malformed targets. */ }
  });
  socket.on("host:reviewed", payload => {
    try { const hostStatus = string(record(payload).status); emit("verification.status", { status: verificationOf(hostStatus), hostStatus }); } catch { /* Ignore malformed events. */ }
  });
  const receiveRtcSignal = (payload: unknown) => {
    try { const signal = record(payload); if (idOf(signal.callId) && idOf(signal.from)) emit("rtc.signal", signal); } catch { /* Invalid peer payload. */ }
  };
  socket.on("webrtc:signal", receiveRtcSignal);
  socket.on("realtime:delivery", (payload: unknown, acknowledge?: (receipt: { deliveryId: string }) => void) => {
    try {
      const envelope = record(payload) as Partial<ReliableEnvelope>;
      if (typeof envelope.deliveryId !== "string" || !/^[A-Za-z0-9:_-]{1,128}$/.test(envelope.deliveryId) ||
        !reliableEvent(envelope.event) || !envelope.data || typeof envelope.data !== "object" || Array.isArray(envelope.data) ||
        typeof acknowledge !== "function") return;
      const now = Date.now();
      for (const [key, expiresAt] of reliableDeliveries) {
        if (expiresAt > now && reliableDeliveries.size < RELIABLE_DELIVERY_LIMIT) break;
        reliableDeliveries.delete(key);
      }
      const key = `${envelope.event}:${envelope.deliveryId}`;
      if (!reliableDeliveries.has(key)) {
        reliableDeliveries.set(key, now + RELIABLE_DELIVERY_TTL_MS);
        if (envelope.event === "webrtc:signal") receiveRtcSignal(envelope.data);
        else if (envelope.event === "gift:sent") receiveSentGift(envelope.data);
        else receiveGift(envelope.data);
      }
      acknowledge({ deliveryId: envelope.deliveryId });
    } catch { /* Malformed reliable envelopes are dropped and never acknowledged. */ }
  });
  socket.on("verification:call", payload => {
    try { const call = record(payload), callId = idOf(call); if (callId && typeof call.status === "string") emit("verify.updated", { callId, status: call.status }); } catch { /* Ignore malformed events. */ }
  });
  socket.on("verification:signal", payload => {
    try { const signal = record(payload); if (idOf(signal.callId)) emit("rtc.signal", { ...signal, from: VERIFY_PEER }); } catch { /* Invalid staff payload. */ }
  });
  socket.on("stream:signal", payload => {
    try { const signal = record(payload); if (idOf(signal.streamId) && idOf(signal.from)) emit("stream.signal", signal); } catch { /* Invalid peer payload. */ }
  });
  for (const [serverName, appName] of [["stream:peer", "stream.peer"], ["stream:peer-left", "stream.peerLeft"], ["stream:viewers", "stream.viewers"], ["stream:gift", "stream.gift"]]) {
    socket.on(serverName, payload => { try { const data = record(payload); if (idOf(data.streamId)) emit(appName, data); } catch { /* Invalid room payload. */ } });
  }
  socket.on("stream:ended", payload => { try { const data = record(payload), streamId = idOf(data.streamId) || idOf(data); if (streamId) emit("stream.ended", { streamId }); } catch { /* Invalid room payload. */ } });
  socket.on("stream:message", payload => { try { emit("stream.message", { ...streamChatFrom(payload) }); } catch { /* Invalid room message. */ } });
  for (const [serverName, appName] of [["stream:requests", "stream.requests.changed"], ["stream:request-updated", "stream.request.updated"], ["stream:private-call", "stream.privateCall"], ["stream:reaction", "stream.reaction"]]) {
    socket.on(serverName, payload => { try { const data = record(payload); if (idOf(data.streamId)) emit(appName, data); } catch { /* Invalid room payload. */ } });
  }
  socket.on("wallet:updated", refreshWallet);
  socket.on("home:updated", () => emit("home.updated", {}));
  // The inbox and badge read their authenticated counts; socket content is only an
  // invalidation. Only the server's explicit Team Chat marker refreshes that channel.
  socket.on("notification:new", payload => {
    let official = false, chatMessage = false;
    try {
      const notice = record(payload);
      official = notice.targetType === "official" || notice.officialChat === true;
      chatMessage = notice.category === "messages" || notice.event === "message.new";
      // A live social preview is separate from the inbox invalidation. Never
      // replay history or fetch a feed just to construct an overlay.
      const liveEvents: Record<string, string> = { follows: "profile.followed", likes: "post.liked", comments: "post.commented", gifts: "gift.received" };
      const created = Date.parse(string(notice.createdAt)), age = Date.now() - created;
      const recipient = idOf(notice.recipientId) || idOf(notice.userId);
      if (appActive && userId && recipient === userId && /^[a-f\d]{24}$/i.test(recipient) &&
        liveEvents[string(notice.category)] === notice.event && !official && notice.targetType !== "call" &&
        /^[a-f\d]{24}$/i.test(idOf(notice)) && typeof notice.title === "string" && notice.title.length > 0 && notice.title.length <= 300 &&
        typeof notice.body === "string" && notice.body.length <= 2000 && Number.isFinite(created) && age >= -30000 && age <= 120000 &&
        (notice.expiresAt === undefined || Date.parse(string(notice.expiresAt)) > Date.now())) {
        const item = notificationsFrom({ items: [notice] }, userId).items[0];
        if (item?.audience === "personal" && item.actorId && item.actorId !== userId && item.targetType !== "inbox")
          emit("notification.received", { ...item, ...( /^[a-f\d]{24}$/i.test(idOf(notice.sourceId)) ? { sourceId: idOf(notice.sourceId) } : {}) });
      }
    } catch { /* The generic inbox still refreshes. */ }
    if (chatMessage) { emit("chats.updated", {}); return; }
    emit("notifications.changed", {});
    if (official) emit("official.changed", {});
    emit("chats.updated", {});emit("home.updated", {});
  });
  // Generic notification reads do not describe which Team Chat row changed. Its own
  // read endpoint updates the current thread after the authenticated response.
  socket.on("notifications:read", () => { emit("notifications.changed", {}); emit("chats.updated", {}); });
  socket.on("account:updated", () => emit("account.updated", {}));
  // Owner identity is fetched over the authenticated API, never trusted from a socket payload.
  socket.on("profile:updated", () => emit("profile.updated", {}));
  // Socket payloads only invalidate; entitlement and tokens come from GET /themes.
  for (const event of ["themes:updated", "appearance:updated", "premium:updated"]) socket.on(event, () => {
    // Premium also removes ads, so it refreshes which ads this member may see.
    if (event === "premium:updated") emit("ads.updated", {});
    emit("themes.updated", {});
  });
  socket.on("ads:updated", () => emit("ads.updated", {}));
  socket.on("support:updated", payload => {
    try { const ticketId = record(payload).ticketId;if (typeof ticketId === "string" && /^[a-f\d]{24}$/i.test(ticketId)) emit("support.updated", { ticketId }); } catch { /* Only authenticated invalidation hints are accepted. */ }
  });
  const unsubscribe = onTokenChanged(() => {
    if (closed) return;
    socket.disconnect();
    void getToken().then(token => { if (!closed && token) socket.connect(); }).catch(() => {});
  });
  if (userId) socket.connect(); else void recover();
  const stop: RealtimeConnection = () => { closed = true; clearTimeout(recoveryTimer); unsubscribe(); socket.removeAllListeners(); socket.disconnect(); };
  stop.setActive = active => {
    if (closed) return;
    appActive = active;
    // Never queue a stale foreground event while the connection is offline.
    if (socket.connected) socket.emit("app:activity", { active: appActive });
  };
  stop.send = async (event, data) => {
    if (event !== "webrtc:signal") return new Promise<void>((resolve, reject) => {
      if (closed || !socket.connected) { reject(new ApiError("Live connection is unavailable. Reconnect and try again.", 503)); return; }
      socket.timeout(10000).emit(event, data, (error: Error | null, reply: { success?: boolean; message?: string } | undefined) => {
        if (error || reply?.success !== true) reject(new ApiError(reply?.message || "The media connection could not be established.", 503)); else resolve();
      });
    });
    // Keep the first validated packet immutable across retries. Reusing a
    // requestId with changed SDP/ICE would correctly fail the server's
    // idempotency hash instead of recovering the original logical send.
    const payload = {
      ...data,
      ...(data.description ? { description: { ...data.description } } : {}),
      ...(data.candidate ? { candidate: { ...data.candidate } } : {}),
      requestId: signalRequestId(),
    }, deadline = Date.now() + SIGNAL_RETRY_WINDOW_MS;
    for (;;) {
      while (!closed && !socket.connected && Date.now() < deadline)
        await pause(Math.min(SIGNAL_RETRY_DELAY_MS, Math.max(1, deadline - Date.now())));
      if (closed || !socket.connected || Date.now() >= deadline)
        throw new ApiError("Live connection is unavailable. Reconnect and try again.", 503);
      const attempt = await new Promise<{ error?: Error; reply?: { success?: boolean; message?: string } }>(resolve => {
        try {
          socket.timeout(Math.min(SIGNAL_ACK_TIMEOUT_MS, Math.max(1, deadline - Date.now()))).emit(event, payload,
            (error: Error | null, reply: { success?: boolean; message?: string } | undefined) => resolve(error ? { error } : { reply }));
        } catch (error) { resolve({ error: error instanceof Error ? error : new Error("Signal transport failed") }); }
      });
      // Any server acknowledgement is definitive. Only a transport timeout or
      // interruption retries the same logical packet/requestId.
      if (!attempt.error) {
        if (attempt.reply?.success === true) return;
        throw new ApiError(attempt.reply?.message || "The media connection could not be established.", 503);
      }
      if (Date.now() >= deadline)
        throw new ApiError("The media connection could not be established.", 503);
      await pause(Math.min(SIGNAL_RETRY_DELAY_MS, Math.max(1, deadline - Date.now())));
    }
  };
  return stop;
}
