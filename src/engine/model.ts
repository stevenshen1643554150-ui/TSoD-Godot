import type { CapitalGate, CapitalRule } from './capitalEffects'
import type { GodsGate, GodsRule } from './godsEffects'
import type { DiceSize } from './dice'
import type { DuelPlayerId, EventState, EventType, GameEvent, NumericEventType, PlayerId, TriggerStage, SeatMap } from './events'
import type { PendingView } from './view'
import type { KnightRule } from './knightEffects'
import type { StarRule } from './starEffects'
import type { PotatoRule } from './potatoEffects'

export const lanes = ['left', 'middle', 'right'] as const
export const handLimit = 7
export type Lane = typeof lanes[number]
export const laneName: Record<Lane, string> = { left: '左', middle: '中', right: '右' }
export const commands = ['PLAY_CARD', 'ATTACK', 'SWAP', 'ENTER'] as const
export type Command = typeof commands[number]
export type CostSource = Command | 'EARLY_WAKE' | 'ACTIVE_SKILL' | 'ACTIVE_IMAGE' | 'CARD_EFFECT' | 'PASSIVE_EFFECT' | 'PASS_CARD' | 'OTHER'
export type DamageSource = 'ATTACK_DAMAGE' | 'SKILL_DAMAGE' | 'CARD_DAMAGE'
export type UnboundedStat = 'infinite' | 'zero'
export const statLabel = (value: number): number | '∞' => value === Infinity ? '∞' : value
export const futiyaBattleSkin = '芙提雅'
export const futiyaBattleSkinName = '军官芙提雅'

export type Effect = {
  handler: string
  amount?: number
  target?: 'self' | 'opponent' | 'source' | 'selected' | 'eventSource' | 'eventTarget'
  credit?: 'player'
  stats?: { attack: number; health: number; permanent?: boolean; untilDeath?: boolean;
    infiniteAttack?: 'gain' | 'lose'; infiniteHealth?: 'gain' | 'lose' }
  followUp?: Effect
  recurring?: true
  operation?: 'add' | 'multiply' | 'set'
  definitions?: readonly string[]
  replacements?: Partial<Record<Lane, string>>
  diceSize?: DiceSize
  skinId?: string
  skinName?: string
  cardType?: CardDefinition['type']
  pack?: string
  rule?: KnightRule
  star?: StarRule
  potato?: PotatoRule
  gods?: GodsRule
  capital?: CapitalRule
  avalon?: import('./avalonEffects').AvalonRule
  wulin?: import('./wulinEffects').WulinRule
}
export type Trigger = {
  scope: 'any' | 'owner' | 'opponent'
  targetScope?: 'owner' | 'opponent'
  energySource?: CostSource
  playedType?: CardDefinition['type']
  derivedPlay?: boolean
  attackDamage?: boolean
  diceFace?: number
  forPlayerOnly?: boolean
  perTurn?: number
  selfTarget?: boolean
  positiveValue?: boolean
  godsGate?: GodsGate
  capitalGate?: CapitalGate
  dormantSource?: boolean | 'selfWake'
  eligible?: 'enemyUnitDamage' | 'paidCard' | 'handGap' | 'pendingDamage' | 'otherAlliedDamage' | 'livingSwapPartner' |
    'selfDamaged' | 'explicitDiscard' | 'opposingAttack' | 'attackKill' | 'selfSwapped' | 'alliedUnitCardOther' | 'enemyLivingUnit' |
    'edgeCard' | 'selfAttacked' | 'nonemptyDeck' | 'otherAlliedDeparture' | 'lethalGuardDamage' | 'remainingEnergy'
  effect: Effect
} & ({ event: NumericEventType; stage: 'numeric' } |
    { event: EventType; stage?: Exclude<TriggerStage, 'numeric'> })
