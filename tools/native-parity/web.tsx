import { createRoot } from 'react-dom/client'
import { Battle } from '../../src/ui/App'
import { Lobby } from '../../src/ui/Lobby'
import { LocalTeamBattle } from '../../src/ui/LocalTeamBattle'
import { GameConfirmProvider } from '../../src/ui/GameConfirm'
import { GameCardArtProvider } from '../../src/ui/GameCardArtwork'
import { MusicPlayerProvider } from '../../src/ui/MusicPlayer'
import { UnitArtProvider } from '../../src/ui/unitArt'
import { PlayerSkinCropProvider } from '../../src/ui/PlayerSkin'
import { applyUiTheme } from '../../src/ui/themes/uiTheme'
import { applyLanguage } from '../../src/ui/language'
import { QuickSettingsButton } from '../../src/ui/AudioSettings'
import { battleCatalog, sampleDeck } from '../../src/data/collection'
import { createMatch, createOpeningMatch, createTeamMatch, event, legalActions, resolve } from '../../src/engine/game'
import { type PlayerId } from '../../src/engine/events'
import { describeCard, describeOpening, projectBoard } from '../../native-client/boardProjection'
import { battleLog } from '../../native-client/log'
import { handPlayHighlight } from '../../src/ui/handPlayHighlight'
import { forecastPosition } from '../../src/engine/positionForecast'
import { teamSeatLabels } from '../../src/engine/teamBattle'
import { displayBattlePlayerName } from '../../src/ui/displayNames'
import { aiPlayerName } from '../../src/ui/playerSkins'
import { roundNumber } from '../../src/engine/model'
import { projectOnlineGame, projectSpectatorOpening } from '../../src/online/projection'
import 'virtual:desktop-parity-styles'

const query = new URLSearchParams(location.search)
const team = query.get('mode') === 'team'
const lobby = query.get('mode') === 'lobby'
const theme = query.get('theme') ?? 'sci-fi'
const openingFixture = query.get('opening')
const watchingOpening = openingFixture?.startsWith('spectator') ?? false
const fullOpening = openingFixture === 'spectator-full'
const skins = { p1: 'Steven', p2: 'Lisa', p3: 'Daniel', p4: 'Nico' }
const controllers = { p1: 'human', p2: 'ai', p3: 'ai', p4: 'ai' } as const
const playerNames = Object.fromEntries(Object.entries(skins).map(([id, skin]) => {
  const seat = id as PlayerId
  const ai = controllers[seat] === 'ai'
  const name = team ? teamSeatLabels[seat] : ai ? aiPlayerName(skin) : '史蒂文'
  return [seat, displayBattlePlayerName(name, skin, undefined, team && ai)]
})) as Record<PlayerId, string>
const names = { ...playerNames, draw: '平局' }
const decks = { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }
const state = team ? createTeamMatch(battleCatalog, decks, 12, !!openingFixture, undefined, true)
  : openingFixture ? createOpeningMatch(battleCatalog, decks, 12, { firstSeat: 'p1', groupedOpening: true })
  : createMatch(battleCatalog, decks, 12)
const seats: PlayerId[] = team ? ['p1', 'p2', 'p3', 'p4'] : ['p1', 'p2']
if (!openingFixture) {
  for (const seat of seats) {
    const player = state.players[seat]
    player.health -= seat === 'p1' ? 3 : 0
    for (const [index, unit] of player.units.entries()) if (seat === 'p1' || index !== 1) unit.status = 'ALIVE'
  }
  for (const seat of seats) resolve(state, battleCatalog, [event('ROLL_DICE', seat)])
  resolve(state, battleCatalog, [event('DEAL_DAMAGE', 'p1', state.players.p1.units[0].id,
    [state.players.p2.units[0].id, 'p2'], { amount: 1, damageSource: 'SKILL_DAMAGE' })])
  for (const seat of seats) state.players[seat].image = { card: { id: seat + '-parity-image', definitionId: 'classic-09' }, durability: 3 }
}
localStorage.setItem('tsod.ui-theme', theme)
applyUiTheme()
applyLanguage(false)
const audience = watchingOpening ? projectSpectatorOpening(state, fullOpening ? 'full' : team ? 'public' : 'p1') : undefined
const projected = watchingOpening ? projectOnlineGame(state) : state
const board = projectBoard(projected, { viewer: 'p1', names, blind: watchingOpening, revealTeammateHand: true, avatars: Object.fromEntries(
  seats.map(seat => [seat, 'skin-' + skins[seat]])) })
