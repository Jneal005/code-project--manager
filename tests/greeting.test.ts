import { pickGreeting } from '../src/lib/greeting'

const ok = (v: boolean, m: string) => { if (!v) { console.error('FAIL', m); process.exit(1) } console.log('ok', m) }
const all = (last: string | null, hour: number) => Array.from({ length: 100 }, (_, i) => pickGreeting(last, hour, i / 100))

ok(all('Welcome back, J', 9).every(p => p && p !== 'Welcome back, J'), 'never the same phrase twice in a row')
ok(all(null, 9).includes('Good morning, J') && all(null, 14).includes('Good afternoon, J'), 'one phrase follows the time of day')
ok(all(null, 2).includes('Good evening, J') && !all(null, 2).includes('Good morning, J'), 'late night is still evening')