export type Skills = {
  passive?: readonly Trigger[]
  active?: { cost: number; effects: readonly Effect[]; perTurn?: number; perGame?: number; requiresDiscard?: boolean; attackBelowRound?: boolean; useRequiresEnemy?: boolean; requiresImage?: boolean; enemyMayActivate?: boolean; tradeUses?: boolean; minDeckCards?: number; costPerUse?: number }
}
export type UnitDefinition = {
  id: string
  name: string
  baseAttack: number
  baseMaxHealth: number
  baseSleep?: number
  infiniteAttack?: true
  infiniteHealth?: true
  pack?: string
  appearance: 'ember' | 'jade' | 'violet'
  description?: string
  marks?: { limit?: number; onLimit?: readonly Effect[]; followUp?: boolean; retryWhenEligible?: boolean; once?: boolean }
  skills: Skills
  trackSkillActivations?: true
  aura?: 'attackTough' | 'offTurnImmunity' | 'attackStunned' | 'taunt' | 'tauntCunning' | 'healthyOwnerAttackBan' | 'freezePlayBurden' |
    'isolatedFrenzy' | 'firstCardDamage' | 'attackAsDice' | 'deathSkillRepeat' | 'heavyStrike' |
    'guardLowHealth' | 'extraCardDamage' | 'alliedEvade' | 'retainHealthRecord' | 'burdenAttack' | 'phantomDebt' | 'warrenNeighbors' | 'predictMarket' | 'evelynSupport' |
    'vivianeSilence' | 'elaineGrail' | 'morganaCiphers' | 'pietroPlugins' | 'morganPlugins'
  discardAudioThreshold?: number
  derivedOnly?: boolean
}
export type CardDefinition = {
  id: string
  name: string
  pack: string
  type: 'audio' | 'image' | 'cipher' | 'plugin'
  description: string
  artAsset?: string
  effects: readonly Effect[]
  triggers: readonly Trigger[]
  manualCipher?: boolean
  cipherOnOwnTurn?: true
  targetRules: 'none' | {
    side: 'ally' | 'enemy' | 'either' | 'allSeats'
    kind: 'player' | 'unit' | 'character'
    excludeImmune?: boolean
    weakest?: boolean
    ownPlayerOnly?: boolean
    maxSleep?: number
    requiresMarkCounter?: boolean
    capitalDebtThreshold?: boolean
    unitPacks?: readonly string[]
    requiresPlugin?: true
    overcomeThreshold?: true
    unitState?: 'dormant' | 'any' | 'aliveOrUndeployed'
  }
  needsSummonPool?: boolean
  durability?: number | null // null denotes unlimited plugin durability in serialized state.
  active?: { cost: number; effects: readonly Effect[]; perTurn?: number }
  onDraw?: readonly Effect[]
  onViewed?: readonly Effect[]
  onDiscard?: readonly Effect[]
  pluginUpgrade?: string
  noEnergyCost?: true
  noPlayBurden?: true
  derivedOnly?: boolean
  discardUsedAudio?: boolean
  freezeSwapBurden?: boolean
  allyAttackBonus?: number
}
export type Catalog = {
  units: Readonly<Record<string, UnitDefinition>>
  cards: Readonly<Record<string, CardDefinition>>
}
export type EffectOrigin = { kind: 'card' | 'unit'; definitionId: string }
export type Unit = {
  id: string
  definitionId: string
  order: number
  status: 'NOT_DEPLOYED' | 'ALIVE' | 'DORMANT'
  lane: Lane
  baseAttack: number
  baseMaxHealth: number
  baseSleep: number
  permanentAttackModifier: number
  permanentHealthModifier: number
  temporaryAttackModifier: number
  temporaryHealthModifier: number
  lifeStats?: { attack: number; health: number; origins?: EffectOrigin[] }
  currentHealth: number
  infiniteAttack?: UnboundedStat
  infiniteHealth?: true
  healthRecord?: number
  healthAuraModifier?: number
  attacks: number
  extraAttacks?: { turn: number; count: number }
  lastAttackTurn?: number
  attackLockedTurn?: number
  enteredTurn: number | null
  stun: number
  sleep: number
  prudent: boolean
  evade: boolean
  taunt: boolean
  frenzy: boolean
  block?: boolean
  sweep?: boolean
  chain?: boolean
  cunning?: boolean
  keen?: boolean
  tough?: boolean
  cardImmune?: boolean
  silencedUntil?: PlayerId
  silencedThroughTurn?: number
  silencedUntilCleanse?: true
  infiltration?: { playerId: PlayerId; sourceId: string; amount: number }[]
  effectOrigins?: { silence?: EffectOrigin; stun?: EffectOrigin; block?: EffectOrigin; attackLock?: EffectOrigin;
    temporaryStats?: EffectOrigin[]; permanentStats?: EffectOrigin[] }
  marks?: { count: number; limit?: number; thresholdResolved?: true }
  skillUses?: { turn: number; game: number }
  triggerUses?: Record<number, number>
  skillActivations?: number
  sagittariusArtUnlocked?: true
  virgoFinisherArt?: true
  silencedByViviane?: true
  pellinoreKeywords?: { turn: number; sweep: boolean; prudent: boolean }
  taliesinPoems?: string[]
  plugin?: { card: Card; durability: number | null; maxDurability: number | null; guardUses?: { turn: number; count: number } }
  stunnedByPlugin?: true
  silencedByPlugin?: true
}
export type Card = { id: string; definitionId: string; derived?: boolean; phantom?: true; freeEnergy?: true; noPlayBurden?: true; pluginDurability?: number }
// Snapshots made before the derived flag used a dedicated ID for generated cards.
export const isDerivedCard = (card: Card) => card.derived ?? card.id.startsWith('generated-card-')
// Uncertain notes retain the original identity so a matching card can still be deducted when it leaves.
export type DeckNote = { definitionId: string; cardId?: string; uncertain: boolean; public?: true }
export type RemovedCard = { card: Card; owner?: PlayerId }
export type PriorCardUsage = {
  // Pack totals may also include uncategorized plays from older puzzle scenes.
  packs?: Record<string, number>
  byType?: Record<string, Partial<Record<CardDefinition['type'], number>>>
  wulinPlugins?: string[]
}
export type MatchCounter = CardDefinition['type'] | 'attack' | 'swap' | 'enter' | 'earlyWake' | 'draw' | 'discard' | 'destroy' | 'dismantle'
export type MatchCounterValues = Partial<Record<MatchCounter, number>>
export type PriorMatchCounters = {
  // Match-wide card-type counts here cover plays without a known pack; known plays are in PriorCardUsage.
  match?: MatchCounterValues
  turn?: { index: number; values: MatchCounterValues }
}
export const playerDisplayKeywords = ['keen', 'prudent', 'frenzy', 'evade', 'heavyStrike', 'sweep', 'stun', 'silence', 'sleep'] as const
export type PlayerDisplayKeyword = typeof playerDisplayKeywords[number]
export type Player = {
  id: PlayerId
  battleSkin?: string
  health: number
  maxHealth: number
  energy: number
  energyCap: number
  energyLimit?: number
  burdenLimit?: number
  activityDestroyed?: number
  ownTurns: number
  deck: Card[]
  deckKnowledge?: Partial<Record<PlayerId, DeckNote[]>>
  hand: Card[]
  discard: Card[]
  destroyed: Card[]
  image: { card: Card; durability: number; activeUse?: { turn: number; count: number }; recordedHealth?: number } | null
  ciphers: Card[]
  mutedCipherIds?: string[]
  viewOptionBonus?: number
  units: Unit[]
  slots: Record<Lane, string>
  burden: Record<Command, number>
  burdenIncreaseBlocked: Partial<Record<Command, boolean>>
  cardImmune?: boolean
  cardDamageBonus?: number
  block?: boolean
  taunt?: boolean
  cunning?: boolean
  tough?: boolean
  damageImmune?: boolean
  displayKeywords?: readonly PlayerDisplayKeyword[]
  chain?: boolean
  skipNextTurnDraw?: boolean
  freeAction?: boolean
  freePlayTurn?: number
  freeLeftPlayTurn?: number
  freezePhantomBurdenTurn?: number
  energyOverflowTurn?: number
  skipEndSettlementTurn?: number
  handEdgeLockThroughOwnTurn?: number
  handLimit?: number
  pendingExtraTurns?: number
  extraTurns?: number
  phantomCopies?: { turn: number; count: number }
  hasRolledDice?: true
  diceSize?: DiceSize
  diceWeights?: number[]
  cardsUsedThisTurn?: number
  priorCardUsage?: PriorCardUsage
  priorMatchCounters?: PriorMatchCounters
  avalonOrKnightsPlayedTurn?: number
  diceRewards?: { id: number; definitionId: string; faces: readonly number[]; zone: 'hand' | 'deck' | 'cipher' }[]
  starPenalties?: { id: number; sourceId: string; command: Command; ownTurn: number }[]
  starPenaltyActive?: true
  avalonMerlinLocks?: Record<string, number>
  merlinKnowledge?: Card[]
  avalonOrders?: { id?: number; type: 'ATTACK' | 'SWAP' | 'PLAY_CARD'; ownTurn: number; fulfilled: boolean }[]
  avalonCipherActivations?: number
  avalonPendingExtraTurns?: number
  avalonEnergyCapBonus?: number
  avalonNextTurnEnergy?: number
  avalonNextTurnOverflow?: boolean
  avalonBardOverflow?: true
  avalonWorlds?: true
  avalonChair?: true
  wulinPhantomThroughOwnTurn?: number
  wulinPhantomPlays?: number
  wulinEnergyCapPenalty?: number
  wulinMasterOffered?: true
}
export type Puzzle = { title: string; result?: 'passed' | 'failed'; deadlineReached?: true } &
  ({ goal: 'lethal' | 'clear' } | { goal: 'survive'; damage: number; impactStarted?: boolean })

