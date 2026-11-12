import { readdir, readFile, stat, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const archivePath = path.join(root, `LatentK-Notebook-${manifest.version}.zip`);
const tempPath = `${archivePath}.tmp-${process.pid}`;
const entries = [
  'LatentK Notebook', 'snippets', 'examples', 'showcase', 'src/showcase.css',
  'showcase.html', 'README.md', 'ADAPTATION.md', 'VALIDATION.md',
  'previews/fixes-reading.png', 'previews/fixes-footnote.png', 'previews/fixes-editing.png',
  'previews/edit-corner-fixed.png', 'previews/edit-measurements.json',
  'previews/notice-contrast.json', 'previews/ui-contrast.json', 'previews/filename-warning-fixed.png',
];

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosDateTime(date) {
  const y = Math.max(1980, date.getUTCFullYear());
  const dosDate = ((y - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const dosTime = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  return { dosDate, dosTime };
}
async function collect(rel) {
  const full = path.join(root, rel);
  const info = await stat(full);
  if (!info.isDirectory()) return [{ name: rel.split(path.sep).join('/'), full, mtime: info.mtime }];
  const found = [];
  for (const item of (await readdir(full, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const child = path.join(rel, item.name);
    if (item.isDirectory()) found.push(...await collect(child));
    else if (item.isFile()) found.push(...await collect(child));
  }
  return found;
}

const files = [];
for (const entry of entries) files.push(...await collect(entry));

const localParts = [];
const centralParts = [];
let offset = 0;
const records = [];

for (const file of files) {
  if (file.name.startsWith('../') || path.isAbsolute(file.name)) throw new Error(`Unexpected archive path: ${file.name}`);
  const raw = await readFile(file.full);
  const compressed = deflateRawSync(raw, { level: 9 });
  const useDeflate = compressed.length < raw.length;
  const payload = useDeflate ? compressed : raw;
  const method = useDeflate ? 8 : 0;
  const sum = crc32(raw);
  const nameBuf = Buffer.from(file.name, 'utf8');
  const { dosDate, dosTime } = dosDateTime(file.mtime);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(dosTime, 10);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(sum, 14);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt16LE(dosTime, 12);
  central.writeUInt16LE(dosDate, 14);
  central.writeUInt32LE(sum, 16);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(offset, 42);

  localParts.push(local, nameBuf, payload);
  centralParts.push(central, nameBuf);
  records.push({ name: file.name, full: file.full, offset, nameLen: nameBuf.length, method, compLen: payload.length });
  offset += local.length + nameBuf.length + payload.length;
}

const centralBuf = Buffer.concat(centralParts);
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(records.length, 8);
eocd.writeUInt16LE(records.length, 10);
eocd.writeUInt32LE(centralBuf.length, 12);
eocd.writeUInt32LE(offset, 16);

await writeFile(tempPath, Buffer.concat([...localParts, centralBuf, eocd]));

// Read back from disk and verify every entry's SHA-256 against the source bytes.
const archive = await readFile(tempPath);
for (const rec of records) {
  const dataStart = rec.offset + 30 + rec.nameLen;
  const slice = archive.subarray(dataStart, dataStart + rec.compLen);
  const extracted = rec.method === 8 ? inflateRawSync(slice) : slice;
  const source = await readFile(rec.full);
  const sha = buf => createHash('sha256').update(buf).digest('hex');
  if (sha(extracted) !== sha(source)) throw new Error(`ZIP content mismatch: ${rec.name}`);
}

await rename(tempPath, archivePath);
console.log(`ZIP verified: ${records.length} files match source bytes (${(archive.length / 1024 / 1024).toFixed(2)} MiB).`);
