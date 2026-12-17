import { noticePreferences, type JackpotNotice, type NoticePreferences } from '../src/data/arcade'
import type { FriendRequestNotice } from '../src/data/onlineProtocol'
import type { TeamInvitation } from '../src/data/onlineTeam'
import { plazaSettlementText } from '../src/ui/plazaNoticeLanguage'
import { t } from '../src/ui/language'
import type { AccountView } from '../src/online/accountData'

export type LobbyNotice = { id: string; title: string; text: string; at: number; room?: string; friend?: string; party?: string }

export function jackpotNotice(row: JackpotNotice): LobbyNotice {
  return { id: 'jackpot:' + row.id, title: t('老虎机头奖 · 777'),
    text: t('{player} 获得 {count} 金币', { player: row.name, count: row.payout }), at: row.at }
}

export function onlineNotices(account: AccountView, inbox: readonly FriendRequestNotice[], invites: readonly TeamInvitation[]) {
  const preferences: NoticePreferences = noticePreferences(account.economy.notices)
  const rows: LobbyNotice[] = []
  if (preferences.all && preferences.jackpot) rows.push(...(account.jackpotNotices ?? []).map(jackpotNotice))
  if (preferences.all && preferences.friends) {
    for (const friend of inbox) rows.push({ id: 'friend:' + friend.username + ':' + friend.at, friend: friend.username,
      title: t(friend.kind === 'accepted' ? '好友申请已通过' : '好友申请'),
      text: t(friend.kind === 'accepted' ? '{player} 已接受你的好友申请。' : '{player} 向你发送了好友申请',
        { player: friend.name }), at: friend.at })
  }
  if (preferences.all) {
    for (const invite of invites) rows.push({ id: 'team:' + invite.party + ':' + invite.at, party: invite.party,
      title: t('2v2 组队邀请'), text: t('{player} 邀请你参加 2v2', { player: invite.fromName ?? invite.from }), at: invite.at })
  }
  for (const row of account.plazaNotices ?? []) {
    const refund = row.reason === 'hot-patch'
    if (!refund && !(preferences.all && preferences.plaza && !account.activeMatch)) continue
    rows.push({ id: 'plaza:' + row.room, room: row.room, at: row.at ?? 0,
      title: t(refund ? '热补丁下注退款' : row.outcome === 'tip' ? '广场对局小费' : '广场下注结算'),
      text: refund ? t('服务器热补丁中断了广场对局，已退还 {gold} 金币下注。', { gold: row.payout })
        : plazaSettlementText(row.outcome, row.payout) })
  }
  for (const row of account.incidentNotices ?? []) {
    const patch = row.reason === 'hot-patch'
    if (!patch && !preferences.all) continue
    rows.push({ id: 'incident:' + row.id, at: row.at, title: t(patch ? '热补丁对局补偿' : '对局补偿'),
      text: patch ? t('您的对局因服务器热补丁中断，已补偿 {gold} 金币。', { gold: row.gold })
        : t('您的对局出现错误，已补偿您5倍金币。') })
  }
  return rows.sort((a, b) => b.at - a.at)
}
