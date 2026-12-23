import { emptyDb, type Db } from '../src/lib/types'
import { deleteEffects } from '../src/lib/util'

const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, a, b); process.exit(1) } console.log('ok', m) }

const db = {
  ...emptyDb(),
  roadmap_items: [{ project_id: 'a' }, { project_id: 'a' }, { project_id: 'b' }],
  comments: [{ parent_type: 'project', parent_id: 'a' }, { parent_type: 'project', parent_id: 'b' }],
  todos: [{ project_id: 'a' }, { project_id: null }],
  ideas: [{ promoted_project_id: 'a' }],
} as unknown as Db

eq(deleteEffects(db, 'a'), { lost: ['2 roadmap steps', '1 comment'], kept: ['1 linked to-do will stay on your To-do page.', 'The idea it came from goes back to your idea inbox.'] }, 'counts only this project and says what stays')
eq(deleteEffects(db, 'c'), { lost: [], kept: [] }, 'an empty project has nothing to list')
