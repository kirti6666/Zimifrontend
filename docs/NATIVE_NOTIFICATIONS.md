# Android notification delivery

The native implementation targets the pinned Expo Notifications 57.0.24 APIs. `plugins/with-notifications.js` registers `BinzoNotificationsPackage`, the `BinzoFirebaseMessagingService` subclass and the custom notification-event receiver. Incoming calls are presented within FCM's service window before Expo's asynchronous receiver dispatch. Expo's notification response intents and cold-start response queue remain in use. Expo resolves the designated receiver by intent priority rather than hard-coding its implementation class.

`pushDeliveryProtocol()` reports `binzo.push.v1` only when that native module is installed. Device registration sends the capability to the backend. Older APKs continue using notification+data delivery; a JavaScript update alone does not add the native capability.

## Ownership and preferences

Before registering a device token:

1. Sync the authenticated account using `syncPushAccount(accountId)`; this disables display until settings are loaded.
2. Sync authoritative settings using `syncPushAccount(accountId, settings.preferences)`.
3. Register the token and protocol with the backend.

Resync after preference changes. Clear ownership using `syncPushAccount(null)` on logout or session retirement. Native preferences store only the account ID, master switch and category booleans; they contain no access or refresh credentials. Recipient identity, category preferences and expiry are checked both on receipt and immediately before presentation. Admin/global `announcements` use the default channel and follow the master switch without a separate category preference. The final check/post is serialized with logout and call dismissal.

Device registration is reconciled silently on foreground entry, even when the
previous registration succeeded: FCM can rotate its token while JavaScript is
suspended. Successful uploads are reused for the same session/token/protocol
for up to 15 minutes; concurrent uploads of that same registration share one
request. A failed rotation upload clears the registered status, and a late
success for an older token cannot overwrite the newer attempt. Android retries
temporary failures after 5 seconds with exponential backoff capped at 60 seconds
while foregrounded. Backgrounding, logout and bridge disposal retire the timer.
Denied notification permission does not trigger retries or automatic prompts.

Native token and permission failures report the fixed diagnostic codes
`PUSH_TOKEN_UNAVAILABLE` and `PUSH_PERMISSION_UNAVAILABLE` under
`push.registration`, without token values or SDK error text. Device-upload
failures use the API client's existing `post.notifications.devices` diagnostic.
A registered device or an FCM-accepted delivery does not prove Android displayed
the alert; notification/channel permission and manufacturer restrictions still
apply. These registration changes require the updated APK; existing full-screen
call presentation and explicit Answer/Decline actions are unchanged.

## Wire contract

Capable devices receive high-priority **data-only** FCM messages. This lets native code validate and display them while JavaScript is absent. The fields are strings:

```json
{
  "protocol": "binzo.push.v1",
  "action": "notify",
  "title": "Incoming voice call",
  "message": "A creator is calling you",
  "channelId": "incoming-calls-v2",
  "notificationId": "507f1f77bcf86cd799439010",
  "category": "calls",
  "targetType": "call",
  "targetId": "507f1f77bcf86cd799439012",
  "actorId": "507f1f77bcf86cd799439013",
  "recipientId": "507f1f77bcf86cd799439011",
  "expiresAt": "2026-11-01T12:00:30.000Z"
}
```

`title`, `message` and `channelId` use Expo's direct-FCM data keys. `body` additionally contains a JSON string of the navigation metadata, protocol and action for Expo's JavaScript `content.data` mapping; raw keys remain present for native validation. Incoming calls require an authoritative future UTC expiry, bounded to three minutes. Messages use category `messages`, channel `messages`, target type `thread`, and the peer's ID. Other categories retain their corresponding channels and navigation targets.

The terminal control has `action: "call-ended"`, category `calls`, target type `call`, call ID and recipient ID. It has no display title/message. It dismisses only that account's call notification, even when notifications have subsequently been disabled. Native dismissal records a three-minute account/call tombstone so a delayed in-flight incoming message cannot restart ringing after a terminal control. Controls can include `expiresAt`; cancelling an existing call notification does not depend on its freshness.

