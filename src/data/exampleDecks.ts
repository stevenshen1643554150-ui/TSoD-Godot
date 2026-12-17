import { battleCatalog } from './collection'
import { readDecks, writeDecks, type SavedDeck } from './localDecks'
import { deckErrors } from '../engine/deck'
import { officialPlayerSkins } from './playerSkins'
import { publishedContent } from './publishedContent'

const legacyExampleKey = 'dimension-summon.example-decks.v1'
const exampleKey = 'dimension-summon.example-decks.v2'
const revivalExampleKey = 'dimension-summon.example-decks.added-revival-attack'
const precisionExampleKey = 'dimension-summon.example-decks.added-precision-strike'
const deathEchoExampleKey = 'dimension-summon.example-decks.added-death-echo'
const loadedDiceExampleKey = 'dimension-summon.example-decks.added-loaded-dice'
const loneBladeExampleKey = 'dimension-summon.example-decks.added-lone-blade'
const loneBladePluginsKey = 'dimension-summon.example-decks.updated-lone-blade-forge'
const discardCycleExampleKey = 'dimension-summon.example-decks.added-discard-cycle'
const portalLoopExampleKey = 'dimension-summon.example-decks.added-portal-loop'
const drawPressureExampleKey = 'dimension-summon.example-decks.added-draw-pressure'
const lowHealthCipherExampleKey = 'dimension-summon.example-decks.added-low-health-cipher'
const templeLightExampleKey = 'dimension-summon.example-decks.added-temple-light'
const borrowedArchiveExampleKey = 'dimension-summon.example-decks.added-borrowed-archive'
const entryAssaultExampleKey = 'dimension-summon.example-decks.added-entry-assault'
const gabrielExampleKey = 'dimension-summon.example-decks.added-gabriel'
const portalLoopRoyalPresenceKey = 'dimension-summon.example-decks.updated-portal-loop-royal-presence'
const deathEchoAsmodeusKey = 'dimension-summon.example-decks.updated-death-echo-asmodeus'
const cipherExtraTurnAriesKey = 'dimension-summon.example-decks.updated-cipher-extra-turn-aries'
const doubleNegativeKey = 'dimension-summon.example-decks.added-double-negative'
const doubleNegativeBalinKey = 'dimension-summon.example-decks.updated-double-negative-balin'
const dartDuelGabrielKey = 'dimension-summon.example-decks.updated-dart-duel-gabriel'

export const isExampleDeckStorageKey = (key: string) => key === exampleKey || key === legacyExampleKey ||
  exampleUpgrades.some(upgrade => upgrade.key === key) || exampleAdditions.some(addition => addition.key === key)
const pairs = (...cards: string[]) => cards.flatMap(card => [card, card])

