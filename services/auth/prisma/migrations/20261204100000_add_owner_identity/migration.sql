ALTER TABLE auth_schema.admin_users
  ADD COLUMN IF NOT EXISTS display_name VARCHAR(160);

CREATE TABLE IF NOT EXISTS auth_schema.owner_invitations (
  id UUID PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  tenant_name VARCHAR(160) NOT NULL,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  invited_by_admin_id UUID NOT NULL,
  expires_at TIMESTAMPTZ(6) NOT NULL,
  accepted_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS owner_invitations_email_expires_idx
  ON auth_schema.owner_invitations (email, expires_at);
