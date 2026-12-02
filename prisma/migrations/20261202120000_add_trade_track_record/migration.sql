BEGIN;

CREATE TYPE "TradeOrderType" AS ENUM ('market', 'limit');

CREATE TABLE "trade_counters" (
  "user_id" UUID PRIMARY KEY REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "last_number" INTEGER NOT NULL CHECK ("last_number" > 0)
);

CREATE TABLE "trades" (
  "id" UUID PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "trade_number" INTEGER NOT NULL CHECK ("trade_number" > 0),
  "trade_date" DATE NOT NULL,
  "trade_time" TIME(0) NOT NULL,
  "pair" VARCHAR(32) NOT NULL,
  "entry_order_type" "TradeOrderType" NOT NULL,
  "average_entry" NUMERIC(38,18) NOT NULL,
  "stop_loss" NUMERIC(38,18) NOT NULL,
  "average_exit" NUMERIC(38,18),
  "risk" NUMERIC(38,18) NOT NULL,
  "expected_loss" NUMERIC(38,18) NOT NULL,
  "realised_loss" NUMERIC(38,18),
  "size" NUMERIC(38,18) NOT NULL,
  "h1" BOOLEAN NOT NULL DEFAULT false,
  "mean_reversion" BOOLEAN NOT NULL DEFAULT false,
  "correct_entry" BOOLEAN NOT NULL DEFAULT false,
  "correct_stop" BOOLEAN NOT NULL DEFAULT false,
  "correct_target" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "trades_values_check" CHECK (
    "trade_date" BETWEEN DATE '1900-01-01' AND DATE '9998-12-31'
    AND "trade_time" < TIME '24:00'
    AND "pair" ~ '^[A-Z0-9][A-Z0-9./:_-]{0,31}$'
    AND "average_entry" > 0 AND "average_entry" < 'Infinity'::numeric
    AND "stop_loss" > 0 AND "stop_loss" < 'Infinity'::numeric
    AND "average_entry" <> "stop_loss"
    AND "average_exit" > 0 AND "average_exit" < 'Infinity'::numeric
    AND "risk" > 0 AND "risk" < 'Infinity'::numeric
    AND "expected_loss" >= 0 AND "expected_loss" < 'Infinity'::numeric
    AND "realised_loss" >= 0 AND "realised_loss" < 'Infinity'::numeric
    AND "size" > 0 AND "size" < 'Infinity'::numeric
  )
);
-- Nullable exit/loss comparisons evaluate to UNKNOWN and allow open trades.
CREATE UNIQUE INDEX "trades_id_user_id_key" ON "trades"("id", "user_id");
CREATE UNIQUE INDEX "trades_user_id_trade_number_key" ON "trades"("user_id", "trade_number");
CREATE INDEX "trades_user_id_trade_date_trade_time_idx" ON "trades"("user_id", "trade_date", "trade_time");

REVOKE ALL ON TABLE "trades", "trade_counters" FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "trades", "trade_counters" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;

COMMIT;
