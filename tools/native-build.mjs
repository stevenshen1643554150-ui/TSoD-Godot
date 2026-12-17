import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, relative } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { build } from 'vite'
import { readJson, readReleaseState, releaseDirectory } from './online-release-state.mjs'
import { prepareNativeThemes } from './native-theme-assets.mjs'
import { cleanArtCrops } from './localArtCrops.mjs'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const project = join(root, 'native-client')
export const sdk = join(root, 'node_modules', '.vite', 'native-sdk')
const localGodot = join(sdk, 'Godot_v4.8-stable_win64_console.exe')
const macGodot = '/Applications/Godot.app/Contents/MacOS/Godot'
export const godot = process.env.TSOD_GODOT ||
  (process.platform === 'win32' && existsSync(localGodot) ? localGodot
    : process.platform === 'darwin' && existsSync(macGodot) ? macGodot : 'godot')

const nativeArtPrefix = '/__tsod_native_source__/'

function nativeArtSources() {
  const artRoot = join(root, '美术', '卡绘').replaceAll('\\', '/') + '/'
  return {
    name: 'tsod-native-art-sources',
    enforce: 'pre',
    load(id) {
      const source = id.replace(/\?url$/, '')
      if (!source.startsWith(artRoot) || !/\.(png|jpe?g|webp|avif)$/i.test(source)) return
      return 'export default ' + JSON.stringify(nativeArtPrefix + relative(root, source).replaceAll('\\', '/'))
    },
  }
}

