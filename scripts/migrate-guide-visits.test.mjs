import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { migrateGuideVisits } from "./migrate-guide-visits.mjs";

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

test("a second migration preserves existing visits and other app data", async (t) => {
  const db = database(t);
  await db.executeMultiple(`
    CREATE TABLE User (id TEXT PRIMARY KEY);
    INSERT INTO User VALUES ('existing');
  `);
  await migrateGuideVisits(db);
  await db.execute(`INSERT INTO GuideVisit (id, campaign, landing, maps)
    VALUES ('visit', 'friends', '/cities/co/denver', CURRENT_TIMESTAMP)`);
  const before = (await db.execute("SELECT * FROM GuideVisit")).rows;
  assert.ok(before[0].createdAt);

  await migrateGuideVisits(db);

  assert.deepEqual((await db.execute("SELECT * FROM GuideVisit")).rows, before);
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

test("an index with the right name on the wrong column fails verification", async (t) => {
  const db = database(t);
  await migrateGuideVisits(db);
  await db.executeMultiple(`
    DROP INDEX GuideVisit_createdAt_idx;
    CREATE INDEX GuideVisit_createdAt_idx ON GuideVisit(campaign);
  `);
  await assert.rejects(migrateGuideVisits(db), { code: "ERR_ASSERTION" });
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