export type GameState = EventState & {
  id: string
  turn: number
  round?: number
  firstSeat?: PlayerId
  active: PlayerId
  phase: 'setup' | 'action' | 'ended'
  winner: PlayerId | null
  players: SeatMap<Player>
  randomState: number
  removedCards: RemovedCard[]
  challengeDelayedSetup?: { definitionId: string; caster: 'p1' | 'p2'; parameter?: string }[]
  timedEffects?: { id: number; kind: 'turnStart' | 'swap' | 'nextHeal' | 'turnPlay' | 'evade' | 'delayedPlayerDeath'; playerId: PlayerId; sourceId: string;
    targetId: string; turn: number; effect: Effect; origin?: EffectOrigin }[]
  turnEndEffects: { id?: number; turnOwner: PlayerId; playerId: PlayerId; sourceId: string; targetId: string;
    effect: Effect; origin?: EffectOrigin; stage?: 'after' | 'when'; recurring?: true }[]
  opening?: { playerId: PlayerId; redrawsLeft: SeatMap<number>; kept?: Partial<Record<PlayerId, true>>;
    offers?: Partial<Record<PlayerId, OpeningOffers>> }
  pendingTurnStart?: { playerId: PlayerId; turn: number }
  pendingTurnAdvance?: { playerId: PlayerId; pauseForHandoff: boolean }
  operationStreak?: { playerId: PlayerId; count: number }
  operationLimitNotice?: { sequence: number; playerId: PlayerId; count: number }
  pendingDefeats?: Partial<Record<PlayerId, { eventId: number; damageEventId?: number; forced?: boolean; healthPayment?: true }>>
  pendingChoice?: PendingView
  cipherOffers?: Partial<Record<PlayerId, PendingView>>
  teamSurrender?: { proposer: PlayerId }
  queuedTeamSurrenders?: PlayerId[]
  crystalBallRecords?: Partial<Record<PlayerId, import('./crystalBall').CrystalBallRecord>>
  mutedCipherWave?: Partial<Record<PlayerId, true>>
  skillRecorders?: { id: number; playerId: PlayerId; sourceId: string }[]
  eventsHalted?: boolean
  puzzle?: Puzzle
  activityRule?: import('../data/activity').ActivityRule
  controlSwapped?: boolean
  teamBattle?: true
  fullField?: true
  effectHalf?: { owner: PlayerId; seat: PlayerId }
}
export type Target = { playerId: PlayerId; unitId?: string }
export type OpeningOffers = { groups: { cards: Card[]; replaced?: true }[]; next: number; selected?: number }
export type Action =
  | { type: 'PLAY_CARD'; cardId: string; targetId?: string }
  | { type: 'PASS_CARD'; cardId: string }
  | { type: 'ATTACK'; unitId: string; targetId?: string }
  | { type: 'SWAP'; lane: Lane }
  | { type: 'SWAP'; unitId: string; direction: -1 | 1; lane?: never }
  | { type: 'ENTER'; unitId: string; lane: Lane }
  | { type: 'ACTIVE_SKILL'; unitId: string }
  | { type: 'ACTIVE_IMAGE'; cardId: string }
  | { type: 'CHOOSE_OPTION'; optionId: string; muteCipherWave?: true; cipherSeat?: PlayerId }
  | { type: 'SET_CIPHER_PROMPT'; playerId: PlayerId; cardId: string; ask: boolean }
  | { type: 'REDRAW_OPENING' | 'KEEP_OPENING'; group?: number }
  | { type: 'END_TURN' | 'BEGIN_TURN' }
  | { type: 'HALT_EVENTS' }
  | { type: 'SURRENDER'; playerId: PlayerId }
  | { type: 'TEAM_SURRENDER'; playerId: PlayerId; approve?: boolean }
  | { type: 'REQUEST_TEAM_SURRENDER'; playerId: PlayerId }
  | { type: 'DISCONNECT_FORFEIT'; playerIds: PlayerId[] }

