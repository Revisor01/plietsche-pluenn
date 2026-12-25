// Holt das gepinnte, per Prüfsumme geprüfte PocketBase-Binary (wie pocketbase/Dockerfile); eigenes Binary über PB_BINARY.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PB_VERSION = '0.43.3';

const SHA256 = {
  darwin_arm64: 'e8adbd86a6cbd5893dab691979d7dd1884746b25a12666c90703f9fc3398271d',
  darwin_amd64: 'e18ed6c8e8335feb5a0808fb0624e3e31cf7f11300832247f68247dd4c3ee9c8',
  linux_amd64: '9e34bd66faa6fbb972d17964f980a47947c1f1e8175edaecc9ad02845f07f607',
  linux_arm64: '003b7f6a7046bd6643df71cb9f467e452b64c0a57294ba84f71966e409a7e366',
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CACHE_DIR = path.join(ROOT, 'node_modules', '.cache', 'pocketbase', PB_VERSION);

function platformKey() {
  const os = { darwin: 'darwin', linux: 'linux' }[process.platform];
  const arch = { arm64: 'arm64', x64: 'amd64' }[process.arch];
  const key = os && arch ? `${os}_${arch}` : null;
  if (!key || !SHA256[key]) {
    throw new Error(
      `Kein gepinntes PocketBase-Binary für ${process.platform}/${process.arch}. ` +
        'PB_BINARY auf ein passendes Binary setzen.'
    );
  }
  return key;
}

export async function ensurePocketBase() {
  if (process.env.PB_BINARY) return process.env.PB_BINARY;

  const key = platformKey();
  const dir = path.join(CACHE_DIR, key);
  const bin = path.join(dir, 'pocketbase');
  if (fs.existsSync(bin)) return bin;

  const name = `pocketbase_${PB_VERSION}_${key}.zip`;
  const url = `https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${PB_VERSION}/${name}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download von ${url} fehlgeschlagen: HTTP ${res.status}`);
  const zip = Buffer.from(await res.arrayBuffer());

  const ist = createHash('sha256').update(zip).digest('hex');
  if (ist !== SHA256[key]) {
    throw new Error(`Prüfsumme von ${name} stimmt nicht: ${ist}, erwartet ${SHA256[key]}`);
  }

  fs.mkdirSync(dir, { recursive: true });
  const zipPath = path.join(dir, name);
  fs.writeFileSync(zipPath, zip);
  execFileSync('unzip', ['-o', '-q', zipPath, 'pocketbase', '-d', dir]);
  fs.rmSync(zipPath);
  fs.chmodSync(bin, 0o755);
  return bin;
}
