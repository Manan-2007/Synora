/* =========================================================
   One-off: copy every row from the Aiven MySQL database to a
   TiDB Cloud Starter database (Aiven retires its free MySQL on
   21 December 2026).

     node --env-file=server/.env.move database/move-to-tidb.mjs          # check both, change nothing
     node --env-file=server/.env.move database/move-to-tidb.mjs --copy   # copy

   server/.env.move (git-ignored) holds both connections:
     OLD_HOST, OLD_PORT, OLD_USER, OLD_PASSWORD, OLD_CA_FILE (Aiven's ca.pem)
     NEW_HOST, NEW_PORT, NEW_USER, NEW_PASSWORD             (TiDB, port 4000)
   Both databases are called `synora`.

   --copy:
     1. saves everything from Aiven to ../db-backup/aiven-<date>.json
        (outside the repository: it holds users' data)
     2. creates the tables on TiDB from database/schema.sql
     3. copies the rows table by table, parents first
     4. compares the row count of every table on both sides
   It refuses to copy into a TiDB database that already has rows,
   so it can't double anything. Passwords are never printed.
   ========================================================= */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

const here = path.dirname(fileURLToPath(import.meta.url));
const copy = process.argv.includes("--copy");

/* Parents before children, as in schema.sql, so foreign keys hold. */
const TABLES = [
  "users", "sessions", "profiles", "user_meta", "subjects", "tasks", "notes",
  "timetable_classes", "attendance", "grades", "achievements", "notifications",
  "contact_messages", "semesters", "semester_grades", "focus_sessions",
  "attachments", "push_subscriptions", "push_sent", "password_resets",
];

function need(name) {
  if (!process.env[name]) { console.error("Missing " + name + " in server/.env.move"); process.exit(1); }
  return process.env[name];
}

const common = { database: "synora", timezone: "Z", dateStrings: true, connectTimeout: 15000, supportBigNumbers: true };
const oldDb = {
  ...common, host: need("OLD_HOST"), port: Number(need("OLD_PORT")), user: need("OLD_USER"), password: need("OLD_PASSWORD"),
  ssl: { ca: fs.readFileSync(need("OLD_CA_FILE"), "utf8"), rejectUnauthorized: true },
};
const newDb = {
  ...common, host: need("NEW_HOST"), port: Number(need("NEW_PORT")), user: need("NEW_USER"), password: need("NEW_PASSWORD"),
  ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true },
};

async function counts(conn) {
  const [have] = await conn.query("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = 'synora'");
  const present = new Set(have.map((r) => r.t));
  const out = {};
  for (const t of TABLES) out[t] = present.has(t) ? (await conn.query(`SELECT COUNT(*) AS n FROM ${t}`))[0][0].n : null;
  return out;
}

/* JSON columns come back parsed; write them back as JSON text. */
const value = (v) => (v !== null && typeof v === "object" && !Buffer.isBuffer(v) ? JSON.stringify(v) : v);

const src = await mysql.createConnection(oldDb);
console.log("Aiven: connected.");
/* TiDB: connect without a database first, so schema.sql can create it. */
const dst = await mysql.createConnection({ ...newDb, database: undefined, multipleStatements: true });
const [[{ v }]] = await dst.query("SELECT VERSION() AS v");
console.log("TiDB: connected (" + v + ").");

const before = await counts(src);
console.table(Object.fromEntries(TABLES.map((t) => [t, { aiven: before[t] }])));
if (!copy) {
  console.log("Both connections work. Nothing was changed. Run again with --copy to move the data.");
  process.exit(0);
}

/* 1. Backup. */
const backupDir = path.join(here, "..", "..", "db-backup");
fs.mkdirSync(backupDir, { recursive: true });
const data = {};
for (const t of TABLES) if (before[t] !== null) [data[t]] = await src.query(`SELECT * FROM ${t}`);
const file = path.join(backupDir, "aiven-" + new Date().toISOString().slice(0, 10) + ".json");
fs.writeFileSync(file, JSON.stringify(data, (k, val) =>
  (val && val.type === "Buffer" && Array.isArray(val.data) ? { base64: Buffer.from(val.data).toString("base64") } : val)));
console.log("Backup saved: " + file);

/* 2. Tables. */
await dst.query(fs.readFileSync(path.join(here, "schema.sql"), "utf8"));
await dst.changeUser({ database: "synora" });
const existing = await counts(dst);
const busy = TABLES.filter((t) => existing[t]);
if (busy.length) {
  console.error("TiDB already has rows in: " + busy.join(", ") + ". Stopping, nothing copied.");
  process.exit(1);
}

/* 3. Rows, in batches of at most ~1 MB (attachments go one by one). */
await dst.query("SET FOREIGN_KEY_CHECKS = 0");
await dst.beginTransaction();
try {
  for (const t of TABLES) {
    const rows = data[t] || [];
    if (!rows.length) continue;
    const cols = Object.keys(rows[0]);
    const sql = `INSERT INTO ${t} (${cols.map((c) => "`" + c + "`").join(", ")}) VALUES ?`;
    let batch = [], size = 0;
    const flush = async () => { if (batch.length) await dst.query(sql, [batch]); batch = []; size = 0; };
    for (const r of rows) {
      const vals = cols.map((c) => value(r[c]));
      batch.push(vals);
      size += vals.reduce((a, x) => a + (x == null ? 4 : Buffer.isBuffer(x) ? x.length : String(x).length), 0);
      if (size > 1_000_000 || batch.length >= 500) await flush();
    }
    await flush();
    console.log("Copied " + t + ": " + rows.length);
  }
  await dst.commit();
} catch (err) {
  await dst.rollback();
  throw err;
}
await dst.query("SET FOREIGN_KEY_CHECKS = 1");

/* 4. Compare. */
const after = await counts(dst);
const rows = Object.fromEntries(TABLES.map((t) => [t, { aiven: before[t], tidb: after[t], same: before[t] === after[t] || (before[t] === null && after[t] === 0) }]));
console.table(rows);
const bad = TABLES.filter((t) => !rows[t].same);
console.log(bad.length ? "MISMATCH in: " + bad.join(", ") : "Every table matches.");
await src.end();
await dst.end();
process.exit(bad.length ? 1 : 0);