export async function prepareNativeGame(outDir, { onlineReleaseDirectory, onlineReleaseContent } = {}) {
  const active = readReleaseState('active')
  const selected = onlineReleaseDirectory ?? (!onlineReleaseContent && active && releaseDirectory(active.id))
  const published = onlineReleaseContent ?? (selected && readJson(join(selected, 'content.json')))
  const shipping = !!(onlineReleaseDirectory || onlineReleaseContent)
  const registered = !shipping && readReleaseState('skin-registration-draft')?.registration
  const savedChallenges = shipping ? undefined : readReleaseState('challenge-drafts')
  const plaza = (!shipping && readReleaseState('plaza-draft')?.layout) || published?.plaza
  const challenges = savedChallenges ?? { levels: published?.challenges ?? [], pages: published?.challengePages }
  const release = published ? Object.fromEntries([
    'id', 'version', 'decks', 'times', 'crops', 'restrictions', 'deckTools', 'matchRewards', 'missionRewards', 'effectAssignments', 'cardText', 'plaza', 'activity', 'arenaTrainingOpen',
  ].map(key => [key, published[key]])) : undefined
  const localCrops = !shipping && readJson(join(root, 'art-crops.local.json'))
  const define = { __TSOD_NATIVE_CHALLENGES__: JSON.stringify(challenges) }
  if (localCrops) {
    const crops = Object.fromEntries(['units', 'skins', 'cards'].map(scope => [
      scope, cleanArtCrops(scope, localCrops[scope], false),
    ]))
    define.__TSOD_NATIVE_ART_CROPS__ = JSON.stringify(crops)
    if (release) release.crops = crops
  }
  if (plaza) define.__TSOD_NATIVE_PLAZA__ = JSON.stringify(plaza)
  if (release) define.__TSOD_RELEASE_CONTENT__ = JSON.stringify({ ...release,
    skins: registered?.skins ?? published.skins, removedSkinIds: registered?.removedIds ?? published.removedSkinIds,
    skinOrder: registered?.order ?? published.skinOrder,
  })
  await build({ root, mode: 'native', logLevel: 'error', plugins: [nativeArtSources()], ssr: { noExternal: true },
    define, build: {
    ssr: join(project, 'host.mjs'), outDir, emptyOutDir: true, copyPublicDir: false,
    rollupOptions: { output: { entryFileNames: 'training.mjs' } },
  } })
  const { artwork, artworkFraming, artworkDefaultFraming, originalCardArtwork, projectileArtwork, texturedBattleArtwork, battleArtworkTiming, keywordBadgeArtwork, keywordAuraArtwork, plazaIconArtwork, battleIconArtwork, englishMessages, startTrainingServer, developmentChallengeFixture, developmentReleaseDefaults, battleSamples, clickSamples, handBrushSample, rewindVoices, sweepVoices, synthesizedBattleSounds, battleSoundLabels, clickSoundLabels,
    lotteryRevealSamples, roundTableSamples, fourSymbolSamples, arenaReelLatchSample, matchFormatSwitchSamples, checkSharedReleaseExtras, organizePlazaLayout, skinClassification } =
    await import(pathToFileURL(join(outDir, 'training.mjs')).href)
  const outputArt = join(project, 'generated', 'art')
  await mkdir(outputArt, { recursive: true })
  await writeFile(join(outputArt, 'english.json'), JSON.stringify(englishMessages))
  await writeFile(join(outputArt, 'artwork-framing.json'), JSON.stringify(artworkFraming))
  await writeFile(join(outputArt, 'artwork-default-framing.json'), JSON.stringify(artworkDefaultFraming))
  await writeFile(join(outputArt, 'battle-artwork-timing.json'), JSON.stringify(battleArtworkTiming))
  const assetPath = url => url?.startsWith(nativeArtPrefix) ? join(root, url.slice(nativeArtPrefix.length))
    : url?.startsWith('/legacy-cards/') ? join(root, 'public', url.split('?')[0]) : undefined
  const artworkVersion = 'battle-art-768-v1'
  const artworkVersionPath = join(outputArt, 'artwork-version.json')
  const regenerateArt = readJson(artworkVersionPath) !== artworkVersion
  const artEntries = Object.entries(artwork)
  for (let offset = 0; offset < artEntries.length; offset += 4) {
    await Promise.all(artEntries.slice(offset, offset + 4).map(async ([id, url]) => {
      const source = assetPath(url)
      if (!source || !existsSync(source)) return
      const destination = join(outputArt, id + '.webp')
      const previous = await stat(destination).catch(() => undefined)
      if (regenerateArt || !previous || previous.mtimeMs < (await stat(source)).mtimeMs) {
        await sharp(source).resize(768, 768, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 92 }).toFile(destination)
      }
    }))
  }
  await writeFile(artworkVersionPath, JSON.stringify(artworkVersion))
  const originalArt = [...Object.entries(originalCardArtwork), ...Object.entries(artwork).filter(([id]) => id.startsWith('skin-'))]
  for (let offset = 0; offset < originalArt.length; offset += 4) {
    await Promise.all(originalArt.slice(offset, offset + 4).map(async ([id, url]) => {
      const source = assetPath(url)
      if (!source || !existsSync(source)) return
      const destination = join(outputArt, 'original-' + id + '.webp')
      const previous = await stat(destination).catch(() => undefined)
      if (!previous || previous.mtimeMs < (await stat(source)).mtimeMs) {
        await sharp(source).webp({ quality: id.startsWith('skin-') ? 94 : 90, effort: 3 }).toFile(destination)
      }
    }))
  }
  const theme = join(root, '美术', '界面', '次元召唤科幻风')
  const visuals = [
    ['battlefield', join(theme, '战场背景.jpg'), 1920],
    ['battle-card-back', join(project, 'card_back.svg'), 180],
    ['unit-frame', join(theme, '随从装甲框.svg'), 256],
    ['avatar', join(root, '美术', '卡绘', '牌手皮肤', '史蒂文.png'), 128],
    ['opponent-avatar', join(root, '美术', '卡绘', '牌手皮肤', '扎克.png'), 128],
    ['plaza-games', join(root, 'src', 'ui', 'assets', 'plaza-map', 'game-hall.webp'), 1600],
    ['plaza-square', join(root, '美术', '界面', '联机广场', 'sci-fi.jpg'), 1600],
  ]
  for (const [folder, names] of [['lobby-covers', ['start-game', 'plaza']],
    ['mode-covers', ['training', 'casual', 'ranked', 'arena', 'event', 'tutorial', 'challenge']],
    ['match-formats', ['1v1', '2v2']]]) {
    for (const name of names) visuals.push(['cover-' + name, join(root, 'src', 'ui', 'assets', folder, name + '.png'), 1120])
  }
  visuals.push(['plaza-edge-exit', join(root, 'src', 'ui', 'assets', 'plaza-map', 'edge-exit.webp'), 380])
  for (const [id, source, width] of visuals) {
    const destination = join(outputArt, id + '.webp')
    const previous = await stat(destination).catch(() => undefined)
    if (!previous || previous.mtimeMs < (await stat(source)).mtimeMs) {
      await sharp(source).resize({ width, withoutEnlargement: true }).webp({ quality: 88 }).toFile(destination)
    }
  }
  await prepareNativeThemes(root, outputArt)
  await writeFile(join(outputArt, 'battle-icons.json'), JSON.stringify(battleIconArtwork))
  const armor = await readFile(join(theme, '随从装甲框.svg'), 'utf8')
  const variants = { opposing: [136, 0.68], dormant: [78, 0.65], undeployed: [0, 0.3] }
  const effects = await Promise.all(Object.entries(variants).map(async ([name, [rotation, saturation]]) => {
    const filtered = armor.replace(/(<svg[^>]*>)([\s\S]*)<\/svg>/,
      '$1<defs><filter id="tint" color-interpolation-filters="sRGB"><feColorMatrix type="hueRotate" values="' + rotation +
      '"/><feColorMatrix type="saturate" values="' + saturation + '"/></filter></defs><g filter="url(#tint)">$2</g></svg>')
    return [name, (await sharp(Buffer.from(filtered), { density: 192 }).webp({ lossless: true }).toBuffer()).toString('base64')]
  }))
  await writeFile(join(outputArt, 'battle-armor.json'), JSON.stringify(Object.fromEntries(effects)))
  const strip = sharp(join(root, 'src', 'ui', 'presentation', 'throws.webp'))
  const { width, height } = await strip.metadata()
  const cellWidth = width / 6
  if (!Number.isInteger(cellWidth)) throw Error('Expected six equal cells in throws.webp')
  await Promise.all(Object.entries(projectileArtwork).map(([id, cell]) =>
    strip.clone().extract({ left: cell * cellWidth, top: 0, width: cellWidth, height })
      .webp({ lossless: true }).toFile(join(outputArt, 'fx-' + id + '.webp'))))
  await Promise.all(Object.entries(texturedBattleArtwork).map(([id, svg]) =>
    sharp(Buffer.from(svg), { density: 192 }).resize(400, 400, { fit: 'inside' }).webp({ lossless: true }).toFile(join(outputArt, 'fx-' + id + '.webp'))))
  await Promise.all(Object.entries(keywordBadgeArtwork).map(([id, svg]) =>
    sharp(Buffer.from(svg)).resize(72, 72).webp({ lossless: true }).toFile(join(outputArt, 'keyword-' + id + '.webp'))))
  await Promise.all(Object.entries(keywordAuraArtwork).map(([id, svg]) =>
    sharp(Buffer.from(svg), { density: 192 }).resize(280, 280, { fit: 'inside' }).webp({ lossless: true }).toFile(join(outputArt, 'keyword-aura-' + id + '.webp'))))
  await Promise.all(Object.entries(plazaIconArtwork).map(([id, svg]) =>
    sharp(Buffer.from(svg)).resize(72, 72).webp({ lossless: true }).toFile(join(outputArt, 'plaza-icon-' + id + '.webp'))))
  const outputAudio = join(project, 'generated', 'audio')
  await mkdir(outputAudio, { recursive: true })
  const synth = Object.fromEntries(Object.entries(synthesizedBattleSounds).map(([name, [start, end, length, volume]]) =>
    [name, oscillatorSample([[start, end, volume], [start * 2, end * 2, name === 'virgo-beam' ? .005 : .0025]], length, .02,
      name === 'virgo-beam' ? [175, .0055] : undefined)]))
  const rewind = Object.fromEntries(Object.entries(rewindVoices).map(([name, voice]) =>
    [name, oscillatorSample(voice.notes, voice.length, voice.attack, voice.noise)]))
  const prefix = (tag, sounds) => Object.fromEntries(Object.entries(sounds).map(([name, sample]) => [tag + '-' + name, sample]))
  const sweeps = Object.fromEntries(Object.entries(sweepVoices).map(([name, voice]) => [name, sweepSample(voice)]))
  const samples = { ...battleSamples, ...synth, ...rewind, ...prefix('lottery', lotteryRevealSamples),
    ...prefix('round-table', roundTableSamples), ...prefix('four-symbol', fourSymbolSamples), ...prefix('format', matchFormatSwitchSamples),
    ...prefix('ui', clickSamples), ...prefix('sweep', sweeps),
    'arena-latch': arenaReelLatchSample, 'hand-brush': handBrushSample, 'invalid-drop': clickSamples.blocked, click: clickSamples.button }
  const availableSoundLabels = labels => Object.fromEntries(Object.entries(labels).filter(([id]) => id in samples))
  await writeFile(join(outputAudio, 'preview.json'), JSON.stringify({
    战斗结算: availableSoundLabels(battleSoundLabels),
    界面操作: availableSoundLabels(prefix('ui', clickSoundLabels)),
    四象数字博弈: availableSoundLabels(prefix('four-symbol', {
      deal: '发牌', draw: '摸牌', replace: '换牌', discard: '弃牌', claim: '抢牌', win: '胡牌结算', drawnHand: '流局',
    })),
    抽奖: { 'lottery-skin': '抽到牌手皮肤' },
  }))
  await Promise.all(Object.entries(samples).map(([name, sample]) =>
    writeFile(join(outputAudio, name + '.wav'), waveFile(sample))))
  const outputMusic = await prepareNativeMusic(outDir)
  return { startTrainingServer, developmentChallengeFixture, developmentReleaseDefaults, checkSharedReleaseExtras, organizePlazaLayout, skinClassification,
    outputArt, outputAudio, outputMusic, enginePath: join(outDir, 'training.mjs') }
}