const noop = () => {}
const tools = <QuickSettingsButton open={noop} />
// Only the capture server substitutes the starting position. Local controllers, visibility, and UI
// all run through the same component branch as the normal training entry.
if (team) Object.defineProperty(window, Symbol.for('tsod.desktopParity.localTeamState'), { value: state })
if (lobby) localStorage.setItem('dimension-summon.economy.v1', JSON.stringify({ profile: { nickname: 'QA', onboarding: 'complete' } }))
const saved = { ...sampleDeck, id: 'desktop-parity', name: '训练套牌', skin: 'Steven' }
const view = lobby ? <Lobby /> : team && watchingOpening ? <LocalTeamBattle catalog={battleCatalog} speed="off" onExit={noop} headerControls={tools}
  remote={{ view: { game: projected, seat: 'p1', spectator: true, spectatorOpening: audience, mode: 'casual',
    spectatorOpeningVisibility: fullOpening ? 'full' : undefined,
    revision: 1, names, skins, controllers, actions: [], serverTime: 0, introUntil: 0 }, send: noop, sending: false }} />
  : team ? <LocalTeamBattle catalog={battleCatalog} speed="off" onExit={noop} headerControls={tools}
  setup={{ seed: 12, controllers, skins, decks: { p1: saved, p2: saved, p3: saved, p4: saved } }} />
  : <Battle catalog={battleCatalog} newMatch={() => state} mode="local" hiddenLogTypes={[]} seats={controllers}
    animationSpeed="off" skins={skins} onExit={noop} localPlayer={{ seat: 'p1', nickname: names.p1 }} headerControls={tools}
    spectator={watchingOpening ? { title: '观战', game: projected, opening: audience, viewer: 'p1', exitLabel: '返回广场' } : undefined} />
createRoot(document.getElementById('root')!).render(
  <MusicPlayerProvider><GameConfirmProvider><UnitArtProvider><GameCardArtProvider><PlayerSkinCropProvider>
    {view}
  </PlayerSkinCropProvider></GameCardArtProvider></UnitArtProvider></GameConfirmProvider></MusicPlayerProvider>)

await document.fonts.ready
for (let frame = 0; frame < 120 && !document.querySelector(lobby ? '[data-home-entry]' : openingFixture ? '.opening-hand-offers' : '[data-battle-anchor]'); frame++) {
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}
await Promise.all([...document.images].map(img => img.decode().catch(() => undefined)))
for (let frame = 0; frame < 110 && document.querySelector('.turn-notice'); frame++) {
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}
const boxes: Record<string, unknown> = {}
const header: Record<string, number[]> = {}
const headerSelectors = {
  masthead: '.masthead', brand: '.masthead .wordmark', turn: '.masthead .turn', forecast: '.masthead .position-meter',
  exit: '.masthead :is(.battle-exit, .team-battle-exit)', keywords: '.masthead .battle-keywords',
  speeds: '.masthead .animation-speed-control', clock: '.masthead .clock-toggle', surrender: '.masthead .surrender-button',
  music: '.masthead .music-player-trigger', settings: '.masthead button[aria-label="游戏设置"]',
}
for (const [key, selector] of Object.entries(headerSelectors)) {
  const box = document.querySelector(selector)?.getBoundingClientRect()
  if (box?.width && box.height) header[key] = [box.x, box.y, box.width, box.height]
}
const tabletop = document.querySelector(team ? '.team-battlefield' : '.battle-layout')
if (tabletop) {
  const top = tabletop.getBoundingClientRect().y + Number.parseFloat(getComputedStyle(tabletop, '::before').top)
  if (Number.isFinite(top)) header.tabletop = [0, top, 0, 0]
}
const headerOrder = Object.keys(header)
  .filter(key => !['masthead', 'brand', 'turn', 'forecast', 'tabletop'].includes(key))
  .sort((a, b) => header[a][0] - header[b][0])
