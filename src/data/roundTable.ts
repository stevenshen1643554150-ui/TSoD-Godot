export const roundTableRoles = {
  loyal: { name: '忠臣', art: 'avalon-loyal', side: 'crown', ability: '通过提名、投票和远征帮助王庭。' },
  merlin: { name: '梅林', art: 'avalon-merlin', side: 'crown', ability: '能辨认暗盟成员，莫德雷德除外。' },
  percival: { name: '帕西维尔', art: 'knights-paxiweier', side: 'crown', ability: '知道梅林和莫甘娜坐在哪两席，由你分辨谁是谁。' },
  morgana: { name: '莫甘娜', art: 'avalon-morgana', side: 'shadow', ability: '会和梅林一起出现在帕西维尔的线索里。' },
  assassin: { name: '刺客', art: 'avalon-assassin', side: 'shadow', ability: '第二场结算后，可秘密封锁一席，令其不能参加第三场远征。命中梅林时，你会私下得知。' },
  minion: { name: '爪牙', art: 'avalon-minion', side: 'shadow', ability: '认识除奥伯伦外的暗盟同伴，可以参与破坏。' },
  mordred: { name: '莫德雷德', art: 'knights-modeleide', side: 'shadow', ability: '梅林的线索里不会出现你。' },
  oberon: { name: '奥伯伦', art: 'avalon-oberon', side: 'shadow', ability: '开局与暗盟同伴互不相认，梅林仍然能辨认你。' },
  lancelot: { name: '兰斯洛特', art: 'knights-lansiluote', side: 'crown', ability: '以王庭开局。如果打到第四场，你可以在远征前秘密决定是否倒戈。' },
} as const

export type RoundTableRole = keyof typeof roundTableRoles
type Side = typeof roundTableRoles[RoundTableRole]['side']
export const roundTableOptionalRoles = ['mordred', 'oberon', 'lancelot'] as const
type OptionalRole = typeof roundTableOptionalRoles[number]
export const roundTableSizes = [5, 6, 7, 8, 9, 10] as const
export type RoundTableSize = typeof roundTableSizes[number]
export type RoundTableSetup = { size: RoundTableSize; optional: OptionalRole[]; lake: boolean }
export const defaultRoundTableSetup: RoundTableSetup = { size: 5, optional: [], lake: false }

const crownSizes: Record<RoundTableSize, number> = { 5: 3, 6: 4, 7: 4, 8: 5, 9: 6, 10: 6 }
const crewSizes: Record<RoundTableSize, readonly number[]> = {
  5: [2, 3, 3, 3, 3], 6: [2, 3, 3, 4, 4], 7: [3, 3, 4, 4, 4],
  8: [3, 4, 4, 4, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 5, 5, 5],
}
export const roundTableExpeditionCount = crewSizes[5].length
export const roundTableWinsNeeded = 3
export const roundTableVotesNeeded = (size: RoundTableSize) => Math.floor(size / 2) + 1

export function roundTableRoster(setup: RoundTableSetup): RoundTableRole[] {
  const { size, optional } = setup
  const crown: RoundTableRole[] = ['merlin', 'percival', ...optional.filter(role => roundTableRoles[role].side === 'crown')]
  const shadow: RoundTableRole[] = ['morgana', 'assassin', ...optional.filter(role => roundTableRoles[role].side === 'shadow')]
  return [...crown, ...Array<RoundTableRole>(Math.max(0, crownSizes[size] - crown.length)).fill('loyal'),
    ...shadow, ...Array<RoundTableRole>(Math.max(0, size - crownSizes[size] - shadow.length)).fill('minion')]
}

export function validRoundTableSetup(value: unknown): value is RoundTableSetup {
  const setup = value as Partial<RoundTableSetup> | null | undefined
  if (!setup || !roundTableSizes.includes(setup.size!) || typeof setup.lake !== 'boolean' || setup.lake && setup.size! < 8 ||
    !Array.isArray(setup.optional) || setup.optional.length > roundTableOptionalRoles.length ||
    !Array.from(setup.optional).every(role => roundTableOptionalRoles.includes(role)) ||
    new Set(setup.optional).size !== setup.optional.length) return false
  const roster = roundTableRoster(setup as RoundTableSetup)
  return roster.length === setup.size && roster.includes('loyal')
}

type Interlude = 'mark' | 'inspect' | 'allegiance'
type Stage = 'nominate' | 'vote' | 'expedition' | Interlude
type Order = 'advance' | 'sabotage'
export type RoundTableAction = { kind: 'round-table' } & (
  { move: 'nominate'; crew: number[] } | { move: 'vote'; approve: boolean } | { move: 'expedition'; order: Order }
  | { move: 'mark'; target: number | null } | { move: 'inspect'; target: number } | { move: 'allegiance'; betray: boolean }
)
type Ballot = { round: number; captain: number; crew: number[]; votes: boolean[] }
type Expedition = { round: number; crew: number[]; side: Side; progress: 0 | 1; postponed: boolean; failures: number }
type Inspection = { target: number; side: Side }

