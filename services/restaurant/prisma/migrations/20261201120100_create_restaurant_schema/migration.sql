CREATE SCHEMA IF NOT EXISTS restaurant_schema;

CREATE TYPE restaurant_schema."RestaurantStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'ARCHIVED');
CREATE TYPE restaurant_schema."SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED');

CREATE TABLE restaurant_schema.restaurants (
  id UUID PRIMARY KEY,
  restaurant_code VARCHAR(20) NOT NULL,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(160) NOT NULL,
  contact_email VARCHAR(254),
  status restaurant_schema."RestaurantStatus" NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX restaurants_restaurant_code_key ON restaurant_schema.restaurants (restaurant_code);
CREATE UNIQUE INDEX restaurants_slug_key ON restaurant_schema.restaurants (slug);

CREATE TABLE restaurant_schema.subscriptions (
  id UUID PRIMARY KEY,
  restaurant_id UUID NOT NULL REFERENCES restaurant_schema.restaurants(id),
  plan_code VARCHAR(40) NOT NULL,
  status restaurant_schema."SubscriptionStatus" NOT NULL,
  starts_at TIMESTAMPTZ(6) NOT NULL,
  ends_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT subscription_date_range CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX subscriptions_restaurant_id_idx ON restaurant_schema.subscriptions (restaurant_id);
CREATE UNIQUE INDEX subscriptions_one_eligible_per_restaurant ON restaurant_schema.subscriptions (restaurant_id)
  WHERE status IN ('TRIALING', 'ACTIVE');
