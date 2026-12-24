# Working on this app

This is a React Native app (Expo SDK 57). The Aurora interface itself is a
self-contained web bundle rendered in a `react-native-webview`, which is what
keeps it identical to the original Next.js version.

## Where things live

- `App.tsx` / `index.js` — the React Native shell. Keep it thin: WebView,
  safe-area handling, the `data-theme` bridge to the native status bar, and
  passing messages to `src/bridge.ts`.
- `src/` — all server access: `api/endpoints.ts`, `api/types.ts`,
  `api/realtime.ts`, `bridge.ts`, `session.ts`, `config.ts`. See `docs/API.md`.
- Mandatory Android updates gate the WebView in `src/app-update*`. Native build
  identity, download verification and system installation stay outside the web
  bridge. Preserve the updater plugin and signing key; bump the real Android
  version code for each release. See `docs/APP_UPDATES.md` and `docs/NATIVE_UPDATES.md`.
- `web/` — the actual UI. `aurora-runtime.js` renders every screen by assigning
  HTML strings, styled by `aurora.css`.
- `web/flat.css` — the final shared design layer: a pure white canvas, no box,
  text or filter shadows, and 10px corners on every element except its round
  list: the bordered 44px Back button and the close/more buttons beside it,
  every call button, avatars and switches are always circles. Keep that list in
  step with `ROUND` in `scripts/flat-corners.cjs`. Lines never get rounded
  ends: dividers, single-side borders, tab and navigation underlines and
  edge-to-edge surfaces (the post feed, page shells) and country flags keep square
  corners via the straight list in `web/flat.css`, mirrored by `STRAIGHT` in
  `scripts/flat-corners.cjs`. Headers sit on the page without a divider line,
  and settings rows have no dividers.
  Account themes customize accents and typography while keeping the white canvas.
  Private-chat text bubbles are a scoped exception: use 18px exposed corners
  and 4px joining corners on the sender's side of consecutive messages. Standalone
  emoji messages have no bubble background and break text-bubble groups. Seen
  labels use the server's original read timestamp and age in place while visible.
  The chat-message reference uses `.zc-thread-reference`: a subtle static history
  pattern, inline message times, day-only separators, neutral call cards, and no
  per-message avatars. Keep its composer capsule and circular actions as scoped
  corner exceptions; retain theme colors and light/dark readability.
  The reference coin-package geometry is a scoped exception: `.zw-reference`
  keeps the three-column cards, gold coin artwork and rounded pills. It follows
  the active account theme and Dark Mode using shared color tokens, including
  the purchase button. Never force a black canvas, pink palette or glow on Coins.
  All navigation Back buttons use `backButton`: the same bordered 44px circle,
  centered 21px Android-style left arrow, and theme surface/ink colours, including Search, Chats,
  Notifications, camera, beauty and media overlays. Screen slot classes only
  position them; do not add size, colour, border or icon overrides. Keep their
  full touch area inside the screen and safe-area bounds.
- Posts: `web/post-create.js` is a separate New post page (`create-post`
  view) that keeps its draft for the session. Tapping a profile photo opens
  `web/post-view.js`, a vertical feed like other photo apps, starting at that
  post: author row, the whole photo, a heart (tap it, or double-tap the photo
  to like with a large heart), comments in a sheet (add; authors delete their
  own and the post owner deletes any), caption with "more", relative time and
  more posts as you scroll. Likes update at once and roll back if the server
  refuses; the server hides phone numbers and abuse in comments.
- Dark Mode is a Settings toggle remembered on the device (`zimi.darkMode` in
  localStorage, `ZimiThemes.dark()`/`setDark()` in `web/themes.js`). It swaps
  the palette to black and keeps the theme's accent; the native status bar
  follows `data-theme`/`data-canvas`. Style with tokens (`--canvas`,
  `--surface`, `--raised`, `--ink`, `--muted`, `--line`), never hard-coded
  white or near-black, so both modes work.
- Keep the visual hierarchy restrained: 20px mobile gutters, 24px/600 page
  titles, 18px/600 section headings, 14px body copy and 12px metadata. Use accent
  for primary actions and selection; navigation/metadata are neutral. Profiles
  share a compact neutral cover fallback and unboxed stats, with no eyebrow.
- Motion uses brief press feedback and 180ms content fades. Avoid bounce,
  floating decoration, confetti, animated navigation chrome and list reveals.
  The launch logo fades and rises gently into place, then fades out once the
  first screen is ready. Finish its introduction before exiting, without an
  artificial loading timer, rings or zoom. Respect reduced-motion settings.
- `web/profile.js` / `web/profile.css` ? Profile & Settings. Use authenticated
  account summaries for identity, counts and preferences; never copy sample
  balances, VIP levels or host ratings into production.
- `web/icons.css` / `web/icons.js` — icon motion. Icons from the `I`/`hi`/`ci`/`zi`
  helpers carry `data-icon`; a press plays that icon's animation (and continues it
  when the screen redraws). Add new icons through a helper and give them an
  animation in `icons.css`; inline SVGs get no motion. Loops are only for things
  waiting on the person (unread bell, ringing call, empty states, gifting).
