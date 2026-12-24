/* The shapes the app expects from the server. Field names match what the
   screens read in web/aurora-runtime.js (hostFrom, personFrom and the
   Native.on handlers), so a renamed field shows up as a type error here. */

export type Role = "sender" | "host";
/* Self-chosen; picks a matching illustration when someone has no photo. */
export type Gender = "female" | "male" | "undisclosed";
export type ServerRole = "user" | "host" | "admin";
export type Verification = "none" | "pending" | "verified" | "rejected";

/** The only location details shared on profiles and in chats. */
export interface PublicLocation { city: string; country: string; }

export interface AutomaticCallInvitation {
  id: string; source: "automatic"; label: "Automatic call invitation";
  host: { id: string; name: string; avatarUrl?: string; city?: string };
  kind: "video"; coinsPerMinute: number; entryFeeCoins: number; requiredCoins: number;
  affordable: boolean; expiresAt: string; status: "pending" | "connected" | "dismissed" | "expired";
  callId?: string | null;
}

export interface HostAgency {
  id: string;
  name: string;
  recruitmentCode: string;
  status: "ACTIVE" | "SUSPENDED";
}
export interface HostAgencyStatus {
  agency: HostAgency | null;
  hostStatus: string;
  isVerifiedHost: boolean;
  eligible: boolean;
  requirements: string[];
  nextStep: "agency" | "application" | "review" | "active";
  /** Personal single-use host invitation; separate from the agency's public ID. */
  joiningCode?: string | null;
  codeType?: "host-invite" | "agency";
  canJoin?: boolean;
}

export interface User {
  id: string;
  name: string;
  role: Role;
  serverRole?: ServerRole;
  city?: string;
  /** Explicit public country, separate from the private phone dialing prefix. */
  country?: string;
  about?: string;
  email?: string;
  avatarUrl?: string;
  avatarKey?: string;
  coverUrl?: string;
  coverKey?: string;
  creatorCardUrl?: string;
  creatorCardKey?: string;
  photos?: { key: string; url: string }[];
  languages?: string[];
  interests?: string[];
  category?: string;
  gender?: Gender;
  adultConfirmed?: boolean;
  onboardingPreference?: "creator" | "member";
  hostStatus?: string;
  isVerifiedHost?: boolean;
  /** The Terms version (YYYY-MM-DD) this account last accepted. */
  termsVersion?: string;
}

export type ReportTarget = "user" | "message" | "post" | "comment" | "call";
export type ReportReason = "spam" | "harassment" | "hate" | "sexual" | "nudity" | "underage" | "violence" | "scam" | "impersonation" | "self_harm" | "other";
export interface ReportInput { targetType: ReportTarget; targetId: string; reason: ReportReason; details?: string }
export interface PlayCatalog {
  enabled: boolean; coinsAllowed: boolean; accountTag: string; premiumProductId: string;
  coinProducts: { productId: string; packId: string; name: string; coins: number; bonusCoins: number; pricePaise: number }[];
}
export interface PlaySettlement { status: "credited" | "already_credited" | "pending"; kind: "coins" | "premium"; coins: number }

/* Returned by login and by GET /me. */
export interface Account {
  user: User;
  balance?: number; // Omitted until the wallet has loaded.
  earned?: number;
  verification: Verification;
  requiresOnboarding: boolean;
}

export interface Session extends Account {
  tokens: import("../session").SessionTokens;
  isNew: boolean;
}

export interface UserPost {
  id: string;
  mediaUrl: string;
  kind: "photo" | "video";
  caption: string;
  createdAt?: string;
  /** Reactions, present on profile post lists. */
  likes?: number;
  comments?: number;
  liked?: boolean;
}

export interface PostComment {
  id: string;
  text: string;
  createdAt?: string;
  user: { id: string; name: string; avatarUrl: string };
}

export interface PostComments {
  id: string;
  comments: PostComment[];
  total: number;
  page: number;
  limit: number;
}

export interface Host {
  id: string;
  name: string;
  role?: Role;
  serverRole?: ServerRole;
  city?: string;
  country?: string;
  category?: string;
  tag?: string;
  languages?: string[];
  age?: number;
  avatarUrl?: string;
  coverUrl?: string;
  /** Independent artwork for discovery cards, separate from the profile cover. */
  creatorCardUrl?: string;
  /** The host's newest video post, played muted on discovery cards; null when they have none. */
  previewVideoUrl?: string | null;
  gender?: Gender;
  ratePerMin?: number;
  entryFee?: number;
  online?: boolean;
  onlineForCalls?: boolean;
  live?: boolean;
  followers?: number;
  top?: boolean;
  isNew?: boolean;
  following?: boolean;
  about?: string;
  verified?: boolean;
  availableForCall?: boolean;
  stream?: HomeStream | null;
}

