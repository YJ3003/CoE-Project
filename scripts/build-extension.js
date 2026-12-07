import { build } from 'vite';
import { resolve } from 'path';
import fs from 'fs';

async function buildExtension() {
  console.log('[Privacy Shield] Bundling background service worker...');
  // 1. Build background service worker
  await build({
    configFile: false,
    build: {
      emptyOutDir: false,
      outDir: 'dist',
      lib: {
        entry: resolve('src/background/index.ts'),
        name: 'background',
        formats: ['es'],
        fileName: () => 'background.js',
      },
    },
  });

  console.log('[Privacy Shield] Bundling content script...');
  // 2. Build content script as self-contained IIFE (no imports)
  await build({
    configFile: false,
    build: {
      emptyOutDir: false,
      outDir: 'dist',
      lib: {
        entry: resolve('src/content/index.ts'),
        name: 'content',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
    },
  });

  // 3. Ensure manifest.json and icons are in dist
  const manifestSrc = resolve('public/manifest.json');
  const manifestDest = resolve('dist/manifest.json');
  if (fs.existsSync(manifestSrc)) {
    fs.copyFileSync(manifestSrc, manifestDest);
    console.log('[Privacy Shield] Copied manifest.json to dist/');
  }

  const iconsSrcDir = resolve('public/icons');
  const iconsDestDir = resolve('dist/icons');
  if (fs.existsSync(iconsSrcDir)) {
    fs.mkdirSync(iconsDestDir, { recursive: true });
    for (const file of fs.readdirSync(iconsSrcDir)) {
      fs.copyFileSync(resolve(iconsSrcDir, file), resolve(iconsDestDir, file));
    }
    console.log('[Privacy Shield] Copied icons to dist/icons/');
  }

  console.log('[Privacy Shield] Extension build completed successfully in ./dist/');
}

buildExtension().catch((err) => {
  console.error('[Privacy Shield] Build failed:', err);
  process.exit(1);
});