- `web/admin.html` — the desktop-only admin console. Self-contained; never part
  of the phone app. `npm run build:web` also copies it to `dist/admin/` for
  previews (skip with `INCLUDE_ADMIN=0`); `npm run build:admin` builds the
  production copy into `admin-site/dist/`. See `docs/ADMIN.md`.
- `assets/aurora.html` and `assets/aurora-bundle.js` — **generated** app build
  (demo off); `dist/index.html` is the preview build (demo on). Never edit
  them; edit `web/` and run `npm run build:web`.

## Rules that matter

- Live streaming is temporarily disabled. Keep the web release flag
  `ZIMI_LIVE_STREAMING_ENABLED` and native `LIVE_STREAMING_ENABLED` off; retain
  private video/voice calling. Hide stream discovery, broadcasts, links and
  queues, and route creator availability through the 1:1 call setup.
- The Home header follows the user's reference: Following, Explore, For You
  and New tabs in place of the app name (the selected one larger and bold),
  then Search and the notification inbox bell with its unread dot. The creator
  leaderboard and Home trophy are temporarily hidden by
  `ZIMI_CREATOR_LEADERBOARD_ENABLED`. The
  feeds map to the server's `mode`: Following
  = `following`, Explore = `popular` (default), For You = `foryou` (hosts not
  followed yet), New = `new` (latest host activations first, falling back to
  account creation). Following, Explore and For You rank highest lifetime gifts
  plus paid call Coins first, then newest hosts, before pagination. Under the header, country
  chips: Popular and India only for now (`country=India`), hidden on
  Following. The right-aligned coin pill shows the authenticated member's
  balance and opens Add coins directly via its plus button. Show the exact
  number through 99,999, then use K on Home. The square-card two-column grid loads the next page
  automatically near the bottom, without a Load more button. Keep loaded cards
  stable, one page request in flight, and an explicit retry after errors; stop
  at the server's final page or an empty/non-growing page. There is
  no featured card, section title or category chips. An approved host's
  availability is a floating "Go online"/"Online" button at the bottom right of
  Home, where the reference has its LIVE button. Use the selected theme's
  colors. Filter hosts on the server before pagination.
- Approved hosts use the same Following, Explore, For You and New Home feeds as
  members. Search is the shared, server-paginated public profile directory for
  both account roles. Its reference layout uses the shared Back button, filled search
  field, All/Online pills, and unboxed avatar rows with the photo and name only:
  no account ID or Online/Offline text (the user removed them). The green avatar
  dot marks online profiles, the Online pill lists only them, and presence stays
  in the row's accessible description. Recent contains only profiles this account opened from Search
  during the current session, is bounded to eight entries, and clears on logout
  or account change. Hide it while searching or filtering Online. Never seed
  recent identities or invent numeric public IDs. Include offline profiles in
  All; retain server privacy/block filtering and distinguish member and host
  identities when opening profiles. Search field and pills are scoped
  geometry exceptions: 36px painted field with 11px corners, 30px filter chips
  with 7px corners, and invisible 44px touch areas. Rows use 48px avatars and
  green online indicators. A missing photo shows the default profile
  (`person-fill`, shared with Notifications): a visible neutral circle (ink 9%
  light, 22% dark) holding a head-and-shoulders figure (ink 30%/56%) whose
  shoulders run into the circle's edge, never a flat-cut bust or a near-white
  circle lost on the canvas. Keep light/dark and account themes.
