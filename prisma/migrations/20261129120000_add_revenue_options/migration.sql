BEGIN;

CREATE TABLE "revenue_categories" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "normalized_name" TEXT NOT NULL,
  "default_key" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "revenue_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "revenue_categories_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "revenue_categories_name_check" CHECK (char_length("name") BETWEEN 1 AND 80 AND char_length("normalized_name") BETWEEN 1 AND 80)
);

CREATE TABLE "revenue_channels" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "normalized_name" TEXT NOT NULL,
  "default_key" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "revenue_channels_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "revenue_channels_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "revenue_channels_name_check" CHECK (char_length("name") BETWEEN 1 AND 80 AND char_length("normalized_name") BETWEEN 1 AND 80)
);

CREATE UNIQUE INDEX "revenue_categories_id_user_id_key" ON "revenue_categories"("id", "user_id");
CREATE UNIQUE INDEX "revenue_categories_user_id_normalized_name_key" ON "revenue_categories"("user_id", "normalized_name");
CREATE UNIQUE INDEX "revenue_categories_user_id_default_key_key" ON "revenue_categories"("user_id", "default_key");
CREATE UNIQUE INDEX "revenue_channels_id_user_id_key" ON "revenue_channels"("id", "user_id");
CREATE UNIQUE INDEX "revenue_channels_user_id_normalized_name_key" ON "revenue_channels"("user_id", "normalized_name");
CREATE UNIQUE INDEX "revenue_channels_user_id_default_key_key" ON "revenue_channels"("user_id", "default_key");

INSERT INTO "revenue_categories" ("id", "user_id", "name", "normalized_name", "default_key", "updated_at")
SELECT gen_random_uuid(), p."id", d.name, lower(d.name), d.key, CURRENT_TIMESTAMP
FROM "profiles" p CROSS JOIN (VALUES
  ('shoes', 'Schoenen'), ('clothing', 'Kleding'), ('electronics', 'Elektronica'),
  ('accessories', 'Accessoires'), ('business', 'Business'), ('trading', 'Trading'), ('other', 'Overig')
) AS d(key, name);

INSERT INTO "revenue_channels" ("id", "user_id", "name", "normalized_name", "default_key", "updated_at")
SELECT gen_random_uuid(), p."id", d.name, lower(d.name), d.key, CURRENT_TIMESTAMP
FROM "profiles" p CROSS JOIN (VALUES
  ('vinted', 'Vinted'), ('ebay', 'eBay'), ('snapchat', 'Snapchat'),
  ('word_of_mouth', 'Mond-op-mond'), ('marktplaats', 'Marktplaats'), ('instagram', 'Instagram'), ('other', 'Overig')
) AS d(key, name);

ALTER TABLE "revenue_entries" ADD COLUMN "category_id" UUID, ADD COLUMN "channel_id" UUID;

-- Keep the original enum column. Only the two new relation columns are backfilled.
UPDATE "revenue_entries" e
SET "category_id" = c."id", "channel_id" = ch."id"
FROM "revenue_categories" c, "revenue_channels" ch
WHERE c."user_id" = e."user_id" AND c."default_key" = e."category"::text
  AND ch."user_id" = e."user_id" AND ch."default_key" = 'other';

ALTER TABLE "revenue_entries"
  ALTER COLUMN "category_id" SET NOT NULL,
  ALTER COLUMN "channel_id" SET NOT NULL,
  ADD CONSTRAINT "revenue_entries_category_id_user_id_fkey"
    FOREIGN KEY ("category_id", "user_id") REFERENCES "revenue_categories"("id", "user_id")
    ON DELETE NO ACTION ON UPDATE CASCADE,
  ADD CONSTRAINT "revenue_entries_channel_id_user_id_fkey"
    FOREIGN KEY ("channel_id", "user_id") REFERENCES "revenue_channels"("id", "user_id")
    ON DELETE NO ACTION ON UPDATE CASCADE;

CREATE INDEX "revenue_entries_user_id_category_id_idx" ON "revenue_entries"("user_id", "category_id");
CREATE INDEX "revenue_entries_user_id_channel_id_idx" ON "revenue_entries"("user_id", "channel_id");

REVOKE ALL ON TABLE "revenue_categories", "revenue_channels" FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "revenue_categories", "revenue_channels" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;

COMMIT;
