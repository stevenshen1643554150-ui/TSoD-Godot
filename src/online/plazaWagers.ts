import { soloPlazaPayout } from '../data/plaza'
import type { PlazaNotice, PlazaWager } from '../data/onlineProtocol'
import type { PlayerId } from '../engine/events'

export function plazaWagerPayouts(room: string, wagers: ReadonlyMap<string, PlazaWager>, winner: PlayerId | undefined,
  tipPercent: number, tipRecipients: readonly string[]) {
  const entries = [...wagers]
  const winners = entries.filter(([, wager]) => wager.side === winner)
  const losingPool = entries.reduce((sum, [, wager]) => sum + (wager.side === winner ? 0 : wager.amount), 0)
  const tipTenths = tipRecipients.length && winners.length ? Math.round(losingPool * Math.round(tipPercent * 10) / 100) : 0
  const poolTenths = losingPool * 10 - tipTenths
  const share = winners.length ? Math.floor(poolTenths / winners.length) : 0
  const remainder = poolTenths - share * winners.length
  let winnerIndex = 0
  const payouts = new Map<string, PlazaNotice>(entries.map(([account, wager]) => {
    if (!winner) return [account, { room, payout: wager.amount, outcome: 'refund' }]
    if (wager.side !== winner) return [account, { room, payout: 0, outcome: 'loss' }]
    const payout = losingPool ? wager.amount + (share + (winnerIndex++ < remainder ? 1 : 0)) / 10 : soloPlazaPayout(wager.amount)
    return [account, { room, payout: Number(payout.toFixed(1)), outcome: 'win' }]
  }))
  if (tipTenths > 0) {
    const tip = Math.floor(tipTenths / tipRecipients.length)
    const extra = tipTenths % tipRecipients.length
    tipRecipients.forEach((account, index) => {
      const tenths = tip + Number(index < extra)
      if (tenths) payouts.set(account, { room, payout: tenths / 10, outcome: 'tip' })
    })
  }
  return payouts
}