async function prepareNativeMusic(outDir) {
  const library = join(root, '音乐音效', '音乐')
  const output = join(project, 'generated', 'music')
  await mkdir(output, { recursive: true })
  const files = (await readdir(library, { recursive: true })).filter(file => /\.(m4a|mp3|wav|ogg)$/i.test(file))
    .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }))
  const tracks = []
  const conversions = []
  for (const [index, path] of files.entries()) {
    const extension = extname(path)
    const name = basename(path, extension)
    const source = join(library, path)
    const file = 'track-' + String(index + 1).padStart(2, '0') + (extension.toLowerCase() === '.m4a' ? '.mp3' : extension.toLowerCase())
    const destination = join(output, file)
    tracks.push({ name, file })
    const previous = await stat(destination).catch(() => undefined)
    if (previous?.size && previous.mtimeMs >= (await stat(source)).mtimeMs) continue
    if (extension.toLowerCase() === '.m4a') conversions.push({ source, output: destination })
    else await copyFile(source, destination)
  }
  if (conversions.length) {
    if (process.platform !== 'win32') {
      for (const job of conversions) {
        const child = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', '-i', job.source, '-b:a', '128k', job.output], { stdio: 'inherit' })
        if ((await once(child, 'exit'))[0] !== 0) throw Error('Native music conversion failed.')
      }
    } else {
      const manifest = join(outDir, 'music-conversion.json')
      await writeFile(manifest, JSON.stringify(conversions))
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', join(root, 'tools', 'native-convert-music.ps1'), '-Manifest', manifest], { windowsHide: true, stdio: 'inherit' })
      if ((await once(child, 'exit'))[0] !== 0) throw Error('Native music conversion failed.')
    }
  }
  await writeFile(join(output, 'playlist.json'), JSON.stringify(tracks))
  return output
}

