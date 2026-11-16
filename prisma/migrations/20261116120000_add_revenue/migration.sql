BEGIN;

CREATE TYPE "RevenueCategory" AS ENUM ('shoes', 'business', 'trading', 'other');

CREATE TABLE "monthly_revenue_targets" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "target_amount" NUMERIC(14,2) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "monthly_revenue_targets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "monthly_revenue_targets_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "monthly_revenue_targets_period_check"
    CHECK ("year" BETWEEN 1900 AND 9998 AND "month" BETWEEN 1 AND 12),
  CONSTRAINT "monthly_revenue_targets_amount_check"
    CHECK ("target_amount" > 0 AND "target_amount" <= 999999999999.99)
);

CREATE TABLE "revenue_entries" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "amount" NUMERIC(14,2) NOT NULL,
  "description" TEXT NOT NULL,
  "category" "RevenueCategory" NOT NULL DEFAULT 'other',
  "entry_date" DATE NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "revenue_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "revenue_entries_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "revenue_entries_amount_check"
    CHECK ("amount" BETWEEN -999999999999.99 AND 999999999999.99),
  CONSTRAINT "revenue_entries_date_check"
    CHECK ("entry_date" BETWEEN DATE '1900-01-01' AND DATE '9998-12-31')
);

CREATE UNIQUE INDEX "monthly_revenue_targets_user_id_year_month_key"
  ON "monthly_revenue_targets"("user_id", "year", "month");
CREATE UNIQUE INDEX "revenue_entries_id_user_id_key"
  ON "revenue_entries"("id", "user_id");
CREATE INDEX "revenue_entries_user_id_entry_date_idx"
  ON "revenue_entries"("user_id", "entry_date");

-- Only the server's database role should access personal revenue data.
REVOKE ALL ON TABLE "revenue_entries", "monthly_revenue_targets" FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE "revenue_entries", "monthly_revenue_targets" FROM %I',
        api_role
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
