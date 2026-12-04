# Video-call performance

Android builds containing `BinzoMedia` use native WebRTC and the Facebetter Android SDK 2.2.1 GPU texture path, matching the camera-processing approach in `../facebetter-expo`. The WebView retains the call interface while native `RTCView` surfaces display the local/remote streams. Older binaries, iOS and browser previews keep the browser media path. The backend handles signaling; TURN relays media when ICE cannot select a direct path. More API-server CPU does not reduce camera-effect inference cost or geographic relay latency.

## Current controls

- Android native capture requests 1920 x 1440 at 30 fps with full camera framing. Device capability determines the actual capture mode. The tested phone's 4:3 mode retains the full sensor image and avoids the hardware encoder's 1080-to-1072 alignment reduction. Camera flips retain the native camera track and microphone.
- Native Facebetter processing uses an explicit GLES3 context sharing camera textures on an owned GL thread. The OES camera frame becomes an upright 2D texture, retains its 1920-pixel long edge, and is copied into a bounded retained-output pool. WebRTC source adaptation runs before the processor; already-smaller inputs stay small. Pixels never pass through the WebView or JavaScript bridge.
- Native output conversion and recycling stay on their owning GL thread. Cleanup keeps the context alive while encoder/preview consumers retain frames, and stale session callbacks cannot update a newer call. Unsupported/failed beauty sends the original camera and retains call audio.
- Camera rotation is baked into processed pixels once; SDK output is copied without an extra vertical flip. Front-camera textures are reflected once after beauty processing or directly on the raw fallback, so self-preview and transmitted video have the same orientation. The reflection axis follows sensor rotation, using a texture matrix without a CPU frame copy. Native rendering applies no second mirror; rear-camera output stays natural. The active call uses `cover` to fill the display without padding or stretching, including with the filter dock open; this crops source edges when aspect ratios differ. Setup and PiP use `contain` for the whole image. The pinned WebRTC patch reports displayed dimensions after metadata rotation, keeping raw and processed camera shape consistent.
- Android native encoding starts at a 2.5 Mbps / 30 fps / 1920-pixel long-edge ceiling and prioritizes frame rate at every profile. WebRTC may reduce adapted resolution under device or connection pressure; fresh interval loss, pacing delay and encoder evidence also select lower 480/720/1280-pixel ceilings. Recovery requires sustained healthy samples and headroom, with a bounded probe to avoid remaining stuck at a low sender cap. Capture remains 1920 x 1440; encoder limits are ceilings, not promises of throughput.
- Android authorization uses `/facebetter/auth/android` and its separate `FACEBETTER_ANDROID_LICENSE_FILE` setting or online Android license. Web-origin credentials are not used as Android fallbacks.
- Native diagnostics distinguish unscaled camera textures, adapted incoming dimensions/timestamp FPS, output dimensions, total average/maximum frame cost and SDK cost. Camera pauses restart the measurement window instead of appearing as low processing FPS.

## Call setup and recovery

- Offer/answer signaling proceeds immediately after the local SDP is installed.
  Optional encoder settings run independently on the existing serialized track
  queue; a slow camera flip, effect-track replacement or `setParameters` must
  not delay the peer's ICE/DTLS handshake. The callee sends its answer before
  draining buffered ICE candidates, which still apply in order. Capture
  permissions still complete before acceptance, and adaptive quality ceilings
  and recovery behavior are unchanged.
- `npm run test:call-startup` runs the actual native TypeScript controller and
  browser media controller with real Chromium WebRTC peers and synthetic media.
  Native/native, browser/browser and native/browser pairs must decode video in
  both directions while encoder configuration is deliberately held, then apply
  their expected quality ceilings after it is released and release capture on
  hangup. On 2 December 2026 the local runs decoded first video in 376–401 ms.
  This is regression evidence for the blocked handshake, not an Android camera,
  Facebetter, TURN or two-phone carrier latency measurement. No physical phone
  was connected for this revision.
- Incoming native Answer accepts taps and upward swipes through the same guarded
  handoff. A verified answer proceeds without a second Answer tap; server balance,
  role and call-status checks still apply. Connected hosts keep the existing
  waiting-call banner and Switch/Decline controls, including after minimizing.
  A refused switch preserves the original peer, media tracks and call ownership.
