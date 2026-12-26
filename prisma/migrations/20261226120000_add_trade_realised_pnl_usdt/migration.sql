BEGIN;

ALTER TABLE "trades"
  ADD COLUMN "realised_pnl_usdt" NUMERIC(38,18);

ALTER TABLE "trades"
  ADD CONSTRAINT "trades_realised_pnl_usdt_finite_check"
  CHECK ("realised_pnl_usdt" > '-Infinity'::numeric AND "realised_pnl_usdt" < 'Infinity'::numeric);

COMMIT;
