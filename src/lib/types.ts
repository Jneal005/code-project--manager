export const STAGES = [
  { key: 'idea', label: 'Idea', short: 'Idea' },
  { key: 'planning', label: 'Planning', short: 'Plan' },
  { key: 'building', label: 'Building', short: 'Build' },
  { key: 'testing', label: 'Testing', short: 'Test' },
  { key: 'launch', label: 'Launch', short: 'Launch' },
  { key: 'public', label: 'Public', short: 'Public' },
] as const

export type Stage = (typeof STAGES)[number]['key']

/** Priority lanes. Each lane also has a playlist with the same name. */
export const LANES = [
  { key: 'now', label: 'Now' },
  { key: 'next', label: 'Next' },
  { key: 'later', label: 'Later' },
  { key: 'parked', label: 'Parked' },
  { key: 'dropped', label: 'Dropped' },
] as const
export type Lane = (typeof LANES)[number]['key']

export const ROLES = [
  { key: 'main', label: 'Main' },
  { key: 'side', label: 'Side' },
  { key: 'background', label: 'Background' },
] as const
export type Role = (typeof ROLES)[number]['key']

export interface Project {
  id: string; user_id: string; name: string; description: string; stage: Stage
  where_left_off: string; liked: boolean; archived: boolean; created_at: string; updated_at: string
  // Added in migration 0003. Missing (undefined) until that migration has run.
  lane?: Lane | null; lane_position?: number | null; lane_suggested?: boolean; focus_role?: Role | null
  key_features?: string; status_note?: string; notes?: string
  // Added in migration 0009. `summary` is the short text for cards; `description` stays complete.
  tags?: string[]; summary?: string
  // Added in migration 0012.
  github_repo?: string | null; github_since?: string | null; github_pushed_at?: string | null; github_synced_at?: string | null
}
export interface Playlist { id: string; name: string; description: string; created_at: string }
export interface PlaylistProject { playlist_id: string; project_id: string; position: number }
export interface Idea { id: string; text: string; promoted_project_id: string | null; created_at: string }
export interface Comment { id: string; parent_type: 'project' | 'problem'; parent_id: string; body: string; created_at: string }
export interface Update { id: string; project_id: string; date: string; version: string; title: string; body: string; created_at: string }
export interface RoadmapItem { id: string; project_id: string; title: string; status: 'todo' | 'doing' | 'done'; is_milestone: boolean; priority: number; position: number; due_date: string | null }
export type Severity = 'low' | 'medium' | 'high' | 'critical'
export interface Problem { id: string; project_id: string; title: string; severity: Severity; status: 'open' | 'investigating' | 'solved'; solution: string; created_at: string; solved_at: string | null }
export interface Reminder { id: string; project_id: string | null; remind_at: string; note: string; done: boolean }

/** Time set aside for a project. starts_at/ends_at are the timer: it runs whenever now is between them. */
export interface FocusBlock { id: string; project_id: string; task: string; starts_at: string; ends_at: string; status: 'planned' | 'done' | 'skipped'
  /** Minutes before the start for an early alert; null for none. Missing until migration 0008 has run. */
  alert_minutes?: number | null }

/** A quick task, on its own or linked to a project. Never counts toward progress; roadmap steps do that. */
export interface Todo { id: string; project_id: string | null; title: string; due_date: string | null; done_at: string | null; created_at: string }

/** A reusable tag, offered on every project. A project stores its own tags by name, in Project.tags. */
export interface Tag { id: string; name: string; created_at: string }

/** A pull request or issue the GitHub sync brought in, and the row it became. */
export interface GitHubItem { project_id: string; repo_id: number; kind: 'pr' | 'issue'; number: number; url: string; state: 'open' | 'closed'; update_id: string | null; problem_id: string | null }

export interface Db {
  projects: Project[]; playlists: Playlist[]; playlist_projects: PlaylistProject[]; ideas: Idea[]
  comments: Comment[]; updates: Update[]; roadmap_items: RoadmapItem[]; problems: Problem[]; reminders: Reminder[]
  focus_blocks: FocusBlock[]; todos: Todo[]; tags: Tag[]; github_items: GitHubItem[]
}
export type Table = keyof Db
export const TABLES: Table[] = ['projects', 'playlists', 'playlist_projects', 'ideas', 'comments', 'updates', 'roadmap_items', 'problems', 'reminders', 'focus_blocks', 'todos', 'tags', 'github_items']
/** Tables from newer migrations. Until J runs them, the app works without these. */
export const OPTIONAL_TABLES: Table[] = ['focus_blocks', 'todos', 'tags', 'github_items']
export const emptyDb = (): Db => ({ projects: [], playlists: [], playlist_projects: [], ideas: [], comments: [], updates: [], roadmap_items: [], problems: [], reminders: [], focus_blocks: [], todos: [], tags: [], github_items: [] })
