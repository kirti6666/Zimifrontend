# Native gift animations (Android VAP)

Android builds that contain `modules/binzo-gift-player` play a catalog gift's transparent animation with the phone's hardware H.264 decoder and draw it with the GPU, on a layer above the page and the call video. Everything else keeps the page's own playback ([GIFT_PLAYBACK.md](GIFT_PLAYBACK.md)): iOS, browser previews, older app builds, gifts without a VAP version, reduced motion, and any native failure before the first frame.

Animations are presentation only. Wallet debits, host earnings, receipts and gift counts come from the server's committed transfer, exactly as before; no animation event is trusted as proof of anything, and combining, skipping or replacing animations never touches a transaction.

## Format and player

- **Format:** Tencent [VAP](https://github.com/Tencent/vap). One H.264 MP4 carries each frame twice, side by side: the colour premultiplied by alpha, and the alpha as grey. A top-level `vapc` box holds the JSON layout (format version 2). Files the server makes also play in Tencent's own players, and VapTool exports can be uploaded as they are.
- **Player:** our own (`GiftPlayer.kt`), not Tencent's library. The open-source `io.github.tencent:vap` 2.0.28 dates from 2022, depends on deprecated Kotlin artifacts, and Tencent documents grey edges and dark corners from its renderer. The maintained Vap Pro SDK only plays after registering a licence for the app's package. Because the assets are standard VAP, Vap Pro could replace this renderer later without new files.
- **Pipeline:** `MediaExtractor` → hardware `MediaCodec` (never a software decoder) → decoder `SurfaceTexture` → GLES2 shader that joins colour and alpha → transparent `TextureView`. Frames are paced by their timestamps on the decoder thread and late frames are dropped rather than slowing the animation. The shader cleans compression noise out of alpha (below 3/255 is transparent, above 252/255 opaque) and keeps colour premultiplied and never brighter than its alpha, so edges carry no dark or bright fringe.
- **Not supported:** fusion (`vapx`) files with replaceable images or text (refused; the page plays its copy), audio (gifts are muted), SVGA and Lottie (no assets use them), iOS native playback.

## How a gift plays

1. The app reads the catalog itself; `giftAnimationFrom` (`src/gifts/protocol.ts`) accepts `media.animation` only when every field is valid (HTTPS URL, size up to 20 MB, SHA-256, dimensions, frame rate, duration). Anything unexpected is dropped and the gift keeps its normal playback.
2. `web/gift-playback.js` keeps the queue: order, transfer identity, replacement of the current call gift, flood cap (12 queued). For a gift with a VAP version it sends `gift.play` with the gift's **catalog media URL**, its playback box and `context` (`call` or `chat`), then `gift.layout`, `gift.stop` and `gift.preload` as needed. The app answers with `gift.playback` (`started`, `ended`, `error`). The app plays only files from the catalog it fetched itself, so the page can never make it download an arbitrary address.
3. `src/gifts/controller.ts` picks a size, takes the verified file from the cache or downloads it, and shows `GiftAnimationLayer` (`src/gifts/view.tsx`) at the playback box (contain). During a call (background preloading is paused, so a member's first gifts are often cold) it plays any size of that gift already on disk, no larger than the device's choice, joins one that is downloading, or else downloads the smallest size.
4. Fallbacks: a cold chat download over 8 s hands the gift back to the page (the download continues for next time); a cold call download waits up to 30 s, and on that timeout the page finishes the gift instead of fetching its much larger WebM on the call's connection; any other error before the first frame hands the gift back to the page; a surface that never paints in 4 s, or never ends within its duration plus 5 s, is stopped.

The layer sits above the WebView and the native call video, never takes touches (`pointerEvents="none"`) and is hidden from accessibility. The `TextureView` exists only while a gift plays and hides, while keeping time, when the page covers the playback box with a sheet or dialog. Decoding uses its own thread, `MediaCodec` and EGL context; the call's camera, encoder and WebRTC decoder are not touched. One gift plays at a time; a newer gift stops the current one (40 ms measured) and starts on the same surface.

## Size per device (`src/gifts/quality.ts`)

| Device class | Rule (as Android reports it) | Order tried |
|---|---|---|
| low | no hardware AVC, low-RAM flag, under 2.8 GB RAM, 4 cores or fewer, or Android 7 | low, standard, high |
| standard | everything else | standard, low, high |
| high | 5.2 GB RAM or more, 8 cores or more, screen long side 2000 px or more | high, standard, low (standard first during a call) |

A variant is used only when a hardware decoder accepts its video size and frame rate (`giftVideoSupported`). Dropping more than 12% of frames, a decoder error, a stall or a GL error moves later gifts of that session one step down (two at most).

Gift presentation now requests **1.25x speed** from `GIFT_PLAYBACK_RATE` in `src/gifts/protocol.ts`, matching the web player. Native timestamps and the final frame interval are divided by the rate; the decoder traverses the file once. Hardware support is checked for the faster effective frame rate. Started events report the actual rate so older installed native modules retain correct 1x completion/watchdog timing until upgraded. Duplicate play IDs and started callbacks are ignored; a destroyed surface cannot start the same request again. An interruption after the first rendered frame ends the gift without replaying a web fallback.

## Cache (`GiftAssetCache.kt`)

- `cacheDir/gift-vap/<sha256>.mp4`: content-addressed, so a changed file is a new file and a cached one is never re-downloaded.
- HTTPS only, at most 20 MB. Size and SHA-256 are checked while streaming; a file becomes visible only after both match.
- Two downloads at a time; requests for the same file share one download; three attempts (0.5 s, then 2 s apart) except for HTTP 4xx and cancellation.
- Trimmed to 200 MB, least recently used first. Files that are playing are pinned and never evicted. Files no longer in the catalog are removed when a catalog arrives.
- After the authenticated startup catalog arrives, `src/gifts/preload.ts` queues every gift's device-compatible call variant, then the sharper chat variant on capable phones. It runs one background transfer at a time on Wi-Fi **or mobile data**, without blocking launch. Cached files are reused across app launches; a changed SHA-256 downloads a new version.
- The disk budget starts at 200 MiB and grows to the selected catalog's byte size plus 20 MiB, capped at 1 GiB. Catalogs beyond that cap keep a stable fitting subset instead of repeatedly evicting and downloading their own files; remaining gifts download on selection/playback. The native cache retains 32 MiB of free device storage and refuses a download that cannot fit.
- Bulk work pauses/cancels when the app backgrounds, a call starts, connectivity is lost or an animation plays. The active animation's shared download is protected. Work resumes after the call, on foreground return or network recovery. Each failed file gets the native retry policy plus one delayed background round; later recovery allows another attempt. Sign-out clears queued catalog work, retaining useful disk files.
- Local cache hits check the catalog byte length without hashing the whole file on the UI thread. A truncated cache file is fetched and verified again. A request made immediately after cancellation waits for old writer cleanup before starting a replacement.

The gift catalog requires authentication. On a fresh installation preloading therefore starts after sign-in/onboarding supplies the catalog, not on the unauthenticated login screen. Existing signed-in installations warm as the app's normal startup catalog arrives. First-use download time still depends on network speed; cache files can also be removed by the OS under storage pressure.

The renderer resolves GL bindings once per program and uses high-precision packed texture coordinates where supported, reducing per-frame allocations and coordinate rounding on large canvases. Older GLES2 hardware falls back to its supported precision. Original authored pixels and canvas proportions are preserved; runtime scaling cannot restore missing source detail.

## Logging

`history()` keeps the last 30 plays: quality, bytes, cached, first-frame time, frames, dropped frames, played time, latest frame, decoder name and error code. Failures report `GIFT_VAP_<CODE>` warnings (`DOWNLOAD_FAILED`, `DECODER_STALLED`, `DECODER_ERROR`, `GL_ERROR`, `INVALID_FILE`, `UNSUPPORTED`, `NO_FRAMES`, `PLAYBACK_FAILED`) and `GIFT_VAP_FRAMES_DROPPED` through the app's diagnostics. Logs carry no URLs, tokens, account IDs or amounts; the native log names a file by the first 12 characters of its hash.

## Server files

Upload in the admin dashboard's gift catalog:

- **Green- or black-screen MP4** (or a GIF whose H.264 copy is smaller): the server removes the background once and publishes, from the same frames, the transparent WebM every app plays (`media.url`) and VAP versions (`media.animation`). VAP files have premultiplied colour, full-resolution alpha 16 px to the right (portrait and square) or below (landscape), dimensions that are multiples of 16, H.264 High, limited range, and the `vapc` box at the end of the file.
- **VapTool MP4** (has a `vapc` box), up to 20 MB: kept byte for byte as one variant (`vap-upload`) and unpacked into a transparent WebM and cover for older apps.

| Size | Visible canvas (9:16) | Packed video | H.264 CRF |
|---|---|---|---|
| high | 1080 × 1920 | 2192 × 1920 | 24 |
| standard | 720 × 1280 | 1456 × 1280 | 23 |
| low | 540 × 960 | 1104 × 960 | 25 |

Sizes are never upscaled: a smaller source gets one size at its own resolution, and a size that differs little from standard is skipped. Each file must stay under 20 MB (an 8 s, 24 FPS gift is about 2.3 MB low, 4.3 MB standard, 8 MB high).

**Colour matrix.** Packed videos up to 720 × 576 either way (what Android treats as SD) are encoded and tagged as BT.601; larger ones as BT.709. Phones convert SD video with BT.601 whatever its tag says: a BT.709-tagged 624 × 304 file showed pure red as 234, 0, 2 on the test phone. Above SD that phone followed the tag, and untagged files (VapTool's default) decoded as BT.601, which is how VapTool encodes them. `GIFT_SMOKE_MATRIX_SURVEY=1` repeats this survey on another phone.

Catalog field (optional; older apps ignore it), largest size first:

```json
"animation": { "type": "vap", "version": 1, "width": 720, "height": 1280, "fps": 24, "frames": 192, "durationMs": 8000,
  "variants": [{ "quality": "standard", "key": "gift-animations/<32 hex>.mp4", "url": "https://…/gift-animations/<32 hex>.mp4",
    "bytes": 4271355, "sha256": "<64 hex>", "profile": "vap-v1", "width": 720, "height": 1280, "videoWidth": 1456, "videoHeight": 1280,
    "fps": 24, "frames": 192, "durationMs": 8000 }] }
```

**For designers:** 2 to 6 seconds, 24 to 30 FPS, 720 × 1280 or 1080 × 1920 portrait on a flat green or black screen, no audio. Art under 576 px on its longest side plays, but looks soft on large screens.

## Adding and migrating gifts

- New gift: admin dashboard → Gifts → upload the original MP4 or a VapTool MP4. The gift form lists the Android VAP sizes and can preview the animation with the same shader as the phone; gift cards show "Android VAP · N sizes".
- Existing gifts: upload the original MP4 again, or on the server after deploying the backend run `node dist/scripts/reprocess-gift-media.js --vap` (dry run) and then `--vap --apply`. It converts gifts whose original MP4 was kept; GIFs gain VAP only when the H.264 copy is smaller; WebP, SVG and WebMs without a kept original need their original uploaded again. Old objects stay for receipts and phone caches.
- A source whose transparent WebM would exceed 30 MB fails processing (for example `Colorful_firework`); shorten it or lower its resolution.

## Tests

- `npm run test:native-gifts`: catalog parsing, message validation, quality choice, controller timing, fallbacks, downgrades, preloading and the page's native path.
- `node scripts/test-native-gift-cache.cjs`: 12 deterministic tests against the compiled native cache, including immediate retry after cancellation, file repair, deduplication and pinned LRU behavior. Compile first with `android/gradlew :binzo-gift-player:bundleLibRuntimeToJarDebug`.
- `npm run test:gift-playback`: includes browser tests for whole-catalog caching, offline playback after document restart, call/background pauses and foreground recovery.
- `node scripts/test-native-gift-player.cjs <serial> [vap-dir]`: on a USB-connected phone. Builds a small self-instrumented APK (`com.binzolive.giftsmoke`) from the module's compiled classes, plays synthetic and real VAP files, reads back composited pixels, measures first frame, dropped frames, CPU and memory, checks stop and replace, two decoders at once and the verified HTTPS cache, then uninstalls itself. The installed BinzoLive app is not touched. Build the app once first (`npx expo run:android` or `gradlew :app:assembleDebug`). The report is saved to `artifacts/native-gift-player-device.log`.
- `node scripts/test-native-gift-speed.cjs <serial> [vap-dir]`: the same pixel/decoder checks at 1.25x, requiring one started/ended lifecycle and the shorter complete timeline. The isolated speed test does not alter the original smoke runner or installed BinzoLive app.
- Backend: `npx tsx --test tests/gift-vap.test.ts tests/gift-video-processing.test.ts` (real ffmpeg; production uses Debian's ffmpeg 5.1).
- Admin dashboard: `npm test` includes `tests/gift-vap.test.ts`.

## Measured on a phone

realme RMX2001, Android 11, 5.7 GB RAM, 8 cores, 1080 × 2285, decoder `OMX.MTK.VIDEO.DECODER.AVC`; 2026-12-10, three runs each, files already on the phone.

| File | First frame | Frames shown | Dropped | Played vs file | CPU (one core) |
|---|---|---|---|---|---|
| Golden Rose low, 1104 × 960, 2.3 MB | 144–183 ms | 192 of 192 | 0 | 8002 of 8000 ms | 30–34% |
| Golden Rose standard, 1456 × 1280, 4.3 MB | 147–206 ms | 192 of 192 | 0 | 8002 of 8000 ms | 28% |
| Golden Rose high, 2192 × 1920, 8.0 MB | 247–293 ms | 192 of 192 | 0 | 8003 of 8000 ms | 28–29% |
| Tencent demo, 752 × 880, 1.5 MB | 170–186 ms | 80 of 80 | 0 | 3202 of 3200 ms | 30–31% |

- CPU is the whole test process, including the GL thread that stands in for the screen compositor.
- Standard and low together: 0 dropped frames each.
- Stop: 40 ms, then the next gift played on the same surface.
- Memory: process PSS 37 MB before and after all plays. This phone reports no graphics memory per process, so GPU memory was not measured.
- Cache: 1.5 MB HTTPS download in 1.9 s, SHA-256 verified.

Not measured yet: the in-app overlay above a live call on real accounts. That needs the backend deployed (so the catalog carries `media.animation`) and an APK containing the module.

### Optimization regression, 2026-12-10

The updated module compiled and passed 169 checks on the same realme RMX2001, including exact colour, alpha and orientation for seven synthetic files through 1080p. Three cached Tencent demo plays started in 212/180/212 ms, showed all 80 frames with zero drops, and ran for 3203/3203/3202 ms against a 3200 ms source. Process PSS was 36 MB before, during and after this short test. The 1,519,065-byte HTTPS cache fixture downloaded in 943 ms and passed integrity/failure checks. Report: `artifacts/native-gift-player-device.log`.

An initial cold timing failure exposed decoder/GL initialization consuming the animation timeline. The player now anchors that timeline to the first presented frame; the final run passed. These measurements are a device regression check, not proof of sub-200-ms startup on every gift/device or of live-call, long-session or thermal performance. Existing low-resolution sources still require better originals for additional detail.

Build the updated web bundle with `npm run build:web`, then use `npm run android:rebuild` for an Android development build containing the native changes. A web bundle update alone cannot update the native renderer/cache. This work did not publish a release APK or change the installed BinzoLive app.

The subsequent 1.25x speed regression passed 189 physical-device checks on the same phone: the 3.2-second Tencent source completed in 2.563-2.564 seconds, all 80 frames once, zero dropped frames and exactly one start/end callback. First-frame startup was 160-182 ms and process PSS remained 36 MB in the short run. Seven colour/alpha fixtures through 1080p passed. Report: `artifacts/native-gift-speed-device.log`. The Expo view's surface-recreation guard compiled; this isolated test directly exercises the player, not a full live-call view lifecycle.
