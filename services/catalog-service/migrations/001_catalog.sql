CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES categories(id),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  icon_url text,
  position int NOT NULL DEFAULT 0
);

CREATE TYPE product_status AS ENUM ('draft', 'active', 'hidden', 'banned');
CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  category_id uuid NOT NULL REFERENCES categories(id),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL,
  brand text,
  status product_status NOT NULL DEFAULT 'draft',
  rating_avg numeric(2,1) NOT NULL DEFAULT 0,
  rating_count int NOT NULL DEFAULT 0,
  sold_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_shop_idx ON products (shop_id, updated_at DESC, id);
CREATE INDEX products_category_idx ON products (category_id, status);

CREATE TABLE product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku text NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  name text NOT NULL,
  attributes jsonb NOT NULL DEFAULT '{}',
  price bigint NOT NULL CHECK (price > 0),
  sale_price bigint CHECK (sale_price > 0 AND sale_price <= price),
  position smallint NOT NULL
);
CREATE INDEX variants_product_idx ON product_variants (product_id);

CREATE TABLE product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url text NOT NULL,
  object_key text NOT NULL UNIQUE,
  position smallint NOT NULL CHECK (position >= 0),
  UNIQUE (product_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE outbox_events (
  id uuid PRIMARY KEY,
  aggregate_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('product.created','product.updated')),
  payload jsonb NOT NULL,
  correlation_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz,
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outbox_unpublished_idx ON outbox_events (next_attempt_at, created_at)
  WHERE published_at IS NULL;
