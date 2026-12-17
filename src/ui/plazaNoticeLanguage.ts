import type { PlazaNotice } from '../data/plaza'
import { t } from './language'

export function plazaSettlementText(outcome: 'tip' | 'win' | 'refund' | 'loss', payout: number) {
  const amounts = { amount: Math.round(payout) }
  if (outcome === 'tip') return t('你赢得了对局，收到 {amount} 金币小费。', amounts)
  if (outcome === 'win') return t('下注猜中，获得 {amount} 金币。', amounts)
  if (outcome === 'refund') return t('已退回 {amount} 金币。', amounts)
  return t('下注未猜中。')
}

export function localPlazaNoticeText(notice: PlazaNotice) {
  if (notice.outcome === 'loss') return t('错误下注使你失去 {amount} 金币。', { amount: notice.bet.amount })
  if (notice.outcome === 'win') return t('正确下注使你获得 {amount} 金币。', { amount: Math.round(notice.payout) })
  return t(notice.outcome === 'draw' ? '对局平局，退还 {amount} 金币。' : '赌局取消，退还 {amount} 金币。', { amount: notice.payout })
}
