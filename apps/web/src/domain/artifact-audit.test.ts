import { describe, expect, it } from "vitest";
import type { AssignmentArtifact } from "./academic";
import { initialSnapshot } from "./academic-repository";
import type { StoredArtifactInfo } from "./assignment-artifact-storage";
import { ORPHAN_GRACE_MS, auditArtifactFiles } from "./artifact-audit";

const NOW = Date.parse("2026-11-27T12:00:00.000Z");
const OLD = new Date(NOW - ORPHAN_GRACE_MS - 60_000).toISOString();
const FRESH = new Date(NOW - 60_000).toISOString();

function file(id: string, addedAt = OLD, sizeBytes = 100): StoredArtifactInfo {
  return { id, fileName: id + ".pdf", mimeType: "application/pdf", sizeBytes, addedAt };
}

function metadata(id: string): AssignmentArtifact {
  return { id, assignmentId: "a-eng-02", fileName: id + ".pdf", mimeType: "application/pdf", sizeBytes: 100, addedAt: OLD, source: "northstar" };
}

describe("attachment file audit (NSX-029)", () => {
  it("offers only old, unreferenced, unprotected files for removal", () => {
    const snapshot = { ...initialSnapshot(), artifacts: [metadata("artifact-linked")] };
    const audit = auditArtifactFiles([file("artifact-linked"), file("artifact-orphan")], snapshot, "", NOW);
    expect(audit.orphans.map(item => item.id)).toEqual(["artifact-orphan"]);
    expect(audit.recent).toHaveLength(0);
    expect(audit.missingBytes).toHaveLength(0);
    expect(audit.storedCount).toBe(2);
  });

  it("never offers a file added within the grace period, which another tab may still be linking", () => {
    const audit = auditArtifactFiles([file("artifact-new", FRESH)], initialSnapshot(), "", NOW);
    expect(audit.orphans).toHaveLength(0);
    expect(audit.recent.map(item => item.id)).toEqual(["artifact-new"]);
  });

  it("keeps a file with a missing, unparseable or future timestamp", () => {
    const future = new Date(NOW + 3_600_000).toISOString();
    const audit = auditArtifactFiles([file("artifact-blank", ""), file("artifact-garbled", "not a date"), file("artifact-future", future)], initialSnapshot(), "", NOW);
    expect(audit.orphans).toHaveLength(0);
    expect(audit.recent).toHaveLength(3);
  });

  it("protects files named in conflict or recovery text, even text this version cannot parse", () => {
    const protectedText = '[{"id":"conflict-x","localSnapshot":{"schemaVersion":2,"artifacts":[{"id":"artifact-in-conflict"}]}}]\n{broken artifact-in-recovery';
    const audit = auditArtifactFiles([file("artifact-in-conflict"), file("artifact-in-recovery"), file("artifact-plain-orphan")], initialSnapshot(), protectedText, NOW);
    expect(audit.protectedByRecovery.map(item => item.id).sort()).toEqual(["artifact-in-conflict", "artifact-in-recovery"]);
    expect(audit.orphans.map(item => item.id)).toEqual(["artifact-plain-orphan"]);
  });

  it("reports workspace attachments whose bytes are not stored, without touching anything", () => {
    const snapshot = { ...initialSnapshot(), artifacts: [metadata("artifact-here"), metadata("artifact-gone")] };
    const audit = auditArtifactFiles([file("artifact-here")], snapshot, "", NOW);
    expect(audit.missingBytes.map(item => item.id)).toEqual(["artifact-gone"]);
    expect(audit.orphans).toHaveLength(0);
  });

  it("treats a workspace with no attachment metadata as having no linked files", () => {
    const audit = auditArtifactFiles([file("artifact-a"), file("artifact-b")], initialSnapshot(), "", NOW);
    expect(audit.orphans).toHaveLength(2);
  });
});