/** Public member identities that an approved host may contact. */
export interface MemberUsers {
  users: Host[];
  total: number;
  page: number;
  limit: number;
}

export type ProfileDirectoryFilter = "all" | "online";
/** Discoverable User and Host profiles returned in one stable page. */
export interface ProfileDirectory {
  profiles: Host[];
  total: number;
  page: number;
  limit: number;
  filter: ProfileDirectoryFilter;
}

/** Connected, publicly active approved hosts for the host Home tab. */
export interface ActiveHosts {
  hosts: Host[];
  total: number;
  page: number;
  limit: number;
}

/** Public identity and relationship data, never the target's account settings. */
export interface PublicProfile extends Host {
  followingCount: number;
  joined: string;
  interests: string[];
  level?: number;
  crown?: boolean;
  /** Lifetime confirmed gift earnings, in millionths of a Diamond, for approved hosts. */
  lifetimeGiftDiamondUnits?: number;
  /** This person follows the viewer. */
  followsYou?: boolean;
}

export interface PublicPosts {
  posts: UserPost[];
  total: number;
  page: number;
  limit: number;
}

export type ProfileMvpPeriod = "week" | "all";
export interface ProfileMvpSupporter {
  id: string;
  name: string;
  avatarUrl: string | null;
  coins: number;
  serverRole?: "user" | "host";
  verified?: boolean;
}
export interface ProfileMvps {
  id: string;
  period: ProfileMvpPeriod;
  supporters: ProfileMvpSupporter[];
}

export type RelationshipKind = "followers" | "following";
export interface Relationships {
  /** following: you follow them; followsYou: they follow you; canFollow: Follow/Unfollow is allowed. */
  users: (Host & { canViewProfile: boolean; canFollow: boolean; followsYou: boolean })[];
  total: number;
  page: number;
  limit: number;
}

