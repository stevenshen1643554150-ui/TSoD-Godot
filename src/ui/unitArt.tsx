import { t } from "./language"
import { decodePortrait } from './starTable/firstPrint'
import { displayCardName } from './cardLanguage'
import { memo, useCallback, createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { legacyUnitArtCropKey, unitArtCropKey } from '../data/artCropStorage'
import { publishedContent } from '../data/publishedContent'
import { battleCatalog, cardOptionArtwork, displayOptionArtwork, type CollectionEntry } from '../data/collection'
import { emptyArtCropSave, useArtCrops } from './useArtCrops'
import { ArtCropPicker } from './ArtCropPicker'
import { useArtworkPreview, type ArtworkSurface } from './artworkPreview'
import { avalonArt, wulinArt } from './draftUnitArt'
import chaHegeArt from '../../美术/卡绘/次元召唤/随从/茶和歌.png'
import kevinArt from '../../美术/卡绘/次元召唤/随从/凯文博士.png'
import johnArt from '../../美术/卡绘/次元召唤/随从/约翰斯塔普.png'
import researcherArt from '../../美术/卡绘/次元召唤/随从/研究院繁琐.png'
import futiyaArt from '../../美术/卡绘/次元召唤/随从/芙提雅.png'
import xiaoyaoArt from '../../美术/卡绘/次元召唤/随从/小瑶1.png'
import luckyXiaoyaoArt from '../../美术/卡绘/次元召唤/随从/小瑶2.png'
import nimbleXiaoyaoArt from '../../美术/卡绘/次元召唤/随从/小瑶3.png'
import destinedXiaoyaoArt from '../../美术/卡绘/次元召唤/随从/小瑶4.png'
import tangsenArt from '../../美术/卡绘/次元召唤/随从/唐森.png'
import tiruishaArt from '../../美术/卡绘/次元召唤/随从/提瑞莎.png'
import molisiArt from '../../美术/卡绘/次元召唤/随从/莫里斯.png'
import akaiArt from '../../美术/卡绘/粤朋克/随从/阿凯.png'
import hongwuArt from '../../美术/卡绘/粤朋克/随从/宏武.png'
import jingheArt from '../../美术/卡绘/粤朋克/随从/京合.png'
import laomaArt from '../../美术/卡绘/粤朋克/随从/老马.png'
import nieArt from '../../美术/卡绘/粤朋克/随从/聂.png'
import shichengArt from '../../美术/卡绘/粤朋克/随从/师承.png'
import xinranArt from '../../美术/卡绘/粤朋克/随从/欣冉.png'
import yeyingArt from '../../美术/卡绘/粤朋克/随从/夜莺.png'
import yinhuaArt from '../../美术/卡绘/粤朋克/随从/银花.png'
import kaiArt from '../../美术/卡绘/圆桌骑士/随从/凯.png'
import lanmaluokeArt from '../../美术/卡绘/圆桌骑士/随从/兰马洛克.png'
import lansiluoteArt from '../../美术/卡绘/圆桌骑士/随从/兰斯洛特.png'
import jialahadeArt from '../../美术/卡绘/圆桌骑士/随从/加拉哈德.png'
import telisitanArt from '../../美术/卡绘/圆桌骑士/随从/特里斯坦.png'
import gaowenArt from '../../美术/卡绘/圆桌骑士/随从/高文.png'
import jialeisiArt from '../../美术/卡绘/圆桌骑士/随从/加雷斯.png'
import dageniteArt from '../../美术/卡绘/圆桌骑士/随从/达戈尼特.png'
import beideweierArt from '../../美术/卡绘/圆桌骑士/随从/贝德维尔.png'
import paxiweierArt from '../../美术/卡绘/圆桌骑士/随从/帕西维尔.png'
import jiahelisiArt from '../../美术/卡绘/圆桌骑士/随从/加荷里斯.png'
import jielanteArt from '../../美术/卡绘/圆桌骑士/随从/杰兰特.png'
import baosiArt from '../../美术/卡绘/圆桌骑士/随从/鲍斯.png'
import modeleideArt from '../../美术/卡绘/圆桌骑士/随从/莫德雷德.png'
import aiketeArt from '../../美术/卡绘/圆桌骑士/随从/艾克特.png'
import yaseArt from '../../美术/卡绘/圆桌骑士/随从/亚瑟.png'
import fengxingzheArt from '../../美术/卡绘/冰封土豆/随从/风行者.png'
import bingfengleisaiArt from '../../美术/卡绘/冰封土豆/随从/冰封雷赛.png'
import yuansushiArt from '../../美术/卡绘/冰封土豆/随从/元素使.png'
import xiehunsanArt from '../../美术/卡绘/冰封土豆/随从/邪魂叁.png'
import maidezhanshiArt from '../../美术/卡绘/冰封土豆/随从/迈德战士.png'
import huoyanxingzheArt from '../../美术/卡绘/冰封土豆/随从/火焰行者.png'
import tudouqinwangArt from '../../美术/卡绘/冰封土豆/随从/土豆亲王.png'
import tameilaArt from '../../美术/卡绘/冰封土豆/随从/塔梅拉.png'
import kuleipaArt from '../../美术/卡绘/冰封土豆/随从/酷蕾帕.png'
import qianxingbaotuArt from '../../美术/卡绘/冰封土豆/随从/潜行爆徒.png'
import heijiekeArt from '../../美术/卡绘/冰封土豆/随从/黑杰克.png'
import xieyunjuanArt from '../../美术/卡绘/冰封土豆/随从/邪云卷.png'
import songzangzheArt from '../../美术/卡绘/冰封土豆/随从/送葬者.png'
import luciferArt from '../../美术/卡绘/罪名与荣耀/随从/路西法.png'
import demonLuciferArt from '../../美术/卡绘/罪名与荣耀/随从/魔王路西法.png'
import leviathanArt from '../../美术/卡绘/罪名与荣耀/随从/利维坦.png'
import samaelArt from '../../美术/卡绘/罪名与荣耀/随从/萨麦尔.png'
import deepLeviathan1Art from '../../美术/卡绘/罪名与荣耀/随从/深海恐惧利维坦1.png'
import deepLeviathan2Art from '../../美术/卡绘/罪名与荣耀/随从/深海恐惧利维坦2.png'
import deepLeviathan3Art from '../../美术/卡绘/罪名与荣耀/随从/深海恐惧利维坦3.png'
import deepLeviathan4Art from '../../美术/卡绘/罪名与荣耀/随从/深海恐惧利维坦4.png'
import asmodeusArt from '../../美术/卡绘/罪名与荣耀/随从/阿斯莫德.png'
import belphegorArt from '../../美术/卡绘/罪名与荣耀/随从/贝尔芬格.png'
import beelzebubArt from '../../美术/卡绘/罪名与荣耀/随从/别西卜.png'
import mammonArt from '../../美术/卡绘/罪名与荣耀/随从/玛门.png'
import michael1Art from '../../美术/卡绘/罪名与荣耀/随从/米迦勒1.png'
import michael2Art from '../../美术/卡绘/罪名与荣耀/随从/米迦勒2.png'
import michael3Art from '../../美术/卡绘/罪名与荣耀/随从/米迦勒3.png'
import michael4Art from '../../美术/卡绘/罪名与荣耀/随从/米迦勒4.png'
import gabriel1Art from '../../美术/卡绘/罪名与荣耀/随从/加百列1.png'
import gabriel2Art from '../../美术/卡绘/罪名与荣耀/随从/加百列2.png'
import urielArt from '../../美术/卡绘/罪名与荣耀/随从/乌列.png'
import raphaelArt from '../../美术/卡绘/罪名与荣耀/随从/拉斐尔.png'
import raguelArt from '../../美术/卡绘/罪名与荣耀/随从/拉贵尔.png'
import sariel1Art from '../../美术/卡绘/罪名与荣耀/随从/沙利叶1.png'
import sariel2Art from '../../美术/卡绘/罪名与荣耀/随从/沙利叶2.png'
import remiel1Art from '../../美术/卡绘/罪名与荣耀/随从/雷米尔1.png'
import remiel2Art from '../../美术/卡绘/罪名与荣耀/随从/雷米尔2.png'
import henryArt from '../../美术/卡绘/资本的游戏/随从/亨利.png'
import charlieArt from '../../美术/卡绘/资本的游戏/随从/查理.png'
import jamesArt from '../../美术/卡绘/资本的游戏/随从/詹姆斯.png'
import genieArt from '../../美术/卡绘/资本的游戏/随从/基尼.png'
import warrenArt from '../../美术/卡绘/资本的游戏/随从/沃伦.png'
import evelynArt from '../../美术/卡绘/资本的游戏/随从/伊芙琳.png'
import elizabethArt from '../../美术/卡绘/资本的游戏/随从/伊丽莎白.png'
import liujieArt from '../../美术/卡绘/资本的游戏/随从/刘姐.png'
import jenniferArt from '../../美术/卡绘/资本的游戏/随从/詹妮弗.png'
import gordonArt from '../../美术/卡绘/资本的游戏/随从/戈登.png'
import { GameCardArtwork } from './GameCardArtwork'
import ghostHandGordonArt from '../../美术/卡绘/资本的游戏/随从/鬼手戈登.png'
import divineDrawGordonArt from '../../美术/卡绘/资本的游戏/随从/神抽戈登.png'

export const artSurfaces = {
  board: '战场桌面',
  hover: '悬浮眼部预览',
} as const
export type ArtSurface = keyof typeof artSurfaces
type Crop = { fit: 'contain' | 'cover'; x: number; y: number; zoom: number }
type Artwork = { url?: string; eyes: readonly [number, number, number]; aspectRatio?: number; label?: string }
const constellationFiles: Partial<Record<string, string>> = import.meta.glob<string>([
  '../../美术/卡绘/十二星座/随从/*.png', '../../美术/卡绘/十二星座/*.png',
], { eager: true, query: '?url', import: 'default' })
const constellationArt = (name: string) => constellationFiles[`../../美术/卡绘/十二星座/随从/${name}.png`] ??
  constellationFiles[`../../美术/卡绘/十二星座/${name}.png`]
const artwork: Readonly<Record<string, Artwork>> = {
  'classic-duoluolisi': { url: xiaoyaoArt, eyes: [62, 21, 2.3], label: '懵懂的小瑶' },
  'classic-duoluolisi-lucky': { url: luckyXiaoyaoArt, eyes: [52, 26, 2.3], label: '幸运的小瑶' },
  'classic-duoluolisi-nimble': { url: nimbleXiaoyaoArt, eyes: [66, 20, 2.3], label: '机敏的小瑶' },
  'classic-duoluolisi-destined': { url: destinedXiaoyaoArt, eyes: [64, 20, 2.3], label: '天命的小瑶' },
  'classic-futiya': { url: futiyaArt, eyes: [50, 25, 2.2], label: '军官芙提雅' },
  'classic-tangsen': { url: tangsenArt, eyes: [50, 25, 2.2], label: '唐森' },
  'classic-tiruisha': { url: tiruishaArt, eyes: [50, 25, 2.2], label: '提瑞莎' },
  'classic-molisi': { url: molisiArt, eyes: [50, 25, 2.2], label: '莫里斯' },
  'classic-as': { url: chaHegeArt, eyes: [70, 29, 2.6] },
  'classic-kc': { url: kevinArt, eyes: [49, 18, 2.05] },
  'classic-js': { url: johnArt, eyes: [53, 17, 2.35] },
  'classic-fansuo': { url: researcherArt, eyes: [47, 27, 2.4] },
  'yuepunk-akai': { url: akaiArt, eyes: [51, 34, 2.2] },
  'yuepunk-shicheng': { url: shichengArt, eyes: [59, 24, 2.2] },
  'yuepunk-xinran': { url: xinranArt, eyes: [47, 18, 2.2] },
  'yuepunk-yeying': { url: yeyingArt, eyes: [55, 25, 2.3] },
  'yuepunk-nie': { url: nieArt, eyes: [56, 31, 2.5] },
  'yuepunk-yinhua': { url: yinhuaArt, eyes: [40, 17, 2.2] },
  'yuepunk-jinghe': { url: jingheArt, eyes: [63, 24, 2.2] },
  'yuepunk-laoma': { url: laomaArt, eyes: [63, 28, 2.2] },
  'yuepunk-hongwu': { url: hongwuArt, eyes: [53, 20, 2.2] },
  'knights-kai': { url: kaiArt, eyes: [50, 14, 2.2] },
  'knights-lanmaluoke': { url: lanmaluokeArt, eyes: [66, 25, 2.2] },
  'knights-lansiluote': { url: lansiluoteArt, eyes: [53, 27, 2.15] },
  'knights-jialahade': { url: jialahadeArt, eyes: [51, 14, 2.2] },
  'knights-telisitan': { url: telisitanArt, eyes: [58, 19, 2.2] },
  'knights-gaowen': { url: gaowenArt, eyes: [64, 18, 2.2] },
  'knights-jialeisi': { url: jialeisiArt, eyes: [58, 18, 2.2] },
  'knights-dagenite': { url: dageniteArt, eyes: [56, 32, 2.2] },
  'knights-beideweier': { url: beideweierArt, eyes: [50, 22, 2.2] },
  'knights-paxiweier': { url: paxiweierArt, eyes: [37, 21, 2.2] },
  'knights-jiahelisi': { url: jiahelisiArt, eyes: [53, 29, 2.2] },
  'knights-jielante': { url: jielanteArt, eyes: [45, 14, 2.15] },
  'knights-baosi': { url: baosiArt, eyes: [66, 26, 2.2] },
  'knights-modeleide': { url: modeleideArt, eyes: [39, 20, 2.2] },
  'knights-aikete': { url: aiketeArt, eyes: [64, 17, 2.2] },
  'knights-yase': { url: yaseArt, eyes: [52, 16, 2.2] },
  'constellations-sheshouzuo': { url: constellationArt('射手座1'), eyes: [48, 27, 2.2], label: '射手座 1' },
  'constellations-sheshouzuo-art-2': { url: constellationArt('射手座2'), eyes: [58, 55, 2.2], label: '射手座 2' },
  'constellations-sheshouzuo-art-3': { url: constellationArt('射手座3'), eyes: [43, 38, 2.2], label: '射手座 3' },
  'constellations-mojiezuo': { url: constellationArt('摩羯座'), eyes: [50, 22, 2.2], aspectRatio: 1199 / 1312 },
  'constellations-shuipingzuo': { url: constellationArt('水瓶座'), eyes: [44, 22, 2.2] },
  'constellations-shizizuo': { url: constellationArt('狮子座'), eyes: [45, 22, 2.2] },
  'constellations-jinniuzuo': { url: constellationArt('金牛座'), eyes: [55, 21, 2.15] },
  'constellations-baiyangzuo': { url: constellationArt('白羊座'), eyes: [48, 41, 2.2] },
  'constellations-shuangzizuo': { url: constellationArt('双子座'), eyes: [49, 28, 2] },
  'constellations-tianchengzuo': { url: constellationArt('天秤座1') ?? constellationArt('天秤座'), eyes: [43, 26, 2.2], label: '天秤座 1' },
  'constellations-tianchengzuo-art-2': { url: constellationArt('天秤座2'), eyes: [43, 26, 2.2], label: '天秤座 2' },
  'constellations-shuangyuzuo': { url: constellationArt('双鱼座'), eyes: [41, 24, 2.2] },
  'constellations-chunvzuo': { url: constellationArt('处女座1') ?? constellationArt('处女座'), eyes: [43, 26, 2.2], label: '处女座 1' },
  'constellations-chunvzuo-art-2': { url: constellationArt('处女座2'), eyes: [43, 26, 2.2], label: '处女座 2' },
  'constellations-chunvzuo-art-3': { url: constellationArt('处女座3'), eyes: [43, 26, 2.2], label: '处女座 3' },
  'constellations-chunvzuo-art-4': { url: constellationArt('处女座4'), eyes: [43, 26, 2.2], label: '处女座 4' },
  'constellations-chunvzuo-art-5': { url: constellationArt('处女座5'), eyes: [43, 26, 2.2], label: '处女座 5' },
  'constellations-tianxiezuo': { url: constellationArt('天蝎座'), eyes: [41, 23, 2.2] },
  'constellations-jvxiezuo': { url: constellationArt('巨蟹座'), eyes: [41, 21, 2.2] },
  'potato-fengxingzhe': { url: fengxingzheArt, eyes: [61, 21, 2.2] },
  'potato-bingfengleisai': { url: bingfengleisaiArt, eyes: [41, 14, 2.35] },
  'potato-yuansushi': { url: yuansushiArt, eyes: [55, 27, 2.2] },
  'potato-xiehunsan': { url: xiehunsanArt, eyes: [37, 25, 2.35] },
  'potato-maidezhanshi': { url: maidezhanshiArt, eyes: [30, 14, 2.35] },
  'potato-huoyanxingzhe': { url: huoyanxingzheArt, eyes: [55, 13, 2.3] },
  'potato-tudouqinwang': { url: tudouqinwangArt, eyes: [50, 14, 2.3] },
  'potato-tameila': { url: tameilaArt, eyes: [45, 17, 2.3] },
  'potato-kuleipa': { url: kuleipaArt, eyes: [35, 15, 2.3] },
  'potato-qianxingbaotu': { url: qianxingbaotuArt, eyes: [33, 14, 2.45] },
  'potato-heijieke': { url: heijiekeArt, eyes: [52, 14, 2.35] },
  'potato-xieyunjuan': { url: xieyunjuanArt, eyes: [45, 25, 2.3] },
  'potato-songzangzhe': { url: songzangzheArt, eyes: [50, 25, 2.3] },
  'gods-luxifa': { url: luciferArt, eyes: [58, 22, 2.3] },
  'gods-1.1': { url: demonLuciferArt, eyes: [56, 23, 2.3], label: '魔王·路西法' },
  'gods-liweitan': { url: leviathanArt, eyes: [55, 19, 2.3] },
  'gods-2.1': { url: deepLeviathan1Art, eyes: [55, 20, 2.3], label: '深海恐惧·利维坦 1' },
  'gods-2.1-art-2': { url: deepLeviathan2Art, eyes: [50, 19, 2.3], label: '深海恐惧·利维坦 2' },
  'gods-2.1-art-3': { url: deepLeviathan3Art, eyes: [56, 16, 2.3], label: '深海恐惧·利维坦 3' },
  'gods-2.1-art-4': { url: deepLeviathan4Art, eyes: [49, 20, 2.3], label: '深海恐惧·利维坦 4' },
  'gods-samaier': { url: samaelArt, eyes: [57, 20, 2.3] },
  'gods-asimode': { url: asmodeusArt, eyes: [61, 26, 2.3] },
  'gods-beierfenge': { url: belphegorArt, eyes: [58, 19, 2.3] },
  'gods-biexibu': { url: beelzebubArt, eyes: [48, 14, 2.3] },
  'gods-mamen': { url: mammonArt, eyes: [54, 28, 2.3] },
  'gods-mijiale': { url: michael1Art, eyes: [56, 19, 2.3], label: '米迦勒 1' },
  'gods-mijiale-art-2': { url: michael2Art, eyes: [56, 19, 2.3], label: '米迦勒 2' },
  'gods-mijiale-art-3': { url: michael3Art, eyes: [59, 22, 2.3], label: '米迦勒 3' },
  'gods-mijiale-art-4': { url: michael4Art, eyes: [49, 16, 2.3], label: '米迦勒 4' },
  'gods-jiabailie': { url: gabriel1Art, eyes: [49, 20, 2.3], label: '加百列 1' },
  'gods-jiabailie-art-2': { url: gabriel2Art, eyes: [50, 15, 2.3], label: '加百列 2' },
  'gods-wulie': { url: urielArt, eyes: [51, 24, 2.3] },
  'gods-lafeier': { url: raphaelArt, eyes: [55, 23, 2.3] },
  'gods-laguier': { url: raguelArt, eyes: [47, 27, 2.3] },
  'gods-shaliye': { url: sariel1Art, eyes: [48, 22, 2.3], label: '沙利叶 1' },
  'gods-shaliye-art-2': { url: sariel2Art, eyes: [55, 23, 2.3], label: '沙利叶 2' },
  'gods-leimier': { url: remiel1Art, eyes: [52, 28, 2.3], label: '雷米尔 1' },
  'gods-leimier-art-2': { url: remiel2Art, eyes: [54, 24, 2.3], label: '雷米尔 2' },
  'capital-hengli': { url: henryArt, eyes: [74, 16, 2.3] },
  'capital-chali': { url: charlieArt, eyes: [63, 15, 2.3] },
  'capital-zhanmusi': { url: jamesArt, eyes: [77, 23, 2.3] },
  'capital-jini': { url: genieArt, eyes: [48, 38, 2.3] },
  'capital-wolun': { url: warrenArt, eyes: [51, 27, 2.3] },
  'capital-yifulin': { url: evelynArt, eyes: [41, 13, 2.3] },
  'capital-yilishabai': { url: elizabethArt, eyes: [63, 12, 2.3] },
  'capital-liujie': { url: liujieArt, eyes: [54, 27, 2.3] },
  'capital-zhannifu': { url: jenniferArt, eyes: [65, 21, 2.3] },
  'capital-gedeng': { url: gordonArt, eyes: [47, 13, 2.3] },
  'capital-10.1': { url: ghostHandGordonArt, eyes: [49, 17, 2.3], label: '鬼手·戈登' },
  'capital-10.2': { url: divineDrawGordonArt, eyes: [55, 16, 2.3], label: '神抽·戈登' },
  'avalon-merlin': { url: avalonArt('梅林1'), eyes: [55, 23, 2.3] },
  'avalon-merlin-art-2': { url: avalonArt('梅林2'), eyes: [55, 23, 2.3], label: '梅林 2' },
  'avalon-merlin-observer': { url: avalonArt('天命的观测者·梅林'), eyes: [50, 25, 2.3] },
  'avalon-viviane': { url: avalonArt('薇薇安'), eyes: [47, 19, 2.3] },
  'avalon-green-knight': { url: avalonArt('绿骑士'), eyes: [44, 23, 2.3] },
  'avalon-elaine': { url: avalonArt('伊莲恩'), eyes: [50, 23, 2.3] },
  'avalon-agravain': { url: avalonArt('阿格规文'), eyes: [67, 25, 2.3] },
  'avalon-pellinore': { url: avalonArt('佩里诺尔'), eyes: [40, 18, 2.3] },
  'avalon-balin': { url: avalonArt('巴林'), eyes: [43, 23, 2.3] },
  'avalon-taliesin': { url: avalonArt('塔利埃辛'), eyes: [43, 13, 2.3] },
  'avalon-morgana': { url: avalonArt('莫甘娜'), eyes: [48, 14, 2.3] },
  'avalon-oberon': { url: avalonArt('奥伯伦'), eyes: [50, 25, 2] },
  'avalon-loyal': { url: avalonArt('忠臣'), eyes: [50, 25, 2] },
  'avalon-minion': { url: avalonArt('爪牙'), eyes: [50, 25, 2] },
  'avalon-assassin': { url: avalonArt('刺客'), eyes: [50, 25, 2] },
  'wulin-pietro': { url: wulinArt('皮埃特罗'), eyes: [54, 13, 2.3] },
  'wulin-kamiizumi': { url: wulinArt('上泉信纲1'), eyes: [52, 22, 2.3], label: '上泉信纲 1' },
  'wulin-kamiizumi-art-2': { url: wulinArt('上泉信纲2'), eyes: [60, 30, 2.3], label: '上泉信纲 2' },
  'wulin-bayard': { url: wulinArt('巴亚尔'), eyes: [49, 28, 2.3] },
  'wulin-smith': { url: wulinArt('锻刀匠'), eyes: [59, 20, 2.3] },
  'wulin-quixote': { url: wulinArt('堂吉诃德'), eyes: [46, 16, 2.3] },
  'wulin-muguiying': { url: wulinArt('穆桂英'), eyes: [53, 14, 2.3] },
  'wulin-malgana': { url: wulinArt('麦尔加娜'), eyes: [50, 32, 2.3] },
  'wulin-morgan': { url: wulinArt('摩根'), eyes: [56, 13, 2.3] },
  'wulin-ronin': { url: wulinArt('浪人'), eyes: [34, 23, 2.3] },
  'wulin-grandmaster': { url: wulinArt('宗师'), eyes: [58, 18, 2.3] },
  'wulin-huangdong': { url: wulinArt('黄冬'), eyes: [61, 28, 2.3] },
}
export const unitArtUrl = (unitId: string) => artwork[unitId]?.url
export const hasUnitArt = (unitId: string) => !!unitArtUrl(unitId)
export const illustratedUnits = Object.keys(artwork).filter(hasUnitArt)

const additionalArtwork: Readonly<Partial<Record<string, readonly string[]>>> = {
  'classic-duoluolisi': ['classic-duoluolisi-lucky', 'classic-duoluolisi-nimble', 'classic-duoluolisi-destined'],
  'classic-futiya': ['classic-tangsen', 'classic-tiruisha', 'classic-molisi'],
  'constellations-sheshouzuo': ['constellations-sheshouzuo-art-2', 'constellations-sheshouzuo-art-3'],
  'constellations-tianchengzuo': ['constellations-tianchengzuo-art-2'],
  'constellations-chunvzuo': ['constellations-chunvzuo-art-2', 'constellations-chunvzuo-art-3', 'constellations-chunvzuo-art-4', 'constellations-chunvzuo-art-5'],
  'gods-luxifa': ['gods-1.1'],
  'gods-liweitan': ['gods-2.1', 'gods-2.1-art-2', 'gods-2.1-art-3', 'gods-2.1-art-4'],
  'gods-mijiale': ['gods-mijiale-art-2', 'gods-mijiale-art-3', 'gods-mijiale-art-4'],
  'gods-jiabailie': ['gods-jiabailie-art-2'],
  'gods-shaliye': ['gods-shaliye-art-2'],
  'gods-leimier': ['gods-leimier-art-2'],
  'avalon-merlin': ['avalon-merlin-art-2'],
  'capital-gedeng': ['capital-10.1', 'capital-10.2'],
  'wulin-kamiizumi': ['wulin-kamiizumi-art-2'],
}

export type CollectionArtEntry = Pick<CollectionEntry, 'id' | 'name' | 'art'> & { kind: CollectionEntry['kind'] | 'option' }

type GalleryImage = { id: string; url: string; name: string; legacy: boolean; cardId?: string; option?: boolean }

export function collectionGalleryImages(entry: CollectionArtEntry) {
  const images = [entry.id, ...(additionalArtwork[entry.id] ?? [])].flatMap<GalleryImage>(id => {
    const asset = entry.kind === 'unit' ? artwork[id] : undefined
    if (asset?.url) return [{ id, url: asset.url, name: displayCardName(asset.label ?? entry.name, id), legacy: false }]
    return id === entry.id && entry.art
      ? [{ id, url: entry.art, name: displayCardName(entry.name, entry.id), legacy: entry.art.startsWith(import.meta.env.BASE_URL + 'legacy-cards/'),
        cardId: entry.kind === 'unit' || entry.kind === 'option' ? undefined : entry.id }] : []
  })
  for (const option of cardOptionArtwork(entry.id)) {
    const url = displayOptionArtwork(option.artwork)
    if (url) images.push({ id: option.artwork, url, name: t(option.label), legacy: false, option: true })
  }
  return images
}

export function CollectionArtGallery({ entry, tone, close }: { entry: CollectionArtEntry; tone?: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [page, setPage] = useState(0)
  const images = collectionGalleryImages(entry)
  const current = images[page]
  const artLabel = current?.legacy ? '旧版卡图' : '原画'

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className="lobby-panel unit-art-gallery" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <header className="panel-heading">
      <h2 id={title}>{current?.name ?? displayCardName(entry.name, entry.id)} · {t(artLabel)}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t('关闭原画')}</button>
    </header>
    {current && <div className="unit-original-art detail-card-art card-surface" data-card-tone={tone}>
      {current.cardId ? <GameCardArtwork cardId={current.cardId} art={current.url} alt={current.name + ' · ' + t(artLabel)} />
        : <img src={current.url} alt={t('{name}完整原画', { name: current.name })} />}
    </div>}
    {images.length > 1 && <nav className="unit-art-pages" aria-label={t('原画分页')}>
      <button type="button" className="lobby-button quiet" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('上一张')}</button>
      <output aria-live="polite">{page + 1}/{images.length}</output>
      <button type="button" className="lobby-button quiet" disabled={page === images.length - 1} onClick={() => setPage(page + 1)}>{t('下一张')}</button>
    </nav>}
  </dialog>
}

