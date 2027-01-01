import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { migrateGuideVisits } from "./migrate-guide-visits.mjs";

function migration(name) {
  return readFileSync(new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url), "utf8");
}

const initialMigration = migration("20240420171055_init_sqlite");
const originalMigration = migration("20270101040000_guide_visits");
const measurementMigration = migration("20270101050000_guide_visit_measurement");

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
  assert.equal(visit.spotStart, null);
  assert.equal(visit.spotSaved, null);

  await db.execute(`INSERT INTO GuideVisit
    (id, landing, campaign, source, engaged, share, maps, ratingStart, formView, photo, saved)
    VALUES ('current', '/cities/co/denver', 'friends', 'social', CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP, NULL, NULL, NULL, NULL, NULL)`);
  const current = (await db.execute("SELECT * FROM GuideVisit WHERE id = 'current'")).rows[0];
  assert.equal(current.source, "social");
  assert.equal(current.spotStart, null);
  assert.equal(current.spotSaved, null);

  await db.execute(`INSERT INTO GuideVisit (id, campaign, landing, spotStart, spotSaved)
    VALUES ('new', 'friends', '/cities/co/denver', '2027-01-01 01:08:00', '2027-01-01 01:09:00')`);
  const before = (await db.execute("SELECT * FROM GuideVisit ORDER BY id")).rows;
  await migrateGuideVisits(db);
  assert.deepEqual((await db.execute("SELECT * FROM GuideVisit ORDER BY id")).rows, before);
});

for (const count of [9, 12]) {
  test(`upgrading ${count} columns preserves every visit field and app data`, async (t) => {
    const db = database(t);
    await db.executeMultiple(initialMigration);
    await db.executeMultiple(originalMigration);
    await db.executeMultiple(`
      INSERT INTO User (id, name) VALUES ('existing', 'Owner');
      INSERT INTO Spot (id, userId, name, city, state, updatedAt)
        VALUES ('spot', 'existing', 'Wings', 'Denver', 'CO', CURRENT_TIMESTAMP);
      INSERT INTO GuideVisit VALUES (
        'visit', '2027-01-01 01:00:00', 'friends', '/cities/co/denver',
        '2027-01-01 01:01:00', '2027-01-01 01:02:00', '2027-01-01 01:03:00',
        '2027-01-01 01:04:00', '2027-01-01 01:05:00'
      );
    `);
    if (count === 12) {
      await db.executeMultiple(measurementMigration);
      await db.execute(`UPDATE GuideVisit SET source = 'social',
        engaged = '2027-01-01 01:06:00', share = '2027-01-01 01:07:00'`);
    }
    const before = (await db.execute("SELECT * FROM GuideVisit")).rows[0];
    const app = ["SELECT * FROM User", "SELECT * FROM Spot"];
    const data = await db.batch(app);

    await migrateGuideVisits(db);
    await migrateGuideVisits(db);

    assert.deepEqual((await db.execute("SELECT * FROM GuideVisit")).rows, [
      { source: "unknown", engaged: null, share: null, ...before, spotStart: null, spotSaved: null },
    ]);
    assert.deepEqual(await db.batch(app), data);
    const keys = await db.execute("PRAGMA index_info('GuideVisit_createdAt_idx')");
    assert.deepEqual(keys.rows.map((key) => key.name), ["createdAt"]);
  });
}

async function assertRollback(db) {
  const before = await db.execute("SELECT * FROM sqlite_schema");
  await assert.rejects(migrateGuideVisits(db), { code: "ERR_ASSERTION" });
  assert.deepEqual(await db.execute("SELECT * FROM sqlite_schema"), before);
}

test("an incompatible table rolls back the new index", async (t) => {
  const db = database(t);
  await db.execute("CREATE TABLE GuideVisit (id TEXT, createdAt DATETIME)");
  await assertRollback(db);
});

test("an incompatible source default prevents the spot upgrade", async (t) => {
  const db = database(t);
  await db.executeMultiple(originalMigration);
  await db.executeMultiple(measurementMigration.replace("'unknown'", "'direct'"));
  await assertRollback(db);
});

for (const columns of [
  ["spotStart DATETIME"],
  ["spotSaved DATETIME", "spotStart DATETIME"],
  ["spotStart DATETIME", "spotSaved TEXT"],
  ["spotStart DATETIME DEFAULT 0", "spotSaved DATETIME"],
]) {
  test(`rejects incompatible spot columns ${columns.join(", ")}`, async (t) => {
    const db = database(t);
    await db.executeMultiple(originalMigration);
    await db.executeMultiple(measurementMigration);
    await db.execute("DROP INDEX GuideVisit_createdAt_idx");
    for (const column of columns) {
      await db.execute(`ALTER TABLE GuideVisit ADD COLUMN ${column}`);
    }
    await assertRollback(db);
  });
}

for (const [count, key] of [
  [9, "campaign"],
  [12, "createdAt DESC"],
  [12, "createdAt COLLATE NOCASE"],
]) {
  test(`an index on ${key} rolls back the ${count}-column upgrade`, async (t) => {
    const db = database(t);
    await db.executeMultiple(originalMigration);
    if (count === 12) await db.executeMultiple(measurementMigration);
    await db.execute("DROP INDEX GuideVisit_createdAt_idx");
    await db.execute(`CREATE INDEX GuideVisit_createdAt_idx ON GuideVisit(${key})`);
    await assertRollback(db);
  });
}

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
