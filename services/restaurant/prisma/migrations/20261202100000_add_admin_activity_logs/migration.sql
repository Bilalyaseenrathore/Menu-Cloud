CREATE TABLE restaurant_schema.admin_activity_logs (
  id UUID PRIMARY KEY,
  actor_admin_id UUID NOT NULL,
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(32) NOT NULL,
  entity_id UUID NOT NULL,
  details JSONB,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT NOW()
);

CREATE INDEX admin_activity_logs_created_at_idx ON restaurant_schema.admin_activity_logs (created_at);
CREATE INDEX admin_activity_logs_entity_idx ON restaurant_schema.admin_activity_logs (entity_type, entity_id);
