create table checkouts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,
  idempotency_key  text not null,
  total_amount     bigint not null,
  discount_amount  bigint not null default 0,
  shipping_fee     bigint not null default 0,
  payment_method   text not null,         -- lựa chọn ban đầu; cổng từng lần thử nằm ở payment
  request_hash text not null,
  expires_at timestamptz not null,
  wake_at timestamptz default now(),
  cart_done boolean not null default false,
  payment_key text,
  payment_closed boolean not null default false,
  address_snapshot jsonb not null,        -- địa chỉ tại thời điểm đặt
  created_at       timestamptz not null default now(),
  unique (user_id, idempotency_key)       -- chống tạo đơn trùng
);

create type order_status as enum
  ('pending', 'stock_reserved', 'awaiting_payment', 'paid',
   'shipping', 'completed', 'cancelled','delivery_failed','returned');

create table orders (
  id            uuid primary key default gen_random_uuid(),
  checkout_id   uuid not null references checkouts(id),
  user_id       uuid not null,
  shop_id       uuid not null,
  status        order_status not null default 'pending',
  subtotal      bigint not null,
  discount      bigint not null default 0,
  shipping_fee  bigint not null default 0,
  total         bigint not null,
  cancel_reason text,
  shop_name text not null,
  operation text check (operation in ('commit','cancel','return')),
  refund_due boolean not null default false,
  unique(checkout_id,shop_id),
  check (total = subtotal + shipping_fee - discount and total > 0),
  cod_collection_status text check (cod_collection_status in ('uncollected','collected','failed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references orders(id) on delete cascade,
  product_id    uuid not null,
  variant_id    uuid not null,
  product_name  text not null,            -- snapshot
  variant_name  text not null,            -- snapshot
  image_url     text,                     -- snapshot
  unit_price    bigint not null,          -- snapshot giá lúc mua
  generation uuid not null,
  unique(order_id,variant_id),
  quantity      int not null check (quantity > 0)
);

create table order_status_history (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references orders(id) on delete cascade,
  from_status order_status,
  to_status   order_status not null,
  note        text,
  created_at  timestamptz not null default now()
);

create index orders_user_idx on orders (user_id, created_at desc);
create index orders_shop_idx on orders (shop_id, status);

create index checkout_wake on checkouts(wake_at) where wake_at is not null;
create table retry_requests (
  checkout_id uuid references checkouts(id), request_key text, provider text not null,
  primary key(checkout_id,request_key)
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
