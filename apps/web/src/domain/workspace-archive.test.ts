import { describe, expect, it } from "vitest";
import type { AcademicSnapshot } from "./academic";
import { initialSnapshot, parseStoredSnapshot } from "./academic-repository";
import { downgradeSnapshot, snapshotFingerprint } from "./academic-schema";
import { sha256Hex } from "./digest";
import {
  archiveFileName, classifyInterruptedRestore, createWorkspaceArchive, inspectWorkspaceArchive, restoreWorkspaceArchive,
  type ArchiveInspection, type RestoreDeps, type RestoreJournal, type StoredFile,
} from "./workspace-archive";
import { buildZip, crc32, readZip, ZipFormatError } from "./zip-store";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const concat = (chunks: Uint8Array[]) => { const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0)); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; };

describe("ZIP store (zip-store.ts)", () => {
  it("computes the standard CRC-32 check value", () => {
    expect(crc32(bytesOf("123456789"))).toBe(0xcbf43926);
  });

  it("round-trips binary data and UTF-8 names exactly", () => {
    const binary = new Uint8Array(70_000).map((_, index) => (index * 31 + 7) & 0xff);
    const zip = concat(buildZip([{ name: "a.txt", bytes: bytesOf("hello") }, { name: "attachments/x/Résumé 😀.bin", bytes: binary }]));
    const entries = readZip(zip);
    expect(entries.map(entry => entry.name)).toEqual(["a.txt", "attachments/x/Résumé 😀.bin"]);
    expect(entries[1].bytes).toEqual(binary);
  });

  it("rejects damaged, truncated, compressed and unsafe archives", () => {
    const zip = concat(buildZip([{ name: "a.txt", bytes: bytesOf("hello world") }]));
    const damaged = zip.slice(); damaged[30 + 5 + 2] ^= 0xff; // one byte of the file data
    expect(() => readZip(damaged)).toThrow(/checksum/);
    expect(() => readZip(zip.slice(0, zip.length - 30))).toThrow(ZipFormatError);
    expect(() => readZip(bytesOf("not a zip at all"))).toThrow(ZipFormatError);
    const deflated = zip.slice(); const view = new DataView(deflated.buffer);
    const central = view.getUint32(deflated.length - 22 + 16, true);
    view.setUint16(central + 10, 8, true); // method 8 = deflate
    expect(() => readZip(deflated)).toThrow(/compression/);
    expect(() => buildZip([{ name: "../escape.txt", bytes: bytesOf("x") }])).toThrow(ZipFormatError);
    expect(() => buildZip([{ name: "/abs.txt", bytes: bytesOf("x") }])).toThrow(ZipFormatError);
    expect(() => buildZip([{ name: "a", bytes: bytesOf("1") }, { name: "a", bytes: bytesOf("2") }])).toThrow(ZipFormatError);
  });

  it("makes attachment names safe inside the archive", () => {
    expect(archiveFileName("../../etc/passwd")).toBe("__.._etc_passwd");
    expect(archiveFileName("../../etc/passwd")).not.toContain("/");
    expect(archiveFileName("a/b\\c:d*.pdf")).toBe("a_b_c_d_.pdf");
    expect(archiveFileName("")).toBe("file");
  });
});

// A workspace with two attachments; one has bytes, one does not (an interrupted delete or a backup from elsewhere).
function workspace(): { snapshot: AcademicSnapshot; text: string; files: Map<string, StoredFile> } {
  const base = initialSnapshot();
  const artifacts = [
    { id: "artifact-a", assignmentId: base.assignments[0].id, fileName: "Essay draft.pdf", mimeType: "application/pdf", sizeBytes: 5, addedAt: "2026-11-20T10:00:00.000Z", source: "northstar" as const },
    { id: "artifact-b", assignmentId: base.assignments[1].id, fileName: "Lab photo.jpg", mimeType: "image/jpeg", sizeBytes: 3, addedAt: "2026-11-21T10:00:00.000Z", source: "northstar" as const },
  ];
  const snapshot = { ...base, artifacts };
  const text = JSON.stringify(downgradeSnapshot(snapshot).snapshot);
  const files = new Map<string, StoredFile>([["artifact-a", { bytes: new Uint8Array([1, 2, 3, 4, 5]), fileName: "Essay draft.pdf", mimeType: "application/pdf", sizeBytes: 5, addedAt: artifacts[0].addedAt }]]);
  return { snapshot, text, files };
}

async function makeArchive() {
  const source = workspace();
  const created = await createWorkspaceArchive({
    readStoredWorkspace: () => ({ text: source.text, version: 1, snapshot: parseStoredSnapshot(source.text)!.snapshot }),
    readFile: async id => source.files.get(id) ?? null, sha256: sha256Hex, now: () => new Date("2026-12-01T12:00:00.000Z"), appVersion: "5.0.2",
  });
  if (!created.ok) throw new Error("archive not created");
  return { source, created, zip: concat(created.chunks) };
}

