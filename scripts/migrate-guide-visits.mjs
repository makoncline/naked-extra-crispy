import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

const setup = new URL(
  "../prisma/migrations/20270101040000_guide_visits/migration.sql",
  import.meta.url,
);
const measurement = new URL(
  "../prisma/migrations/20270101050000_guide_visit_measurement/migration.sql",
  import.meta.url,
);
const spots = new URL(
  "../prisma/migrations/20270101060000_guide_visit_spots/migration.sql",
  import.meta.url,
);
const originalColumns = [
  ["id", "TEXT", 1, 1, null, 0],
  ["createdAt", "DATETIME", 1, 0, "CURRENT_TIMESTAMP", 0],
  ["campaign", "TEXT", 1, 0, null, 0],
  ["landing", "TEXT", 1, 0, null, 0],
  ["maps", "DATETIME", 0, 0, null, 0],
  ["ratingStart", "DATETIME", 0, 0, null, 0],
  ["formView", "DATETIME", 0, 0, null, 0],
  ["photo", "DATETIME", 0, 0, null, 0],
  ["saved", "DATETIME", 0, 0, null, 0],
];
const measurementColumns = [
  ...originalColumns,
  ["source", "TEXT", 1, 0, "'unknown'", 0],
  ["engaged", "DATETIME", 0, 0, null, 0],
  ["share", "DATETIME", 0, 0, null, 0],
];

function columnDefinitions(result) {
  return result.rows.map(({ name, type, notnull, pk, dflt_value, hidden }) => [
    name, type, notnull, pk, dflt_value, hidden,
  ]);
}

export async function migrateGuideVisits(client) {
  const setupSql = await readFile(setup, "utf8");
  const measurementSql = await readFile(measurement, "utf8");
  const spotsSql = await readFile(spots, "utf8");
  const tx = await client.transaction("write");
  try {
    await tx.executeMultiple(setupSql);
    let before = columnDefinitions(await tx.execute("PRAGMA table_xinfo('GuideVisit')"));
    if (before.length === originalColumns.length) {
      assert.deepEqual(before, originalColumns);
      await tx.executeMultiple(measurementSql);
      before = columnDefinitions(await tx.execute("PRAGMA table_xinfo('GuideVisit')"));
    }
    if (before.length === measurementColumns.length) {
      assert.deepEqual(before, measurementColumns);
      await tx.executeMultiple(spotsSql);
    }

    const [columns, indexes, keys] = await tx.batch([
      "PRAGMA table_xinfo('GuideVisit')",
      "PRAGMA index_list('GuideVisit')",
      "PRAGMA index_xinfo('GuideVisit_createdAt_idx')",
    ]);
    assert.deepEqual(columnDefinitions(columns), [
      ...measurementColumns,
      ["spotStart", "DATETIME", 0, 0, null, 0],
      ["spotSaved", "DATETIME", 0, 0, null, 0],
    ]);
    const index = indexes.rows.find((row) => row.name === "GuideVisit_createdAt_idx");
    assert.equal(index?.unique, 0);
    assert.equal(index.partial, 0);
    assert.deepEqual(
      keys.rows.filter((row) => row.key).map(({ name, desc, coll }) => [name, desc, coll]),
      [["createdAt", 0, "BINARY"]],
    );
    await tx.commit();
  } finally {
    if (!tx.closed) await tx.rollback();
  }
}

async function run() {
  if (
    process.env.VERCEL !== "1" ||
    process.env.VERCEL_ENV !== "production" ||
    process.env.GITHUB_ACTIONS === "true" ||
    process.env.NODE_ENV === "test"
  ) {
    return;
  }

  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_DATABASE_TOKEN;
  if (!authToken || !url || !/^(libsql|https):\/\//.test(url)) {
    console.error("GuideVisit migration requires a remote Turso URL and token.");
    process.exitCode = 1;
    return;
  }

  const client = createClient({ url, authToken });
  try {
    await migrateGuideVisits(client);
    console.log("Verified GuideVisit and its createdAt index.");
  } finally {
    client.close();
  }
}

if (import.meta.main) {
  try {
    await run();
  } catch (error) {
    console.error(
      error.code === "ERR_ASSERTION"
        ? "GuideVisit table or createdAt index does not match the migration."
        : "GuideVisit migration failed. Check the Turso connection, permissions and schema.",
    );
    process.exitCode = 1;
  }
}
