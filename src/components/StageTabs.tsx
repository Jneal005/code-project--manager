import { STAGES, type Stage } from '../lib/types'
import { StageIcon } from './StageIcon'
import './stage-tabs.css'

export type StageTab = Stage | 'all'

/** Search-engine style tabs: All, then one per stage, each with its count. */
export function StageTabs({ value, counts, total, onChange }: { value: StageTab; counts: Record<Stage, number>; total: number; onChange: (t: StageTab) => void }) {
  return (
    <div className="stabs" role="tablist" aria-label="Filter by stage">
      <button type="button" role="tab" aria-selected={value === 'all'} className="stab" onClick={() => onChange('all')}>
        All <span className="stab-n">{total}</span>
      </button>
      {STAGES.map(s => (
        <button key={s.key} type="button" role="tab" aria-selected={value === s.key} className="stab" onClick={() => onChange(s.key)}>
          <StageIcon stage={s.key} size={17} /> {s.label} <span className="stab-n">{counts[s.key]}</span>
        </button>
      ))}
    </div>
  )
}
