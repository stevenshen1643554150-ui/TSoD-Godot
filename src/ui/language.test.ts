import { afterEach, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { battleCatalog, collection } from '../data/collection'
import { avalonCatalog } from '../data/avalon'
import { wulinCatalog } from '../data/wulin'
import { derived } from '../data/legacyCollectionData'
import { displayCardDescription, displayCardName, displayPack } from './cardLanguage'
import { currentLanguage, setLanguage, t } from './language'
import { displayKeyword } from './KeywordReference'
import { characterKeyword } from './keywords'
import { HintSettings } from './HintSettings'
import { NoticeSettings } from './Arcade'
import { plazaSettlementText } from './plazaNoticeLanguage'
import { displayBattlePlayerName } from './displayNames'
import { CardShowcase, SkillSweep } from './presentation/playback'
import { previewOfCard } from './CardPreview'
import type { Cue } from './presentation/records'
import { PlazaPortalFace, PlazaTableFace } from './PlazaMap'
import { plazaEntrances } from '../data/plazaLayout'
import { SoundPreview } from './SoundPreview'
import { visualEffects } from './presentation/visualEffects'

afterEach(() => setLanguage('zh-CN'))

it('localizes map markers for every entrance and table mode', () => {
  setLanguage('en')
  expect(plazaEntrances.map(mode => renderToStaticMarkup(createElement(PlazaPortalFace, { mode })))
    .map(markup => /plaza-portal-label[^>]*>([^<]+)/.exec(markup)?.[1]))
    .toEqual(['Casual', 'Ranked', 'Traditional', 'Event'])
  const tables = [
    { id: 1, mode: 'classic' }, { id: 2, mode: 'arena', ai: true }, { id: 3, mode: 'activity', ai: true },
    { id: 4, mode: 'classic', ai: true }, { id: 5, game: 'four-symbols' }, { id: 6, game: 'bluff-cards' },
    { id: 7, mode: 'classic', team: true }, { id: 8, mode: 'classic', team: true, ai: true },
    { id: 9, mode: 'arena', team: true }, { id: 10, mode: 'arena', team: true, ai: true },
    { id: 11, mode: 'activity', team: true }, { id: 12, mode: 'activity', team: true, ai: true },
    { id: 13, game: 'harbor-signals' },
  ] as const
  expect(tables.map(table => renderToStaticMarkup(createElement(PlazaTableFace, { table })))
    .map(markup => /plaza-table-caption[^>]*>([^<]+)/.exec(markup)?.[1]))
    .toEqual(['Classic Table 1', 'Traditional AI Table 2', 'Event AI Table 3', 'AI Table 4', 'Four Symbols', 'Bluff Table',
      'Classic 2v2 Table 7', 'AI 2v2 Table 8', 'Traditional 2v2 Table 9', 'Traditional AI 2v2 Table 10',
      'Event 2v2 Table 11', 'Event AI 2v2 Table 12', 'Harbor Signals'])
})

it('localizes sound preview controls and all visual effect names', () => {
  setLanguage('en')
  const preview = renderToStaticMarkup(createElement(SoundPreview))
  expect(preview).toContain('Sound Preview')
  expect(preview.match(/\p{Script=Han}+/gu)).toBeNull()
  for (const effect of Object.values(visualEffects)) expect(t(effect), effect).not.toMatch(/\p{Script=Han}/u)
})

it('localizes both Asset Restructuring titles and the finish option', () => {
  setLanguage('en')
  expect(t('资产重组 · 选择一种负担 · 还可交换 {remaining} 次', { remaining: 10 })).toBe('Asset Restructuring · Choose a Burden · Swaps left: 10')
  for (const command of ['出牌', '攻击', '换位', '入场']) {
    const title = t('资产重组 · 交换「' + command + '」负担 · 还可交换 {remaining} 次', { remaining: 1 })
    expect(title).toMatch(/^Asset Restructuring .*Swaps left: 1$/)
  }
  expect(t('结束调整')).toBe('Finish Restructuring')
})

it('localizes battle banners, recorded card showcases and AI names at display time', () => {
  setLanguage('en')
  const cue = { kind: 'skill', eventId: 1, parentId: null, eventType: 'SKILL_EFFECT', order: 0,
    owner: 'p1', source: 'knights-kai', targets: [],
    display: { name: '凯', caption: '被动技能', description: '', tone: 'ember', glyph: '◇' } } satisfies Cue
  const banner = renderToStaticMarkup(createElement(SkillSweep, { cue, duration: 1000 }))
  expect(banner).toContain('Passive Ability')
  expect(banner).toContain('Kay')
  expect(banner).not.toMatch(/\p{Script=Han}/u)
  const showcase = renderToStaticMarkup(createElement(CardShowcase, { dock: null, item: { duration: 1000, cue: {
    ...cue, kind: 'card', eventType: 'CARD_EFFECT', display: previewOfCard(battleCatalog.cards['knights-5']),
  } } }))
  expect(showcase).toContain('Holy Grail')
  expect(showcase).toContain('Restore 4 Health')
  expect(showcase).not.toMatch(/\p{Script=Han}/u)
  expect(displayBattlePlayerName('爱莎（AI）', 'Elsa')).toBe('Aisha (AI)')
  expect(displayBattlePlayerName('以俊（AI）', 'Nico')).toBe('Yi-jun (AI)')
  expect(displayBattlePlayerName('自定义（AI）', 'Nico')).toBe('自定义（AI）')
  expect(t('{player}的回合', { player: displayBattlePlayerName('以俊（AI）', 'Nico') })).toBe('Yi-jun (AI)’s turn')
  expect(t('联机广场观战') + ' · ' + t('上帝视角')).toBe('Online Plaza Spectating · Full View')
  expect(t('返回广场')).toBe('Back to Plaza')
})

it('switches reusable labels and formats variables without changing player names', () => {
  expect(currentLanguage()).toBe('zh-CN')
  expect(t('{player}的起手牌', { player: '棋手甲' })).toBe('棋手甲的起手牌')
  setLanguage('en')
  expect(t('{player}的起手牌', { player: '棋手甲' })).toBe('棋手甲’s opening hand')
  expect(t('随从')).toBe('Minion')
  expect(t('技能')).toBe('Ability')
  expect(t('插件')).toBe('Plugin')
  expect(displayKeyword(characterKeyword('taunt')).name).toBe('Taunt')
  expect(displayKeyword(characterKeyword('heavyStrike')).name).toBe('Strike')
  expect(displayKeyword(characterKeyword('stun', { name: '眩晕 3' })).name).toBe('Stun 3')
  setLanguage('zh-CN')
  expect(t('游戏设置')).toBe('游戏设置')
})

it('translates Steven’s hint setting in both full and quick online settings', () => {
  for (const quick of [false, true]) {
    const render = () => renderToStaticMarkup(createElement(HintSettings, { online: true, quick }))
    setLanguage('en')
    expect(render()).toContain('Show detailed hints from Steven in online matches against AI')
    setLanguage('zh-CN')
    expect(render()).toContain('在联机 AI 对局中显示史蒂文的详细提示')
  }
})

it('provides English wording for challenge map pages, battles and puzzles', () => {
  setLanguage('en')
  expect(t('新星之路')).toBe('Path of the Nova')
  expect(t('精确打击 · 固定对称对战')).toBe('Precision Strike · Mirror Battle')
  expect(t('第四轮的天罚')).toBe('Judgment in Round Four')
  expect(t('从 1 点生命开始，撑过敌方牌手回合开始后的 60 点伤害。'))
    .toBe('Start at 1 Health and survive 60 damage after the start of the opposing player’s turn.')
})

it('localizes notification controls, settlement text and both account deletion prompts', () => {
  setLanguage('en')
  const notices = renderToStaticMarkup(createElement(NoticeSettings, { friendRequests: true, save: async () => {} }))
  for (const label of ['Show all notifications', 'Minigame jackpots', 'Plaza bet settlements', 'Friend Request']) expect(notices).toContain(label)
  expect(notices).not.toMatch(/\p{Script=Han}/u)
  expect(plazaSettlementText('refund', 27)).toBe('27 gold has been refunded.')
  expect(t('账号 {account} 的套牌、金币、收藏、战绩和好友关系将永久删除。', { account: 'hasaki' }))
    .toBe('The decks, gold, collection, match history, and friends for hasaki will be permanently deleted.')
  expect(t('确定永久删除 {account}？注销后无法恢复。', { account: 'hasaki' }))
    .toBe('Permanently delete hasaki? You cannot recover this account after deletion.')
})

it('provides English names and rules for the entire current catalogue, including generated cards', () => {
  setLanguage('en')
  const definitions = [...collection, ...Object.values(battleCatalog.units), ...Object.values(battleCatalog.cards),
    ...derived.map(entry => ({ ...entry, id: entry.pack + '-' + entry.number }))]
  const missing = definitions.filter(item => displayCardName(item.name, item.id) === item.name ||
    item.description && displayCardDescription(item.description) === item.description).map(item => [item.id, item.name])
  expect(missing).toEqual([])
  expect(displayPack('classic')).toBe('The Spark of Dimensions')
  const officer = battleCatalog.units['classic-futiya']
  expect(displayCardDescription(officer.description!)).toContain('\nAbility 2:')
  expect(displayCardName('圣剑', 'knights-11.1')).toBe('Excalibur')
  expect(displayCardDescription(battleCatalog.cards['knights-11'].description, 'knights-11')).toContain('add Excalibur to your hand')
  expect(definitions.map(item => displayCardDescription(item.description ?? '', item.id)).join('\n'))
    .not.toMatch(/\b(?:skills?|attachments?|Holy Sword)\b/i)
  expect(displayCardDescription(battleCatalog.units['potato-bingfengleisai'].description!)).toBe('Strike.')
})

it('localizes both packs, including Poems, upgraded Plugins and choice prompts', () => {
  setLanguage('en')
  expect(displayPack('avalon')).toBe('Avalon')
  expect(displayPack('wulin')).toBe('Martial Arts Tournament')
  for (const catalog of [avalonCatalog, wulinCatalog]) {
    const definitions = [...Object.values(catalog.units), ...Object.values(catalog.cards)]
    expect(definitions.filter(item => /\p{Script=Han}/u.test(displayCardName(item.name, item.id)) ||
      /\p{Script=Han}/u.test(displayCardDescription(item.description ?? ''))).map(item => item.id)).toEqual([])
  }
  expect(displayCardDescription(wulinCatalog.cards['wulin-13'].description!))
    .toBe('Cast after this card is Inspected, discarded, or drawn. Give a random allied minion +1/+1.')
  expect(displayCardDescription(wulinCatalog.cards['wulin-7'].description!)).toContain('Durability equal to the number of cards disposed of')
  expect(displayCardDescription(wulinCatalog.cards['wulin-2'].description!)).toContain('destroy its Plugin')
  expect(t('销毁游戏牌')).toBe('Dispose of Action Card')
  expect(t('摧毁密文')).toBe('Destroy Cipher')
  for (const prompt of [
    '梅林 · 选择一张牌使其无效', '佩里诺尔 · 查看牌堆顶的三张牌', '塔利埃辛 · 选择一张诗歌布置为密文',
    '抗命意味着毁灭 · 选择敌方牌手必须进行的行为', '瀑布修行 · 选择一张幻影复制置于牌堆底',
    '杀手锏 · 选择如何处理手牌', '锻刀 · 选择一项', '死穴 · 选择一项',
  ]) expect(t(prompt)).not.toMatch(/\p{Script=Han}/u)
})

it('uses the same allied destination for both Pisces triggers in Chinese and English', () => {
  const pisces = battleCatalog.units['constellations-shuangyuzuo']
  expect(pisces.description!.match(/置于己方场上/g)).toHaveLength(2)
  setLanguage('en')
  const description = displayCardDescription(pisces.description!, pisces.id)
  expect(description.match(/on your side of the battlefield/g)).toHaveLength(2)
  expect(description).toContain('from your hand')
  expect(description).toContain('from your discard pile')
})

it('shows the revised English rules for Beelzebub and the updated cards', () => {
  setLanguage('en')
  const { units, cards } = battleCatalog
  expect(displayCardDescription(units['gods-biexibu'].description!)).toContain('each minion deals damage to the other equal to the defending minion’s current Health')
  expect(displayCardDescription(cards['knights-11.1'].description)).toBe('The wearer has +2/+2 and Spell Immunity.')
  expect(displayCardDescription(cards['potato-18'].description)).toBe('After the wearer takes damage, deal that much damage to the player on its side.')
  expect(displayCardDescription(cards['potato-17'].description)).toContain('deals damage to itself and to you equal to its current Attack')
})

it('translates minion menu limits and the attack and health announcement', () => {
  setLanguage('en')
  expect(t('攻击 {attack}，生命 {health}', { attack: 4, health: '2/6' })).toBe('Attack 4, Health 2/6')
  for (const reason of [
    '随从已经在场。', '没有可用主动技能。', '刚入场的随从本回合不能普通攻击。', '该随从已用完攻击次数。',
    '此方向无法换位。', '至少需要一个存活且未眩晕的随从。', '仅剩 1 层休眠时可提前唤醒。',
    '本回合技能次数已用完。', '本局技能次数已用完。', '随从处于沉默。', '随从处于眩晕。',
  ]) expect(t(reason)).not.toMatch(/\p{Script=Han}/u)
})