- Host discovery lists (Home grid and All Creators) use the square photo card
  `homeTile` in `web/home.js`, matching the user's reference: an Online tag in
  the photo's top-left corner, then the name with the country flag (India as a
  rectangular CSS flag, other countries as the system flag emoji, never a
  circle; a name the country list doesn't know stays text). The server sends
  the country a host chose, else their phone number's (`countryOf` in the
  backend), so flags and the India chip work for hosts who left it blank. Then
  a round video call button that is always active
  (never disabled, whatever the host's status; `homeCall` explains when a call
  can't start). No price, tagline or avatar on the card, and no Chat buttons.
  Ads sit inside the host grids (Home and All Creators), never above the hosts.
  Campaign banners (ad format `campaign`, from the user's reference) rotate
  after the first two rows (`HOME_CAMPAIGN_AFTER` = 4 hosts): a full-width 11:3
  picture with its text drawn in, position dots, a small "Ad" label that opens
  About this ad, native swipe, auto-advance every 4.5s (held while touched,
  focused, hovered, off screen or hidden; never with reduced motion), a counted
  view per slide and a counted tap (`zaCampaigns` in `web/ads.js`). Sponsored
  cards (banner/video) follow ten hosts (`HOME_AD_AFTER`). A shorter grid keeps
  both below its hosts.
- Explore includes all approved, active, discoverable hosts regardless of their
  Online choice, app connection or call availability. Approval, blocks and
  discovery privacy are filtered on the server before ranking and pagination.
  Home cards show each host's real presence (`h.on`: Online or Offline), like
  profiles, chats, Search and All Creators; never show an offline host as Online
  (Google Play deceptive-behaviour policy, decided 2026-12-24). A saved
  `onlineForCalls: true` alone never makes an offline app Online, and an explicit
  false remains an Offline override for older payloads. Staff-created hosts stay
  out of every discovery list (Home, Search, posts, leaderboard samples) until
  their first OTP sign-in; the server filters them (`discoverableHostFilter`).
  Members may still
  manually call an approved Offline host from a profile or chat. Approval, blocks
  and Coins remain server checks. New screens read `h.on` for presence and
  `h.available` for call permission; those two values have different meanings.
- Open public profiles, chat headers and inbox rows use `web/peer-presence.js`
  with `src/peer-presence.ts`: watch at most 50 displayed peers, refresh every
  five seconds while foregrounded and immediately on resume/reconnect. Reads
  are scoped to the session, document and displayed peers. Failed reads retain
  the current status; inaccessible omitted peers have an unknown/hidden badge.
  Update badge nodes without replacing chat history, composer or unread state.
- Public profiles and private chat headers show saved city and country for both
  members and hosts. The chat subtitle is one fixed-height line: Typing takes
  priority, then saved city/country, then Online/Offline when location is absent.
  Fade changed text briefly, respect reduced motion, and keep the chat viewport
  and composer stable. `src/public-location-device.ts` asks once per account whether
  to share that public location, then uses foreground device permission and one
  bounded sample. Android requests coarse location only; iOS uses When In Use.
  Reverse geocoding stays on-device; send only city/country to authenticated
  `PATCH /profile/location`, never coordinates, street, district or postcode.
  `src/public-location.ts` scopes work to account/session/document and refreshes
  after sign-in/onboarding and on foreground return, at most once per 30 minutes
  after success. Denial never blocks access or prompts repeatedly. Edit profile's
  Use device location is the explicit retry. Stop sampling on background; preserve
  manual profile drafts and chat history, composer, typing and scroll on updates.
  Never infer chat/profile location from a phone country or Home flag fallback.
- The bottom tabs are Home, Chat, Profile and Settings (the chat route remains
  `chats`). Explore is removed; old Explore routes resolve to Home. `all-creators`
  (from the Home empty state) is a detail page with Back and no bottom tabs.
  While the creator leaderboard is hidden, `board` resolves to Home.
  Profile and Settings are separate screens;
  Settings owns the full wallet card and also links to Add coins.
- Shared tab geometry lives in `web/navigation.css`: 58px content bar, 44px
  button targets and zero outer margins. Native `SafeAreaView` owns system
  insets; `data-native-safe-area` prevents a second web bottom inset. Standalone
  browsers add their bottom inset once. Do not add extra height in `flat.css`.
- Safe-area insets everywhere: use `var(--safe-top)`, `var(--safe-right)`,
  `var(--safe-bottom)` and `var(--safe-left)` (defined in `web/aurora.css`), never
  `env(safe-area-inset-*)`. They are 0 inside the app, where the native
  `SafeAreaView` already pads and newer Android WebViews still report the insets
  (that doubled the space under bottom bars and above top bars); standalone
  browsers get the device insets once. `scripts/test-safe-area.cjs` checks this.
- The Profile tab uses the same `web/public-profile.js` layout and authenticated
  public-profile reads as other users' profiles, with Edit profile, avatar/cover
  upload and own-photo actions. Keep its bottom tabs and owner-only controls;
  public gallery publishing still requires current approved creator access.
- Settings follows the simple reference layout: no visible header or Back button
  on the root Settings tab, compact profile, balance card and one compact list
  of plain icon/title rows. Keep its accessible heading and bottom tabs; detail
  pages retain Back. Use 16px gutters, a 56px avatar, the wallet card from the
  user's reference and 48px menu rows. The 72px card leads with a 36px coin
  (members) or a faceted gem in the theme accent (hosts, `zpGemIcon`), then the
  muted 12px label over the 24px bold ink balance. On the right sits a 38px golden
  pill: #FFD246 to #F6A603, bold #3A2600 text, a leading + (Add coins) or ₹
  (Withdraw, hidden from the button name), no border or shadow. It is golden on
  every theme and in Dark Mode (a scoped exception to the accent rule). Members see "Refer a
  Friend & Earn 1,000 Coins" first; all host states omit Coin promotions. The Dark
  Mode switch follows General. Account, Payments, Privacy & Terms and General open their
  detailed options; Appearance & Theme lives under General. Call availability,
  Match & Speed Pulse and Notifications & Alerts are not settings items (hosts
  go online from Home; notification preferences open from the inbox). Anywhere
  in Settings, including the detail rows, keep only titles, icons and status
  controls: no search box, category chips, theme banners, section headings,
  helper subtitles, divider lines or decorative footer.
- Refer a Friend & Earn (`web/referral.js`, view `refer`, server-owned rewards):
  the Settings row opens a detail page (Back, no bottom tabs) with the member's
  code, Copy, Share invite (native share sheet), how it works, counts and, while
  the account may still use one, a friend's-code form whose refusals show beside
  the field (`referral.error`). A friend gets 100 coins for using a code; the
  inviter gets 1,000 when that friend's first coin purchase is confirmed. Two
  promotions, both only after `data.referral` arrives from the server: a Home
  pop-up for members (never host accounts) at most once a day per account, and a
  card under the call toolbar one minute into a member's video call, for eight
  seconds, once per call, never over the camera preview or the call controls;
  its Invite opens the share sheet over the running call. The design preview
  shows the pop-up and card only with `?promo=refer`.
- There are no refresh buttons or refresh icons. Screens reload with pull to
  refresh (`web/pull-refresh.js`): register a screen with
  `ZimiPullRefresh.register(view,{refresh,busy})`. The indicator is the
  platform-default round spinner: it follows the finger, spins while `busy()`
  is true (at least briefly, at most 15s) and then shrinks away. Error states
  keep a text Retry/Try again button.
- Received automated messages carry a visible "Automated message" label in the
  thread and an "Automated:" prefix in the inbox preview (`web/chats.js`); never
  present an automated message as typed by the host (Google Play, 2026-12-24).
  Real incoming foreground `chat.message` events show a tappable top banner
  (`web/chat-banner.js`) for members and hosts, with the server's public sender
  name/avatar, text or media preview, and a reply icon that opens the composer.
  Reply preserves saved drafts and never sends or marks a message read itself.
  Do not infer online status from a welcome: approved offline hosts participate.
  Never show/replay these previews in the matching open conversation, during a
  call, after backgrounding or across account changes. Banners never mark read.
  The updated popup reference uses a compact 64px card with a 42px avatar,
  name/time, preview and optional real gift artwork. Its 18px corners are a
  scoped exception. Live, authenticated follow/like/comment/gift events may
  share the popup; never fetch/replay notification history to create one.
  Deduplicate a gift's notice, transfer and chat copies by transfer ID, respect
  saved notification preferences, and never duplicate incoming-call UI.
- The Notifications reference uses a centered heading, category pills
  (All/Gifts/Calls/Followers/Payments), and only Today/Yesterday/Last Week
  activity groups (everything before yesterday is Last Week; unread items are
  not promoted to a group and carry no pink dot or other unread mark) with real
  avatars and gift snapshots when supplied. The header
  contains only Back and the centered title; the user explicitly removed the
  three-dot menu. Do not restore an overflow or replacement filter button.
  Category filtering belongs before server pagination. The inbox has no Load
  more button: like Home, Search and Chats, scrolling near the end loads the
  next page (`ZnInfinite` and the `#zn-next` sentinel in `web/notifications.js`).
  It keeps one page request in flight and waits for an explicit Retry after a
  failed page. Nothing loads while the app is hidden or offline, a read update
  is saving, or a search is pending. Paging stops at the server's last page or
  at a page with no new notification IDs. For older servers that omit
  `filterCategory`, retain the server cursor, filter each fetched page, and
  keep loading pages this way until exhausted; never label a partial scan as
  empty or show an unfiltered total as a category count. Payments includes actual
  transaction events only, never creator earnings reminders. Do not fabricate
  Follow back or Call back actions from incomplete availability/relationship data.
  Match the user's dark reference board (2026-12-23): 16px bold centered title,
  30px category chips (14px side padding, 8px corners) that scroll to the screen
  edge, 16px bold group headings, 60px rows with 44px avatars (neutral
  silhouettes) and 44px gift tiles, and 14px ink activity copy with inline 12px
  muted times. Rows read as sentences: known person events use the reference
  wording ("started following you", "tried to video call you", naming the call
  kind only when the server supplies it), and the full stop is visual
  (`.zn-stop`) so the heading text stays the server's words. System rows show
  solid ink glyphs on a raised circle (wallet for payments, trophy for earnings
  alerts, update, bell). Back stays the shared bordered circle, not the
  reference's bare chevron. Explicit optional server `actions` metadata enables
  Follow back/Call back controls (102px wide, 92px below 360px, 30px tall, 7px
  visible corners, 44px touch areas); existing follow/call endpoints still
  authorize the action.
  Missing metadata keeps legacy notices navigable without inventing a CTA.
- Tapping a notification about another person (message, gift, call, follow,
  like, comment, creator online), in the tray or the Notifications inbox, opens
  that person's profile (`notificationPerson` in `src/notification-target.ts`,
  `znPerson` in `web/notifications.js`), including a still-ringing call. The body
  of an in-app message preview also opens the sender's profile. Explicit Answer,
  Decline and Reply controls retain their respective call or chat actions;
  keep the full-screen call UI unchanged. Account, update, Team Chat and support
  notices without an associated person keep their own screens. Opening a
  profile must preserve a ringing or connected call without accepting or ending it.
- Private-chat history loads use `markRead=0`; acknowledge only visible incoming
  message IDs through `chat.read` while that conversation is in the foreground.
  Scrolling away, backgrounding or switching peers must not mark unseen messages.
  Keep message/media nodes, caret and scroll anchors stable during live updates;
  show the New messages control when someone is reading older history.
  Native Android and Expo notification presentation both suppress the matching
  foreground account/conversation, rechecking before display. Background history
  requests never change which conversation owns that suppression.
- Chat includes a default, verified, read-only **Binzo Team Chat** for every
  sender and host, including hosts awaiting approval. It contains only official
  updates, rules, regulations and announcements published by the Binzo owner.
  The server targets each post to everyone, hosts or senders; never retain rows
  across an authenticated account-role change or merge a fresh audience snapshot
  with older rows. Keep Team Chat pinned in All and show it in Unread only when
  needed. Settings > Help & support remains the separate private support center;
  support messages never appear in Team Chat or as a separate Chat-list row.
  New clients negotiate Team Chat with `teamChat=1` on its inbox/thread/read
  requests so unmarked installed clients retain their legacy support flow. Its
  legacy identity is `bingo-live-official`; it is not a callable user, creator,
  gift recipient or sign-in account. Verification comes from the server identity,
  never from a matching display name.
- Chats has no "Online now" strip. Its tabs: All and Unread list conversations;
  Calls lists call history (`data.calls`: voice/video, direction, status) and
  Missed calls lists missed calls with Call back. Call rows use the full-width
  conversation row and open the other person's profile. When a call ends, is
  declined or is missed, the bridge re-reads both lists in the background.
  A conversation also shows the account's calls with that person at their time
  (`zcCallBubble` in `web/chats.js`, from `data.calls`): outgoing on the right,
  incoming on the left, with the duration or how it ended (missed in red). They
  are not messages: no menu, reply or read ticks. Messages and gifts sent during
  a call stay in that call's feed (`callFeedMessage` in `web/aurora-runtime.js`,
  also while the call is minimized): never the chat list preview, thread or
  unread count. The server keeps them with their `callId` and leaves them out of
  chat history; a conversation that only ever had call messages is not listed.
