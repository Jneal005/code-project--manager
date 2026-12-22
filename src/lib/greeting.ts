const NAME = 'J'

const PHRASES = [
  `Welcome back, ${NAME}`, `Good to see you, ${NAME}`, `What are we building today, ${NAME}?`, `Ready when you are, ${NAME}`,
  `Where to next, ${NAME}?`, `What's on your mind, ${NAME}?`, `Let's make some progress, ${NAME}`,
]

/** Any phrase except the last one shown. One of them follows the time of day. */
export function pickGreeting(last: string | null, hour: number, random = Math.random()) {
  const part = hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening'
  const options = [...PHRASES, `Good ${part}, ${NAME}`].filter(p => p !== last)
  return options[Math.floor(random * options.length)]
}

const STORE = 'cpm.greeting'

/** A new phrase for each visit. The very first visit gets "Welcome back". */
function nextGreeting() {
  try {
    const last = localStorage.getItem(STORE)
    const text = last ? pickGreeting(last, new Date().getHours()) : PHRASES[0]
    localStorage.setItem(STORE, text)
    return text
  } catch { return pickGreeting(null, new Date().getHours()) }
}

/** Picked once when the site loads, so it stays put while moving between pages. */
export const greeting = nextGreeting()