export interface HomeStream {
  id: string;
  hostId: string;
  host?: Host;
  title: string;
  category: string;
  kind: "video" | "audio";
  viewers: number;
  createdAt: string;
  status: string;
}
export interface Mission {
  id: string;
  title: string;
  description: string;
  metric: string;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
  endsAt: string;
}
// For You leaves out followed hosts; New lists the latest hosts first. `country` filters on the server.
export interface HomeQuery { category?: string; q?: string; mode?: "popular" | "instant" | "online" | "following" | "foryou" | "new"; country?: string; page?: number; }
export interface HomeData {
  hosts: Host[];
  stage: Host[];
  featured: Host | null;
  total: number;
  page: number;
  limit: number;
  categories: string[];
  broadcasterCount: number;
  availableCount: number;
  speedMatchEnabled: boolean;
  bonus: Mission | null;
  unreadCount: number;
}
export type NotificationFilterCategory = "all" | "gifts" | "calls" | "follows" | "payments";
export interface AppNotification { id: string; title: string; body: string; read: boolean; createdAt: string; audience: "personal" | "announcements"; category?: import("../notification-preferences").NotificationCategory; event?: string; targetType?: import("../notification-target").NotificationTarget["targetType"]; targetId?: string; actorId?: string; recipientId?: string; expiresAt?: string; actor?: { id: string; name: string; avatarUrl: string }; gift?: { name: string; coverUrl: string; emoji: string; quantity: number; coins: number }; actions?: { followBack?: true; callBack?: true; callKind?: "audio" | "video" }; }
export interface NotificationsQuery { page?: number; limit?: number; q?: string; category?: NotificationFilterCategory; status?: "all" | "unread" | "read"; audience?: "all" | "personal" | "announcements"; since?: string; before?: string; sort?: "newest" | "oldest"; }
export interface NotificationsData { items: AppNotification[]; total: number; unreadCount: number; totalCount: number; page: number; limit: number; filterCategory?: NotificationFilterCategory; hasMore?: boolean; }
export interface NotificationReadPatch { ids?: string[]; all?: true; read: boolean; }
export interface NotificationReadResult { count: number; unreadCount: number; totalCount: number; }
export const OFFICIAL_CHAT_ID = "bingo-live-official";
export const OFFICIAL_CHAT_NAME = "BinzoLive";
export interface OfficialMessage {
  id: string;
  kind: "announcement";
  senderType: "official";
  body: string;
  title?: string;
  createdAt: string;
  read: boolean;
}
export interface OfficialChatData {
  id: typeof OFFICIAL_CHAT_ID;
  name: typeof OFFICIAL_CHAT_NAME;
  official: true;
  verified: true;
  canSend: false;
  messages: OfficialMessage[];
  total: number;
  unreadCount: number;
  hasMore: boolean;
  before: string | null;
}
export type OfficialReadPatch = { ids: string[]; all?: never } | { all: true; ids?: never };
export interface OfficialChatSummary {
  id: typeof OFFICIAL_CHAT_ID;
  name: typeof OFFICIAL_CHAT_NAME;
  official: true;
  verified: true;
  canSend: false;
  lastMessage: Pick<OfficialMessage, "id" | "body" | "createdAt" | "kind" | "senderType"> & { title?: string } | null;
  unread: number;
}
export interface OfficialReadResult { read: true; official: OfficialChatSummary; }
export interface StreamChat { id: string; streamId: string; userId: string; name: string; text: string; createdAt: string; }
export interface StreamCallRequest { id: string; streamId: string; userId: string; name: string; avatarUrl?: string; gender?: Gender | null; status: "pending" | "accepting" | "accepted" | "cancelled" | "declined"; createdAt: string; }
export interface StreamRequests { streamId: string; requests: StreamCallRequest[]; ownRequestId: string | null; count: number; }
export interface StreamPrivateCall { streamId: string; requestId: string; callId: string; peerId: string; initiator: boolean; voice: false; peer: { id: string; name: string; avatarUrl?: string; gender?: Gender | null }; }
export interface StreamReaction { id: string; streamId: string; userId: string; emoji: string; }
/** `animation`: optional transparent VAP versions for the native player; `mediaUrl` stays the playable original. */
export interface Gift { id: string; name: string; emoji: string; coins: number; mediaUrl: string; coverUrl?: string; durationMs?: number; animation?: import("../gifts/protocol").GiftAnimation; }
export interface CoinPack { id: string; name: string; coins: number; pricePaise: number; bonusPercent?: number; badge?: "hot" | "popular"; }
export interface Catalog { gifts: Gift[]; packs: CoinPack[]; paymentsAvailable: boolean; }
export interface PaymentRoutes {
  mode: "SINGLE" | "ROTATION";
  routeChoice: boolean;
  routes: { route: string; pageStyle: string; upiIntent: boolean; takingPayments: boolean; currency: "INR" }[];
}
export interface AppTheme {
  id: string;
  slug: string;
  name: string;
  description: string;
  isPremium: boolean;
  active: boolean;
  isDefault: boolean;
  sortOrder: number;
  mode: "dark" | "light";
  colors: { background: string; surface: string; surfaceElevated: string; text: string; textMuted: string; primary: string; primaryContrast: string; secondary: string; border: string; success: string; danger: string };
  typography: { fontFamily: "system" | "rounded" | "serif" | "mono"; fontScale: number; fontWeight: "400" | "500" | "600"; headingWeight: "600" | "700" | "800" };
}
export interface ThemeCatalog {
  items: AppTheme[];
  selectedThemeId: string;
  premium: { active: boolean; pricePaise: number; currency: "INR"; paymentsAvailable: boolean; purchaseType: "lifetime" };
}
export type Appearance = "dark" | "light" | "system";
export interface PrivacySettings { discoverable: boolean; showActivity: boolean; allowRequests: boolean; }
export interface ProfileSettings {
  profile: { id: string; name: string; bio: string; city: string; country?: string; languages: string[]; maskedPhone: string; countryCode: string; isPhoneVerified: boolean; createdAt: string };
  stats: { fans: number; following: number; giftsSent: number; giftsReceived: number; coinsSent: number; coinsReceived: number };
  /** level 0 means the server did not report one. */
  standing: { level: number; crown: boolean };
  preferences: { pushNotifications: boolean; notificationPreferences: import("../notification-preferences").NotificationPreferences; matchCategory: string | null; appearance: Appearance };
  privacy: PrivacySettings;
  categories: string[];
  capabilities: { pushNotifications: boolean; nativePushRegistered: boolean; nativePushStatus: "registered" | "denied" | "unavailable"; liveAlerts: boolean; earningsAlerts?: boolean; interfaceLanguages: string[]; currency: string };
}
export interface ProfileSettingsPatch { pushNotifications?: boolean; notificationPreferences?: import("../notification-preferences").NotificationPreferencesPatch; matchCategory?: string | null; appearance?: Appearance; languages?: string[]; city?: string; country?: string; }
export interface BlockedUsers { users: Host[]; total: number; page: number; limit: number; }
export type UpiApp = "phonepe" | "gpay" | "paytm";
export type UpiAppsInstalled = Partial<Record<UpiApp, boolean>>;
export type UpiPlatform = "android" | "ios";
export type CoinPaymentMethod = UpiApp | "other" | "hosted";
export interface UpiIntentRouting {
  generic: string;
  apps?: Partial<Record<UpiApp, Partial<Record<UpiPlatform, string>>>>;
}
export interface Purchase { purchaseId: string; merchantOrderId: string; status: string; paymentUrl?: string; kind?: "coins" | "premium"; packId?: string; idempotencyKey?: string; requestedRoute?: string; route?: string; pageStyle?: string; currency?: "INR"; coins?: number; amountPaise?: number; payableAmountPaise?: number; expiresAt?: string; upiIntent?: string; upiIntentRouting?: UpiIntentRouting; isIntentSupported?: boolean; upiPlatform?: UpiPlatform; upiAppsInstalled?: UpiAppsInstalled; }
export interface RtcPayload {
  description?: { type: "offer" | "answer"; sdp: string };
  candidate?: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null; usernameFragment?: string | null };
}
export interface RtcConfig { iceServers: { urls: string[]; username?: string; credential?: string }[]; }

