import { replayAnimation, replayState, type MatchReplay } from '../../data/matchReplay'
import { sampleDeck } from '../../data/collection'
import { act, createMatch, event, legalActions, resolve } from '../../engine/game'
import type { Action, Catalog, GameState } from '../../engine/model'
import { createUnit } from '../../engine/setup'
import { createPresentationRecorder, type PresentationStep } from './records'
import { assignmentKey, transfersFromSource, type EffectAssignments, type EffectRow } from './visualEffects'

export type EffectScenario = { recording?: Pick<MatchReplay, 'names' | 'skins'>; base: GameState; game: GameState; steps: PresentationStep[]; transfer?: [string, string]; sameAsBasic?: true }

// Resolve a disposable match. Never write preview assignments into the live profile.
export function effectScenario(catalog: Catalog, row: EffectRow, assignments: EffectAssignments, form = '10.1'): EffectScenario | undefined {
  const scene = simulate(catalog, row, assignments, form)
  if (!scene.steps.length) return
  const check = compareAssignment(row, assignments, scene.steps, config => simulate(catalog, row, config, form).steps)
  return check && matchedScenario(scene, check)
}

type Comparison = { alternate: PresentationStep[]; sameAsBasic?: true }

function compareAssignment(row: EffectRow, assignments: EffectAssignments, steps: PresentationStep[],
  replay: (config: EffectAssignments) => PresentationStep[]): Comparison | undefined {
  const alternate = replay(alternateAssignments(row, assignments))
  const original = signature(steps)
  if (alternate.length && original !== signature(alternate)) return { alternate }
  // An unmodified cast may share the basic animation. Verify the exact row with
  // a distinctive probe, but never send that probe to the playback component.
  if (row.replacement || assignments[row.key] === 'none') return
  const probe = replay({ ...assignments, [row.key]: assignments[row.key] === 'lightning' ? 'hammer' : 'lightning' })
  if (probe.length && original !== signature(probe)) return { alternate, sameAsBasic:true }
}

function matchedScenario(scene: EffectScenario, { alternate, sameAsBasic }: Comparison): EffectScenario {
  if (sameAsBasic) return { ...scene, sameAsBasic }
  const baseline = alternate.flatMap(step => step.cues)
  const transfers = scene.steps.flatMap(step => step.cues).filter((cue, i) =>
    cue.visuals?.includes('steal') && !baseline[i]?.visuals?.includes('steal'))
  const hit = transfers[0]
  if (transfers.length === 1 && hit.targets.length === 1 && hit.source !== hit.targets[0]) {
    const units = Object.values(scene.base.players).flatMap(player => player.units)
    const source = units.find(unit => unit.id === hit.source)?.definitionId
    const target = units.find(unit => unit.id === hit.targets[0])?.definitionId
    if (source && target) scene.transfer = transfersFromSource(hit) ? [source, target] : [target, source]
  }
  return scene
}

function alternateAssignments(row: EffectRow, assignments: EffectAssignments): EffectAssignments {
  return { ...assignments, [row.key]: row.replacement
    ? assignments[row.key] === 'mist' ? 'glow' : 'mist'
    : assignments[row.key] === 'none' ? 'lightning' : 'none' }
}

const signature = (steps: PresentationStep[]) => JSON.stringify(steps.flatMap(step => step.cues.map(c =>
    [c.kind, c.source, c.targets, c.visuals, c.replacementAnimation, c.areas?.map(a => a.style)])))