export function other(player: DuelPlayerId): DuelPlayerId
export function other(player: PlayerId): PlayerId
export function other(player: PlayerId): PlayerId {
  return ({ p1: 'p2', p2: 'p1', p3: 'p4', p4: 'p3' } as const)[player]
}
export const handLimitOf = (player: Player) => player.handLimit ?? handLimit
export const pluginTargetRules = { side: 'allSeats', kind: 'unit', excludeImmune: true } as const
export const naturalEnergyCap = (player: Pick<Player, 'ownTurns' | 'energyLimit' | 'avalonEnergyCapBonus' | 'wulinEnergyCapPenalty'>, ownTurns = player.ownTurns) =>
  Math.max(0, Math.min(player.energyLimit ?? 7, Math.max(2, ownTurns + 1) + (player.avalonEnergyCapBonus ?? 0)) -
    (player.wulinEnergyCapPenalty ?? 0))
export const attackOf = (unit: Unit) => unit.infiniteAttack === 'infinite' ? Infinity : unit.infiniteAttack === 'zero' ? 0
  : unit.baseAttack + unit.permanentAttackModifier + unit.temporaryAttackModifier + (unit.lifeStats?.attack ?? 0)
// Infinite life is stored as a flag and a live (1) or depleted (0) state so saves and event snapshots remain JSON-safe.
export const maxHealthOf = (unit: Unit) => unit.infiniteHealth ? 1 : unit.baseMaxHealth + unit.permanentHealthModifier +
  unit.temporaryHealthModifier + (unit.lifeStats?.health ?? 0) + (unit.healthAuraModifier ?? 0)
