import { DraftingCompass, FlaskConical, Globe, Hammer, Lightbulb, Rocket, type LucideIcon } from 'lucide-react'
import type { Stage } from '../lib/types'

const ICONS: Record<Stage, LucideIcon> = {
  idea: Lightbulb,         // a spark of an idea
  planning: DraftingCompass, // drawing up the blueprint
  building: Hammer,        // hammering it together
  testing: FlaskConical,   // experiments
  launch: Rocket,          // lift-off
  public: Globe,           // out in the world
}

export function StageIcon({ stage, size = 18 }: { stage: Stage; size?: number }) {
  const Icon = ICONS[stage]
  return <Icon size={size} strokeWidth={2} aria-hidden="true" />
}