const inspect = (zip: Uint8Array) => inspectWorkspaceArchive(zip, { sha256: sha256Hex, parseWorkspace: parseStoredSnapshot });

describe("workspace archive: create and inspect", () => {
  it("contains the exact stored workspace text, the bytes and a manifest with checksums; missing bytes are listed", async () => {
    const { source, created, zip } = await makeArchive();
    expect(created.manifest.workspace).toMatchObject({ schemaVersion: 1, revision: source.snapshot.revision, sha256: await sha256Hex(bytesOf(source.text)) });
    expect(created.manifest.attachments).toEqual([
      expect.objectContaining({ id: "artifact-a", status: "included", path: "attachments/artifact-a/Essay draft.pdf", sha256: await sha256Hex(new Uint8Array([1, 2, 3, 4, 5])) }),
      expect.objectContaining({ id: "artifact-b", status: "missing", path: null, sha256: null }),
    ]);
    const names = readZip(zip).map(entry => entry.name);
    expect(names).toEqual(["manifest.json", "README.txt", "workspace.json", "attachments/artifact-a/Essay draft.pdf"]);
    expect(new TextDecoder().decode(readZip(zip).find(entry => entry.name === "workspace.json")!.bytes)).toBe(source.text);
    const inspection = await inspect(zip);
    expect(inspection.ok).toBe(true);
    if (inspection.ok) {
      expect(inspection.files.map(file => [file.row.id, [...file.bytes]])).toEqual([["artifact-a", [1, 2, 3, 4, 5]]]);
      expect(inspection.missing.map(row => row.id)).toEqual(["artifact-b"]);
      expect(inspection.snapshot.artifacts).toEqual(source.snapshot.artifacts);
    }
  });

  it("refuses a tampered attachment, a tampered workspace, an unexpected file and inconsistent metadata", async () => {
    const { zip } = await makeArchive();
    const entries = readZip(zip);
    const rebuild = (change: (entries: Array<{ name: string; bytes: Uint8Array }>) => Array<{ name: string; bytes: Uint8Array }>) => concat(buildZip(change(entries.map(entry => ({ name: entry.name, bytes: entry.bytes })))));
    const tamperedFile = rebuild(list => list.map(entry => entry.name.startsWith("attachments/") ? { ...entry, bytes: new Uint8Array([9, 9, 9, 9, 9]) } : entry));
    expect(await inspect(tamperedFile)).toMatchObject({ ok: false, problems: [expect.stringContaining("checksum mismatch")] });
    const tamperedWorkspace = rebuild(list => list.map(entry => entry.name === "workspace.json" ? { ...entry, bytes: bytesOf(new TextDecoder().decode(entry.bytes).replace("Fall 2026", "Fall 2027")) } : entry));
    expect(await inspect(tamperedWorkspace)).toMatchObject({ ok: false, problems: [expect.stringContaining("workspace in the archive is damaged")] });
    const extra = rebuild(list => [...list, { name: "attachments/other/x.txt", bytes: bytesOf("x") }]);
    expect(await inspect(extra)).toMatchObject({ ok: false, problems: [expect.stringContaining("Unexpected file")] });
    const manifest = JSON.parse(new TextDecoder().decode(entries[0].bytes));
    manifest.attachments[1].assignmentId = "someone-else";
    const inconsistent = rebuild(list => list.map(entry => entry.name === "manifest.json" ? { ...entry, bytes: bytesOf(JSON.stringify(manifest)) } : entry));
    expect(await inspect(inconsistent)).toMatchObject({ ok: false, problems: [expect.stringContaining("does not match the workspace")] });
    manifest.version = 2;
    const newer = rebuild(list => list.map(entry => entry.name === "manifest.json" ? { ...entry, bytes: bytesOf(JSON.stringify(manifest)) } : entry));
    expect(await inspect(newer)).toMatchObject({ ok: false, problems: [expect.stringContaining("newer NORTHSTAR")] });
    expect(await inspect(bytesOf("plain text"))).toMatchObject({ ok: false });
  });
});

// Restore with an observable fake store: every effect is logged in order.
function fakeDeps(overrides: Partial<RestoreDeps> & { existing?: Map<string, string>; quota?: { quota: number; usage: number } | null; previous?: string[] } = {}) {
  const log: string[] = [];
  const stored = new Map<string, Uint8Array>();
  let journal: RestoreJournal | null = null;
  const deps: RestoreDeps = {
    estimate: async () => overrides.quota === undefined ? { quota: 10_000_000, usage: 0 } : overrides.quota,
    existingSha256: async id => overrides.existing?.get(id) ?? null,
    putFiles: async records => { log.push("put:" + records.map(record => record.id).join(",")); for (const record of records) stored.set(record.id, record.bytes); },
    writeJournal: next => { log.push("journal:" + next.phase); journal = next; return true; },
    clearJournal: () => { log.push("journal:clear"); journal = null; return true; },
    saveWorkspace: () => { log.push("save"); return { ok: true }; },
    previousArtifactIds: () => overrides.previous ?? ["old-file"],
    releaseBytes: async ids => { log.push("release:" + ids.join(",")); for (const id of ids) stored.delete(id); return { deleted: ids, kept: [], failed: [] }; },
    newId: () => "1", now: () => new Date("2026-12-01T12:00:00.000Z"),
    ...overrides,
  };
  return { deps, log, stored, journal: () => journal };
}

