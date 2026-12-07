CREATE TYPE restaurant_schema."TenantMemberRole" AS ENUM ('OWNER', 'MANAGER', 'EDITOR');
CREATE TYPE restaurant_schema."PaymentStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'PAID', 'FAILED', 'REFUNDED');

CREATE TABLE restaurant_schema.tenant_accounts (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

CREATE TABLE restaurant_schema.tenant_members (
  id UUID PRIMARY KEY,
  tenant_account_id UUID NOT NULL REFERENCES restaurant_schema.tenant_accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  role restaurant_schema."TenantMemberRole" NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT tenant_members_account_user_key UNIQUE (tenant_account_id, user_id)
);
CREATE INDEX tenant_members_user_id_idx ON restaurant_schema.tenant_members(user_id);

CREATE TABLE restaurant_schema.tenant_invitations (
  id UUID PRIMARY KEY,
  tenant_account_id UUID NOT NULL REFERENCES restaurant_schema.tenant_accounts(id) ON DELETE CASCADE,
  email VARCHAR(254) NOT NULL,
  role restaurant_schema."TenantMemberRole" NOT NULL,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  invited_by_user_id UUID NOT NULL,
  expires_at TIMESTAMPTZ(6) NOT NULL,
  accepted_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE INDEX tenant_invitations_account_email_expires_idx
  ON restaurant_schema.tenant_invitations(tenant_account_id, email, expires_at);

CREATE TABLE restaurant_schema.plan_definitions (
  id UUID PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(500) NOT NULL,
  max_restaurants INTEGER CHECK (max_restaurants IS NULL OR max_restaurants >= 0),
  max_menus_per_restaurant INTEGER CHECK (max_menus_per_restaurant IS NULL OR max_menus_per_restaurant >= 0),
  max_menu_items_per_restaurant INTEGER CHECK (max_menu_items_per_restaurant IS NULL OR max_menu_items_per_restaurant >= 0),
  max_history_versions INTEGER CHECK (max_history_versions IS NULL OR max_history_versions >= 0),
  trial_days INTEGER NOT NULL DEFAULT 14 CHECK (trial_days >= 0 AND trial_days <= 365),
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  monthly_price_minor BIGINT CHECK (monthly_price_minor IS NULL OR monthly_price_minor >= 0),
  currency VARCHAR(3),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

CREATE TABLE restaurant_schema.tenant_subscriptions (
  id UUID PRIMARY KEY,
  tenant_account_id UUID NOT NULL REFERENCES restaurant_schema.tenant_accounts(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES restaurant_schema.plan_definitions(id) ON DELETE RESTRICT,
  status restaurant_schema."SubscriptionStatus" NOT NULL,
  payment_status restaurant_schema."PaymentStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
  period_starts_at TIMESTAMPTZ(6) NOT NULL,
  period_ends_at TIMESTAMPTZ(6),
  trial_ends_at TIMESTAMPTZ(6),
  renews_at TIMESTAMPTZ(6),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  provider VARCHAR(40),
  provider_reference VARCHAR(255),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT tenant_subscription_date_range CHECK (
    period_ends_at IS NULL OR period_ends_at > period_starts_at
  )
);
CREATE INDEX tenant_subscriptions_tenant_created_idx
  ON restaurant_schema.tenant_subscriptions(tenant_account_id, created_at DESC);
CREATE UNIQUE INDEX tenant_subscriptions_one_current_per_tenant
  ON restaurant_schema.tenant_subscriptions(tenant_account_id)
  WHERE status IN ('TRIALING', 'ACTIVE', 'PAST_DUE');

ALTER TABLE restaurant_schema.restaurants
  ADD COLUMN tenant_account_id UUID
    REFERENCES restaurant_schema.tenant_accounts(id) ON DELETE RESTRICT;
CREATE INDEX restaurants_tenant_account_id_idx
  ON restaurant_schema.restaurants(tenant_account_id);

INSERT INTO restaurant_schema.plan_definitions
  (id, code, name, description, max_restaurants, max_menus_per_restaurant,
   max_menu_items_per_restaurant, max_history_versions, trial_days, features,
   monthly_price_minor, currency, is_active)
VALUES
  ('00000000-0000-4000-8000-000000000101', 'FREE', 'Free',
   'A simple digital menu for one restaurant.',
   1, 1, 25, 5, 14,
   '{"basicQr":true,"basicThemes":true,"basicAnalytics":true,"platformBranding":true,"customBranding":false,"advancedAnalytics":false,"prioritySupport":false}'::jsonb,
   NULL, NULL, TRUE),
  ('00000000-0000-4000-8000-000000000102', 'STARTER', 'Starter',
   'More menus, customization, analytics, and history.',
   1, 10, 500, 50, 14,
   '{"basicQr":true,"customQr":true,"basicThemes":true,"additionalThemes":true,"basicAnalytics":true,"advancedAnalytics":true,"platformBranding":true,"limitedBrandingCustomization":true,"prioritySupport":false}'::jsonb,
   NULL, NULL, TRUE),
  ('00000000-0000-4000-8000-000000000103', 'PRO', 'Pro',
   'Multiple restaurants, advanced customization, and priority support.',
   NULL, NULL, NULL, NULL, 14,
   '{"basicQr":true,"customQr":true,"allThemes":true,"basicAnalytics":true,"advancedAnalytics":true,"customBranding":true,"prioritySupport":true}'::jsonb,
   NULL, NULL, TRUE);
