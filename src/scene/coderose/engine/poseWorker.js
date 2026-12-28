// The pose worker: builds a sculpture and poses it frame after frame, off the page's
// main thread (simulations like the cherry tree's wind take a good part of a frame).
// Messages in:  { type: 'build', id }  |  { type: 'pose', t, extra, buffer }
// Messages out: { type: 'built', info, arrays }  |  { type: 'posed', buffer }  |  { type: 'error', message }
import { getSculpture } from '../episodes/index.js'
import { prepare } from './prepare'

let episode = null

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'build') {
      const mod = await getSculpture(data.id).load()
      episode = mod.default()
      const { info, arrays } = prepare(episode)
      self.postMessage({ type: 'built', info, arrays }, Object.values(arrays).map((x) => x.buffer))
    } else if (data.type === 'pose' && episode) {
      const P = data.buffer
      episode.pose(P, data.t, data.extra)
      self.postMessage({ type: 'posed', buffer: P, t: data.t }, [P.buffer])
    }
  } catch (e) {
    self.postMessage({ type: 'error', message: String(e?.stack || e) })
  }
}