const originalExampleDecks: SavedDeck[] = [
  {
    id: 'example-after-disaster', name: '劫后余生',
    units: ['potato-xieyunjuan', 'potato-tudouqinwang', 'potato-fengxingzhe'],
    cards: pairs('gods-5', 'yuepunk-1', 'yuepunk-10', 'classic-08', 'classic-15', 'knights-11',
      'knights-16', 'constellations-1', 'constellations-17', 'classic-11'),
  },
  {
    id: 'example-shared-fate', name: '不分你我',
    units: ['yuepunk-yeying', 'knights-jiahelisi', 'potato-yuansushi'],
    cards: pairs('yuepunk-12', 'classic-09', 'classic-01', 'constellations-11', 'gods-5', 'gods-2',
      'yuepunk-1', 'yuepunk-4', 'constellations-7', 'yuepunk-2'),
  },
  {
    id: 'example-demon-king', name: '魔王降世',
    units: ['gods-luxifa', 'gods-beierfenge', 'gods-biexibu'],
    cards: pairs('classic-02', 'classic-01', 'classic-14', 'yuepunk-6', 'knights-4', 'gods-14',
      'gods-15', 'gods-5', 'potato-3', 'classic-08'),
  },
  {
    id: 'example-malignant-healing', name: '恶性治疗',
    units: ['gods-samaier', 'gods-lafeier', 'constellations-shuangzizuo'],
    cards: pairs('gods-1', 'gods-8', 'potato-18', 'yuepunk-8', 'knights-5', 'classic-12',
      'yuepunk-1', 'gods-5', 'classic-13', 'classic-01'),
  },
  {
    id: 'example-debt-king', name: '负债千王',
    units: ['capital-gedeng', 'capital-chali', 'constellations-chunvzuo'],
    cards: pairs('knights-11', 'constellations-8', 'capital-5', 'capital-15', 'capital-3', 'capital-4',
      'capital-2', 'capital-13', 'capital-14', 'capital-17'),
  },
  {
    id: 'example-explosion-magic', name: '爆裂魔法',
    units: ['potato-qianxingbaotu', 'gods-leimier', 'yuepunk-akai'],
    cards: pairs('classic-15', 'yuepunk-1', 'yuepunk-15', 'potato-15', 'gods-6', 'knights-18',
      'gods-5', 'potato-4', 'potato-14', 'yuepunk-13'),
  },
  {
    id: 'example-strength-in-unity', name: '其利断金',
    units: ['capital-yifulin', 'capital-wolun', 'capital-yilishabai'],
    cards: pairs('classic-01', 'capital-18', 'capital-1', 'yuepunk-1', 'classic-10', 'classic-11',
      'classic-14', 'knights-2', 'gods-9', 'gods-5'),
  },
  {
    id: 'example-eternal-promise', name: '永生诺言',
    units: ['gods-wulie', 'gods-leimier', 'gods-laguier'],
    cards: pairs('classic-15', 'classic-07', 'yuepunk-1', 'gods-5', 'gods-6', 'constellations-17',
      'potato-6', 'yuepunk-8', 'classic-01', 'potato-5'),
  },
  {
    id: 'example-lucky-star', name: '幸运之星',
    units: ['constellations-jvxiezuo', 'constellations-chunvzuo', 'knights-kai'],
    cards: [
      ...pairs('constellations-14'), 'constellations-2', 'classic-13',
      ...pairs('constellations-6', 'constellations-4', 'constellations-8'),
      'gods-4', 'yuepunk-5', 'knights-1', 'knights-16',
      ...pairs('gods-5', 'yuepunk-1', 'knights-13'),
    ],
  },
]

const revivalAttackExample: SavedDeck = {
  id: 'example-revival-attack', name: '死战不休',
  units: ['knights-gaowen', 'gods-biexibu', 'knights-kai'],
  cards: [
    ...pairs('classic-14', 'classic-15', 'gods-5', 'yuepunk-1', 'constellations-17', 'constellations-15',
      'potato-3', 'knights-15'),
    'classic-11', 'classic-17', 'knights-16', 'gods-9',
  ],
}

const precisionStrikeExample: SavedDeck = {
  id: 'example-precision-strike', name: '精确打击',
  units: ['constellations-tianchengzuo', 'yuepunk-xinran', 'potato-kuleipa'],
  cards: [
    ...pairs('classic-02', 'classic-09', 'constellations-16', 'potato-18', 'classic-11', 'classic-01',
      'classic-04', 'knights-2', 'yuepunk-1'),
    'gods-5', 'classic-08',
  ],
}

const priorDeathEchoExample: SavedDeck = {
  id: 'example-death-echo', name: '亡者回响',
  units: ['potato-xieyunjuan', 'knights-jialeisi', 'potato-fengxingzhe'],
  cards: [
    ...pairs('yuepunk-1', 'gods-5', 'classic-15', 'constellations-17', 'potato-7', 'classic-05', 'knights-2', 'knights-15'),
    'knights-4', 'gods-9', 'classic-04', 'classic-08',
  ],
}

const deathEchoExample: SavedDeck = {
  ...priorDeathEchoExample,
  units: ['gods-asimode', 'knights-jialeisi', 'potato-fengxingzhe'],
  cards: [
    ...pairs('yuepunk-1', 'gods-5', 'classic-02', 'knights-4', 'yuepunk-6', 'yuepunk-7', 'classic-04', 'knights-15', 'knights-2'),
    'classic-08', 'classic-15',
  ],
}

