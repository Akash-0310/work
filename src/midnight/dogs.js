// Who answers when she tries to open the letter too early.
export const DOGS = [
  { id: 'sneer', line: 'Excuse me? Does this look like midnight to you?' },
  { id: 'laugh', line: 'She really thought it would open!' },
  { id: 'side-eye', line: 'I saw that.' },
  { id: 'please', line: 'Pretty please, wait until midnight?' },
  { id: 'lick', line: 'Mmm. Patience. Delicious.' },
  { id: 'hurt', line: "You couldn't wait? I'm not angry. Just disappointed." },
  { id: 'no', line: 'No.' },
  { id: 'asleep', line: 'Wake us up at midnight.' },
].map((d) => ({ ...d, src: `/midnight-dogs/${d.id}.webp` }))

let bag = []
let last = null
/** A random dog; everyone gets a turn before anyone comes back. */
export function nextDog() {
  if (!bag.length) {
    bag = DOGS.map((d) => [Math.random(), d]).sort((a, b) => a[0] - b[0]).map(([, d]) => d)
    if (bag[bag.length - 1] === last) bag.reverse()
  }
  last = bag.pop()
  return last
}
