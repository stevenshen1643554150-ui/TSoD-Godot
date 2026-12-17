import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createTeamMatch } from './game'
import { cardTargets } from './actions'
import { adjacentUnits } from './starEffects'
import { charactersInResolutionOrder, unitsInResolutionOrder, unitAt } from './model'
import { teamSeats } from './teamBattle'

function start() {
  const decks = {p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck}
  const game = createTeamMatch(battleCatalog, decks, 17, false, undefined, true, true)
  for (const p of Object.values(game.players)) {
    p.energy = 7
    // Isolate area damage from the sample deck's energy-spend triggers.
    for (const unit of p.units) Object.assign(unit, { status: 'ALIVE', silencedUntilCleanse: true })
  }
  return game
}
for (const seat of teamSeats) {
  it('按场、列、敌我顺序结算并锁定对象 ' + seat, () => {
    const s = start()
    s.active = seat
    const order = seat === 'p1' || seat === 'p3' ? ['p2','p1','p4','p3'] : ['p1','p2','p3','p4']
    const ids = [0,2].flatMap(i => [0,1,2].flatMap(n => order.slice(i,i+2).map(p => p + '-unit-' + n)))
    expect(charactersInResolutionOrder(s)).toEqual([...ids,...order])
    s.players[seat].hand = [{id:'sweep',definitionId:'classic-03'}]
    const result = act(s,battleCatalog,{type:'PLAY_CARD',cardId:'sweep'})
    if (!result.ok) throw Error(result.error)
    const hits = result.state.history.slice(s.history.length).filter(e=>e.type==='RECEIVE_DAMAGE')
    expect(hits.map(e=>e.targets[0])).toEqual([...ids,...order])
  })
  it('军用无人机允许点选全部牌手 ' + seat, () => {
    const s = start()
    s.players.p1.hand = [{id:'drone',definitionId:'classic-02'}]
    const targets = cardTargets(s,'p1',battleCatalog.cards['classic-02'].targetRules,battleCatalog)
    expect(targets).toHaveLength(16)
    const result = act(s,battleCatalog,{type:'PLAY_CARD',cardId:'drone',targetId:seat})
    if (!result.ok) throw Error(result.error)
    expect(result.state.players[seat].health).toBe(s.players[seat].health-5)
  })
}
it('跨场相邻，首尾不相邻，跨场交换后顺序随站位变化，归属不变',()=>{
  const s=start(), a=s.players.p1,b=s.players.p3
  const right=unitAt(a,'right')!, left=unitAt(b,'left')!
  expect(adjacentUnits(s,'p1',right)).toEqual([a.units[1],left])
  expect(adjacentUnits(s,'p1',a.units[0])).toEqual([a.units[1]])
  a.slots.right=left.id
  b.slots.left=right.id
  left.lane='right'
  right.lane='left'
  expect(unitsInResolutionOrder(s)[5]).toEqual({playerId:'p3',unit:left})
  expect(adjacentUnits(s,'p1',right)).toEqual([left,b.units[1]])
  expect(cardTargets(s,'p1',{side:'ally',kind:'unit'},battleCatalog,right.id)).toHaveLength(6)
})


function openWindow() {
  const s = start()
  for (const id of teamSeats) s.players[id].ciphers = [{id:'copy-'+id,definitionId:'yuepunk-2'}]
  s.players.p1.hand = [{id:'drone',definitionId:'classic-02'}]
  const played = act(s,battleCatalog,{type:'PLAY_CARD',cardId:'drone',targetId:'p4'})
  if (!played.ok) throw Error(played.error)
  return played.state
}
it('两名敌方牌手同时获得独立密文选项，放弃后等另一人，确认后重新询问', async ()=>{
  const { projectOnlineGame } = await import('../online/projection')
  const s = openWindow()
  expect(Object.keys(s.cipherOffers!)).toEqual(['p2','p4'])
  expect(projectOnlineGame(s,'p4').pendingChoice?.options[0].id).toBe('copy-p4')
  expect(projectOnlineGame(s,'p1').pendingChoice).toBeUndefined()
  expect(projectOnlineGame(s,'p2').cipherOffers).toBeUndefined()
  expect(act(s,battleCatalog,{type:'CHOOSE_OPTION',cipherSeat:'p4',optionId:'copy-p2'}).ok).toBe(false)
  const pass = act(s,battleCatalog,{type:'CHOOSE_OPTION',cipherSeat:'p2',optionId:'cipher:decline'})
  if(!pass.ok) throw Error(pass.error)
  expect(pass.state.pendingChoice?.owner).toBe('p4')
  const use = act(pass.state,battleCatalog,{type:'CHOOSE_OPTION',cipherSeat:'p4',optionId:'copy-p4'})
  if(!use.ok) throw Error(use.error)
  expect(use.state.pendingChoice?.owner).toBe('p2')
  expect(use.state.players.p4.ciphers).toHaveLength(0)
  expect(use.state.players.p3.ciphers).toHaveLength(1)
})
it('右场可率先响应，静默只对本人有效，双方放弃继续结算',()=>{
  const s = openWindow()
  const right=act(s,battleCatalog,{type:'CHOOSE_OPTION',cipherSeat:'p4',optionId:'copy-p4'})
  if(!right.ok) throw Error(right.error)
  expect(right.state.pendingChoice?.owner).toBe('p2')
  const mute=act(s,battleCatalog,{type:'CHOOSE_OPTION',cipherSeat:'p4',optionId:'cipher:decline',muteCipherWave:true})
  if(!mute.ok) throw Error(mute.error)
  expect(mute.state.mutedCipherWave).toEqual({p4:true})
  const pass=act(mute.state,battleCatalog,{type:'CHOOSE_OPTION',cipherSeat:'p2',optionId:'cipher:decline'})
  if(!pass.ok) throw Error(pass.error)
  expect(pass.state.pendingChoice).toBeUndefined()
  expect(pass.state.players.p4.health).toBe(s.players.p4.health-5)
})


it('换岗跨场交换同一牌手的另外两名随从，归属不变', () => {
  const s = start()
  const a = s.players.p2, b = s.players.p4
  const [left, middle, right] = a.units
  const neighbor = b.units[0]
  a.slots.right = neighbor.id
  b.slots.left = right.id
  neighbor.lane = 'right'
  right.lane = 'left'
  s.players.p1.hand = [{id:'switch',definitionId:'classic-06'}]
  const result = act(s,battleCatalog,{type:'PLAY_CARD',cardId:'switch',targetId:left.id})
  if (!result.ok) throw Error(result.error)
  expect(result.state.players.p2.slots).toEqual({left:left.id,middle:right.id,right:neighbor.id})
  expect(result.state.players.p4.slots.left).toBe(middle.id)
  expect(result.state.players.p2.units.map(u=>u.lane)).toEqual(['left','left','middle'])
})
