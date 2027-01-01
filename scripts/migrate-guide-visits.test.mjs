import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { migrateGuideVisits } from "./migrate-guide-visits.mjs";

const originalMigration = readFileSync(
  new URL("../prisma/migrations/20270101040000_guide_visits/migration.sql", import.meta.url),
  "utf8",
);

function temporaryFile(t) {
  const dir = mkdtempSync(join(import.meta.dirname, ".guide-test-"));
  t.after(() => rmSync(dir, { recursive: true }));
  return pathToFileURL(join(dir, "visits.db"));
}

function database(t) {
  const client = createClient({ url: temporaryFile(t).href });
  t.after(() => client.close());
  return client;
}

test("an empty database accepts inserts from old and new builds", async (t) => {
  const db = database(t);
  await migrateGuideVisits(db);
  await db.execute(`INSERT INTO GuideVisit (id, campaign, landing)
    VALUES ('old', 'friends', '/cities/co/denver')`);
  const visit = (await db.execute("SELECT * FROM GuideVisit")).rows[0];
  assert.ok(visit.createdAt);
  assert.equal(visit.source, "unknown");
  assert.equal(visit.engaged, null);
  assert.equal(visit.share, null);

  await db.execute(`INSERT INTO GuideVisit (id, campaign, landing, source, engaged, share)
    VALUES ('new', 'friends', '/cities/co/denver', 'social', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`);
  const before = (await db.execute("SELECT * FROM GuideVisit ORDER BY id")).rows;
  await migrateGuideVisits(db);
  assert.deepEqual((await db.execute("SELECT * FROM GuideVisit ORDER BY id")).rows, before);
});

test("upgrading the original table preserves all visit fields and other app data", async (t) => {
  const db = database(t);
  await db.executeMultiple(originalMigration);
  await db.executeMultiple(`
    CREATE TABLE User (id TEXT PRIMARY KEY);
    INSERT INTO User VALUES ('existing');
    INSERT INTO GuideVisit VALUES (
      'visit', '2027-01-01 01:00:00', 'friends', '/cities/co/denver',
      '2027-01-01 01:01:00', '2027-01-01 01:02:00', '2027-01-01 01:03:00',
      '2027-01-01 01:04:00', '2027-01-01 01:05:00'
    );
  `);
  const before = (await db.execute("SELECT * FROM GuideVisit")).rows[0];

  await migrateGuideVisits(db);
  await migrateGuideVisits(db);

  assert.deepEqual((await db.execute("SELECT * FROM GuideVisit")).rows, [
    { ...before, source: "unknown", engaged: null, share: null },
  ]);
  assert.deepEqual((await db.execute("SELECT * FROM User")).rows, [{ id: "existing" }]);
  const keys = await db.execute("PRAGMA index_info('GuideVisit_createdAt_idx')");
  assert.deepEqual(keys.rows.map((key) => key.name), ["createdAt"]);
});

test("an incompatible table rolls back the new index", async (t) => {
  const db = database(t);
  await db.execute("CREATE TABLE GuideVisit (id TEXT, createdAt DATETIME)");
  await assert.rejects(migrateGuideVisits(db), { code: "ERR_ASSERTION" });
  assert.equal((await db.execute("PRAGMA index_list('GuideVisit')")).rows.length, 0);
});

test("an incompatible source default fails verification on repeat", async (t) => {
  const db = database(t);
  await db.executeMultiple(originalMigration);
  await db.executeMultiple(`
    ALTER TABLE GuideVisit ADD COLUMN source TEXT NOT NULL DEFAULT 'direct';
    ALTER TABLE GuideVisit ADD COLUMN engaged DATETIME;
    ALTER TABLE GuideVisit ADD COLUMN share DATETIME;
  `);
  await assert.rejects(migrateGuideVisits(db), { code: "ERR_ASSERTION" });
});

test("an index on the wrong column rolls back the upgrade", async (t) => {
  const db = database(t);
  await db.executeMultiple(originalMigration);
  await db.executeMultiple(`
    DROP INDEX GuideVisit_createdAt_idx;
    CREATE INDEX GuideVisit_createdAt_idx ON GuideVisit(campaign);
  `);
  const before = (await db.execute("PRAGMA table_xinfo('GuideVisit')")).rows;
  await assert.rejects(migrateGuideVisits(db), { code: "ERR_ASSERTION" });
  assert.deepEqual((await db.execute("PRAGMA table_xinfo('GuideVisit')")).rows, before);
});

test("the build step skips non-production runs and rejects local files in production", (t) => {
  const file = temporaryFile(t);
  const production = { VERCEL: "1", VERCEL_ENV: "production" };
  function run(env) {
    return spawnSync(process.execPath, [join(import.meta.dirname, "migrate-guide-visits.mjs")], {
      env: { ...env, TURSO_DATABASE_URL: file.href, TURSO_DATABASE_TOKEN: "fake-token" },
      encoding: "utf8",
    });
  }

  for (const env of [
    { NODE_ENV: "production" },
    { CI: "true" },
    { VERCEL_ENV: "production" },
    { VERCEL: "1", VERCEL_ENV: "preview" },
    { ...production, GITHUB_ACTIONS: "true" },
    { ...production, NODE_ENV: "test" },
  ]) {
    assert.equal(run(env).status, 0);
  }
  const result = run(production);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /requires a remote Turso URL and token/);
  assert.doesNotMatch(result.stderr + result.stdout, /fake-token|visits\.db/);
  assert.equal(existsSync(file), false);
});
