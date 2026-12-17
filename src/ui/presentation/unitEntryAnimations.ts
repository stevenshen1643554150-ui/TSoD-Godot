import type { ReplacementAnimation } from './visualEffects'

const entriesByAnimation = {
  portal: [
    'classic-kc', 'knights-kai', 'knights-jiahelisi', 'constellations-shuangzizuo', 'constellations-tianchengzuo',
    'potato-yuansushi', 'potato-tameila', 'gods-luxifa', 'gods-wulie', 'gods-1.1', 'capital-gedeng',
    'capital-10.1', 'capital-10.2',
  ],
  glow: [
    'classic-as', 'classic-duoluolisi-lucky', 'classic-duoluolisi-destined', 'yuepunk-xinran', 'yuepunk-hongwu',
    'knights-paxiweier', 'knights-yase', 'constellations-baiyangzuo', 'constellations-chunvzuo', 'gods-mijiale',
    'gods-jiabailie', 'gods-lafeier', 'gods-laguier', 'gods-shaliye', 'gods-leimier', 'avalon-elaine', 'avalon-loyal', 'wulin-grandmaster',
  ],
  mist: [
    'classic-fansuo', 'classic-duoluolisi', 'yuepunk-shicheng', 'yuepunk-yeying', 'yuepunk-yinhua',
    'knights-beideweier', 'knights-modeleide', 'constellations-shuipingzuo', 'constellations-shuangyuzuo',
    'constellations-tianxiezuo', 'potato-fengxingzhe', 'potato-xieyunjuan', 'gods-liweitan', 'gods-2.1',
    'gods-samaier', 'avalon-merlin', 'avalon-merlin-observer', 'avalon-viviane', 'avalon-morgana', 'avalon-oberon', 'avalon-assassin', 'wulin-malgana', 'wulin-ronin',
  ],
  earth: [
    'yuepunk-nie', 'yuepunk-laoma', 'knights-gaowen', 'knights-baosi', 'knights-jialeisi',
    'constellations-jinniuzuo', 'constellations-jvxiezuo', 'potato-bingfengleisai', 'potato-songzangzhe',
    'gods-biexibu', 'gods-asimode', 'avalon-green-knight', 'avalon-balin', 'avalon-minion', 'wulin-smith', 'wulin-bayard', 'wulin-huangdong',
  ],
  rappel: [
    'classic-js', 'classic-futiya', 'classic-tangsen', 'classic-tiruisha', 'classic-molisi', 'yuepunk-akai',
    'constellations-sheshouzuo', 'constellations-mojiezuo', 'potato-qianxingbaotu', 'wulin-morgan',
  ],
  eject: [
    'knights-jialahade', 'knights-lanmaluoke', 'knights-jielante', 'knights-aikete', 'constellations-shizizuo',
    'potato-maidezhanshi', 'gods-mamen', 'gods-beierfenge', 'avalon-pellinore', 'wulin-quixote', 'wulin-kamiizumi',
  ],
  spotlight: [
    'yuepunk-jinghe', 'knights-dagenite', 'potato-tudouqinwang', 'potato-kuleipa', 'potato-heijieke',
    'capital-hengli', 'capital-chali', 'capital-zhanmusi', 'capital-jini', 'capital-wolun',
    'capital-yifulin', 'capital-yilishabai', 'capital-liujie', 'capital-zhannifu', 'avalon-agravain', 'avalon-taliesin',
  ],
  window: [
    'classic-duoluolisi-nimble', 'knights-lansiluote', 'knights-telisitan', 'potato-xiehunsan',
    'potato-huoyanxingzhe', 'wulin-pietro', 'wulin-muguiying',
  ],
} satisfies Partial<Record<ReplacementAnimation, string[]>>

export const defaultEntryAnimations: Readonly<Record<string, ReplacementAnimation | undefined>> =
  Object.fromEntries(Object.entries(entriesByAnimation).flatMap(([animation, units]) =>
    units.map(id => [id, animation as ReplacementAnimation])))
