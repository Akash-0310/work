// Every row of a sculpture quotes a real line of the code that is building it,
// in the order it runs: a port of FORM//FLUX's engine/quotes.py and timeline.py
// (https://github.com/Sxnjiq/formflux, MIT, see LICENSE-formflux.txt).
import { smooth } from './math'

const PITCH = 14 // character advance on the typed line, in pixels of a 1080 wide frame
const LEFT = 112 // margin of the typed line
const SYMBOLS = '@#$%&*+=<>[]{}' // kept from the code, with letters and digits

/** Lines of one function: from its definition to the brace that closes it. */
function span(text, name) {
  const lines = text.split('\n')
  const head = new RegExp(
    `^\\s*(export\\s+)?(default\\s+)?(function\\s+${name}\\s*\\(|(const|let)\\s+${name}\\s*=|${name}\\s*\\([^)]*\\)\\s*\\{|(vec\\d|float|void)\\s+${name}\\s*\\()`,
  )
  let first = lines.findIndex((l) => head.test(l))
  if (first < 0) first = 0
  let depth = 0
  let last = first
  for (let i = first; i < lines.length; i++) {
    for (const c of lines[i]) {
      if (c === '{') depth++
      else if (c === '}') depth--
    }
    last = i
    if (depth <= 0 && i > first) break
  }
  return { lines, first, count: last - first + 1 }
}

/** cues: [[start, sourceText, functionName], ...] sorted by start. */
export function makeQuotes(cues, duration) {
  const spans = cues.map(([, text, name]) => span(text, name))

  const at = (t) => {
    let index = 0
    cues.forEach(([start], i) => {
      if (t >= start) index = i
    })
    const end = index + 1 < cues.length ? cues[index + 1][0] : duration
    const start = cues[index][0]
    const k = (t - start) / (end - start)
    return [index, Math.min(Math.max(k, 0), 1)]
  }

  /** Characters of the line active at time t, and the pixel column each starts at. */
  return function typedLine(t, formed = false) {
    const [index, k] = at(t)
    const { lines, first, count } = spans[index]
    const line = Math.min(k * 1.06, 1) * (count - 1)
    let n = first + Math.round(Math.floor(line) + smooth(0.55, 1.0, line % 1))
    while (n > first && lines[n].replace(/\s/g, '').length < 6) n--
    const text = lines[n].replace(/\t/g, '  ')
    let string = ''
    const x = []
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (c === ' ' || c === '\r') continue
      // formed sculptures keep letters, digits and a few symbols only
      if (formed && !/[A-Za-z0-9]/.test(c) && !SYMBOLS.includes(c)) continue
      string += c
      x.push(LEFT + (i + 0.5) * PITCH)
    }
    return string ? [string, x] : ['#', [LEFT]]
  }
}

/** Atlas layer of a character: printable ASCII from space. */
export const layer = (c) => Math.min(Math.max(c.charCodeAt(0) - 32, 0), 94)