const loadedDiceExample: SavedDeck = {
  id: 'example-loaded-dice', name: '一掷天命',
  units: ['capital-gedeng', 'classic-duoluolisi', 'constellations-jvxiezuo'],
  cards: [
    ...pairs('constellations-7', 'constellations-17', 'classic-01', 'gods-15', 'potato-3', 'constellations-8', 'classic-05', 'yuepunk-1'),
    'knights-15', 'gods-5', 'capital-13', 'classic-11',
  ],
}

const priorLoneBladeExample: SavedDeck = {
  id: 'example-lone-blade', name: '孤锋不竭',
  units: ['potato-xiehunsan', 'knights-yase', 'knights-jiahelisi'],
  cards: pairs('classic-09', 'knights-11', 'knights-12', 'knights-1', 'yuepunk-1', 'gods-5', 'classic-15',
    'potato-3', 'yuepunk-7', 'classic-04'),
}

const wulinPluginPairs = pairs('wulin-4', 'wulin-6', 'wulin-11', 'wulin-14', 'wulin-16', 'wulin-17')
const priorGuardLoneBladeExample: SavedDeck = {
  ...priorLoneBladeExample,
  units: ['wulin-pietro', 'wulin-smith', 'wulin-bayard'],
  cards: [...wulinPluginPairs, ...pairs('gods-5', 'knights-2', 'wulin-19', 'classic-02')],
}
const loneBladeExample: SavedDeck = {
  ...priorGuardLoneBladeExample,
  cards: [...wulinPluginPairs, 'gods-5', 'wulin-7', ...pairs('knights-2', 'wulin-19', 'classic-02')],
}

const discardCycleExample: SavedDeck = {
  id: 'example-discard-cycle', name: '弃而复得',
  units: ['knights-dagenite', 'potato-yuansushi', 'potato-heijieke'],
  cards: [
    ...pairs('knights-17', 'potato-5', 'knights-15', 'classic-05', 'yuepunk-1', 'gods-5', 'classic-04', 'knights-2'),
    'potato-2', 'potato-8', 'knights-5', 'knights-16',
  ],
}

const priorPortalLoopCards = pairs('potato-11', 'classic-01', 'yuepunk-15', 'knights-2', 'classic-11', 'classic-05',
  'classic-04', 'classic-10', 'yuepunk-1', 'gods-5')

const portalLoopExample: SavedDeck = {
  id: 'example-portal-loop', name: '时序闭环',
  units: ['yuepunk-xinran', 'yuepunk-yinhua', 'potato-yuansushi'],
  cards: priorPortalLoopCards.map(card => card === 'classic-05' ? 'knights-8' : card),
}

const drawPressureExample: SavedDeck = {
  id: 'example-draw-pressure', name: '竭泽而渔',
  units: ['yuepunk-xinran', 'potato-tameila', 'constellations-shuangzizuo'],
  cards: [
    ...pairs('potato-6', 'yuepunk-3', 'potato-15', 'constellations-17', 'classic-01', 'potato-5',
      'knights-2', 'classic-04', 'yuepunk-1'),
    'gods-5', 'classic-13',
  ],
}

const lowHealthCipherExample: SavedDeck = {
  id: 'example-low-health-cipher', name: '逆血为刃',
  units: ['gods-mamen', 'knights-aikete', 'potato-maidezhanshi'],
  cards: [
    ...pairs('potato-13', 'gods-13', 'gods-12', 'gods-11', 'gods-4', 'potato-17', 'yuepunk-1', 'yuepunk-7', 'knights-2'),
    'classic-03', 'gods-5',
  ],
}

const templeLightExample: SavedDeck = {
  id: 'example-temple-light', name: '圣殿之光',
  units: ['knights-kai', 'knights-lansiluote', 'knights-telisitan'],
  cards: pairs('knights-1', 'knights-2', 'knights-3', 'knights-5', 'knights-6',
    'knights-7', 'knights-10', 'knights-11', 'knights-15', 'knights-16'),
}

const borrowedArchiveExample: SavedDeck = {
  id: 'example-borrowed-archive', name: '借典焚书',
  units: ['knights-kai', 'yuepunk-yinhua', 'yuepunk-yeying'],
  cards: pairs('constellations-5', 'yuepunk-3', 'constellations-10', 'yuepunk-16', 'potato-6',
    'capital-9', 'potato-15', 'classic-04', 'classic-11', 'yuepunk-1'),
}

