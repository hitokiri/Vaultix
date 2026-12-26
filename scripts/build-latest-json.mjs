#!/usr/bin/env node
// Genera latest.json para el updater de Tauri a partir de los instaladores y sus .sig en ./instaladores.
// El updater espera: version, platforms[OS-ARCH] con signature (el contenido del .sig) + url.
// Uso: node scripts/build-latest-json.mjs [tag]

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'hitokiri/Vaultix'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'instaladores')
const tag = process.argv[2] || process.env.GITHUB_REF_NAME || ''

// Solo los artefactos que descarga el updater; el .dmg y el .msi son instalación manual
const artifactByPlatform = [
  ['.AppImage', 'linux-x86_64'],
  ['.app.tar.gz', 'darwin-aarch64'],
  ['.exe', 'windows-x86_64'],
]

if (!/^v\d/.test(tag)) {
  console.error(`Etiqueta invalida "${tag}": se espera algo como v0.2.0`)
  process.exit(1)
}

const files = fs.readdirSync(outDir).filter((f) => f.endsWith('.sig'))
const platforms = {}
for (const sigFile of files) {
  const installer = sigFile.replace(/\.sig$/, '')
  const match = artifactByPlatform.find(([ext]) => installer.endsWith(ext))
  if (!match) continue
  platforms[match[1]] = {
    signature: fs.readFileSync(path.join(outDir, sigFile), 'utf8').trim(),
    url: `https://github.com/${REPO}/releases/download/${tag}/${installer}`,
  }
}

const missing = artifactByPlatform.map(([, platform]) => platform).filter((platform) => !platforms[platform])
if (missing.length) console.warn(`! Sin firma para: ${missing.join(', ')} (esas instalaciones no se actualizaran)`)
if (!Object.keys(platforms).length) {
  console.error('No hay ningun .sig en instaladores/: falta TAURI_SIGNING_PRIVATE_KEY en el build?')
  process.exit(1)
}

const manifest = {
  version: tag.replace(/^v/, ''),
  notes: '',
  pub_date: new Date().toISOString(),
  platforms,
}

fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(manifest, null, 2))
console.log(`✓ instaladores/latest.json (${Object.keys(platforms).length} plataformas)`)