import scytheRush from './scythe-rush.wav?inline'
import scytheImpact from './scythe-impact.wav?inline'
import windowRecording from './window-shatter.wav?inline'
import hammerRecording from '../../音乐音效/音效/锤击命中.wav?inline'
import explosionRecording from '../../音乐音效/音效/爆炸命中.wav?inline'
import arrowRecording from '../../音乐音效/音效/箭矢命中.wav?inline'
import matchThunderRecording from '../../音乐音效/音效/入场雷击.wav?inline'
import type { FourSymbolSound } from '../data/fourSymbols'

type Layer = { at: number; seconds: number; sample: (time: number) => number; pan?: number }
type Sample = { render: (context: BaseAudioContext) => AudioBuffer }
const sampleRate = 24000
const cycle = Math.PI * 2

// One seeded noise source keeps each sound repeatable while allowing different textures to overlap.
let seed = 7153
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2147483648 - 1
}

function material(...layers: Layer[]): Sample {
  return { render(context) {
    const length = Math.ceil(Math.max(...layers.map(layer => layer.at + layer.seconds)) * sampleRate)
    const stereo = layers.some(layer => layer.pan !== undefined)
    const sample = context.createBuffer(stereo ? 2 : 1, length, sampleRate)
    const left = sample.getChannelData(0)
    const right = stereo ? sample.getChannelData(1) : undefined
    seed = 7153
    for (const layer of layers) {
      const start = Math.round(layer.at * sampleRate)
      const end = Math.min(length - start, Math.round(layer.seconds * sampleRate))
      const angle = ((layer.pan ?? 0) + 1) * Math.PI / 4
      const leftGain = stereo ? Math.cos(angle) : 1
      const rightGain = Math.sin(angle)
      for (let index = 0; index < end; index++) {
        const value = layer.sample(index / sampleRate)
        left[start + index] += value * leftGain
        if (right) right[start + index] += value * rightGain
      }
    }
    return sample
  } }
}

// The bundled PCM recordings can be played on the first hit without waiting for a fetch or decoder.
function recording(dataUrl: string): Sample {
  return { render(context) {
    const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
    // String iteration materializes a temporary array on the first hit.
    const bytes = new Uint8Array(binary.length)
    for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const view = new DataView(bytes.buffer)
    let formatAt = 0
    let dataAt = 0
    let dataSize = 0
    for (let chunk = 12; chunk + 8 <= view.byteLength;) {
      const size = view.getUint32(chunk + 4, true)
      if (view.getUint32(chunk) === 0x666d7420) formatAt = chunk + 8 // fmt
      if (view.getUint32(chunk) === 0x64617461) { dataAt = chunk + 8; dataSize = size; break } // data
      chunk += 8 + size + (size % 2)
    }
    if (!formatAt || !dataAt || dataAt + dataSize > view.byteLength ||
      view.getUint16(formatAt, true) !== 1 || view.getUint16(formatAt + 14, true) !== 16) {
      throw new Error('Expected a 16-bit PCM sound recording')
    }
    const channels = view.getUint16(formatAt + 2, true)
    const rate = view.getUint32(formatAt + 4, true)
    const frameCount = Math.floor(dataSize / (channels * 2))
    const buffer = context.createBuffer(channels, frameCount, rate)
    for (let channel = 0; channel < channels; channel++) {
      const output = buffer.getChannelData(channel)
      for (let frame = 0; frame < frameCount; frame++) {
        output[frame] = view.getInt16(dataAt + (frame * channels + channel) * 2, true) / 32768
      }
    }
    return buffer
  } }
}

// Filtered friction can be either a sharp contact, a soft pass through air, or a sustained rumble.
function friction(at: number, seconds: number, band: [low: number, high: number], gain: number,
  attack = .002, decay = 4, flutter = 0): Layer {
  const [low, high] = band.map(frequency => 1 - Math.exp(-cycle * frequency / sampleRate))
  let upper = 0
  let lower = 0
  return { at, seconds, sample(time) {
    if (!time) { upper = 0; lower = 0 }
    const input = random()
    upper += (input - upper) * high
    lower += (input - lower) * low
    return (upper - lower) * gain * Math.min(1, time / attack) * Math.exp(-decay * time / seconds) *
      Math.min(1, (seconds - time) / .018) * (flutter ? .64 + .36 * Math.sin(cycle * flutter * time) : 1)
  } }
}

