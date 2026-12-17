import { randomUUID } from 'node:crypto'

export const accountDirectoryActions = ['registered-accounts', 'retirement-preview', 'retirement-confirm', 'retirement-execute']

export function createAccountRetirement(accounts, { canRetire, removePresence, now = Date.now }) {
  const plans = new Map()
  return function manage(username, { action, beforeDate, token, query, page }) {
    if (action === 'registered-accounts') {
      const filter = typeof query === 'string' ? query.trim().toLowerCase().slice(0, 24) : ''
      const names = accounts.registeredUsernames().filter(name => name.includes(filter))
      const pages = Math.max(1, Math.ceil(names.length / 30))
      const current = Number.isSafeInteger(page) ? Math.min(pages, Math.max(1, page)) : 1
      const players = names.slice((current - 1) * 30, current * 30).flatMap(name => {
        const account = accounts.accountSummary(name)
        return account ? [{ username: name, lastLoginAt: account.lastLoginAt,
          ...(account.administrator && { administrator: true }) }] : []
      })
      return { players, page: current, pages, total: names.length }
    }

    const time = now()
    for (const [id, plan] of plans) if (plan.expires <= time) plans.delete(id)
    if (action === 'retirement-preview') {
      let cutoff
      if (!username) {
        if (typeof beforeDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(beforeDate)) throw new Error('请选择有效的截止日期。')
        cutoff = Date.parse(beforeDate + 'T00:00:00+08:00')
        if (!Number.isFinite(cutoff) || new Date(cutoff + 8 * 3600000).toISOString().slice(0, 10) !== beforeDate) {
          throw new Error('请选择有效的截止日期。')
        }
      }
      const targets = new Map()
      let blocked = 0
      let unknown = 0
      for (const name of username ? [username] : accounts.registeredUsernames()) {
        const account = accounts.accountSummary(name)
        if (!account) continue
        if (cutoff !== undefined) {
          if (account.lastLoginAt === null) { unknown++; continue }
          if (account.lastLoginAt >= cutoff) continue
        }
        if (!canRetire(name, account.data)) { blocked++; continue }
        targets.set(name, { lastLoginAt: account.lastLoginAt, stamp: account.stamp })
      }
      if (plans.size >= 16) plans.delete(plans.keys().next().value)
      const id = randomUUID()
      if (targets.size) plans.set(id, { targets, expires: time + 300_000, confirmed: false })
      return { token: id, count: targets.size, names: [...targets.keys()].slice(0, 10), blocked, unknown }
    }

    const plan = plans.get(token)
    if (!plan) throw new Error('注销确认已失效，请重新确认。')
    if (action === 'retirement-confirm') {
      plan.confirmed = true
      return null
    }
    if (action !== 'retirement-execute' || !plan.confirmed) throw new Error('请先确认要注销的账号。')
    plans.delete(token)
    const ready = []
    for (const [name, target] of plan.targets) {
      const account = accounts.accountSummary(name)
      if (account && account.lastLoginAt === target.lastLoginAt && account.stamp === target.stamp &&
          canRetire(name, account.data)) ready.push(name)
    }
    const { removed, failed } = ready.length ? accounts.removeRegisteredAccounts(ready) : { removed: [], failed: [] }
    for (const name of removed) removePresence(name)
    return { removed: removed.length, skipped: plan.targets.size - ready.length, failed: failed.length }
  }
}
