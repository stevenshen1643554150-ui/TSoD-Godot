export type ModerationReason = { zh?: string; en?: string }
export type BanNotice = { kind: 'ban'; reason: ModerationReason; until: number | null }
export type ModerationNotice = BanNotice | { kind: 'kick'; reason: ModerationReason }
export type ManagedPlayer = { username: string; name: string }
export type PlayerManagementStatus = { players: ManagedPlayer[]; bans: (ManagedPlayer & BanNotice)[] }
export type ServerAnnouncement = { id: string; at: number; reason: ModerationReason }

export function moderationReason(reason: ModerationReason, language: 'zh-CN' | 'en') {
  return (language === 'en' ? reason.en || reason.zh : reason.zh || reason.en) ?? ''
}
