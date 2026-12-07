BEGIN;

ALTER TABLE restaurant_schema.subscriptions
  ALTER COLUMN restaurant_id DROP NOT NULL;

ALTER TABLE restaurant_schema.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_restaurant_id_fkey;

ALTER TABLE restaurant_schema.subscriptions
  ADD CONSTRAINT subscriptions_restaurant_id_fkey
  FOREIGN KEY (restaurant_id)
  REFERENCES restaurant_schema.restaurants(id)
  ON DELETE SET NULL
  ON UPDATE CASCADE;

COMMIT;