async function okInspection(): Promise<Extract<ArchiveInspection, { ok: true }>> {
  const inspection = await inspect((await makeArchive()).zip);
  if (!inspection.ok) throw new Error("inspection failed");
  return inspection;
}

describe("workspace archive: journaled restore across localStorage and IndexedDB", () => {
  it("writes the journal before any byte, adds only missing bytes in one batch, saves, then releases the replaced workspace's bytes", async () => {
    const fake = fakeDeps();
    expect(await restoreWorkspaceArchive(await okInspection(), fake.deps)).toEqual({ status: "restored", added: 1, reused: 0, released: 1, missing: 1 });
    expect(fake.log).toEqual(["journal:writing-files", "put:artifact-a", "journal:saving-workspace", "save", "release:old-file", "journal:clear"]);
    expect(fake.journal()).toBeNull();
    expect([...fake.stored.get("artifact-a")!]).toEqual([1, 2, 3, 4, 5]);
  });

  it("reuses identical bytes already stored and never releases a file the restored workspace uses", async () => {
    const inspection = await okInspection();
    const fake = fakeDeps({ existing: new Map([["artifact-a", inspection.files[0].row.sha256!]]), previous: ["artifact-a", "old-file"] });
    expect(await restoreWorkspaceArchive(inspection, fake.deps)).toMatchObject({ status: "restored", added: 0, reused: 1 });
    expect(fake.log).toEqual(["journal:writing-files", "journal:saving-workspace", "save", "release:old-file", "journal:clear"]);
  });

  it("refuses without writing anything: different bytes under the same id, too little space, journal not storable", async () => {
    const inspection = await okInspection();
    for (const [overrides, reason] of [
      [{ existing: new Map([["artifact-a", "different"]]) }, "identity-conflict"],
      [{ quota: { quota: 1000, usage: 900 } }, "insufficient-space"],
      [{ writeJournal: () => false }, "journal-unavailable"],
    ] as const) {
      const fake = fakeDeps(overrides as never);
      expect(await restoreWorkspaceArchive(inspection, fake.deps)).toMatchObject({ status: "refused", reason });
      expect(fake.log.filter(entry => entry.startsWith("put") || entry === "save" || entry.startsWith("release"))).toEqual([]);
    }
  });

  it("a storage-full failure while adding bytes leaves the workspace unchanged and removes only the added bytes", async () => {
    const fake = fakeDeps({ putFiles: async () => { throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); } });
    expect(await restoreWorkspaceArchive(await okInspection(), fake.deps)).toMatchObject({ status: "failed", reason: "files-not-stored", cleanedUp: true, detail: expect.stringContaining("Browser storage is full") });
    expect(fake.log).toEqual(["journal:writing-files", "release:artifact-a", "journal:clear"]);
  });

  it("a workspace save that is refused (e.g. needs the O-2 upgrade) removes the added bytes and changes nothing else", async () => {
    const fake = fakeDeps({ saveWorkspace: () => { fake.log.push("save:refused"); return { ok: false, reason: "needs upgrade" }; } });
    expect(await restoreWorkspaceArchive(await okInspection(), fake.deps)).toEqual({ status: "failed", reason: "workspace-not-saved", cleanedUp: true, detail: "needs upgrade" });
    expect(fake.log).toEqual(["journal:writing-files", "put:artifact-a", "journal:saving-workspace", "save:refused", "release:artifact-a", "journal:clear"]);
    expect(fake.stored.size).toBe(0);
  });

  it("an interruption is classified at the next start: completed when the workspace was saved, otherwise interrupted", async () => {
    const inspection = await okInspection();
    let captured: RestoreJournal | null = null;
    const fake = fakeDeps({ writeJournal: next => { captured = next; return true; }, saveWorkspace: () => { throw new Error("tab closed"); } });
    await expect(restoreWorkspaceArchive(inspection, fake.deps)).rejects.toThrow("tab closed");
    expect(captured).toMatchObject({ phase: "saving-workspace", addedIds: ["artifact-a"], previousIds: ["old-file"], expected: snapshotFingerprint(inspection.snapshot) });
    expect(classifyInterruptedRestore(captured, initialSnapshot())).toMatchObject({ state: "interrupted" });
    expect(classifyInterruptedRestore(captured, inspection.snapshot)).toMatchObject({ state: "completed" });
    expect(classifyInterruptedRestore(null, inspection.snapshot)).toEqual({ state: "none" });
  });
});
