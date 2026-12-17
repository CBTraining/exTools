import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');

const manifestPath = path.join(distDir, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error('[exTools] dist/manifest.json not found. Run `npm run build` first.');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
if (String(manifest.name || '').length > 45) {
  console.error('[exTools] manifest.name exceeds Chrome Web Store 45-char limit.');
  process.exit(1);
}
if (String(manifest.description || '').length > 132) {
  console.error(
    `[exTools] manifest.description is ${String(manifest.description).length} chars (Chrome Web Store max is 132).`
  );
  process.exit(1);
}
const version = String(manifest.version || '1.0.0').replace(/[^0-9a-zA-Z._-]/g, '');
fs.mkdirSync(releaseDir, { recursive: true });

const zipName = `exTools-v${version}-chrome-web-store.zip`;
const zipPath = path.join(releaseDir, zipName);
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

// Package ONLY the contents of dist/ so manifest.json is at the root of the archive
const pyScript = `
import os, sys, zipfile
dist_dir, out_zip = sys.argv[1], sys.argv[2]
manifest_count = 0
with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, dirs, files in os.walk(dist_dir):
        dirs.sort()
        files.sort()
        for f in files:
            if f in ('.DS_Store', 'Thumbs.db') or f.endswith('.map'):
                continue
            full = os.path.join(root, f)
            arc = os.path.relpath(full, dist_dir).replace(os.sep, '/')
            if os.path.basename(arc) == 'manifest.json':
                manifest_count += 1
            zf.write(full, arc)
assert manifest_count == 1, f'Expected exactly 1 manifest.json in archive, found {manifest_count}'
`;

execFileSync('python3', ['-c', pyScript, distDir, zipPath], { stdio: 'inherit' });

const stat = fs.statSync(zipPath);
console.log(
  `[exTools] Store package ready -> release/${zipName} (${(stat.size / 1024).toFixed(1)} kb)`
);
