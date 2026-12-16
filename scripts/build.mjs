import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const isWatch = process.argv.includes('--watch');

function copyStaticAssets() {
  fs.mkdirSync(distDir, { recursive: true });
  fs.mkdirSync(path.join(distDir, 'icons'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'fonts'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'offscreen'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'popup'), { recursive: true });

  fs.copyFileSync(
    path.join(rootDir, 'manifest.json'),
    path.join(distDir, 'manifest.json')
  );

  // Copy local Quicksand variable font for popup
  const quicksandSrc = path.join(
    rootDir,
    'node_modules/@fontsource-variable/quicksand/files/quicksand-latin-wght-normal.woff2'
  );
  if (fs.existsSync(quicksandSrc)) {
    fs.copyFileSync(
      quicksandSrc,
      path.join(distDir, 'fonts', 'quicksand-latin.woff2')
    );
  }

  // Copy icons
  const iconsDir = path.join(rootDir, 'icons');
  if (fs.existsSync(iconsDir)) {
    for (const file of fs.readdirSync(iconsDir)) {
      if (file.endsWith('.png') || file.endsWith('.svg')) {
        fs.copyFileSync(
          path.join(iconsDir, file),
          path.join(distDir, 'icons', file)
        );
      }
    }
  }

  // Copy HTML & CSS for offscreen and popup
  const staticPairs = [
    ['src/offscreen/offscreen.html', 'offscreen/offscreen.html'],
    ['src/popup/popup.html', 'popup/popup.html'],
    ['src/popup/popup.css', 'popup/popup.css'],
  ];

  for (const [src, dest] of staticPairs) {
    const srcPath = path.join(rootDir, src);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, path.join(distDir, dest));
    }
  }
}

const commonOptions = {
  bundle: true,
  sourcemap: false,
  target: ['chrome120'],
  logLevel: 'info',
  loader: {
    '.woff2': 'binary',
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
};

const configs = [
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, 'src/background/index.ts')],
    outfile: path.join(distDir, 'background.js'),
    format: 'esm',
  },
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, 'src/content/index.ts')],
    outfile: path.join(distDir, 'content.js'),
    format: 'iife',
  },
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, 'src/offscreen/index.ts')],
    outfile: path.join(distDir, 'offscreen/offscreen.js'),
    format: 'esm',
  },
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, 'src/offscreen/quantize-worker.ts')],
    outfile: path.join(distDir, 'offscreen/quantize-worker.js'),
    format: 'esm',
  },
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, 'src/popup/index.ts')],
    outfile: path.join(distDir, 'popup/popup.js'),
    format: 'esm',
  },
];

async function run() {
  copyStaticAssets();

  if (isWatch) {
    const contexts = await Promise.all(configs.map((cfg) => esbuild.context(cfg)));
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log('[exTools] Watching for changes...');
  } else {
    await Promise.all(configs.map((cfg) => esbuild.build(cfg)));
    console.log('[exTools] Build completed -> dist/');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
