import type { ModerationNotice } from '../data/playerModeration'

export const idleLogoutEvent = 'tsod:idle-logout'
export const idleLogoutMessage = '闲置超时，已自动退出登录。'
export const moderationEvent = 'tsod:player-moderation'
export const hotPatchEvent = 'tsod:hot-patch'
export const hotPatchMessage = '服务器正在发布热补丁，请稍候。'

export class OnlineError extends Error {
  constructor(readonly status: number, description: string) { super(description) }
}

export const interrupted = (failure: unknown) => failure instanceof OnlineError && [0, 502, 504].includes(failure.status)

export async function rpc<T>(api: 'account' | 'online', body: Record<string, unknown> & { command: string }, abort?: AbortSignal): Promise<T> {
  let response: Response
  const watching = api === 'online' && (body.command === 'watch' || body.command === 'friend-watch' || body.command === 'friend-follow')
  const timeout = body.command === 'replay' || body.command === 'watch-replay' ? 60_000 : watching ? 30_000 : body.command === 'act' ? 5_000 : 10_000
  const deadline = AbortSignal.timeout(timeout)
  const signal = abort ? AbortSignal.any([deadline, abort]) : deadline
  const connectionError = (failure: unknown) => new OnlineError(0, watching && signal.aborted
    ? '观战连接超时，正在重新连接…'
    : failure instanceof SyntaxError ? '联机服务器暂时无法完成请求。' : '联机服务器连接中断，将尝试重新连接。')
  try {
    response = await fetch('/api/' + api, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), credentials: 'same-origin', signal })
  } catch (failure) { throw connectionError(failure) }
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new OnlineError(response.status, '联机服务器暂时无法完成请求。')
  }
  const data = await response.json().catch(failure => { throw connectionError(failure) })
  if (!response.ok) {
    if (response.status === 401 && data.code === 'idle-logout') window.dispatchEvent(new Event(idleLogoutEvent))
    if (response.status === 401 && data.code === 'player-moderation' && data.moderation) {
      window.dispatchEvent(new CustomEvent<ModerationNotice>(moderationEvent, { detail: data.moderation }))
    }
    if (response.status === 503 && data.code === 'hot-patch') window.dispatchEvent(new Event(hotPatchEvent))
    const description = api === 'online' && data.error === '不支持此操作。'
      ? '联机页面和服务端版本不一致。请重启联机服务后刷新页面。'
      : data.error ?? '联机请求失败。'
    throw new OnlineError(response.status, description)
  }
  return data
}
