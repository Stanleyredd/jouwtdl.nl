BEGIN;

CREATE TABLE "yearly_revenue_targets" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "year" INTEGER NOT NULL,
  "target_amount" NUMERIC(14,2) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "yearly_revenue_targets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "yearly_revenue_targets_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "yearly_revenue_targets_year_check" CHECK ("year" BETWEEN 1900 AND 9998),
  CONSTRAINT "yearly_revenue_targets_amount_check"
    CHECK ("target_amount" > 0 AND "target_amount" <= 999999999999.99)
);

CREATE UNIQUE INDEX "yearly_revenue_targets_user_id_year_key"
  ON "yearly_revenue_targets"("user_id", "year");

-- Match monthly revenue: private server access, without RLS.
REVOKE ALL ON TABLE "yearly_revenue_targets" FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "yearly_revenue_targets" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;

COMMIT;