## Calls, messages and taps

`BinzoFirebaseMessagingService` replaces Expo's FCM service (manifest `tools:node="remove"`) and calls `BinzoNotifications.handleRemoteCall` before delegating to Expo. A validated incoming call is posted synchronously inside FCM's service window, and a `call-ended` control dismisses it there too; Expo's receiver path then finds the same owner/call tag (`CALL_NOTIFICATION_ID`) and does not post again. OEM builds (ColorOS, MIUI, Funtouch) freeze or reclaim a background app as soon as its receiver or service returns, so neither a call nor a message notification waits for an untracked coroutine. After the ring sounds, up to 2.5 s of the remaining window loads the caller's photo into the CallStyle person icon. Cold restoration uses `prepareAccount`, which keeps the same owner's confirmed switches instead of disabling alerts until settings load; native category switches are read leniently from the server preferences.

`BinzoCallAlerts` reports notifications, the call channel, Android 14 full-screen access, battery optimization/background restriction, whether a manufacturer auto-launch screen exists and whether a lock-screen/pop-up screen exists (MIUI, vivo), and opens each screen (falling back to app info). On MIUI it also reads the ROM's own app ops 10020 ("Show on lock screen") and 10021 ("Display pop-up windows while running in the background") by reflection as `popupsState` (`allowed`/`blocked`, else `unknown`); without both, a full-screen call cannot open over the lock screen. The bridge adds camera and microphone permission to the same status. The manifest declares `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` and `<queries>` for those manufacturer packages.

The checklist and persistent warning cover both hosts and members. It checks notification permission, account Calls switches, audible high-importance call channel, full-screen access, applicable OEM/background controls, camera, microphone and device push registration. Missing permissions remain visible after dismissing the sheet. Runtime dialogs open through explicit Allow/Settings actions; OEM controls without readable status require confirmation after returning, not merely opening their page. Unavailable status and registration failures remain actionable warnings. Incoming calls dismiss setup and retire pending permission prompts.

Foreground delivery also reconciles `GET /calls/incoming` at startup, reconnect, foreground return and every five seconds while active. The authenticated, bounded list includes waiting rings; recipient/session/document checks and local answer/terminal guards prevent stale replays. Transport failures back off to thirty seconds and never decline a call. Host waiting calls use a bounded FIFO queue, keeping the visible caller stable across bursts, declines, expiries and native Answer selection. The web selects the displayed ringtone with `call.ringing`; fresh native-held authenticated snapshots avoid per-caller verification storms without granting trust to web metadata. Background delivery remains native FCM. The backend urgent worker drains bounded batches immediately while backlog remains instead of paying one second per queued notification. Deploy the backend endpoint/worker before distributing the updated native APK; existing binaries will not gain native notification changes from a server deployment.

The server sends a `call-ended` control only while the callee's phone may still be ringing (a caller cancelled or the call closed early). An answered call, the callee's own decline and the natural ring deadline are closed on the phone itself; FCM can deprioritize an app whose high-priority messages show nothing, which would delay the next incoming call. Call pushes retry after 10 s (or a longer Retry-After) only within the ring window, and a device registered during a ring receives that live call.

Incoming calls use the native `incoming-calls-v2` channel with high importance, the system ringtone and ringtone audio usage. The notification uses Android 12+ `CallStyle` with Answer and Decline actions (ordinary action buttons on older Android), repeating-alert flags and the authoritative expiry timeout; Android 7 uses an exact timeout alarm. Its body tap uses Expo's ordinary response intent to open the caller profile. Explicit Answer/Decline and the full-screen intent retain the private native `BinzoIncomingCallActivity`, which shows the caller and controls before React, WebView, session restoration or update checks start. Every eligible call notification retains its full-screen intent. Android chooses full-screen launch when permitted or its actionable heads-up fallback when Android 14+ special access is denied; omitting the intent also loses that fallback. Android still controls heads-up/lock-screen presentation, notification permission, channel settings and DND.