export function defaultCrop(unitId: string, surface: ArtSurface): Crop {
  const [x, y, zoom] = artwork[unitId]?.eyes ?? [50, 35, 1]
  if (surface === 'hover') return { fit: 'cover', x, y, zoom }
  return { fit: 'cover', x, y: Math.max(0, y - 10), zoom: 1 }
}

type SavedCrops = Record<string, Partial<Record<ArtSurface, Crop>>>
function readCrops(): SavedCrops {
  try {
    const current = localStorage.getItem(unitArtCropKey)
    const saved = JSON.parse(current ?? localStorage.getItem(legacyUnitArtCropKey) ?? '{}')
    const valid: SavedCrops = Object.create(null)
    for (const unit of Object.keys(saved ?? {})) {
      for (const surface of Object.keys(artSurfaces) as ArtSurface[]) {
        // Migrate eye previews and let other legacy windows adopt the new head framing.
        if (current === null && surface !== 'hover') continue
        const crop: Partial<Crop> | undefined = saved?.[unit]?.[surface]
        if (!crop || (crop.fit !== 'contain' && crop.fit !== 'cover')) continue
        const { fit, x, y, zoom } = crop
        if (typeof x !== 'number' || typeof y !== 'number' || typeof zoom !== 'number' ||
          x < 0 || x > 100 || y < 0 || y > 100 || zoom < 1 || zoom > 4) continue
        const surfaces = valid[unit] ??= {}
        surfaces[surface] = { fit, x, y, zoom }
      }
    }
    return valid
  } catch { return {} }
}

