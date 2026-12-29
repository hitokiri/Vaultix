#!/usr/bin/env node
// Verifica que los badges y el selector de idioma de README.md (inglés, el
// por defecto) y README.es.md (español) se mantengan sincronizados
// (checklist manual del item §12 de docs/PLAN-FASE-1.md).
// Comprueba: mismo conjunto de badges en ambos idiomas, selector bien enlazado
// (el badge del idioma actual queda sin enlace) y, si aparece un badge de
// versión o release, que coincida con la versión de apps/desktop/src-tauri/Cargo.toml.
// Uso: node scripts/check-readme-badges.mjs

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const BADGE_RE = /img\.shields\.io\/badge\/[^")\s]+/g

function read(file) {
  return { file, text: fs.readFileSync(path.join(root, file), 'utf8') }
}

function badges(text) {
  return [...new Set(text.match(BADGE_RE) ?? [])]
}

const es = read('README.es.md')
const en = read('README.md')
const problems = []

const esBadges = badges(es.text)
const enBadges = badges(en.text)
const enSet = new Set(enBadges)
const esSet = new Set(esBadges)
for (const badge of esBadges) {
  if (!enSet.has(badge)) problems.push(`README.md no tiene el badge ${badge}`)
}
for (const badge of enBadges) {
  if (!esSet.has(badge)) problems.push(`README.es.md no tiene el badge ${badge}`)
}

// Selector: cada README enlaza el badge del otro idioma en su propia línea y
// deja el badge del idioma actual sin enlace.
const selectors = [
  { doc: es, other: 'README.md', current: 'ESPA%C3%91OL', linked: 'ENGLISH' },
  { doc: en, other: 'README.es.md', current: 'ENGLISH', linked: 'ESPA%C3%91OL' },
]
for (const { doc, other, current, linked } of selectors) {
  const lines = doc.text.split('\n')
  const currentLine = lines.find((line) => line.includes(`badge/${current}-`))
  const linkedLine = lines.find((line) => line.includes(`badge/${linked}-`))
  if (!currentLine) problems.push(`${doc.file} no tiene el badge del idioma actual (${current})`)
  if (currentLine && currentLine.includes('<a href')) {
    problems.push(`${doc.file} deja el badge del idioma actual enlazado (${current})`)
  }
  if (!linkedLine) problems.push(`${doc.file} no tiene el badge del otro idioma (${linked})`)
  if (linkedLine && !linkedLine.includes(`<a href="${other}"`)) {
    problems.push(`${doc.file} no enlaza el badge ${linked} hacia ${other}`)
  }
}

// Badge de versión o release (si existe): debe coincidir con Cargo.toml.
const cargo = fs.readFileSync(path.join(root, 'apps/desktop/src-tauri/Cargo.toml'), 'utf8')
const version = /version\s*=\s*"([^"]+)"/.exec(cargo)?.[1]
if (!version) problems.push('apps/desktop/src-tauri/Cargo.toml no declara version')
for (const doc of [es, en]) {
  for (const badge of badges(doc.text)) {
    const match = /img\.shields\.io\/badge\/(?:version|release)-([^?\s")]+)-/.exec(badge)
    if (match && version && match[1] !== version) {
      problems.push(`${doc.file} muestra la versión ${match[1]} en un badge y Cargo.toml dice ${version}`)
    }
  }
}

if (problems.length > 0) {
  console.error('Badges o selector desincronizados:')
  for (const problem of problems) console.error(`- ${problem}`)
  process.exit(1)
}

console.log(`READMEs sincronizados (${esBadges.length} badges y selector EN/ES OK).`)