function resonance(at: number, seconds: number, pitch: number, gain: number,
  modes: readonly (readonly [ratio: number, strength: number, decay: number])[], attack = .001) {
  return { at, seconds, sample: (time: number) => {
    const phase = cycle * pitch * time
    const body = modes.reduce((sum, [ratio, strength, decay]) =>
      sum + Math.sin(phase * ratio) * strength * Math.exp(-decay * time / seconds), 0)
    return body * gain * Math.min(1, time / attack) * Math.min(1, (seconds - time) / .015)
  } }
}

const woodModes = [[1, .79, 9], [2.74, .43, 17], [5.18, .18, 30]] as const
const metalModes = [[1, .47, 4.5], [1.66, .51, 8], [2.41, .29, 13], [3.28, .14, 20]] as const
const crystalModes = [[1, .64, 3.6], [2.73, .35, 7], [4.07, .20, 13]] as const
const stringModes = [[1, .72, 4], [2, .27, 7], [3, .13, 10], [4, .07, 17]] as const
const rockModes = [[1, .85, 6], [1.42, .38, 10], [2.13, .21, 17], [4.85, .12, 24]] as const
const paperModes = [[1, .63, 14], [1.71, .25, 22], [2.98, .21, 30], [5.12, .18, 40]] as const

function wood(at: number, pitch: number, gain: number, seconds = .083) {
  return resonance(at, seconds, pitch, gain, woodModes)
}
function metal(at: number, pitch: number, gain: number, seconds = .22) {
  return resonance(at, seconds, pitch, gain, metalModes)
}
function crystal(at: number, pitch: number, gain: number, seconds = .27) {
  return resonance(at, seconds, pitch, gain, crystalModes)
}
function pluck(at: number, pitch: number, gain: number, seconds = .23) {
  return resonance(at, seconds, pitch, gain, stringModes)
}
function thud(at: number, pitch: number, gain: number, seconds = .19) {
  return resonance(at, seconds, pitch, gain, rockModes, .003)
}
function cardFlex(at: number, pitch: number, gain: number) {
  return resonance(at, .065, pitch, gain, paperModes, .0015)
}
function bell(at: number, pitch: number, gain: number) {
  return resonance(at, .36, pitch, gain, [[1, 1, 2.9], [2.02, .20, 6], [2.76, .19, 10]], .004)
}
function breath(at: number, pitch: number, gain: number, seconds: number) {
  return resonance(at, seconds, pitch, gain, [[1, 1, 1.4], [1.007, .37, 2], [3, .17, 3.4]], .08)
}
function bubble(at: number, pitch: number, gain: number, seconds: number) {
  return { at, seconds, sample: (time: number) => {
    const phase = cycle * pitch * (time + .27 * time * time / seconds)
    return (Math.sin(phase) + .25 * Math.sin(phase * 2)) * gain *
      Math.sin(Math.PI * time / seconds) ** 3 * (1 - time / seconds)
  } }
}

const paper = (at: number, seconds: number, gain: number) => friction(at, seconds, [920, 7600], gain, .012, 2.8, 29)
const paperTap = (at: number, pitch: number, gain: number) => [
  friction(at, .027, [1400, 6400], gain * 1.4),
  resonance(at, .034, pitch, gain, [[1, 1, 7]], .0015),
]
const paperLanding = (at: number, pitch: number, gain: number, seconds: number) => [
  resonance(at, seconds, pitch, gain, [[1, 1, 4]], .0015),
  friction(at, seconds, [75, 540], gain * .9),
]

const shardNotes = [1171, 2087, 1479, 2731, 1733]
const shardTimes = [0, .023, .054, .091, .142]
const shards = (gain: number) => shardTimes.map((at, index) =>
  crystal(at, shardNotes[index], gain * (.95 - index * .145), .116 + index * .017))

function strike(at: number, seconds: number, pitch: number, gain: number, firmness: number) {
  return [
    friction(at, Math.min(.054, seconds), [150, firmness], gain * 1.12, .0007, 6),
    resonance(at, seconds, pitch, gain, [[1, .84, 8], [1.88, .39, 17], [3.12, .18, 29]], .001),
  ]
}

function bladePass(at: number, seconds: number, gain: number) {
  return [
    friction(at, seconds, [115, 1150], gain, seconds * .43, 2),
    friction(at + seconds * .42, seconds * .41, [1400, 4200], gain * .72, .003, 4.5),
  ]
}