const entryAssaultExample: SavedDeck = {
  id: 'example-entry-assault', name: '入场突袭',
  units: ['knights-kai', 'yuepunk-akai', 'yuepunk-xinran'],
  cards: pairs('potato-7', 'potato-3', 'knights-15', 'yuepunk-7', 'yuepunk-14',
    'classic-04', 'yuepunk-1', 'gods-5', 'classic-02', 'classic-05'),
}

const gabrielExample: SavedDeck = {
  id: 'example-gabriel', name: '天罚降临',
  units: ['knights-kai', 'gods-jiabailie', 'constellations-shuangzizuo'],
  cards: pairs('capital-16', 'classic-04', 'classic-02', 'knights-15', 'yuepunk-1',
    'gods-5', 'knights-2', 'classic-08', 'classic-10', 'knights-4'),
}

const pluginStaffExample: SavedDeck = {
  id: 'example-plugin-staff', name: '杖影追锋', englishName: 'Staffborn Pursuit',
  units: ['wulin-pietro', 'wulin-smith', 'wulin-muguiying'],
  cards: [...pairs('wulin-14', 'wulin-4', 'gods-5', 'yuepunk-1', 'knights-15', 'knights-2', 'classic-02', 'classic-14'),
    'wulin-12', 'wulin-2', 'classic-05', 'knights-4'],
}

const priorCipherExtraTurnExample: SavedDeck = {
  id: 'example-cipher-extra-turn', name: '秘仪连夜', englishName: 'Night of Ciphers',
  units: ['avalon-viviane', 'avalon-morgana', 'knights-paxiweier'],
  cards: [...pairs('avalon-5', 'gods-11', 'classic-13', 'gods-4', 'yuepunk-1', 'gods-5', 'classic-02'),
    'constellations-1', 'yuepunk-9', 'avalon-4', 'capital-18', 'classic-04', 'knights-11'],
}

const cipherExtraTurnExample: SavedDeck = {
  ...priorCipherExtraTurnExample,
  units: ['avalon-taliesin', 'avalon-morgana', 'constellations-baiyangzuo'],
  cards: [...pairs('avalon-5', 'gods-11', 'classic-13'), 'gods-4', ...pairs('yuepunk-1', 'gods-5', 'classic-02'),
    'constellations-1', 'avalon-4', 'classic-04', ...pairs('constellations-2'), 'avalon-4', 'classic-04'],
}

const grailSingletonExample: SavedDeck = {
  id: 'example-grail-singleton', name: '圣杯誓约', englishName: 'Grailbound Oath',
  units: ['avalon-elaine', 'avalon-pellinore', 'knights-gaowen'],
  cards: ['avalon-17', 'avalon-2', 'avalon-1', 'knights-5', 'knights-2', 'knights-11', 'knights-15', 'knights-16',
    'knights-8', 'knights-6', 'classic-04', 'classic-10', 'classic-11', 'classic-02', 'classic-01', 'classic-17',
    'gods-1', 'gods-5', 'yuepunk-4', 'yuepunk-1'],
}

const lakeVitalPointExample: SavedDeck = {
  id: 'example-lake-vital-point', name: '湖底死契', englishName: 'Pact Beneath the Lake',
  units: ['avalon-viviane', 'avalon-merlin', 'knights-baosi'],
  cards: [...pairs('knights-11', 'knights-12', 'wulin-9', 'yuepunk-1', 'gods-5', 'knights-3', 'knights-6', 'knights-2'),
    'knights-10', 'knights-8', 'classic-04', 'avalon-1'],
}

const priorDoubleNegativeExample: SavedDeck = {
  id: 'd8ae381e-7c99-4d04-99cf-bb2abafe9db9', name: '负负得正', englishName: 'Double Negative',
  units: ['knights-lanmaluoke', 'knights-aikete', 'knights-lansiluote'],
  cards: pairs('classic-01', 'classic-02', 'classic-05', 'classic-13', 'yuepunk-1', 'yuepunk-4', 'yuepunk-7',
    'knights-2', 'knights-4', 'gods-5'),
}
const doubleNegativeExample: SavedDeck = {
  ...priorDoubleNegativeExample,
  units: ['knights-lanmaluoke', 'knights-aikete', 'avalon-balin'],
  cards: pairs('classic-01', 'classic-02', 'classic-13', 'yuepunk-1', 'yuepunk-7', 'knights-2', 'knights-4', 'gods-5',
    'avalon-2', 'avalon-15'),
}

