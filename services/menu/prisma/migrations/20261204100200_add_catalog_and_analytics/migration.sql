CREATE TYPE menu_schema."CatalogMenuStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE menu_schema."MenuEventType" AS ENUM ('MENU_VIEW', 'QR_SCAN', 'ITEM_VIEW');

CREATE TABLE menu_schema.catalog_menus (
  id UUID PRIMARY KEY,
  restaurant_id UUID NOT NULL,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  description VARCHAR(500),
  status menu_schema."CatalogMenuStatus" NOT NULL DEFAULT 'DRAFT',
  published_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT catalog_menus_restaurant_slug_key UNIQUE (restaurant_id, slug)
);
CREATE INDEX catalog_menus_restaurant_status_idx
  ON menu_schema.catalog_menus(restaurant_id, status);

CREATE TABLE menu_schema.catalog_categories (
  id UUID PRIMARY KEY,
  menu_id UUID NOT NULL REFERENCES menu_schema.catalog_menus(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500),
  position INTEGER NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  CONSTRAINT catalog_categories_menu_name_key UNIQUE (menu_id, name)
);
CREATE INDEX catalog_categories_menu_position_idx
  ON menu_schema.catalog_categories(menu_id, position);

CREATE TABLE menu_schema.menu_items (
  id UUID PRIMARY KEY,
  category_id UUID NOT NULL REFERENCES menu_schema.catalog_categories(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  description VARCHAR(1000),
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  currency VARCHAR(3) NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  image_object_key VARCHAR(255),
  image_content_type VARCHAR(100),
  position INTEGER NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE INDEX menu_items_category_position_idx
  ON menu_schema.menu_items(category_id, position);

CREATE TABLE menu_schema.menu_events (
  id UUID PRIMARY KEY,
  event_key UUID NOT NULL UNIQUE,
  restaurant_id UUID NOT NULL,
  menu_id UUID,
  item_id UUID,
  type menu_schema."MenuEventType" NOT NULL,
  source VARCHAR(32),
  occurred_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE INDEX menu_events_restaurant_occurred_idx
  ON menu_schema.menu_events(restaurant_id, occurred_at);
CREATE INDEX menu_events_menu_occurred_idx
  ON menu_schema.menu_events(menu_id, occurred_at);
CREATE INDEX menu_events_type_occurred_idx
  ON menu_schema.menu_events(type, occurred_at);
