# MenuCloud Project Scope

## Purpose

MenuCloud is a cloud-hosted SaaS for administrators to manage multiple restaurants and their digital menus, and for customers to view each restaurant's current menu on a full-screen display.

## Phase 1 Scope Baseline

The project will deliver:

- Secure administrator sign-in and protected management operations.
- Restaurant records with unique IDs and display slugs.
- Manual subscription-plan and entitlement management.
- Menu image upload, replacement as an immutable version, preview, and history.
- A public, full-screen digital menu at a unique restaurant URL.
- Subscription enforcement for menu administration and public display.
- Automatic current-menu refresh through five-second polling.
- Responsive administrator dashboard with accessible loading, success, empty, and error states.
- PostgreSQL with `auth_schema`, `restaurant_schema`, and `menu_schema`.
- Three independently runnable Node.js/Express/TypeScript business services behind an Nginx API gateway.
- Deployment planning for Docker Compose and AWS EC2, RDS PostgreSQL, S3, and CloudWatch.

## Users and Access

- **Administrator:** Authenticated operator who manages restaurants, subscriptions, and menus.
- **Display visitor:** Unauthenticated customer who views the published menu for a restaurant with an eligible subscription.

No restaurant-owner account, customer account, payment processing, or public editing is included in the baseline.

## Product and Technical Boundaries

- One administrator role is sufficient for the initial release; authorization remains centralized in signed JWT claims and service-side checks.
- Subscription changes are managed by an administrator. Payment collection, invoicing, and payment-provider integrations are out of scope.
- Menu images are stored in private S3 storage; PostgreSQL stores metadata and object keys, not image bytes.
- The services share one managed PostgreSQL database instance while owning separate schemas and migrations.
- Cross-service references use stable UUIDs and REST lookups, not cross-schema foreign keys.
- The API gateway routes and applies edge limits; every business service remains responsible for authorization and validation.
- The display URL uses a unique, URL-safe restaurant slug; the display page polls the public menu endpoint every five seconds.
- The five phases in `DEVELOPMENT_ROADMAP.md` are the complete project delivery sequence. Phase 1 produces planning documents only.

## Acceptance Outcomes

The release is ready when the Phase 5 verification demonstrates the required administrator workflows, menu version history, subscription enforcement, public display and five-second updates, responsive states, and a documented AWS deployment path.