const ultimatumRoninExample: SavedDeck = {
  id: 'example-ultimatum-ronin', name: '裂幕终曲', englishName: 'Curtainfall Finale',
  units: ['constellations-shuangzizuo', 'potato-kuleipa', 'wulin-ronin'],
  cards: [...pairs('wulin-18', 'potato-16', 'wulin-1', 'classic-03', 'classic-02', 'classic-11', 'yuepunk-1', 'gods-5'),
    'classic-04', 'knights-15', 'avalon-11', 'capital-6'],
}

const priorDartDuelGawainExample: SavedDeck = {
  id: 'example-dart-duel', name: '暗箭连环', englishName: 'Hidden Dart Barrage',
  units: ['knights-gaowen', 'wulin-malgana', 'potato-kuleipa'],
  cards: pairs('avalon-13', 'knights-8', 'knights-15', 'knights-2', 'yuepunk-1', 'gods-5', 'classic-01', 'classic-02',
    'classic-05', 'classic-04'),
}

const dartDuelExample: SavedDeck = {
  ...priorDartDuelGawainExample,
  units: ['gods-jiabailie', 'wulin-malgana', 'potato-kuleipa'],
  cards: [...pairs('avalon-13', 'knights-8'), 'knights-15', ...pairs('knights-2', 'yuepunk-1', 'gods-5', 'classic-01', 'classic-02'),
    'classic-04', ...pairs('classic-11'), 'potato-3', 'yuepunk-7'],
}

const titheVitalPointExample: SavedDeck = {
  id: 'example-tithe-vital-point', name: '绝路封喉', englishName: 'No Way Out',
  units: ['constellations-shuangzizuo', 'gods-jiabailie', 'constellations-shuangyuzuo'],
  cards: [...pairs('gods-17', 'wulin-9', 'yuepunk-10', 'wulin-8', 'constellations-10', 'yuepunk-1', 'gods-5', 'classic-02'),
    'knights-4', 'classic-11', 'classic-04', 'knights-12'],
}

const exampleUpgrades = [
  { key: loneBladePluginsKey, previous: [priorLoneBladeExample, priorGuardLoneBladeExample], current: loneBladeExample },
  { key: portalLoopRoyalPresenceKey, previous: [{ ...portalLoopExample, cards: priorPortalLoopCards }], current: portalLoopExample },
  { key: deathEchoAsmodeusKey, previous: [priorDeathEchoExample], current: deathEchoExample },
  { key: cipherExtraTurnAriesKey, previous: [priorCipherExtraTurnExample], current: cipherExtraTurnExample },
  { key: doubleNegativeBalinKey, previous: [priorDoubleNegativeExample,
    { ...priorDoubleNegativeExample, units: doubleNegativeExample.units }], current: doubleNegativeExample },
  { key: dartDuelGabrielKey, previous: [priorDartDuelGawainExample], current: dartDuelExample },
]

function upgradeExampleDeck(deck: SavedDeck, upgrades: typeof exampleUpgrades): SavedDeck {
  const upgrade = upgrades.find(({ previous }) => previous.some(list => deck.id === list.id && deck.units.join() === list.units.join() &&
    [...deck.cards].sort().join() === [...list.cards].sort().join()))
  return upgrade ? { ...deck, cards: upgrade.current.cards, units: upgrade.current.units } : deck
}

