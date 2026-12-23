import type { Db } from './types'

export const MAX_TAGS = 6
const MAX_TAG_CHARS = 24

/** True once migration 0009 has run (rows carry the tags and summary columns). */
export const hasTags = (db: Db) => db.projects.some(p => 'tags' in p)

/** Every tag in use, most used first. */
export function allTags(db: Db) {
  const n = new Map<string, number>()
  for (const p of db.projects) for (const t of p.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t)
}

export const hasTag = (list: string[], t: string) => list.some(x => x.toLowerCase() === t.toLowerCase())

/** Adds what was typed ("game, AI") to a list. Skips repeats, and reuses the spelling of a tag that already exists. */
export function addTags(list: string[], typed: string, known: string[] = []) {
  const out = [...list]
  for (const raw of typed.split(',')) {
    const t = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_CHARS).trim()
    if (!t || out.length >= MAX_TAGS || hasTag(out, t)) continue
    out.push(known.find(k => k.toLowerCase() === t.toLowerCase()) ?? t)
  }
  return out
}
