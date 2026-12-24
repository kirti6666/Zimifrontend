import { ApiError } from "./client";
import { compareChatMessages } from "./chat-order";
import { notificationPreferencesFrom } from "../notification-preferences";
import { notificationTargetFrom } from "../notification-target";
import type { ChatGift, PublicLocation } from "./types";
import { officialChatSummaryFrom } from "./official";
import { purchaseIntentsFrom } from "./payment-intents";
import { giftAnimationFrom } from "../gifts/protocol";
export { officialChatFrom, officialChatSummaryFrom } from "./official";
import type { Account, AdCreative, AdFeed, AdPlacement, AppTheme, BlockedUsers, Gender, CallRecord, Catalog, ChatsData, HomeData, HomeStream, Host, Message, Mission, MissedCall, NotificationsData, NotificationReadResult, PaymentRoutes, Payout, Payouts, PrivacySettings, ProfileSettings, PublicProfile, PublicPosts, ProfileMvpSupporter, ProfileMvps, Purchase, StreamChat, ThemeCatalog, Transaction, Leaderboard, LeaderboardPeriod, ReferralSummary, UserPost, Verification, Wallet, PostComment, PostComments, RechargePrompt, CallTargets } from "./types";

export type RecordValue = Record<string, unknown>;
export function record(value: unknown): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApiError("The server returned an unexpected response. Try again.", 502, "INVALID_RESPONSE");
  return value as RecordValue;
}
export const string = (value: unknown): string => typeof value === "string" ? value : "";
const publicPlace = (value: unknown): string => {
  const place = typeof value === "string" ? value.trim() : "";
  return place.length <= 100 && !/[\u0000-\u001f\u007f]/.test(place) ? place : "";
};
const countryField = (value: RecordValue): { country?: string } => {
  if (!Object.hasOwn(value, "country")) return {};
  return { country: publicPlace(value.country) };
};
/** Location acknowledgements expose only the resolved public city and country. */
export function publicLocationFrom(value: unknown): PublicLocation {
  const location = record(value);
  for (const key of ["city", "country"] as const) {
    if (typeof location[key] !== "string" || !publicPlace(location[key]) || publicPlace(location[key]) !== location[key].trim())
      throw new ApiError("Your location could not be confirmed. Please try again.", 502, "INVALID_RESPONSE");
  }
  return { city: publicPlace(location.city), country: publicPlace(location.country) };
}
const stringList = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const finite = (value: unknown): number | undefined => typeof value === "number" && Number.isFinite(value) ? value : undefined;
export function idOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return string((value as RecordValue).id || (value as RecordValue)._id);
  return "";
}
export function items(value: unknown): unknown[] {
  const result = record(value).items;
  if (!Array.isArray(result)) throw new ApiError("The server returned an unexpected list. Try again.", 502);
  return result;
}
export function verificationOf(status: unknown): Verification {
  return status === "approved" ? "verified" : status === "pending" ? "pending" : status === "rejected" || status === "suspended" ? "rejected" : "none";
}
export const genderOf = (value: unknown): { gender?: Gender } =>
  value === "female" || value === "male" || value === "undisclosed" ? { gender: value } : {};