// These four illustrations were previously saved under round-table IDs.
const legacyArtIds = new Map([
  ['avalon-loyal', 'round-table-loyal'], ['avalon-minion', 'round-table-minion'],
  ['avalon-assassin', 'round-table-assassin'], ['avalon-oberon', 'round-table-oberon'],
])

function resolveCrop(table: Partial<SavedCrops> | undefined, id: string, surface: ArtSurface) {
  const legacy = legacyArtIds.get(id)
  return (table && Object.hasOwn(table, id) ? table[id]?.[surface] : undefined)
    ?? (legacy ? table?.[legacy]?.[surface] : undefined)
    ?? defaultCrop(id, surface)
}

const ArtSettings = createContext({
  crop: (id: string, surface: ArtSurface) => resolveCrop(publishedContent?.crops.units, id, surface),
  update: (_unit: string, _surface: ArtSurface, _crop?: Crop) => {},
  persistence: emptyArtCropSave,
})

export const useUnitArtCrop = () => useContext(ArtSettings).crop
export const useUnitCropSave = () => useContext(ArtSettings).persistence

export function UnitArtProvider({ children }: { children: ReactNode }) {
  const { crops, update, persistence } = useArtCrops<ArtSurface, Crop>('units', unitArtCropKey, readCrops)
  const crop = useCallback<ReturnType<typeof useUnitArtCrop>>((unit, surface) => resolveCrop(crops, unit, surface), [crops])
  return <ArtSettings.Provider value={{
    crop, persistence,
    update(unit, surface, value) {
      const legacy = legacyArtIds.get(unit)
      if (!value && legacy && crops[legacy]?.[surface]) update(legacy, surface)
      update(unit, surface, value)
    },
  }}>{children}</ArtSettings.Provider>
}

