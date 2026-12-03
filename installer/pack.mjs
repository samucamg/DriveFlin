#!/usr/bin/env node
// Empacota o DriveFlin Auto-Installer em installer/dist/:
//   - driveflin-auto-installer-v<VERSION>.zip (método store, ZIP escrito à mão, sem dependências)
//   - MANIFESTO_SHA256.txt (formato do sha256sum: "<hash>  <arquivo>")
// Uso: node installer/pack.mjs

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(here, 'dist');
const FILES = ['driveflin-setup.mjs', 'install.ps1', 'install.sh', 'README.md'];

// Versão: lida do const VERSION em driveflin-setup.mjs (sem importar o script, que executa o instalador).
const setupSrc = fs.readFileSync(path.join(here, 'driveflin-setup.mjs'), 'utf8');
const m = setupSrc.match(/^const VERSION = '([^']+)';/m);
if (!m) throw new Error("const VERSION = '...' não encontrada em driveflin-setup.mjs");
const version = m[1];
const folder = `driveflin-auto-installer-v${version}`;
const zipName = `${folder}.zip`;

// ─── CRC32 (polinômio 0xEDB88320), próprio ───────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ─── Data/hora no formato DOS ───────────────────────────────────────────────
function dosDateTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

// ─── Montagem do ZIP (store) ────────────────────────────────────────────────
function buildZip(entries) {
  const now = dosDateTime(new Date());
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // assinatura do local header
    local.writeUInt16LE(20, 4); // versão necessária
    local.writeUInt16LE(0x0800, 6); // flag bit 11: nomes em UTF-8
    local.writeUInt16LE(0, 8); // método 0 = store
    local.writeUInt16LE(now.time, 10);
    local.writeUInt16LE(now.date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); // tamanho comprimido
    local.writeUInt32LE(data.length, 22); // tamanho original
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra
    chunks.push(local, nameBuf, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4); // versão que criou
    cd.writeUInt16LE(20, 6); // versão necessária
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(now.time, 12);
    cd.writeUInt16LE(now.date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30); // extra
    cd.writeUInt16LE(0, 32); // comentário
    cd.writeUInt16LE(0, 34); // disco
    cd.writeUInt16LE(0, 36); // atributos internos
    cd.writeUInt32LE(0, 38); // atributos externos
    cd.writeUInt32LE(offset, 42); // offset do local header
    central.push(cd, nameBuf);

    offset += local.length + nameBuf.length + data.length;
  }

  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, cdBuf, eocd]);
}

// ─── Execução ───────────────────────────────────────────────────────────────
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const entries = FILES.map((f) => {
  const full = path.join(here, f);
  if (!fs.existsSync(full)) throw new Error(`Arquivo ausente: ${full}`);
  return { name: `${folder}/${f}`, data: fs.readFileSync(full), rel: f };
});

const zip = buildZip(entries.map(({ name, data }) => ({ name, data })));
fs.mkdirSync(distDir, { recursive: true });
const zipPath = path.join(distDir, zipName);
fs.writeFileSync(zipPath, zip);

const zipHash = sha256(zip);
const lines = [
  `# DriveFlin Auto-Installer v${version} - SHA256 (formato sha256sum)`,
  ...entries.map((e) => `${sha256(e.data)}  ${folder}/${e.rel}`),
  `${zipHash}  ${zipName}`,
  '',
];
fs.writeFileSync(path.join(distDir, 'MANIFESTO_SHA256.txt'), lines.join('\n'), 'utf8');

console.log(`ZIP: ${zipPath}`);
console.log(`Tamanho: ${zip.length} bytes`);
console.log(`SHA256: ${zipHash}`);
console.log(`Manifesto: ${path.join(distDir, 'MANIFESTO_SHA256.txt')}`);