// A pressure impulse gives the onset some weight without adding a note that rings.
function pressure(at: number, width: number, gain: number): Layer {
  return { at, seconds: width * 3, sample: time => {
    const position = time / width - .55
    const squared = position * position * 5
    return (1 - 2 * squared) * Math.exp(-squared) * Math.min(1, time / .0017) * gain
  } }
}

function passage(at: number, seconds: number, gain: number, from: number, to: number): Layer {
  let filtered = 0
  let bass = 0
  return { at, seconds, sample(time) {
    if (!time) { filtered = 0; bass = 0 }
    const position = time / seconds
    const cutoff = from + (to - from) * position * position
    const input = random()
    filtered += (input - filtered) * (1 - Math.exp(-cycle * cutoff / sampleRate))
    bass += (input - bass) * .036
    return (filtered - bass) * Math.sin(Math.PI * position) ** 2 * gain
  } }
}

function laserDischarge(at: number, seconds: number, gain: number): Layer {
  return { at, seconds, sample: time => {
    const position = time / seconds
    const phase = cycle * 167 * time + .98 * Math.sin(cycle * 347 * time)
    const pulse = .79 + .21 * Math.cos(cycle * 72 * time)
    return Math.tanh(1.6 * (Math.sin(phase) + .41 * Math.sin(3 * phase))) * pulse * gain *
      Math.min(1, time / .0028) * (1 - position) ** 2
  } }
}

const mordredFragments = [
  { at: .021, pan: -.42, pitch: 1380, gain: .15 },
  { at: .033, pan: .51, pitch: 2075, gain: .132 },
  { at: .061, pan: -.76, pitch: 995, gain: .107 },
  { at: .082, pan: .79, pitch: 1661, gain: .098 },
  { at: .116, pan: -.92, pitch: 1745, gain: .077 },
  { at: .147, pan: .94, pitch: 2481, gain: .069 },
  { at: .192, pan: -.86, pitch: 1320, gain: .054 },
  { at: .23, pan: .77, pitch: 1909, gain: .041 },
  { at: .28, pan: -.73, pitch: 2374, gain: .031 },
]

export const clickSamples = {
  tap: material(wood(0, 525, .028)),
  button: material(wood(0, 730, .055), wood(.014, 410, .015)),
  menu: material(cardFlex(0, 508, .055), wood(.044, 640, .034)),
  confirm: material(wood(0, 630, .045), pluck(.032, 784, .029, .13)),
  back: material(wood(0, 445, .046), wood(.037, 293, .019)),
  field: material(wood(0, 960, .039)),
  unit: material(thud(0, 217, .064, .091)),
  audio: material(paper(0, .065, .092), ...paperTap(.033, 540, .023)),
  image: material(paper(0, .068, .073), ...paperTap(.041, 710, .027)),
  cipher: material(paper(0, .076, .064), ...paperTap(.046, 350, .04)),
  plugin: material(paper(0, .044, .045), metal(.018, 870, .044, .052), thud(.034, 295, .037, .058)),
  add: material(paper(0, .09, .085), ...paperTap(.056, 740, .035)),
  remove: material(...paperTap(0, 420, .035), paper(.024, .1, .075)),
  blocked: material(thud(0, 159, .052, .12), wood(.021, 256, .026)),
  attack: material(wood(0, 280, .037, .061)),
  enter: material(wood(0, 414, .041), thud(.046, 149, .045, .13)),
  swap: material(cardFlex(0, 497, .047), cardFlex(.041, 665, .045)),
  skill: material(pluck(0, 490, .045, .13), bell(.034, 659, .025)),
}

export const handBrushSample = material(
  friction(0, .058, [850, 5400], .044, .006, 4),
  cardFlex(.004, 410, .012),
)

export const arenaReelLatchSample = material(wood(0, 430, .045, .12), metal(.012, 1750, .042, .058))

