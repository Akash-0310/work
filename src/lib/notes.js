// Little notes the rose reveals, one per tap: strength, beauty, a safe place to come back to,
// courage, rest and worth, not only love. `\n` marks where the line breaks on screen.
export const NOTES = [
  // strength
  'You are so much stronger\nthan you give yourself credit for.',
  'You have survived every hard day so far.\nThat is not luck, that is you.',
  'Even on the days you feel like breaking,\nyou are still standing. I see that.',
  'Strong doesn’t mean never falling.\nIt means you keep getting back up, like you do.',
  'Whatever is heavy right now,\nyou don’t have to carry it alone.',
  'You were built for storms\nand made for sunrises.',
  'Slow progress is still progress.\nI am proud of every step.',
  'The world is a little braver\nbecause you are in it.',

  // beauty
  'You are beautiful,\nand not just on the outside.',
  'Your smile could make\nthe moon jealous.',
  'You are beautiful\nexactly as you are, right now.',
  'The way you care about people\nis the most beautiful thing I know.',
  'Your laugh is my\nfavourite sound in the world.',
  'You light up rooms\nwithout even trying.',
  'Even your messy hair days\nare my favourite days.',
  'If you could see yourself through my eyes,\nyou would never doubt yourself again.',

  // a safe place
  'You can always come to me,\njust as you are.',
  'No matter what happens,\nyou will always have a home in me.',
  'Bad day? Come here.\nYou never have to pretend with me.',
  'You don’t have to explain your tears to me.\nI’ll just hold you.',
  'Whenever the world feels too loud,\nI will be your quiet place.',
  'Call me at 3 a.m. if you need to.\nI mean it.',
  'You never have to earn my love.\nIt’s already yours.',
  'On your worst day\nyou are still my favourite person.',

  // courage
  'Go after the thing that scares you.\nI’ll be cheering the loudest.',
  'You are allowed to take up space.\nYou are allowed to shine.',
  'Your dreams are not too big.\nYou are just getting started.',
  'Believe in yourself the way\nI believe in you.',
  'Even if you fail,\nyou are still worthy, still loved, still enough.',
  'You have something the world needs.\nDon’t hide it.',

  // rest and gentleness
  'It is okay to rest.\nYou don’t have to be productive to be valuable.',
  'Be gentle with yourself today.\nYou are doing better than you think.',
  'Drink some water, take a deep breath.\nYou’ve got this.',
  'You don’t have to have it all figured out.\nOne day at a time.',
  'It’s okay to not be okay sometimes.\nThis feeling will pass.',
  'Tonight, let your worries\nfall asleep before you do.',

  // worth
  'You are enough.\nYou have always been enough.',
  'You matter more\nthan you will ever know.',
  'Your feelings are valid.\nAll of them.',
  'You are not too much.\nYou are just right.',
  'The world is softer and kinder\nbecause you are in it.',
  'Never forget how rare\nand wonderful you are.',

  // us and tiny joys
  'I hope something makes you smile today.\nIf not, look at this rose and remember me.',
  'Out of everyone in the universe,\nI am so glad it’s you.',
  'Every moment with you\nis my favourite memory in the making.',
  'Thank you for being you.\nIt makes my whole life better.',
  'You make ordinary days\nfeel like magic.',
  'Some people search their whole lives\nfor what I found in you.',
  'Wherever you go,\ntake this little rose with you in your heart.',
  'However far the stars are,\nI am always closer than that.',
]

const KEY = 'moonlit-rose:notes'

/** Next note from a shuffled deck: no repeats until all have been shown; the place is kept across visits. */
export function nextNote() {
  let st
  try {
    st = JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    st = null
  }
  if (!st || !Array.isArray(st.order) || st.order.length !== NOTES.length || st.i >= NOTES.length) {
    const last = st?.order?.[st.order.length - 1]
    const order = NOTES.map((_, k) => k)
    for (let k = order.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1))
      ;[order[k], order[j]] = [order[j], order[k]]
    }
    // don't start a new round with the note that ended the previous one
    if (order[0] === last) [order[0], order[1]] = [order[1], order[0]]
    st = { order, i: 0 }
  }
  const note = NOTES[st.order[st.i]]
  st.i++
  try {
    localStorage.setItem(KEY, JSON.stringify(st))
  } catch {
    /* private mode: still works for this session */
  }
  return note
}