const exampleAdditions = [
  { key: revivalExampleKey, deck: revivalAttackExample },
  { key: precisionExampleKey, deck: precisionStrikeExample },
  { key: deathEchoExampleKey, deck: deathEchoExample },
  { key: loadedDiceExampleKey, deck: loadedDiceExample },
  { key: loneBladeExampleKey, deck: loneBladeExample },
  { key: discardCycleExampleKey, deck: discardCycleExample },
  { key: portalLoopExampleKey, deck: portalLoopExample },
  { key: drawPressureExampleKey, deck: drawPressureExample },
  { key: lowHealthCipherExampleKey, deck: lowHealthCipherExample },
  { key: templeLightExampleKey, deck: templeLightExample },
  { key: borrowedArchiveExampleKey, deck: borrowedArchiveExample },
  { key: entryAssaultExampleKey, deck: entryAssaultExample },
  { key: gabrielExampleKey, deck: gabrielExample },
  { key: 'dimension-summon.example-decks.added-plugin-staff', deck: pluginStaffExample },
  { key: 'dimension-summon.example-decks.added-cipher-extra-turn', deck: cipherExtraTurnExample },
  { key: 'dimension-summon.example-decks.added-grail-singleton', deck: grailSingletonExample },
  { key: 'dimension-summon.example-decks.added-lake-vital-point', deck: lakeVitalPointExample },
  { key: doubleNegativeKey, deck: doubleNegativeExample },
  { key: 'dimension-summon.example-decks.added-ultimatum-ronin', deck: ultimatumRoninExample },
  { key: 'dimension-summon.example-decks.added-dart-duel', deck: dartDuelExample },
  { key: 'dimension-summon.example-decks.added-tithe-vital-point', deck: titheVitalPointExample },
]

const addedExampleDecks: SavedDeck[] = [
  {
    id: 'example-healing-blessing', name: '疗愈赐福',
    units: ['gods-lafeier', 'gods-mijiale', 'potato-huoyanxingzhe'],
    cards: pairs('classic-03', 'classic-10', 'classic-12', 'yuepunk-1', 'classic-07', 'classic-13',
      'gods-1', 'gods-4', 'gods-5', 'yuepunk-5'),
  },
  {
    id: 'example-deep-sea-terror', name: '深海恐惧',
    units: ['potato-xieyunjuan', 'gods-liweitan', 'constellations-tianxiezuo'],
    cards: [
      ...pairs('classic-05', 'classic-07', 'gods-9'), 'gods-17', 'yuepunk-10',
      ...pairs('potato-3', 'gods-16', 'classic-10', 'knights-11', 'yuepunk-1', 'gods-5'),
    ],
  },
  {
    id: 'example-literary-legend', name: '文史传奇',
    units: ['yuepunk-shicheng', 'yuepunk-jinghe', 'yuepunk-yeying'],
    cards: [
      ...pairs('yuepunk-4', 'classic-04', 'classic-11', 'yuepunk-1', 'yuepunk-16', 'gods-5', 'classic-02'),
      'yuepunk-3', 'constellations-10', 'classic-01', 'yuepunk-15', 'yuepunk-7', 'classic-18',
    ],
  },
  {
    id: 'example-dazzled', name: '头晕目眩',
    units: ['potato-bingfengleisai', 'knights-jielante', 'gods-beierfenge'],
    cards: pairs('yuepunk-6', 'gods-14', 'classic-01', 'constellations-16', 'classic-08',
      'gods-5', 'potato-17', 'yuepunk-14', 'potato-3', 'yuepunk-8'),
  },
  {
    id: 'example-eye-of-authority', name: '权能之眼',
    units: ['gods-shaliye', 'potato-maidezhanshi', 'potato-huoyanxingzhe'],
    cards: [
      ...pairs('classic-03', 'potato-17', 'potato-5', 'potato-2', 'potato-6',
        'classic-01', 'yuepunk-1', 'constellations-17', 'gods-5'),
      'yuepunk-7', 'classic-18',
    ],
  },
  {
    id: 'example-fortress', name: '固若金汤',
    units: ['yuepunk-yinhua', 'knights-paxiweier', 'knights-baosi'],
    cards: pairs('knights-7', 'knights-1', 'knights-8', 'knights-6', 'knights-10', 'knights-14',
      'yuepunk-1', 'knights-5', 'knights-12', 'knights-11'),
  },
  {
    id: 'example-sidestep-shot', name: '闪身射击',
    units: ['constellations-jinniuzuo', 'constellations-sheshouzuo', 'yuepunk-hongwu'],
    cards: pairs('classic-06', 'yuepunk-18', 'constellations-18', 'gods-5', 'yuepunk-1', 'yuepunk-9',
      'gods-4', 'classic-15', 'yuepunk-5', 'yuepunk-4'),
  },
  {
    id: 'example-illusion', name: '虚幻泡影',
    units: ['capital-chali', 'capital-zhanmusi', 'capital-wolun'],
    cards: pairs('capital-3', 'capital-11', 'capital-2', 'capital-4', 'capital-7', 'capital-13',
      'capital-15', 'potato-16', 'classic-02', 'capital-9'),
  },
  {
    id: 'example-top-secret', name: '最高机密',
    units: ['constellations-shuangyuzuo', 'constellations-baiyangzuo', 'potato-maidezhanshi'],
    cards: [
      ...pairs('classic-01', 'yuepunk-10', 'yuepunk-5', 'yuepunk-1', 'yuepunk-8'),
      'gods-11', 'gods-12', 'gods-13', 'gods-17', 'capital-18', 'yuepunk-9',
      'classic-13', 'constellations-1', 'gods-10', 'gods-4',
    ],
  },
  {
    id: 'example-empire-end', name: '帝国终焉',
    units: ['knights-dagenite', 'knights-modeleide', 'potato-heijieke'],
    cards: [
      'knights-15', 'knights-4', 'classic-01', 'classic-07', 'classic-08', 'classic-11',
      'classic-15', 'yuepunk-1', 'yuepunk-8', 'knights-3', 'knights-2', 'knights-5',
      'constellations-7', 'constellations-17', 'potato-8', 'gods-2', 'gods-5', 'gods-6',
      'yuepunk-7', 'classic-02',
    ],
  },
  ...exampleAdditions.map(addition => addition.deck),
]

