import type { PlayerId } from './events'
import { dieSize } from './dice'
import { attackOf, currentHealthValue, isSilenced, isStunned, maxHealthValue, statLabel, type Catalog, type GameState, type Unit } from './model'
import { currentAttack, hasFrenzy, unitKeyword } from './auras'

export type SkillSubject = { id: string; owner: PlayerId; definitionId?: string; lane?: Unit['lane']; concealed?: boolean }
type DisplayStat = ReturnType<typeof statLabel>
export type SkillChange = { subject: SkillSubject; changes: { field: string; before: DisplayStat; after: DisplayStat }[] }

export function skillSubject(state: GameState, id: string): SkillSubject | undefined {
  for (const player of Object.values(state.players)) {
    if (player.id === id) return { id, owner: player.id }
    const unit = player.units.find(item => item.id === id)
    if (unit) return { id, owner: player.id, definitionId: unit.definitionId, lane: unit.lane, concealed: unit.status === 'NOT_DEPLOYED' }
  }
}

export function skillSnapshot(state: GameState, catalog?: Catalog) {
  const subjects = new Map<string, { subject: SkillSubject; values: Record<string, DisplayStat> }>()
  for (const player of Object.values(state.players)) {
    subjects.set(player.id, { subject: { id: player.id, owner: player.id }, values: {
      生命: player.health, 生命上限: player.maxHealth, 能量: player.energy,
      影像耐久: player.image?.durability ?? 0, 出牌负担: player.burden.PLAY_CARD, 攻击负担: player.burden.ATTACK,
      换位负担: player.burden.SWAP, 入场负担: player.burden.ENTER, 骰子面数: dieSize(player.diceSize),
      ...(catalog && { 格挡: Number(!!player.block), 魔免: Number(!!player.cardImmune), 坚韧: Number(!!player.tough),
        玄惑: Number(!!player.taunt), 狡诈: Number(!!player.cunning), 连锁: Number(!!player.chain), 伤害免疫: Number(!!player.damageImmune) }),
    } })
    for (const unit of player.units) {
      subjects.set(unit.id, { subject: { id: unit.id, owner: player.id, definitionId: unit.definitionId,
        lane: unit.lane, concealed: unit.status === 'NOT_DEPLOYED' }, values: {
        攻击: statLabel(attackOf(unit)), 生命: statLabel(currentHealthValue(unit)), 生命上限: statLabel(maxHealthValue(unit)), 印记: unit.marks?.count ?? 0,
        休眠: unit.sleep, 眩晕: unit.stun, 格挡: Number(!!unit.block), 魔免: Number(!!unit.cardImmune),
        沉默: Number(isSilenced(unit)), 狡诈: Number(!!unit.cunning), 穿心: Number(!!unit.keen),
        谨慎: Number(!!unit.prudent), 暴走: Number(!!unit.frenzy), 玄惑: Number(!!unit.taunt), 回避: Number(!!unit.evade),
        ...(catalog && Object.fromEntries(([
          ['魔免', 'cardImmune'], ['狡诈', 'cunning'], ['穿心', 'keen'], ['谨慎', 'prudent'],
          ['玄惑', 'taunt'], ['回避', 'evade'], ['坚韧', 'tough'], ['横扫', 'sweep'],
        ] as const).map(([field, keyword]) => [field, Number(!!unitKeyword(state, catalog, player.id, unit, keyword))]))),
        ...(catalog && { 攻击: statLabel(currentAttack(state, player, unit, catalog)), 暴走: Number(hasFrenzy(state, catalog, player.id, unit)),
          连锁: Number(!!unit.chain), 眩晕: Math.max(unit.stun, Number(isStunned(unit))) }),
      } })
    }
  }
  return subjects
}

export function skillChanges(state: GameState, before: ReturnType<typeof skillSnapshot>, catalog?: Catalog): SkillChange[] {
  return [...skillSnapshot(state, catalog)].flatMap(([id, { subject, values }]) => {
    const old = before.get(id)
    if (!old) return []
    const changes = Object.entries(values).flatMap(([field, after]) =>
      old.values[field] === after ? [] : [{ field, before: old.values[field], after }])
    return changes.length ? [{ subject, changes }] : []
  })
}