export const originalHealthOf = (unit: Unit) => unit.infiniteHealth ? 1
  : Math.max(unit.baseMaxHealth + unit.permanentHealthModifier, unit.healthRecord ?? -Infinity)
export const currentHealthValue = (unit: Unit) => unit.infiniteHealth && unit.currentHealth > 0 ? Infinity : unit.currentHealth
export const maxHealthValue = (unit: Unit) => unit.infiniteHealth ? Infinity : maxHealthOf(unit)
// AI scores remain finite even when both sides have infinite-valued units.
export const finiteEvaluation = (value: number) => value === Infinity ? 100 : value
export const energyGainLimit = (state: Pick<GameState, 'turn'>, player: Player) =>
  player.energyOverflowTurn === state.turn || player.avalonBardOverflow && hasLivingBard(player)
    ? Infinity : player.energyLimit ?? 7
export const gainEnergy = (state: GameState, player: Player, amount: number) => {
  player.energy = Math.min(energyGainLimit(state, player), player.energy + amount)
}
export const hasLivingBard = (player: Player) => player.units.some(unit => unit.definitionId === 'avalon-taliesin' && isLiving(unit))
export const activeSkillCost = (skill: NonNullable<Skills['active']>, unit: Unit) =>
  skill.cost + (skill.costPerUse ?? 0) * (unit.skillUses?.game ?? 0)
export const cipherLife = (player: Player, catalog: Catalog) =>
  player.ciphers.length + player.hand.filter(card => catalog.cards[card.definitionId]?.type === 'cipher').length
