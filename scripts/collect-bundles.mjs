#!/usr/bin/env node
// Copia los instaladores generados a ./instaladores con un nombre que dice la version y la plataforma:
//   vaultix_0.1.0_amd64_linux.AppImage / ..._arm64_macOS.dmg / ..._arm64_macOS.app.tar.gz / ..._x64_Windows.exe
// y, si el build esta firmado para el updater, cada .sig
//
// Uso: node scripts/collect-bundles.mjs linux|mac|win

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const platform = process.argv[2]
if (!['linux', 'mac', 'win'].includes(platform)) {
  console.error('Uso: node scripts/collect-bundles.mjs linux|mac|win')
  process.exit(1)
}
const suffix = platform === 'mac' ? 'macOS' : platform === 'win' ? 'Windows' : 'linux'
const arch = platform === 'mac' ? 'arm64' : platform === 'win' ? 'x64' : 'amd64'
// En macOS el futuro updater no usara el .dmg sino el .app.tar.gz (y su .sig)
const targets =
  platform === 'mac'
    ? [
        ['dmg', '.dmg'],
        ['macos', '.app.tar.gz'],
      ]
    : platform === 'win'
      ? [
          ['nsis', '.exe'],
          ['msi', '.msi'],
        ]
      : [['appimage', '.AppImage']]
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundleDir = path.join(root, 'target', 'release', 'bundle')
const outDir = path.join(root, 'instaladores')
const version = JSON.parse(
  fs.readFileSync(path.join(root, 'apps', 'desktop', 'src-tauri', 'tauri.conf.json'), 'utf8'),
).version
fs.mkdirSync(outDir, { recursive: true })

const found = []
for (const [sub, ext] of targets) {
  const dir = path.join(bundleDir, sub)
  if (!fs.existsSync(dir)) continue
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(ext))) {
    const name = `vaultix_${version}_${arch}_${suffix}${ext}`
    fs.copyFileSync(path.join(dir, f), path.join(outDir, name))
    found.push(name)
    const sig = path.join(dir, f + '.sig')
    if (fs.existsSync(sig)) {
      fs.copyFileSync(sig, path.join(outDir, name + '.sig'))
      found.push(name + '.sig')
    }
  }
}
if (!found.length) {
  console.error(`No hay instaladores en ${bundleDir}`)
  process.exit(1)
}
found.forEach((f) => console.log(`✓ instaladores/${f}`))