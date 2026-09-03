-- Order Service schema (PostgreSQL). Source of truth for orders + saga/orchestration state.

CREATE TABLE IF NOT EXISTS orders (
  id              UUID PRIMARY KEY,
  user_id        TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('PENDING','RESERVED','PAID','CONFIRMED','FAILED','CANCELLED')),
  total_amount   NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency       TEXT NOT NULL DEFAULT 'USD',
  idempotency_key TEXT NOT NULL UNIQUE,
  version        INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  order_id   UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sku        TEXT NOT NULL,
  name       TEXT,
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL,
  PRIMARY KEY (order_id, sku)
);

CREATE TABLE IF NOT EXISTS saga_state (
  order_id     UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  step_index   INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL CHECK (status IN ('running','completed','compensating','failed')),
  completed_steps TEXT[] NOT NULL DEFAULT '{}',
  error        TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox (
  id            BIGSERIAL PRIMARY KEY,
  aggregate_id  TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  payload       JSONB NOT NULL,
  published     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox (published, id);

CREATE TABLE IF NOT EXISTS order_audit (
  id          BIGSERIAL PRIMARY KEY,
  order_id    UUID NOT NULL,
  action      TEXT NOT NULL,
  from_status TEXT,
  to_status   TEXT,
  meta        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_audit ON order_audit (order_id, created_at DESC);
