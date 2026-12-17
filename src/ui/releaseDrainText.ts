type MatchCounts = { playerMatches: number; aiMatches: number }
export type ReleaseProgress = {
  matches?: MatchCounts & { aiSettlements: number }
  restartAt?: number
  teamAiFastForward?: boolean
  waitingForMatches?: boolean
}

export function releaseDrainText(progress?: ReleaseProgress, observed?: MatchCounts) {
  if (progress?.restartAt !== undefined) return '对局已结算，正在切换联机服…'
  const { matches } = progress ?? {}
  const remainingAi = observed?.aiMatches ?? 0
  const untrackedAi = Math.max(0, remainingAi - (matches?.aiMatches ?? 0))
  const legacyAi = untrackedAi > 0 && (progress?.teamAiFastForward === false ||
    progress?.teamAiFastForward === undefined && matches !== undefined)
  if (matches?.playerMatches) return '等待 ' + matches.playerMatches + ' 场玩家参与的对局结算。'
  if (legacyAi && observed?.playerMatches) return '服务器还有 ' + observed.playerMatches + ' 场玩家参与的对局，结算后自动切换。'
  if (matches?.aiMatches && legacyAi)
    return '正在加速 ' + matches.aiMatches + ' 场广场全 AI 对局，另有 ' + untrackedAi + ' 场按旧版速度结算。'
  if (matches?.aiMatches) return '正在加速完成 ' + matches.aiMatches + ' 场广场全 AI 对局。'
  if (matches?.aiSettlements) return '正在保存 ' + matches.aiSettlements + ' 场广场全 AI 对局的结算。'
  if (legacyAi)
    return '当前运行的联机服版本不支持加速剩余的 ' + untrackedAi + ' 场广场全 AI 对局，正在等待旧版结算。'
  if (observed?.playerMatches) return '服务器还有 ' + observed.playerMatches + ' 场玩家参与的对局，结算后自动切换。'
  if (remainingAi) return '服务器还有 ' + remainingAi + ' 场广场全 AI 对局，正在确认结算进度。'
  if (progress?.waitingForMatches) return '服务器仍在等待对局结算写入。'
  return '构建完成，等待正在运行的联机服确认对局状态。'
}
