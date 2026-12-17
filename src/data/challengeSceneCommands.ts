import { battleCatalog, collection } from './collection'
import { challengeScene } from './challenges'
import { commands, lanes, type Card, type GameState, type Player } from '../engine/model'
import { createUnit } from '../engine/setup'

const names = new Map(collection.map(entry => [entry.name, entry.id]))
export const splitChallengeCardNames = (input: string) => input.trim().split(/[\s,，、]+/).filter(Boolean).map(name => names.get(name) ?? name)

const zoneNames = ['hand', 'deck', 'discard', 'ciphers', 'destroyed'] as const
const playerFields = ['health', 'maxHealth', 'energy', 'energyCap', 'ownTurns'] as const
const unitFields = ['currentHealth', 'baseAttack', 'baseMaxHealth', 'baseSleep', 'sleep', 'stun', 'attacks',
  'permanentAttackModifier', 'permanentHealthModifier', 'temporaryAttackModifier', 'temporaryHealthModifier'] as const

function runSceneCommand(state: GameState, input: string) {
  const [command, seat, field, ...args] = input.trim().split(/\s+/)
  const number = (text: string | undefined) => {
    const value = Number(text)
    if (!text || !Number.isSafeInteger(value)) throw new Error('请输入整数。')
    return value
  }
  if (command === 'turn' || command === 'round' || command === 'seed') {
    state[command === 'seed' ? 'randomState' : command] = number(seat)
    return
  }
  if (seat !== 'p1' && seat !== 'p2') throw new Error('请选择 p1 或 p2。')
  const player = state.players[seat]
  if (command === 'set' && playerFields.some(key => key === field)) {
    player[field as typeof playerFields[number]] = number(args[0])
    return
  }
  if (command === 'burden' && commands.some(key => key === field)) {
    player.burden[field as keyof Player['burden']] = number(args[0])
    return
  }
  function card(id: string): Card {
    if (!Object.hasOwn(battleCatalog.cards, id)) throw new Error('未知游戏牌 ' + id)
    return { id: crypto.randomUUID(), definitionId: id }
  }
  if (command === 'zone' && zoneNames.some(key => key === field)) {
    player[field as typeof zoneNames[number]] = splitChallengeCardNames(args.join(' ')).map(card)
    return
  }
  if (command === 'image') {
    player.image = field === 'none' ? null : { card: card(splitChallengeCardNames(field ?? '')[0]), durability: number(args[0]) }
    return
  }
  if (command === 'unit' && lanes.some(lane => lane === field)) {
    const index = player.units.findIndex(unit => unit.lane === field)
    const current = player.units[index]
    const [fieldOrCard, value] = args
    if (unitFields.some(key => key === fieldOrCard)) current[fieldOrCard as typeof unitFields[number]] = number(value)
    else if (fieldOrCard === 'status' && (value === 'ALIVE' || value === 'DORMANT' || value === 'NOT_DEPLOYED')) current.status = value
    else {
      const id = splitChallengeCardNames(fieldOrCard ?? '')[0]
      if (!Object.hasOwn(battleCatalog.units, id)) throw new Error('未知随从或属性 ' + fieldOrCard)
      player.units[index] = createUnit(battleCatalog.units[id], current.id, current.order, current.lane)
      if (value === 'ALIVE' || value === 'DORMANT' || value === 'NOT_DEPLOYED') player.units[index].status = value
      if (value === 'DORMANT') player.units[index].sleep = player.units[index].baseSleep
    }
    return
  }
  throw new Error('无法识别命令。请参照场景控制台示例。')
}

export function executeChallengeSceneCommands(scene: GameState, commands: string) {
  const next = structuredClone(scene)
  for (const line of commands.split('\n').map(line => line.trim()).filter(Boolean)) runSceneCommand(next, line)
  return challengeScene(next, battleCatalog)
}
