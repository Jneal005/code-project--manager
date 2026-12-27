import { supabase } from './supabase'

/**
 * iphone: an iPhone or iPad outside the Home Screen app, the only place Apple allows website notifications.
 * unsupported: this browser can't do push. setup: migration 0006 hasn't run.
 * preparing: the server is still making its key (a few seconds, once).
 */
export type PushState = 'iphone' | 'unsupported' | 'setup' | 'preparing' | 'blocked' | 'off' | 'on'

/** iPads say they are Macs, but a Mac has no touch screen. */
export const isIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
/** Opened from the Home Screen icon. */
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function call<T>(fn: string, args: object = {}): Promise<T> {
  const { data, error } = await supabase!.rpc(fn, args)
  if (error) throw error
  return data as T
}

const current = async () => (await navigator.serviceWorker.getRegistration('/sw.js'))?.pushManager.getSubscription() ?? null

/** Base64url to bytes, the form pushManager.subscribe takes everywhere. */
export function keyBytes(key: string) {
  const s = atob(key.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, c => c.charCodeAt(0))
}

export async function pushStatus(): Promise<{ state: PushState; key: string | null }> {
  if (isIphone() && !installed()) return { state: 'iphone', key: null }
  if (!supported()) return { state: 'unsupported', key: null }
  const sub = await current()
  try {
    const { key, on } = await call<{ key: string | null; on: boolean }>('push_status', { p_endpoint: sub?.endpoint ?? null })
    if (!key) return { state: 'preparing', key }
    if (Notification.permission === 'denied') return { state: 'blocked', key }
    return { state: sub && on && Notification.permission === 'granted' ? 'on' : 'off', key }
  } catch (e) {
    // PGRST202: the function doesn't exist yet.
    if ((e as { code?: string }).code === 'PGRST202') return { state: 'setup', key: null }
    throw e
  }
}

/** setup: migration 0007 hasn't run. Everything private about the bot stays in the database. */
export type TelegramState = 'setup' | 'off' | 'waiting' | 'on' | 'bad_token' | 'blocked'

export async function telegramStatus(): Promise<TelegramState> {
  try { return await call<TelegramState>('telegram_status') } catch (e) {
    if ((e as { code?: string }).code === 'PGRST202') return 'setup'
    throw e
  }
}
export const telegramTest = () => call('telegram_test')

export interface DailyReminder { enabled: boolean; times: string[]; time_zone: string }

/** null: migration 0010 hasn't run. */
export async function dailyReminder(): Promise<DailyReminder | null> {
  const { data, error } = await supabase!.from('daily_reminder').select('enabled,times,time_zone').maybeSingle()
  if (error?.code === 'PGRST205' || error?.code === '42P01') return null
  if (error) throw error
  return data
}
/** The times are saved with this device's time zone, so 9:00 means 9:00 here. */
export async function saveDaily(patch: { enabled?: boolean; times?: string[] }) {
  const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const { error } = await supabase!.from('daily_reminder').update(patch.times ? { ...patch, time_zone } : patch).eq('id', true)
  if (error) throw error
}
export const dailyTest = () => call('daily_test')

/** Must be called straight from a click: browsers only show the permission question then. */
export async function turnOn(key: string) {
  if (await Notification.requestPermission() !== 'granted') return
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  // Start clean, in case an old subscription was made with a different key.
  await (await reg.pushManager.getSubscription())?.unsubscribe()
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) })
  const { endpoint, keys } = sub.toJSON()
  await call('push_on', { p_endpoint: endpoint, p_p256dh: keys!.p256dh, p_auth: keys!.auth })
  await call('push_test', { p_endpoint: endpoint })
}

export async function turnOff() {
  const sub = await current()
  if (!sub) return
  await call('push_off', { p_endpoint: sub.endpoint })
  await sub.unsubscribe()
}

export async function sendTest() {
  const sub = await current()
  if (sub) await call('push_test', { p_endpoint: sub.endpoint })
}