function formatGong(originalPitch: number) {
  const pitchScale = 2 ** -2.5
  const pitch = originalPitch * pitchScale
  const ring = [[1, .52, 4], [1.58, .63, 4.2], [2.41, .32, 6], [3.62, .32, 6.8],
    [5.24, .20, 10], [6.68, .14, 14]] as const
  return material(
    pressure(0, .023, .16),
    ...strike(0, .14, pitch * .66, .16, 5100 * pitchScale),
    friction(.002, .10, [2700 * pitchScale, 9800 * pitchScale], .24, .001, 4.8),
    resonance(.002, .82, pitch, .36, ring, .004),
    metal(.012, pitch * 5.2, .15, .41),
    { ...resonance(.051, .69, pitch, .077, ring), pan: -.56 },
    { ...resonance(.079, .73, pitch, .069, ring), pan: .57 },
  )
}

export const matchFormatSwitchSamples = { low: formatGong(118), high: formatGong(157) }

export const fourSymbolSamples = {
  deal: material(
    friction(0, .15, [410, 1950], .065, .012, 2.5),
    wood(.012, 530, .056), wood(.067, 635, .049), wood(.121, 555, .060), wood(.176, 760, .045),
  ),
  draw: material(friction(0, .066, [720, 2780], .072, .006, 3.2), wood(.044, 620, .063, .068)),
  replace: material(wood(0, 530, .077), wood(.050, 395, .085), thud(.054, 154, .032, .075)),
  discard: material(wood(0, 370, .095, .072), wood(.023, 524, .029, .054)),
  claim: material(wood(0, 790, .085, .066), wood(.054, 490, .088), pluck(.082, 659, .051, .19)),
  win: material(wood(0, 400, .09), pluck(.045, 392, .115), pluck(.132, 494, .1),
    pluck(.214, 587, .098), bell(.28, 784, .097), pluck(.28, 392, .045, .34)),
  drawnHand: material(wood(0, 510, .058), pluck(.044, 440, .077, .21), pluck(.14, 349, .064, .33)),
} satisfies Record<FourSymbolSound, Sample>

export const roundTableSamples = {
  select: material(wood(0, 370, .047, .06), metal(.012, 920, .029, .052)),
  seal: material(paper(0, .068, .072), wood(.025, 274, .062, .095)),
  approved: material(wood(0, 310, .055, .09), bell(.035, 440, .05), bell(.11, 587, .045)),
  rejected: material(wood(0, 270, .055, .088), metal(.055, 285, .052, .14)),
  success: material(thud(0, 170, .067, .12), bell(.03, 392, .067), bell(.12, 523, .062)),
  setback: material(thud(0, 138, .074, .13), bell(.065, 294, .055), bell(.15, 196, .064)),
  match: material(thud(0, 128, .086, .16), bell(.04, 262, .071), bell(.14, 392, .074), bell(.29, 523, .063)),
} satisfies Record<string, Sample>