export const burdenCost = (player: Player, command: Command) => 2 ** player.burden[command]
export function nunchucksKind(definitionId: string | undefined) {
  if (definitionId === 'wulin-6') return 'regular'
  if (definitionId === 'wulin-6.1') return 'enhanced'
}
export const nunchucksAttackWaiver = (unit: Unit | undefined) =>
  unit?.block ? nunchucksKind(unit.plugin?.card.definitionId) : undefined
export const hasFreePlay = (state: Pick<GameState, 'turn'>, player: Player) => player.freePlayTurn === state.turn
export const effectiveBurdenCost = (state: Pick<GameState, 'turn'>, player: Player, command: Command) =>
  player.freeAction || (command === 'PLAY_CARD' && hasFreePlay(state, player)) ? 0 : burdenCost(player, command)
export const hasHandEdgeLock = (player: Player) =>
  player.handEdgeLockThroughOwnTurn !== undefined && player.handEdgeLockThroughOwnTurn >= player.ownTurns
export function isCardPlayFree(state: GameState, player: Player, cardId: string, catalog: Catalog) {
  if (hasFreePlay(state, player) || (player.freeLeftPlayTurn === state.turn && player.hand[0]?.id === cardId)) return true
  const card = player.hand.find(item => item.id === cardId)
  return !!(card && (card.freeEnergy || catalog.cards[card.definitionId]?.noEnergyCost || cardAuraDiscount(player, card, catalog)))
}
export const ultimatumNextHealthCost = (player: Player) =>
  (player.wulinPhantomThroughOwnTurn ?? -1) >= player.ownTurns ? 1 + (player.wulinPhantomPlays ?? 0) : 0
export const ultimatumPlayCost = (player: Player, card?: Card) =>
  card?.phantom ? ultimatumNextHealthCost(player) : 0

export function cardAuraDiscount(player: Player, card: Card, catalog: Catalog) {
  if (ultimatumPlayCost(player, card)) return true
  const type = catalog.cards[card.definitionId]?.type
  const aura = type === 'cipher' ? 'morganaCiphers' : type === 'plugin' ? 'pietroPlugins' : undefined
  return !!aura && player.units.some(unit => catalog.units[unit.definitionId]?.aura === aura && isLiving(unit) && !isSilenced(unit))
}
export const isBurdenIncreaseBlocked = (player: Player, command: Command) =>
  player.burdenIncreaseBlocked[command] === true
export const emptyBurden = (): Player['burden'] => ({ PLAY_CARD: 0, ATTACK: 0, SWAP: 0, ENTER: 0 })
export const unitAt = (player: Player, lane: Lane) => player.units.find(unit => unit.id === player.slots[lane])
export function playersInResolutionOrder(state: Pick<GameState, 'active'> & Partial<Pick<GameState, 'players' | 'teamBattle' | 'fullField'>>): PlayerId[] {
  if (!state.teamBattle || !state.players) return [other(state.active), state.active]
  if (state.fullField) return state.active === 'p1' || state.active === 'p3'
    ? ['p2', 'p1', 'p4', 'p3'] : ['p1', 'p2', 'p3', 'p4']
  const seats = Object.values(state.players).map(player => player.id)
  return seats.includes(state.active) ? [...seats.filter(id => id !== state.active), state.active] : seats
}
export function unitsInResolutionOrder(state: Pick<GameState, 'active' | 'players'> & Partial<Pick<GameState, 'teamBattle' | 'fullField'>>, owner?: PlayerId) {
  if (state.teamBattle && state.fullField) {
    // Slots determine the order. The unit stays with its actual owner across a swap.
    const seats = playersInResolutionOrder(state)
    const byId = new Map(Object.values(state.players).flatMap(player =>
      player.units.map(unit => [unit.id, { playerId: player.id, unit }] as const)))
    return [0, 2].flatMap(start => lanes.flatMap(lane => seats.slice(start, start + 2).flatMap(seat => {
      const current = byId.get(state.players[seat].slots[lane])
      return current && (!owner || current.playerId === owner) ? [current] : []
    })))
  }
  const sides = owner ? [owner] : playersInResolutionOrder(state)
  if (state.teamBattle) return lanes.flatMap(lane => sides.flatMap(playerId =>
    state.players[playerId].units.filter(unit => unit.lane === lane).map(unit => ({ playerId, unit }))))
  return lanes.flatMap(lane => sides.flatMap(playerId => {
    const unit = unitAt(state.players[playerId], lane)
    return unit ? [{ playerId, unit }] : []
  }))
}
export function charactersInResolutionOrder(state: Pick<GameState, 'active' | 'players' | 'pendingDefeats'> &
  Partial<Pick<GameState, 'teamBattle' | 'effectHalf'>>, owner?: PlayerId) {
  const units = unitsInResolutionOrder(state, owner).flatMap(({ unit }) => isLiving(unit) ? [unit.id] : [])
  const players = (owner ? [owner] : playersInResolutionOrder(state))
    .map(id => state.effectHalf?.owner === id ? state.effectHalf.seat : id)
    .filter(id => isLivingPlayer(state, id))
  return [...units, ...players]
}
export const isLivingPlayer = (state: Pick<GameState, 'players' | 'pendingDefeats'>, id: PlayerId) =>
  (state.players[id].health > 0 || state.pendingDefeats?.[id]?.healthPayment === true) && !state.pendingDefeats?.[id]?.forced
