import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { version } from './package.json';
import { sizes } from './tools/css-sizes';

/**
 * What Settings says this binder is. The build number is how many commits there are, so it goes up with every release by
 * itself (the deploy workflow fetches the whole history for this). Without git it is left out.
 */
function buildInfo() {
  const git = (args: string) =>
    execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  try {
    if (git('rev-parse --is-shallow-repository') === 'true') throw new Error('not the whole history');
    return { version, build: git('rev-list --count HEAD') };
  } catch {
    return { version, build: '' };
  }
}

export default defineConfig({
  // Relative URLs: the build works from any folder (GitHub Pages project sites included).
  base: './',
  define: { __BUILD__: JSON.stringify(buildInfo()) },
  css: { postcss: { plugins: [sizes()] } },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      // Same name as before, so binders already installed to a home screen keep finding it.
      manifestFilename: 'manifest.json',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2}', 'icons/**/*.{svg,png}', 'assets/{leather,bust,ceiling}-*.webp'],
        // The stage spells are cast on is kept the first time Combat asks for it (src/sw.ts): the old design never does.
        globIgnores: ['**/cast-stage-*'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        name: "Hero's Codex — D&D 5e",
        short_name: 'Codex',
        description: 'Your D&D 5th Edition heroes, their sheets, spells and battles, in one book.',
        start_url: './index.html',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#14100b',
        theme_color: '#14100b',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // The DM's monsters are fetched on their own, the first time they are opened.
            { name: 'game-data', test: /[/]src[/]data[/](?!monsters)/ },
            // Everything that loads a part on demand needs this helper: left alone, it ends up inside one of those parts.
            { name: 'vendor', test: /vite[/]preload-helper/, priority: 2 },
            {
              name: 'cast-stage',
              test: /node_modules[/]pixi\.js[/]|[/]board[/]cast[/](stage|shaders)\.ts|[/]portrait[/]water\.ts/,
            },
            { name: 'vendor', test: /node_modules[/](react|react-dom|scheduler|mobx|mobx-react-lite)[/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
