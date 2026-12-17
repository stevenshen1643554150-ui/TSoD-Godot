import { startupPreparation } from './ui/battleWarmup'
import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect } from 'react'
import { applyLanguage, useLanguage } from './ui/language'
import { Lobby } from './ui/Lobby'
import { OnlineLobby } from './ui/OnlineLobby'
import { UnitArtProvider } from './ui/unitArt'
import { GameCardArtProvider } from './ui/GameCardArtwork'
import { PlayerSkinCropProvider } from './ui/PlayerSkin'
import { PlayerSkinRegistryProvider } from './ui/PlayerSkinRegistry'
import { installClickSound } from './ui/clickSound'
import { GameConfirmProvider } from './ui/GameConfirm'
import { applyUiTheme } from './ui/themes/uiTheme'
import { initializePerformance, managePerformance } from './ui/performancePolicy'
import { StartupLoading } from './ui/StartupLoading'
import { MusicPlayerProvider } from './ui/MusicPlayer'
import './ui/game.css'
import './ui/lobby.css'
import './ui/presentation/battle-effects.css'
import './ui/unit-art.css'
import './ui/themes/appearance.css'
import './ui/themes/sci-fi/theme.css'
import './ui/themes/sci-fi/frames.css'
import './ui/themes/cute.css'
import './ui/themes/armored.css'
import './ui/themes/paper.css'
import './ui/themes/illustrated.css'
import './ui/themes/illustrated-palettes.css'
import './ui/themes/seasonal-palettes.css'
import './ui/themes/city-palettes.css'
import './ui/themes/collection-frames.css'
import './ui/themes/reading.css'
import './ui/startup.css'
import './ui/music-player.css'
import './ui/phone.css'
import './ui/player-viewport.css'
import './ui/battle-table.css'
import './ui/lobby-plaza-surfaces.css'
import './ui/lobby-subpages.css'
import './ui/themes/control-depth.css'
import './ui/themes/hall-scenes.css'
import './ui/themes/dimension.css'

const root = document.getElementById('root')!
applyUiTheme()
initializePerformance()
const online = import.meta.env.MODE === 'online'
applyLanguage(online)
installClickSound(root)

const canSelectText = (target: EventTarget | null) => target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input:not([readonly]), textarea:not([readonly])'))
document.addEventListener('selectstart', event => { if (!canSelectText(event.target)) event.preventDefault() })
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && !canSelectText(event.target)) event.preventDefault()
})

function GameRoot() {
  useEffect(managePerformance, [])
  useEffect(startupPreparation, [])
  const language = useLanguage()
  useLayoutEffect(() => applyLanguage(online), [language])
  const game = <MusicPlayerProvider><GameConfirmProvider>{online ? <OnlineLobby />
    : <UnitArtProvider><GameCardArtProvider><PlayerSkinRegistryProvider><PlayerSkinCropProvider><Lobby /></PlayerSkinCropProvider></PlayerSkinRegistryProvider></GameCardArtProvider></UnitArtProvider>}
  </GameConfirmProvider></MusicPlayerProvider>
  return online ? <StartupLoading online>{game}</StartupLoading> : game
}

createRoot(root).render(<GameRoot />)
