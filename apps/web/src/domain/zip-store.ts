/**
 * Minimal ZIP (PKWARE APPNOTE 6.3.x) writer and reader for the workspace archive (NSX-029, Phase 5.0.2).
 *
 * Only the STORE method (no compression) is written and accepted, with UTF-8 names (general-purpose flag bit 11) and a
 * CRC-32 per entry. No ZIP64: an archive is limited to 65,535 entries and 4 GiB, far above NORTHSTAR's 25 MB per-file
 * limit. A standard ZIP lets the student open the archive with the iPad Files app or any computer. Pure: no I/O.
 */
export interface ZipEntryInput {
  name: string;
  bytes: Uint8Array;
  modified?: Date;
}

export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
  crc32: number;
}

export class ZipFormatError extends Error {}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** A safe relative entry name: no absolute path, no "..", no backslash, no control characters. */
export function isSafeEntryName(name: string): boolean {
  return name.length > 0 && name.length <= 512 && !name.startsWith("/") && !name.includes("\\")
    && !name.split("/").some(part => part === ".." || part === "." || part === "")
    // eslint-disable-next-line no-control-regex
    && !/[\u0000-\u001f]/.test(name);
}

const MAX_ENTRIES = 65535;
const MAX_TOTAL = 0xffffffff;

/** Builds the archive as byte chunks (suitable for `new Blob(chunks)`). */
export function buildZip(entries: ZipEntryInput[]): Uint8Array[] {
  if (entries.length > MAX_ENTRIES) throw new ZipFormatError("Too many files for one archive.");
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  const names = new Set<string>();
  let offset = 0;
  for (const entry of entries) {
    if (!isSafeEntryName(entry.name) || names.has(entry.name)) throw new ZipFormatError("Invalid or duplicate archive entry name: " + entry.name);
    names.add(entry.name);
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.bytes);
    const { time, date } = dosDateTime(entry.modified ?? new Date());
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, time, true); local.setUint16(12, date, true); local.setUint32(14, crc, true);
    local.setUint32(18, entry.bytes.length, true); local.setUint32(22, entry.bytes.length, true);
    local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true); header.setUint16(4, 20, true); header.setUint16(6, 20, true); header.setUint16(8, 0x0800, true);
    header.setUint16(10, 0, true); header.setUint16(12, time, true); header.setUint16(14, date, true); header.setUint32(16, crc, true);
    header.setUint32(20, entry.bytes.length, true); header.setUint32(24, entry.bytes.length, true); header.setUint16(28, name.length, true);
    header.setUint16(30, 0, true); header.setUint16(32, 0, true); header.setUint16(34, 0, true); header.setUint16(36, 0, true);
    header.setUint32(38, 0, true); header.setUint32(42, offset, true);
    chunks.push(new Uint8Array(local.buffer), name, entry.bytes);
    central.push(new Uint8Array(header.buffer), name);
    offset += 30 + name.length + entry.bytes.length;
    if (offset > MAX_TOTAL) throw new ZipFormatError("The archive would exceed 4 GiB.");
  }
  const centralSize = central.reduce((total, chunk) => total + chunk.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
  end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
  return [...chunks, ...central, new Uint8Array(end.buffer)];
}

/** Reads and verifies every entry (structure, STORE method, sizes, CRC-32, names). Throws ZipFormatError on any problem. */
export function readZip(input: ArrayBuffer | Uint8Array): ZipEntry[] {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let endOffset = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 22 - 65535); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) { endOffset = index; break; }
  }
  if (endOffset < 0) throw new ZipFormatError("Not a ZIP archive (no end-of-archive record).");
  const count = view.getUint16(endOffset + 10, true);
  const centralSize = view.getUint32(endOffset + 12, true);
  const centralOffset = view.getUint32(endOffset + 16, true);
  if (centralOffset + centralSize > endOffset) throw new ZipFormatError("The archive's file directory is damaged.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const entries: ZipEntry[] = [];
  const names = new Set<string>();
  let cursor = centralOffset;
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > endOffset || view.getUint32(cursor, true) !== 0x02014b50) throw new ZipFormatError("The archive's file directory is damaged.");
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressed = view.getUint32(cursor + 20, true);
    const size = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    let name: string;
    try { name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength)); } catch { throw new ZipFormatError("An archive entry name is not valid UTF-8."); }
    if (method !== 0 || compressed !== size) throw new ZipFormatError("Unsupported compression in " + name + " (NORTHSTAR archives are stored uncompressed).");
    if (!isSafeEntryName(name) || names.has(name)) throw new ZipFormatError("Unsafe or duplicate entry name: " + name);
    names.add(name);
    if (localOffset + 30 > centralOffset || view.getUint32(localOffset, true) !== 0x04034b50) throw new ZipFormatError("A file header in the archive is damaged: " + name);
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    if (dataStart + size > centralOffset) throw new ZipFormatError("A file in the archive is cut off: " + name);
    const data = bytes.slice(dataStart, dataStart + size);
    if (crc32(data) !== crc) throw new ZipFormatError("A file in the archive is damaged (checksum mismatch): " + name);
    entries.push({ name, bytes: data, crc32: crc });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
