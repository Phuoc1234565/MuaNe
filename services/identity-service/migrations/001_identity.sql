CREATE TYPE user_role AS ENUM ('buyer', 'seller', 'admin');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  password_hash text NOT NULL,
  full_name text NOT NULL,
  phone text,
  avatar_url text,
  role user_role NOT NULL DEFAULT 'buyer',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver text NOT NULL,
  phone text NOT NULL,
  province text NOT NULL,
  district text NOT NULL,
  ward text NOT NULL,
  detail text NOT NULL,
  is_default boolean NOT NULL DEFAULT false
);
CREATE INDEX addresses_user_idx ON addresses(user_id);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens(user_id);
