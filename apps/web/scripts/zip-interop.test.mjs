// NSX-029 (Phase 5.0.2): the workspace archive is a standard ZIP. An independent reader (Python's zipfile, present on
// CI runners and in Codespaces) verifies every CRC and reads back exactly the bytes NORTHSTAR wrote.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildZip } from "../src/domain/zip-store";

const bytesOf = text => new TextEncoder().encode(text);

describe("workspace archive ZIP interoperability", () => {
  it("Python zipfile verifies every CRC and reads the same names and bytes", () => {
    const dir = mkdtempSync(join(tmpdir(), "northstar-zip-"));
    const path = join(dir, "a.zip");
    const chunks = buildZip([{ name: "workspace.json", bytes: bytesOf("{\"a\":1}") }, { name: "attachments/id/é 😀.pdf", bytes: new Uint8Array([0, 1, 2, 255]) }]);
    writeFileSync(path, Buffer.concat(chunks.map(chunk => Buffer.from(chunk))));
    const out = execFileSync("python3", ["-I", "-c", "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({n:list(z.read(n)) for n in z.namelist()}))", path], { encoding: "utf8" });
    expect(JSON.parse(out)).toEqual({ "workspace.json": [...bytesOf("{\"a\":1}")], "attachments/id/é 😀.pdf": [0, 1, 2, 255] });
  });
});