- Approved hosts may message any member or another approved host at any time;
  members message approved hosts. Approved hosts may also call any member by
  voice or video at any time (there is no member permission switch), and can
  Follow members back. The member pays the host's rate after answering, with
  no entry fee, on the `incoming` ring screen; blocks still stop calls. See
  `docs/POLICIES.md`.
- Incoming calls share one stage (`ringStage` in `web/aurora-runtime.js`) for
  hosts (`ring`) and members (`incoming`): the caller's photo washes the top,
  ripples around the avatar, a live dot in the "Incoming video call" chip, a red
  Decline and a call-green Answer (#16a34a on every theme, also on the native
  lock-screen activity and the startup surface) with a halo. Hosts get "Decline
  with a message" (three one-tap replies; members are never charged). Calls
  must ring while the app is closed: `BinzoFirebaseMessagingService` posts the
  ring inside FCM's own service window, and `web/call-alerts.js` ("Allow these
  so you never miss a call") lists every step a call needs and opens each
  one: notifications, the account's own Calls switch, Android 14 full-screen
  access, lock screen & pop-ups (MIUI reports its real state; vivo opens its
  permission page), the call channel, battery, manufacturer auto-launch, and
  camera & microphone, plus registered push delivery. Manufacturer steps without
  a status API require the person's explicit confirmation after returning from
  settings; opening a settings page alone never counts as granted. Both hosts
  and members see the checklist once per app start while a step is missing, and
  keep a "You may miss calls" banner on normal screens (never over a call) until
  all required steps are ready. A host going online checks again. Read failures
  remain warnings. It also opens from Notification preferences. Denied permissions
  do not reopen OS dialogs in a loop; Allow/Settings controls request them explicitly.
  Incoming delivery is idempotent per recipient and call: once Answer is chosen,
  late notification launches and repeated socket events must not restore Answer,
  restart ringing, reset media preparation, or create a waiting banner for that
  same call. Preserve the existing waiting choices for a different incoming call.
  A reconnect's temporary host-approval check must retain an explicit answer
  until fresh authority is known; confirmed revocation or account changes still
  cancel it. Native capture waits for the app to regain foreground visibility.
  Answer moves straight into the existing call canvas. Preparation, connection
  status and retry stay there; do not show another incoming/Answer page or replay
  launch artwork. Only server acceptance starts the call clock and connected UI.
  Cold startup may cover the not-yet-mounted web call with a minimal call canvas;
  remove that cover as soon as the matching call stage acknowledges mounting.
  Answer or Open on a locked phone requests Android's normal keyguard dismissal
  before handing the call to the app. A secure lock requires the user's system
  authentication; never bypass it. Preserve the chosen action through successful
  unlock, and never accept later after unlock was cancelled or the call expired.
  Decline does not request unlock. Keep MainActivity's handoff hook and terminal
  cleanup scoped to the same live call and recipient.
