-- Inventory Service schema (PostgreSQL). Source of truth for stock levels.

CREATE TABLE IF NOT EXISTS inventory (
  sku          TEXT PRIMARY KEY,
  available    INTEGER NOT NULL DEFAULT 0 CHECK (available >= 0),
  reserved     INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  version      INTEGER NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reservations (
  id           UUID PRIMARY KEY,
  sku          TEXT NOT NULL REFERENCES inventory(sku) ON DELETE CASCADE,
  quantity     INTEGER NOT NULL CHECK (quantity > 0),
  status       TEXT NOT NULL CHECK (status IN ('reserved', 'committed', 'released', 'expired')),
  order_id     TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ NOT NULL,
  committed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_reservations_status_expires ON reservations (status, expires_at);

CREATE TABLE IF NOT EXISTS inventory_audit (
  id             BIGSERIAL PRIMARY KEY,
  sku            TEXT NOT NULL,
  action         TEXT NOT NULL,
  delta_available INTEGER NOT NULL DEFAULT 0,
  delta_reserved  INTEGER NOT NULL DEFAULT 0,
  available_after INTEGER NOT NULL,
  reserved_after  INTEGER NOT NULL,
  version_after   INTEGER NOT NULL,
  meta            JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_sku ON inventory_audit (sku, created_at DESC);
