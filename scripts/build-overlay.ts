/**
 * Construit l'overlay Windows dans `overlay/dist/`.
 *
 *   npm run overlay:build      le code seul (à lancer ensuite avec Electron)
 *   npm run overlay:package    plus l'app Windows, prête à compresser, dans `overlay/release/`
 *
 * Avant : `npm install` à la racine puis dans `overlay/`.
 */
import react from '@vitejs/plugin-react'
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import { run as buildData } from './build-data.ts'

const root = resolve(fileURLToPath(import.meta.url), '../..')
const overlay = join(root, 'overlay')
const dist = join(overlay, 'dist')
const pkg = JSON.parse(readFileSync(join(overlay, 'package.json'), 'utf8')) as {
  name: string; productName: string; version: string; description: string; devDependencies: { electron: string }
}

buildData({ root, prod: true, quiet: true })
rmSync(dist, { recursive: true, force: true })

await build({
  configFile: false,
  root: join(overlay, 'ui'),
  base: './',
  publicDir: join(root, 'public'),
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react()],
  build: { outDir: join(dist, 'ui'), emptyOutDir: true, target: 'es2023', copyPublicDir: true },
})
// Copie des données pour consommateurs externes : l'overlay a déjà les siennes dans son code.
rmSync(join(dist, 'ui/data'), { recursive: true, force: true })

await build({
  configFile: false,
  root: overlay,
  publicDir: false,
  build: {
    ssr: join(overlay, 'main.ts'), outDir: dist, emptyOutDir: false, target: 'node24',
    rollupOptions: { external: ['electron'], output: { entryFileNames: 'main.js' } },
  },
})
copyFileSync(join(overlay, 'preload.cjs'), join(dist, 'preload.cjs'))
const { name, productName, version, description } = pkg
writeFileSync(join(dist, 'package.json'), JSON.stringify({ name, productName, version, description, type: 'module', main: 'main.js' }, null, 2))

if (process.argv.includes('--package')) {
  const entry = createRequire(join(overlay, 'package.json')).resolve('@electron/packager')
  const { packager } = (await import(pathToFileURL(entry).href)) as { packager: (o: object) => Promise<string[]> }
  const out = await packager({
    dir: dist, out: join(overlay, 'release'), overwrite: true, platform: 'win32', arch: 'x64', asar: true, prune: false,
    electronVersion: pkg.devDependencies.electron,
  })
  for (const dir of out) {
    // Une quarantaine de langues pour les menus de Chromium, inutiles ici.
    for (const file of readdirSync(join(dir, 'locales'))) if (!/^(fr|en-US)\.pak$/.test(file)) rmSync(join(dir, 'locales', file))
    copyFileSync(join(overlay, 'LISEZ-MOI.txt'), join(dir, 'LISEZ-MOI.txt'))
  }
  console.log(`App Windows : ${out.join(', ')}`)
}
