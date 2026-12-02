# Monitoring and issue reports

## Where to find it

- Admin dashboard: **System → Monitoring → Events & health**. View server warnings/errors, failed HTTP requests and app diagnostics. Search codes/actions, filter by source, severity, category, status and date range, paginate, and resolve or reopen events. Optional refresh runs every 30 seconds while the tab is visible.
- Admin dashboard: **System → Monitoring → User reports**. This uses the existing private Support inbox, including categories, assignees, replies and open/in-progress/resolved status. The original Support inbox remains available.
- Mobile app: **Settings → Help & support → Report an issue**. Members and hosts can describe any app issue, choose a category and submit it. The server-confirmed conversation shows its reference, submitted date/time, replies and status. Failed submissions retain their text and retry identity; general support and issue reports have separate drafts.

The report form includes quick category choices, category-specific prompts and live completion feedback. These controls update in place without replacing focused fields or inserting text into the report. Submitted conversations have a copy-reference action that confirms actual clipboard success, with a selectable reference when copying is unavailable.

Monitoring dates display in **Asia/Kolkata (IST)**. Event filters use server receipt time; details also show the device's occurrence time, which may precede receipt after an offline period. Reports/messages retain their original server timestamps.

Admin metric cards open the summary's exact 24-hour window. Quick 1-hour, 24-hour and 7-day ranges roll forward on refresh using the server clock, so newly received events remain visible. Applied filters can be removed individually. The event list supports previous/next detail navigation, copying a searchable event reference, and visible refresh/review feedback. Status changes wait for server acknowledgement; stale or unavailable event details cannot be changed.

## Permissions and data

Monitoring events/health require `settings:read`; resolve/reopen requires `settings:write` and creates an admin audit record. User reports require `support:read`, and replies/status changes retain existing `support:write` rules. Support-only staff can open the User reports tab without access to server events.

Automatic diagnostics contain fixed error codes, safe application actions, app version/platform, optional HTTP status and the authenticated account ID assigned by the server. They exclude request/response bodies, query values, access/refresh tokens, passwords, private conversation content, raw exception messages and stack traces. HTTP events use route templates. Server messages are restricted to known static labels; other log messages receive a generic label. Full pre-existing server log files are not exposed through the dashboard.

Events expire after 30 days through a MongoDB TTL index; expired rows are excluded from reads immediately. Permanent account deletion also removes that account's client events. User report retention and deletion continue to use the existing support lifecycle.

## Collection boundaries

The mobile client reports authenticated API failures (transport/timeouts, malformed responses and HTTP 5xx), background data parsing failures, WebView load/renderer/runtime errors, native JavaScript errors and failed call media connections. Expected validation, balance, permission and authentication refusals are not automatically classified as bugs. Reports can still be submitted for these experiences.

Uploads are asynchronous and do not block normal app actions or calls. The client deduplicates identical diagnostics for one minute, admits at most 20 per minute, and keeps up to 40 pending events in memory for 30 minutes. Offline/timeouts/server failures retry with bounded backoff. A 401 waits for the normal API token refresh; telemetry never refreshes login credentials itself. Account changes/logout discard pending events and abort old deliveries. A separate upload transport prevents diagnostic failures from recursively producing more diagnostics.

This is best-effort application monitoring, not an external uptime or native crash-reporting service. OS process termination, a device that never reconnects, and errors before a signed-in session is available may not be delivered. The memory queue does not survive an app restart. Historical log files are not backfilled. Health describes the serving API worker's dependency connections; event counts are shared across workers. The UI reports unavailable data when the API cannot be reached. Server intake is also bounded; queue/drop counts make dropped events visible.

## API and rollout

- `POST /api/v1/diagnostics/events`: authenticated, rate-limited, idempotent per account and `eventId`; the server rejects forged ownership/source and unknown payload fields. Returns 202 with `{ success: true, data: { accepted: true, eventId } }`.
- `GET /api/v1/admin/monitoring/events`: paginated events, optional `source`, `severity`, `category`, `status`, `q`, `from`, `to`.
- `GET /api/v1/admin/monitoring/summary`: checked time, uptime, dependency state, last-24-hour counts, queue/drop counts and retention.
- `PATCH /api/v1/admin/monitoring/events/:id`: `{ status: "open" | "resolved" }` with the existing protected admin session and CSRF handling.
- User reports keep the existing `/support/tickets` and `/admin/support/tickets` contracts.

Deploy the backend and its monitoring indexes first, then the admin dashboard, then distribute an updated mobile build. Existing support reports work with the previous backend, but automatic app diagnostics require the new ingestion route. New server events begin after backend rollout; new app events require the updated app. This implementation does not publish an APK or change the mandatory update policy.

## Verification

`npm run test:diagnostics` checks payload minimization, queue limits, retry identity, timeout/abort behavior, account retirement, runtime interception and the web bridge boundary. API transport tests also cover delayed failures after an account switch. `npm run test:support` includes the real-browser issue report flow for members and hosts, retry/draft preservation, timestamps, staff follow-ups and status changes. Backend monitoring tests cover authenticated ingestion, concurrent retries, permission/CSRF checks, redaction, time filters, retention, transactional resolution/audit, capture failure isolation and account purge races. Admin tests cover permissions and date/filter conversion, with browser checks for the interactive screen.
