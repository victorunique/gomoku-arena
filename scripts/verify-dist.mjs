import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST_DIR = join(process.cwd(), 'dist');
const MAX_GZIP_BYTES = 500 * 1024;
const EXTERNAL_URL_RE = /https?:\/\/(?!www\.w3\.org\/2000\/svg)/g;

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...walk(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

const files = walk(DIST_DIR);
let totalGzip = 0;
let totalRaw = 0;

for (const file of files) {
  const buf = readFileSync(file);
  const gz = gzipSync(buf);
  totalRaw += buf.length;
  totalGzip += gz.length;

  if (file.endsWith('.html') || file.endsWith('.js') || file.endsWith('.css')) {
    const text = buf.toString('utf8');
    const matches = text.match(EXTERNAL_URL_RE);
    if (matches && matches.length > 0) {
      console.error(`External URL found in ${file}: ${matches.join(', ')}`);
      process.exit(1);
    }
  }
}

console.log(`dist/ files: ${String(files.length)}, raw: ${(totalRaw / 1024).toFixed(1)} KiB, gzip: ${(totalGzip / 1024).toFixed(1)} KiB (limit: 500.0 KiB)`);

if (totalGzip > MAX_GZIP_BYTES) {
  console.error(`Gzipped bundle exceeds 500 KiB limit: ${String(totalGzip)} bytes`);
  process.exit(1);
}
