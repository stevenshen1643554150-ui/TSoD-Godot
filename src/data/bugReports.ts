import type { Action, GameState } from '../engine/model'
import type { PlayerId } from '../engine/events'
import type { PlayerNames, PlayerSkins } from '../ui/playerSkins'
import type { MatchReplay, ReplayFrame, ReplayTape } from './matchReplay'
import type { OnlineMode } from './onlineProtocol'

export type EventChainReportSummary = {
  id: string
  time: number
  mode: OnlineMode
  names: PlayerNames
  turn: number
  steps: number
  limit: number
}

export type EventChainReport = EventChainReportSummary & {
  version: 1
  release?: string
  chain: string
  action: Action
  openingSeat?: PlayerId
  before: GameState
  partial: GameState
  skins: PlayerSkins
  tape?: ReplayTape
}

export function faultReplay(report: EventChainReport): MatchReplay {
  const { history, eventTrace: trace } = report.partial
  const frame = ({ history, eventTrace, ...board }: GameState, action?: Action): ReplayFrame =>
    ({ board, action, events: history.length, trace: eventTrace.length, animation: [] })
  return { version: 1, id: 'event-chain-' + report.id, savedAt: report.time,
    title: report.names.p1 + ' 对阵 ' + report.names.p2 + ' · 事件链超限',
    names: report.names, skins: report.skins, history, trace,
    frames: [frame(report.before), frame(report.partial, report.action)] }
}