export const isLiving = (unit: Unit | undefined): unit is Unit => !!unit && unit.status === 'ALIVE' && unit.currentHealth > 0
export const livingUnitsByDefinition = (state: Pick<GameState, 'active' | 'players'>, owner: PlayerId, definitions: readonly string[]) =>
  unitsInResolutionOrder(state, owner).map(({ unit }) => unit).filter(unit => isLiving(unit) && definitions.includes(unit.definitionId))
export const isSilenced = (unit: Unit) => unit.silencedUntil !== undefined || unit.silencedThroughTurn !== undefined ||
  unit.silencedUntilCleanse === true || unit.silencedByViviane === true || unit.silencedByPlugin === true
export const isStunned = (unit: Unit) => unit.stun > 0 || unit.stunnedByPlugin === true
export const locksSwap = (unit: Unit) => unit.plugin?.card.definitionId === 'wulin-17'
export const distinctDiscardedAudio = (player: Player, catalog: Catalog) => new Set(player.discard
  .filter(card => !isDerivedCard(card) && catalog.cards[card.definitionId]?.type === 'audio').map(card => card.definitionId)).size

export function recoverableDiscardCiphers(player: Player, catalog: Catalog) {
  if (player.ciphers.length >= 4) return []
  const deployed = new Set(player.ciphers.map(card => catalog.cards[card.definitionId].name))
  return player.discard.filter(card => !isDerivedCard(card) && catalog.cards[card.definitionId]?.type === 'cipher' &&
    !deployed.has(catalog.cards[card.definitionId].name))
}
export const targetIdOf = (target: Target) => target.unitId ?? target.playerId
export const matchRoundLimit = 25
export const matchTurnLimit = 60
export const consecutiveOperationLimit = 40
export const roundNumber = (state: Pick<GameState, 'round' | 'turn'>) => state.round ?? Math.ceil(state.turn / 2)
// Mapping in either direction between a controller's original seat and a board side.
export function controlledSide(state: Pick<GameState, 'controlSwapped'> | undefined, seat: DuelPlayerId): DuelPlayerId
export function controlledSide(state: Pick<GameState, 'controlSwapped'> | undefined, seat: PlayerId): PlayerId
export function controlledSide(state: Pick<GameState, 'controlSwapped'> | undefined, seat: PlayerId): PlayerId {
  return state?.controlSwapped ? other(seat) : seat
}

export function* eventsWithControl(history: readonly GameEvent[], currentSwap = false) {
  const first = history.find(event => (event.type === 'SWAP_CONTROL' || event.type === 'BATTLEFIELD_REWIND') &&
    typeof event.result?.controlSwapped === 'boolean')
    ?.result?.controlSwapped
  // Live presentation can retain just the tail of the history.
  let swapped = typeof first === 'boolean' ? !first : currentSwap
  for (const event of history) {
    if ((event.type === 'SWAP_CONTROL' || event.type === 'BATTLEFIELD_REWIND') && typeof event.result?.controlSwapped === 'boolean') {
      swapped = event.result.controlSwapped
    }
    yield { event, swapped }
  }
}
export const summonPool = (catalog: Catalog) => Object.values(catalog.units).filter(unit => unit.pack !== undefined && !unit.derivedOnly)
