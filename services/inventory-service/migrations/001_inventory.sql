CREATE TABLE stocks (
  variant_id uuid PRIMARY KEY,
  shop_id uuid NOT NULL,
  on_hand integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0,
  CHECK (reserved >= 0 AND reserved <= on_hand)
);

CREATE TYPE reservation_status AS ENUM ('active', 'committed', 'released', 'expired');
CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  variant_id uuid NOT NULL REFERENCES stocks(variant_id),
  quantity integer NOT NULL CHECK (quantity > 0),
  status reservation_status NOT NULL DEFAULT 'active',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (order_id, variant_id)
);
CREATE INDEX due_reservations ON reservations(expires_at, id) WHERE status = 'active';

CREATE TABLE stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES stocks(variant_id),
  delta integer NOT NULL,
  reason text NOT NULL,
  ref_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((reason = 'restock' AND delta > 0) OR (reason = 'order_paid' AND delta < 0)),
  UNIQUE (reason, ref_id)
);
