import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { localReplayStorage } from './tools/localReplayStorage.mjs'
import { localArtCrops } from './tools/localArtCrops.mjs'
import { localOnlinePublisher } from './tools/localOnlinePublisher.mjs'
import { artworkPreviews } from './tools/artworkPreviews.mjs'
import { readJson } from './tools/online-release-state.mjs'

export default defineConfig(({ mode, isSsrBuild }) => {
  const config = mode === 'online' && process.env.TSOD_BUILD_RELEASE_CONFIG
  const { challenges = [], challengePages, aiExperience, ...content } = config ? readJson(config) : {}
  const legacyArtRoot = new URL('./public/legacy-cards/', import.meta.url)
  const legacyArtFiles = readdirSync(legacyArtRoot, { recursive: true })
    .filter(path => /\.png$/i.test(path)).map(path => path.replaceAll('\\', '/'))
  const legacyArtVersions = mode === 'online' && !isSsrBuild ? Object.fromEntries(legacyArtFiles.map(file => {
    const url = new URL(file.split('/').map(encodeURIComponent).join('/'), legacyArtRoot)
    return [file, createHash('sha256').update(readFileSync(url)).digest('hex').slice(0, 20)]
  })) : {}
  return {
    define: { __TSOD_LEGACY_ART__: JSON.stringify(legacyArtFiles), __TSOD_LEGACY_ART_VERSIONS__: JSON.stringify(legacyArtVersions),
      ...(config && { __TSOD_RELEASE_CONTENT__: JSON.stringify(content),
      ...(isSsrBuild && { __TSOD_RELEASE_CHALLENGES__: JSON.stringify(challenges),
        ...(aiExperience && { __TSOD_AI_EXPERIENCE__: JSON.stringify(aiExperience) }),
        ...(challengePages && { __TSOD_RELEASE_CHALLENGE_PAGES__: JSON.stringify(challengePages) }) }) }) },
    plugins: [...(isSsrBuild ? [] : [artworkPreviews()]), localReplayStorage(), localArtCrops(), ...(mode === 'online' ? [] : [localOnlinePublisher()])],
    optimizeDeps: { entries: ['index.html'] },
    server: { watch: { ignored: [
      /(?:^|[\\/])(?:\.launcher|card-studio|official-site|online-releases|server-updates|update-baseline|player-accounts|replays|dist-online|dist-online-server|dist-player-client|dist-native)(?:[\\/]|$)/,
      '**/art-crops.local.json', '**/art-crops.local.json.*.tmp',
    ] },
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server-updates/**', '**/dist-native/**'] } },
  }
})
