# MenuCloud Requirements

## Functional Requirements

### Authentication and Access

- Administrators can sign in with email and password.
- Passwords are stored as bcrypt hashes; plaintext passwords are never persisted.
- Successful sign-in returns a time-limited JWT.
- Protected operations reject missing, expired, malformed, or invalid tokens.
- Services authorize protected requests independently of the gateway.

### Restaurant Management

- Administrators can create, list, view, update, suspend, and archive restaurants.
- Every restaurant has a unique immutable identifier and unique display slug.
- Restaurant records expose their subscription state and menu-management eligibility.
- Archived restaurant records remain available for historical references.

### Subscription Management

- Administrators can create and update a restaurant's subscription plan and status.
- Subscription history is retained; only one eligible active/trialing subscription may exist per restaurant at a time.
- Menu upload, replacement, and public display are denied when the restaurant or subscription is ineligible.
- The initial release manages entitlements administratively; billing and payment processing are excluded.

### Menu Management

- Administrators can upload a menu image, preview it, and replace it with a new version.
- Replacements create immutable, ordered versions rather than overwriting history.
- Administrators can view menu version metadata and timestamps.
- The current version and prior versions are retrievable while authorized.
- Uploads are validated for allowed image type and configured size limits.

### Customer Display

- Each restaurant has a unique public display URL.
- The customer-facing display is full-screen, responsive, and does not require sign-in.
- Eligible displays show the current menu image and update automatically by polling every five seconds.
- Ineligible, missing, or unpublished menus show a clear unavailable state rather than stale content.
- The display provides accessible loading and error feedback without exposing administrative data.

### Dashboard and User Feedback

- The administrator dashboard provides responsive navigation and sidebar behavior.
- Restaurant, subscription, and menu workflows have loading, success, empty, and error states.
- Forms use labels, keyboard-operable controls, and clear validation feedback.

## Non-Functional Requirements

- **Security:** TLS in transit; bcrypt password hashing; short-lived signed JWTs; least-privilege service and database access; server-side input validation; private S3 objects; no secrets in source control or client bundles.
- **Tenant isolation:** Every restaurant-scoped query and mutation is constrained by restaurant ID; public access is limited to the requested eligible restaurant and its published menu.
- **Reliability:** A service or dependency failure is reported explicitly; menu display fails closed when subscription eligibility cannot be established.
- **Freshness:** Public menu changes become visible within one polling interval (nominally five seconds), subject to network availability.
- **Performance:** Paginate management lists, limit upload size, use appropriately indexed lookup fields, and avoid retrieving menu image bytes from PostgreSQL.
- **Scalability:** Keep services stateless and independently deployable; scale service processes without introducing a message broker or cache.
- **Maintainability:** TypeScript strictness, Zod request validation, versioned REST contracts, Prisma migrations, and service-owned schemas.
- **Accessibility:** Semantic controls, visible focus, sufficient contrast, keyboard support, and meaningful image alternatives where practical.
- **Usability:** Adapt administrator workflows to desktop and mobile layouts; present actionable errors and empty states.
- **Operations:** Centralized application logs and health checks; database backups and migration procedures are documented for deployment.
- **Resource efficiency:** No Kubernetes, Kafka, RabbitMQ, Redis, or mandatory AI service. Keep the initial deployment footprint small.

## Constraints and Assumptions

- The specified React/TypeScript/Vite/Tailwind/React Router/Axios/Lucide and Node.js/Express/TypeScript/Prisma/PostgreSQL/JWT/bcrypt/Zod stack is fixed.
- AWS EC2, Amazon RDS PostgreSQL, S3, and CloudWatch are the target cloud services.
- Initial administration is single-role; finer-grained roles are not required.
- Subscription state is managed by administrators; no external billing integration is assumed.
- Allowed image formats, maximum upload size, JWT lifetime, and subscription plan names will be selected and documented during implementation before release.