export class RoundTableGame {
  phase: 'turn' | 'finished' = 'turn'
  round = 0
  revision = 0
  readonly rules = { seconds: 25 }
  deadline: number
  private stage: Stage = 'nominate'
  private captain: number
  private readonly roles: RoundTableRole[]
  private readonly seats: number[]
  private readonly roster: RoundTableRole[]
  private readonly inspections: Inspection[][]
  private readonly lakeHolders: number[] = []
  private pending: Interlude[] = []
  private marked?: number
  private markHit?: boolean
  private defected = false
  private crew: number[] = []
  private votes: boolean[] = []
  private orders: Order[] = []
  private ballots: Ballot[] = []
  private expeditions: Expedition[] = []
  private attempt = 1
  private winner?: Side

  constructor(private readonly random: () => number, now: number, readonly setup = defaultRoundTableSetup) {
    this.roster = roundTableRoster(setup)
    this.roles = [...this.roster]
    this.seats = this.roles.map((_, seat) => seat)
    this.inspections = this.seats.map(() => [])
    for (let index = this.roles.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1))
      const role = this.roles[index]
      this.roles[index] = this.roles[other]
      this.roles[other] = role
    }
    this.captain = Math.floor(random() * this.seats.length)
    if (setup.lake) this.lakeHolders.push((this.captain + this.seats.length - 1) % this.seats.length)
    this.deadline = now + this.rules.seconds * 1000
  }

  get actor() {
    if (this.phase === 'finished') return undefined
    if (this.stage === 'vote') return (this.captain + this.votes.length) % this.seats.length
    if (this.stage === 'expedition') return this.crew[this.orders.length]
    if (this.stage === 'mark') return this.roles.indexOf('assassin')
    if (this.stage === 'inspect') return this.lakeHolders.at(-1)
    if (this.stage === 'allegiance') return this.roles.indexOf('lancelot')
    return this.captain
  }

  private side(seat: number): Side {
    return this.roles[seat] === 'lancelot' && this.defected ? 'shadow' : roundTableRoles[this.roles[seat]].side
  }
  private get crewSize() { return crewSizes[this.setup.size][this.round] }
  private score(side: Side) { return this.expeditions.filter(result => result.side === side).length }

  private contacts(seat: number) {
    const role = this.roles[seat]
    if (!role) return []
    if (role === 'merlin') return this.seats.filter(member => this.side(member) === 'shadow' && this.roles[member] !== 'mordred')
    if (role === 'percival') return this.seats.filter(member => this.roles[member] === 'merlin' || this.roles[member] === 'morgana')
    if (this.side(seat) === 'shadow' && role !== 'oberon') return this.seats.filter(member =>
      member !== seat && this.side(member) === 'shadow' && this.roles[member] !== 'oberon')
    return []
  }

  private nominate() {
    this.captain = (this.captain + 1) % this.seats.length
    this.stage = 'nominate'
    this.crew = []
    this.votes = []
    this.orders = []
  }

  private resolve(progress: 0 | 1, postponed = false) {
    const side = progress === 1 ? 'crown' : 'shadow'
    // Publish only the settled tally. The order of submissions identifies seats.
    const failures = this.orders.filter(order => order === 'sabotage').length
    this.expeditions.push({ round: this.round, crew: postponed ? [] : this.crew, side, progress, postponed, failures })
    this.marked = undefined
    if (this.score(side) === roundTableWinsNeeded) {
      this.winner = side
      this.phase = 'finished'
      return
    }
    this.round++
    this.attempt = 1
    this.nominate()
    if (this.round === 2) this.pending.push('mark')
    if (this.round === 3 && this.roles.includes('lancelot')) this.pending.push('allegiance')
    if (this.setup.lake && (this.round === 2 || this.round === 4)) this.pending.push('inspect')
    this.advanceInterlude()
  }

  private advanceInterlude() {
    this.stage = this.pending.shift() ?? 'nominate'
  }

  private privateTargets(seat: number) {
    if (this.stage === 'inspect') return this.seats.filter(member => !this.lakeHolders.includes(member))
    if (this.stage === 'mark') {
      const known = this.contacts(seat)
      return this.seats.filter(member => member !== seat && !known.includes(member))
    }
    return []
  }

  act(seat: number, action: RoundTableAction, now: number) {
    if (this.actor !== seat || this.stage !== action.move) return false
    switch (action.move) {
      case 'nominate': {
        const { crew } = action
        if (!Array.isArray(crew) || crew.length !== this.crewSize || new Set(crew).size !== this.crewSize ||
          !Array.from(crew).every(member => this.seats.includes(member) && member !== this.marked)) return false
        this.crew = [...crew].sort((a, b) => a - b)
        this.stage = 'vote'
        break
      }
      case 'vote':
        if (typeof action.approve !== 'boolean') return false
        this.votes.push(action.approve)
        if (this.votes.length === this.seats.length) {
          this.ballots.push({ round: this.round, captain: this.captain, crew: this.crew,
            votes: this.seats.map(member => this.votes[(member - this.captain + this.seats.length) % this.seats.length]) })
          if (this.votes.filter(Boolean).length >= roundTableVotesNeeded(this.setup.size)) this.stage = 'expedition'
          else if (this.attempt === 2) this.resolve(0, true)
          else {
            this.attempt++
            this.nominate()
          }
        }
        break
      case 'expedition':
        if (action.order !== 'advance' && !(action.order === 'sabotage' && this.side(seat) === 'shadow')) return false
        this.orders.push(action.order)
        if (this.orders.length === this.crewSize) this.resolve(this.orders.includes('sabotage') ? 0 : 1)
        break
      case 'mark':
        if (action.target !== null && !this.privateTargets(seat).includes(action.target)) return false
        this.marked = action.target ?? undefined
        this.markHit = action.target === null ? undefined : this.roles[action.target] === 'merlin'
        this.advanceInterlude()
        break
      case 'inspect':
        if (!this.privateTargets(seat).includes(action.target)) return false
        this.inspections[seat].push({ target: action.target, side: this.side(action.target) })
        this.lakeHolders.push(action.target)
        this.advanceInterlude()
        break
      case 'allegiance':
        if (typeof action.betray !== 'boolean') return false
        this.defected = action.betray
        this.advanceInterlude()
        break
    }
    this.revision++
    this.deadline = now + this.rules.seconds * 1000
    return true
  }

  automate(now: number, computer: boolean) {
    const actor = this.actor
    if (actor === undefined) return
    const shadow = this.side(actor) === 'shadow'
    const contacts = this.contacts(actor)
    const suspicion = (member: number) => this.expeditions.filter(result => result.crew.includes(member))
      .reduce((score, result) => score + (result.side === 'shadow' ? 2 : -1), 0)
    if (this.stage === 'nominate') {
      const candidates = this.seats.filter(member => member !== actor && member !== this.marked).map(member => ({ member,
        score: (contacts.includes(member) && this.roles[actor] !== 'percival' ? (shadow ? -8 : 8) : 0) +
          (shadow ? -1 : 1) * suspicion(member) + this.random() }))
      candidates.sort((a, b) => a.score - b.score)
      const leading = actor === this.marked ? [] : [actor]
      this.act(actor, { kind: 'round-table', move: 'nominate',
        crew: [...leading, ...candidates.slice(0, this.crewSize - leading.length).map(item => item.member)] }, now)
    } else if (this.stage === 'vote') {
      const approved = shadow ? this.crew.includes(actor) || this.crew.some(member => contacts.includes(member)) || this.attempt === 2
        : (this.roles[actor] !== 'merlin' || !this.crew.some(member => contacts.includes(member))) &&
          (this.attempt === 2 || this.crew.includes(actor) || this.crew.every(member => suspicion(member) <= 0))
      this.act(actor, { kind: 'round-table', move: 'vote', approve: approved || !computer && !shadow && this.attempt === 2 }, now)
    } else if (this.stage === 'expedition') {
      const order = shadow && this.random() < .9 ? 'sabotage' : 'advance'
      this.act(actor, { kind: 'round-table', move: 'expedition', order }, now)
    } else if (this.stage === 'allegiance') {
      this.act(actor, { kind: 'round-table', move: 'allegiance',
        betray: computer && this.score('shadow') > this.score('crown') && this.random() < .65 }, now)
    } else {
      const targets = this.privateTargets(actor)
      const target = targets[Math.floor(this.random() * targets.length)]
      if (this.stage === 'mark') this.act(actor, { kind: 'round-table', move: 'mark', target: computer ? target ?? null : null }, now)
      else this.act(actor, { kind: 'round-table', move: 'inspect', target }, now)
    }
  }

  view(seat: number) {
    const actor = this.actor
    const privateStage = this.stage === 'mark' || this.stage === 'inspect' || this.stage === 'allegiance'
    const role = this.roles[seat]
    return {
      game: 'round-table' as const, phase: this.phase, stage: this.stage, seat,
      actor: privateStage && actor !== seat ? undefined : actor,
      revision: this.revision, deadline: this.deadline, captain: this.captain, round: this.round, attempt: this.attempt,
      crew: this.crew, crewSize: this.crewSize, votesNeeded: roundTableVotesNeeded(this.setup.size),
      roster: this.roster, lake: this.setup.lake, marked: this.marked, role, side: role ? this.side(seat) : undefined,
      holdsLake: this.lakeHolders.at(-1) === seat || undefined,
      contacts: role ? this.contacts(seat) : undefined,
      privateTargets: privateStage && actor === seat ? this.privateTargets(seat) : undefined,
      inspections: role ? this.inspections[seat] : undefined,
      markHit: role === 'assassin' ? this.markHit : undefined,
      score: { crown: this.score('crown'), shadow: this.score('shadow') },
      ballots: this.ballots, expeditions: this.expeditions,
      result: this.winner ? { winner: this.winner, roles: this.roles, sides: this.seats.map(member => this.side(member)) } : undefined,
    }
  }
}

export type RoundTableView = ReturnType<RoundTableGame['view']>
