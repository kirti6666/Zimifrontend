import { ApiError, request } from "./client";
import { incomingCallFrom } from "./incoming-call";
import { getAppUpdateAuth } from "../app-update-events";
import { getSessionVersion, isSessionTokens, type SessionTokens } from "../session";
import { accountFrom, adFeedFrom, adLinkFrom, blockedUsersFrom, callPrice, callsFrom, hostCallStatusFrom, catalogFrom, chatGiftFrom, chatsFrom, genderOf, homeFrom, hostFrom, idOf, items, messageFrom, messagesFrom, missedFrom, notificationReadFrom, notificationsFrom, paymentRoutesFrom, payoutFrom, payoutsFrom, postFrom, privacyFrom, profileSettingsFrom, publicProfileFrom, publicPostsFrom, profileMvpsFrom, purchaseFrom, record, streamChatFrom, streamFrom, themeFrom, themesFrom, transactionsFrom, validPaymentRoute, verificationOf, walletFrom, commentFrom, commentsFrom } from "./adapters";
import { decodePhoto, ensureSession, uploadAudio, uploadMedia, uploadPhotos } from "./uploads";
import type { Account, AdPlacement, HomeQuery, NotificationsQuery, NotificationReadPatch, PrivacySettings, ProfileSettingsPatch, Role, RtcConfig, RtcPayload, Session, StreamCallRequest, StreamPrivateCall, StreamReaction, StreamRequests, Verification, Wallet } from "./types";
import { approvedHost } from "../host-access";
import { diamondStatisticsFrom, validStatisticsDate } from "./diamond-statistics";
import type { DiamondStatisticsPeriod } from "./types";
import { leaderboardFrom, officialChatFrom, referralFrom } from "./adapters";
import { relationshipsFrom } from "./adapters";
import { payoutKycFrom, withdrawalQuoteFrom } from "./payout-verification";
import { getInstallationId } from "../installation";
import { getAcquisitionContext } from "../acquisition";
import { validPayoutKycInput, validPayoutQuoteProof } from "../payout-verification";
import type { PayoutKycInput, PayoutQuoteProof } from "./types";
import type { PlayCatalog, PlaySettlement, ReportInput } from "./types";
import { PLAY_DISTRIBUTION } from "../distribution";
import { memberUsersFrom, profileDirectoryFrom } from "./adapters";
import { activeHostsFrom, presenceFrom } from "./adapters";
import type { RelationshipKind, Relationships } from "./types";
import type { LeaderboardPeriod, OfficialReadPatch, ProfileDirectoryFilter, ProfileMvpPeriod } from "./types";
import type { HostAgencyStatus } from "./types";
import { automaticInvitationFrom, topupHoldFrom } from "./call-invitations";
import { callTargetsFrom, string } from "./adapters";
import type { CallTargetsInput } from "./types";
import type { SupportCategory, SupportStatus } from "./types";
import { supportConversationFrom, supportReceiptFrom, supportTicketFrom, supportTicketsFrom } from "./support";
import { officialCursor, officialMessageId, officialReadFrom } from "./official";
import { publicLocationFrom } from "./adapters";
import type { PublicLocation } from "./types";