- A cold notification Answer waits for the native ringing window to receive
  focus before requesting Android's secure unlock. Resuming the activity alone
  can precede its lock-screen visibility transition and cancel that request.
  Window focus resumes the same guarded action without a fixed startup timer;
  user cancellation, expiry and remote hangup still retire it.
  On 2 December 2026, the rebuilt Android emulator debug build 71 passed three
  cold notification Answer/PIN-unlock cycles with exactly one native handoff
  each, plus swipe, cancellation, unrelated unlock and ended-during-unlock
  checks. Its incoming Activity bytecode matches release build 71. The fixture
  intercepts MainActivity and never accepts a real call; it does not validate
  FCM delivery, the whole WebView startup, OEM background restrictions or
  physical-phone video quality. Temporary credentials and test preferences
  were cleaned up and the final run preserved SecureStore.
- Signaling disconnect cleanup waits 45 seconds, beyond the media controller's
  30-second recovery window. Per-user Redis generations prevent an older
  disconnect timer from terminating a newer recovery attempt.
- Encoder adaptation includes slow but advancing intervals with fewer than eight
  frames. Stale RTCP feedback does not accumulate fresh poor-connection samples;
  CPU-only receive freezes and ordinary jitter do not become network warnings.
  These changes have automated native-controller and real two-peer Chromium
  coverage. Physical background/lock-screen and two-phone carrier tests were
  not run for this revision because no physical Android phone was connected.
- Ringing (`call.created`, `call.incoming`, `verify.incoming`) loads `/calls/ice-servers` and both media paths reuse it for 30 minutes (the TURN credentials last an hour). Accepting no longer waits for that request; on Android it also loads while the camera opens. A sign-in change discards it.
- Until media connects, every 3 seconds the caller replays an unanswered offer (the callee answers that duplicate without reapplying it) and both sides replay their ICE candidates. Nothing else is resent.
- Socket/foreground recovery and a repeated authoritative connection event now
  replay the existing pending SDP and ICE immediately, including a potentially
  lost answer. They reuse the same peer and camera, leave connected media alone,
  and do not extend the original 30-second recovery deadline or allocate an ICE
  restart. If a callee has never received an offer, it still needs the server's
  retained delivery or the caller's bounded replay; it cannot manufacture SDP.
- The 2 December 2026 local startup regression also drops both first SDP messages
  and holds the regular retry timer and optional encoder tuning. Native/native,
  browser/browser and native/browser peers still decoded video in both directions
  in 414–458 ms after setup/recovery events. This measures synthetic local WebRTC,
  not Android camera startup or a carrier/TURN path.
- Browser recovery clears pre-outage quality counters and retained impairment,
  matching native behavior. A genuine warning requires fresh post-recovery
  evidence; repeated connected callbacks cannot hide ongoing measured loss.
- Web signaling accepts the standard nullable `RTCIceCandidate.usernameFragment`
  while retaining candidate and field size bounds. A browser candidate with a
  null fragment is no longer discarded before it reaches the signaling transport.
- Only the caller restarts ICE, only when the transport reports `failed` or `disconnected`, at most 3 times per outage and at least 6 seconds apart. A slow first connection over the distant relay stays `checking`; restarting it threw away its relays and checks. A call that cannot connect or recover ends after 30 seconds.
- TURN quota is per account (`user-quota` in `backend/deploy/vps/turnserver.conf`). Each restart allocates new relays, and an app killed mid-call leaves its relays alive for up to 10 minutes. When the quota was exhausted, coturn answered 486, the peer gathered no relay candidates and the call never connected.

Measured on 28 November 2026 with the real Android controller in two Chromium peers, forced through the production relay (voice, relay-only, single runs): connect time went from 3.1 to 2.6 s normally and from 4.6 to 3.9 s with 0.7-1.5 s signaling delay. With the media path blocked for 20 s, the previous logic restarted ICE 5 times and used 12 relays per side, the whole per-account quota; the current logic used 2 and connected at about the same time. Not measured on phones or real carrier networks.

## Browser fallback controls

