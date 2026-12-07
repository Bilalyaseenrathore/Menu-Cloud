# MenuCloud REST API Design

## Conventions

- Public origin: `https://<host>/api`; Nginx routes `/api/auth/*`, `/api/restaurants/*`, and `/api/public/menus/*` to their owning service.
- JSON request/response bodies unless a menu image is being uploaded as `multipart/form-data`.
- Protected admin routes require `Authorization: Bearer <JWT>`. The receiving service validates token signature, expiry, and role.
- Internal service routes are private and require service authentication; Nginx does not publish them.
- IDs are UUIDs. List endpoints are paginated. Errors use a consistent JSON shape: `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`.
- Use HTTP status codes consistently: `400` invalid input, `401` unauthenticated, `403` not permitted/ineligible, `404` missing resource, `409` uniqueness/version conflict, `413` upload too large, `415` unsupported media type, `429` rate limited, and `5xx` dependency/server failures.

## Authentication Service

| Method | Path | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/session` | Public, rate-limited | Validate email/password and issue short-lived JWT |
| `GET` | `/api/auth/session` | Admin JWT | Return current administrator identity |
| `DELETE` | `/api/auth/session` | Admin JWT | Client-side sign-out acknowledgement; client discards JWT |

The initial stateless JWT design does not claim server-side revocation. Token expiry limits exposure; a revocation mechanism can be evaluated if required later.

## Restaurant Management Service

| Method | Path | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/restaurants` | Admin JWT | Create restaurant with unique code and slug |
| `GET` | `/api/restaurants` | Admin JWT | Paginated/filterable restaurant list |
| `GET` | `/api/restaurants/{restaurantId}` | Admin JWT | Restaurant details |
| `PATCH` | `/api/restaurants/{restaurantId}` | Admin JWT | Update permitted restaurant fields or lifecycle status |
| `GET` | `/api/restaurants/{restaurantId}/subscriptions` | Admin JWT | List subscription history |
| `POST` | `/api/restaurants/{restaurantId}/subscriptions` | Admin JWT | Add a plan/status record |
| `PATCH` | `/api/restaurants/{restaurantId}/subscriptions/{subscriptionId}` | Admin JWT | Change plan, status, or effective dates |

## Menu Management Service

| Method | Path | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/restaurants/{restaurantId}/menu/versions` | Admin JWT, multipart | Upload a JPEG, PNG, WebP, PDF, or DOCX as a new immutable menu version |
| `GET` | `/api/restaurants/{restaurantId}/menu` | Admin JWT | Current menu metadata and preview URL |
| `GET` | `/api/restaurants/{restaurantId}/menu/versions` | Admin JWT | Paginated version history |
| `GET` | `/api/restaurants/{restaurantId}/menu/versions/{versionId}` | Admin JWT | Version metadata and preview URL |
| `DELETE` | `/api/restaurants/{restaurantId}/menu` | Authorized restaurant manager/owner or platform admin | Delete the menu, its versions, and stored files while retaining activity history |
| `GET` | `/api/public/menus/{slug}` | Public | Current display data if restaurant and subscription are eligible |

Uploading a replacement uses the same version-creation endpoint; it never overwrites an existing version. Upload responses include the assigned version number and creation timestamp.

Menu files are served from `/uploads/restaurants/{restaurantId}/{fileKey}`. The optional `?download=true` query returns an attachment; otherwise the file is served inline with its verified content type.

## Internal Service API

| Method | Path | Caller | Purpose |
|---|---|---|---|
| `GET` | `/internal/restaurants/{restaurantId}/menu-eligibility` | Menu service | Verify restaurant is active and has an effective eligible subscription |
| `GET` | `/internal/restaurants/by-slug/{slug}/menu-eligibility` | Menu service | Resolve a public slug and verify display eligibility |
| `DELETE` | `/internal/restaurants/{restaurantId}/menu` | Restaurant service | Remove menu versions and files before deleting an eligible restaurant |

Internal paths are not routed from the public gateway. Service authentication, request timeouts, and fail-closed behavior are required.

## Display and Polling Contract

`GET /api/public/menus/{slug}` returns the current version identifier/number, `updatedAt`, image URL, and minimal display metadata. When no eligible current menu exists, the API returns a documented unavailable/not-found response; clients must clear stale display content. The React display polls at a five-second interval, avoids replacing the image when the version is unchanged, and handles transient errors visibly without claiming a successful refresh.

## Upload and Security Rules

- The server allows JPEG, PNG, WebP, PDF, and DOCX uploads up to 10 MiB and validates file content rather than trusting the supplied MIME type.
- Storage keys are server-generated UUIDs scoped to a restaurant; original filenames are metadata and never become filesystem paths.
- File reads require an existing version and an eligible restaurant. Responses use `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`.
- PDF previews use the browser viewer; DOCX previews are rendered client-side. Both remain downloadable.
- Development uses the menu service's local upload directory. Private S3 storage is planned for AWS deployment and is not configured in the current development setup.
- Apply pagination, request size limits, login rate limiting, and structured request IDs.
- Avoid caching subscription-sensitive public responses beyond the product's five-second freshness target.
