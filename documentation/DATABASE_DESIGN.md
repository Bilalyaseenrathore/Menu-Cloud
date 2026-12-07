# MenuCloud Database Design

## Database and Ownership

- PostgreSQL database: `menucloud`.
- Logical schemas: `auth_schema`, `restaurant_schema`, and `menu_schema`.
- Each microservice owns its schema, Prisma models, and migrations. Schema creation and grants are applied by deployment migrations.
- UUID primary keys are stable across services. Cross-service IDs are validated through REST; no foreign keys cross schema/service ownership boundaries.
- Store timestamps in UTC. Persist S3 object keys and metadata, not image bytes.

## `auth_schema`

### `AdminUser`

| Column | Type | Constraints / purpose |
|---|---|---|
| `id` | UUID | Primary key |
| `email` | VARCHAR | Required; normalized to lowercase; unique |
| `password_hash` | VARCHAR | Required bcrypt hash |
| `is_active` | BOOLEAN | Required; defaults true |
| `created_at` | TIMESTAMPTZ | Required |
| `updated_at` | TIMESTAMPTZ | Required |

No persisted bearer-token table is required for the initial short-lived JWT design. Password reset and multi-factor authentication are outside the initial scope.

## `restaurant_schema`

### `Restaurant`

| Column | Type | Constraints / purpose |
|---|---|---|
| `id` | UUID | Primary key; public API identifier |
| `restaurant_code` | VARCHAR | Required; unique, stable human-readable identifier |
| `name` | VARCHAR | Required |
| `slug` | VARCHAR | Required; unique, URL-safe public display path |
| `contact_email` | VARCHAR | Optional |
| `status` | ENUM | `ACTIVE`, `SUSPENDED`, or `ARCHIVED` |
| `created_at` | TIMESTAMPTZ | Required |
| `updated_at` | TIMESTAMPTZ | Required |

### `Subscription`

| Column | Type | Constraints / purpose |
|---|---|---|
| `id` | UUID | Primary key |
| `restaurant_id` | UUID | Required FK to `Restaurant.id`, indexed |
| `plan_code` | VARCHAR | Required plan identifier |
| `status` | ENUM | `TRIALING`, `ACTIVE`, `PAST_DUE`, `CANCELED`, or `EXPIRED` |
| `starts_at` | TIMESTAMPTZ | Required |
| `ends_at` | TIMESTAMPTZ | Optional; must be later than `starts_at` when set |
| `created_at` | TIMESTAMPTZ | Required |
| `updated_at` | TIMESTAMPTZ | Required |

**Relationship:** One restaurant has zero or more subscription history records. A partial unique index on `restaurant_id` for `TRIALING`/`ACTIVE` statuses prevents multiple simultaneously eligible records. Eligibility also requires an active restaurant and an effective date range. Add the partial index and date check using SQL in the restaurant service's Prisma migration.

## `menu_schema`

### `Menu`

| Column | Type | Constraints / purpose |
|---|---|---|
| `id` | UUID | Primary key |
| `restaurant_id` | UUID | Required, unique external reference to `Restaurant.id`; no cross-service FK |
| `created_at` | TIMESTAMPTZ | Required |
| `updated_at` | TIMESTAMPTZ | Required |

**Relationship:** One Menu is associated with one restaurant ID and has zero or more versions.

### `MenuVersion`

| Column | Type | Constraints / purpose |
|---|---|---|
| `id` | UUID | Primary key |
| `menu_id` | UUID | Required FK to `Menu.id`, `ON DELETE CASCADE` |
| `version_number` | INTEGER | Required, positive, monotonically increasing per menu |
| `object_key` | VARCHAR | Required unique private S3 key |
| `original_filename` | VARCHAR | Required display metadata; never used as object key |
| `content_type` | VARCHAR | Required; allow-listed image MIME type |
| `size_bytes` | BIGINT | Required; positive and bounded by upload policy |
| `checksum` | VARCHAR | Optional integrity metadata |
| `uploaded_by_admin_id` | UUID | Required external reference to `AdminUser.id` |
| `created_at` | TIMESTAMPTZ | Required version timestamp |

**Constraints and indexes:** Unique (`menu_id`, `version_number`); unique `object_key`; index (`menu_id`, `created_at`). The highest version number is current; version creation allocates the next number transactionally to avoid duplicates.

## Relationship Summary

```text
Restaurant 1 ---- 0..* Subscription
Restaurant 1 ---- 0..1 Menu        (logical cross-service reference by restaurant_id)
Menu       1 ---- 0..* MenuVersion
AdminUser  1 ---- 0..* MenuVersion (logical cross-service reference by uploaded_by_admin_id)
```

## Integrity and Migration Notes

- Normalize administrator emails before uniqueness checks; enforce uniqueness in PostgreSQL.
- Enforce unique restaurant codes and slugs in PostgreSQL, not only in application code.
- Use restrictive deletion/archival for restaurants to retain subscription history and menu records.
- Validate UUIDs, enum states, date ordering, positive version/size values, and unique object references at database and application boundaries as applicable.
- Use service-scoped database roles with access only to the owned schema; migration credentials are separate from runtime credentials.
- Prisma uses PostgreSQL multi-schema support per service-owned schema. Raw SQL migrations are used for constraints Prisma cannot express, including the partial active-subscription index.
