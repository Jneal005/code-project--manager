import { STAGES, type Stage } from '../lib/types'
import { StageIcon } from './StageIcon'

/** Cards show icons only (name in the tooltip); the project page shows icon + name. */
export function Pipeline({ stage, big, onSet }: { stage: Stage; big?: boolean; onSet: (s: Stage) => void }) {
  const cur = STAGES.findIndex(s => s.key === stage)
  return (
    <div className={'pipe' + (big ? ' big' : '')} role="group" aria-label={`Stage: ${STAGES[cur]?.label}`}>
      {STAGES.map((s, i) => (
        <button key={s.key} type="button" title={s.label} aria-label={`Set stage to ${s.label}`} aria-pressed={i === cur}
          className={'seg ' + (i < cur ? 'done' : i === cur ? 'cur' : '')}
          onClick={e => { e.stopPropagation(); if (s.key !== stage) onSet(s.key) }}>
          <StageIcon stage={s.key} size={big ? 18 : 18} />
          {big && <span>{s.label}</span>}
        </button>
      ))}
    </div>
  )
}