// Only mounted, permitted faces are requested. The key on the window
// keeps a previous decode from revealing a replacement in the same slot.
function revealBoardArt(frame: HTMLSpanElement | null) {
  if (!frame?.closest('.slot-wrap, .replacement-board-face, .replacement-art-face')) return
  const img = frame.querySelector('img')
  if (!img?.decode || (img.complete && img.naturalWidth)) return
  if (img.closest('.battle-effects')) img.fetchPriority = 'high'
  frame.dataset.awaitingArt = ''
  void decodePortrait(img).then(() => {
    delete frame.dataset.awaitingArt
  }, () => {
    // A failed preview remounts with the original. Keep the seal if both fail.
    if (img.complete && img.naturalWidth) delete frame.dataset.awaitingArt
  })
}

export const UnitArt = memo(function UnitArt({ unitId, surface, fallback, artSurface = surface === 'detail' ? 'original' : 'board', onTable, lazy }: {
  unitId?: string; surface: ArtSurface | 'detail'; fallback: ReactNode; artSurface?: ArtworkSurface; onTable?: boolean; lazy?: boolean
}) {
  const settings = useContext(ArtSettings)
  const asset = unitId ? artwork[unitId] : undefined
  const image = useArtworkPreview(asset?.url, artSurface)
  if (!asset || !image.src || !unitId) return <>{fallback}</>
  if (surface === 'detail') return <img key={image.src} {...image} className="unit-full-art" loading={lazy ? 'lazy' : undefined} alt="" draggable={false} decoding="async" />
  const { fit, x, y, zoom } = settings.crop(unitId, surface)
  const style = {
    '--art-source': 'url("' + image.src + '")', '--art-ratio': asset.aspectRatio ?? 1,
    '--art-x': x / 100, '--art-y': y / 100, '--art-zoom': zoom,
  } as CSSProperties
  return <span key={image.src} ref={surface === 'board' ? revealBoardArt : undefined} className={'unit-art-window art-' + fit} style={style} aria-hidden="true">
    <img key={image.src} fetchPriority={onTable ? 'high' : undefined} {...image} alt="" draggable={false} decoding="async" />
  </span>
})

