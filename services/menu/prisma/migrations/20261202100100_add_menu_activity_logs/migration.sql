CREATE TABLE menu_schema.menu_activity_logs (
  id UUID PRIMARY KEY,
  actor_admin_id UUID NOT NULL,
  restaurant_id UUID NOT NULL,
  action VARCHAR(64) NOT NULL,
  version_number INTEGER,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

CREATE INDEX menu_activity_logs_created_at_idx ON menu_schema.menu_activity_logs (created_at);
CREATE INDEX menu_activity_logs_restaurant_created_idx ON menu_schema.menu_activity_logs (restaurant_id, created_at);
