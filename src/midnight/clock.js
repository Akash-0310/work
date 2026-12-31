// Midnight, and how far away it is. The time comes from the web server, so changing the
// phone's clock does not open the letter early.
const MIDNIGHT = Date.parse('2027-01-01T00:00:00+05:30')

// Dev only: ?left=15 pretends midnight is 15 seconds away.
const pretend = import.meta.env.DEV ? new URLSearchParams(location.search).get('left') : null
const target = pretend === null ? MIDNIGHT : Date.now() + Number(pretend) * 1000

let offset = 0 // server time minus this device's time

export async function syncClock() {
  if (pretend !== null) return
  try {
    const sent = Date.now()
    const res = await fetch(`/rose.svg?now=${sent}`, { method: 'HEAD', cache: 'no-store' })
    const got = Date.now()
    const server = Date.parse(res.headers.get('date'))
    if (!res.ok || !server || got - sent > 8000) return
    // the header has whole seconds, so a small difference means the device is right
    const diff = server + 500 - (sent + got) / 2
    offset = Math.abs(diff) > 2000 ? diff : 0
  } catch {
    // offline: this device's own clock will do
  }
}

/** Milliseconds until midnight; never below zero. */
export const msLeft = () => Math.max(0, target - Date.now() - offset)