let identity: { id: string; version: number } | undefined;
let pendingProfile: { version: number; promise: Promise<Account> } | undefined;
let pendingProfileWrite: Promise<unknown> | undefined;
let voiceUploadVersion: number | undefined;
const voiceUploads = new Map<string, { to: string; durationMs: number; replyTo?: string; audioKey: string }>();
let photoUploadVersion: number | undefined;
const photoUploads = new Map<string, { to: string; replyTo?: string; fingerprint: string; imageKey: string }>();
function photoFingerprint(source: string) {
  let left = 2166136261, right = 5381;
  for (let index = 0; index < source.length; index++) { const value = source.charCodeAt(index); left = Math.imul(left ^ value, 16777619); right = Math.imul(right, 33) ^ value; }
  return `${source.length}:${left >>> 0}:${right >>> 0}`;
}
const remember = (account: Account) => { identity = { id: account.user.id, version: getSessionVersion() }; return account; };
async function queueProfileWrite<T>(version: number, save: () => Promise<T>): Promise<T> {
  const commit = () => { ensureSession(version); return save(); };
  const write = pendingProfileWrite ? pendingProfileWrite.catch(() => {}).then(commit) : commit();
  pendingProfileWrite = write;
  try { return await write; }
  finally { if (pendingProfileWrite === write) pendingProfileWrite = undefined; }
}
async function savedProfileAccount(response: unknown, version: number): Promise<Account> {
  ensureSession(version);
  pendingProfile = undefined;
  const user = record(response);
  // New servers return the committed owner profile. A successful write must
  // not become a failed save merely because a second network read goes offline.
  if (["user", "host", "admin"].includes(String(user.role)) && typeof user.onboardingStatus === "string")
    return remember(accountFrom({ user }));
  // Older servers return only selected fields, without account authority.
  return api.me(true);
}
async function selfId(): Promise<string> {
  return identity?.version === getSessionVersion() ? identity.id : (await api.me()).user.id;
}
/** Splits an E.164 number at the calling code the person chose; India keeps its stricter mobile check. */
export function phonePayload(phone: string, dialCode?: string): { country_code: string; phone: string } {
  const digits = phone.replace(/[\s()-]/g, "");
  const dial = dialCode ?? (digits.startsWith("+91") ? "+91" : "");
  if (!/^\+[1-9]\d{0,2}$/.test(dial) || !digits.startsWith(dial)) throw new ApiError("Choose your country code, then enter your mobile number.", 400);
  const local = digits.slice(dial.length).replace(/^0+/, "");
  if (dial === "+91" ? !/^[6-9]\d{9}$/.test(local) : !/^[1-9]\d{3,13}$/.test(local) || dial.length - 1 + local.length > 15)
    throw new ApiError(dial === "+91" ? "Enter a valid 10-digit Indian mobile number." : "Enter a valid mobile number.", 400);
  return { country_code: dial, phone: local };
}
function boundedStrings(value: unknown, label: string, min: number, max: number): string[] {
  if (!Array.isArray(value) || value.length < min || value.length > max || value.some(item => typeof item !== "string" || !item.trim() || item.length > 80)) throw new ApiError(`Check your ${label} and try again.`, 400);
  return [...new Set(value.map(item => (item as string).trim()))];
}
const queryString = (query: Record<string, string | number | undefined>) => Object.entries(query).filter(([, value]) => value !== undefined && value !== "").map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`).join("&");

function agencyCodePayload(value: string, joining = false) {
  const agencyCode = value.trim().toUpperCase();
  if (!(joining ? /^BINZO[A-Z0-9]{10}$/ : /^[A-Z0-9]{6,32}$/).test(agencyCode))
    throw new ApiError("Ask your agency for your one-time host joining code. Its public agency ID cannot be used to join.", 400);
  return { agencyCode };
}
function hostAgencyFrom(value: unknown): HostAgencyStatus {
  const data = record(value), agency = data.agency == null ? null : record(data.agency);
  if (!["agency", "application", "review", "active"].includes(String(data.nextStep)) || typeof data.eligible !== "boolean" ||
    !Array.isArray(data.requirements) || data.requirements.some(item => typeof item !== "string") ||
    (agency && (typeof agency.name !== "string" || typeof agency.recruitmentCode !== "string" || !["ACTIVE", "SUSPENDED"].includes(String(agency.status)))) ||
    (data.joiningCode !== undefined && data.joiningCode !== null && (typeof data.joiningCode !== "string" || !/^BINZO[A-Z0-9]{10}$/.test(data.joiningCode))) ||
    (data.codeType !== undefined && (typeof data.codeType !== "string" || !["host-invite", "agency"].includes(data.codeType))) ||
    (data.canJoin !== undefined && typeof data.canJoin !== "boolean"))
    throw new ApiError("Your agency details could not be confirmed. Please try again.", 502);
  return { agency: agency ? { id: idOf(agency), name: agency.name as string, recruitmentCode: agency.recruitmentCode as string, status: agency.status as "ACTIVE" | "SUSPENDED" } : null,
    hostStatus: typeof data.hostStatus === "string" ? data.hostStatus : "none", isVerifiedHost: data.isVerifiedHost === true,
    eligible: data.eligible, requirements: data.requirements as string[], nextStep: data.nextStep as HostAgencyStatus["nextStep"],
    ...(data.joiningCode === undefined ? {} : { joiningCode: data.joiningCode as string | null }),
    ...(data.codeType === undefined ? {} : { codeType: data.codeType as HostAgencyStatus["codeType"] }),
    ...(data.canJoin === undefined ? {} : { canJoin: data.canJoin as boolean }) };
}

export const api = {
  async supportTickets(query: { page?: number; status?: SupportStatus | "all" } = {}) {
    const params = queryString({ page: query.page ?? 1, limit: 20, status: query.status === "all" ? undefined : query.status });
    return supportTicketsFrom(await request("GET", `/support/tickets?${params}`));
  },
  async supportTicket(ticketId: string, before?: string) {
    return supportConversationFrom(await request("GET", `/support/tickets/${encodeURIComponent(ticketId)}${before ? `?before=${encodeURIComponent(before)}` : ""}`), ticketId);
  },
  async createSupportTicket(input: { subject: string; category: SupportCategory; body: string; clientMessageId: string }) {
    return supportReceiptFrom(await request("POST", "/support/tickets", input));
  },
  async sendSupportMessage(ticketId: string, body: string, clientMessageId: string) {
    const receipt = supportReceiptFrom(await request("POST", `/support/tickets/${encodeURIComponent(ticketId)}/messages`, { body, clientMessageId }));
    if (receipt.ticket.id !== ticketId) throw new ApiError("The support reply could not be confirmed. Please try again.", 502);
    return receipt;
  },
  async readSupportTicket(ticketId: string, throughMessageId: string) {
    const data = record(await request("POST", `/support/tickets/${encodeURIComponent(ticketId)}/read`, { throughMessageId }));
    const ticket = supportTicketFrom(data.ticket);
    if (ticket.id !== ticketId) throw new ApiError("The support read status could not be confirmed.", 502);
    return { ticket };
  },
  async updateSupportTicket(ticketId: string, status: "open" | "resolved") {
    const data = record(await request("PATCH", `/support/tickets/${encodeURIComponent(ticketId)}`, { status }));
    const ticket = supportTicketFrom(data.ticket);
    if (ticket.id !== ticketId) throw new ApiError("The support status could not be confirmed.", 502);
    return { ticket };
  },
  async sendOtp(phone: string, _role?: Role, dialCode?: string): Promise<{ expiresIn: number; resendAfter: number; otpLength: number }> {
    const result = await request<{ expiresIn: number; resendAfter?: number; retryAfterSeconds?: number; otpLength?: number }>("POST", "/auth/otp/request", phonePayload(phone, dialCode), { auth: false });
    // Older backend releases use six digits and do not return this field.
    const otpLength = Number.isInteger(result.otpLength) && result.otpLength! >= 4 && result.otpLength! <= 8 ? result.otpLength! : 6;
    return { expiresIn: result.expiresIn, resendAfter: result.resendAfter ?? result.retryAfterSeconds ?? 60, otpLength };
  },
  async verifyOtp(phone: string, code: string, _role?: Role, _signup?: boolean, dialCode?: string): Promise<Session> {
    if (!/^\d{4,8}$/.test(code)) throw new ApiError("Enter the 4 to 8-digit verification code from your message.", 400);
    const installationId = await getInstallationId();
    const acquisition = getAcquisitionContext();
    const response = await request<{ tokens: SessionTokens; user: unknown; isNewUser: boolean; requiresOnboarding: boolean }>("POST", "/auth/otp/verify", { ...phonePayload(phone, dialCode), otp: code, client: "native", ...(installationId ? { installationId } : {}), ...(acquisition ? { acquisition } : {}) }, { auth: false });
    const data = record(response), tokens = data.tokens;
    if (!isSessionTokens(tokens)) throw new ApiError("Sign-in could not be completed. Request a new code and try again.", 502);
    return { ...accountFrom(data), tokens, isNew: response.isNewUser === true };
  },
  async emailAvailable(email: string): Promise<boolean> {
    const result = await request<{ available?: unknown }>("POST", "/auth/email/availability", { email });
    if (typeof result?.available !== "boolean") throw new ApiError("Couldn't check this email. Please try again.", 502);
    return result.available;
  },
  logout: (token?: string) => {
    identity = undefined;
    return request<void>("POST", "/auth/logout", undefined, token ? { auth: false, bearerToken: token, refresh: false } : undefined);
  },
  deactivateAccount: () => request("POST", "/account/deactivate", { confirmed: true }),
  /** Permanent deletion: the server erases the account and signs out every device. */
  deleteAccount: () => request<unknown>("POST", "/account/delete", { confirmed: true }),
  acceptTerms: (version: string) => request<unknown>("POST", "/account/terms", { version }),
  report: (input: ReportInput) => request<unknown>("POST", "/reports", input),
  async playCatalog(): Promise<PlayCatalog> {
    const data = record(await request("GET", "/payments/google-play/catalog"));
    const products = Array.isArray(data.coinProducts) ? data.coinProducts.map(record) : [];
    return {
      enabled: data.enabled === true, coinsAllowed: data.coinsAllowed === true,
      accountTag: typeof data.accountTag === "string" && /^[a-f0-9]{64}$/.test(data.accountTag) ? data.accountTag : "",
      premiumProductId: typeof data.premiumProductId === "string" ? data.premiumProductId : "",
      coinProducts: products.filter(item => typeof item.productId === "string" && typeof item.packId === "string" && Number.isSafeInteger(item.coins))
        .map(item => ({ productId: String(item.productId), packId: String(item.packId), name: typeof item.name === "string" ? item.name : "",
          coins: Number(item.coins), bonusCoins: Number.isSafeInteger(item.bonusCoins) ? Number(item.bonusCoins) : 0, pricePaise: Number(item.pricePaise) || 0 })),
    };
  },
  async settlePlayPurchase(productId: string, purchaseToken: string): Promise<PlaySettlement> {
    const data = record(await request("POST", "/payments/google-play/purchases", { productId, purchaseToken }));
    const status = data.status === "credited" || data.status === "already_credited" || data.status === "pending" ? data.status : "pending";
    return { status, kind: data.kind === "premium" ? "premium" : "coins", coins: Number.isSafeInteger(data.coins) ? Number(data.coins) : 0 };
  },
  /** Followers or following of `ownerId` (default: the signed-in account). */
  async relationships(kind: RelationshipKind, page = 1, ownerId?: string): Promise<Relationships> {
    const version = getSessionVersion(), id = ownerId || await selfId();
    ensureSession(version);
    const result = await request("GET", `/users/${encodeURIComponent(id)}/${kind}?page=${page}&limit=20`);
    ensureSession(version);
    return relationshipsFrom(result, kind);
  },
  async saveCoverPhoto(photo: string): Promise<Account> {
    const version = getSessionVersion();
    decodePhoto(photo);
    // A new document can choose another cover while an older upload finishes.
    // Keep these writes in selection order so the last choice stays saved.
    const save = async () => {
      ensureSession(version);
      const mediaKey = await uploadMedia(photo, "cover", version);
      ensureSession(version);
      const response = await request("PATCH", "/profile", { coverKey: mediaKey });
      return savedProfileAccount(response, version);
    };
    return queueProfileWrite(version, save);
  },
  async saveCreatorCard(photo: string): Promise<Account> {
    const version = getSessionVersion();
    decodePhoto(photo);
    return queueProfileWrite(version, async () => {
      const mediaKey = await uploadMedia(photo, "creator-card", version);
      ensureSession(version);
      const response = await request("PATCH", "/profile", { creatorCardKey: mediaKey });
      return savedProfileAccount(response, version);
    });
  },
  async me(fresh = false): Promise<Account> {
    const version = getSessionVersion();
    if (!fresh && pendingProfile?.version === version) return pendingProfile.promise;
    const promise = request("GET", "/auth/me").then(response => { ensureSession(version); return remember(accountFrom(response)); });
    pendingProfile = { version, promise };
    try { return await promise; } finally { if (pendingProfile?.promise === promise) pendingProfile = undefined; }
  },
  async saveProfile(profile: Record<string, unknown>, onProgress?: (done: number, total: number) => void): Promise<Account> {
    const version = getSessionVersion();
    return queueProfileWrite(version, async () => {
    if (typeof profile.name !== "string" || profile.name.trim().length < 2 || profile.name.trim().length > 100) throw new ApiError("Your name must be between 2 and 100 characters.", 400);
    const onboarding = profile.onboarding === true || Array.isArray(profile.photos);
    if (profile.photos !== undefined && (!Array.isArray(profile.photos) || profile.photos.some(photo => typeof photo !== "string"))) throw new ApiError("Choose valid photos to continue.", 400);
    if (onboarding) {
      if (profile.adultConfirmed !== true) throw new ApiError("Confirm that you are 18 or older to continue.", 400);
      const email = typeof profile.email === "string" ? profile.email.trim() : "";
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError("Enter a valid email address.", 400);
      const gender = genderOf(profile.gender).gender;
      if (!gender) throw new ApiError("Choose Female, Male or Prefer not to say.", 400);
      const details: Record<string, unknown> = {
        email, gender, adultConfirmed: true,
        ...(profile.preferredRole === "creator" || profile.preferredRole === "member" ? { preferredRole: profile.preferredRole } : {}),
      };
      // Legacy clients may still finish a draft that already includes gallery
      // photos and preferences. The two-step flow omits these keys entirely.
      if (Array.isArray(profile.photos)) {
        const languages = boundedStrings(profile.langs ?? profile.languages ?? [], "languages", profile.preferredRole === "creator" ? 1 : 0, 8);
        const interests = boundedStrings(profile.interests ?? [], "interests", 0, 20);
        const sources = profile.photos as string[];
        const existingPhotos = sources.some(source => !source.startsWith("data:")) ? (await api.me()).user.photos ?? [] : [];
        ensureSession(version);
        details.photoKeys = await uploadPhotos(sources, version, onProgress, existingPhotos);
        details.languages = languages;
        details.interests = interests;
        if (typeof profile.category === "string" && profile.category) details.category = profile.category;
      }
      ensureSession(version);
      const response = await request("PATCH", "/auth/profile", {
        name: profile.name.trim(), onboarding: details,
      });
      ensureSession(version);
      return remember(accountFrom(response));
    }
    if (profile.avatar !== undefined) decodePhoto(profile.avatar as string);
    if (profile.cover !== undefined && profile.cover !== null) decodePhoto(profile.cover as string);
    if (profile.city !== undefined && (typeof profile.city !== "string" || profile.city.length > 100)) throw new ApiError("Keep your location under 100 characters.", 400);
    if (profile.country !== undefined && (typeof profile.country !== "string" || profile.country.length > 100)) throw new ApiError("Keep your country under 100 characters.", 400);
    if (profile.about !== undefined && (typeof profile.about !== "string" || profile.about.length > 500)) throw new ApiError("Keep your introduction under 500 characters.", 400);
    const media: { avatarKey?: string; coverKey?: string | null } = {};
    const total = Number(profile.avatar !== undefined) + Number(profile.cover !== undefined && profile.cover !== null);
    let done = 0;
    if (total) onProgress?.(done, total);
    if (profile.avatar !== undefined) { media.avatarKey = await uploadMedia(profile.avatar as string, "avatar", version); onProgress?.(++done, total); }
    if (profile.cover === null) media.coverKey = null;
    else if (profile.cover !== undefined) { media.coverKey = await uploadMedia(profile.cover as string, "cover", version); onProgress?.(++done, total); }
    ensureSession(version);
    const response = await request("PATCH", "/profile", { name: profile.name.trim(), ...(typeof profile.city === "string" ? { city: profile.city.trim() } : {}), ...(typeof profile.country === "string" ? { country: profile.country.trim() } : {}), ...(typeof profile.about === "string" ? { bio: profile.about.trim() } : {}), ...genderOf(profile.gender), ...media });
    return savedProfileAccount(response, version);
    });
  },
  async updateLocation(location: PublicLocation): Promise<PublicLocation> {
    const version = getSessionVersion();
    let value: PublicLocation;
    try { value = publicLocationFrom(location); }
    catch { throw new ApiError("Your city and country could not be detected. Please try again.", 400); }
    return queueProfileWrite(version, async () => {
      const response = await request("PATCH", "/profile/location", value);
      ensureSession(version);
      return publicLocationFrom(response);
    });
  },
  async myPosts() {
    const version = getSessionVersion(), id = await selfId();
    ensureSession(version);
    const response = await request("GET", `/users/${encodeURIComponent(id)}/posts`);
    ensureSession(version);
    return { posts: items(response).map(postFrom) };
  },
  async createPost(photo: string, caption: string) {
    const version = getSessionVersion();
    if (typeof caption !== "string" || caption.length > 2000) throw new ApiError("Keep your caption under 2,000 characters.", 400);
    decodePhoto(photo);
    const account = await api.me();
    ensureSession(version);
    if (account.user.serverRole !== "user" && !approvedHost(account)) throw new ApiError("Verify your account before publishing photos.", 403);
    const mediaKey = await uploadMedia(photo, "post", version);
    ensureSession(version);
    const response = await request("POST", "/posts", { caption: caption.trim(), kind: "photo", mediaKey });
    ensureSession(version);
    return postFrom(response);
  },
  deletePost: (id: string) => request("DELETE", `/posts/${encodeURIComponent(id)}`),
  async likePost(id: string, liked: boolean) {
    const data = record(await request("POST", `/posts/${encodeURIComponent(id)}/like`, { liked }));
    if (typeof data.liked !== "boolean" || typeof data.likes !== "number") throw new ApiError("Your like could not be confirmed. Try again.", 502);
    return { liked: data.liked, likes: Math.max(0, Math.floor(data.likes)) };
  },
  async postComments(id: string, page = 1) { return commentsFrom(await request("GET", `/posts/${encodeURIComponent(id)}/comments?page=${page}&limit=20`), id); },
  async addPostComment(id: string, text: string) { return commentFrom(await request("POST", `/posts/${encodeURIComponent(id)}/comments`, { text: text.trim() })); },
  deletePostComment: (id: string, commentId: string) => request("DELETE", `/posts/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`),
  async hostAgency(): Promise<HostAgencyStatus> { return hostAgencyFrom(await request("GET", "/hosts/agency")); },
  async verifyAgencyCode(code: string): Promise<HostAgencyStatus> { return hostAgencyFrom(await request("POST", "/hosts/verify-agency-code", agencyCodePayload(code))); },
  async joinAgency(code: string): Promise<HostAgencyStatus> { return hostAgencyFrom(await request("POST", "/hosts/activate", agencyCodePayload(code, true))); },
  async submitVerification(details: Record<string, unknown>): Promise<{ status: Verification }> {
    const displayName = typeof details.name === "string" ? details.name.trim() : "";
    const bio = typeof details.bio === "string" ? details.bio.trim() : "";
    if (displayName.length < 2 || bio.length < 20) throw new ApiError("Add your display name and an introduction of at least 20 characters to apply as a creator.", 400);
    const languages = boundedStrings(details.languages ?? details.langs, "languages", 1, 10);
    const agency = await api.hostAgency();
    if (!agency.agency) throw new ApiError("Join your agency with your one-time host joining code before submitting your host application.", 400);
    const application = await request<{ status: string }>("POST", "/hosts/application", { displayName, bio, languages });
    return { status: verificationOf(application.status) };
  },
  async setPresence(online: boolean, visible: boolean) {
    const raw = record(await request("PATCH", "/safety", { onlineForCalls: online, allowRequests: online, showActivity: online, discoverable: visible }));
    const data = privacyFrom(raw);
    return { online: raw.onlineForCalls === false ? false : data.allowRequests && data.showActivity, visible: data.discoverable };
  },
  async presence() { const raw = record(await request("GET", "/safety")); const data = privacyFrom(raw); return { online: raw.onlineForCalls === false ? false : data.allowRequests && data.showActivity, visible: data.discoverable }; },
  async profileSettings() { return profileSettingsFrom(await request("GET", "/account/settings")); },
  /** Live Online/Offline for up to 50 people on screen (an open profile or chat). */
  async peerPresence(ids: string[]) {
    const version = getSessionVersion();
    if (!ids.length || ids.length > 50 || ids.some(id => !/^[a-f\d]{24}$/i.test(id))) throw new ApiError("Invalid online status request.", 400);
    const result = await request("GET", `/users/presence?ids=${ids.map(encodeURIComponent).join(",")}`);
    ensureSession(version);
    return presenceFrom(result);
  },
  async publicProfile(id: string) {
    const profile = publicProfileFrom(await request("GET", `/users/${encodeURIComponent(id)}`));
    if (profile.id !== id) throw new ApiError("This profile could not be loaded. Try again.", 502);
    return profile;
  },
  async publicPosts(id: string, page = 1) { return publicPostsFrom(await request("GET", `/users/${encodeURIComponent(id)}/posts?page=${page}&limit=12`)); },
  async profileMvps(id: string, period: ProfileMvpPeriod) {
    if (period !== "week" && period !== "all") throw new ApiError("Choose a valid top supporters period.", 400);
    try {
      const result = profileMvpsFrom(await request("GET", `/users/${encodeURIComponent(id)}/mvps?period=${period}`));
      if (result.id !== id || result.period !== period) throw new ApiError("Top supporters could not be loaded. Try again.", 502);
      return result;
    } catch (error) {
      // Keep mixed-version development installs usable while the new backend
      // route rolls out. A real profile 404 uses "User not found" and is not
      // hidden; only the old router's exact missing-route response is empty.
      if (error instanceof ApiError && error.status === 404 && error.message === "Route not found")
        return { id, period, supporters: [] };
      throw error;
    }
  },
  async notificationPost(id: string) {
    const version = getSessionVersion();
    const raw = record(await request("GET", `/posts/${encodeURIComponent(id)}`));ensureSession(version);
    const ownerId = idOf(raw.userId);
    if (!/^[a-f\d]{24}$/i.test(ownerId)) throw new ApiError("This post could not be opened.", 502);
    return { ownerId, post: postFrom(raw) };
  },
  async saveProfileSettings(input: ProfileSettingsPatch) {
    return queueProfileWrite(getSessionVersion(), async () => profileSettingsFrom(await request("PATCH", "/account/settings", input)));
  },
  async savePrivacy(input: Partial<Pick<PrivacySettings, "discoverable" | "showActivity">>) { return privacyFrom(await request("PATCH", "/safety", input)); },
  async blockedUsers(page = 1) { return blockedUsersFrom(await request("GET", `/users/blocked?page=${page}&limit=20`)); },
  setBlocked: (id: string, blocked: boolean) => request<void>(blocked ? "POST" : "DELETE", `/users/${encodeURIComponent(id)}/block`, blocked ? {} : undefined),
  async home(query: HomeQuery = {}) { return homeFrom(await request("GET", `/home?${queryString({ ...query, limit: 20 })}`)); },
  async memberUsers(q = "", page = 1) {
    if (typeof q !== "string" || q.length > 100 || !Number.isSafeInteger(page) || page < 1 || page > 10000)
      throw new ApiError("Enter a name or user ID and try again.", 400);
    return memberUsersFrom(await request("GET", `/users/search?audience=members&q=${encodeURIComponent(q.trim())}&page=${page}&limit=20`));
  },
  async profileDirectory(q = "", page = 1, filter: ProfileDirectoryFilter = "all") {
    if (typeof q !== "string" || q.length > 100 || !Number.isSafeInteger(page) || page < 1 || page > 10000 ||
      (filter !== "all" && filter !== "online")) throw new ApiError("Enter a name or user ID and try again.", 400);
    return profileDirectoryFrom(await request("GET", `/users/search?audience=all&q=${encodeURIComponent(q.trim())}&page=${page}&limit=20&filter=${filter}`));
  },
  async activeHosts(q = "", page = 1) {
    if (typeof q !== "string" || q.length > 80 || !Number.isSafeInteger(page) || page < 1 || page > 1000)
      throw new ApiError("Enter a host name and try again.", 400);
    const result = activeHostsFrom(await request("GET", `/home?mode=active&q=${encodeURIComponent(q.trim())}&page=${page}&limit=20`));
    if (result.page !== page || result.limit !== 20) throw new ApiError("Active hosts could not be loaded. Please try again.", 502);
    return result;
  },
  async matchHost(category?: string) { const result = record(await request("GET", `/home/match${category ? `?category=${encodeURIComponent(category)}` : ""}`)); return { host: hostFrom(result.host) }; },
  async notifications(query?: NotificationsQuery) {
    const ownerId = await selfId();
    return notificationsFrom(await request("GET", query ? `/notifications?${queryString({ limit: 20, ...query })}` : "/notifications?limit=100"), ownerId);
  },
  async readNotifications(ids: string[]) { await request("POST", "/notifications/read", { ids }); return api.notifications(); },
  async updateNotificationRead(input: NotificationReadPatch) { return notificationReadFrom(await request("POST", "/notifications/read", input)); },
  async officialChat(before?: string) {
    if (before !== undefined && !officialCursor(before)) throw new ApiError("Refresh Binzo Team Chat and try again.", 400);
    const version = getSessionVersion(), data = await request("GET", `/chats/official/thread?${queryString({ teamChat: 1, before, limit: 50 })}`);
    ensureSession(version);return officialChatFrom(data);
  },
  async readOfficialChat(input: OfficialReadPatch) {
    if (!(input.all === true && input.ids === undefined) && !(input.all === undefined && Array.isArray(input.ids) && input.ids.length > 0 && input.ids.length <= 100 && input.ids.every(officialMessageId) && new Set(input.ids).size === input.ids.length)) throw new ApiError("Open Binzo Team Chat to mark messages read.", 400);
    const version = getSessionVersion(), data = await request("POST", "/chats/official/thread/read?teamChat=1", input.all === true ? { all: true } : { ids: input.ids });
    ensureSession(version);return officialReadFrom(data);
  },
  registerPushDevice: async (token: string, notificationProtocol?: "binzo.push.v1") => {
    const ownerVersion = getSessionVersion(), installationId = await getInstallationId();
    ensureSession(ownerVersion);
    const version = Number(getAppUpdateAuth().appVersionCode);
    return request<void>("POST", "/notifications/devices", { token, platform: "android", ...(installationId ? { installationId } : {}), ...(notificationProtocol === "binzo.push.v1" ? { notificationProtocol } : {}), ...(Number.isSafeInteger(version) && version > 0 ? { appVersionCode: version } : {}) });
  },
  async catalog() {
    const version = getSessionVersion();
    let loading = true;
    const incomplete = () => new ApiError("The gift catalog could not be loaded completely. Try again.", 502);
    const readGifts = async () => {
      const gifts = new Map<string, unknown>();
      let pageLimit = 100;
      // The public catalog has no total. Read through its final short page;
      // filtering malformed prices happens only after raw pagination finishes.
      for (let page = 1; page <= 1000; page++) {
        ensureSession(version);
        if (!loading) throw incomplete();
        const data = record(await request("GET", `/gifts?limit=${pageLimit}${page > 1 ? `&page=${page}` : ""}`));
        ensureSession(version);
        if (!loading) throw incomplete();
        const rows = items(data), limit = data.limit === undefined ? pageLimit : data.limit;
        if (!Number.isInteger(limit) || Number(limit) < 1 || Number(limit) > 100 || rows.length > Number(limit) ||
            (page > 1 && limit !== pageLimit) || (data.page !== undefined && data.page !== page)) throw incomplete();
        pageLimit = Number(limit);
        const previousSize = gifts.size;
        for (const row of rows) {
          const id = idOf(record(row));
          if (!id) throw incomplete();
          gifts.set(id, row);
        }
        if (rows.length < Number(limit)) return { items: [...gifts.values()] };
        // A stale/repeating server page must not loop or appear complete.
        if (gifts.size === previousSize) throw incomplete();
      }
      throw incomplete();
    };
    try {
      const [gifts, packs] = await Promise.all([readGifts(), request("GET", "/coins/packs")]);
      ensureSession(version);
      return catalogFrom(gifts, packs);
    } finally { loading = false; }
  },
  rtcConfig: () => request<RtcConfig>("GET", "/calls/ice-servers"),
  async beautyAuth(userAgent?: string) {
    const data = record(await request("POST", "/facebetter/auth", userAgent === undefined ? undefined : { userAgent }));
    if (typeof data.licenseToken !== "string" || !data.licenseToken.trim() || data.licenseToken.length > 128 * 1024) {
      throw new ApiError("Beauty effects could not be started. Please try again.", 502);
    }
    return { licenseToken: data.licenseToken };
  },
  /** License for the native Android SDK, bound to the app package rather than the WebView origin. */
  async beautyAuthAndroid() {
    const data = record(await request("POST", "/facebetter/auth/android"));
    if (typeof data.licenseToken !== "string" || !data.licenseToken.trim() || data.licenseToken.length > 128 * 1024) {
      throw new ApiError("Beauty effects could not be started. Please try again.", 502);
    }
    return { licenseToken: data.licenseToken };
  },
  async stream(streamId: string) { return streamFrom(await request("GET", `/streams/${encodeURIComponent(streamId)}`)); },
  async streamMessages(streamId: string) { return items(await request("GET", `/streams/${encodeURIComponent(streamId)}/messages?limit=50`)).map(streamChatFrom).reverse(); },
  async startStream(input: { title: string; category: string; kind?: "video" | "audio" }) {
    const version = getSessionVersion();
    const stream = streamFrom(await request("POST", "/streams", input));
    try {
      ensureSession(version);
      await request("POST", `/streams/${encodeURIComponent(stream.id)}/join`);
      return await api.stream(stream.id);
    } catch (error) {
      if (getSessionVersion() === version) await api.endStream(stream.id).catch(() => {});
      throw error;
    }
  },
  async joinStream(streamId: string) {
    const version = getSessionVersion();
    try { await request("POST", `/streams/${encodeURIComponent(streamId)}/join`); ensureSession(version); return await api.stream(streamId); }
    catch (error) { if (getSessionVersion() === version) await api.leaveStream(streamId).catch(() => {}); throw error; }
  },
  leaveStream: (streamId: string) => request<void>("POST", `/streams/${encodeURIComponent(streamId)}/leave`),
  async endStream(streamId: string): Promise<void> {
    const version = getSessionVersion();
    try { await request<void>("PUT", `/streams/${encodeURIComponent(streamId)}/end`); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      ensureSession(version);
      // A lost success response may leave the host retrying an already ended room.
      // Confirm ownership and terminal status; permission errors still propagate.
      const stream = await api.stream(streamId);
      if (stream.status === "ended" || stream.status === "terminated") {
        const userId = await selfId();
        ensureSession(version);
        if (stream.hostId === userId) return;
      }
      throw error;
    }
  },
  async sendStreamMessage(streamId: string, text: string) { return streamChatFrom(await request("POST", `/streams/${encodeURIComponent(streamId)}/messages`, { text })); },
  streamRequests: (streamId: string) => request<StreamRequests>("GET", `/streams/${encodeURIComponent(streamId)}/requests`),
  requestStreamCall: (streamId: string) => request<StreamRequests>("POST", `/streams/${encodeURIComponent(streamId)}/requests`, {}),
  updateStreamRequest: (streamId: string, id: string, action: "cancel" | "decline") => request<StreamCallRequest>("POST", `/streams/${encodeURIComponent(streamId)}/requests/${encodeURIComponent(id)}/${action}`, {}),
  acceptStreamRequest: (streamId: string, id: string) => request<StreamPrivateCall>("POST", `/streams/${encodeURIComponent(streamId)}/requests/${encodeURIComponent(id)}/accept`, {}),
  reactToStream: (streamId: string) => request<StreamReaction>("POST", `/streams/${encodeURIComponent(streamId)}/reactions`, {}),
  async hosts() { return { hosts: items(await request("GET", "/hosts?limit=100")).map(hostFrom) }; },
  async chats(page = 1) { const id = await selfId(); return chatsFrom(await request("GET", `/chats?teamChat=1${page === 1 ? "" : `&page=${page}`}`), id); },
  async readAllChats() {
    const data = record(await request("POST", "/chats/read-all", {}));
    if (!Number.isSafeInteger(data.updated) || Number(data.updated) < 0 || typeof data.readAt !== "string") throw new ApiError("The read status could not be confirmed. Refresh your conversations.", 502);
    return { updated: data.updated as number, readAt: data.readAt };
  },
  async thread(withId: string, knownIds?: string[]) { const id = await selfId(); const known = knownIds?.filter(id => /^[a-f\d]{24}$/i.test(id)).slice(-200); return messagesFrom(await request("GET", `/chats/${encodeURIComponent(withId)}?markRead=0${known?.length ? `&knownIds=${encodeURIComponent(known.join(","))}` : ""}`), id); },
  async readChatMessages(withId: string, messageIds: string[]) {
    if (!Array.isArray(messageIds) || !messageIds.length || messageIds.length > 100 || messageIds.some(id => !/^[a-f\d]{24}$/i.test(id)))
      throw new ApiError("The visible messages could not be marked read.", 400);
    const requested = new Set(messageIds), data = record(await request("POST", `/chats/${encodeURIComponent(withId)}/read`, { messageIds: [...requested] }));
    if (!Number.isSafeInteger(data.updated) || Number(data.updated) < 0 || Number(data.updated) > requested.size || typeof data.readAt !== "string" || !Number.isFinite(Date.parse(data.readAt)) ||
      !Array.isArray(data.messageIds) || data.messageIds.some(id => typeof id !== "string" || !requested.has(id)) || new Set(data.messageIds).size !== data.messageIds.length)
      throw new ApiError("The read status could not be confirmed. Please try again.", 502);
    return { updated: data.updated as number, readAt: data.readAt, messageIds: data.messageIds as string[] };
  },
  async missedCalls() { const id = await selfId(); return missedFrom(await request("GET", "/calls?limit=100"), id); },
  async callHistory() { const id = await selfId(); return callsFrom(await request("GET", "/calls?limit=100"), id); },
  async callState(callId: string): Promise<{ callId: string; status: "ringing" | "accepted" | "ended" | "declined" | "missed"; connection?: { peerId: string; voice: boolean; rate?: number; entryFee?: number; feeHoldSeconds?: number }; coins?: number; reason?: "out_of_coins" | "switch" | "host_unavailable" }> {
    const version = getSessionVersion(), self = await selfId(); ensureSession(version);
    const call = record(await request("GET", `/calls/${encodeURIComponent(callId)}`)); ensureSession(version);
    const caller = idOf(call.callerId), callee = idOf(call.calleeId), status = call.status;
    if (idOf(call) !== callId || !caller || !callee || caller === callee || (caller !== self && callee !== self) ||
      typeof status !== "string" || !["ringing", "accepted", "ended", "declined", "missed"].includes(status))
      throw new ApiError("This call's status could not be confirmed. Please try again.", 502);
    const paid = typeof call.coinsPerMinute === "number" && Number.isSafeInteger(call.coinsPerMinute) && call.coinsPerMinute > 0;
    const charged = typeof call.coinsCharged === "number" && Number.isSafeInteger(call.coinsCharged) && call.coinsCharged >= 0;
    const reason = call.endReason;
    return { callId, status: status as "ringing" | "accepted" | "ended" | "declined" | "missed",
      ...(status === "accepted" && caller === self && (call.kind === "audio" || call.kind === "video")
        ? { connection: { peerId: callee, voice: call.kind === "audio", ...callPrice(call) } } : {}),
      ...(paid && charged ? { coins: call.coinsCharged as number } : {}),
      ...(reason === "out_of_coins" || reason === "switch" || reason === "host_unavailable" ? { reason } : {}) };
  },
  async notificationCall(id: string) {
    const version = getSessionVersion();
    const raw = await request<unknown>("GET", `/calls/${encodeURIComponent(id)}/incoming`);ensureSession(version);
    return incomingCallFrom(raw, id);
  },
  async incomingCalls() {
    const version = getSessionVersion(), self = await selfId(); ensureSession(version);
    const data = record(await request("GET", "/calls/incoming")); ensureSession(version);
    if (!Array.isArray(data.calls)) throw new ApiError("Incoming calls could not be checked.", 502);
    const seen = new Set<string>();
    return data.calls.slice(0, 50).flatMap(raw => {
      const call = incomingCallFrom(raw);
      if (!call || call.recipientId !== self || seen.has(call.callId)) return [];
      seen.add(call.callId); return [call];
    });
  },
  async transactions() { return transactionsFrom(await request("GET", "/wallet/transactions")); },
  async referral() { return referralFrom(await request("GET", "/referrals/me")); },
  async applyReferral(code: string) { return referralFrom(await request("POST", "/referrals/apply", { code })); },
  async leaderboard(period: LeaderboardPeriod, page = 1) {
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000)
      throw new ApiError("Choose a valid leaderboard page.", 400);
    // The Google Play build shows only real rankings, never sample scores.
    const query = queryString({ period, limit: 50, includeSamples: PLAY_DISTRIBUTION ? undefined : "true", page: page === 1 ? undefined : page });
    return leaderboardFrom(await request("GET", `/leaderboard/creators?${query}`), period, page);
  },
  async wallet(): Promise<Wallet> { return walletFrom(await request("GET", "/wallet")); },
  async diamondStatistics(period: DiamondStatisticsPeriod, date?: string) {
    if (!["daily", "weekly", "monthly"].includes(period) || (date !== undefined && !validStatisticsDate(date)))
      throw new ApiError("Choose a valid statistics period and date.", 400);
    const data = diamondStatisticsFrom(await request("GET", `/wallet/diamond-statistics?${queryString({ period, date })}`));
    if (data.period !== period || date !== undefined && data.anchorDate !== date)
      throw new ApiError("Your diamond statistics could not be confirmed. Try again.", 502);
    return data;
  },
  async automaticCallInvitation(active = false) { return automaticInvitationFrom(await request(active ? "GET" : "POST", active ? "/calls/automatic-invitation/active" : "/calls/automatic-invitation", active ? undefined : {})); },
  async dismissAutomaticInvitation(id: string) { return automaticInvitationFrom(await request("POST", `/calls/automatic-invitation/${encodeURIComponent(id)}/dismiss`, {})); },
  async connectAutomaticInvitation(id: string, expectedCoinsPerMinute: number, expectedEntryFeeCoins: number) {
    if (![expectedCoinsPerMinute, expectedEntryFeeCoins].every(value => Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000))
      throw new ApiError("Review this invitation's current call price before connecting.", 400);
    const call = record(await request("POST", `/calls/automatic-invitation/${encodeURIComponent(id)}/connect`, { expectedCoinsPerMinute, expectedEntryFeeCoins }));
    if (!idOf(call) || !idOf(call.calleeId) || call.source !== "automatic" || idOf(call.automaticInvitationId) !== id || call.hostInitiated === true)
      throw new ApiError("The automatic invitation could not be connected safely. Please check your call history.", 502);
    if (!["ringing", "accepted"].includes(String(call.status))) throw new ApiError("This invitation's call has ended. Choose another host when you are ready.", 409, "INVITATION_CALL_ENDED");
    if (Number(call.coinsPerMinute || 0) !== expectedCoinsPerMinute || Number(call.entryFeeCoins || 0) !== expectedEntryFeeCoins)
      throw new ApiError("This invitation's call price changed. Review the current price before connecting.", 409, "CALL_PRICE_CHANGED");
    return { callId: idOf(call), to: idOf(call.calleeId), voice: false, invitationId: id, connected: call.status === "accepted", ...callPrice(call) };
  },
  async callTargets(callId: string) { return callTargetsFrom(await request("GET", `/calls/${encodeURIComponent(callId)}/targets`)); },
  async setCallTargets(callId: string, targets: CallTargetsInput) { return callTargetsFrom(await request("PUT", `/calls/${encodeURIComponent(callId)}/targets`, targets)); },
  async holdIncomingForTopup(callId: string) { return topupHoldFrom(await request("POST", `/calls/${encodeURIComponent(callId)}/topup-hold`, {}), callId); },
  async reviewIncomingTopup(callId: string) {
    const data = record(await request("GET", `/calls/${encodeURIComponent(callId)}`));
    if (idOf(data) !== callId || data.hostInitiated !== true) throw new ApiError("This incoming call could not be verified.", 409);
    return { callId, ringing: data.status === "ringing" && typeof data.expiresAt === "string" && Date.parse(data.expiresAt) > Date.now(),
      ...(typeof data.topupHoldUntil === "string" ? { until: data.topupHoldUntil } : {}), ...callPrice(data) };
  },
  async startCall(to: string, voice: boolean) { const call = await request("POST", "/calls", { calleeId: to, kind: voice ? "audio" : "video" }); const callId = idOf(call); if (!callId) throw new ApiError("The call could not be started.", 502); return { callId }; },
  async acceptCall(callId: string) {
    const call = record(await request("POST", `/calls/${encodeURIComponent(callId)}/accept`));
    const peerId = idOf(call.callerId);
    if (idOf(call) !== callId || call.status !== "accepted" || !peerId)
      throw new ApiError("The accepted call could not be verified. Please try again.", 502);
    const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
    const early = call.earlyEnds === undefined ? undefined : record(call.earlyEnds);
    return { peerId, voice: call.kind === "audio", ...callPrice(call), ...(early ? {
      earlyEnds: { today: count(early.today), limit: count(early.limit), penaltyCoins: count(early.penaltyCoins) },
    } : {}) };
  },
  async hostCallStatus() { return hostCallStatusFrom(await request("GET", "/calls/host-status")); },
  async saveHostCallRate(rateCoinsPerMinute: number) {
    if (!Number.isSafeInteger(rateCoinsPerMinute) || rateCoinsPerMinute < 1 || rateCoinsPerMinute > 1000000) throw new ApiError("Choose a valid user call price.", 400);
    return hostCallStatusFrom(await request("PATCH", "/calls/host-status", { rateCoinsPerMinute }));
  },
  async setVisibleDuringCalls(on: boolean) { const data = record(await request("PATCH", "/safety", { visibleDuringCalls: on })); return { on: data.visibleDuringCalls !== false }; },
  declineCall: (callId: string) => request<void>("POST", `/calls/${encodeURIComponent(callId)}/end`),
  endCall: (callId: string, _reason?: string) => request<void>("POST", `/calls/${encodeURIComponent(callId)}/end`),
  // Staff verification calls for host applicants: staff place the call and send the offer.
  acceptVerificationCall: (callId: string) => request<void>("POST", `/verification-calls/${encodeURIComponent(callId)}/accept`),
  endVerificationCall: (callId: string) => request<void>("POST", `/verification-calls/${encodeURIComponent(callId)}/end`),
  verificationSignal: (callId: string, signal: RtcPayload) => request<void>("POST", `/verification-calls/${encodeURIComponent(callId)}/signal`, signal),
  async sendGift(to: string, gift: string, _coins: number, callId?: string, streamId?: string, idempotencyKey?: string): Promise<{ id: string; coins: number; callId?: string; scope?: "call" | "stream" | "chat"; createdAt?: string; message?: import("./types").Message | null; giftDetails?: import("./types").Gift & { transferId: string; quantity: number } }> {
    if (!/^[a-f\d]{24}$/i.test(gift) || !idempotencyKey || !/^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey)) throw new ApiError("Choose a gift from the current server catalog. No coins were spent.", 400);
    const receipt = record(await request("POST", "/gifts/send", { recipientId: to, giftId: gift, quantity: 1, ...(callId ? { callId } : {}), ...(streamId ? { streamId } : {}), idempotencyKey }));
    if (!idOf(receipt) || typeof receipt.coins !== "number" || !Number.isSafeInteger(receipt.coins) || receipt.coins < 0) throw new ApiError("The gift confirmation could not be read. Retry to check this same gift.", 502);
    let message: import("./types").Message | undefined;
    if (receipt.message && typeof receipt.message === "object" && !Array.isArray(receipt.message)) {
      const raw = record(receipt.message), normalized = messageFrom(raw, idOf(raw.senderId));
      if (normalized.id && normalized.kind === "gift" && normalized.gift?.transferId === idOf(receipt) && normalized.gift.coins === receipt.coins && idOf(raw.recipientId) === to) message = normalized;
    }
    const rawSnapshot = receipt.giftSnapshot && typeof receipt.giftSnapshot === "object" && !Array.isArray(receipt.giftSnapshot) ? record(receipt.giftSnapshot) : undefined;
    const snapshot = message?.gift ?? (rawSnapshot ? chatGiftFrom({ ...rawSnapshot, giftId: idOf(receipt.giftId) || gift, transferId: idOf(receipt), coins: receipt.coins, quantity: receipt.quantity ?? 1 }) : undefined);
    const giftDetails = snapshot ? { id: snapshot.giftId, transferId: snapshot.transferId, name: snapshot.name, emoji: snapshot.emoji, mediaUrl: snapshot.mediaUrl, ...(snapshot.coverUrl ? { coverUrl: snapshot.coverUrl } : {}), coins: snapshot.coins, quantity: snapshot.quantity, ...(snapshot.durationMs !== undefined ? { durationMs: snapshot.durationMs } : {}) } : undefined;
    // A confirmed transfer must not become a failed send if a subsequent wallet
    // read loses its connection. The bridge refreshes the balance independently.
    return { id: idOf(receipt), coins: receipt.coins, ...(idOf(receipt.callId) ? { callId: idOf(receipt.callId), scope: "call" as const } : idOf(receipt.streamId) ? { scope: "stream" as const } : {}), ...(string(receipt.createdAt) ? { createdAt: string(receipt.createdAt) } : {}), ...(message ? { message } : receipt.message === null ? { message: null } : {}), ...(giftDetails ? { giftDetails } : {}) };
  },
  async chatPhotoUrl(to: string, id: string): Promise<string> {
    const version = getSessionVersion();
    const data = record(await request("GET", `/chats/${encodeURIComponent(to)}/messages/${encodeURIComponent(id)}/photo`));
    ensureSession(version);
    if (typeof data.url !== "string" || data.url.length > 8192 || !/^https:\/\/[^\s"'<>\\]+$/.test(data.url)) throw new ApiError("This photo does not have a secure download address.", 502);
    try {
      const url = new URL(data.url);
      if (url.hostname && !url.username && !url.password && !url.hash) return url.href;
    } catch {}
    throw new ApiError("This photo does not have a secure download address.", 502);
  },
  /** Uploads a chat photo into the sender's own folder, then sends it. */
  setChatActivity: (withId: string, active: boolean) => request("POST", "/chats/activity", { with: withId, active }),
  /** Ephemeral composer presence. The server relays it to this peer without storing it. */
  setChatTyping: (withId: string, typing: boolean) => request("POST", "/chats/typing", { with: withId, typing }),
  async sendPhotoMessage(to: string, photo: string, replyTo?: string, clientId?: string) {
    const version = getSessionVersion();
    decodePhoto(photo);
    if (photoUploadVersion !== version) { photoUploads.clear(); photoUploadVersion = version; }
    const previous = clientId ? photoUploads.get(clientId) : undefined, fingerprint = clientId ? photoFingerprint(photo) : "";
    if (previous && (previous.to !== to || previous.replyTo !== replyTo || previous.fingerprint !== fingerprint)) throw new ApiError("This photo belongs to an earlier send. Choose it again to send a new message.", 409);
    const imageKey = previous?.imageKey ?? await uploadMedia(photo, "chat", version);
    ensureSession(version);
    if (clientId && !previous) {
      if (photoUploads.size >= 100) photoUploads.delete(photoUploads.keys().next().value!);
      photoUploads.set(clientId, { to, replyTo, fingerprint, imageKey });
    }
    const message = record(await request("POST", `/chats/${encodeURIComponent(to)}`, { imageKey, ...(replyTo ? { replyTo } : {}), ...(clientId ? { clientId } : {}) }));
    return { id: idOf(message), reply: messageFrom(message, idOf(message.senderId)).reply ?? null,
      ...(typeof message.createdAt === "string" ? { createdAt: message.createdAt } : {}),
      ...(Number.isSafeInteger(message.sequence) && Number(message.sequence) > 0 ? { sequence: Number(message.sequence) } : {}) };
  },
  async sendVoiceMessage(to: string, audio: string, durationMs: number, clientId: string, replyTo?: string) {
    const version = getSessionVersion();
    if (!Number.isInteger(durationMs) || durationMs < 500 || durationMs > 120000) throw new ApiError("Voice messages must be between half a second and two minutes.", 400);
    if (typeof clientId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(clientId)) throw new ApiError("Record a new voice message and try again.", 400);
    if (voiceUploadVersion !== version) { voiceUploads.clear(); voiceUploadVersion = version; }
    const previous = voiceUploads.get(clientId);
    if (previous && (previous.to !== to || previous.durationMs !== durationMs || previous.replyTo !== replyTo)) throw new ApiError("This voice recording belongs to an earlier send. Record a new message.", 409);
    const audioKey = previous?.audioKey ?? await uploadAudio(audio, version);
    ensureSession(version);
    // Keep only uploaded keys, never recording bytes. A lost send response can
    // retry the same object and clientId without producing another upload.
    if (!previous) {
      if (voiceUploads.size >= 100) voiceUploads.delete(voiceUploads.keys().next().value!);
      voiceUploads.set(clientId, { to, durationMs, replyTo, audioKey });
    }
    const data = record(await request("POST", `/chats/${encodeURIComponent(to)}`, { audioKey, durationMs, clientId, ...(replyTo ? { replyTo } : {}) }));
    ensureSession(version);
    const message = messageFrom(data, idOf(data.senderId));
    // A replay can acknowledge a successfully sent message that another device
    // has since deleted. Finalize that tombstone instead of retrying forever.
    if (!message.id || (!message.deleted && (message.kind !== "voice" || !message.audioUrl || !Number.isInteger(message.durationMs) || Number(message.durationMs) < 500 || Number(message.durationMs) > 120000))) throw new ApiError("The voice message confirmation could not be read. Retry this recording to check its delivery.", 502);
    return message;
  },
  editMessage: async (to: string, id: string, text: string) =>
    record(await request("PATCH", `/chats/${encodeURIComponent(to)}/messages/${encodeURIComponent(id)}`, { text })),
  /** `everyone` wipes your own message for both people; otherwise it leaves only your own view. */
  deleteMessage: async (to: string, id: string, everyone: boolean) =>
    record(await request("DELETE", `/chats/${encodeURIComponent(to)}/messages/${encodeURIComponent(id)}?for=${everyone ? "everyone" : "me"}`)),
  /** Returns the text as delivered: the server hides phone numbers and abusive words. */
  async sendMessage(to: string, text: string, callId?: string, replyTo?: string, clientId?: string) {
    const message = record(await request("POST", `/chats/${encodeURIComponent(to)}`, { text, ...(callId ? { callId } : {}), ...(replyTo ? { replyTo } : {}), ...(clientId ? { clientId } : {}) }));
    // A quoted message may have changed while this send was in flight. Carry
    // the server's current quote (or its absence) back to the optimistic UI.
    return { id: idOf(message), text: typeof message.text === "string" ? message.text : text, reply: messageFrom(message, idOf(message.senderId)).reply ?? null,
      ...(typeof message.createdAt === "string" ? { createdAt: message.createdAt } : {}),
      ...(Number.isSafeInteger(message.sequence) && Number(message.sequence) > 0 ? { sequence: Number(message.sequence) } : {}) };
  },
  async follow(id: string, on: boolean) {
    const data = record(await request("POST", `/users/${encodeURIComponent(id)}/follow`, { following: on }));
    if (typeof data.following !== "boolean") throw new ApiError("Your follow preference could not be confirmed. Try again.", 502);
    return { following: data.following };
  },
  async paymentRoutes() { return paymentRoutesFrom(await request("GET", "/payments/routes")); },
  async checkout(packId: string, idempotencyKey: string, route?: string) {
    if (route !== undefined && !validPaymentRoute(route)) throw new ApiError("Choose a valid payment method.", 400);
    return purchaseFrom(await request("POST", "/coins/purchase", { packId, idempotencyKey, ...(route ? { route } : {}) }));
  },
  async verifyPurchase(merchantOrderId: string) { return purchaseFrom(await request("POST", "/coins/purchase/verify", { merchantOrderId })); },
  async defaultTheme() { return themeFrom(record(await request("GET", "/themes/default", undefined, { auth: false })).theme); },
  async themes() { return themesFrom(await request("GET", "/themes")); },
  async selectTheme(themeId: string) { return themesFrom(await request("PATCH", "/themes/preference", { themeId })); },
  async checkoutPremium(idempotencyKey: string, route?: string) {
    if (route !== undefined && !validPaymentRoute(route)) throw new ApiError("Choose a valid payment method.", 400);
    return purchaseFrom(await request("POST", "/themes/premium/purchase", { idempotencyKey, ...(route ? { route } : {}) }));
  },
  async verifyPremium(merchantOrderId: string) { return purchaseFrom(await request("POST", "/themes/premium/verify", { merchantOrderId })); },
  async payouts(page = 1) {
    if (!Number.isInteger(page) || page < 1 || page > 1000) throw new ApiError("Choose a valid withdrawal history page.", 400);
    return payoutsFrom(await request("GET", `/wallet/withdrawals?page=${page}&limit=20`));
  },
  async payoutKyc() { return payoutKycFrom(await request("GET", "/wallet/payout-kyc")); },
  async restartHostReward(periodId: string, idempotencyKey: string, expectedPendingDiamonds: number) {
    if (!/^[a-f\d]{24}$/i.test(periodId) || !/^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey) || !Number.isSafeInteger(expectedPendingDiamonds) || expectedPendingDiamonds < 0) throw new ApiError("Review the current reward period before restarting.", 400);
    const receipt = record(await request("POST", "/wallet/reward-restart", { periodId, idempotencyKey, expectedPendingDiamonds, confirmed: true }));
    if (receipt.periodId !== periodId || receipt.idempotencyKey !== idempotencyKey || !/^[a-f\d]{24}$/i.test(String(receipt.restartId)) ||
      typeof receipt.nextPeriodStart !== "string" || !Number.isFinite(Date.parse(receipt.nextPeriodStart)) ||
      receipt.cancelledPendingDiamonds !== expectedPendingDiamonds)
      throw new ApiError("Your restart could not be confirmed. Refresh your reward progress or retry the same request.", 502);
    return { periodId, idempotencyKey, restartId: String(receipt.restartId), nextPeriodStart: receipt.nextPeriodStart,
      cancelledPendingDiamonds: Number(receipt.cancelledPendingDiamonds) };
  },
  async submitPayoutKyc(input: PayoutKycInput) {
    if (!validPayoutKycInput(input)) throw new ApiError("Check your legal name, PAN and payout details.", 400);
    const { idempotencyKey, legalName, panNumber, payoutType } = input;
    return payoutKycFrom(await request("POST", "/wallet/payout-kyc", { idempotencyKey, legalName: legalName.trim(), panNumber, payoutType,
      ...(payoutType === "upi" ? { upiId: input.upiId } : { bankAccountNumber: input.bankAccountNumber, ifsc: input.ifsc }) }));
  },
  async withdrawalQuote(amountPaise: number) {
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new ApiError("Check your withdrawal amount.", 400);
    return withdrawalQuoteFrom(await request("GET", `/wallet/withdrawal-quote?amountPaise=${amountPaise}`));
  },
  async requestPayout(amountPaise: number, payoutAddress: string, idempotencyKey: string, quote?: PayoutQuoteProof) {
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || typeof payoutAddress !== "string" ||
      payoutAddress.trim().length < 3 || payoutAddress.trim().length > 200 || typeof idempotencyKey !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey) || (quote !== undefined && !validPayoutQuoteProof(quote, amountPaise))) {
      throw new ApiError("Check your withdrawal amount and payout address.", 400);
    }
    return payoutFrom(await request("POST", "/wallet/withdraw", { amountPaise, payoutAddress: payoutAddress.trim(), idempotencyKey, ...(quote ? { quote } : {}) }));
  },
  async ads() { return adFeedFrom(await request("GET", "/ads")); },
  async adImpression(id: string, placement: AdPlacement) {
    const data = record(await request("POST", `/ads/${encodeURIComponent(id)}/impression`, { placement }));
    return { counted: data.counted === true, servable: data.servable !== false };
  },
  /** The server counts the tap and only then reveals where it leads. */
  async adClick(id: string, placement: AdPlacement) { return adLinkFrom(await request("POST", `/ads/${encodeURIComponent(id)}/click`, { placement })); },
  async claimAward(task: string): Promise<Wallet> { await request("POST", `/missions/${encodeURIComponent(task)}/claim`); return api.wallet(); },
};
