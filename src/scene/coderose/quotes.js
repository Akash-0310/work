// Every row of the code rose quotes a real line of the code that is building it,
// in the order it runs: a port of FORM//FLUX's engine/quotes.py and timeline.py
// (https://github.com/Sxnjiq/formflux, MIT, see LICENSE-formflux.txt).
import shapeSource from './roseShape.js?raw'
import typesetSource from './typeset.js?raw'
import shaderSource from './shaders.js?raw'
import roseSource from './CodeRose.jsx?raw'
import { smooth } from './roseShape'

const PITCH = 14 // character advance on the typed line, in pixels of a 1080 wide frame
const LEFT = 112 // margin of the typed line
export const DURATION = 15

// which function is being quoted, and from when (the rose episode's cues)
const CUES = [
  [0.0, shapeSource, 'growStem'],
  [1.3, shapeSource, 'growLeaves'],
  [2.8, shapeSource, 'growPetals'],
  [6.0, typesetSource, 'layText'],
  [8.0, shapeSource, 'pose'],
  [10.0, shaderSource, 'drift'],
  [12.2, roseSource, 'renderFrame'],
]

/** Lines of one function: from its definition to the brace that closes it. */
function span(text, name) {
  const lines = text.split('\n')
  const head = new RegExp(`^\\s*(export\\s+)?(function\\s+${name}\\s*\\(|(vec\\d|float|void)\\s+${name}\\s*\\()`)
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

const SPANS = CUES.map(([, text, name]) => span(text, name))

/** Active cue index and its progress from 0 to 1. */
function at(t) {
  let index = 0
  CUES.forEach(([start], i) => {
    if (t >= start) index = i
  })
  const end = index + 1 < CUES.length ? CUES[index + 1][0] : DURATION
  const start = CUES[index][0]
  const k = (t - start) / (end - start)
  return [index, Math.min(Math.max(k, 0), 1)]
}

/** Characters of the line active at time t, and the pixel column each starts at. */
export function typedLine(t) {
  const [index, k] = at(t)
  const { lines, first, count } = SPANS[index]
  const line = Math.min(k * 1.06, 1) * (count - 1)
  let n = first + Math.round(Math.floor(line) + smooth(0.55, 1.0, line % 1))
  while (n > first && lines[n].replace(/\s/g, '').length < 6) n--
  const text = lines[n].replace(/\t/g, '  ')
  let string = ''
  const x = []
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ' || text[i] === '\r') continue
    string += text[i]
    x.push(LEFT + (i + 0.5) * PITCH)
  }
  return string ? [string, x] : ['#', [LEFT]]
}

/** Atlas layer of a character: printable ASCII from space. */
export const layer = (c) => Math.min(Math.max(c.charCodeAt(0) - 32, 0), 94)
