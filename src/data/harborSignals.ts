const seats = [0, 1, 2, 3] as const
export const harborRounds = 4
export const harborTarget = 5
type Order = 'repair' | 'watch' | 'sabotage'
export type HarborAction = { kind: 'harbor'; move: 'partner' | 'accuse'; seat: number }
  | { kind: 'harbor'; move: 'operate'; order: Order }
type Phase = 'turn' | 'finished'
type Stage = 'nominate' | 'operate' | 'accuse'
type Report = { crew: readonly [number, number]; charge: number; sabotage: boolean; blocked: boolean }

export class HarborSignals {
  readonly rules = { seconds: 25 }
  private readonly infiltrator: number
  private readonly first: number
  private reports: Report[] = []
  private crew?: readonly [number, number]
  private orders: Order[] = []
  private accusations: number[] = []
  private actorSeat: number
  private stage: Stage = 'nominate'
  private winner?: 'wardens' | 'infiltrator'
  phase: Phase = 'turn'
  round = 0
  revision = 0
  deadline: number

  constructor(private readonly random: () => number, now: number) {
    this.infiltrator = Math.floor(random() * seats.length)
    this.first = this.actorSeat = Math.floor(random() * seats.length)
    this.deadline = now + this.rules.seconds * 1000
  }

  get actor() { return this.phase === 'finished' ? undefined : this.actorSeat }
  private get captain() { return (this.first + this.round) % seats.length }
  private get charge() { return this.reports.reduce((sum, report) => Math.max(0, sum + report.charge), 0) }

  act(seat: number, action: HarborAction, now: number) {
    if (seat !== this.actor) return false
    if (this.stage === 'nominate' && action.move === 'partner' && this.validChoice(seat, action.seat)) {
      this.crew = [seat, action.seat]
      this.orders = []
      this.stage = 'operate'
    } else if (this.stage === 'operate' && action.move === 'operate' &&
      (action.order === 'repair' || action.order === 'watch' || action.order === 'sabotage' && seat === this.infiltrator)) {
      const crew = this.crew!
      this.orders.push(action.order)
      if (this.orders.length === 1) this.actorSeat = crew[1]
      else {
        const sabotage = this.orders.includes('sabotage')
        const blocked = sabotage && this.orders.includes('watch')
        const charge = this.orders.filter(order => order === 'repair').length + (blocked ? 1 : sabotage ? -1 : 0)
        this.reports.push({ crew, charge, sabotage, blocked })
        this.crew = undefined
        this.orders = []
        if (this.reports.length === harborRounds) {
          this.stage = 'accuse'
          this.actorSeat = this.first
        } else {
          this.round++
          this.actorSeat = this.captain
          this.stage = 'nominate'
        }
      }
    } else if (this.stage === 'accuse' && action.move === 'accuse' && this.validChoice(seat, action.seat)) {
      this.accusations.push(action.seat)
      if (this.accusations.length === seats.length) {
        const exposed = this.accusations.filter(target => target === this.infiltrator).length >= 3
        this.winner = exposed || this.charge >= harborTarget ? 'wardens' : 'infiltrator'
        this.phase = 'finished'
      } else this.actorSeat = (this.actorSeat + 1) % seats.length
    } else return false
    this.deadline = now + this.rules.seconds * 1000
    this.revision++
    return true
  }

  private validChoice(seat: number, target: number) {
    return target !== seat && seats.some(candidate => candidate === target)
  }

  automate(now: number, _computer: boolean) {
    const seat = this.actor
    if (seat === undefined) return false
    const suspects = seats.filter(candidate => candidate !== seat).map(candidate => ({
      seat: candidate,
      heat: this.reports.reduce((count, report) => count + (report.sabotage && report.crew.includes(candidate)
        ? report.crew.includes(seat) && seat !== this.infiltrator ? 4 : 1 : 0), 0) + this.random() / 2,
    })).sort((a, b) => b.heat - a.heat)
    if (this.stage === 'nominate') return this.act(seat, { kind: 'harbor', move: 'partner', seat: suspects.at(-1)!.seat }, now)
    if (this.stage === 'accuse') return this.act(seat, { kind: 'harbor', move: 'accuse', seat: suspects[0].seat }, now)
    const partner = this.crew!.find(candidate => candidate !== seat)
    const order = seat === this.infiltrator ? this.round > 0 || this.random() < .6 ? 'sabotage' : 'repair'
      : (suspects.find(candidate => candidate.seat === partner)?.heat ?? 0) >= 1 && this.random() < .75 ? 'watch' : 'repair'
    return this.act(seat, { kind: 'harbor', move: 'operate', order }, now)
  }

  view(seat: number) {
    return {
      game: 'harbor-signals' as const, seat, phase: this.phase, stage: this.stage, round: this.round, actor: this.actor,
      captain: this.captain, revision: this.revision, deadline: this.deadline, reports: [...this.reports],
      crew: this.crew, charge: this.charge, role: seat < 0 ? undefined : seat === this.infiltrator ? 'infiltrator' as const : 'warden' as const,
      result: this.winner && { winner: this.winner, infiltrator: this.infiltrator,
        accusations: this.accusations.map((target, index) => ({ seat: (this.first + index) % seats.length, target })) },
    }
  }
}

export type HarborView = ReturnType<HarborSignals['view']>
