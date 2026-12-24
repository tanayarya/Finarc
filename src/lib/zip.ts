/** A minimal ZIP writer (files stored as they are; PDFs and photos are already compressed). */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Gives every file its own path: "a.pdf", "a (2).pdf". Case is ignored, as on Mac and Windows. */
export function uniquePath(path: string, taken: Set<string>) {
  const slash = path.lastIndexOf("/");
  const dot = path.lastIndexOf(".");
  const cut = dot > slash + 1 ? dot : path.length;
  let candidate = path;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${path.slice(0, cut)} (${n})${path.slice(cut)}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

export function createZip(files: Array<{ path: string; data: Uint8Array; modified?: Date }>): Uint8Array {
  const encoder = new TextEncoder();
  const entries = files.map((f) => ({ ...f, name: encoder.encode(f.path), crc: crc32(f.data), offset: 0 }));
  const size = entries.reduce((sum, e) => sum + 30 + 46 + e.name.length * 2 + e.data.length, 22);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (v: number) => { view.setUint16(at, v, true); at += 2; };
  const u32 = (v: number) => { view.setUint32(at, v >>> 0, true); at += 4; };
  const bytes = (b: Uint8Array) => { out.set(b, at); at += b.length; };

  const common = (e: (typeof entries)[number]) => {
    const d = e.modified ?? new Date();
    u16(20); // version needed
    u16(0x0800); // names are UTF-8
    u16(0); // stored, not compressed
    u16((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1));
    u16((Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate());
    u32(e.crc);
    u32(e.data.length);
    u32(e.data.length);
    u16(e.name.length);
    u16(0); // no extra field
  };

  for (const e of entries) {
    e.offset = at;
    u32(0x04034b50);
    common(e);
    bytes(e.name);
    bytes(e.data);
  }
  const directory = at;
  for (const e of entries) {
    u32(0x02014b50);
    u16(20); // made by
    common(e);
    u16(0); // comment
    u16(0); // disk
    u16(0); // internal attributes
    u32(0); // external attributes
    u32(e.offset);
    bytes(e.name);
  }
  const directorySize = at - directory;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(entries.length);
  u16(entries.length);
  u32(directorySize);
  u32(directory);
  u16(0);
  return out;
}
