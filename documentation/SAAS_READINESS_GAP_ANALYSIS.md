# MenuCloud SaaS Readiness Assessment

Assessment date: 2026-12-02

## Assessment Scope

Reviewed the eight Phase 1 design documents, the existing market-upgrade report, frontend source structure, all three service route implementations and tests, Prisma schemas and migration files, Nginx routing, workspace scripts, and the local PostgreSQL database. No application code or business data was changed for this assessment. Docker and AWS work remain out of scope.

The workspace is not a Git repository (`git status` reports that no repository exists), so a Git diff or commit history cannot be inspected. Existing files were inspected directly.

## Existing Functionality

- **Authentication:** One administrator model, bcrypt password verification, short-lived JWT login/session endpoints, token verification, request IDs, Helmet headers, and login rate limiting.
- **Restaurant administration:** Admin-protected create/list/detail/update routes, generated restaurant codes, unique slugs, search/filter/sort/pagination, subscription history, effective dates, and menu eligibility checks.
- **Subscription behavior:** Manual status and date changes with retained records. Eligibility is checked by restaurant status, subscription status, start date, and end date.
- **Menu handling:** One image-based menu record per restaurant, immutable uploaded image versions, local filesystem storage, image validation, version history, and restore-as-new-version.
- **Public display:** Public route by restaurant slug, eligibility checks, current menu image response, and frontend five-second polling.
- **Admin frontend:** Login, protected dashboard, restaurant list/create/detail/edit, manual subscription actions, image menu workflows, administrator profile, toast feedback, and public display.
- **Operational setup:** Three Express/TypeScript workspaces, three PostgreSQL schemas, Prisma migrations, and Nginx routes.

## Missing and Incomplete Commercial SaaS Capabilities

| Area | Assessment |
|---|---|
| User accounts and tenant ownership | The current authentication schema has only `AdminUser`. There are no restaurant-owner identities, tenant memberships, invitations, or owner-scoped authorization. |
| Roles and super admin | Current tokens identify the administrator type, but there is no implemented role model or independent super-admin/restaurant-owner permission boundary. |
| Plans and entitlements | Subscription `planCode` is a string. There is no plan catalog, configurable feature/limit set, quota enforcement, usage ledger, or upgrade/downgrade workflow. |
| Restaurant profile | Current profile is limited to name, slug, email, and lifecycle status. Logo, cover image, address/contact details, opening hours, and settings are not modeled. |
| Structured menus | The menu schema stores versioned images only. It has no editable menus, categories, food items, item prices, availability, or publishing state. |
| QR codes | There are no QR creation, download, or scan tracking workflows. |
| Analytics | There are activity logs, but no recorded page/menu views, QR scans, item interactions, or analytics aggregation. |
| Billing | No payment provider, payment records, verified webhook flow, or revenue data exists. A plan status is not proof of payment. |
| Team management | No member invitations, restaurant roles, or tenant-scoped team operations exist. |
| Frontend QA | Frontend package has no test script or browser/end-to-end suite. Existing automated tests are service-level only. |

## Baseline Validation

- Production builds passed: frontend TypeScript/Vite build and all three backend TypeScript builds.
- Backend tests passed: **14 total** (auth 6, restaurant 4, menu 4).
- Frontend automated tests: **not configured**.
- Prisma migration status: all three service schemas report up to date.
- Current database counts (read-only query): **5 restaurants, 6 subscriptions, 3 menus, 5 menu versions, and 1 administrator**. These are current observations, not fixed expected values. The previous `MARKET_LEVEL_UPGRADE_REPORT.md` records an older baseline and is stale for current counts.
- The latest local API smoke attempt reached login and summary endpoints but restaurant creation returned a generic **500**. The error root cause is not yet isolated. No further live business-flow assertions were made; the full flow is therefore unverified.
- Two existing migration files are empty (`20261203100000_add_user_roles` and `20261203100100_add_tenant_accounts_and_plans`). Prisma reports them in migration history and up to date. They must not be retroactively edited; all future schema work must use new additive migrations.

## Proposed Database Changes

All changes must be additive, migration-driven, and preserve the current records:

1. **Identity and tenancy:** Add owner-capable users, restaurant membership/role relations, and tenant ownership references. Preserve the existing administrator row and assign it the platform role using a safe backfill. Do not overload the current subscription row as an identity or tenant boundary.
2. **Plans and entitlements:** Add a platform-owned plan catalog with configurable feature flags and quotas (restaurant, menu, item, history, and analytics limits), and connect subscription records compatibly to plans. Keep the existing plan code for migration compatibility and backfill the current `STANDARD` records to an explicit legacy plan until an administrator changes them.
3. **Usage and lifecycle:** Add durable usage/period counters or derive usage from owned records with indexed queries and transaction-safe limit checks. Retain subscription status/history and add renewal/trial metadata only where required.
4. **Restaurant profile:** Add optional contact/profile fields and settings without making existing rows invalid.
5. **Structured menus:** Add menu/category/item models alongside existing image menu versions. Keep image versions available as legacy menu assets; do not delete or reinterpret them.
6. **Analytics and audit:** Add privacy-minimal event records and indexes for actual menu views, QR scans, and measurable item actions. Preserve existing activity tables.
7. **Billing boundary:** Add provider-independent payment/subscription event interfaces and idempotency records only. Do not record a successful payment unless a configured provider verifies it; no provider credentials are currently specified.

No migration has been created or applied for these proposed changes.

## Implementation Plan (Within the Existing Five-Phase Roadmap)

1. **Restore and verify current workflows:** Diagnose the restaurant-create 500, cover the service/gateway/database path with regression tests, then run a safe API smoke flow using isolated test records and verify cleanup.
2. **Tenant identity and authorization:** Add owner onboarding and restaurant memberships; define owner/manager/editor and platform-admin capabilities; scope every restaurant-owned read/write to membership; preserve the existing admin identity as platform admin. Add cross-tenant denial tests.
3. **Configurable subscription products:** Add plan catalog management, seeded FREE/STARTER/PRO definitions, subscription lifecycle and trial/renewal dates, actual usage queries, and server-side transactional quota enforcement. Add owner-facing plan/usage/upgrades and admin plan controls. Do not advertise or simulate payment completion.
4. **Restaurant and menu product workflows:** Add restaurant profiles/settings and structured menu/category/item editing, publishing, and public rendering while preserving the image-version and restore workflows. Add QR PNG/PDF download and record actual view/scan analytics.
5. **Dashboards, billing boundary, security, and regression:** Add owner and platform dashboards from real aggregate data, audit/usage views, provider-independent billing/webhook adapters that fail closed when unconfigured, and frontend/browser/API tests. Update the market-upgrade and final local-flow reports with results and known limitations.

This plan does not alter the five-phase roadmap and does not start Docker/AWS or S3 work.

## Risks and Decisions Required Before Implementation

- **Migration/backfill risk:** Existing subscriptions have arbitrary `STANDARD` plan codes and must remain usable. A legacy-plan mapping is needed; no existing subscription should be force-converted to a restrictive free tier.
- **Authorization risk:** Introducing tenant roles changes the trust model across all service routes. Every route must be reviewed and tested for tenant scope; the old administrator must not lose platform access.
- **Quota race risk:** Concurrent create/upload requests can exceed a limit unless enforcement and record creation share a transaction or an equivalent serialization guard.
- **Onboarding risk:** Public owner registration needs an abuse-control and email-verification policy. No email-delivery provider is configured.
- **Product definition risk:** “Limited,” “higher,” “extended,” and “unlimited” need concrete configurable quota values. Trial duration and whether signup is public or invitation-based are unspecified.
- **Billing risk:** No payment provider, currency, plan prices, or webhook secrets are configured. Payment integration must remain explicitly incomplete until these are supplied.
- **QR/PDF dependencies:** PNG/PDF export may require narrowly scoped packages; avoid adding dependencies until the implementation is approved.
- **Operational risk:** Local image files remain ephemeral/local-development storage. Durable object storage belongs to the later deployment phase.
- **Scope risk:** Owner portal, super-admin controls, structured menu editor, analytics, QR, quotas, and billing boundaries are a substantial set of interdependent changes; they should be delivered in the ordered batches above, not as one unverified rewrite.

## Approval Gate

No SaaS implementation changes have been made. Before implementation, confirm:

1. Whether restaurant-owner signup is self-service or invitation-only.
2. Concrete FREE and STARTER quotas (PRO may remain unlimited), including history retention.
3. Trial duration.

Recommended starting defaults are self-service signup only after verification/abuse controls are selected; FREE = 1 restaurant, 1 menu, 25 items, 5 retained versions; STARTER = 1 restaurant, 10 menus, 500 items, 50 retained versions; PRO = unlimited restaurant/menu/item quotas and unlimited history; 14-day trial. Every value remains editable in the plan catalog.