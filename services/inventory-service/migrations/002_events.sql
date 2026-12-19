ALTER TABLE stocks ADD COLUMN product_id uuid;
ALTER TABLE stocks ADD COLUMN listed boolean NOT NULL DEFAULT false;
CREATE INDEX stocks_product_idx ON stocks(product_id);

CREATE TABLE processed_events (
  event_id uuid PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE outbox_events (
  id uuid PRIMARY KEY,
  aggregate_id uuid NOT NULL,
  variant_id uuid NOT NULL,
  phase text NOT NULL CHECK (phase IN ('reserve','commit')),
  type text NOT NULL CHECK (type IN ('inventory.reserved','inventory.reserve_failed',
    'inventory.committed','inventory.commit_rejected')),
  payload jsonb NOT NULL,
  correlation_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz,
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (aggregate_id,variant_id,phase)
);
CREATE INDEX outbox_unpublished_idx ON outbox_events(next_attempt_at,created_at) WHERE published_at IS NULL;
