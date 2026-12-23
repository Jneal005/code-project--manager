import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { emptyDb, OPTIONAL_TABLES, TABLES, type Db, type Table } from './types'

/** Loads every table for the signed-in user and reloads a table after each change. */
export function useDb(userId: string | null) {
  const [db, setDb] = useState<Db>(emptyDb)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState<Table[]>([])

  const load = useCallback(async (t: Table) => {
    const { data, error } = await supabase!.from(t).select('*')
    // PGRST205 / 42P01: the table doesn't exist yet.
    const absent = OPTIONAL_TABLES.includes(t) && (error?.code === 'PGRST205' || error?.code === '42P01')
    if (error && !absent) throw error
    setMissing(m => absent === m.includes(t) ? m : absent ? [...m, t] : m.filter(x => x !== t))
    setDb(d => ({ ...d, [t]: data ?? [] }))
  }, [])

  useEffect(() => {
    if (!userId || !supabase) return
    let live = true
    setLoaded(false)
    Promise.all(TABLES.map(load))
      .then(() => live && setLoaded(true))
      .catch(e => live && setError(e.message || 'Could not load your data.'))
    return () => { live = false }
  }, [userId, load])

  const reload = useCallback((tables: Table[]) => Promise.all(tables.map(load)).then(() => {}, () => {}), [load])

  /** Run a write, then refresh the tables it touched. Returns true on success. */
  const write = useCallback(async (tables: Table[], fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await fn()
    if (error) { setError(error.message); return false }
    setError('')
    await reload(tables)
    return true
  }, [reload])

  return { db, loaded, missing, error, setError, write, reload }
}
