// Run only against an EMPTY, disposable local PostgreSQL database.
// TEST_DATABASE_URL=postgresql://...@127.0.0.1:.../jouwtdl_... node scripts/revenue-options-migration-test.mjs
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { Client } from "pg";

const url = new URL(process.env.TEST_DATABASE_URL ?? "");
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname.startsWith("/jouwtdl_"),
  "Use a disposable local jouwtdl_ database");
const client = new Client({ connectionString: url.href });
await client.connect();
try {
  assert.equal((await client.query("SELECT to_regclass('public.profiles') AS existing")).rows[0].existing, null,
    "Refusing to modify a non-empty application database");
  const migration = "20261129120000_add_revenue_options";
  const root = new URL("../prisma/migrations/", import.meta.url);
  const names = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory())
    .map((entry) => entry.name).sort();
  for (const name of names.filter((name) => name < migration)) {
    const sql = (await readFile(new URL(name + "/migration.sql", root), "utf8"))
      .split("\n").filter((line) => !line.startsWith("\u25c7 injected env")).join("\n");
    await client.query(sql);
  }
  const users = ["00000000-0000-4000-8000-000000000051", "00000000-0000-4000-8000-000000000052"];
  for (const [index, userId] of users.entries()) {
    await client.query("INSERT INTO profiles (id, email) VALUES ($1, $2)", [userId, `migration-${index}@example.test`]);
    for (const [i, category] of ["shoes", "business", "trading", "other"].entries()) {
      await client.query(`INSERT INTO revenue_entries
        (id,user_id,amount,description,category,entry_date,created_at,updated_at)
        VALUES (gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7)`, [
        userId, ["100.01", "-50.03", "0.01", "200.02"][i], "Historical\n" + category,
        category, i === 3 ? "2025-12-31" : "2026-11-29", "2026-01-01T10:00:00Z", "2026-02-01T11:00:00Z",
      ]);
    }
  }
  const snapshotSql = `SELECT id,user_id,amount::text,description,category::text,entry_date::text,created_at::text,updated_at::text
    FROM revenue_entries ORDER BY id`;
  const totalSql = `SELECT user_id, to_char(entry_date,'YYYY-MM') AS month, SUM(amount)::text AS total
    FROM revenue_entries GROUP BY user_id,month ORDER BY user_id,month`;
  const yearSql = `SELECT user_id, EXTRACT(YEAR FROM entry_date)::int AS year,SUM(amount)::text AS total
    FROM revenue_entries GROUP BY user_id,year ORDER BY user_id,year`;
  const before = (await client.query(snapshotSql)).rows;
  const totals = (await client.query(totalSql)).rows;
  const yearTotals = (await client.query(yearSql)).rows;
  await client.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  END $$;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;`);
  await client.query(await readFile(new URL(migration + "/migration.sql", root), "utf8"));
  assert.deepEqual((await client.query(snapshotSql)).rows, before);
  assert.deepEqual((await client.query(totalSql)).rows, totals);
  assert.deepEqual((await client.query(yearSql)).rows, yearTotals);
  const mapped = (await client.query(`SELECT e.*, c.user_id AS category_owner,c.default_key AS category_key,
    ch.user_id AS channel_owner,ch.default_key AS channel_key
    FROM revenue_entries e JOIN revenue_categories c ON c.id=e.category_id JOIN revenue_channels ch ON ch.id=e.channel_id`)).rows;
  assert.equal(mapped.length, 8);
  for (const entry of mapped) {
    assert.equal(entry.category_owner, entry.user_id);
    assert.equal(entry.channel_owner, entry.user_id);
    assert.equal(entry.category_key, entry.category);
    assert.equal(entry.channel_key, "other");
  }
  for (const table of ["revenue_categories", "revenue_channels"]) {
    const counts = (await client.query(`SELECT user_id,count(*)::int AS count FROM ${table} GROUP BY user_id`)).rows;
    assert.equal(counts.length, 2);
    assert.ok(counts.every((row) => row.count === 7));
    assert.equal((await client.query("SELECT relrowsecurity FROM pg_class WHERE oid=$1::regclass", [table])).rows[0].relrowsecurity, false);
    for (const role of ["anon", "authenticated"]) {
      assert.equal((await client.query("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') AS access", [role, table])).rows[0].access, false);
    }
  }
  const own = mapped.find((entry) => entry.user_id === users[0]);
  const foreign = mapped.find((entry) => entry.user_id === users[1]);
  await assert.rejects(client.query("UPDATE revenue_entries SET category_id=$1 WHERE id=$2", [foreign.category_id, own.id]), (error) => error.code === "23503");
  await assert.rejects(client.query("UPDATE revenue_entries SET channel_id=$1 WHERE id=$2", [foreign.channel_id, own.id]), (error) => error.code === "23503");
  await assert.rejects(client.query("DELETE FROM revenue_categories WHERE id=$1", [own.category_id]), (error) => error.code === "23503");
  assert.deepEqual((await client.query(snapshotSql)).rows, before);
  await client.query("BEGIN");
  await client.query("DELETE FROM profiles WHERE id=$1", [users[0]]);
  for (const table of ["revenue_entries", "revenue_categories", "revenue_channels"]) {
    assert.equal((await client.query(`SELECT count(*)::int AS count FROM ${table} WHERE user_id=$1`, [users[0]])).rows[0].count, 0);
  }
  assert.equal((await client.query("SELECT count(*)::int AS count FROM revenue_entries WHERE user_id=$1", [users[1]])).rows[0].count, 4);
  await client.query("ROLLBACK");
  assert.deepEqual((await client.query(snapshotSql)).rows, before);
  console.log("PASS: 8 historical entries, all 4 legacy categories per user, exact amounts/dates/descriptions/timestamps and monthly/yearly sums preserved.");
  console.log("PASS: private defaults, default channels, composite ownership FKs, protected option deletion, profile cascade, no RLS and revoked public API privileges.");
} finally {
  await client.end();
}
