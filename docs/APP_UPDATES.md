# Mandatory Android app updates

Install the updater bootstrap APK (version 1.0.6, Android build 3) once on
pre-updater devices. Their existing APK cannot acquire native installer code
remotely. Its signing certificate matches the current live build, so this is an
upgrade that preserves app data. Backend deployment alone does not activate an
update: the current legacy release stays non-enforcing until staff publish a
verified updater-capable APK.

For subsequent releases:

1. Run `npm run release:version -- <versionName>` before building. Keep the
   existing signing key and updater plugin enabled. See [native build details](NATIVE_UPDATES.md).
2. Run `npm run build:apk`, upload the signed APK in **Admin → App releases**, and save
   the draft. The server extracts the real package, build number and version;
   the admin label does not change the Android manifest. Start the signed APK
   on a device and verify production connectivity before publishing.
3. Review the draft, choose **Publish update**, then pick **Optional update**
   (default) or **Required update** and confirm. Publication requires an
   updater-capable APK with a strictly higher build number. It always changes
   the download pointer; only a required update raises the minimum supported
   build. Installed builds above that minimum keep working, including calls.
   The server cryptographically verifies the APK with Android's official
   verifier and requires the existing app's signing certificate before saving
   a release. Another signing key cannot become a mandatory update.

After a required publication, outdated and headerless legacy clients are blocked
by HTTP 426. Legacy clients still need their one-time bootstrap installation;
they cannot show the new native update screen from their old code. Current
devices check before mounting the app, every 30 seconds while active, on resume,
on a release socket event, and after a 426. An unavailable or invalid version
check keeps the installed app available with a small connection/server notice
and retry; it never replaces a running screen or discards its draft. A cached
allowed policy opens immediately while the latest policy is checked in the
background. A known mandatory release stays locked offline,
except that a call or checkout already in progress remains visible until its
own terminal or cancellation boundary. The pending update is applied afterward.

The activity registry in `src/app-update-activity.ts` tracks native-owned call
and purchase leases before asynchronous work starts. Publication, HTTP 426,
foreground checks, and transient check errors cannot replace the WebView while
such a lease is active. Overlapping call and purchase leases must both finish.
Once an update is required, the server rejects new outgoing calls and new
checkout attempts. Real incoming calls remain answerable, including calls
placed after publication; the signed-in recipient and live call are checked
by the server. The native incoming surface requests this recovery as soon as
verification finishes, without waiting for a public version lookup. It never
downloads or installs an update before answering. The update gate resumes
after the call and any other protected activity finish.

For process death during an external payment, the coordinator can request
authenticated `GET /api/v1/app/update-session`. Its `{deferUntil,activities}`
response is proved from the account's pre-publication call/payment rows or
live incoming calls and bounded expiry. A fresh valid recovery lease allows the bridge to restore and
verify that existing operation. It is never cached as permission to bypass a
cold-start update check. Public version checks still carry no account tokens.

The native update screen has no skip or dismiss action. It downloads the stable
release URL, displays progress, verifies the APK, and opens Android's installer.
Android may first require “Allow from this source” for BinzoLive. Cancelling
settings or installation keeps the app locked. Only an installed current build
passes the policy check. Downloading the file or opening the installer is not
treated as a completed update. Account credentials are retained.

Incoming answers reuse the fresh authenticated `/calls/:id/incoming` snapshot
instead of waiting for a second update-session request. Verification starts
before native build metadata finishes loading. Admission still requires the
current native action, its current session, the unexpired snapshot and a native
call lease for that exact call. The snapshot keeps its original age when Open
becomes Answer; it is never persisted as update permission. While the call is
active, newly received update policy is deferred and installation is blocked.
Releasing the call lease restores a known mandatory update immediately; a
pending startup policy check resumes when no protected activity remains.
Fast admission also retires older update-session reads, so their late responses
cannot reopen the app after the verified call has ended.

The coordinator lives in `src/app-update-controller.ts`; metadata and public
checks live in `src/app-update-policy.ts`. `App.tsx` mounts the WebView only when
the coordinator allows access. Mandatory publication does not end an ongoing
call or interrupt a payment. The backend keeps their continuation endpoints
and socket recovery available until they finish or expire, then enforces the
update. Public update/download and terminal cleanup routes stay available.

Requests carry native `X-App-Platform`, `X-App-Version-Code`, and
`X-App-Update-Capable` headers. Socket authentication carries the equivalent
`appPlatform`, `appVersionCode`, and `appUpdateCapable` fields. These are client
compatibility controls; they are not account authentication or proof of a
tamper-resistant client.

Public protocol:

```text
GET /api/v1/app/update-check?platform=android&versionCode=2
GET /api/v1/app/releases/<release-id>/download
socket event: app:release-updated (policy invalidation only)
```

The first endpoint returns `{success:true,data:{updateRequired,
minimumVersionCode,release}}` without account credentials. The second redirects
to immutable release storage. Checks and redirect responses are not cached.
Metadata pins package, actual version, byte length and SHA-256; the download
path must match the release ID. Native code restricts HTTPS hosts and validates
the installed signer's certificate, package and target build before every
installer request. The system installer performs final APK installation checks.

Run `npm run test:app-updates`, `npm run test:native-updater`, the existing
API/bridge checks, TypeScript and a signed Android build when changing this flow.
Admin/backend have separate release-policy tests. Use an emulator for an
installation check; never publish a fabricated production release to test a gate.
