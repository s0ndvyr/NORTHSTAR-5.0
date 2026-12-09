#!/usr/bin/env node
// Deployed-database migration plan (.github/workflows/northstar-505-deploy.yml, NORTHSTAR 5.0.5.4).
//
// Reads the output of `wrangler d1 migrations list DB --remote` (read-only) and decides:
//   - nothing pending                      -> continue (apply=no)
//   - pending, and the owner approved them -> apply=yes, but ONLY when every pending migration is additive
//   - anything else                        -> stop: nothing is deployed (exit 1), with the owner's next step
//
// "Approved" means: the GitHub environment variable NORTHSTAR_D1_MIGRATION_APPROVAL (northstar-505 environment; set by
// the owner in GitHub, never by the workflow or by Claude) names exactly the pending migrations, comma-separated, without
// ".sql" (for example "0003_canvas_credentials"). A stale approval (naming other migrations) does not apply anything.
// "Additive" means: every statement is CREATE TABLE or CREATE [UNIQUE] INDEX, and no statement drops, alters, deletes,
// updates, inserts or otherwise touches existing data or schema. A migration that is not additive is never applied
// by the workflow, even when approved: it needs a separate owner procedure (docs/5.0.5.4/RECOVERY-AND-ROLLBACK-5.0.5.4.md).
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const FORBIDDEN = /\b(DROP|ALTER|DELETE|UPDATE|INSERT|REPLACE|PRAGMA|ATTACH|DETACH|VACUUM|TRIGGER|REINDEX|TRUNCATE)\b/i;
const ALLOWED_STATEMENT = /^CREATE\s+(TABLE|(UNIQUE\s+)?INDEX)\s+(IF\s+NOT\s+EXISTS\s+)?[A-Za-z_][A-Za-z0-9_]*\s*(\(|ON\s)/i;

/** SQL without comments, split into statements. */
export function statementsOf(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").split(";").map(text => text.trim()).filter(Boolean);
}

/** Why a migration is not additive; [] when it is. */
export function additiveProblems(sql) {
  const statements = statementsOf(sql);
  const problems = [];
  if (statements.length === 0) problems.push("it has no statement");
  for (const statement of statements) {
    const head = statement.replace(/\s+/g, " ").slice(0, 60);
    if (FORBIDDEN.test(statement)) problems.push(`"${head}…" changes existing schema or data`);
    else if (!ALLOWED_STATEMENT.test(statement)) problems.push(`"${head}…" is not CREATE TABLE or CREATE INDEX`);
  }
  return problems;
}

/** Pending migration names from the wrangler output, or null when the output is not understood (fail closed). */
export function pendingFrom(log) {
  if (/No migrations to apply/.test(log)) return [];
  const names = [...new Set([...log.matchAll(/\b(\d{4}_[A-Za-z0-9_-]+)\.sql\b/g)].map(match => match[1]))];
  return names.length ? names.sort() : null;
}

export function parseApproval(value) {
  return [...new Set(String(value ?? "").split(",").map(item => item.trim().replace(/\.sql$/, "")).filter(Boolean))].sort();
}

/**
 * The decision. `readMigration(name)` returns the SQL text of migrations/<name>.sql, or null when the file is not in
 * this commit (then it cannot have been reviewed, and nothing is applied).
 */
export function plan({ log, approval, readMigration }) {
  const pending = pendingFrom(log);
  if (pending === null) return { apply: false, ok: false, pending: [], message: "The deployed database's migration list could not be read. Nothing was deployed." };
  if (pending.length === 0) return { apply: false, ok: true, pending, message: "No unapplied migration on the deployed database." };
  const problems = [];
  for (const name of pending) {
    const sql = readMigration(name);
    if (sql === null) { problems.push(`${name}: not part of this commit`); continue; }
    for (const problem of additiveProblems(sql)) problems.push(`${name}: ${problem}`);
  }
  if (problems.length) return { apply: false, ok: false, pending, message: `Unapplied migration(s) ${pending.join(", ")} are not additive (${problems.join("; ")}). The workflow never applies such a migration. Nothing was deployed.` };
  const approved = parseApproval(approval);
  if (approved.join(",") !== pending.join(",")) {
    return { apply: false, ok: false, pending, message: `The deployed database needs the additive migration(s) ${pending.join(", ")} (reviewed: only new tables or indexes; no existing data changes). `
      + `Applying them changes the deployed database and needs your approval: in GitHub, Settings › Environments › northstar-505 › Environment variables, set NORTHSTAR_D1_MIGRATION_APPROVAL to exactly "${pending.join(",")}", then re-run this workflow. Nothing was deployed.` };
  }
  return { apply: true, ok: true, pending, message: `Owner-approved additive migration(s) ${pending.join(", ")} will be applied before the deployment.` };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const logFile = process.argv[2];
  const log = logFile && existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
  const readMigration = name => {
    if (!/^\d{4}_[A-Za-z0-9_-]+$/.test(name)) return null;
    const file = new URL(`../migrations/${name}.sql`, import.meta.url);
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  };
  const result = plan({ log, approval: process.env.NORTHSTAR_D1_MIGRATION_APPROVAL, readMigration });
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `apply=${result.apply ? "yes" : "no"}\npending=${result.pending.join(",")}\n`);
  if (result.ok) console.log(result.message);
  else { console.log(`::error title=Deployment stopped (database)::${result.message}`); process.exitCode = 1; }
}