- Outgoing calls (`dial` and `dialback`, both drawn by `vDial`) play a ringback
  tone drawn with Web Audio (`web/call-ringback.js`, no sound file) only while
  that screen shows and the app is in the foreground; any other view silences
  it. The avatar rings and "Calling" dots in `web/call-dial.css` follow the
  tone's 3s cycle through `--dial-phase`, so redraws do not restart them.
  A video call rings over the caller's own camera, full screen (portrait frames
  cover, landscape frames stay whole, the front camera is mirrored), with Flip,
  Camera and Mute beside Cancel. The same `video[data-zimi-local]` moves into
  the call when it is answered; with the camera off the plain calling screen shows.
- Calls keep going behind other screens (`web/ongoing-call.js`). Back on the
  calling and call screens (their Back button and Android back) minimizes the
  call into `S.bgCall` instead of ending it; the red buttons end it. A
  theme-accent bar above every other screen shows the person and "Calling…" or
  the call time, keeps the other person's audio playing (a small live video for
  video calls) and returns to the call as it was on tap; its red button ends the
  call. While a call is minimized its clock, camera, microphone and ringback keep
  running, no other call can start, an answer opens the call screen, a host's
  next caller reopens the call with its banner, Back on Home returns to the call
  instead of leaving the app, and screens stay secure.
