create table payment_intents (
  id uuid primary key default gen_random_uuid(),
  allocations jsonb not null,
  expires_at timestamptz not null,
  fixture boolean not null,
  checkout_id uuid not null unique,           -- ID do Order sở hữu, không dùng FK xuyên DB
  amount_vnd bigint not null check (amount_vnd > 0),
  status text not null check (status in ('open','accepted','expired','cancelled')),
  created_at timestamptz not null default now()
);

create table payment_attempts (
  id uuid primary key default gen_random_uuid(),
  intent_id uuid not null references payment_intents(id),
  request_key text not null,
  provider text not null check (provider in ('vnpay')),
  merchant_ref text not null,
  provider_txn_id text,
  status text not null check (status in
    ('created','pending','unknown','succeeded','failed','expired')),
  accepted_at timestamptz,                    -- khác với trạng thái cổng đã thực sự thu
  pay_url text,
  next_check timestamptz default now(),
  collected_at text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (intent_id, request_key),
  unique (provider, merchant_ref),
  unique (provider, provider_txn_id),
  check (accepted_at is null or status = 'succeeded')
);
create unique index payment_attempt_one_open
  on payment_attempts(intent_id) where status in ('created','pending','unknown');
create unique index payment_attempt_one_accepted
  on payment_attempts(intent_id) where accepted_at is not null;

create table payment_webhook_logs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_key text not null,                    -- khóa chuẩn hóa theo hợp đồng từng provider
  signature_ok boolean not null,
  payload_redacted jsonb not null,
  received_at timestamptz not null default now()
);
create unique index payment_webhook_one_verified_event
  on payment_webhook_logs(provider, event_key) where signature_ok;

create table payment_refunds (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references payment_attempts(id),
  shop_order_id uuid,                         -- null nếu hoàn toàn bộ hoặc hoàn tiền thu trùng
  request_key text not null unique,
  provider_refund_id text,
  amount_vnd bigint not null check (amount_vnd > 0),
  reason text not null,
  next_check timestamptz default now(),
  status text not null check (status in ('requested','pending','succeeded','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table outbox_events (
  id            uuid primary key default gen_random_uuid(),
  aggregate_id  uuid not null,
  type          text not null,            -- ví dụ 'order.created'
  payload       jsonb not null,
  correlation_id text,
  created_at    timestamptz not null default now(),
  published_at  timestamptz,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now()
);

create index outbox_unpublished_idx on outbox_events (created_at)
  where published_at is null;

create table processed_events (event_id uuid primary key, processed_at timestamptz not null default now());
