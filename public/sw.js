// Runs in the browser even when the site is closed. It only shows focus block
// notifications and project check-ins; it does not cache pages, so the site always loads fresh.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

const time = iso => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

self.addEventListener('push', e => {
  let n = {}
  try { n = e.data.json() } catch { /* still show something below */ }
  const what = n.project ? n.project + (n.task ? ': ' + n.task : '') : ''
  // Times are written here, on the device, so they are in its own time zone.
  // A device that was offline can get the early alert late, so count from now.
  const mins = Math.round((Date.parse(n.starts_at) - Date.now()) / 60000)
  if (n.kind === 'soon' && mins < 1) n.kind = 'start'
  const [title, body] = n.kind === 'soon' ? [`Starts in ${mins === 60 ? '1 hour' : mins === 1 ? '1 minute' : mins + ' minutes'}`, `${what}\n${time(n.starts_at)} – ${time(n.ends_at)}`]
    : n.kind === 'start' ? ['Time to focus', `${what}\n${time(n.starts_at)} – ${time(n.ends_at)}`]
    : n.kind === 'end' ? ["Time's up. Did you do it?", what]
    : n.kind === 'daily' ? [n.title || 'Your top projects today', n.text]
    : n.kind === 'test' ? ['Notifications work', 'You will get one like this when a focus block starts and when it ends.']
    : ['Focus block', 'Open the Focus page to see it.']
  e.waitUntil(self.registration.showNotification(title, {
    body, icon: '/icon-192.png', tag: 'focus-' + (n.id || n.kind || 'x'), renotify: true, data: String(n.url).startsWith('/#') ? n.url : n.kind === 'daily' ? '/#priority' : '/#focus',
    requireInteraction: n.kind === 'soon' || n.kind === 'start' || n.kind === 'end',
  }))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil((async () => {
    const url = new URL(e.notification.data || '/#focus', self.location.origin).href
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0]
    if (!open) return self.clients.openWindow(url)
    await open.focus()
    // Not every browser lets a notification move an open page, so then ask the page to move itself (src/App.tsx).
    try { await open.navigate(url) } catch { open.postMessage({ go: new URL(url).hash }) }
  })())
})