- Animated gift stickers live in `web/stickers/` (built with
  `scripts/build-gift-sticker.py`) and are matched to catalog gifts by name in
  `web/gift-stickers.js`; the backend catalog seed uses the same names. Gift
  pickers and receipts show the still cover; the animation plays only when a
  gift is sent or received (the cover under reduced motion). Read gift artwork
  through `giftStillUrl`/`giftMotionUrl`, not the raw `mediaUrl`.
  Keep the generated app HTML below its 10 MiB startup budget. Covers and small
  animations stay inline; oversized authored originals use immutable public URLs
  in `web/gift-originals.json`. Verify the source and public-download SHA256 before
  a release. Never silently replace them with smaller inline exports. Uploaded
  catalog artwork still takes precedence over these bundled-name defaults.
  Chat Send may start a sender-only provisional visual immediately, keyed by
  its idempotency key. Active-call gifts show pending feedback, then both sides
  play the same committed call-scoped gift; a newer committed call gift replaces
  the current animation on both screens. Wallets, earnings, counts and receipts
  remain server-confirmed; retries/acknowledgments never replay an animation.
  Each gift animation plays exactly once (`playOnce` in `web/gift-playback.js`).
  Gifts use 1.25x playback speed. WebP/GIF loop counts and frame delays are
  rewritten for one complete faster play; pixel data is never re-encoded.
  The retimed file timeline owns completion, including when catalog duration
  differs. Cold animated images keep the full-screen layer hidden until their
  bytes can be made single-play. Show a small loading ring over the matching
  listed gift, including through redraws; never a full-screen loading poster.
  An unreadable image-only host uses the still fallback.
  `npm run test:gift-playback` includes `test-gift-play-once.cjs`.
  Use static uploaded `coverUrl` posters in lists and preserve
  the original animation for playback; preload the authenticated catalog to
  bounded disk caches in the background, yielding to active calls/playback.
  Admin-processed VP9-alpha `.webm` gifts play as transparent native videos in
  the shared playback portal, without a second chroma key or JS frame loop.
  Legacy `.mp4` gifts keep the WebGL chroma renderer. Both use the uploaded
  still cover under reduced motion or decode failure, preserve native framing
  and the complete sequence at 1.25x, and release their decoder/source on cleanup.
  `npm run test:gift-video` includes real MP4 and VP9-alpha browser playback;
  its generated WebM fixture requires ffmpeg with libvpx-vp9 on PATH (or
  `FFMPEG_PATH`). Check decoded alpha and its composition over UI, not just tags.