export const defaultExampleDecks = [...originalExampleDecks, ...addedExampleDecks]
export const withoutExampleSkin = ({ skin: _skin, ...deck }: SavedDeck): SavedDeck => deck
export const publishedExampleDecks = publishedContent?.decks.map(withoutExampleSkin) ?? defaultExampleDecks

export function readExampleDecks(storage: Pick<Storage, 'getItem' | 'setItem'>, registry = officialPlayerSkins) {
  if (storage.getItem(exampleKey) !== null) {
    const decks = readDecks(storage, exampleKey, registry)
    const additions = exampleAdditions.filter(addition => storage.getItem(addition.key) === null)
    const upgrades = exampleUpgrades.filter(upgrade => storage.getItem(upgrade.key) === null)
    if (!additions.length && !upgrades.length && !decks.some(deck => deck.skin !== undefined)) return decks
    const migrated = decks.map(deck => withoutExampleSkin(upgradeExampleDeck(deck, upgrades)))
    for (const { deck } of additions) {
      if (!migrated.some(previous => previous.id === deck.id || nameKey(previous.name) === nameKey(deck.name))) migrated.push(deck)
    }
    try { writeExampleDecks(storage, migrated) } catch { /* Use the migrated decks in the current session. */ }
    return migrated
  }
  if (storage.getItem(legacyExampleKey) === null) return defaultExampleDecks
  const saved = readDecks(storage, legacyExampleKey, registry).map(deck => withoutExampleSkin(upgradeExampleDeck(deck, exampleUpgrades)))
  const merged = [...saved, ...addedExampleDecks.filter(deck =>
    !saved.some(previous => previous.id === deck.id || nameKey(previous.name) === nameKey(deck.name)))]
  try { writeExampleDecks(storage, merged) } catch { /* Keep the migrated list available in this session. */ }
  return merged
}

export function writeExampleDecks(storage: Pick<Storage, 'setItem'>, decks: readonly SavedDeck[]) {
  writeDecks(storage, decks.map(withoutExampleSkin), exampleKey)
  for (const { key } of exampleAdditions) storage.setItem(key, 'true')
  for (const { key } of exampleUpgrades) storage.setItem(key, 'true')
}

const nameKey = (name: string) => name.trim().normalize('NFKC').toLowerCase()

export function exampleDeckError(deck: SavedDeck, existing: readonly SavedDeck[]) {
  if (existing.some(other => other.id !== deck.id && nameKey(other.name) === nameKey(deck.name))) {
    return '示例套牌名称已存在，请使用其他名称。'
  }
  return deckErrors(battleCatalog, deck)[0]
}