const typography: Record<string, unknown> = {}
for (const [anchor, selector] of Object.entries({
  'unit-name': '.team-board-unit-name, .team-unit-info .unit-info strong, .battle-layout .unit-info strong',
  'unit-skills': '.team-unit-info .unit-info small, .battle-layout .unit-info small',
  'end-turn': '.end-turn',
  'energy': '.hero-energy-label',
  'health': '.hero-life-label',
})) {
  const element = [...document.querySelectorAll<HTMLElement>(selector)].find(candidate => candidate.getClientRects().length > 0)
  if (!element) continue
  const style = getComputedStyle(element)
  typography[anchor] = { fontSize: parseFloat(style.fontSize), lineHeight: parseFloat(style.lineHeight) || null, weight: style.fontWeight }
}
for (const [anchor, selector] of Object.entries({
  'home-title': '.lobby-hero h1', missions: '.lobby-missions', 'start-game': '[data-home-entry="play"]',
  plaza: '[data-home-entry="plaza"]', builder: '[data-home-entry="builder"]', draw: '[data-home-entry="lottery"]',
  backpack: '[data-home-entry="backpack"]', replay: '[data-home-entry="replay"]', settings: '[data-home-entry="settings"]',
})) {
  const box = document.querySelector(selector)?.getBoundingClientRect()
  if (box?.width && box.height) boxes[anchor] = [box.x, box.y, box.width, box.height]
}
for (const node of document.querySelectorAll<HTMLElement>('[data-battle-anchor]')) {
  const box = node.getBoundingClientRect()
  if (box.width > 0 && box.height > 0) boxes[node.dataset.battleAnchor!] = [box.x, box.y, box.width, box.height]
}
for (const seat of seats) for (const [index, lane] of ['left', 'middle', 'right'].entries()) {
  const nativeAnchor = seat + ':lane:' + lane
  const webAnchor = state.players[seat].units[index].id
  if (boxes[webAnchor]) boxes[nativeAnchor] = boxes[webAnchor]
}
for (const [anchor, selector] of Object.entries({
  'end-turn': '.end-turn', 'turn-clock': '.turn-clock', 'removed-zone': '.removed-zone', 'event-log': '.log ol, .team-log ol',
})) {
  const box = document.querySelector(selector)?.getBoundingClientRect()
  if (box?.width && box.height) boxes[anchor] = [box.x, box.y, box.width, box.height]
}
const actions = legalActions(state, battleCatalog).flatMap((action, index) => action.type === 'END_TURN'
  ? [{ type: action.type, label: '结束回合', index, cost: 0 }]
  : action.type === 'PLAY_CARD' ? [{ type: action.type, label: '使用', source: action.cardId, index, cost: 0 }] : [])
const openingActions = !watchingOpening && openingFixture ? legalActions(state, battleCatalog).flatMap((action, index) =>
  action.type === 'REDRAW_OPENING' || action.type === 'KEEP_OPENING' ? [{ type: action.type, group: action.group, label: '', index, cost: 0 }] : []) : []
const playVerdicts = Object.fromEntries(state.players.p1.hand.map(card => [card.id, { highlight: handPlayHighlight(state, battleCatalog, card) }]))
await fetch('/__native_parity_fixture', { method: 'POST', body: JSON.stringify({ board, boxes, typography, theme,
  actions: openingFixture ? openingActions : actions, playVerdicts, lobby, openingFixture,
  opening: !watchingOpening && describeOpening(state.opening?.offers?.p1),
  teamOpening: !watchingOpening && team && describeOpening(state.opening?.offers?.p3),
  spectatorOpening: audience && Object.fromEntries(Object.entries(audience).map(([id, entry]) => [id, {
    ...entry, groups: entry.groups.map(group => ({ ...group, cards: group.cards?.map(describeCard) })),
  }])),
  openingSeats: document.querySelectorAll('.opening-hand-offers').length,
  openingFaces: document.querySelectorAll('.opening-hand-group .card[data-card-tone]').length,
  header, headerOrder, controllers, round: roundNumber(state), turn: state.turn,
  forecast: team ? undefined : forecastPosition(state, battleCatalog, 'p1'),
  log: battleLog(state, battleCatalog, [], 'p1', names),
  active: state.active, team, text: document.querySelector('.game')?.textContent?.slice(0, 180),
  assets: document.images.length, matched: document.querySelectorAll('.unit-card').length }) })