Native Answer/Open/Decline actions are persisted as bounded owner/call/expiry/action hints with an exact action ID; no credentials enter Android preferences. Answer starts the app with a native React call surface covering startup, so the version check and launch logo do not replace the call controls. Notification capture starts above the update gate. A single authenticated `GET /calls/:id/incoming` supplies the current caller, recipient, kind and locked prices; verification never accepts or charges. A short in-memory verified snapshot avoids repeating that request during handoff. Explicit Answer follows the existing camera/mic preparation path before acceptance; paid member calls retain their verified price/coin review. Decline uses authenticated terminal cleanup even while a mandatory update blocks ordinary app access.

The normal mandatory update policy remains authoritative. A raw notification cannot admit the WebView or bypass server minimum versions. A fresh authenticated incoming snapshot with the exact native call lease defers the update screen for that live call; pre-publication calls retain their server-owned continuation grace. Call acceptance and terminal socket events invoke `dismissIncomingCallNotification(callId)`, which also closes the native activity and publishes a matching terminal event to the startup surface. Owner changes, expiry and tombstones invalidate both screens and pending actions. Native acknowledgments do not cancel newer choices; late Open results cannot consume an explicit Answer. The React content stays mounted when the call overlay disappears.

A body/list tap on any notification about another person (message, gift, call, missed call, follow, like, comment or creator online), in the tray or the Notifications inbox, opens that person's profile immediately. The person is the server's `actorId`, a compatible call `callerId`, else a thread/creator `targetId`, never the signed-in account (`notificationPerson` in `src/notification-target.ts`, mirrored by `znPerson` in `web/notifications.js`). The profile owns its loading/retry UI. Profiles do not expire, so an old or expired notice still opens one. A ringing call remains reachable through its existing native CallStyle actions and, if already shown in the app, the Return/Decline bar. Body taps neither accept nor decline, and cannot override an explicit Answer already preparing media. Account notices (earnings), updates, Team Chat and support keep their own screens. The foreground chat banner body opens the sender profile; its explicit Reply action still opens the conversation and saved draft.

Expo 57 skips its JavaScript presentation handler for foreground data-only notifications, so the custom receiver directly presents validated v1 envelopes and retains Expo listener dispatch. Default Expo call responses belong only to profile navigation; they never create a competing native incoming Open. A body tap retires an incidental Open overlay while preserving the live native call card, expiry and explicit actions. No notification behavior triggers UI click vibration.

The new native activity was compiled and checked on the Android 35 emulator with local notification fixtures and MainActivity intentionally blocked. The checks verified immediate activity rendering, CallStyle/actions, Answer/Decline queueing, exact acknowledgments and terminal replay suppression without server requests or account-token access. This is separate from the earlier physical FCM delivery checks below. Run `node scripts/test-native-incoming-call.cjs emulator-5554` for the optional emulator-only check; physical serials are refused.

## Verification

The current reliability changes were checked with a 50-caller queue, foreground/reconnect recovery, account retirement, outgoing-call cancellation races, real two-peer media fixtures, and persistent permission warnings at 320px dark and 390px light. Native Kotlin compilation and API 35 emulator instrumentation cover full-screen-access denial, Answer/Decline, expiry, replay protection and secure unlock. These are local/emulator checks; this revision has not been deployed or verified with real production calls on a physical phone.