- Preserve original camera capture and full framing. Effects start with a 480-pixel long edge and adapt between 240 and 720 pixels. Camera capture is not cropped or repeatedly reopened for quality changes.
- Process fresh frames only, with one frame in flight and no backlog. Output capture follows actual successful processing. The same canvas track survives resolution changes; the microphone remains the original track.
- Run compatible Facebetter engines in a dedicated worker so synchronous inference does not block call controls. Worker support is probed before loading models; unsupported startup falls back to the bounded main-thread path. Worker inference remains a device CPU/GPU cost and does not become free by moving threads.
- Start private-call encoding at a 900 kbps / 24 fps / 720-pixel ceiling, then adapt through 480/720/1280-pixel profiles using sustained network and encoder evidence. Encoder limits are ceilings, not promises of throughput.
- Scale from actual outgoing-track dimensions. Serialize encoding changes with camera flips and effect-track replacement. End-of-call cleanup invalidates pending work.
- Repeated network reports are neutral. Recent receiver-observed packet loss survives intervening healthy local polls, clears on fresh healthy receiver feedback, and expires after eight seconds without an update. Removed RTP sources do not retain impairment state.

## Physical native loopback verification on 4 December 2026

The connected OPPO CPH2689, running Android 16/API 36, passed a local two-peer
native loopback in the debug-only **1.3.4-test79** APK. The fixture used the
production `NativeMediaLayer` and real camera/microphone capture. Screenshots
confirmed the member's self-preview in PiP before and after the remote surface
appeared, remote hide/show, Expand self and return to PiP, and camera off/on.
Both native renderers reported portrait display dimensions of 1440 x 1920.

The final samples at 66.2, 68.2 and 70.2 seconds reported 30 fps for capture,
sender and receiver. The last sample, at 70,245 ms, recorded:

| Measurement | Result |
| --- | --- |
| Camera capture | 1920 x 1440 at 30 fps |
| H.264 sender | 1920 x 1440, 30 fps, 1,720 frames encoded |
| H.264 receiver | 1920 x 1440, 30 fps, 1,716 frames decoded |
| Opus audio | 3,471 packets sent and received; 3,330,240 decoded samples |
| Peer connection state | Both connected; final local RTT 1 ms |

Frame and audio counts are cumulative for this run, which included the camera
and surface transitions above; they are not a claim of uninterrupted capture
through every transition. Audio playout was deliberately muted. Packet and
sample counts establish local transport/decoding, not audible output quality.
Beauty was off, so this run does not validate licensed Facebetter processing.

Closing through the fixture's UI showed **Local camera test stopped**. Android
AppOps then reported completed camera and microphone access durations, with
neither capture marked running. The UI and measured evidence are retained in
[`phone-loopback-final-running.json`](../artifacts/phone-loopback-final-running.json),
[`phone-loopback-final-running.png`](../artifacts/phone-loopback-final-running.png),
[`phone-loopback-closed.json`](../artifacts/phone-loopback-closed.json), and the
other `artifacts/phone-loopback-*.json` / `.png` transition captures.