export const battleSamples = {
  'attack-windup': material(friction(0, .13, [65, 580], .103, .028, 2.8), ...strike(.047, .057, 123, .034, 810)),
  'attack-cancel': material(...strike(0, .095, 108, .043, 670)),
  impact: material(...strike(0, .084, 173, .083, 3090), friction(.011, .027, [1400, 4900], .073, .001, 5)),
  damage: material(...strike(0, .143, 118, .108, 2100)),
  'damage-light': material(
    pressure(0, .0036, .069),
    friction(.001, .022, [730, 3900], .131, .0008, 5),
    resonance(.002, .065, 242, .078, [[1, .75, 8], [2.22, .31, 16]]),
  ),
  'damage-medium': material(
    pressure(0, .008, .126),
    friction(.001, .041, [390, 3150], .137, .0008, 4.8),
    resonance(.003, .149, 127, .141, [[1, 1, 8], [1.69, .38, 14], [3.31, .20, 23]]),
    friction(.027, .047, [210, 1330], .067, .004, 4),
  ),
  'damage-heavy': material(
    pressure(0, .017, .233),
    friction(0, .044, [410, 3660], .191, .0008, 5.4),
    resonance(.004, .246, 67, .235, [[1, .86, 7], [1.87, .42, 11], [3.07, .20, 20]], .0022),
    pressure(.036, .013, .075),
    { ...friction(.036, .16, [68, 530], .193, .008, 3.1, 19), pan: -.43 },
    { ...friction(.065, .13, [90, 715], .141, .013, 2.8, 16), pan: .48 },
  ),
  draw: material(paper(0, .093, .15), ...paperTap(.064, 620, .017)),
  insert: material(paper(0, .10, .115), ...paperTap(.08, 460, .036)),
  view: material(paper(0, .086, .091), crystal(.058, 586, .027, .25)),
  discard: material(paper(0, .14, .106), ...paperLanding(.084, 184, .055, .088)),
  destroy: material(paper(0, .09, .148), ...shards(.07)),
  card: material(paper(0, .088, .133), ...paperLanding(.047, 208, .065, .09)),
  heal: material(pluck(0, 392, .062), pluck(.069, 494, .056), pluck(.139, 587, .047)),
  enter: material(thud(0, 111, .070, .18), wood(.073, 253, .051), wood(.101, 427, .036)),
  death: material(...strike(0, .27, 60, .108, 810), friction(.024, .21, [64, 255], .17, .009, 2.6)),
  wake: material(bell(.024, 294, .046), pluck(.10, 439, .049), pluck(.179, 587, .042)),
  replace: material(crystal(0, 703, .045), crystal(.045, 917, .049), crystal(.109, 1261, .052), thud(.116, 139, .068)),
  'skin-takeover': material(thud(0, 65, .090, .21), metal(.038, 526, .054), thud(.118, 108, .082, .22)),
  'your-turn': material(bell(0, 523, .068), bell(.115, 784, .058)),
  'turn-tick': material(wood(0, 1040, .064, .039), wood(.018, 670, .028, .044)),
  'match-thunder': recording(matchThunderRecording),
  'metal-cut': material(...bladePass(0, .084, .214), ...strike(0, .086, 192, .096, 2830)),
  'blade-heavy': material(...bladePass(0, .135, .240), ...strike(0, .18, 99, .132, 2250)),
  'claw-hit': material(
    pressure(.006, .006, .086),
    { ...passage(0, .063, .28, 3100, 620), pan: -.52 },
    { ...passage(.021, .065, .23, 3650, 760), pan: .19 },
    { ...passage(.041, .087, .24, 4100, 920), pan: .58 },
    friction(.038, .048, [235, 1290], .137, .002, 3.4, 73),
  ),
  'arrow-hit': recording(arrowRecording),
  'hammer-hit': recording(hammerRecording),
  'blast-hit': recording(explosionRecording),
  'large-blast-hit': material(...strike(0, .51, 53, .25, 560),
    friction(.014, .77, [38, 470], .24, .024, 2.2), pressure(.069, .019, .13),
    resonance(.108, .71, 76, .13, [[1, .84, 3.2], [1.71, .31, 5.4]], .028)),
  'mushroom-blast-hit': material(...strike(0, .58, 43, .23, 420), pressure(.081, .023, .11),
    friction(.023, 1.12, [31, 375], .27, .036, 2.4, 17),
    resonance(.112, 1.08, 64, .13, [[1, .82, 3.4], [1.63, .29, 5.3]], .045)),
  'glass-break': material(friction(0, .033, [2300, 8100], .175, .001, 5.5), ...shards(.10)),
  'stone-hit': material(
    passage(0, .096, .202, 190, 1530),
    pressure(.079, .022, .243),
    resonance(.084, .26, 59, .178, [[1, .83, 6.3], [1.68, .56, 10.5], [2.44, .24, 16]]),
    friction(.081, .11, [133, 2920], .181, .001, 4.6),
    ...[.124, .161, .219, .283].map((at, index) => ({
      ...resonance(at, .077, 286 + index * 43, .086 - index * .016, rockModes),
      pan: [-.49, .66, -.78, .54][index],
    })),
  ),
  'fx-laser': material(
    pressure(0, .005, .091),
    friction(0, .026, [1250, 6500], .208, .0009, 5.8),
    laserDischarge(.004, .16, .105),
    { ...laserDischarge(.017, .107, .033), pan: -.48 },
    { ...passage(.047, .151, .083, 2720, 480), pan: .43 },
  ),
  'fx-scan': material(wood(0, 840, .037, .047), wood(.074, 840, .042, .047), wood(.154, 1110, .052, .053)),
  'fx-fire': material(friction(0, .27, [68, 590], .246, .018, 2.2),
    ...[.014, .048, .092, .143].map((at, i) => friction(at, .024, [790, 3400], .15 - i * .027, .0007, 6))),
  'fx-water': material(friction(0, .215, [290, 1900], .125, .024, 1.8),
    ...[.045, .081, .119, .151].map((at, i) => bubble(at, 245 + i * 87, .044 - i * .007, .063))),
  'throw-pass': material(friction(0, .22, [95, 630], .12, .028, 2.4)),
  'throw-bomb-hit': material(...strike(0, .38, 51, .20, 535), friction(.013, .36, [45, 645], .19, .008, 2.7),
    ...[.042, .091, .166].map((at, i) => thud(at, 126 + i * 28, .056 - i * .011, .12))),
  'throw-egg-hit': material(thud(0, 101, .081, .09), friction(0, .055, [230, 840], .125, .001, 4.8),
    bubble(.017, 153, .058, .10), bubble(.058, 97, .024, .088)),
  'throw-cake-hit': material(thud(0, 87, .093, .13), friction(.006, .109, [145, 630], .101, .007, 3.1),
    bubble(.029, 101, .04, .13)),
  'throw-beer-hit': material(thud(0, 148, .084, .115), friction(0, .068, [270, 1540], .101, .001, 4.7),
    crystal(.018, 633, .047, .10), crystal(.043, 812, .033, .095), bubble(.036, 148, .04, .14)),
  'throw-hammer-hit': material(...strike(0, .26, 82, .15, 750), thud(.019, 132, .087, .19),
    friction(.014, .12, [68, 490], .16, .002, 4.2)),
  'throw-slipper-hit': material(wood(0, 178, .089, .07), friction(0, .061, [160, 850], .151, .001, 4.9),
    friction(.083, .072, [130, 555], .041, .005, 3)),
  'rapid-burst': material(...[0, .027, .054].flatMap((at, i) => [
    ...strike(at, .045, 117 + i * 10, .086, 560),
    friction(at, .026, [210, 960], .11 - i * .013, .001, 5.5),
  ])),
  'drift-heart': material(pluck(.02, 196, .059, .24), pluck(.13, 261.63, .048, .29), bell(.33, 392, .031)),
  'drift-soul': material(breath(0, 98, .064, .75), breath(.13, 146.83, .045, .63),
    passage(.05, .69, .082, 470, 140), crystal(.46, 297, .030, .32)),
  'fx-ice': material(friction(0, .033, [1400, 5200], .103, .0008, 5), ...strike(0, .095, 380, .081, 4750),
    crystal(.022, 1490, .043, .088), crystal(.064, 1181, .032, .089)),
  'fx-poison': material(bubble(0, 81, .078, .118), bubble(.045, 113, .063, .136), bubble(.111, 173, .067, .111),
    friction(.048, .087, [170, 910], .081, .009, 2.4)),
  'fx-lightning': material(friction(0, .025, [750, 5800], .23, .0007, 6), ...strike(0, .17, 76, .123, 1750),
    ...[.028, .059, .071].map(at => friction(at, .020, [1300, 7100], .117, .0007, 6))),
  'fx-earth': material(...[0, .084, .176].flatMap((at, i) => strike(at, .27, 43 + i * 7, .129 - i * .024, 510)),
    friction(.028, .31, [32, 246], .28, .012, 2.5, 18)),
  'fx-gold': material(bell(0, 587, .059), bell(.056, 880, .052), bell(.111, 1175, .051)),
  'fx-mark': material(wood(0, 792, .043), crystal(.016, 759, .05, .18)),
  'fx-curse': material(breath(0, 111, .062, .33), breath(.02, 147, .049, .30), breath(.060, 153, .037, .30)),
  'fx-chain': material(metal(0, 953, .091, .18), metal(.032, 762, .078, .17), metal(.084, 1028, .065, .19),
    wood(.118, 491, .031)),
  'fx-mute': material(wood(0, 490, .057, .050), wood(.023, 293, .053, .049)),
  'fx-cunning': material(pluck(0, 280, .055, .13), pluck(.068, 332, .057, .13), pluck(.124, 297, .071, .15)),
  'fx-skill': material(breath(0, 224, .046, .17), breath(.038, 333, .039, .18), thud(.096, 136, .061, .164)),
  'fx-shift': material(breath(0, 291, .043, .22), crystal(.079, 641, .046, .13), crystal(.131, 741, .027, .13)),
  'fx-dice': material(...[0, .037, .081, .117, .161, .213].map((at, i) =>
    wood(at, [709, 541, 677, 820, 511, 594][i], [.052, .065, .047, .050, .036, .040][i]))),
  'fx-guard': material(...strike(0, .098, 245, .091, 3350), metal(.008, 872, .039, .078)),
  'fx-handoff-sword': material(friction(.015, .27, [610, 2450], .042, .045, 2.2),
    metal(.064, 1137, .056, .28), metal(.102, 1533, .021, .24)),
  'fx-handoff-shield': material(friction(.018, .22, [230, 1290], .033, .035, 2.4),
    wood(.09, 260, .038, .09), metal(.11, 472, .044, .24)),
  'dagger-unsheathe': material(friction(0, .23, [160, 1150], .17, .018, 2.2),
    friction(.041, .114, [410, 1450], .085, .021, 3.6), wood(.108, 255, .035, .077), metal(.132, 315, .028, .14)),
  'dagger-glint': material(bell(0, 508, .048), crystal(.012, 393, .022, .16)),
  'portal-open': material(passage(0, .56, .075, 145, 470), breath(.13, 184, .045, .43), crystal(.23, 311, .034, .33)),
  'portal-settle': material(thud(0, 118, .025, .09), crystal(.036, 392, .031, .23)),
  'earth-rush': material(passage(0, .084, .10, 620, 245), friction(.004, .073, [220, 1050], .065, .012, 2.2)),
  'rappel-slide': material(friction(0, .38, [180, 635], .14, .065, 2.2),
    wood(.042, 162, .025, .09), friction(.23, .15, [275, 840], .078, .019, 1.9)),
  'camera-shutter': material(wood(0, 187, .049, .037), friction(.005, .044, [320, 990], .083, .003, 5),
    wood(.033, 232, .033, .027), friction(.034, .032, [265, 735], .054, .002, 4)),
  'scythe-rush': recording(scytheRush),
  'scythe-impact': recording(scytheImpact),
  'glass-window-break': recording(windowRecording),
  'unit-turn-down': material(friction(0, .105, [260, 920], .095, .006, 2.8), thud(.065, 142, .072, .077)),
  'beast-growl': material(passage(0, .48, .062, 190, 90),
    breath(.025, 103, .104, .39), friction(.027, .42, [115, 425], .13, .065, 2.8, 24),
    resonance(.045, .36, 61, .095, [[1, .9, 3.2], [2, .53, 5], [3, .23, 8]]), thud(.17, 83, .029, .15)),
  'card-burn': material(friction(0, .35, [135, 695], .22, .023, 1.8, 15),
    ...[.035, .080, .148].map((at, i) => friction(at, .042, [550, 1700], .074 - i * .013, .001, 4.9))),
  'black-hole-pull': material(
    passage(0, 2.15, .16, 1400, 190),
    breath(.08, 48, .097, 2.05), breath(.44, 71, .052, 1.57),
    { ...passage(.48, 1.45, .076, 1240, 105), pan: -.56 },
    { ...passage(.66, 1.4, .076, 840, 88), pan: .56 },
  ),
  'black-hole-close': material(...strike(0, .42, 48, .14, 660), passage(.024, .43, .14, 940, 55)),
  'mordred-cut': material(...bladePass(0, .103, .232), ...strike(0, .125, 140, .111, 3500)),
  'mordred-break': material(
    ...strike(0, .38, 49, .245, 1560),
    ...strike(.013, .19, 116, .132, 980),
    friction(0, .035, [970, 6700], .31, .0007, 5.3),
    friction(.026, .48, [37, 210], .23, .016, 2.5, 20),
    ...mordredFragments.flatMap(({ at, pan, pitch, gain }) => [
      { ...friction(at, .029, [1290, 6500], gain * 1.2, .0009, 4.8), pan },
      { ...crystal(at + .004, pitch, gain, .095), pan },
    ]),
  ),
}

export const lotteryRevealSamples = {
  card: material(paper(0, .13, .14), ...paperTap(.11, 420, .043)),
  box: material(wood(0, 245, .055), friction(.09, .43, [140, 540], .061, .12, 2.4),
    metal(.48, 340, .082, .14), wood(.56, 205, .065), crystal(.65, 494, .042, .26)),
  skin: material(...[247, 392, 523, 659, 784, 1047].map((pitch, index) =>
    bell(index * .085, pitch, .045 - index * .004))),
}

const rendered = new WeakMap<Sample, AudioBuffer>()
export function soundBuffer(sample: Sample, context: BaseAudioContext) {
  let buffer = rendered.get(sample)
  if (!buffer) { buffer = sample.render(context); rendered.set(sample, buffer) }
  return buffer
}