- Android builds with `modules/binzo-gift-player` play a catalog gift's optional
  `media.animation` natively: Tencent VAP files (H.264 premultiplied colour plus
  alpha and a `vapc` box), hardware decoder only, composited on a transparent
  `TextureView` above the WebView and the call video (`src/gifts/`). The layer
  never takes touches and exists only while a gift plays. `web/gift-playback.js`
  keeps the queue, identity and timing and names gifts by catalog media URL; the
  app plays only VAP files from the catalog it fetched itself, verified by size
  and SHA-256 in a content-addressed cache (200 MiB default, catalog-sized up to
  1 GiB). Reduced motion, iOS, older
  builds, gifts without VAP, a cold chat download over 8 s and any failure before
  the first frame keep the WebM/MP4/image playback above. Background preloading
  stops during calls, so a call gift plays a size already on disk (never larger
  than the device's choice) or downloads its smallest size, waits up to 30 s, and
  on that timeout skips the larger WebM instead of fetching it on the call's
  connection. Animations never affect
  wallets, receipts or earnings. Run `npm run test:native-gifts`; on a phone,
  `node scripts/test-native-gift-player.cjs <serial> [vap-dir]`. See
  `docs/NATIVE_GIFTS.md`.
- The gift picker follows the supplied dark reference in `web/gift-picker.css`:
  a rounded bottom sheet, purple/pink header glow, live pink balance/top-up pill,
  and four open columns of still artwork, names and gold prices. `.zg-reference`
  is a scoped exception to the flat palette/corner rules; keep other account
  themes and embedded coin checkout unchanged. Reference gift names appear first
  when present, with all remaining real catalog gifts below. Selection reveals
  the explicit Send action; never invent gifts, prices or wallet balances.
  Chat's unboxed quick-gift row is the exception: tapping a displayed gift
  sends it directly through the shared guarded send flow. Keep its price visible,
  block repeated taps while pending, and retain balance checks and retry identity.
  In approved-host chats with members, show the complete active gift catalog in
  the horizontally scrolling shelf and an All gifts composer button. Its catalog
  sheet is read-only, with real artwork, names and Coin prices; opening it refreshes
  the catalog. It must not expose sending, Coin purchases or animation previews.
  Keep drafts, received animations and host financial permissions unchanged.
  The chat reference supplied on 2026-12-01 replaces bordered gift receipts with
  standalone still artwork, the gift's name and coins, an optional quantity, and
  a compact Sent/Received and timestamp footer. Keep the complete receipt in its
  accessible label. Gift-sending controls remain subject to account permissions.
- Show the Following/Explore/For You/New Home header only on Home. Chat, Profile and
  Settings use their existing page headings and actions. Keep primary tabs
  the same size across those main screens; All Creators, Notifications and Themes
  have their own Back headers and no bottom tabs. Themes opens as a page, not
  a settings modal. Animate only page content on tab changes and
  respect reduced-motion preferences.
- Add coins follows the supplied coin-package geometry: a compact balance pill
  and static INR pill, a 3-by-2 pack grid with gold coin stacks, and a fixed
  `.zw-checkout-footer`. All colors and native chrome follow the active account
  theme and Dark Mode; entering or leaving Coins must not change those choices.
  Its Back button is the same shared 44px bordered circle used elsewhere.
  Embedded gift top-ups also follow the active theme and keep their footer
  in normal flow so they do not cover an active call or the enclosing sheet.
  Keep content, errors and recovery controls reachable above the fixed footer.
  Display only server-supplied coin quantities and prices. Optional purchase
  `bonusPercent` metadata must be an integer from 1 through 1000; `badge` accepts
  only `hot` or `popular`. Without valid bonus metadata, use "Choose your coin
  pack" and the server's pack names, with no invented promotion. "Welcome Bonus
  for You!" belongs to actual purchase-bonus metadata or the demo catalog; do
  not derive a purchase bonus from creator mission rewards or catalog pricing.
  Demo-only fixtures contain the six reference packs and promotion labels.
  Preserve the purchase action's `Get N coins` accessible name while its visible
  label includes the selected quantity and price. Get Coins opens payment-method
  selection before creating a new checkout. Use only server-supported routes,
  retain uncertain-request route/idempotency recovery, and leave premium checkout
  separate. Closing/cancelling a checkout or leaving recharge retires its visible
  attempt, including a request whose order ID has not arrived yet. On return,
  show fresh purchase choices without previous pending messages or old checkout
  records. Refresh the balance/catalog after an external payment return; never
  label an unknown or pending result as failed. Native order tracking and ledger
  history remain available for late server confirmation;
  old callbacks must not restore a dismissed checkout or replace a newer attempt.
  Errors and recovery controls must remain scrollable and visible.
- Wallet uses a compact balance card and recent activity. Approved creators see
  authenticated INR earnings and withdrawal links; never convert coin balances
  into assumed earnings or promise instant payouts. Keep loading, error/retry
  and empty activity states visible.
- The host go-live flow (`web/host-calls.js`, `web/host-studio.js`, the host
  call in `web/live-room.js`) follows the host reference layout but always
  uses the selected theme's colors, never a fixed palette. The Mission and
  Gift target sheets (`.hs-ref` in `web/host-studio.css`, setup and in-call)
  are a scoped exception like the gift picker: the user's dark reference sheet
  (grip, glow, three-column gift cards with tinted circles, a HOW MANY stepper
  of 1-999 with 5/10/20/50 chips, a summary card; goal chips 5K-1M plus an
  exact amount from 1,000 to 9,99,99,999 that − / + move by 10,000). Selection,
  progress and Done use the theme accent, and corners stay 10px. Like the member
  gift sheet, opening Gift target and starting each call reload the live catalog
  (a host stays online for hours); the target keeps its gift by name when an
  admin replaced its record, and receipts count by gift ID or name. The host's camera
  retains its full source image: native Android requests 1920x1440 at 30 fps;
  the browser fallback captures 1280x720 with `resizeMode: 'none'`. Use
  `cover` on the visible video call's main stage and video dial preview so they
  fill the display without bars; preserve proportions and accept display cropping.
  Standalone setup/beauty uses `contain` to show the whole camera frame; the
  call PiP uses `cover` so the other person always fills that window.
  During a call the beauty dock overlays the existing full-screen local camera
  (`cover`, inset 0) instead of shrinking its video; the remote remains PiP.
  Visible native video calls remove native safe-area padding and pass the real
  insets to web controls; video remains edge to edge, controls stay clear of
  system bars, and normal navigation/voice/minimized calls retain native insets.
- Android builds containing `BinzoMedia` use native WebRTC capture/playback and
  Facebetter Android SDK 2.2.1, matching `../facebetter-expo`'s GLES3 texture path.
  `src/native-media/` owns capture, signaling media state and native video surfaces;
  `web/native-media.js` sends commands and layout rectangles, never frame pixels.
  Keep the original camera framing and audio. Native texture conversion, recycling
  and cleanup stay on the owning GL thread; retained outputs keep that context alive.
  Android license failures fall back to plain native camera, never a Web-origin token.
  Run the native media controller/plugin tests after native-call changes.
  See `docs/FACEBETTER.md` and `docs/VIDEO_PERFORMANCE.md`.
  Older binaries, iOS and browser previews retain Web SDK 2.2.1 in the WebView.
  Compatible browser devices use the bundled `web/beauty-worker.js` canvas adapter;
  unsupported startup falls back to bounded main-thread processing. Keep one
  frame in flight, acknowledge effect changes before caching applied state,
  and discard stale results on selection/camera changes and cleanup. Do not
  count repeated output presentations as processed FPS or embed a test license.
  Run `npm run test:facebetter` and `npm run test:call-performance` after changes.
  The camera-visible beauty dock uses a swipe-to-select filter carousel; keep
  only one processed preview, retain call controls and native Back dismissal,
  and preserve the host's camera-swap preference when enlarging the local video.
  Its circular filter swatches are included in the shared ROUND contract.
- Creator capabilities require current server-approved host access. A personal,
  one-time Host joining code issued by an Agency Owner activates a new Host when
  it is claimed; the public agency ID never does. Use `ZimiHostAccess` in the web
  UI and enforce approval in the native bridge and backend; local role or
  verification presentation state grants no access. Platform moderation can
  still suspend or restore Host access.
- Currency follows the authenticated account's server role separately from host
  approval: approved, pending, rejected and suspended hosts use Diamonds;
  members use Coins. Use `ZimiHostAccess.financialHost()` for financial display,
  never to grant creator or withdrawal permissions. Hosts cannot start new Coin
  purchases, send member gifts or claim legacy Coin promotions. Preserve owned
  payment recovery, refunds and historic receipts after role changes. Show exact
  ledger Diamond units when supplied; never relabel billed Coins as host earnings.
- Always use layout-shaped skeletons for asynchronous content loading, including
  initial loads, refreshes and pagination. Tie them to actual request state;
  never use artificial loading timers. Keep empty and error states separate,
  label skeletons for accessibility, and respect reduced-motion settings.
- At launch, the native animated logo (`src/launch-screen.tsx`) covers the page
  instead of a skeleton. `web/loading.js` sends `app.launched` once the saved
  session is settled and no skeleton is visible (`.zh-skeleton`,
  `.ob-session-skeleton` or `role="status"` with `aria-busy="true"`), or at once
  when offline. Give any new first-screen loading state that markup, or the
  logo leaves too early. Run `npm run test:launch`.
- `web/aurora-runtime.js` must stay a top-level classic script. Its inline
  `onclick` handlers resolve globals (`S`, `r`, ...) through the global scope
  chain, so wrapping it in an IIFE or loading it as a module breaks navigation.
- Any change under `web/` needs `npm run build:web`, or the app still renders
  the old bundle.
- Host-only Withdraw displays all seven host-rule sections as text after Review
  withdrawal. Internal Coin-to-earning rates and host/agency/platform splits stay
  in authenticated admin reporting. Public clients retain only their own balances,
  costs, payout conversion and the host's own bonus illustration. New reward
  periods count paid video-call time; older periods retain their recorded basis.
  Restart requires server eligibility, an explicit pending-bonus review and the
  same persisted owner/period/key/proof on an uncertain retry. Available Diamonds,
  legacy rewards and agency maturity dates remain unchanged by a restart.
- `npm run typecheck` covers the RN shell and `src/`; the `web/` sources are
  plain browser JS and are not typechecked.
- Anything that fakes the other side (auto pick-up, fake callers, fake gifts or
  replies, sample data) must be behind `DEMO` in `web/`. Every real user action
  calls `Native.send(...)`; every server event is a `Native.on(...)` handler.
  Add new message types to `WebMessage` / `AppMessage` in `src/bridge.ts` too.

## Google Play build (2026-12-24)

- `npm run build:play` builds the Google Play app bundle with
  `EXPO_PUBLIC_DISTRIBUTION=play` (`src/distribution.ts`, `window.BINZO_PLAY`).
  It has no APK self-updater and none of REQUEST_INSTALL_PACKAGES,
  SYSTEM_ALERT_WINDOW, REQUEST_IGNORE_BATTERY_OPTIMIZATIONS or READ_MEDIA_*
  (`app.config.js`). It sells Coins and premium themes only through Google Play
  Billing (`modules/binzo-play-billing`, `src/compliance-bridge.ts`); the server
  verifies, consumes or acknowledges every purchase. Never show PayPlus, UPI or
  any other payment link in the Play build.
- `npm run build:play` turns android/ into the Play project and back into the
  direct APK project file by file. It never deletes Gradle/IDE caches or build
  outputs, which a running Gradle daemon or VS Code's Java tooling keeps open.
  If a stopped build leaves the Play project in android/ (no
  `BinzoApkUpdaterModule.kt`), run `node scripts/build-play-aab.cjs --restore`
  before `npm run build:apk`.
- The direct APK (`npm run build:apk`) keeps PayPlus/UPI and its updater.
  The Play app sends `X-App-Distribution: play`; the APK update floor never
  locks it (its floor is the server's `GOOGLE_PLAY_MINIMUM_VERSION_CODE`).
- Account deletion (Profile > Account > Delete account and
  binzolive.com/delete-account), reporting (profiles, messages, calls),
  Terms acceptance (`TERMS_VERSION`) and the website Terms, Privacy Policy and
  Child Safety pages are Play requirements: keep them working.