export function UnitArtEditor({ units }: { units: ReadonlyMap<string, { name: string }> }) {
  const [unit, setUnit] = useState(illustratedUnits[0])
  const [surface, setSurface] = useState<ArtSurface>('board')
  const settings = useContext(ArtSettings)
  const crop = settings.crop(unit, surface)
  const nameOf = (id: string) => displayCardName(artwork[id]?.label ?? units.get(id)?.name ?? battleCatalog.units[id]?.name ?? id, id)
  const fields = [
    { id: 'x', label: '左右取景', min: 0, max: 100, step: 1, display: crop.x + '%' },
    { id: 'y', label: '上下取景', min: 0, max: 100, step: 1, display: crop.y + '%' },
    { id: 'zoom', label: '缩放', min: 1, max: 4, step: .05, display: crop.zoom.toFixed(2) + '×' },
  ] as const
  return <section className="lobby-panel art-settings-panel" aria-labelledby="art-settings-title">
    <h2 id="art-settings-title">随从卡绘取景</h2>
    <div className="art-settings-grid">
      <div className="art-controls">
        <ArtCropPicker label={t("随从")} items={illustratedUnits.map(id => ({
          id, name: nameOf(id), art: artwork[id].url,
        }))} selected={unit} choose={setUnit} />
        <strong className="art-crop-selection">{nameOf(unit)}</strong>
        <label>显示窗口<select value={surface} onChange={event => setSurface(event.target.value as ArtSurface)}>
          {Object.entries(artSurfaces).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>填充方式<select value={crop.fit} onChange={event => settings.update(unit, surface, { ...crop, fit: event.target.value as Crop['fit'] })}>
          <option value="contain">完整显示</option><option value="cover">填满窗口</option>
        </select></label>
        {fields.map(field => <label key={field.id}>
          <span>{field.label} <output>{field.display}</output></span>
          <input aria-label={field.label} type="range" min={field.min} max={field.max} step={field.step} value={crop[field.id]}
            onChange={event => settings.update(unit, surface, { ...crop, [field.id]: event.target.valueAsNumber })} />
        </label>)}
        <button className="lobby-button quiet" onClick={() => settings.update(unit, surface)}>恢复当前窗口默认值</button>
      </div>
      <div className="art-editor-view">
        <div className={'art-editor-preview art-editor-' + surface}>
          <UnitArt unitId={unit} surface={surface} fallback={null} />
        </div>
      </div>
    </div>
  </section>
}