function simulate(catalog: Catalog, row: EffectRow, assignments: EffectAssignments, form: string): EffectScenario {
  // Use an active-only bystander opposite the acting seat. John Stapp would
  // otherwise fire a random volley before every paid action in the preview.
  const neutral = { ...sampleDeck, units: sampleDeck.units.map(id =>
    id === 'classic-js' && catalog.units['wulin-smith'] ? 'wulin-smith' : id) }
  let game = createMatch(catalog, { p1: sampleDeck, p2: neutral }, 32)
  const p = game.players.p1
  const definition = catalog.units[row.definitionId]
  const slot = p.units[1]
  if (definition && row.group !== 'masterOffer') p.units[1] = createUnit(definition, slot.id, slot.order, slot.lane)
  const caster = p.units[1]
  for (const player of Object.values(game.players)) for (const unit of player.units) unit.status = 'ALIVE'
  p.energy = p.energyCap = 7
  p.ownTurns = 7
  const card = { id: 'preview-card', definitionId: row.definitionId }
  const gordon = row.tag === 'capital:gordon'
  if (row.group === 'entry') caster.status = 'NOT_DEPLOYED'
  if (gordon) {
    p.deck = [{ id: 'debt', definitionId: 'capital-20' }]
    p.energy = 0
    p.diceWeights = [0,0,0,0,0,1]
  } else if (row.group === 'draw') p.deck = [card]
  else if (!definition && row.group === 'active') p.image = { card, durability: 3 }
  else if (!definition) p.hand = [card]
  const enemy = game.players.p2.units[1]
  const timing = row.group.split(':')[1]
  const gameCard = catalog.cards[row.definitionId]
  const rule = (definition?.skills.passive ?? gameCard?.triggers)?.find(r => r.event === timing && (r.stage ?? 'when') === row.group.split(':')[2])
  const cipher = !!rule && gameCard?.type === 'cipher'
  const actor = rule?.scope === 'opponent' || (cipher && !gameCard.cipherOnOwnTurn) ? 'p2' : 'p1'
  if (rule && gameCard && (cipher || gameCard.type === 'image')) {
    p.hand = []
    if (cipher) p.ciphers = [card]
    else p.image = { card, durability: gameCard.durability ?? 1 }
  }
  if (rule?.godsGate === 'imageDamage') p.image = { card: { id:'factory', definitionId:'classic-09' }, durability:4 }
  if (rule?.godsGate === 'health15Damage' || rule?.godsGate === 'health15' || rule?.godsGate === 'attackHealth20') p.health = 15
  if (rule?.godsGate === 'enemyTurn') game.active = 'p2'
  if (row.tag === 'pluginImpact' || row.tag === 'potato:voodooDamage') {
    p.hand = []
    caster.plugin = {card, durability:gameCard.durability ?? null, maxDurability:gameCard.durability ?? null}
    if (row.tag === 'pluginImpact') enemy.block = true
  }
  if (row.tag === 'gainMarkBuffs' && caster.marks) caster.marks.count = 2
  if (row.tag === 'gods:wakeShortest' || row.tag === 'knight:legacyWake') {
    p.units[0].status = 'DORMANT'
    p.units[0].sleep = 1
  }
  if (timing === 'ATTACK') {
    game.active = actor
    game.players[actor].energy = 4
    if (rule?.godsGate === 'attackHealth20') p.units[1].status = 'NOT_DEPLOYED'
  }
  if (rule?.eligible === 'lethalGuardDamage' && rule.effect.definitions?.[0]) {
    const guard = catalog.units[rule.effect.definitions[0]]
    p.units[1] = createUnit(guard, slot.id, slot.order, slot.lane)
    p.units[1].status = 'ALIVE'
    p.health = 1
  }
  const playTrigger = timing === 'PLAY_CARD' || timing === 'SPEND_ENERGY' || timing === 'PLACE_CIPHER'
  if (playTrigger) {
    const player = game.players[actor]
    game.active = actor
    player.energy = player.energyCap = 7
    if (rule?.capitalGate === 'bubble') player.cardsUsedThisTurn = 2
    const placeCipher = rule?.playedType === 'cipher' || timing === 'PLACE_CIPHER'
    const definitionId = placeCipher ? 'classic-13' : rule?.playedType === 'plugin' || row.tag === 'wulin:kamiizumiMark' ? 'wulin-6' : 'classic-05'
    player.hand = [{ id:'played', definitionId, derived: rule?.derivedPlay,
      ...(row.tag === 'wulin:ronin' || row.tag === 'avalon:oberon' ? { phantom:true } : {}) }]
  } else if (cipher) game.active = actor
  if (timing === 'SWAP') caster.currentHealth = Math.max(1,caster.currentHealth-2)
  // Seed the board before recording, so both comparison runs use the same legal targets.
  if (['capital:durability','potato:shatterImages','knight:fortify','knight:defenses'].includes(row.tag))
    p.image = { card: { id:'factory', definitionId:'classic-09' }, durability:2 }
  if (row.tag === 'archiveDiscardTop' || row.tag === 'potato:shatterImages')
    p.discard.push({ id:'archived', definitionId:'classic-05' })
  if (row.tag === 'rebuildFromRemoved') game.removedCards.push({ owner:'p1', card:{ id:'removed', definitionId:'classic-02' } })
  if (row.tag === 'energyPerUndeployed' || row.tag === 'toggleDeployment') {
    p.units[0].status = 'NOT_DEPLOYED'
    p.energy = 4
  }
  if (row.tag === 'capital:bribe') p.hand.unshift({ id:'gift', definitionId:'classic-01' })
  if (row.tag === 'avalon:calamity') game.players.p2.hand = [{ id:'maggot', definitionId:'avalon-14.1' }]
  if (row.tag === 'avalon:swordInStone') {
    p.units[1] = createUnit(catalog.units['knights-yase'],slot.id,slot.order,slot.lane)
    p.units[1].status = 'ALIVE'
  }
  if (row.tag === 'avalon:mercy') p.deck = p.deck.filter((c,i,all) => all.findIndex(x=>x.definitionId===c.definitionId)===i)
  if (row.tag === 'gods:smiteEnemies') game.round = caster.baseAttack + 1
  if (row.tag === 'wulin:smith') p.hand = [{ id:'equipment', definitionId:'wulin-6' }]
  if (row.tag === 'wulin:overcome' || row.tag === 'wulin:sharpen' || row.tag === 'wulin:morganTransfer' || row.tag === 'wulin:muguiying')
    caster.plugin = { card:{ id:'staff', definitionId:'wulin-14' }, durability:2, maxDurability:5 }
  if (row.tag === 'wulin:bayardMark' || row.tag === 'wulin:quixote') caster.block = true
  if (caster.marks && (row.tag === 'wulin:bayardVolley' || row.tag === 'wulin:kamiizumiAttack')) caster.marks.count = 3
  if (['wake','reduceAllAlliedSleep','reduceRandomSleep','star:starlight','star:oneSleep','gods:descend','avalon:mercy'].includes(row.tag)) {
    caster.status = 'DORMANT'
    caster.sleep = 2
  }
  if (actor === 'p2' && catalog.units['wulin-smith']) {
    const bystander = p.units[2]
    p.units[2] = createUnit(catalog.units['wulin-smith'], bystander.id, bystander.order, bystander.lane)
    p.units[2].status = 'ALIVE'
  }
  const source = actor === 'p1' ? caster : enemy
  if (row.tag === 'offerCopy') caster.marks = { count: 40 }
  if (row.tag === 'avalon:merlinTransform') caster.marks = { count: 5 }
  if (row.group === 'marks' && caster.marks?.limit) caster.marks.count = caster.marks.limit
  if (row.entryOf) p.units[0].status = 'NOT_DEPLOYED'
  if (timing === 'WAKE') { source.status = 'DORMANT'; source.sleep = 0 }
  if (timing === 'ENTER') source.status = 'NOT_DEPLOYED'
  if (row.tag === 'knight:grail' || row.tag === 'gods:relief' || timing === 'HEAL' || row.tag.toLowerCase().includes('heal')) {
    const followUpHeal = gameCard?.effects.find(effect => effect.followUp?.handler === 'heal')?.followUp
    p.health = Math.max(1, p.health - (followUpHeal?.amount ?? 6))
    for (const unit of p.units) unit.currentHealth = Math.max(1, unit.currentHealth - 2)
  }
  if (timing === 'ROLL_DICE' && rule?.diceFace)
    game.players[actor].diceWeights = Array.from({length:6}, (_, i) => Number(i+1 === rule.diceFace))
  if (!definition && timing?.startsWith('IMAGE_')) p.image = { card, durability: 1 }
  if (row.group === 'release' || row.group === 'view') p.hand = []
  if (row.tag === 'capital:opportunity') p.energy = 3
  if (row.tag === 'knight:cityBuild') p.deck = [{id:'factory',definitionId:'classic-09'}]
  if (row.tag === 'capital:deadCat') p.health = 0
  if (timing === 'DISCARD') p.hand = [{id:'discard-cost',definitionId:'classic-02'}]
  if (row.tag === 'atOpponentTurnEnd' || (row.tag === 'destroyUnit' && row.definitionId === 'classic-15')) {
    caster.status = 'DORMANT'
    caster.sleep = 2
  }
  let auraAttack: string | undefined
  if (row.group === 'aura') {
    // Do not let John Stapp's unrelated energy-spend volley obscure contact.
    for (const player of Object.values(game.players)) {
      const bystander = player.units[2]
      player.units[2] = createUnit(catalog.units['classic-fansuo'], bystander.id, bystander.order, bystander.lane)
      player.units[2].status = 'NOT_DEPLOYED'
    }
    const defensive = ['taunt','tauntCunning','guardLowHealth'].includes(row.tag)
    if (defensive) {
      game.active = 'p2'
      game.players.p2.energy = game.players.p2.energyCap = 7
      const slot = game.players.p2.units[1]
      const attacker = createUnit(catalog.units['classic-fansuo'], slot.id, slot.order, slot.lane)
      attacker.status = 'ALIVE'
      game.players.p2.units[1] = attacker
      auraAttack = attacker.id
      if (row.tag === 'guardLowHealth') {
        p.health = 15
        p.units[0].status = 'NOT_DEPLOYED'
        auraAttack = game.players.p2.units[0].id
      }
    } else if (row.tag === 'warrenNeighbors' || row.tag === 'deathSkillRepeat') {
      const first = p.units[0]
      const ally = row.tag === 'warrenNeighbors' ? 'capital-wolun' : 'potato-xieyunjuan'
      p.units[0] = createUnit(catalog.units[ally], first.id, first.order, first.lane)
      p.units[0].status = 'ALIVE'
      if (row.tag === 'warrenNeighbors') auraAttack = caster.id
    } else if (row.tag === 'evelynSupport') {
      const first = p.units[0]
      p.units[0] = createUnit(catalog.units['capital-yilishabai'], first.id, first.order, first.lane)
      p.units[0].status = 'ALIVE'
      game.active = 'p2'
      game.players.p2.energy = game.players.p2.energyCap = 7
      auraAttack = game.players.p2.units[0].id
    } else if (row.tag === 'freezePlayBurden' || row.tag === 'retainHealthRecord') {
      p.burden.PLAY_CARD = 2
      p.hand = [{id:'booster',definitionId:'classic-05'}]
    } else if (row.tag === 'vivianeSilence' || row.tag === 'morganaCiphers') {
      p.hand = [{id:'scheme', definitionId:'classic-13'}]
      if (row.tag === 'morganaCiphers') caster.healthAuraModifier = caster.currentHealth = 1
    } else if (row.tag === 'predictMarket') {
      p.image = {card:{id:'market',definitionId:'capital-5.1'},durability:3}

    } else if (row.tag === 'phantomDebt') {
      p.hand = [{id:'debt',definitionId:'capital-20',derived:true,phantom:true}]
    } else if (row.tag === 'healthyOwnerAttackBan') {
      p.health = 19
    } else if (row.tag === 'attackStunned') {
      game.players.p2.units[0].stun = 1
      auraAttack = p.units[0].id
    } else if (row.tag === 'burdenAttack' || row.tag === 'attackAsDice') {
      if (row.tag === 'attackAsDice') caster.temporaryAttackModifier = 1
      auraAttack = caster.id
    } else if (row.tag === 'morganPlugins' || row.tag === 'alliedEvade') {
      game.active = 'p2'
      game.players.p2.energy = game.players.p2.energyCap = 7
      enemy.baseAttack = 2
      if (row.tag === 'morganPlugins') caster.plugin = {
        card:{id:'staff',definitionId:'wulin-14'}, durability:5, maxDurability:5,
      }
      auraAttack = enemy.id
    } else if (row.tag === 'firstCardDamage' || row.tag === 'extraCardDamage') {
      p.hand = [{id:'drone', definitionId:'classic-02'}]
    } else if (row.tag === 'elaineGrail') {
      p.deck = p.deck.filter((c,i,all) => all.findIndex(x=>x.definitionId===c.definitionId)===i)
      p.hand = []
    } else if (row.tag === 'attackTough') {
      auraAttack = p.units[0].id
      p.units[0].currentHealth = 1
    } else if (row.tag === 'isolatedFrenzy') {
      p.units[0].status = p.units[2].status = 'NOT_DEPLOYED'
      caster.attacks = 1
      auraAttack = caster.id
    } else if (row.tag === 'heavyStrike' || row.tag === 'pietroPlugins') {
      if (row.tag === 'pietroPlugins') caster.plugin = {
        card:{id:'staff',definitionId:'wulin-14'}, durability:5, maxDurability:5,
      }
      enemy.permanentHealthModifier += 10
      enemy.currentHealth += 10
      auraAttack = caster.id
    }
  }
  if (rule?.godsGate === 'health10') p.health = 10
  if (rule?.godsGate === 'health5Damage') p.health = 5
  if (row.tag === 'gods:seal') Object.assign(game.players.p2.units[0], { status:'DORMANT', sleep:1 })
  if (row.tag === 'gods:doubleCost') game.players[actor].burden.PLAY_CARD = 2
  if (row.tag === 'gods:leviathanRelease') game.removedCards.push({owner:'p1',card:{id:'removed',definitionId:'classic-05'}})
  if (row.tag === 'avalon:blindLove') game.players.p2.units[0].currentHealth -= 2
  if (row.tag === 'potato:undertakerWake') source.sleep = 2
  if (row.tag === 'star:aquariusShield' && caster.marks) caster.marks.count = 2
  if (row.tag === 'avalon:morganaTurn') {
    p.avalonCipherActivations = 3
    p.hand = [{id:'reserve-cipher',definitionId:'classic-13'}]
    caster.healthAuraModifier = caster.currentHealth = 2
    p.ciphers = [{id:'fourth-cipher',definitionId:'classic-13'}]
    game.active = 'p2'
  }
  if (row.tag === 'potato:prince') caster.lastAttackTurn = game.turn
  if (row.tag === 'avalon:merlinMarks') p.avalonOrKnightsPlayedTurn = game.turn
  if (row.definitionId === 'capital-17') p.image = {card:{id:'market',definitionId:'capital-5.2'},durability:3}
  if (row.tag === 'capital:gini') enemy.evade = true
  if (row.tag === 'avalon:greenKnight') caster.currentHealth -= 1
  if (row.tag === 'star:gemini' || row.tag === 'avalon:spellVamp') p.health -= 5
  if (rule?.eligible === 'attackKill') enemy.currentHealth = 1
  if (row.tag === 'avalon:balin') {
    enemy.baseAttack = 2
    enemy.permanentHealthModifier += 10
    enemy.currentHealth += 10
  }
  if (row.tag === 'star:pisces') p.hand = [{id:'scheme', definitionId:'classic-13'}]
  if (row.tag === 'knight:mordred') p.discard = Object.values(catalog.cards)
    .filter(c => c.type === 'audio').slice(0, definition.discardAudioThreshold)
    .map(c => ({id:'track-' + c.id, definitionId:c.id}))
  if (row.tag === 'star:taurus') Object.assign(p.units[0], {status:'DORMANT', sleep:2})
  const base = structuredClone(game)
  const steps: PresentationStep[] = []
  const perform = (action: Action) => {
    const recorder = createPresentationRecorder(game, catalog, assignments)
    const result = act(game, catalog, action, undefined, recorder.observe)
    if (!result.ok) return false
    steps.push(...recorder.steps)
    game = result.state
    return true
  }
  const trigger = (input: ReturnType<typeof event>) => {
    const recorder = createPresentationRecorder(game, catalog, assignments)
    resolve(game, catalog, [input], undefined, null, recorder.observe)
    steps.push(...recorder.steps)
  }
  // Start at the threshold event, using the same ordered effects as markLimitEvent.
  if (auraAttack) perform({ type:'ATTACK', unitId:auraAttack })
  else if (row.tag === 'firstCardDamage' || row.tag === 'extraCardDamage')
    perform({type:'PLAY_CARD',cardId:'drone',targetId:'p2'})
  else if (row.tag === 'phantomDebt')
    perform({type:'PLAY_CARD',cardId:'debt'})
  else if (row.tag === 'elaineGrail') trigger(event('DRAW','p1'))
  else if (row.tag === 'offTurnImmunity') perform({type:'END_TURN'})
  else if (row.tag === 'healthyOwnerAttackBan') trigger(event('HEAL','p1','p1',['p1'],{amount:4}))
  else if (row.tag === 'deathSkillRepeat') trigger(event('DEATH','p1',p.units[0].id,[p.units[0].id],{destroy:true}))
  else if (row.tag === 'freezePlayBurden' || row.tag === 'retainHealthRecord')
    perform({type:'PLAY_CARD',cardId:'booster',targetId:caster.id})
  else if (row.tag === 'vivianeSilence' || row.tag === 'morganaCiphers')
    perform({type:'PLAY_CARD',cardId:'scheme'})
  else if (row.tag === 'predictMarket') trigger(event('TURN_START','p1','p1'))
  else if (row.group === 'marks' && definition?.marks?.onLimit)
    trigger(event('SKILL_EFFECT', 'p1', caster.id, [], {
      effects: definition.marks.onLimit, markThreshold: true, unitDefinitionId: definition.id,
    }))
  else if (row.group === 'masterOffer')
    trigger(event('CARD_EFFECT','p1','p1',[],{ effects: [{ handler:'wulin', wulin:'masterOffer' }] }))
  else if (row.group === 'release')
    trigger(event('CARD_EFFECT','p1',card.id,[],{ releasedCard: card }))
  else if (row.group === 'view')
    trigger(event('CARD_EFFECT','p1',card.id,[],{ viewedCard: card, effects: catalog.cards[row.definitionId].onViewed }))
  else if (row.group === 'discard' || timing === 'DISCARD') {
    const discarded = p.hand[0]
    trigger(event('DISCARD','p1',discarded.id,[discarded.id],{ card:discarded, fromHand:true }))
  }
  else if (row.tag === 'avalon:morganaTurn')
    trigger(event('CARD_STAGE','p1',p.ciphers[0].id,[],{card:p.ciphers[0],fromCipher:true}))
  else if (row.tag === 'avalon:wisdom') trigger(event('RECEIVE_DAMAGE','p1',caster.id,['p2'],{amount:2,damageSource:'ATTACK_DAMAGE'}))
  else if (timing === 'PLAYER_DEATH') trigger(event('PLAYER_DEATH','p1','p1',['p1']))
  else if (playTrigger) {
    const options = legalActions(game,catalog).filter(a => a.type === 'PLAY_CARD' && a.cardId === 'played')
    const target = row.tag === 'star:scorpio' ? p.units[0].id : rule?.godsGate === 'enemyCharacter' ? enemy.id
      : rule?.godsGate === 'selfTargetedPlay' || row.tag === 'wulin:kamiizumiMark' ? caster.id : actor === 'p1' ? enemy.id : caster.id
    const action = options.find(a => a.type === 'PLAY_CARD' && a.targetId === target) ?? options[0]
    if (action) perform(action)
  }
  else if (timing === 'SWAP') perform({type:'SWAP',lane:'left'})
  else if (rule?.eligible === 'attackKill' || row.tag === 'star:gemini' || row.tag === 'avalon:balin')
    perform({type:'ATTACK',unitId:caster.id})
  else if (timing === 'LEAVE' && rule?.eligible === 'otherAlliedDeparture')
    trigger(event('LEAVE','p1',p.units[0].id,[p.units[0].id]))
  else if (row.tag === 'potato:undertakerWake') trigger(event('WAKE',actor,source.id,[source.id],{forced:true}))
  else if (timing === 'WAKE' || timing === 'ENTER' || timing === 'LEAVE')
    trigger(event(timing, actor, source.id, [source.id]))
  else if (timing === 'DRAW' || timing === 'ROLL_DICE') trigger(event(timing,actor,source.id,[source.id]))
  else if (row.tag === 'gods:overheal') trigger(event('HEAL','p1',caster.id,[p.units[0].id],{amount:6}))
  else if (row.tag === 'avalon:blindLove') trigger(event('HEAL','p2',enemy.id,[game.players.p2.units[0].id],{amount:2}))
  else if (row.tag === 'avalon:spellVamp') trigger(event('RECEIVE_DAMAGE','p1',caster.id,[enemy.id],{amount:2,damageSource:'CARD_DAMAGE'}))
  else if (timing === 'HEAL') trigger(event('HEAL',actor,source.id,[source.id],{amount:2}))
  else if (timing === 'DEAL_DAMAGE') trigger(event('DEAL_DAMAGE',actor,source.id,[actor==='p1'?enemy.id:caster.id],{amount:2}))
  else if (timing === 'IMAGE_DECAY' || timing === 'IMAGE_DESTROY')
    trigger(event(timing,'p1',card.id,[card.id],{amount:1}))
  else if (gordon || row.group === 'draw') trigger(event('DRAW','p1'))
  else if (row.group === 'entry') trigger(event('ENTER','p1',caster.id,[caster.id]))
  else if (timing === 'DEATH') {
    const target = rule?.selfTarget
      ? caster : rule?.scope === 'owner' ? p.units[0] : enemy
    trigger(event('DEATH',p.units.includes(target) ? 'p1' : 'p2',target.id,[target.id],{ destroy: true }))
  } else if (row.group.startsWith('trigger:TURN_END:')) perform({ type: 'END_TURN' })
  else if (row.group.startsWith('trigger:TURN_START:')) trigger(event('TURN_START',actor,actor))
  else if (row.group === 'active' && definition) perform({ type: 'ACTIVE_SKILL', unitId: caster.id })
  else if (row.group === 'active') perform({ type: 'ACTIVE_IMAGE', cardId: card.id })
  else if (!definition && (row.group === 'play' || row.group === 'correct-guess' || row.group === 'equip' || row.entryOf)) {
    const action = legalActions(game,catalog).find(a => a.type === 'PLAY_CARD' && a.cardId === card.id)
    if (action) perform(action)
  } else if (timing === 'ATTACK') {
    if (!perform({type:'ATTACK', unitId:source.id}))
      trigger(event('ATTACK', actor, source.id, [actor === 'p1' ? enemy.id : caster.id]))
  }
  else if (timing === 'RECEIVE_DAMAGE') {
    const outgoing = row.tag === 'wulin:huangdongDamage' || rule?.targetScope === 'opponent' || rule?.scope === 'owner'
    const victim = outgoing ? 'p2' : 'p1'
    const target = rule?.forPlayerOnly ? victim : outgoing ? enemy.id : rule?.eligible === 'otherAlliedDamage' ? p.units[0].id : caster.id
    trigger(event('RECEIVE_DAMAGE',outgoing?'p1':'p2',outgoing?caster.id:enemy.id,[target],{ amount: 2, damageSource: 'ATTACK_DAMAGE' }))
  }

  const settleChoices = () => {
    for (let i=0; i<5 && game.pendingChoice; i++) {
      const { options, continuation } = game.pendingChoice
      const answer = row.group === 'correct-guess' && continuation?.kind === 'starChoice' && continuation.answerId
      const option = (answer && options.find(o => o.id === answer)) ||
        (gordon && options.find(o => o.id === form)) || options.find(o => o.kind === 'unit') || options[0]
      if (!option || !perform({ type: 'CHOOSE_OPTION', optionId: option.id })) break
    }
  }
  settleChoices()
  // Keep the initiating play and the actual delayed resolution in one preview.
  // Never synthesize a buff or kill when the engine declines a follow-up.
  const timed = game.timedEffects?.find(t => t.kind === 'swap' && t.sourceId === card.id)
  if (timed && row.tag === 'modifyStats') {
    const unit = game.players.p1.units.find(u => u.id === timed.targetId)
    if (unit && perform({type:'SWAP',lane:unit.lane === 'right' ? 'right' : 'left'})) settleChoices()
  }
  const nextRound = row.tag === 'capital:deadCat' || game.turnEndEffects.some(t => t.sourceId === card.id && t.turnOwner === 'p2') ||
    game.timedEffects?.some(t => t.sourceId === card.id && t.kind === 'turnStart')
  const delayedThreshold = row.group === 'marks' && game.turnEndEffects.some(t =>
    t.origin?.definitionId === row.definitionId && t.turnOwner === 'p1' && assignmentKey(row.definitionId, row.group, t.effect) === row.key)
  const ends = nextRound ? 2 : delayedThreshold || game.turnEndEffects.some(t => t.sourceId === card.id && t.turnOwner === 'p1') ? 1 : 0
  for (let turn=0; turn<ends && !game.winner && !game.pendingChoice; turn++) {
    if (!perform({type:'END_TURN'})) break
    settleChoices()
  }
  return { base, game, steps }
}


// Compare the same action with only this assignment changed. A matching style
// played by some other card in the same event chain is not a valid preview.
export async function recordedScenario(replay: MatchReplay, catalog: Catalog, row: EffectRow,
  assignments: EffectAssignments, signal: AbortSignal): Promise<EffectScenario | undefined> {
  // Assignment playback requires the unprojected board and command stream.
  if (replay.audience !== undefined) return
  for (let i=1; i<replay.frames.length; i++) {
    if (signal.aborted) return
    if (!replay.frames[i].action) continue
    const steps = replayAnimation(replay, i, catalog, assignments)
    if (steps.length) {
      const check = compareAssignment(row, assignments, steps, config => replayAnimation(replay, i, catalog, config))
      if (check)
        return matchedScenario({ base: replayState(replay, i-1), game: replayState(replay, i), steps,
          recording: { names: replay.names, skins: replay.skins } }, check)
    }
    if (i % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0))
  }
}

