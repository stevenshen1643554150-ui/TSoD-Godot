import { onRelease, policy } from './performancePolicy'
import { audioInput } from './audioMixer'

// Only the local Vite test client serves this directory. Keep it outside public
// and the release source folders so builds never copy the audition bank.
export const localSoundEnabled = import.meta.env.DEV && import.meta.env.MODE === 'development'
const variants = new Set([
  'brush', 'tick', 'tap', 'button', 'draw', 'discard', 'card', 'impact', 'damage', 'enter',
  'wake', 'turn-tick', 'damage-light', 'damage-medium', 'damage-heavy', 'metal-cut', 'hammer-hit', 'fx-skill',
])
const cursor = new Map<string, number>()
const cache = new Map<string, AudioBuffer>()
const loading = new Map<string, Promise<AudioBuffer>>()
const cacheLimit = 16 * 1024 * 1024
let bytes = 0
let generation = 0
onRelease(() => { generation++; cache.clear(); bytes = 0 })

// Overlap the tail with the first 240 ms, then loop past the initial fade-in.
function joinLoop(buffer: AudioBuffer) {
  const overlap = Math.round(buffer.sampleRate * .24)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < overlap; i++) {
      const t = i / overlap * Math.PI / 2
      const end = data.length - overlap + i
      data[end] = Math.cos(t) * data[end] + Math.sin(t) * data[i]
    }
  }
}

function sample(context: BaseAudioContext, key: string) {
  const existing = cache.get(key)
  if (existing) {
    cache.delete(key)
    cache.set(key, existing)
    return Promise.resolve(existing)
  }
  const active = loading.get(key)
  if (active) return active
  const epoch = generation
  const pending = fetch('/local-sfx/preview-01/' + key + '.wav')
    .then(response => {
      if (!response.ok) throw Error(String(response.status))
      return response.arrayBuffer()
    })
    .then(data => context.decodeAudioData(data))
    .then(buffer => {
      if (key.startsWith('s-')) joinLoop(buffer)
      if (epoch !== generation) return buffer
      cache.set(key, buffer)
      bytes += buffer.length * buffer.numberOfChannels * 4
      while (bytes > (policy().memory <= 8 ? cacheLimit / 4 : cacheLimit) && cache.size > 1) {
        const oldest = cache.keys().next().value!
        const evicted = cache.get(oldest)!
        cache.delete(oldest)
        bytes -= evicted.length * evicted.numberOfChannels * 4
      }
      return buffer
    })
    .finally(() => loading.delete(key))
  loading.set(key, pending)
  return pending
}

// Decode during the lead-in without advancing the variation sequence.
export function preloadLocalSound(id: string, count = 1) {
  if (!localSoundEnabled || !policy().effects && !policy().rehearsal) return
  try {
    const output = audioInput('effects', 'prepare')
    if (!output) return
    const first = cursor.get(id) ?? 0
    const limit = variants.has(id) ? Math.min(count, 3) : 1
    for (let i = 0; i < limit; i++) {
      void sample(output.context, id + ((first + i) % 3)).catch(() => {})
    }
  } catch { /* Playback retries if the audio device becomes available. */ }
}

type Phase = 'running' | 'paused' | 'finish'
export function localSound(id: string, delay = 0, gain = 1, rate = 1, seconds?: number, loop = false) {
  let output
  try { output = audioInput('effects') } catch { return }
  if (!output) return
  const { context, input } = output
  const index = cursor.get(id) ?? 0
  if (variants.has(id)) cursor.set(id, (index + 1) % 3)
  const at = context.currentTime + delay
  // The effects bus has a 6x gain for the original quiet samples.
  const level = gain / 6
  let source: AudioBufferSourceNode | undefined
  let volume: GainNode | undefined
  let phase: Phase = loop ? 'paused' : 'running'
  let stopped = false
  void sample(context, id + index).then(buffer => {
    if (stopped || context.state === 'closed') return
    const start = Math.max(at, context.currentTime)
    const remaining = seconds && seconds - (start - at)
    if (remaining !== undefined && remaining < .015) return
    const node = source = context.createBufferSource()
    const envelope = volume = context.createGain()
    node.buffer = buffer
    node.loop = loop
    if (loop) node.loopStart = .24
    node.playbackRate.value = remaining ? buffer.duration / remaining : rate
    envelope.gain.value = phase === 'running' ? level : 0
    node.connect(envelope).connect(input)
    node.onended = () => {
      node.disconnect()
      envelope.disconnect()
      source = undefined
      volume = undefined
    }
    node.start(start)
  }).catch(error => console.warn('本地音效播放失败', id, error))
  return {
    update(next: Phase) {
      if (stopped || phase === next) return
      phase = next
      volume?.gain.setTargetAtTime(next === 'running' ? level : 0, context.currentTime, next === 'finish' ? .085 : .038)
    },
    stop() {
      if (stopped) return
      stopped = true
      const now = context.currentTime
      volume?.gain.setTargetAtTime(0, now, .012)
      source?.stop(at > now ? now : now + .065)
    },
  }
}
