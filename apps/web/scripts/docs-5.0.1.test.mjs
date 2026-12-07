// Documentation drift guard (Phase 5.0.1). The field authority matrix and the content coverage matrix are DATA in the
// code (src/domain/field-authority-matrix.ts, src/domain/content-coverage.ts); the two documents contain the same
// tables between generated markers. This test fails when they differ.
// Regenerate after an intended change:  NORTHSTAR_UPDATE_DOCS=1 npx vitest run scripts/docs-5.0.1.test.mjs
import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { FIELD_AUTHORITY_MATRIX } from "../src/domain/field-authority-matrix";
import { CONTENT_COVERAGE, MODULE_ITEM_COVERAGE, COVERAGE_LABELS } from "../src/domain/content-coverage";

const DOCS = new URL("../../../docs/5.0.1/", import.meta.url);
// Since 5.0.2 the field authority matrix changed (personal "completed", lifecycle rules); the authoritative generated copy
// is docs/5.0.2/FIELD-AUTHORITY-MATRIX-5.0.2.md. docs/5.0.1/FIELD-AUTHORITY-MATRIX.md is kept unchanged as the 5.0.1 record.
const DOCS_502 = new URL("../../../docs/5.0.2/", import.meta.url);
// 5.0.3 added overlay and derived rows (course lifecycle, resource library); the authoritative generated copy is
// docs/5.0.3/FIELD-AUTHORITY-MATRIX-5.0.3.md. The 5.0.2 copy is kept unchanged as the 5.0.2 record.
const DOCS_503 = new URL("../../../docs/5.0.3/", import.meta.url);
// 5.0.4 added overlay rows (calendar-event adjustment) and derived rows; the authoritative generated copy is
// docs/5.0.4/FIELD-AUTHORITY-MATRIX-5.0.4.md. The 5.0.3 copy is kept unchanged as the 5.0.3 record.
const DOCS_504 = new URL("../../../docs/5.0.4/", import.meta.url);
const START = "<!-- generated:start (scripts/docs-5.0.1.test.mjs) -->";
const END = "<!-- generated:end -->";
const cell = value => String(value).replaceAll("|", "\\|");
const yes = value => (value ? "yes" : "—");

function authorityTable() {
  const rows = ["| Entity | Field | Authority | Editable in NORTHSTAR | Source (Canvas field or NORTHSTAR rule) | Sensitivity | Reconciliation |", "|---|---|---|---|---|---|---|"];
  for (const row of FIELD_AUTHORITY_MATRIX) rows.push(`| ${row.entity} | \`${row.field}\` | ${row.authority} | ${yes(row.editableInNorthstar)} | ${cell(row.source)} | ${row.sensitivity} | ${row.reconcile} |`);
  return rows.join("\n");
}

function coverageTable() {
  const rows = ["| Content type | Support | Retrieve | Metadata | Display | Link to Canvas | Relationships | Availability | Disclosure |", "|---|---|---|---|---|---|---|---|---|"];
  for (const row of [...CONTENT_COVERAGE, ...MODULE_ITEM_COVERAGE]) rows.push(`| ${cell(row.contentType)} | ${COVERAGE_LABELS[row.support]} (${row.support}) | ${yes(row.retrieve)} | ${yes(row.metadata)} | ${yes(row.display)} | ${yes(row.linkToProvider)} | ${yes(row.relationships)} | ${yes(row.availability)} | ${cell(row.note)} |`);
  return rows.join("\n");
}

function check(file, table, base = DOCS) {
  const url = new URL(file, base);
  const text = readFileSync(url, "utf8");
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  expect(start, file + " has generated markers").toBeGreaterThan(-1);
  const current = text.slice(start + START.length, end).trim();
  if (process.env.NORTHSTAR_UPDATE_DOCS === "1" && current !== table) {
    writeFileSync(url, text.slice(0, start + START.length) + "\n" + table + "\n" + text.slice(end));
    return;
  }
  expect(current).toBe(table);
}

describe("Generated documentation matches the code (5.0.1 coverage; 5.0.3 field authority)", () => {
  it("5.0.4 FIELD-AUTHORITY-MATRIX-5.0.4.md", () => check("FIELD-AUTHORITY-MATRIX-5.0.4.md", authorityTable(), DOCS_504));
  it("the 5.0.3 record is unchanged except for the rows 5.0.4 added", () => {
    const text = readFileSync(new URL("FIELD-AUTHORITY-MATRIX-5.0.3.md", DOCS_503), "utf8");
    const recorded = text.slice(text.indexOf(START) + START.length, text.indexOf(END)).trim().split("\n");
    const current = authorityTable().split("\n");
    for (const row of recorded) expect(current).toContain(row);
    expect(current.length).toBeGreaterThan(recorded.length);
  });
  it("the 5.0.2 record is unchanged except for the rows 5.0.3 added", () => {
    const text = readFileSync(new URL("FIELD-AUTHORITY-MATRIX-5.0.2.md", DOCS_502), "utf8");
    const recorded = text.slice(text.indexOf(START) + START.length, text.indexOf(END)).trim().split("\n");
    const current = authorityTable().split("\n");
    // Every 5.0.2 row is still present, verbatim, in the current matrix (5.0.3 only adds rows).
    for (const row of recorded) expect(current).toContain(row);
    expect(current.length).toBeGreaterThan(recorded.length);
  });
  it("COURSE-CONTENT-COVERAGE-MATRIX.md", () => check("COURSE-CONTENT-COVERAGE-MATRIX.md", coverageTable()));
});
