# MenuCloud Local Product Upgrade Report

## Initial Gap Analysis

Assessment was based on the eight Phase 1 documents, all current frontend pages and shared components, all three service route implementations and tests, Prisma models/migrations, root/workspace configuration, and Nginx configuration. No AWS resources or cloud services were inspected or changed.

### Implemented

- Three Express/TypeScript services with service-owned PostgreSQL schemas and Prisma migrations.
- Administrator login with bcrypt verification, signed expiring JWTs, and protected API routes.
- Restaurant CRUD, unique database slug, subscription history, effective dates, and active-subscription eligibility checks.
- Menu upload to local filesystem storage, MIME signature checks, size limit, version history, and public current-menu endpoint.
- React/Vite/TypeScript/Tailwind administrator dashboard, restaurant workflows, menu-management screen, profile, route protection, and public menu route.
- Nginx routing for the application, service APIs, and public menu API.
- Backend test suites and successful production builds from the prior phase.

### Partially Implemented

- **Dashboard:** Real restaurant data is shown, but active counts did not account for effective subscription dates; inactive subscriptions, total menu count, recent activity, and subscription summaries were absent. Dashboard fetched only the first 100 restaurants and had a single spinner rather than skeleton/independent empty states.
- **Restaurant administration:** Basic search/status filtering existed, but there was no sorting or pagination. Slug shape was checked by the UI and database uniqueness existed, but collision feedback was not field-specific and generated codes were vulnerable to concurrent allocation.
- **Subscriptions:** Status, plan, and dates were present, but state summaries and expiry classification were incomplete. Subscription actions did not have consistent confirmations/history feedback.
- **Menu workflows:** Current upload and history worked. Upload progress was only a button label; strict image decoding/content validation, restoration, and explicit stale-version handling were missing. Local file storage intentionally remains in place for this phase.
- **Public display:** Five-second polling compared version IDs, but fetches could overlap, recovery after a transient error was weak, and the page did not make stale/current status especially clear. Backend API returns the full current-menu object on every poll; no lighter version-check endpoint exists.
- **Security:** JWT checks and server-side validation existed. Login attempts were not rate-limited; security headers, structured request correlation, consistent database error mapping, and robust token-expiry synchronization in the UI were missing. Local development `.env` files exist and must remain untracked and must never be treated as production configuration.
- **UX:** Core routes worked, but there was no reusable toast system or loading skeleton system; some clipboard operations relied on browser clipboard support.
- **Operational reliability:** Errors were logged to console and stack traces were not returned to clients, but logs were unstructured and backend failures did not have consistent codes/availability messaging.
- **Automated frontend coverage:** No frontend test suite or end-to-end harness existed; existing tests covered only a few backend auth/error paths.

### Missing / High Priority Before Deployment

1. Efficient, accurate dashboard summary endpoints for restaurant/subscription counts and total menus, without counting UI samples as global totals.
2. Safe restaurant-code allocation under concurrent creates; database-enforced slug uniqueness with clear conflict response.
3. Login rate limiting and standard security headers on all services.
4. Upload validation that rejects malformed image payloads (not just matching a file signature), reports upload progress, and does not leave storage debris on failed metadata writes.
5. Explicit handling and verification of restaurant/subscription eligibility for menu operations, while retaining existing records and service boundaries.
6. Consistent user feedback for copy, save, upload, activate/cancel, errors, empty states, and stale display updates.
7. Reproducible focused regression tests for the highest-risk workflows and all workspace builds.
8. Production remains blocked on Phase 4 items: TLS/secret provisioning, private S3 storage, container/runtime isolation, least-privilege AWS/database roles, and deployment/recovery validation.

## Baseline Data and Change Safety

At assessment time PostgreSQL was accepting connections and `menucloud` contained 4 restaurants, 4 subscriptions, 2 menus, 4 menu versions, and 1 administrator. Existing rows must be preserved; any database work in this upgrade is additive and uses migrations only. No destructive operation is in scope.

## Upgrade Execution Record

Implementation changes, migrations, tests, and remaining gaps are recorded below as the local product upgrade proceeds. No Phase 4 deployment work is included.