/* Anyone on the other end of a call, chat or missed call. */
export interface Person {
  id: string;
  name: string;
  avatarUrl?: string;
  coverUrl?: string;
  city?: string;
  country?: string;
  level?: number;
  followers?: number;
  coinsSent?: number;
  coinsReceived?: number;
  joined?: string;
}

export interface ChatSummary {
  lastId?: string;
  lastSequence?: number;
  lastOrderAfterSequence?: number;
  canSend?: boolean;
  automatedOnly?: boolean;
  sendDisabledReason?: string;
  id: string;
  user: Host;
  last: string;
  time: string;
  unread: number;
  lastKind: "text" | "image" | "voice" | "gift";
  lastDeleted?: boolean;
  lastDeletedAt?: string;
  lastEdited?: boolean;
  lastEditedAt?: string;
  lastMine: boolean;
  lastAutomated: boolean;
  lastAt: string;
  lastStatus: "sent" | "read";
  hasCalls: boolean;
}

export interface ChatsData {
  chats: ChatSummary[];
  official?: OfficialChatSummary;
  total: number;
  page: number;
  limit: number;
  unreadCount: number;
  unreadConversations: number;
}

/** Immutable catalog and transfer snapshot supplied with a persisted gift receipt. */
export interface ChatGift {
  giftId: string;
  transferId: string;
  name: string;
  emoji: string;
  mediaUrl: string;
  coverUrl?: string;
  coins: number;
  quantity: number;
  durationMs?: number;
}

export interface Message {
  id?: string;
  sequence?: number;
  orderAfterSequence?: number;
  clientId?: string;
  mine: boolean;
  text: string;
  time: string;
  createdAt?: string;
  readAt?: string; // ISO timestamp of the recipient's first confirmed read
  kind?: "text" | "image" | "voice" | "gift";
  gift?: ChatGift;
  imageUrl?: string;
  audioUrl?: string;
  durationMs?: number;
  edited?: boolean;
  editedAt?: string;
  deletedAt?: string;
  deleted?: boolean; // deleted for everyone; only a placeholder remains
  reply?: { id: string; mine: boolean; text: string; image: boolean; voice?: boolean; deleted: boolean };
  automated?: boolean;
  status?: "sent" | "read"; // own messages only: whether the other person has read it
}

export interface MissedCall {
  user: Person & Partial<Host>;
  when: string;
  at?: string; // ISO time the call was placed
  kind: "video" | "voice";
}

