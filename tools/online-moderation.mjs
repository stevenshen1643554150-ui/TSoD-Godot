export class AccountModerationError extends Error {
  constructor(notice) {
    super(notice.kind === 'ban' ? '此账号已被封禁。' : '你已被管理员踢下线。')
    this.notice = notice
  }
}

export function readBilingualReason(input) {
  if (!input || typeof input !== 'object' ||
      [input.zh, input.en].some(value => value !== undefined && (typeof value !== 'string' || value.length > 300))) {
    throw new Error('理由每种语言最多 300 个字符。')
  }
  const reason = { zh: input.zh?.trim(), en: input.en?.trim() }
  if (!reason.zh && !reason.en) throw new Error('请填写至少一种语言的理由。')
  return reason
}

export function createOnlineModeration(initial, save, now) {
  let state = initial ?? { bans: {}, revoked: {} }
  const active = (ban, time) => ban && (ban.until === null || ban.until > time)
  const banFor = username => {
    const ban = state.bans[username]
    return active(ban, now()) ? ban : undefined
  }

  function apply(username, request, sessions) {
    const time = now()
    let bans = Object.fromEntries(Object.entries(state.bans).filter(([, ban]) => active(ban, time)))
    const revoked = Object.fromEntries(Object.entries(state.revoked).filter(([, entry]) => entry.expires > time))
    if (request.action === 'unban') {
      delete bans[username]
    } else {
      if (request.action !== 'kick' && request.action !== 'ban') throw new Error('玩家管理操作无效。')
      if (request.action === 'kick' && !sessions.length) throw new Error('该玩家当前没有登录会话。')
      const reason = readBilingualReason(request.reason)
      if (request.action === 'ban') {
        const { seconds } = request
        if (seconds !== null && (!Number.isSafeInteger(seconds) || seconds < 1 || time + seconds * 1000 > 8.64e15)) {
          throw new Error('封禁时长无效。')
        }
        bans = { ...bans, [username]: { kind: 'ban', reason, until: seconds === null ? null : time + seconds * 1000 } }
      }
      for (const [key, session] of sessions) {
        revoked[key] = { username, expires: session.expires, notice: request.action === 'kick' ? { kind: 'kick', reason } : undefined }
      }
    }
    const next = { bans, revoked }
    save(next)
    state = next
  }

  return {
    apply, banFor,
    blockedSession(key) {
      const entry = key && state.revoked[key]
      return entry && entry.expires > now()
        ? { notice: banFor(entry.username) ?? entry.notice } : undefined
    },
    activeBans: () => Object.entries(state.bans).filter(([, ban]) => active(ban, now())),
  }
}