The standalone [`scripts/native-camera-test-entry.tsx`](../scripts/native-camera-test-entry.tsx)
requires `EXPO_PUBLIC_NATIVE_CAMERA_TEST=1`; its embedded offline export used
`--dev false` inside the debug-only APK. It does not import `App`, account or
session storage, API clients, push registration or update checks. The production
`index.js` remains unchanged. No production account call was created. This
verification excludes production signaling, FCM delivery, lock-screen incoming
calls, two-phone WAN/TURN behavior, audible audio, licensed beauty and extended
thermal performance. The separate physical camera-permission revocation,
runtime-grant recovery and restoration of the regular app are recorded under
[notification verification](NATIVE_NOTIFICATIONS.md#verification).

## Native orientation GPU regression on 1 December 2026

After building and installing the current debug app on an x86 Android emulator, run `node scripts/test-native-video-orientation.cjs emulator-5554` from `mobile-app`. The serial is required; physical devices are refused. The standalone fixture needs Android SDK 36, Java 17, and the app build's cached WebRTC AAR (`WEBRTC_AAR` can override its location). It remains separate from `test:native-media`, does not reinstall the app, and removes its own instrumentation package and temporary build files afterward.

All 64 GPU cases passed on `emulator-5554` through the installed WebRTC effect chain: front/rear camera policy, beauty disabled/unavailable, frame rotations 0/90/180/270, and identity, vertical-flip, crop, and rotated source-texture transforms. An asymmetric RGB texture is actually rendered and read back. The front output matches a horizontal reflection of the displayed source; rear output is unchanged. The test also checks unchanged source pixels/matrix, frame dimensions, timestamp and rotation, reuse of the original GPU texture, retained output after input release, and exactly-once final texture release. Rotation-zero RGB cases exercise the same orientation operation used on upright beauty output.

This fixture opens no camera or call and needs no account or license. It tests real GPU orientation and frame ownership, not licensed Facebetter inference, hardware encoding or two-phone remote viewing. The successful instrumentation output is saved in `artifacts/orientation-gpu-tests.log`.

## Native phone verification on 3 November 2026

The final 1.1.12 / build 22 camera mode was checked on the OPPO CPH2689 using two local native peers, a real camera, authorized Facebetter processing, hardware H.264 encoding and a native decoded preview. Source capture was 1920 x 1440. Both the actual sender and receiver RTP reports showed 1440 x 1920, with median 30 fps in the retained measurement window, over 3,500 encoded/decoded frames after roughly two minutes, and zero output-pool drops. No backend call or media to another account was created. This proves the measured local 1080+ pipeline, not two-phone WAN or long thermal performance. Sanitized evidence is in `artifacts/native-1080-loopback-device.json`.

Earlier preview investigation:

The updated debug APK compiled and was installed on the connected OPPO CPH2689 ARM phone. Native Android authorization succeeded, GLES 3.2 initialized, and real camera textures were processed and displayed behind the existing WebView controls. With the 1280-pixel processing cap, one steady preview window reported 20.6 fresh processed fps, 8.7 ms average total frame cost, 0.7 ms SDK cost and no output-pool drops. Capture requested 1920 x 1080 at 30 fps; the measured incoming frame cadence was also 20.6 fps. This was an interactive preview observation, not a controlled comparison or a 30 fps guarantee.

The filtered preview was visually verified upright and filling the camera surface after removing the extra output flip. Responsive browser checks cover call/setup beauty previews, full-surface fit, stable portrait metadata, controls, retry and cleanup. All 20 native protocol/controller/shell/plugin tests, the native UI checks, TypeScript checks, the existing Facebetter/call-performance suites, and 19 backend authorization tests passed. A two-phone WAN call and extended thermal/audio-route measurements were not performed.

## Measurements on 2 November 2026

The licensed synthetic desktop benchmark of the original versus adaptive main-thread path, using the real 2.2.1 SDK with a software GPU, increased actual fresh processed frames from 11.97 to 21.65 fps. Median processing time fell from 32.5 to 11.2 ms; 20 ms heartbeat delay p95 fell from 33.1 to 11.4 ms. Processing changed from 960 x 540 to an adaptive output ending at 480 x 270. These are desktop synthetic results, not physical-phone measurements, and predate the additional worker path.

Android 15 / WebView 124 emulator measurements still spent approximately 120 ms per SDK call despite reduced dimensions. A refined run measured 3.38 versus 3.69 processed fps, while an earlier run reversed that small difference. These results do not establish a robust Android throughput gain. Emulator inference remained the bottleneck. Output-video callbacks and repeated canvas frames are not counted as newly processed frames.

A separate worker comparison on a read-only, software-rendered Android 15 / WebView 124 emulator used the non-debuggable 1.1.8 shell with isolated original/current controllers. The worker kept the real origin and user agent, produced changed pixels, allowed one frame in flight, preserved audio/source capture and rejected a genuine completed result held until after teardown. The original processed only 3 frames in 6.503 seconds and the worker 4 in 6.509 seconds. These tiny samples and severe emulation costs establish no robust video-throughput improvement. Worst 25 ms heartbeat delay changed from 578.2 to 27.8 ms, while p95 changed from 3.7 to 10.7 ms; this supports isolation of long processing pauses, not an across-the-board latency or FPS guarantee. The original source remained 1280 x 720.

The first worker fixture used `srcdoc`, whose Location origin was `null` despite inheriting the parent's security origin, so the application's support check correctly selected fallback. That result is preserved separately. The corrected fixture used parent-initiated `document.open/write` at the actual `https://aurora.localhost/` document URL; it did not change product origin checks or license identity. See `android-worker-results.json` and `android-frame-origin-results.json` for the corrected evidence.

The two Android WebView emulator series used different graphics configurations. Their absolute processing costs and FPS must not be compared across series. These historical WASM measurements do not measure the current native Android GPU pipeline.

The raw-camera two-peer loopback comparison maintained approximately 20 fps, with no measured loss or freezes in either version. It confirmed the new initial encoding cap and cleanup behavior, without establishing a raw-call FPS improvement.

## VPS findings

A read-only observation found 95.655% CPU idle, approximately 216 GiB RAM available, healthy API/TURN services, no API CPU throttling, and no sampled NIC drops or UDP buffer errors. These observations do not justify a CPU/RAM upgrade.

The existing relay is in Kansas City, USA. This workstation measured 276 ms average ICMP latency; two local synthetic peers forced through the remote relay measured 540-556 ms selected-pair RTT. That hairpin test is not a measurement of every user's call. If callers are in India, a nearer TURN-region pilot is a more relevant next infrastructure experiment than a larger US VPS.

The host link reports 100 Mbps full duplex. It was not saturated during observation. Historical 10-minute interface samples peaked at 12.319 Mbps TX on 1 November and 5.517 Mbps TX on 2 November through 10:40 UTC; these averages can miss brief peaks and include host traffic beyond BinzoLive. No concurrent-call capacity test was performed. Network-port capacity should be evaluated using peak relayed-call telemetry before buying infrastructure.

No production configuration, deployment, service restart or purchase was made. Physical-phone camera, thermal and two-phone WAN checks remain necessary before claiming the reported lag is fully resolved.

### Current VPS and call policy verification, 3 November 2026

A fresh read-only sample found 95% idle CPU, approximately 215 GiB RAM available, healthy API/TURN services, and no new interface drops, errors or UDP buffer errors. The interface now reports **1 Gbps full duplex**, with roughly 0.2 Mbps inbound and 1.0 Mbps outbound during the sample. The running TURN secret matches the API, all three transports authenticate, and the TLS certificate expires on 27 January 2027. No server restart or configuration change was needed for these checks.

A bounded synthetic browser call through two forced-relay peers measured 533 ms RTT over UDP, 593 ms over TCP and 556 ms over TLS. UDP lost 3 of roughly 3,014 packets with 3 ms jitter; TCP/TLS reported no lost packets. Browser congestion control decoded 960x720 at around 20 fps (16 fps in the final TLS sample), despite requesting a 1920x1440 camera and a 2.5 Mbps sender cap. This is a relay-path check, separate from the physical native 1440x1920/30 fps camera benchmark, and does not establish two-phone call quality.

The call policy no longer treats stable propagation delay alone as bandwidth congestion. Native quality sampling uses actual receiver feedback counters and packet intervals, expires stale feedback, and separates incoming impairment from outgoing sender adaptation. Sustained loss, send buffering or encoder pressure can reduce sender work; recovery increases one step after fresh healthy evidence and a dwell period. Sustained RTT at or above 1.2 seconds can still display a warning without reducing resolution by itself. Native capture remains 1920x1440 at 30 fps. Both native and browser peers bundle audio/video on one ICE transport.

The active video call fills the display, including while its filter dock is open. Controls use system insets independently of the video background. Standalone setup and picture-in-picture previews retain their whole-image framing. Foreground incoming ringing uses verified server state for both account roles and hands audio to the existing Android call notification when present.

The relay's IP geolocation remains Kansas City, US. The user confirmed no nearby India/Singapore endpoint is available. The current measurements do not show a CPU, memory or bandwidth bottleneck; geographic propagation delay remains on relayed calls. Credentials and real account calls are excluded from the diagnostics.

## Historical release validation

The release evidence below predates the native Android migration. Native build/controller checks and physical-device camera/two-phone call checks must be assessed separately; historical browser FPS results are not proof of native throughput.

Signed Android release **1.1.9 / build 18** passed package/version and signer verification, a real non-debuggable Android WebView boot, and a minimal real online-authorization pixel check using the packaged worker and production runtime. The signing certificate matches the existing app. The single temporary provider response and instrumentation helper were removed. The Facebetter suite, call-performance suite, TypeScript checks and thirteen functional call/startup/loading suites passed; the licensed worker suite separately passed ten cases. The loading-suite correction updates its expectations for the existing pinned BinzoLive conversation rather than changing product behavior.

The APK and checksum manifest are at `artifacts/releases/BinzoLive-1.1.9.apk` and `BinzoLive-1.1.9.json`. SHA-256: `3608d97c0bb5dee29060a28561a1f14e363d5c7f29e985dd24bdc86959cd132d`.

Sanitized local evidence is under `artifacts/video-performance/`: `beauty-actual-desktop.json`, `raw-call-comparison.json`, `android-beauty-results.json`, `relay-results.json`, and `video-performance-findings-2026-11-02.md`. The raw VPS audit is under `../.codex-reference/` at workspace level. Credentials are excluded from reports.
