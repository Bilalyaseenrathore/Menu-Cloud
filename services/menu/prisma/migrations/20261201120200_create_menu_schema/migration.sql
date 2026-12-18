CREATE SCHEMA IF NOT EXISTS menu_schema;

CREATE TABLE menu_schema.menus (
  id UUID PRIMARY KEY,
  restaurant_id UUID NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX menus_restaurant_id_key ON menu_schema.menus (restaurant_id);

CREATE TABLE menu_schema.menu_versions (
  id UUID PRIMARY KEY,
  menu_id UUID NOT NULL REFERENCES menu_schema.menus(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  object_key VARCHAR(255) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  content_type VARCHAR(100) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  checksum VARCHAR(64),
  uploaded_by_admin_id UUID NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX menu_versions_object_key_key ON menu_schema.menu_versions (object_key);
CREATE UNIQUE INDEX menu_versions_menu_version_key ON menu_schema.menu_versions (menu_id, version_number);
CREATE INDEX menu_versions_menu_created_idx ON menu_schema.menu_versions (menu_id, created_at);
