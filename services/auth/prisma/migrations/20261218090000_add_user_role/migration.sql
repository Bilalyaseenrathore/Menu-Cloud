BEGIN;

CREATE TYPE auth_schema."UserRole" AS ENUM ('SUPER_ADMIN', 'OWNER', 'TEAM_MEMBER');

ALTER TABLE auth_schema.admin_users
  ADD COLUMN role auth_schema."UserRole" NOT NULL DEFAULT 'SUPER_ADMIN';

COMMIT;
