import type { Db, Project } from '../lib/types'
import { health, HEALTH_LABEL } from '../lib/health'
import './health.css'

/** Shows nothing when the data can't back a label. The project page says why. */
export function HealthTag({ db, p }: { db: Db; p: Project }) {
  const h = health(db, p)
  return h.health && <span className={'tag health ' + h.health} title={h.why}>{HEALTH_LABEL[h.health]}</span>
}
