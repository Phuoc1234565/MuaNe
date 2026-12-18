CREATE TYPE shop_status AS ENUM ('pending', 'approved', 'suspended');

CREATE TABLE shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  logo_url text,
  status shop_status NOT NULL DEFAULT 'pending',
  is_mall boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
