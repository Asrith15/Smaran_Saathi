import { readdirSync, readFileSync } from 'node:fs'
import { interfaceKeys } from '../server/ui-messages.ts'

const root = new URL('../src/', import.meta.url)
const known = new Set<string>(interfaceKeys)
const candidates = new Map<string, Set<string>>()

for (const entry of readdirSync(root).filter(file => file.endsWith('.tsx')).sort()) {
  const source = readFileSync(new URL(entry, root), 'utf8')
  const patterns = [
    />\s*([^{}<>\n]+?)\s*</g,
    /\b(?:title|description|placeholder|alt|aria-label)="([^"\n]+)"/g,
    /\b(?:t|tr)\(['"]([^'"\n]+)['"]\)/g,
  ]
  for (const pattern of patterns) {
    for (const [, value] of source.matchAll(pattern)) {
      const copy = value.trim()
      if (!/^[A-Z][a-z]/.test(copy) || /[={};]/.test(copy) || known.has(copy)) continue
      const files = candidates.get(copy) ?? new Set<string>()
      files.add(entry)
      candidates.set(copy, files)
    }
  }
}

console.log(`${known.size} shared keys. ${candidates.size} English string candidates require review.`)
for (const [copy, files] of [...candidates].sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`${[...files].join(', ')}: ${copy}`)
}