Separately, the 4 December 2026 debug-only **1.3.4-test79** local loopback passed
on the physical OPPO CPH2689 (Android 16/API 36), including the production native
self-preview/remote surfaces, camera off/on and capture cleanup. Its final
70.2-second sample reported H.264 send/receive at 1920 x 1440 and 30 fps, with
1,720 encoded and 1,716 decoded frames; Opus had 3,471 packets sent/received and
3,330,240 decoded samples. Audio playout was muted and beauty was off. See
[physical native loopback verification](VIDEO_PERFORMANCE.md#physical-native-loopback-verification-on-4-december-2026)
for artifacts and isolation details. This measures local media/rendering; it
does not verify production signaling, FCM, lock-screen delivery, audible audio
or licensed beauty.

The regular updated debug app also passed a physical camera-permission
revocation/recovery check on that phone on 4 December. Camera access was revoked
through ordinary Android Settings. On return, native status reported camera
denied and microphone granted; **You may miss calls** remained visible on Home,
the Chat inbox and Settings, including after **Later** dismissed the checklist.
The loaded bundle included `ZimiPeerPresence`. Tapping **Fix now**, then
**Allow: Camera & microphone**, opened Android's real **While using the app**
permission dialog. Granting access there changed both native media permissions
to granted, and the warning disappeared automatically. Notifications,
full-screen access, call-channel readiness and battery access were also read as
granted; this check revoked and restored camera access specifically.

The same signed-in session was preserved. The regular app was left on Home
with no active video or call. Evidence is in
[`phone-permission-warning.json`](../artifacts/phone-permission-warning.json) and
[`phone-permission-restored.json`](../artifacts/phone-permission-restored.json).
This verifies physical permission refresh, persistent warning and runtime-grant
recovery; production incoming-call signaling and FCM/lock-screen delivery remain
outside this check.

`npm run test:push` checks foreground message/call presentation, stale/invalid/control suppression, API contracts and notification bridge routing. `npm run test:native-push` separately checks wrapper/plugin contracts and compiles/runs the actual pure Kotlin envelope policy using the cached Android Kotlin compiler. `:app:compileDebugKotlin` checks the complete native integration. The native policy test requires dependencies cached by an Android Gradle build; the ordinary push suite does not require that cache. `npm run test:dummy-calls` builds and checks the dummy-call UI behavior with fixtures.

Historical physical verification used an OPPO CPH2689 running Android 16/API 36 and the locally installed debug build 1.1.1, version code 10. Real FCM message and incoming-call notification delivery passed in all three tested states below. These results do not validate the later build 72 registration/navigation changes on physical phones:

| App state | Message | Incoming call |
| --- | --- | --- |
| Foreground | Passed | Passed |
| Background | Passed | Passed |
| Normal process killed | Passed | Passed |

The incoming-call tests observed the `incoming-calls-v2` channel, system ringtone, repeating `INSISTENT` flag and notification banner. A `call-ended` control dismissed the notification; a later incoming notification for that call remained suppressed after process restart, confirming the persisted cancellation tombstone. A separate final-build call expired automatically without a terminal control. The master-switch-governed announcement correction was rebuilt, installed and verified through real FCM on the default channel. These results cover delivery on this Android device; they do not claim physical iOS verification.

Here, closed means a normally killed process. Android Settings **Force stop** requires a manual app reopen before FCM delivery can resume. Device notification permissions, channel settings, DND and manufacturer power management remain effective. The device checks used a local debug build; no app release was published.

## Historical production APK candidate (build 11)

Backend revision `7e0fed4` was deployed through [CI run 41202923606](https://github.com/neerajdev1/binzolive-backend/actions/runs/41202923606). Tests, image smoke checks and deployment passed. Post-deployment checks confirmed healthy API/database/cache, enabled push, successful compiled Firebase/OAuth/FCM validation, and zero observed push-processing or uncaught errors.

`npm run build:apk` produced `android/app/build/outputs/apk/release/app-release.apk`, version **1.1.2 / code 11**, with production HTTPS API/socket origins. Android's APK verifier passed, and its signing certificate matches the existing published certificate. SHA-256: `83b7f04c81ac5515578bd21b12d8a036b00327551ab0e46c175d6a6bad1d2f99`.

The signed candidate was installed in a read-only QA emulator and passed startup against production, reaching the welcome/login screen after the version check. The physical phone's existing debug session was preserved. The candidate has not been published through Admin → App releases. Existing APKs continue using the compatible legacy transport; the native repeating-ring behavior requires installing this updated APK.

This candidate was built during FCM verification, before subsequent support-chat changes. Rebuild the app for those later changes before distributing an APK.

References: [Expo app states and force-stop behavior](https://docs.expo.dev/push-notifications/what-you-need-to-know/), [Firebase Android receiving states](https://firebase.google.com/docs/cloud-messaging/android/receive-messages), [Android notification flags](https://developer.android.com/reference/android/app/Notification).