export interface CallRecord {
  user: Host;
  time: string;
  at?: string; // ISO time the call was placed
  duration: string;
  coins?: number;
  kind?: "video" | "voice";
  direction?: "incoming" | "outgoing"; // from this account's side
  status?: "ringing" | "accepted" | "ended" | "declined" | "missed";
}

/** Refer a Friend: the account's own code and what its invitations have earned. */
export interface ReferralSummary {
  code: string;
  shareUrl: string;
  rewardCoins: number;
  friendBonusCoins: number;
  applyDays: number;
  friendsJoined: number;
  friendsRewarded: number;
  coinsEarned: number;
  appliedCode: string | null;
  canApplyCode: boolean;
}
export type LeaderboardPeriod = "daily" | "weekly" | "monthly";
/** Creators ranked by the gift coins they received in the period. */
export interface LeaderboardEntry { id: string; name: string; avatarUrl: string; coins: number; rank: number; }
export interface SampleLeaderboardEntry extends LeaderboardEntry { sample: true; }
export interface Leaderboard {
  period: LeaderboardPeriod;
  page: number;
  items: LeaderboardEntry[];
  total: number;
  sampleItems: SampleLeaderboardEntry[];
  sampleTotal: number;
}
export interface Transaction {
  title: string;
  time: string;
  coins: number; // positive for coins in, negative for coins out
  kind: "call" | "gift" | "topup" | "withdrawal" | "reward";
  amountPaise?: number;
  displayAmountPaise?: number; // Zero-coin purchases: negative paid, positive refunded (INR).
  diamondUnits?: number;
  diamondScale?: 1000000;
}

export interface Wallet {
  currency?: "coins" | "diamonds";
  coins: number;
  earningsPaise: number;
  reservedPaise?: number;
  minimumWithdrawalPaise?: number;
  withdrawalsEnabled?: boolean;
  earned?: number;
  rechargePrompt?: RechargePrompt;
  /** Fixed microunits are authoritative; INR value was locked when earned. */
  diamondUnits?: number;
  reservedDiamondUnits?: number;
  diamondScale?: 1000000;
  diamonds?: number;
  reservedDiamonds?: number;
  conversion?: { paisePerDiamond: number };
  hostEarningsPolicy?: HostEarningsPolicy | null;
  hostReward?: HostReward | null;
  /** Regular calls and gifts only; task rewards belong to withdrawals. */
  profileDiamondUnits?: number;
  profileEarningsPaise?: number;
  profileReservedDiamondUnits?: number;
  profileReservedPaise?: number;
  /** Server aggregates, never totals inferred from one page of history. */
  alreadyPaidPaise?: number;
  alreadyPaidDiamondUnits?: number;
  lastPaidAt?: string;
}
export type DiamondStatisticsPeriod = "daily" | "weekly" | "monthly";
export interface DiamondStatistics {
  period: DiamondStatisticsPeriod;
  timeZone: "Asia/Kolkata";
  anchorDate: string;
  startAt: string;
  endAt: string;
  totalDiamondUnits: number;
  diamondScale: 1000000;
  historicalTiming: boolean;
  buckets: { startAt: string; endAt: string; label: string; diamondUnits: number }[];
}
export interface HostEarningsPolicy {
  enabled: true;
  version?: number;
  settingsVersionId?: string;
  settingsVersion?: number;
  hostTdsPercent?: number;
  callBonusAvailable?: boolean;
  bonusExample?: { callDiamonds: number; bonusDiamonds: number; giftDiamonds: number };
  hostWeeklyTargetMinutes: number;
  paisePerDiamond: number;
  periodWeeks?: number;
  shortWeekMakeupEnabled?: boolean;
  activityBasis?: "online_available" | "paid_connected" | "paid_video";
  minimumWithdrawalDiamonds?: number;
  wholeBalanceWithdrawal: boolean;
  hostRules: string;
}
export interface HostReward {
  periodStart: string;
  periodEnd: string;
  weekNumber: number;
  /** Snapshot of this period, independent from subsequently edited policy. */
  periodWeeks?: number;
  shortWeekMakeupEnabled?: boolean;
  activityBasis?: "online_available" | "paid_connected" | "paid_video";
  restart?: { eligible: boolean; periodId: string | null; behindMinutes: number; thresholdMinutes: number; nextPeriodStart: string; pendingDiamonds: number };
  /** Server-resolved weekly copy; absent on the legacy online-hours policy. */
  progressMessage?: string;
  policyLocked?: boolean;
  hoursStartAt?: string;
  weeklyTargetMinutes: number;
  weekMinutes: number[];
  thisWeekMinutes: number;
  thisWeekTargetMinutes: number;
  remainingThisWeekMinutes: number;
  lastWeekMinutes: number;
  pendingDiamonds: number;
  pendingPaise: number;
  status: "pending" | "eligible" | "paid" | "missed";
}
/** Staff-set rule for the low-balance Recharge pop-up on a member's call screen. */
export interface RechargePrompt { enabled: boolean; thresholdCoins: number; lastRechargeCoins: number; delaySeconds: number; repeatSeconds: number; }
/** A host's gift and mission targets, shared with the member in their call. */
export interface CallTargets {
  callId: string; gift: Gift | null; giftCount: number; giftProgress: number; goalCoins: number; earnedCoins: number;
  /** New servers derive progress from committed receipts, ordered per call. */
  progressSource?: "receipts"; revision?: number; updatedAt?: string;
}
export interface CallTargetsInput { giftId: string | null; giftCount: number; giftProgress: number; goalCoins: number; earnedCoins: number; }