export function accountFrom(value: unknown): Account {
  const data = record(value), user = record(data.user), id = idOf(user);
  if (!id) throw new ApiError("Your account could not be loaded. Please try signing in again.", 502);
  const photos = Array.isArray(user.photos) ? user.photos.map(record).map(photo => ({ key: string(photo.key), url: string(photo.url) })).filter(photo => photo.key && photo.url) : [];
  return {
    user: {
      id, name: string(user.name), role: user.role === "host" && user.hostStatus === "approved" && user.isVerifiedHost === true ? "host" : "sender",
      ...(user.role === "user" || user.role === "host" || user.role === "admin" ? { serverRole: user.role } : {}),
      city: publicPlace(user.city), ...countryField(user), about: string(user.bio), email: string(user.email), avatarUrl: string(user.avatarUrl), avatarKey: string(user.avatarKey), coverUrl: string(user.coverUrl), coverKey: string(user.coverKey), creatorCardUrl: string(user.creatorCardUrl), creatorCardKey: string(user.creatorCardKey), photos,
      languages: stringList(user.languages), interests: stringList(user.interests), category: string(user.category), ...genderOf(user.gender), adultConfirmed: user.adultConfirmed === true,
      ...(user.onboardingPreference === "creator" || user.onboardingPreference === "member" ? { onboardingPreference: user.onboardingPreference } : {}),
      hostStatus: string(user.hostStatus),
      isVerifiedHost: user.isVerifiedHost === true,
      ...(typeof user.termsVersion === "string" && /^\d{4}-\d{2}-\d{2}$/.test(user.termsVersion) ? { termsVersion: user.termsVersion } : {}),
    },
    verification: verificationOf(user.hostStatus), requiresOnboarding: user.onboardingStatus === "pending" || data.requiresOnboarding === true,
  };
}
export function postFrom(value: unknown): UserPost {
  const post = record(value), id = idOf(post);
  if (!id || typeof post.mediaUrl !== "string" || !/^https:\/\/[^\s"'<>]+$/.test(post.mediaUrl) || (post.kind !== "photo" && post.kind !== "video")) throw new ApiError("Your post could not be loaded. Please try again.", 502);
  return { id, mediaUrl: post.mediaUrl, kind: post.kind, caption: string(post.caption), ...(typeof post.createdAt === "string" && Number.isFinite(Date.parse(post.createdAt)) ? { createdAt: post.createdAt } : {}),
    ...(typeof post.likes === "number" ? { likes: count(post.likes) } : {}), ...(typeof post.comments === "number" ? { comments: count(post.comments) } : {}),
    ...(typeof post.liked === "boolean" ? { liked: post.liked } : {}) };
}
/** A comment and its author, as the server populates it. */
export function commentFrom(value: unknown): PostComment {
  const comment = record(value), author = typeof comment.userId === "object" && comment.userId ? record(comment.userId) : {};
  const avatar = author.avatar && typeof author.avatar === "object" ? record(author.avatar) : {};
  const id = idOf(comment);
  if (!id || typeof comment.text !== "string") throw new ApiError("This comment could not be loaded. Try again.", 502);
  return { id, text: comment.text, ...(typeof comment.createdAt === "string" && Number.isFinite(Date.parse(comment.createdAt)) ? { createdAt: comment.createdAt } : {}),
    user: { id: idOf(comment.userId), name: string(author.name) || "BinzoLive user", avatarUrl: string(author.avatarUrl || avatar.url) } };
}
export function commentsFrom(value: unknown, postId: string): PostComments {
  const data = record(value);
  return { id: postId, comments: items(data).map(commentFrom), total: count(data.total), page: Math.max(1, count(data.page)), limit: Math.max(1, count(data.limit)) };
}
export function hostFrom(value: unknown): Host {
  const host = typeof value === "string" ? { _id: value } : record(value);
  const avatar = host.avatar && typeof host.avatar === "object" ? record(host.avatar) : {};
  return {
    id: idOf(host), name: string(host.name), city: publicPlace(host.city), ...countryField(host), category: string(host.category), avatarUrl: string(host.avatarUrl || avatar.url), coverUrl: string(host.coverUrl),
    ...(Object.hasOwn(host, "creatorCardUrl") ? { creatorCardUrl: string(host.creatorCardUrl) } : {}),
    languages: stringList(host.languages), ratePerMin: finite(host.callRateCoinsPerMinute ?? host.ratePerMin), entryFee: finite(host.callEntryFeeCoins ?? host.entryFee), followers: finite(host.followers),
    about: string(host.bio), verified: host.isVerifiedHost === true, ...genderOf(host.gender),
    ...(typeof host.role === "string" ? { role: host.role === "host" && host.hostStatus === "approved" && host.isVerifiedHost === true ? "host" as const : "sender" as const } : {}),
    ...(host.role === "user" || host.role === "host" || host.role === "admin" ? { serverRole: host.role } : {}),
    ...(typeof (host.isOnline ?? host.online) === "boolean" ? { online: (host.isOnline ?? host.online) as boolean } : {}), ...(typeof host.live === "boolean" ? { live: host.live } : {}),
    ...(typeof host.onlineForCalls === "boolean" ? { onlineForCalls: host.onlineForCalls } : {}),
    ...(typeof host.availableForCall === "boolean" ? { availableForCall: host.availableForCall } : {}),
    ...(host.stream && typeof host.stream === "object" ? { stream: streamFrom(host.stream, idOf(host)), live: true } : host.stream === null ? { stream: null, live: false } : {}),
    ...(typeof host.isFollowing === "boolean" ? { following: host.isFollowing } : {}),
    // Only feeds that know about videos send the field, so its absence never clears a known one.
    ...("previewVideoUrl" in host ? { previewVideoUrl: typeof host.previewVideoUrl === "string" && host.previewVideoUrl.startsWith("https://") ? host.previewVideoUrl : null } : {}),
  };
}

const count = (value: unknown) => Math.max(0, Math.floor(finite(value) ?? 0));
/** Live Online/Offline for watched profiles. A malformed row is dropped, never shown Offline. */
export function presenceFrom(value: unknown): { id: string; online: boolean }[] {
  const data = record(value);
  if (!Array.isArray(data.items)) throw new ApiError("Online status could not be loaded.", 502, "INVALID_RESPONSE");
  return data.items.slice(0, 50).flatMap(item => {
    const entry = item && typeof item === "object" ? item as RecordValue : {}, id = idOf(entry);
    return /^[a-f\d]{24}$/i.test(id) && typeof entry.isOnline === "boolean" ? [{ id, online: entry.isOnline }] : [];
  });
}
export function memberUsersFrom(value: unknown): import("./types").MemberUsers {
  const data = record(value);
  const invalid = () => new ApiError("Users could not be loaded. Please try again.", 502);
  if (!Array.isArray(data.items) || !Number.isSafeInteger(data.total) || Number(data.total) < 0 ||
    !Number.isSafeInteger(data.page) || Number(data.page) < 1 || Number(data.page) > 10000 ||
    !Number.isSafeInteger(data.limit) || Number(data.limit) < 1 || Number(data.limit) > 100 || data.items.length > Number(data.limit)) throw invalid();
  const seen = new Set<string>();
  const users = data.items.map(value => {
    const peer = record(value), id = idOf(peer);
    if (!/^[a-f\d]{24}$/i.test(id) || seen.has(id) || peer.role !== "user" || peer.isVerifiedHost === true ||
      (peer.name != null && (typeof peer.name !== "string" || peer.name.length > 120))) throw invalid();
    seen.add(id);
    return hostFrom({ ...peer, name: typeof peer.name === "string" && peer.name.trim() ? peer.name : "BinzoLive user", role: "user", isVerifiedHost: false, stream: null });
  });
  return { users, total: Number(data.total), page: Number(data.page), limit: Number(data.limit) };
}
export function profileDirectoryFrom(value: unknown): import("./types").ProfileDirectory {
  const data = record(value);
  const invalid = () => new ApiError("Profiles could not be loaded. Please try again.", 502);
  if (!Array.isArray(data.items) || !Number.isSafeInteger(data.total) || Number(data.total) < data.items.length ||
    !Number.isSafeInteger(data.page) || Number(data.page) < 1 || Number(data.page) > 10000 ||
    !Number.isSafeInteger(data.limit) || Number(data.limit) < 1 || Number(data.limit) > 100 || data.items.length > Number(data.limit) ||
    (data.filter !== "all" && data.filter !== "online")) throw invalid();
  const seen = new Set<string>();
  const profiles = data.items.map(value => {
    const peer = record(value), id = idOf(peer), host = peer.role === "host";
    if (!/^[a-f\d]{24}$/i.test(id) || seen.has(id) || (peer.role !== "user" && !host) ||
      host && (peer.hostStatus !== "approved" || peer.isVerifiedHost !== true) ||
      !host && peer.isVerifiedHost === true || typeof peer.isOnline !== "boolean" ||
      (peer.name != null && (typeof peer.name !== "string" || peer.name.length > 120))) throw invalid();
    seen.add(id);
    return hostFrom({ ...peer, name: typeof peer.name === "string" && peer.name.trim() ? peer.name : host ? "BinzoLive host" : "BinzoLive user", isVerifiedHost: host, stream: null });
  });
  return { profiles, total: Number(data.total), page: Number(data.page), limit: Number(data.limit), filter: data.filter };
}
export function activeHostsFrom(value: unknown): import("./types").ActiveHosts {
  const data = record(value);
  const invalid = () => new ApiError("Active hosts could not be loaded. Please try again.", 502);
  if (!Array.isArray(data.items) || !Number.isSafeInteger(data.total) || Number(data.total) < data.items.length ||
    !Number.isSafeInteger(data.page) || Number(data.page) < 1 || Number(data.page) > 1000 ||
    !Number.isSafeInteger(data.limit) || Number(data.limit) < 1 || Number(data.limit) > 100 || data.items.length > Number(data.limit)) throw invalid();
  const seen = new Set<string>();
  const hosts = data.items.map(value => {
    const peer = record(value), id = idOf(peer);
    if (!/^[a-f\d]{24}$/i.test(id) || seen.has(id) || peer.role !== "host" || peer.hostStatus !== "approved" ||
      peer.isVerifiedHost !== true || peer.isOnline !== true ||
      (peer.name != null && (typeof peer.name !== "string" || peer.name.length > 120))) throw invalid();
    seen.add(id);
    return hostFrom({ ...peer, name: typeof peer.name === "string" && peer.name.trim() ? peer.name : "BinzoLive host" });
  });
  return { hosts, total: Number(data.total), page: Number(data.page), limit: Number(data.limit) };
}
export function relationshipsFrom(value: unknown, kind: "followers" | "following") {
  const data = record(value);
  if (!Array.isArray(data.items) || !Number.isSafeInteger(data.total) || Number(data.total) < 0 ||
    !Number.isSafeInteger(data.page) || Number(data.page) < 1 || !Number.isSafeInteger(data.limit) || Number(data.limit) < 1)
    throw new ApiError("Your connections could not be loaded. Try again.", 502);
  const users = data.items.map(value => {
    const entry = record(value), peer = record(entry.user ?? entry[kind === "followers" ? "userId" : "followingId"]);
    if (!idOf(peer) || (peer.name != null && typeof peer.name !== "string")) throw new ApiError("Your connections could not be loaded. Try again.", 502);
    const name = typeof peer.name === "string" && peer.name.trim() ? peer.name : "BinzoLive user";
    // canFollow is the server's verdict for this viewer; an older server sends none, so no button.
    return { ...hostFrom({ ...peer, name }), canViewProfile: peer.canViewProfile === true,
      canFollow: peer.canFollow === true, followsYou: peer.followsYou === true };
  });
  return { users, total: Number(data.total), page: Number(data.page), limit: Number(data.limit) };
}

export function publicProfileFrom(value: unknown): PublicProfile {
  const profile = record(value);
  if (!idOf(profile) || typeof profile.name !== "string" ||
    [profile.followers, profile.following].some(value => typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) ||
    typeof profile.isFollowing !== "boolean") throw new ApiError("This profile could not be loaded. Try again.", 502);
  // This route exposes phone verification and authoritative Host approval separately.
  const verified = profile.role === "host" && profile.hostStatus === "approved" &&
    (typeof profile.isVerifiedHost === "boolean" ? profile.isVerifiedHost : profile.isPhoneVerified === true);
  const giftUnits = profile.lifetimeGiftDiamondUnits;
  return {
    ...hostFrom({ ...profile, isVerifiedHost: verified }),
    followingCount: profile.following as number,
    joined: string(profile.createdAt),
    interests: stringList(profile.interests),
    ...(typeof profile.level === "number" && Number.isSafeInteger(profile.level) && profile.level >= 0 ? { level: profile.level } : {}),
    ...(typeof profile.crown === "boolean" ? { crown: profile.crown } : {}),
    ...(verified && typeof giftUnits === "number" && Number.isSafeInteger(giftUnits) && giftUnits >= 0
      ? { lifetimeGiftDiamondUnits: giftUnits } : {}),
    ...flags(profile, ["followsYou"]),
  };
}
/** Copies the boolean fields the server sent; an absent field stays absent. */
const flags = <K extends string>(data: Record<string, unknown>, keys: K[]) =>
  Object.fromEntries(keys.filter(key => typeof data[key] === "boolean").map(key => [key, data[key]])) as Partial<Record<K, boolean>>;
export function publicPostsFrom(value: unknown): PublicPosts {
  const data = record(value);
  if ([data.total, data.page, data.limit].some(value => typeof value !== "number" || !Number.isSafeInteger(value)) ||
    Number(data.total) < 0 || Number(data.page) < 1 || Number(data.limit) < 1) throw new ApiError("These posts could not be loaded. Try again.", 502);
  return { posts: items(data).map(postFrom), total: data.total as number, page: data.page as number, limit: data.limit as number };
}
export function profileMvpsFrom(value: unknown): ProfileMvps {
  const data = record(value), targetId = idOf(data), invalid = () => new ApiError("Top supporters could not be loaded. Try again.", 502);
  if (!targetId || (data.period !== "week" && data.period !== "all") || !Array.isArray(data.supporters) || data.supporters.length > 20) throw invalid();
  const seen = new Set<string>();
  const supporters = data.supporters.map((value): ProfileMvpSupporter => {
    const supporter = record(value), id = idOf(supporter), avatarUrl = supporter.avatarUrl;
    const serverRole = supporter.serverRole === "user" || supporter.serverRole === "host" ? supporter.serverRole : undefined;
    if (!id || seen.has(id) || typeof supporter.name !== "string" || supporter.name.length > 120 ||
      !Number.isSafeInteger(supporter.coins) || Number(supporter.coins) <= 0 ||
      (avatarUrl !== null && (typeof avatarUrl !== "string" || avatarUrl.length > 2048 || !/^https:\/\/[^\s"'<>]+$/.test(avatarUrl))) ||
      (supporter.serverRole !== undefined && supporter.serverRole !== "user" && supporter.serverRole !== "host") ||
      (supporter.isVerifiedHost !== undefined && typeof supporter.isVerifiedHost !== "boolean")) throw invalid();
    seen.add(id);
    return {
      id, name: supporter.name, avatarUrl: avatarUrl as string | null, coins: supporter.coins as number,
      ...(serverRole ? { serverRole } : {}),
      ...(typeof supporter.isVerifiedHost === "boolean" ? { verified: supporter.isVerifiedHost } : {}),
    };
  });
  if (supporters.some((supporter, index) => index > 0 &&
    (supporter.coins > supporters[index - 1].coins || supporter.coins === supporters[index - 1].coins && supporter.id < supporters[index - 1].id))) throw invalid();
  return { id: targetId, period: data.period, supporters };
}
export function streamFrom(value: unknown, fallbackHost = ""): HomeStream {
  const stream = record(value), hostId = idOf(stream.hostId) || fallbackHost;
  return { id: idOf(stream), hostId, ...(stream.host && typeof stream.host === "object" ? { host: hostFrom(stream.host) } : stream.hostId && typeof stream.hostId === "object" ? { host: hostFrom(stream.hostId) } : {}),
    title: string(stream.title), category: string(stream.category), kind: stream.kind === "audio" ? "audio" : "video",
    viewers: count(stream.viewers), createdAt: string(stream.createdAt), status: string(stream.status) || "live" };
}
export function missionFrom(value: unknown): Mission {
  const mission = record(value);
  return { id: idOf(mission), title: string(mission.title), description: string(mission.description), metric: string(mission.metric),
    target: count(mission.target), progress: count(mission.progress), rewardCoins: count(mission.rewardCoins), claimed: mission.claimed === true, endsAt: string(mission.endsAt) };
}
export function homeFrom(value: unknown): HomeData {
  const data = record(value);
  return { hosts: items(data).map(hostFrom), stage: Array.isArray(data.stage) ? data.stage.map(hostFrom) : [],
    featured: data.featured ? hostFrom(data.featured) : null, total: count(data.total), page: count(data.page) || 1, limit: count(data.limit),
    categories: stringList(data.categories), broadcasterCount: count(data.broadcasterCount), availableCount: count(data.availableCount),
    speedMatchEnabled: data.speedMatchEnabled === true, bonus: data.bonus ? missionFrom(data.bonus) : null, unreadCount: count(data.unreadNotifications) };
}
export function notificationsFrom(value: unknown, expectedRecipientId?: string): NotificationsData {
  const data = record(value), source = items(data).map(record), list: NotificationsData["items"] = [];
  let hidden = 0, hiddenUnread = 0;
  const identity = (value: unknown) => {
    const result = idOf(value);
    return result && result.length <= 100 && /^[A-Za-z0-9_-]+$/.test(result) ? result : "";
  };
  for (const note of source) {
    const ownerId = identity(note.userId), metadataRecipientId = identity(note.recipientId);
    const recipientId = metadataRecipientId || ownerId;
    // The authenticated API owner and record owner must agree. Conflicting or
    // foreign rows are discarded before they can reach the WebView.
    const conflictingRecipient = !!ownerId && !!metadataRecipientId && ownerId !== metadataRecipientId;
    const foreignRecipient = !!expectedRecipientId && !!recipientId && recipientId !== expectedRecipientId;
    // Ignore recipient metadata while parsing navigation: test fixtures use
    // readable IDs, whereas push navigation deliberately accepts Mongo IDs only.
    const target = notificationTargetFrom({ ...note, recipientId: undefined });
    const category = target?.category;
    const chatMessage = category === "messages" || note.event === "message.new";
    const ownerlessActivity = !!category && category !== "appUpdates" && !recipientId;
    if (conflictingRecipient || foreignRecipient || chatMessage || ownerlessActivity) {
      hidden += 1;
      if (note.read !== true) hiddenUnread += 1;
      continue;
    }
    const actor = note.actor && typeof note.actor === "object" ? record(note.actor) : {};
    const actorId = identity(actor.id), personId = target?.actorId || (["thread", "creator"].includes(target?.targetType || "") ? target?.targetId : "");
    const gift = note.gift && typeof note.gift === "object" ? record(note.gift) : {};
    const validGift = category === "gifts" && typeof gift.name === "string" && gift.name.length <= 100 && Number.isSafeInteger(gift.quantity) && Number(gift.quantity) > 0 && Number.isSafeInteger(gift.coins) && Number(gift.coins) >= 0;
    const actionHints = note.actions && typeof note.actions === "object" && !Array.isArray(note.actions) ? record(note.actions) : {}, actions: NonNullable<NotificationsData["items"][number]["actions"]> = {};
    // Only explicit server eligibility on a personal, typed event adds a CTA.
    // Missing/legacy metadata leaves the original notice navigable as before.
    if (ownerId && recipientId && target?.actorId && target.actorId !== recipientId) {
      if (category === "follows" && note.event === "profile.followed" && actionHints.followBack === true) actions.followBack = true;
      const callTarget = target.targetType === "call" && !!target.targetId || target.targetType === "creator" && target.targetId === target.actorId;
      if (category === "calls" && ["call.missed", "call.incoming"].includes(String(note.event)) && callTarget && actionHints.callBack === true && (actionHints.callKind === "audio" || actionHints.callKind === "video")) {
        actions.callBack = true;
        actions.callKind = actionHints.callKind;
      }
    }
    list.push({ id: idOf(note), title: string(note.title), body: string(note.body), read: note.read === true, createdAt: string(note.createdAt), audience: ownerId ? "personal" : "announcements",
      ...(category ? { category } : {}), ...(note.targetType && target ? target : {}), ...(recipientId ? { recipientId } : {}),
      ...(typeof note.event === "string" && /^[a-z][a-z0-9_.]{0,79}$/.test(note.event) ? { event: note.event } : {}),
      ...(actorId && actorId === personId && typeof actor.name === "string" && actor.name.trim() && actor.name.length <= 100 ? { actor: { id: actorId, name: actor.name, avatarUrl: giftArtworkFrom(actor.avatarUrl) } } : {}),
      ...(actions.followBack || actions.callBack ? { actions } : {}),
      ...(validGift ? { gift: { name: gift.name as string, coverUrl: giftArtworkFrom(gift.coverUrl), emoji: typeof gift.emoji === "string" && gift.emoji.length <= 32 ? gift.emoji : "", quantity: gift.quantity as number, coins: gift.coins as number } } : {}) });
  }
  const unread = typeof data.unreadCount === "number" ? Math.max(0, count(data.unreadCount) - hiddenUnread) : list.filter(note => !note.read).length;
  const total = typeof data.total === "number" ? Math.max(list.length, count(data.total) - hidden) : list.length;
  const totalCount = typeof data.totalCount === "number" ? Math.max(list.length, count(data.totalCount) - hidden) : typeof data.total === "number" ? total : list.length;
  const page = count(data.page) || 1, limit = count(data.limit) || 100;
  return { items: list, unreadCount: unread, total, totalCount, page, limit,
    // Keep the server cursor even when privacy filtering removes a whole page.
    hasMore: source.length > 0 && page * limit < count(data.total),
    ...(["all", "gifts", "calls", "follows", "payments"].includes(String(data.filterCategory)) ? { filterCategory: data.filterCategory as NotificationsData["filterCategory"] } : {}) };
}
export function notificationReadFrom(value: unknown): NotificationReadResult {
  const data = record(value);
  if ([data.count, data.unreadCount, data.totalCount].some(value => !Number.isSafeInteger(value) || Number(value) < 0) || Number(data.unreadCount) > Number(data.totalCount)) throw new ApiError("Your notification status could not be confirmed. Refresh and try again.", 502);
  return { count: data.count as number, unreadCount: data.unreadCount as number, totalCount: data.totalCount as number };
}
export function privacyFrom(value: unknown): PrivacySettings {
  const data = record(value);
  if (["discoverable", "showActivity", "allowRequests"].some(key => typeof data[key] !== "boolean")) throw new ApiError("Your privacy settings could not be loaded. Try again.", 502);
  return { discoverable: data.discoverable as boolean, showActivity: data.showActivity as boolean, allowRequests: data.allowRequests as boolean };
}
export function profileSettingsFrom(value: unknown): ProfileSettings {
  const data = record(value), profile = record(data.profile), stats = record(data.stats), preferences = record(data.preferences), capabilities = record(data.capabilities);
  const notificationPreferences = notificationPreferencesFrom(preferences.notificationPreferences);
  const statKeys = ["fans", "following", "giftsSent", "giftsReceived", "coinsSent", "coinsReceived"] as const;
  if (!idOf(profile) || statKeys.some(key => !Number.isSafeInteger(stats[key]) || Number(stats[key]) < 0) ||
    typeof preferences.pushNotifications !== "boolean" || (preferences.matchCategory !== null && typeof preferences.matchCategory !== "string") ||
    !notificationPreferences || !["dark", "light", "system"].includes(String(preferences.appearance))) throw new ApiError("Your account settings could not be loaded. Try again.", 502);
  return {
    profile: { id: idOf(profile), name: string(profile.name), bio: string(profile.bio), city: publicPlace(profile.city), ...countryField(profile), languages: stringList(profile.languages), maskedPhone: string(profile.maskedPhone), countryCode: string(profile.countryCode), isPhoneVerified: profile.isPhoneVerified === true, createdAt: string(profile.createdAt) },
    stats: { fans: stats.fans as number, following: stats.following as number, giftsSent: stats.giftsSent as number, giftsReceived: stats.giftsReceived as number, coinsSent: stats.coinsSent as number, coinsReceived: stats.coinsReceived as number },
    standing: { level: count(record(data.standing ?? {}).level), crown: record(data.standing ?? {}).crown === true },
    preferences: { pushNotifications: preferences.pushNotifications, notificationPreferences, matchCategory: preferences.matchCategory as string | null, appearance: preferences.appearance as ProfileSettings["preferences"]["appearance"] },
    privacy: privacyFrom(data.privacy), categories: stringList(data.categories),
    // Backend worker availability alone must not be presented as notifications
    // on this device; the bridge fills in this device's registration.
    capabilities: { pushNotifications: capabilities.pushNotifications === true, nativePushRegistered: false, nativePushStatus: "unavailable", liveAlerts: capabilities.liveAlerts === true, earningsAlerts: capabilities.earningsAlerts === true, interfaceLanguages: stringList(capabilities.interfaceLanguages), currency: string(capabilities.currency) },
  };
}
export function blockedUsersFrom(value: unknown): BlockedUsers {
  const data = record(value);
  const users = items(data).map(record).filter(block => block.blockedId && idOf(block.blockedId)).map(block => hostFrom(block.blockedId));
  if (!Number.isSafeInteger(data.total) || Number(data.total) < 0) throw new ApiError("Your blocked accounts could not be loaded. Try again.", 502);
  return { users, total: data.total as number, page: count(data.page) || 1, limit: count(data.limit) || 20 };
}
export function streamChatFrom(value: unknown): StreamChat {
  const message = record(value), user = message.userId && typeof message.userId === "object" ? record(message.userId) : {};
  return { id: idOf(message), streamId: idOf(message.streamId), userId: idOf(message.userId), name: string(user.name), text: string(message.text), createdAt: string(message.createdAt) };
}
export function giftDurationFrom(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
export function giftArtworkFrom(value: unknown): string {
  if (typeof value !== "string" || !/^https:\/\/[^\s"'<>\\]+$/.test(value)) return "";
  try { const url = new URL(value); return url.username || url.password ? "" : value; } catch { return ""; }
}
export function catalogFrom(giftData: unknown, packData: unknown): Catalog {
  return { gifts: items(giftData).map(record).filter(gift => typeof gift.coins === "number" && Number.isSafeInteger(gift.coins) && gift.coins >= 0).map(gift => {
    const media = gift.media && typeof gift.media === "object" ? record(gift.media) : {}, durationMs = giftDurationFrom(media.durationMs), coverUrl = giftArtworkFrom(media.coverUrl);
    const animation = giftAnimationFrom(media.animation);
    return { id: idOf(gift), name: string(gift.name), emoji: string(gift.emoji), coins: count(gift.coins), mediaUrl: string(media.url), ...(coverUrl ? { coverUrl } : {}), ...(durationMs !== undefined ? { durationMs } : {}), ...(animation ? { animation } : {}) };
  }),
    packs: items(packData).map(record).map(pack => ({ id: idOf(pack), name: string(pack.name), coins: count(pack.coins), pricePaise: count(pack.pricePaise), ...(Number.isSafeInteger(pack.bonusPercent) && Number(pack.bonusPercent) > 0 && Number(pack.bonusPercent) <= 1000 ? { bonusPercent: Number(pack.bonusPercent) } : {}), ...(["hot", "popular"].includes(String(pack.badge)) ? { badge: pack.badge as "hot" | "popular" } : {}) })), paymentsAvailable: record(packData).paymentsAvailable === true };
}
export const validPaymentRoute = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);
export function paymentRoutesFrom(value: unknown): PaymentRoutes {
  const data = record(value);
  if (!["SINGLE", "ROTATION"].includes(String(data.mode)) || typeof data.routeChoice !== "boolean" || !Array.isArray(data.routes) || data.routes.length > 100)
    throw new ApiError("Payment methods could not be loaded. Automatic checkout is still available.", 502);
  const routes = data.routes.map(value => {
    const route = record(value);
    if (!validPaymentRoute(route.route) || !validPaymentRoute(route.pageStyle) || typeof route.upiIntent !== "boolean" || typeof route.takingPayments !== "boolean" || typeof route.currency !== "string" || !/^[A-Z]{3}$/.test(route.currency))
      throw new ApiError("Payment methods could not be loaded. Automatic checkout is still available.", 502);
    return { route: route.route, pageStyle: route.pageStyle, upiIntent: route.upiIntent, takingPayments: route.takingPayments, currency: route.currency };
  });
  if (new Set(routes.map(route => route.route)).size !== routes.length) throw new ApiError("Payment methods could not be loaded.", 502);
  return { mode: data.mode as PaymentRoutes["mode"], routeChoice: data.routeChoice, routes: routes.filter(route => route.takingPayments && route.currency === "INR").map(route => ({ ...route, currency: "INR" as const })) };
}
export function purchaseFrom(value: unknown): Purchase {
  const data = record(value), paymentUrl = string(data.paymentUrl);
  if (paymentUrl) {
    let safe = false;
    try { const url = new URL(paymentUrl); safe = url.protocol === "https:" && !url.username && !url.password && /^https:\/\/[^\s"'<>]+$/.test(paymentUrl); } catch { /* reject malformed URLs */ }
    if (!safe) throw new ApiError("Checkout did not return a secure payment address.", 502);
  }
  if (data.currency != null && data.currency !== "INR") throw new ApiError("Checkout returned an unexpected currency.", 502);
  for (const key of ["requestedRoute", "route", "pageStyle"]) {
    if (data[key] != null && !validPaymentRoute(data[key])) throw new ApiError("Checkout returned an invalid payment method.", 502);
  }
  const status = string(data.status);
  return { purchaseId: idOf(data), merchantOrderId: string(data.merchantOrderId), status: status === "paid" ? "SUCCESS" : status === "failed" ? "FAILED" : status === "reverted" ? "REVERTED" : "PENDING", ...(paymentUrl ? { paymentUrl } : {}), ...(data.kind === "premium" || data.kind === "coins" ? { kind: data.kind } : {}),
    ...(idOf(data.packId) ? { packId: idOf(data.packId) } : {}), ...(typeof data.idempotencyKey === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(data.idempotencyKey) ? { idempotencyKey: data.idempotencyKey } : {}),
    ...Object.fromEntries(["requestedRoute", "route", "pageStyle"].filter(key => validPaymentRoute(data[key])).map(key => [key, data[key]])), ...(data.currency === "INR" ? { currency: "INR" as const } : {}),
    ...Object.fromEntries(["coins", "amountPaise", "payableAmountPaise"].filter(key => typeof data[key] === "number" && Number.isSafeInteger(data[key]) && Number(data[key]) >= 0).map(key => [key, data[key]])),
    ...(typeof data.expiresAt === "string" && Number.isFinite(Date.parse(data.expiresAt)) ? { expiresAt: data.expiresAt } : {}),
    ...purchaseIntentsFrom(data) };
}
export function themeFrom(value: unknown): AppTheme {
  const data = record(value), colors = record(data.colors), typography = record(data.typography);
  const colorKeys = ["background", "surface", "surfaceElevated", "text", "textMuted", "primary", "primaryContrast", "secondary", "border", "success", "danger"] as const;
  if (!/^[a-f\d]{24}$/i.test(idOf(data)) || !string(data.name) || !["light", "dark"].includes(String(data.mode)) ||
    colorKeys.some(key => typeof colors[key] !== "string" || !/^#[a-f\d]{6}$/i.test(colors[key] as string)) ||
    !["system", "rounded", "serif", "mono"].includes(String(typography.fontFamily)) ||
    typeof typography.fontScale !== "number" || !Number.isFinite(typography.fontScale) || typography.fontScale < 0.9 || typography.fontScale > 1.15 ||
    !["400", "500", "600"].includes(String(typography.fontWeight)) || !["600", "700", "800"].includes(String(typography.headingWeight))) {
    throw new ApiError("A theme could not be loaded. Refresh your themes and try again.", 502);
  }
  return { id: idOf(data), slug: string(data.slug), name: string(data.name), description: string(data.description), isPremium: data.isPremium === true,
    active: data.active === true, isDefault: data.isDefault === true, sortOrder: finite(data.sortOrder) ?? 0, mode: data.mode as AppTheme["mode"],
    colors: Object.fromEntries(colorKeys.map(key => [key, colors[key]])) as AppTheme["colors"],
    typography: { fontFamily: typography.fontFamily as AppTheme["typography"]["fontFamily"], fontScale: typography.fontScale,
      fontWeight: String(typography.fontWeight) as AppTheme["typography"]["fontWeight"], headingWeight: String(typography.headingWeight) as AppTheme["typography"]["headingWeight"] } };
}
export function themesFrom(value: unknown): ThemeCatalog {
  const data = record(value), premium = record(data.premium), themes = items(data).map(themeFrom), selectedThemeId = string(data.selectedThemeId);
  const selected = themes.find(theme => theme.id === selectedThemeId);
  if (typeof premium.active !== "boolean" || !Number.isSafeInteger(premium.pricePaise) || Number(premium.pricePaise) < 0 ||
    premium.currency !== "INR" || premium.purchaseType !== "lifetime" || !selected?.active || (selected.isPremium && !premium.active)) {
    throw new ApiError("Your themes could not be confirmed. Refresh and try again.", 502);
  }
  return { items: themes, selectedThemeId, premium: { active: premium.active, pricePaise: premium.pricePaise as number,
    currency: "INR", paymentsAvailable: premium.paymentsAvailable === true, purchaseType: "lifetime" } };
}
export function timeOf(value: unknown): string {
  const date = new Date(string(value));
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
export function chatsFrom(value: unknown, userId: string): ChatsData {
  const data = record(value);
  const chats = items(data).map(record).map(chat => {
    const peer = (Array.isArray(chat.participants) ? chat.participants : []).find(person => idOf(person) !== userId);
    const last = chat.lastMessage && typeof chat.lastMessage === "object" ? record(chat.lastMessage) : {};
    const message = messageFrom(last, userId);
    if (!peer || !idOf(peer)) throw new ApiError("A conversation could not be loaded. Try again.", 502);
    // The selected visible message can be older than the conversation's latest
    // activity after Delete for me. Its own time belongs to this preview.
    const lastAt = [message.createdAt, string(chat.lastMessageAt)].find(value => value && Number.isFinite(Date.parse(value))) ?? "";
    return { id: idOf(chat), user: hostFrom(peer), last: message.deleted ? "" : message.gift?.name || message.text, time: timeOf(lastAt), unread: count(chat.unread),
      ...(typeof chat.canSend === "boolean" ? { canSend: chat.canSend } : {}), automatedOnly: chat.automatedOnly === true,
      ...(typeof chat.sendDisabledReason === "string" ? { sendDisabledReason: chat.sendDisabledReason } : {}),
      lastKind: message.kind ?? "text", ...(message.deleted ? { lastDeleted: true } : {}),
      lastEdited: message.edited === true,
      ...(message.editedAt ? { lastEditedAt: message.editedAt } : {}),
      ...(message.deletedAt ? { lastDeletedAt: message.deletedAt } : {}),
      lastMine: typeof last.mine === "boolean" ? last.mine : message.mine,
      lastAutomated: last.automated === true,
      ...(idOf(last) ? { lastId: idOf(last) } : {}),
      ...(Number.isSafeInteger(last.sequence) && Number(last.sequence) > 0 ? { lastSequence: Number(last.sequence) } : {}),
      ...(message.orderAfterSequence !== undefined ? { lastOrderAfterSequence: message.orderAfterSequence } : {}),
      lastAt, lastStatus: last.status === "read" || Boolean(last.readAt) ? "read" as const : "sent" as const, hasCalls: chat.hasCalls === true };
  });
  return { chats, ...(data.official ? { official: officialChatSummaryFrom(data.official) } : {}), total: typeof data.total === "number" ? count(data.total) : chats.length, page: count(data.page) || 1, limit: count(data.limit) || 20,
    unreadCount: typeof data.unreadCount === "number" ? count(data.unreadCount) : chats.reduce((sum, chat) => sum + chat.unread, 0),
    unreadConversations: typeof data.unreadConversations === "number" ? count(data.unreadConversations) : chats.filter(chat => chat.unread > 0).length };
}
/** Never invent receipt names or amounts from the current catalog. Unsafe artwork
 * is omitted while the server's historical name, quantity and price remain. */
export function chatGiftFrom(value: unknown): ChatGift | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const gift = record(value), giftId = idOf(gift.giftId), transferId = idOf(gift.transferId), name = string(gift.name);
  if (!giftId || !transferId || !name.trim() || name.length > 80 || !Number.isSafeInteger(gift.coins) || Number(gift.coins) < 0 || !Number.isSafeInteger(gift.quantity) || Number(gift.quantity) <= 0) return;
  const artwork = string(gift.mediaUrl);
  let mediaUrl = "";
  try { const url = new URL(artwork); if (/^https:\/\/[^\s"'<>\\]+$/.test(artwork) && !url.username && !url.password) mediaUrl = artwork; } catch { /* A name-only receipt still remains valid. */ }
  const durationMs = giftDurationFrom(gift.durationMs), coverUrl = giftArtworkFrom(gift.coverUrl);
  return { giftId, transferId, name, emoji: string(gift.emoji).slice(0, 20), mediaUrl, ...(coverUrl ? { coverUrl } : {}), coins: Number(gift.coins), quantity: Number(gift.quantity), ...(durationMs !== undefined ? { durationMs } : {}) };
}
/** One chat message as the screens show it, including its edit, delete and reply state. */
export function messageFrom(value: unknown, userId: string): Message {
  const message = record(value);
  const mine = idOf(message.senderId) === userId;
  const readAt = typeof message.readAt === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(message.readAt) && Number.isFinite(Date.parse(message.readAt)) &&
    new Date(message.readAt.slice(0, 10) + "T00:00:00Z").toISOString().slice(0, 10) === message.readAt.slice(0, 10) ? message.readAt : undefined;
  const imageUrl = message.image && typeof message.image === "object" ? string(record(message.image).url) : "";
  const audio = message.audio && typeof message.audio === "object" ? record(message.audio) : undefined;
  const audioUrl = string(audio?.url), durationMs = finite(audio?.durationMs);
  const reply = message.reply && typeof message.reply === "object" ? record(message.reply) : undefined;
  const gift = chatGiftFrom(message.gift);
  // The declared media kind survives deletion, when the media URL is removed.
  // Legacy rows without kind can still be identified by their actual payload.
  const kind = message.kind === "gift" || gift ? "gift" : audioUrl || message.kind === "voice" ? "voice" : imageUrl || message.kind === "image" ? "image" : "text";
  const editedAt = string(message.editedAt), deletedAt = string(message.deletedAt);
  return { id: idOf(message), mine, text: string(message.text), time: timeOf(message.createdAt), createdAt: string(message.createdAt),
    ...(readAt ? { readAt } : {}),
    ...(Number.isSafeInteger(message.sequence) && Number(message.sequence) > 0 ? { sequence: Number(message.sequence) } : {}),
    ...(kind === "gift" && Number.isSafeInteger(message.orderAfterSequence) && Number(message.orderAfterSequence) >= 0 ? { orderAfterSequence: Number(message.orderAfterSequence) } : {}),
    ...(typeof message.clientId === "string" && message.clientId ? { clientId: message.clientId } : {}),
    kind, ...(kind === "gift" && gift ? { gift } : {}),
    ...(kind === "voice" && audioUrl ? { audioUrl, ...(durationMs !== undefined ? { durationMs } : {}) } : {}),
    ...(kind === "image" && imageUrl ? { imageUrl } : {}), automated: message.automated === true,
    ...(message.edited === true || message.editedAt ? { edited: true, ...(editedAt && Number.isFinite(Date.parse(editedAt)) ? { editedAt } : {}) } : {}),
    ...(message.deleted === true || message.deletedAt ? { deleted: true, ...(deletedAt && Number.isFinite(Date.parse(deletedAt)) ? { deletedAt } : {}) } : {}),
    ...(reply ? { reply: { id: idOf(reply), mine: idOf(reply.senderId) === userId, text: string(reply.text), image: reply.image === true, ...(reply.voice === true ? { voice: true } : {}), deleted: reply.deleted === true } } : {}),
    ...(mine ? { status: readAt ? "read" as const : "sent" as const } : {}) };
}
export function messagesFrom(value: unknown, userId: string): { messages: Message[]; readAt?: string; canSend?: boolean; sendDisabledReason?: string; hiddenIds?: string[] } {
  const data = record(value);
  return { ...(typeof data.canSend === "boolean" ? { canSend: data.canSend } : {}),
    ...(typeof data.sendDisabledReason === "string" ? { sendDisabledReason: data.sendDisabledReason } : {}),
    messages: items(data).map(record).reverse().map(message => messageFrom(message, userId)).sort(compareChatMessages),
    ...(Array.isArray(data.hiddenIds) ? { hiddenIds: data.hiddenIds.filter((id): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id)).slice(0, 200) } : {}),
    ...(typeof data.readAt === "string" ? { readAt: data.readAt } : {}) };
}
const CALL_STATUSES = ["ringing", "accepted", "ended", "declined", "missed"] as const;
export function callsFrom(value: unknown, userId: string): { calls: CallRecord[] } {
  return { calls: items(value).map(record).flatMap((call): CallRecord[] => {
    const seconds = finite(call.durationSeconds) ?? 0, outgoing = idOf(call.callerId) === userId;
    const peer = outgoing ? call.calleeId : call.callerId;
    // Populated references become null when an account is purged, while its
    // historical call remains. There is no profile/callback target to display.
    // Missing or malformed peer data still goes through strict host validation.
    if (peer === null) return [];
    const status = CALL_STATUSES.find(known => known === call.status);
    return [{
      user: hostFrom(peer), time: timeOf(call.createdAt), at: string(call.createdAt) || undefined,
      duration: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`, coins: finite(call.coins),
      kind: call.kind === "audio" ? "voice" : "video", direction: outgoing ? "outgoing" : "incoming", ...(status ? { status } : {}),
    }];
  }) };
}
export function missedFrom(value: unknown, userId: string): { calls: MissedCall[] } {
  return { calls: items(value).map(record).filter(call => idOf(call.calleeId) === userId && call.status === "missed" && call.callerId !== null).map(call => ({ user: hostFrom(call.callerId), when: timeOf(call.createdAt), at: string(call.createdAt) || undefined, kind: call.kind === "audio" ? "voice" : "video" })) };
}
const positiveInteger = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0;
const financialVersion = (data: Record<string, unknown>) => {
  if (data.settingsVersionId === undefined && data.settingsVersion === undefined) return undefined;
  if (typeof data.settingsVersionId !== "string" || !/^[a-f\d]{24}$/i.test(data.settingsVersionId) || !positiveInteger(data.settingsVersion))
    throw new ApiError("Financial rule version could not be loaded. Try again.", 502);
  return { settingsVersionId: data.settingsVersionId, settingsVersion: Number(data.settingsVersion) };
};
const periodMetadataValid = (data: Record<string, unknown>) =>
  (data.periodWeeks === undefined || positiveInteger(data.periodWeeks) && Number(data.periodWeeks) <= 12) &&
  (data.shortWeekMakeupEnabled === undefined || typeof data.shortWeekMakeupEnabled === "boolean") &&
  (data.activityBasis === undefined || data.activityBasis === "online_available" || data.activityBasis === "paid_connected" || data.activityBasis === "paid_video");
export function walletFrom(value: unknown): Wallet {
  const wallet = record(value);
  if (wallet.currency !== undefined && wallet.currency !== "coins" && wallet.currency !== "diamonds") throw new ApiError("Your wallet currency could not be loaded. Try again.", 502);
  if (!Number.isSafeInteger(wallet.coins) || !Number.isSafeInteger(wallet.earningsPaise) || (wallet.coins as number) < 0 || (wallet.earningsPaise as number) < 0) throw new ApiError("Your wallet could not be loaded. Try again.", 502);
  const hasDiamonds = ["diamondUnits", "reservedDiamondUnits", "diamondScale", "conversion"].some(key => wallet[key] !== undefined);
  const conversion = wallet.conversion === undefined ? {} : record(wallet.conversion);
  const policy = wallet.hostEarningsPolicy == null ? undefined : record(wallet.hostEarningsPolicy);
  if (hasDiamonds && (!Number.isSafeInteger(wallet.diamondUnits) || Number(wallet.diamondUnits) < 0 ||
    !Number.isSafeInteger(wallet.reservedDiamondUnits) || Number(wallet.reservedDiamondUnits) < 0 || wallet.diamondScale !== 1000000 ||
    (wallet.conversion !== undefined && (typeof conversion.paisePerDiamond !== "number" || !Number.isFinite(conversion.paisePerDiamond) || conversion.paisePerDiamond < 0)))) {
    throw new ApiError("Your diamond balance could not be loaded. Try again.", 502);
  }
  if (policy) financialVersion(policy);
  if (policy && (policy.enabled !== true || typeof policy.wholeBalanceWithdrawal !== "boolean" || !periodMetadataValid(policy) ||
    (policy.version !== undefined && !positiveInteger(policy.version)) ||
    (policy.hostTdsPercent !== undefined && (typeof policy.hostTdsPercent !== "number" || !Number.isFinite(policy.hostTdsPercent) || policy.hostTdsPercent < 0 || policy.hostTdsPercent > 100)) ||
    (policy.callBonusAvailable !== undefined && typeof policy.callBonusAvailable !== "boolean") ||
    (policy.bonusExample !== undefined && !["callDiamonds", "bonusDiamonds", "giftDiamonds"].every(key => Number.isSafeInteger(record(policy.bonusExample)[key]) && Number(record(policy.bonusExample)[key]) >= 0)) ||
    (policy.minimumWithdrawalDiamonds !== undefined && !positiveInteger(policy.minimumWithdrawalDiamonds)) ||
    !Number.isSafeInteger(policy.hostWeeklyTargetMinutes) || Number(policy.hostWeeklyTargetMinutes) <= 0 ||
    typeof policy.paisePerDiamond !== "number" || !Number.isFinite(policy.paisePerDiamond) || policy.paisePerDiamond <= 0 || typeof policy.hostRules !== "string"))
    throw new ApiError("Your host earning rules could not be loaded. Try again.", 502);
  if ((wallet.profileDiamondUnits !== undefined && (!Number.isSafeInteger(wallet.profileDiamondUnits) || Number(wallet.profileDiamondUnits) < 0 || Number(wallet.profileDiamondUnits) > Number(wallet.diamondUnits))) ||
    (wallet.profileEarningsPaise !== undefined && (!Number.isSafeInteger(wallet.profileEarningsPaise) || Number(wallet.profileEarningsPaise) < 0 || Number(wallet.profileEarningsPaise) > Number(wallet.earningsPaise))) ||
    (wallet.profileReservedDiamondUnits !== undefined && (!Number.isSafeInteger(wallet.profileReservedDiamondUnits) || Number(wallet.profileReservedDiamondUnits) < 0 || Number(wallet.profileReservedDiamondUnits) > Number(wallet.reservedDiamondUnits))) ||
    (wallet.profileReservedPaise !== undefined && (!Number.isSafeInteger(wallet.profileReservedPaise) || Number(wallet.profileReservedPaise) < 0 || Number(wallet.profileReservedPaise) > Number(wallet.reservedPaise))))
    throw new ApiError("Your host profile balance could not be loaded. Try again.", 502);
  const reward = wallet.hostReward == null ? undefined : record(wallet.hostReward);
  const restart = reward?.restart === undefined ? undefined : record(reward.restart);
  if (restart && (typeof restart.eligible !== "boolean" || !(restart.periodId === null || typeof restart.periodId === "string" && /^[a-f\d]{24}$/i.test(restart.periodId)) ||
    restart.eligible && !restart.periodId || ![restart.behindMinutes,restart.thresholdMinutes].every(value=>typeof value === "number" && Number.isFinite(value) && value >= 0) ||
    !Number.isSafeInteger(restart.pendingDiamonds) || Number(restart.pendingDiamonds) < 0 ||
    typeof restart.nextPeriodStart !== "string" || !Number.isFinite(Date.parse(restart.nextPeriodStart))))
    throw new ApiError("Your reward restart eligibility could not be loaded. Try again.", 502);
  // Existing periods stay four weeks even if the current policy has changed.
  const rewardWeeks = reward?.periodWeeks ?? 4;
  if (reward && (!['pending', 'eligible', 'paid', 'missed'].includes(String(reward.status)) ||
    !periodMetadataValid(reward) ||
    (reward.progressMessage !== undefined && (typeof reward.progressMessage !== "string" || reward.progressMessage.length > 8192 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(reward.progressMessage))) ||
    (reward.policyLocked !== undefined && typeof reward.policyLocked !== "boolean") ||
    (reward.hoursStartAt !== undefined && (typeof reward.hoursStartAt !== "string" || !Number.isFinite(Date.parse(reward.hoursStartAt)))) ||
    ![reward.periodStart, reward.periodEnd].every(value => typeof value === "string" && Number.isFinite(Date.parse(value))) ||
    !Number.isSafeInteger(reward.weekNumber) || Number(reward.weekNumber) < 1 || Number(reward.weekNumber) > Number(rewardWeeks) ||
    !Array.isArray(reward.weekMinutes) || reward.weekMinutes.length !== rewardWeeks || !reward.weekMinutes.every(value => typeof value === "number" && Number.isFinite(value) && value >= 0) ||
    !["weeklyTargetMinutes", "thisWeekMinutes", "thisWeekTargetMinutes", "remainingThisWeekMinutes", "lastWeekMinutes", "pendingDiamonds", "pendingPaise"].every(key => typeof reward[key] === "number" && Number.isFinite(reward[key]) && Number(reward[key]) >= 0)))
    throw new ApiError("Your weekly reward progress could not be loaded. Try again.", 502);
  for (const key of ["alreadyPaidPaise", "alreadyPaidDiamondUnits"])
    if (wallet[key] !== undefined && (!Number.isSafeInteger(wallet[key]) || Number(wallet[key]) < 0))
      throw new ApiError("Your paid withdrawal totals could not be loaded. Try again.", 502);
  if (wallet.lastPaidAt !== undefined && (typeof wallet.lastPaidAt !== "string" || !Number.isFinite(Date.parse(wallet.lastPaidAt))))
    throw new ApiError("Your last paid withdrawal date could not be loaded. Try again.", 502);
  return {
    coins: wallet.coins as number, earningsPaise: wallet.earningsPaise as number,
    ...(wallet.currency === "coins" || wallet.currency === "diamonds" ? { currency: wallet.currency } : {}),
    reservedPaise: finite(wallet.reservedPaise),
    minimumWithdrawalPaise: Number.isSafeInteger(wallet.minimumWithdrawalPaise) && Number(wallet.minimumWithdrawalPaise) > 0 ? Number(wallet.minimumWithdrawalPaise) : undefined,
    withdrawalsEnabled: wallet.withdrawalsEnabled === true,
    ...(wallet.alreadyPaidPaise !== undefined ? { alreadyPaidPaise: Number(wallet.alreadyPaidPaise) } : {}),
    ...(wallet.alreadyPaidDiamondUnits !== undefined ? { alreadyPaidDiamondUnits: Number(wallet.alreadyPaidDiamondUnits) } : {}),
    ...(wallet.lastPaidAt !== undefined ? { lastPaidAt: wallet.lastPaidAt } : {}),
    ...(wallet.hostEarningsPolicy !== undefined ? { hostEarningsPolicy: policy ? {
      enabled: true as const, ...financialVersion(policy),
      ...(policy.version !== undefined ? { version: Number(policy.version) } : {}),
      ...(policy.hostTdsPercent !== undefined ? { hostTdsPercent: Number(policy.hostTdsPercent) } : {}),
      ...(policy.callBonusAvailable !== undefined ? { callBonusAvailable: policy.callBonusAvailable === true } : {}),
      ...(policy.bonusExample !== undefined ? { bonusExample: {
        callDiamonds: Number(record(policy.bonusExample).callDiamonds), bonusDiamonds: Number(record(policy.bonusExample).bonusDiamonds), giftDiamonds: Number(record(policy.bonusExample).giftDiamonds),
      } } : {}),
      hostWeeklyTargetMinutes: Number(policy.hostWeeklyTargetMinutes), paisePerDiamond: Number(policy.paisePerDiamond),
      ...(policy.periodWeeks !== undefined ? { periodWeeks: Number(policy.periodWeeks) } : {}),
      ...(policy.shortWeekMakeupEnabled !== undefined ? { shortWeekMakeupEnabled: policy.shortWeekMakeupEnabled === true } : {}),
      ...(policy.activityBasis === "paid_connected" || policy.activityBasis === "online_available" || policy.activityBasis === "paid_video" ? { activityBasis: policy.activityBasis } : {}),
      ...(policy.minimumWithdrawalDiamonds !== undefined ? { minimumWithdrawalDiamonds: Number(policy.minimumWithdrawalDiamonds) } : {}),
      wholeBalanceWithdrawal: policy.wholeBalanceWithdrawal === true, hostRules: "",
    } : null } : {}),
    ...(wallet.hostReward !== undefined ? { hostReward: reward ? reward as unknown as NonNullable<Wallet["hostReward"]> : null } : {}),
    ...(Number.isSafeInteger(wallet.profileDiamondUnits) && Number(wallet.profileDiamondUnits) >= 0 ? { profileDiamondUnits: Number(wallet.profileDiamondUnits) } : {}),
    ...(Number.isSafeInteger(wallet.profileEarningsPaise) && Number(wallet.profileEarningsPaise) >= 0 ? { profileEarningsPaise: Number(wallet.profileEarningsPaise) } : {}),
    ...(Number.isSafeInteger(wallet.profileReservedDiamondUnits) && Number(wallet.profileReservedDiamondUnits) >= 0 ? { profileReservedDiamondUnits: Number(wallet.profileReservedDiamondUnits) } : {}),
    ...(Number.isSafeInteger(wallet.profileReservedPaise) && Number(wallet.profileReservedPaise) >= 0 ? { profileReservedPaise: Number(wallet.profileReservedPaise) } : {}),
    ...(hasDiamonds ? { diamondUnits: Number(wallet.diamondUnits), reservedDiamondUnits: Number(wallet.reservedDiamondUnits), diamondScale: 1000000 as const,
      diamonds: Number(wallet.diamondUnits) / 1000000, reservedDiamonds: Number(wallet.reservedDiamondUnits) / 1000000,
      ...(wallet.conversion !== undefined ? { conversion: { paisePerDiamond: Number(conversion.paisePerDiamond) } } : {}) } : {}),
    ...(rechargePromptFrom(wallet.rechargePrompt) ? { rechargePrompt: rechargePromptFrom(wallet.rechargePrompt) } : {}),
  };
}
const wholeNumber = (value: unknown, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= max;
function rechargePromptFrom(value: unknown): RechargePrompt | undefined {
  if (!value || typeof value !== "object") return undefined;
  const prompt = record(value);
  if (typeof prompt.enabled !== "boolean" || !wholeNumber(prompt.thresholdCoins) || !wholeNumber(prompt.lastRechargeCoins) ||
    !wholeNumber(prompt.delaySeconds, 3600) || !wholeNumber(prompt.repeatSeconds, 86400)) return undefined;
  return { enabled: prompt.enabled, thresholdCoins: Number(prompt.thresholdCoins), lastRechargeCoins: Number(prompt.lastRechargeCoins),
    delaySeconds: Number(prompt.delaySeconds), repeatSeconds: Math.max(30, Number(prompt.repeatSeconds)) };
}
/** A host's shared targets; null until the host shares them. */
export function callTargetsFrom(value: unknown): CallTargets | null {
  if (value == null) return null;
  const data = record(value), callId = idOf(data.callId);
  if (!callId || !wholeNumber(data.giftCount, 1000) || Number(data.giftCount) < 1 || !wholeNumber(data.giftProgress, 1000000) ||
    !wholeNumber(data.goalCoins, 1e9) || Number(data.goalCoins) < 1 || !wholeNumber(data.earnedCoins)) throw new ApiError("Call targets could not be loaded.", 502);
  if ((data.progressSource !== undefined && data.progressSource !== "receipts") ||
    (data.revision !== undefined && (!Number.isSafeInteger(data.revision) || Number(data.revision) < 1)) ||
    (data.progressSource === "receipts" && data.revision === undefined) ||
    (data.updatedAt !== undefined && (typeof data.updatedAt !== "string" || !Number.isFinite(Date.parse(data.updatedAt)))))
    throw new ApiError("Call targets could not be loaded.", 502);
  const gift = data.gift && typeof data.gift === "object" ? catalogFrom({ items: [data.gift] }, { items: [] }).gifts[0] ?? null : null;
  return { callId, gift: gift?.id ? gift : null, giftCount: Number(data.giftCount), giftProgress: Number(data.giftProgress), goalCoins: Number(data.goalCoins), earnedCoins: Number(data.earnedCoins),
    ...(data.progressSource === "receipts" ? { progressSource: "receipts" as const } : {}),
    ...(data.revision !== undefined ? { revision: Number(data.revision) } : {}),
    ...(typeof data.updatedAt === "string" ? { updatedAt: data.updatedAt } : {}) };
}
export function payoutFrom(value: unknown): Payout {
  const payout = record(value), id = idOf(payout);
  if (!id || !Number.isSafeInteger(payout.amountPaise) || Number(payout.amountPaise) <= 0 ||
    typeof payout.payoutAddress !== "string" || payout.payoutAddress.trim().length < 3 || payout.payoutAddress.length > 200 ||
    !["pending", "approved", "paid", "rejected", "held"].includes(String(payout.status)) || typeof payout.createdAt !== "string" || !Number.isFinite(Date.parse(payout.createdAt))) {
    throw new ApiError("Your withdrawal could not be confirmed. Check its status and try again.", 502);
  }
  const hasTax = payout.tdsPaise !== undefined || payout.netAmountPaise !== undefined;
  if ((payout.grossAmountPaise !== undefined && (!positiveInteger(payout.grossAmountPaise) || payout.grossAmountPaise !== payout.amountPaise)) ||
    hasTax && (!Number.isSafeInteger(payout.tdsPaise) || Number(payout.tdsPaise) < 0 || !Number.isSafeInteger(payout.netAmountPaise) || Number(payout.netAmountPaise) < 0 ||
      !positiveInteger(payout.grossAmountPaise) || BigInt(Number(payout.tdsPaise)) + BigInt(Number(payout.netAmountPaise)) !== BigInt(Number(payout.grossAmountPaise))))
    throw new ApiError("Your withdrawal tax details could not be confirmed. Check its status and try again.", 502);
  if ((payout.diamondUnits !== undefined || payout.diamondScale !== undefined) &&
    (!Number.isSafeInteger(payout.diamondUnits) || Number(payout.diamondUnits) < 0 || payout.diamondScale !== 1000000)) {
    throw new ApiError("Your withdrawal diamond details could not be confirmed. Check its status and try again.", 502);
  }
  return { id, amountPaise: Number(payout.amountPaise), payoutAddress: payout.payoutAddress, status: payout.status as Payout["status"], createdAt: payout.createdAt,
    ...(payout.grossAmountPaise !== undefined ? { grossAmountPaise: Number(payout.grossAmountPaise) } : {}),
    ...(hasTax ? { tdsPaise: Number(payout.tdsPaise), netAmountPaise: Number(payout.netAmountPaise) } : {}),
    ...(payout.diamondUnits !== undefined ? { diamondUnits: Number(payout.diamondUnits), diamondScale: 1000000 as const } : {}),
    ...(typeof payout.idempotencyKey === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(payout.idempotencyKey) ? { idempotencyKey: payout.idempotencyKey } : {}),
    ...(typeof payout.reason === "string" ? { reason: payout.reason } : {}), ...(typeof payout.payoutReference === "string" ? { payoutReference: payout.payoutReference } : {}) };
}
export function payoutsFrom(value: unknown): Payouts {
  const data = record(value);
  if (!Number.isSafeInteger(data.total) || Number(data.total) < 0 || !Number.isSafeInteger(data.page) || Number(data.page) < 1 ||
    !Number.isSafeInteger(data.limit) || Number(data.limit) < 1 || Number(data.limit) > 100) throw new ApiError("Your withdrawal history could not be loaded. Try again.", 502);
  return { items: items(value).map(payoutFrom), total: Number(data.total), page: Number(data.page), limit: Number(data.limit) };
}
export const coinCount = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
/** Coins per minute locked onto a paid call, and its entry fee and hold; free calls carry none. */
export const callPrice = (call: Record<string, unknown>) => ({
  ...(call.source === "automatic" && idOf(call.automaticInvitationId) ? { source: "automatic" as const, automaticInvitationId: idOf(call.automaticInvitationId) } : {}),
  ...(coinCount(call.coinsPerMinute) ? { rate: coinCount(call.coinsPerMinute) } : {}),
  ...(coinCount(call.entryFeeCoins) ? { entryFee: coinCount(call.entryFeeCoins), feeHoldSeconds: coinCount(call.entryFeeHoldSeconds) } : {}),
});
/** Who is calling, as the server describes the caller on a ringing call. */
export function callerFrom(call: Record<string, unknown>) {
  const caller = call.caller && typeof call.caller === "object" ? record(call.caller) : {};
  const level = finite(caller.level);
  return {
    id: idOf(call.callerId), name: string(caller.name), avatarUrl: string(caller.avatarUrl), city: publicPlace(caller.city), ...countryField(caller),
    ...(level && level > 0 ? { level } : {}), ...genderOf(caller.gender),
    // A verified host calling a member who allowed it.
    ...(caller.role === "host" && caller.verified === true ? { host: true } : {}),
  };
}
/** A host's price tier, entry fee and early endings, shown before going online. */
export function hostCallStatusFrom(value: unknown) {
  const data = record(value), early = record(data.earlyEnds), next = data.next && typeof data.next === "object" ? record(data.next) : null;
  const count = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0;
  if (data.configurableRate !== undefined && (data.configurableRate !== true ||
    ![data.minRate, data.maxRate, data.selectedRate].every(rate => Number.isSafeInteger(rate) && Number(rate) >= 1 && Number(rate) <= 1000000) ||
    Number(data.minRate) > Number(data.maxRate) || Number(data.selectedRate) < Number(data.minRate) || Number(data.selectedRate) > Number(data.maxRate) || data.rate !== data.selectedRate))
    throw new ApiError("Your call price limits could not be confirmed. Refresh and try again.", 502);
  return {
    ...(data.configurableRate === true ? { configurableRate: true as const, minRate: Number(data.minRate), maxRate: Number(data.maxRate), selectedRate: Number(data.selectedRate) } : {}),
    rate: count(data.rate), tier: Math.max(1, count(data.tier)), earnedCoins: count(data.earnedCoins),
    next: next ? { tier: count(next.tier), rate: count(next.rate), atCoins: count(next.atCoins) } : null,
    tiers: (Array.isArray(data.tiers) ? data.tiers : []).map(record).map(tier => ({ tier: count(tier.tier), rate: count(tier.rate), minCoins: count(tier.minCoins) })),
    entryFeeCoins: count(data.entryFeeCoins), entryFeeHoldSeconds: count(data.entryFeeHoldSeconds),
    earlyEnds: { today: count(early.today), limit: count(early.limit), penaltyCoins: count(early.penaltyCoins) },
    visibleDuringCalls: data.visibleDuringCalls !== false,
  };
}
export function transactionsFrom(value: unknown): { items: Transaction[] } {
  return { items: items(value).map(record).map(tx => {
    const type = string(tx.type), coins = finite(tx.coins) ?? 0, amountPaise = finite(tx.amountPaise);
    // Discard internal rate snapshots from older servers before bridging data.
    if ((tx.diamondUnits !== undefined && !Number.isSafeInteger(tx.diamondUnits)) ||
      (tx.diamondScale !== undefined && (tx.diamondScale !== 1000000 || tx.diamondUnits === undefined)))
      throw new ApiError("Your wallet activity could not be loaded. Try again.", 502);
    // The ledger stores purchase charges as positive and reversals as negative.
    // Monetary-only purchases display the account holder's spending/refund sign.
    const monetaryPurchase = coins === 0 && amountPaise !== undefined && Number.isSafeInteger(amountPaise) && amountPaise !== 0 && ["purchase", "purchase_reversal"].includes(type);
    return {
      title: string(tx.description) || type.replace(/_/g, " "), time: timeOf(tx.createdAt), coins, amountPaise,
      ...(tx.diamondUnits !== undefined ? { diamondUnits: Number(tx.diamondUnits), diamondScale: 1000000 as const } : {}),
      ...(monetaryPurchase ? { displayAmountPaise: type === "purchase" ? -Math.abs(amountPaise) : Math.abs(amountPaise) } : {}),
      kind: type.startsWith("call") ? "call" : type.startsWith("gift") ? "gift" : type.startsWith("purchase") ? "topup" : type.startsWith("withdrawal") ? "withdrawal" : "reward",
    };
  }) };
}

const referralCode = (value: unknown) => typeof value === "string" && /^[A-HJ-NP-Z2-9]{6}$/.test(value) ? value : "";
export function referralFrom(value: unknown): ReferralSummary {
  const data = record(value), code = referralCode(data.code);
  if (!code) throw new ApiError("Your invite code could not be loaded. Please try again.", 502);
  return {
    code, shareUrl: safeHttps(data.shareUrl), rewardCoins: count(data.rewardCoins), friendBonusCoins: count(data.friendBonusCoins),
    applyDays: count(data.applyDays), friendsJoined: count(data.friendsJoined), friendsRewarded: count(data.friendsRewarded),
    coinsEarned: count(data.coinsEarned), appliedCode: referralCode(data.appliedCode) || null, canApplyCode: data.canApplyCode === true,
  };
}
export function leaderboardFrom(value: unknown, period: LeaderboardPeriod, page = 1): Leaderboard {
  const data = record(value), invalid = () => new ApiError("The leaderboard could not be loaded. Try again.", 502);
  if (data.period !== period || (data.page === undefined ? page !== 1 : data.page !== page) ||
    typeof data.total !== "number" || !Number.isSafeInteger(data.total) || data.total < 0) throw invalid();
  const rowFrom = (row: RecordValue) => {
    const id = idOf(row), { coins, rank } = row;
    if (!/^[a-f\d]{24}$/i.test(id) || typeof coins !== "number" || !Number.isSafeInteger(coins) || coins <= 0 ||
      typeof rank !== "number" || !Number.isSafeInteger(rank) || rank < 1) throw invalid();
    const avatar = row.avatar && typeof row.avatar === "object" ? record(row.avatar) : {};
    return { id, name: string(row.name).trim() || "Creator", avatarUrl: string(avatar.url), coins, rank };
  };
  const rankedItems = items(data).map(value => {
    const row = record(value);
    if (row.sample === true) throw invalid();
    return rowFrom(row);
  });
  if (data.sampleItems === undefined && data.sampleTotal === undefined)
    return { period, page, total: data.total, items: rankedItems, sampleItems: [], sampleTotal: 0 };
  if (!Array.isArray(data.sampleItems) || typeof data.sampleTotal !== "number" ||
    !Number.isSafeInteger(data.sampleTotal) || data.sampleTotal < data.sampleItems.length) throw invalid();
  return {
    period, page, total: data.total, items: rankedItems, sampleTotal: data.sampleTotal,
    sampleItems: data.sampleItems.map(value => {
      const row = record(value);
      if (row.sample !== true) throw invalid();
      return { ...rowFrom(row), sample: true };
    }),
  };
}

export const AD_PLACEMENTS: readonly AdPlacement[] = ["home", "explore", "chats", "call_summary"];
export const isAdPlacement = (value: unknown): value is AdPlacement => AD_PLACEMENTS.includes(value as AdPlacement);
/** Campaign media is shown in the app and its link opens outside it: plain public HTTPS only. */
export function safeHttps(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048 || !/^https:\/\/[^\s"'<>\\]+$/.test(value)) return "";
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? value : ""; } catch { return ""; }
}
const adText = (value: unknown, max: number) => string(value).trim().slice(0, max);
function adFrom(value: unknown): AdCreative | null {
  const ad = record(value), id = idOf(ad), media = ad.media && typeof ad.media === "object" ? record(ad.media) : {};
  const format = ad.format === "video" || ad.format === "banner" || ad.format === "campaign" ? ad.format : null;
  // Campaign banners belong to the host grids only.
  const mediaUrl = safeHttps(media.url), mediaType = string(media.contentType), placements = stringList(ad.placements).filter(isAdPlacement)
    .filter(placement => format !== "campaign" || placement === "home" || placement === "explore");
  const headline = adText(ad.headline, 60), advertiser = adText(ad.advertiser, 40), ctaLabel = adText(ad.ctaLabel, 20);
  if (!/^[a-f\d]{24}$/i.test(id) || !format || !mediaUrl || !headline || !advertiser || !ctaLabel || !placements.length ||
    (format === "video" ? mediaType !== "video/mp4" : !/^image\/(jpeg|png|webp|gif)$/.test(mediaType))) return null;
  return { id, format, advertiser, headline, body: adText(ad.body, 140), ctaLabel, domain: adText(ad.domain, 253), mediaUrl, mediaType, logoUrl: safeHttps(ad.logoUrl), placements: [...new Set(placements)] };
}
/** A malformed campaign is dropped; the rest of the feed still shows. */
export function adFeedFrom(value: unknown): AdFeed {
  const data = record(value);
  if (typeof data.adFree !== "boolean" || !Array.isArray(data.items)) throw new ApiError("Sponsored content could not be loaded.", 502);
  if (data.adFree) return { adFree: true, items: [] };
  const seen = new Set<string>();
  return { adFree: false, items: data.items.flatMap(item => {
    try { const ad = adFrom(item); if (!ad || seen.has(ad.id)) return []; seen.add(ad.id); return [ad]; } catch { return []; }
  }) };
}
export function adLinkFrom(value: unknown): string {
  const url = safeHttps(record(value).url);
  if (!url) throw new ApiError("This promotion did not return a secure link.", 502);
  return url;
}
