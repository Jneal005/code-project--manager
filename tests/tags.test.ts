import { addTags, allTags, hasTag, MAX_TAGS } from '../src/lib/tags'
import { emptyDb, type Project } from '../src/lib/types'
import { cardText } from '../src/lib/util'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }

eq(addTags(['Game'], ' game,  Bot , ,AI'), ['Game', 'Bot', 'AI'], 'commas split, blanks and repeats skipped')
eq(addTags([], 'dev   TOOLS', ['Dev tools']), ['Dev tools'], 'existing spelling reused')
eq(addTags([], 'a,b,c,d,e,f,g,h').length, MAX_TAGS, 'tag limit')
eq(allTags({ ...emptyDb(), projects: [{ tags: ['AI'] }, { tags: ['Game', 'AI'] }, {}] as Project[] }), ['AI', 'Game'], 'most used first, old rows are fine')
eq([cardText({ summary: '', description: 'long' } as Project), cardText({ summary: 's', description: 'long' } as Project), cardText({ description: 'd' } as Project)], ['long', 's', 'd'], 'cards prefer the summary')
eq([hasTag(['Dev tools'], 'dev TOOLS'), hasTag(['Game'], 'Games')], [true, false], 'tags match whatever the capitals')
