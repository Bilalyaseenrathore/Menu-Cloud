# MenuCloud Microservices

## 1. Authentication Service

**Owns:** `auth_schema`.

**Responsibilities**

- Authenticate administrator credentials and verify bcrypt hashes.
- Issue and validate the agreed signed JWT format and expiry.
- Provide identity/session information to the frontend.
- Manage administrator credentials and active status.
- Expose a health endpoint.

**Does not own:** Restaurants, subscriptions, menu metadata, or menu objects.

**Security boundary:** The service creates JWTs. Other services validate tokens using the deployment's trusted signing configuration and still enforce endpoint authorization. Password hashes and signing secrets are never returned to clients.

## 2. Restaurant Management Service

**Owns:** `restaurant_schema`.

**Responsibilities**

- Create, list, retrieve, update, suspend, and archive restaurants.
- Enforce uniqueness of restaurant IDs/codes and public slugs.
- Manage subscription plans, effective dates, statuses, and history.
- Provide the authoritative menu/display eligibility decision.
- Validate restaurant lifecycle and subscription state.
- Expose health and authenticated internal eligibility endpoints.

**Does not own:** Administrator credentials, menu images, or menu versions.

## 3. Menu Management Service

**Owns:** `menu_schema` and menu file objects. Development stores files in the menu service's local upload directory; private S3 storage is planned for AWS deployment.

**Responsibilities**

- Validate administrator authorization, restaurant existence, and subscription eligibility.
- Validate JPEG, PNG, WebP, PDF, and DOCX files; create immutable versions and retain metadata.
- Return current-menu metadata and authorized version history.
- Serve eligible current menu files inline or as downloads.
- Serve an eligible restaurant's current menu by public slug.
- Delete a restaurant's menu versions and files while preserving activity history.
- Poll-free API operation: clients control five-second polling.
- Expose health checks.

**Does not own:** Restaurant names/slugs or subscription state; these are obtained from the restaurant service.

## Communication and Failure Behavior

- Browser-to-service traffic is REST through Nginx; service-to-service traffic is private REST.
- All service calls use explicit timeouts, bounded response handling, and structured errors.
- Internal endpoints require service authentication and are not exposed as public gateway routes.
- The menu service denies protected changes and public display when the restaurant service reports ineligibility or is unavailable.
- A missing/invalid restaurant or menu returns an appropriate not-found or unavailable response; it must not fall back to another tenant's content.
- No shared runtime database client or direct cross-schema writes are permitted.

## Service Operations

Each service is independently configurable and runnable, with its own health endpoint, environment configuration, Prisma schema/migrations, and structured logs. Services are stateless except for their owned PostgreSQL data; image objects belong to the menu service in S3.