export interface Payout {
  id: string;
  amountPaise: number;
  payoutAddress: string;
  status: "pending" | "approved" | "paid" | "rejected" | "held";
  grossAmountPaise?: number;
  tdsPaise?: number;
  netAmountPaise?: number;
  createdAt: string;
  reason?: string;
  payoutReference?: string;
  idempotencyKey?: string;
  diamondUnits?: number;
  diamondScale?: 1000000;
}

export interface Payouts {
  items: Payout[];
  total: number;
  page: number;
  limit: number;
}
export interface PayoutQuoteProof { settingsVersionId: string; kycId: string; netAmountPaise: number; diamondUnits: number; }
export interface PayoutKycInput {
  idempotencyKey: string;
  legalName: string;
  panNumber: string;
  payoutType: "upi" | "bank";
  upiId?: string;
  bankAccountNumber?: string;
  ifsc?: string;
}
export interface PayoutKyc {
  required: boolean;
  kyc: { status: "missing" | "pending" | "verified" | "rejected"; id?: string; ownerId?: string; revision?: number; legalName?: string; panMasked?: string; payoutType?: "upi" | "bank"; payoutAddress?: string; bankLast4?: string; ifsc?: string; reason?: string; createdAt?: string; reviewedAt?: string; };
}
export interface WithdrawalQuote {
  policyVersion: 1 | 2;
  grossAmountPaise: number;
  tdsPaise: number;
  netAmountPaise: number;
  tdsPercent: number;
  diamondUnits: number;
  settingsVersionId?: string;
  kycId?: string;
  payoutAddress: string;
}

export type AdPlacement = "home" | "explore" | "chats" | "call_summary";

/** A sponsored card for a member on the free plan. The destination stays on the server until a counted tap.
 *  A `campaign` is a wide image banner that rotates with others inside the Home and All Creators grids. */
export interface AdCreative {
  id: string;
  format: "banner" | "video" | "campaign";
  advertiser: string;
  headline: string;
  body: string;
  ctaLabel: string;
  domain: string;
  mediaUrl: string;
  mediaType: string;
  logoUrl: string;
  placements: AdPlacement[];
}

export interface AdFeed {
  adFree: boolean;
  items: AdCreative[];
}

export type SupportCategory = "general" | "account" | "coins" | "payments" | "calls" | "gifts" | "technical" | "payouts";
export type SupportStatus = "open" | "in_progress" | "resolved";
export interface SupportMessage {
  id: string;
  ticketId: string;
  body: string;
  senderType: "user" | "staff";
  senderName: string;
  clientMessageId: string;
  createdAt: string;
  sequence?: number;
}
export interface SupportTicket {
  id: string;
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  priority: string;
  requester: { id: string; name: string; role: "user" | "host"; avatar: string | null };
  assignee: { id: string; name: string } | null;
  lastMessage: { body: string; senderType: "user" | "staff"; createdAt: string } | null;
  unreadUser: number;
  unreadStaff: number;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
}
export interface SupportTickets { tickets: SupportTicket[]; page: number; limit: number; total: number; unreadCount: number; }
export interface SupportConversation { ticket: SupportTicket; messages: SupportMessage[]; total: number; hasMore: boolean; before: string | null; }
export interface SupportReceipt { ticket: SupportTicket; message: SupportMessage; }