function oscillatorSample(notes, duration, attack, noise) {
  const rate = 24000
  const length = Math.ceil(rate * duration)
  return { render(context) {
    const sample = context.createBuffer(1, length, rate)
    const channel = sample.getChannelData(0)
    const phases = notes.map(() => 0)
    let random = 7153
    let filtered = 0
    for (let frame = 0; frame < length; frame++) {
      const seconds = frame / rate
      const progress = seconds / duration
      const envelope = Math.min(1, seconds / attack, (duration - seconds) / .097)
      let value = 0
      for (const [index, [start, end, gain]] of notes.entries()) {
        phases[index] += 2 * Math.PI * start * Math.pow(end / start, progress) / rate
        value += Math.sin(phases[index]) * gain
      }
      if (noise) {
        random = (Math.imul(random, 1664525) + 1013904223) >>> 0
        const filter = 1 - Math.exp(-2 * Math.PI * noise[0] / rate)
        filtered += (random / 2147483648 - 1 - filtered) * filter
        value += filtered * noise[1]
      }
      channel[frame] = value * envelope
    }
    return sample
  } }
}

function sweepSample(voice) {
  const rate = 24000
  const duration = 4
  const length = rate * duration
  return { render(context) {
    const sample = context.createBuffer(1, length, rate)
    const channel = sample.getChannelData(0)
    const bands = voice.bands.map(([frequency, resonance, gain]) => {
      const angle = 2 * Math.PI * frequency / rate
      const alpha = Math.sin(angle) / (2 * resonance)
      return { forward: alpha / (1 + alpha), feedback: 2 * Math.cos(angle) / (1 + alpha),
        release: (1 - alpha) / (1 + alpha), gain, last: 0, prior: 0 }
    })
    let random = 7153
    let delayed = 0
    let previous = 0
    let filtered = 0
    const lowPass = 1 - Math.exp(-2 * Math.PI * voice.cutoff / rate)
    for (let frame = 0; frame < length; frame++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      const noise = random / 2147483648 - 1
      const time = frame / rate
      let output = 0
      for (const [index, band] of bands.entries()) {
        const signal = band.forward * (noise - delayed) + band.feedback * band.last - band.release * band.prior
        band.prior = band.last
        band.last = signal
        const churn = index === 1 ? voice.depth * Math.sin(time * Math.PI * 2 * voice.churn) : 0
        output += signal * (band.gain + churn)
      }
      for (const [frequency, gain] of voice.notes) output += gain * Math.sin(time * Math.PI * 2 * frequency)
      delayed = previous
      previous = noise
      filtered += (output - filtered) * lowPass
      channel[frame] = filtered * voice.level * Math.min(1, time / .024, (duration - time) / .028)
    }
    return sample
  } }
}

function waveFile(sample) {
  const pcm = sample.render({ createBuffer(channels, length, rate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length))
    return { data, length, rate, getChannelData: index => data[index] }
  } })
  const channels = pcm.data.length
  const length = pcm.length * channels * 2
  const wav = Buffer.alloc(44 + length)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + length, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(channels, 22)
  wav.writeUInt32LE(pcm.rate, 24)
  wav.writeUInt32LE(pcm.rate * channels * 2, 28)
  wav.writeUInt16LE(channels * 2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(length, 40)
  for (let frame = 0; frame < pcm.length; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const value = Math.max(-1, Math.min(1, pcm.data[channel][frame]))
      wav.writeInt16LE(Math.round(value * (value < 0 ? 32768 : 32767)), 44 + 2 * (frame * channels + channel))
    }
  }
  return wav
}
