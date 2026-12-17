# 战斗特效分配总表

内置特效 58 种。卡库的 306 项可编辑效果中，178 项初始配置了特效，128 项初始使用基础反馈。

开发测试 → 战斗特效分配 → 打开特效编辑窗口。每项显示实际使用的特效或「仅基础反馈」。选择后固定保存，可以搜索、预览和导出当前分配。更新联机服会携带整张分配表，联机对局使用发布时的选择。

表中的范围特效以实际结算目标为准。增减属性、入场、退场、唤醒、手牌进出和卡牌销毁等同时也有游戏通用反馈。标为「仅基础反馈」的效果可能仍会使用这些动画、数字或日志。光环行的自定义动画在光环来源入场或唤醒时播放。

## 通用与范围演出

| 对局动作或效果 | 播放内容 |
| --- | --- |
| 手牌与牌区 | 抽牌、置入手牌、用牌离手、目标指示、牌面移入侧边。弃置先展示 1.2 秒再飞入弃牌堆。销毁先公开牌面并轻震 1.2 秒再碎裂，隐藏牌先翻面。可用牌高亮、锁牌特效、幻影黑雾从牌底上升。 |
| 剑痕 | 第一刀由右向左，第二刀由左向右，两道锋利刀痕交叉成 X。 |
| 狙击镜游荡瞄准 | 从效果来源起飞，途经本次实际合法候选，锁定已选目标。只有一个候选时直飞。 |
| 随从 | 技能眼部横幅，入场、退场、唤醒、变身、随从替换和牌手顶替。 |
| 牌手败北 | 攻击斩击、牌堆耗尽镰刀、技能或卡牌能量束、其他击杀爆炸、投降白旗。 |
| 战场扫荡 | 激光扫场，逐一命中真实结算目标。 |
| 流星雨 | 场面流星和实际命中目标上的陨石。 |
| 哈米吉多顿 | 末世背景和逐个结算的圣剑落点。 |
| 火焰行者 | 火柱扫荡。从随从位置持续喷火，平滑移向各目标，到达时播放伤害。插入其他事件时停住，处理结束后接着扫荡。 |
| 加百列 | 半场圣剑雨。 |
| 深海恐惧变身前的利维坦爆发 | 半场毒雾。 |
| 半场与全场命中 | 随从在战场上播放命中，实际受到波及的牌手在头像位置播放范围光效和命中。 |
| 地震 | 范围内轻震，命中时播放地裂和扩散震波。 |
| 可手动分配的其他特效 | 喷冰、半场喷火、全场毒雾、半场喷冰、全场喷冰、半场地震、全场地震、地裂震波、半场冰雹、全场冰雹、全场箭雨、全场圣剑雨。 |

## 逐项分配

同一张牌有多种触发时机或结算效果时，按时机和处理器名称分别显示。分配表也列出衍生牌、衍生随从和已实现的光环。

### 次元召唤

| 牌名 | 类型 | 时机 | 效果 | 默认特效 |
| --- | --- | --- | --- | --- |
| 能源解锁 | 游戏牌 | 释放 | `draw` | 仅基础反馈 |
| 军用无人机 | 游戏牌 | 释放 | `playerCardDamage` | 指向激光 |
| 战场扫荡 | 游戏牌 | 释放 | `allCharacterDamage` | 旋转激光扫荡 |
| 军用口粮 | 游戏牌 | 释放 | `refundPlay` | 增益金光 |
| 军用口粮 | 游戏牌 | 释放 | `heal` | 治疗绿光 |
| 军用强心剂 | 游戏牌 | 释放 | `modifyStats` | 增益金光 |
| 换岗 | 游戏牌 | 释放 | `swapOtherUnits` | 仅基础反馈 |
| 基因改良 | 游戏牌 | 释放 | `modifyStats` | 增益上箭头 |
| 密谋禁令 | 游戏牌 | 释放 | `cleanseAndSilence` | 沉默闭麦 |
| 军用加工厂 | 游戏牌 | 主动 | `decayImage` | 锤击 |
| 军用加工厂 | 游戏牌 | IMAGE_DECAY · 时 | `factorySupply` | 仅基础反馈 |
| 应急包扎 | 游戏牌 | 释放 | `heal` | 治疗绿光 |
| 军用望远镜 | 游戏牌 | 释放 | `offerDeckView` | 仅基础反馈 |
| 医疗后援 | 游戏牌 | TURN_END · 时 | `healAllies` | 治疗绿光 |
| 预谋 | 游戏牌 | RECEIVE_DAMAGE · 后 | `premeditation` | 治疗金光 |
| 命不该绝 | 游戏牌 | ATTACK · 后 | `modifyStats` | 增益上箭头 |
| 生不逢时 | 游戏牌 | 释放 | `wake` | 唤醒 |
| 生不逢时 | 游戏牌 | 释放 | `atOpponentTurnEnd` | 施加诅咒 |
| 生不逢时 | 游戏牌 | 释放 | `destroyUnit` | 小型爆炸 |
| 斩草除根 | 游戏牌 | 释放 | `lowestEnemyDamage` | 狙击镜游荡瞄准 |
| 斩草除根 | 游戏牌 | 查看后释放 | `lowestEnemyDamage` | 狙击镜游荡瞄准 |
| 战意 | 游戏牌 | 释放 | `reduceRandomSleep` | 唤醒 |
| 战意 | 游戏牌 | 查看后释放 | `reduceRandomSleep` | 唤醒 |
| 次元召唤 | 游戏牌 | 释放 | `offerReplacement` | 仅基础反馈 |
| 听候指示 | 游戏牌 | RECEIVE_DAMAGE · 时 | `sacrificeGuard` | 施加诅咒 |
| 乐意效命 | 游戏牌 | RECEIVE_DAMAGE · 时 | `sacrificeGuard` | 施加诅咒 |
| 护卫周全 | 游戏牌 | RECEIVE_DAMAGE · 时 | `sacrificeGuard` | 施加诅咒 |
| 茶和歌 | 随从 | DEATH · 后 | `addMarks` | 获得印记 |
| 茶和歌 | 随从 | ENTER · 后 | `gainMarkBuffs` | 增益上箭头 |
| 茶和歌 | 随从 | WAKE · 后 | `gainMarkBuffs` | 增益上箭头 |
| 凯文博士 | 随从 | 主动 | `recordSkill` | 连锁 |
| 约翰·斯塔普 | 随从 | SPEND_ENERGY · 后 | `randomDamagePerEnergy` | 半场箭雨 |
| 研究员繁琐 | 随从 | RECEIVE_DAMAGE · 后 | `recordDamageMarks` | 获得印记 |
| 研究员繁琐 | 随从 | TURN_START · 时 | `offerCopy` | 仅基础反馈 |
| 军官芙提雅 | 随从 | 印记达标 | `deployReplacements` | 仅基础反馈 |
| 军官芙提雅 | 随从 | 印记达标 | `placeDerivedCipher` | 仅基础反馈 |
| 军官芙提雅 | 随从 | 印记达标 | `changePlayerSkin` | 仅基础反馈 |
| 军官芙提雅 | 随从 | TURN_END · 后 | `marksPerRemainingEnergy` | 获得印记 |
| 唐森 | 随从 | WAKE · 后 | `placeDerivedCipher` | 仅基础反馈 |
| 提瑞莎 | 随从 | WAKE · 后 | `placeDerivedCipher` | 仅基础反馈 |
| 莫里斯 | 随从 | WAKE · 后 | `placeDerivedCipher` | 仅基础反馈 |

### 粤朋克

| 牌名 | 类型 | 时机 | 效果 | 默认特效 |
| --- | --- | --- | --- | --- |
| 晨钟 | 游戏牌 | 释放 | `reduceAllAlliedSleep` | 唤醒 |
| 兼听则明 | 游戏牌 | PLAY_CARD · 时 | `copyPlayedCard` | 仅基础反馈 |
| 看风水 | 游戏牌 | 释放 | `offerDeckTops` | 仅基础反馈 |
| 龙鸣书斋 | 游戏牌 | 主动 | `freeNextPlay` | 增益金光 |
| 百宝箱 | 游戏牌 | 释放 | `skipTurnDraw` | 施加诅咒 |
| 百宝箱 | 游戏牌 | 释放 | `filteredDraw` | 仅基础反馈 |
| 百宝箱 | 游戏牌 | 释放 | `filteredDraw` | 仅基础反馈 |
| 百宝箱 | 游戏牌 | 释放 | `filteredDraw` | 仅基础反馈 |
| 威压 | 游戏牌 | 释放 | `stunOrDestroy` | 重击 |
| 驭人之道 | 游戏牌 | 释放 | `toggleDeployment` | 退场 |
| 莺歌燕舞 | 游戏牌 | 释放 | `atOwnTurnStart` | 仅基础反馈 |
| 莺歌燕舞 | 游戏牌 | 释放 | `heal` | 治疗绿光 |
| 特殊关照 | 游戏牌 | TURN_END · 后 | `drawHandGap` | 仅基础反馈 |
| 显灵 | 游戏牌 | IMAGE_DECAY · 时 | `setDiscardCipher` | 仅基础反馈 |
| 替身 | 游戏牌 | RECEIVE_DAMAGE · 时 | `replaceDamageWithCard` | 狙击镜游荡瞄准 |
| 最终的圣战 | 游戏牌 | 释放 | `crusade` | 仅基础反馈 |
| 济贫津贴 | 游戏牌 | 释放 | `filteredDraw` | 仅基础反馈 |
| 济贫津贴 | 游戏牌 | 释放 | `energyPerUndeployed` | 增益金光 |
| 舞台事故 | 游戏牌 | 释放 | `leave` | 退场 |
| 舞台事故 | 游戏牌 | 释放 | `stunAndSilenceOpposite` | 沉默闭麦 |
| 贵族的特权 | 游戏牌 | 释放 | `drawPaidEnergy` | 仅基础反馈 |
| 古籍考证 | 游戏牌 | 释放 | `destroyDeck` | 仅基础反馈 |
| 古籍考证 | 游戏牌 | 释放 | `rebuildFromRemoved` | 仅基础反馈 |
| 定性 | 游戏牌 | TURN_END · 时 | `swapHealthAndDurability` | 偷取数值 |
| 定性 | 游戏牌 | PLAY_CARD · 后 | `decayImage` | 锤击 |
| 圣火接力 | 游戏牌 | 释放 | `onAlliedSwap` | 喷火 |
| 圣火接力 | 游戏牌 | 释放 | `modifyStats` | 增益上箭头 |
| 阿凯 | 随从 | DEATH · 后 | `leave` | 退场 |
| 师承 | 随从 | 主动 | `archiveDiscardTop` | 仅基础反馈 |
| 欣冉 | 随从 | ENTER · 后 | `drawAndFreeAction` | 仅基础反馈 |
| 欣冉 | 随从 | WAKE · 后 | `drawAndFreeAction` | 仅基础反馈 |
| 夜莺 | 随从 | PLAY_CARD · 时 | `gainEnergy` | 增益金光 |
| 聂 | 随从 | TURN_END · 时 | `giveRandomBlock` | 坚韧 |
| 银花 | 随从 | RECEIVE_DAMAGE · 时 | `interceptDamage` | 指向激光 |
| 京合 | 随从 | PLAY_CARD · 时 | `paidCardVolley` | 半场箭雨 |
| 老马 | 随从 | TURN_END · 时 | `draw` | 仅基础反馈 |
| 宏武 | 随从 | 印记达标 | `clearMarks` | 减益下箭头 |
| 宏武 | 随从 | 印记达标 | `heal` | 治疗绿光 |
| 宏武 | 随从 | SWAP · 后 | `healSwapAndMark` | 治疗绿光 |

### 圆桌骑士

| 牌名 | 类型 | 时机 | 效果 | 默认特效 |
| --- | --- | --- | --- | --- |
| 城建 | 游戏牌 | 释放 | `atOwnTurnEnd` | 施加诅咒 |
| 城建 | 游戏牌 | 释放 | `knight:cityBuild` | 仅基础反馈 |
| 骑行剑术 | 游戏牌 | 释放 | `modifyStats` | 增益上箭头 |
| 骑行剑术 | 游戏牌 | 释放 | `draw` | 仅基础反馈 |
| 掷剑 | 游戏牌 | 释放 | `knight:thrownSword` | 剑痕 |
| 通缉令 | 游戏牌 | 释放 | `destroyUnit` | 小型爆炸 |
| 通缉令 | 游戏牌 | 释放 | `knight:discardRandomHand` | 仅基础反馈 |
| 圣杯 | 游戏牌 | 释放 | `knight:grail` | 治疗金光 |
| 圣殿之光 | 游戏牌 | 释放 | `knight:temple` | 增益上箭头 |
| 封城 | 游戏牌 | 释放 | `knight:sealCity` | 施加诅咒 |
| 君威 | 游戏牌 | ATTACK · 时 | `knight:royalPresence` | 横扫 |
| 君威 | 游戏牌 | SWAP · 时 | `knight:royalPresence` | 横扫 |
| 收队 | 游戏牌 | 释放 | `knight:retreatAll` | 退场 |
| 湖心之旅 | 游戏牌 | 释放 | `knight:lakeTrip` | 仅基础反馈 |
| 传说之湖 | 游戏牌 | IMAGE_DECAY · 时 | `knight:randomAllyStats` | 增益上箭头 |
| 传说之湖 | 游戏牌 | IMAGE_DESTROY · 后 | `knight:grantSword` | 仅基础反馈 |
| 湖仙子 | 游戏牌 | 释放 | `knight:lakeLady` | 仅基础反馈 |
| 布防 | 游戏牌 | 释放 | `knight:defenses` | 坚韧 |
| 莫德雷德内线 | 游戏牌 | 释放 | `knight:infiltrate` | 施加诅咒 |
| 突袭 | 游戏牌 | 释放 | `knight:discardDeckTop` | 仅基础反馈 |
| 突袭 | 游戏牌 | 释放 | `knight:assault` | 剑痕 |
| 加固城墙 | 游戏牌 | 释放 | `gainEnergy` | 增益金光 |
| 加固城墙 | 游戏牌 | 释放 | `knight:fortify` | 增益金光 |
| 故人的回声 | 游戏牌 | PLAY_CARD · 后 | `knight:ancestralEcho` | 连锁 |
| 传承 | 游戏牌 | 释放 | `leave` | 退场 |
| 传承 | 游戏牌 | 释放 | `knight:legacyWake` | 唤醒 |
| 圣剑 | 游戏牌 | 释放 | `modifyStats` | 增益上箭头 |
| 圣剑 | 游戏牌 | 释放 | `knight:grantImmunity` | 魔免披风 |
| 凯 | 随从 | ENTER · 后 | `knight:kai` | 仅基础反馈 |
| 凯 | 随从 | WAKE · 后 | `knight:kai` | 仅基础反馈 |
| 兰马洛克 | 随从 | RECEIVE_DAMAGE · 后 | `knight:cleanseHighestOther` | 沉默闭麦 |
| 兰斯洛特 | 随从 | ATTACK · 后 | `gainEnergy` | 增益金光 |
| 加拉哈德 | 随从 | ATTACK · 时 | `knight:galahad` | 仅基础反馈 |
| 特里斯坦 | 随从 | DEAL_DAMAGE · 时 | `knight:overkill` | 重击 |
| 高文 | 随从 | 光环启动 | `attackTough` | 坚韧 |
| 加雷斯 | 随从 | DEATH · 后 | `knight:shrapnel` | 半场箭雨 |
| 达戈尼特 | 随从 | ATTACK · 后 | `knight:discardDeckTop` | 仅基础反馈 |
| 达戈尼特 | 随从 | DISCARD · 后 | `knight:randomAllyStats` | 增益上箭头 |
| 贝德维尔 | 随从 | RECEIVE_DAMAGE · 时 | `knight:bedivere` | 减益下箭头 |
| 帕西维尔 | 随从 | 光环启动 | `offTurnImmunity` | 魔免披风 |
| 加荷里斯 | 随从 | PLAY_CARD · 时 | `knight:gaheris` | 仅基础反馈 |
| 杰兰特 | 随从 | 光环启动 | `attackStunned` | 重击 |
| 鲍斯 | 随从 | 光环启动 | `tauntCunning` | 狡诈 |
| 莫德雷德 | 随从 | DEATH · 后 | `knight:mordred` | 仅基础反馈 |
| 艾克特 | 随从 | 光环启动 | `healthyOwnerAttackBan` | 仅基础反馈 |
| 亚瑟 | 随从 | DRAW · 时 | `knight:arthurSkipDraw` | 施加诅咒 |
| 亚瑟 | 随从 | PLAY_CARD · 后 | `knight:arthurGainCard` | 仅基础反馈 |
| 亚瑟 | 随从 | 光环启动 | `freezePlayBurden` | 仅基础反馈 |

### 十二星座

| 牌名 | 类型 | 时机 | 效果 | 默认特效 |
| --- | --- | --- | --- | --- |
| 九星连诛 | 游戏牌 | DEATH · 时 | `star:execution` | 剑痕 |
| 斗獬·荫庇 | 游戏牌 | RECEIVE_DAMAGE · 数值处理 | `star:shroud` | 魔免披风 |
| 蝴蝶效应 | 游戏牌 | RECEIVE_DAMAGE · 后 | `star:butterfly` | 仅基础反馈 |
| 奎狼·复燃 | 游戏牌 | 释放 | `star:wolf` | 仅基础反馈 |
| 奎狼·复燃 | 游戏牌 | 释放 | `star:wolfReward` | 仅基础反馈 |
| 狄安娜之辉 | 游戏牌 | DRAW · 时 | `star:diana` | 仅基础反馈 |
| 角蛟·激变 | 游戏牌 | 释放 | `star:deformRoll` | 施加诅咒 |
| 极光 | 游戏牌 | 释放 | `star:aurora` | 仅基础反馈 |
| 极光 | 游戏牌 | 抽到后释放 | `star:aurora` | 仅基础反馈 |
| 井犴·陨星 | 游戏牌 | 释放 | `star:meteorRoll` | 陨石砸落 |
| 流星雨 | 游戏牌 | 释放 | `star:meteorShower` | 流星雨 |
| 灾星 | 游戏牌 | 释放 | `star:disaster` | 仅基础反馈 |
| 占星 | 游戏牌 | 释放 | `star:astrology` | 仅基础反馈 |
| 占星 | 游戏牌 | 猜中后 | `star:astrology` | 半场星雨 |
| 星罚 | 游戏牌 | 释放 | `star:penalty` | 雷电 |
| 斗转星移 | 游戏牌 | DRAW · 后 | `star:starMovement` | 仅基础反馈 |
| 斗转星移 | 游戏牌 | IMAGE_DESTROY · 时 | `star:starImpact` | 陨石砸落 |
| 守护星 | 游戏牌 | ROLL_DICE · 后 | `star:guardian` | 增益金光 |
| 星光迷离 | 游戏牌 | 释放 | `star:starlight` | 唤醒 |
| 余热 | 游戏牌 | 释放 | `star:ember` | 喷火 |
| 祈愿 | 游戏牌 | 释放 | `star:wish` | 增益金光 |
| 赐福 | 游戏牌 | 释放 | `star:oneSleep` | 唤醒 |
| 赐福 | 游戏牌 | 释放 | `star:destroyDrawnBlessing` | 仅基础反馈 |
| 赐福 | 游戏牌 | 释放 | `draw` | 仅基础反馈 |
| 赐福 | 游戏牌 | 抽到后释放 | `star:oneSleep` | 唤醒 |
| 赐福 | 游戏牌 | 抽到后释放 | `star:destroyDrawnBlessing` | 仅基础反馈 |
| 赐福 | 游戏牌 | 抽到后释放 | `draw` | 仅基础反馈 |
| 点缀星云 | 游戏牌 | 释放 | `modifyStats` | 增益上箭头 |
| 射手座 | 随从 | SWAP · 后 | `star:sagittarius` | 箭矢插入 |
| 摩羯座 | 随从 | DEATH · 后 | `star:capricorn` | 仅基础反馈 |
| 水瓶座 | 随从 | HEAL · 时 | `star:aquariusGain` | 仅基础反馈 |
| 水瓶座 | 随从 | RECEIVE_DAMAGE · 数值处理 | `star:aquariusShield` | 坚韧 |
| 狮子座 | 随从 | ATTACK · 后 | `star:leo` | 爪痕 |
| 狮子座 | 随从 | 光环启动 | `isolatedFrenzy` | 暴走愤怒 |
| 金牛座 | 随从 | SWAP · 后 | `star:taurus` | 唤醒 |
| 白羊座 | 随从 | PLAY_CARD · 后 | `modifyStats` | 增益上箭头 |
| 双子座 | 随从 | DEAL_DAMAGE · 后 | `star:gemini` | 仅基础反馈 |
| 天秤座 | 随从 | 光环启动 | `firstCardDamage` | 增益金光 |
| 双鱼座 | 随从 | TURN_END · 时 | `star:pisces` | 仅基础反馈 |
| 处女座 | 随从 | 印记达标 | `star:virgoFinish` | 增益金光 |
| 处女座 | 随从 | ROLL_DICE · 后 | `star:virgoSix` | 坚韧 |
| 天蝎座 | 随从 | PLAY_CARD · 时 | `star:scorpio` | 仅基础反馈 |
| 巨蟹座 | 随从 | ATTACK · 时 | `star:cancer` | 仅基础反馈 |
| 巨蟹座 | 随从 | ROLL_DICE · 后 | `star:cancerScatter` | 半场箭雨 |
| 巨蟹座 | 随从 | 光环启动 | `attackAsDice` | 雷电 |

### 冰封土豆

| 牌名 | 类型 | 时机 | 效果 | 默认特效 |
| --- | --- | --- | --- | --- |
| 土豆战争 | 游戏牌 | 释放 | `potato:war` | 仅基础反馈 |
| 济世折冰木 | 游戏牌 | IMAGE_DECAY · 后 | `potato:recycleOne` | 仅基础反馈 |
| 济世折冰木 | 游戏牌 | IMAGE_DESTROY · 后 | `potato:salvageTop` | 仅基础反馈 |
| 盾击 | 游戏牌 | 释放 | `potato:shield` | 锤击 |
| 盾击 | 游戏牌 | 释放 | `potato:oppositeAttack` | 锤击 |
| 小心脚下 | 游戏牌 | 释放 | `potato:powderTwo` | 仅基础反馈 |
| 空投发放 | 游戏牌 | 释放 | `potato:recycleThree` | 仅基础反馈 |
| 资源传输 | 游戏牌 | 释放 | `potato:returnHand` | 仅基础反馈 |
| 背水一战 | 游戏牌 | 释放 | `potato:lastStand` | 增益金光 |
| 完成收割 | 游戏牌 | 释放 | `potato:reap` | 仅基础反馈 |
| 火种 | 游戏牌 | 释放 | `potato:stealTop` | 偷取数值 |
| 传送门 | 游戏牌 | 释放 | `potato:portals` | 仅基础反馈 |
| 结·葬 | 游戏牌 | 释放 | `potato:shatterImages` | 小型爆炸 |
| 结·葬 | 游戏牌 | 释放 | `draw` | 仅基础反馈 |
| 守株待兔 | 游戏牌 | 释放 | `damage` | 刀痕 |
| 守株待兔 | 游戏牌 | 释放 | `potato:setCipher` | 仅基础反馈 |
| 殉爆 | 游戏牌 | 释放 | `potato:bringPowderToTop` | 仅基础反馈 |
| 殉爆 | 游戏牌 | 释放 | `skipTurnDraw` | 施加诅咒 |
| 通敌 | 游戏牌 | 释放 | `potato:drawBoth` | 仅基础反馈 |
| 黑暗祭祀 | 游戏牌 | 释放 | `potato:makePhantom` | 施加诅咒 |
| 反噬 | 游戏牌 | 释放 | `potato:backlash` | 小型爆炸 |
| 巫毒之咒 | 游戏牌 | 释放 | `potato:markVoodoo` | 施加诅咒 |
| 简易火药 | 游戏牌 | 释放 | `potato:burnPowder` | 小型爆炸 |
| 简易火药 | 游戏牌 | 释放 | `damage` | 小型爆炸 |
| 简易火药 | 游戏牌 | 释放 | `draw` | 仅基础反馈 |
| 简易火药 | 游戏牌 | 抽到后释放 | `potato:burnPowder` | 小型爆炸 |
| 简易火药 | 游戏牌 | 抽到后释放 | `damage` | 小型爆炸 |
| 简易火药 | 游戏牌 | 抽到后释放 | `draw` | 仅基础反馈 |
| 巫毒之咒 | 游戏牌 | RECEIVE_DAMAGE · 后 | `potato:voodooDamage` | 喷毒 |
| 风行者 | 随从 | 光环启动 | `deathSkillRepeat` | 连锁 |
| 冰封雷塞 | 随从 | 光环启动 | `heavyStrike` | 重击 |
| 元素使 | 随从 | PLAY_CARD · 时 | `potato:elementalist` | 仅基础反馈 |
| 邪魂叁 | 随从 | PLAY_CARD · 时 | `potato:edgeAttack` | 仅基础反馈 |
| 迈德战士 | 随从 | 光环启动 | `guardLowHealth` | 格挡碎盾 |
| 火焰行者 | 随从 | TURN_END · 时 | `potato:firewalker` | 火柱扫荡 |
| 火焰行者 | 随从 | WAKE · 后 | `potato:firewalker` | 火柱扫荡 |
| 火焰行者 | 随从 | DEATH · 后 | `potato:firewalker` | 火柱扫荡 |
| 土豆亲王 | 随从 | TURN_END · 时 | `potato:prince` | 增益上箭头 |
| 塔梅拉 | 随从 | 印记达标 | `potato:tamelaBurst` | 小型爆炸 |
| 塔梅拉 | 随从 | DRAW · 后 | `addMarks` | 获得印记 |
| 酷蕾帕 | 随从 | 光环启动 | `extraCardDamage` | 增益金光 |
| 潜行爆徒 | 随从 | DEATH · 后 | `potato:powderOne` | 仅基础反馈 |
| 潜行爆徒 | 随从 | LEAVE · 后 | `potato:powderOne` | 仅基础反馈 |
| 潜行爆徒 | 随从 | 光环启动 | `alliedEvade` | 狡诈 |
| 黑杰克 | 随从 | ATTACK · 后 | `potato:jackDiscard` | 仅基础反馈 |
| 邪云卷 | 随从 | DEATH · 后 | `potato:cloudBuff` | 增益金光 |
| 送葬者 | 随从 | WAKE · 时 | `potato:undertakerWake` | 增益上箭头 |

### 罪名与荣耀

| 牌名 | 类型 | 时机 | 效果 | 默认特效 |
| --- | --- | --- | --- | --- |
| 天使的救济 | 游戏牌 | 释放 | `gods:scheduleRelief` | 治疗金光 |
| 天使的救济 | 游戏牌 | 释放 | `gods:relief` | 治疗金光 |
| 原罪 | 游戏牌 | 释放 | `gods:sin` | 施加诅咒 |
| 永恒封印 | 游戏牌 | TURN_END · 时 | `gods:seal` | 施加诅咒 |
| 裁决 | 游戏牌 | SPEND_ENERGY · 数值处理 | `gods:doubleCost` | 施加诅咒 |
| 下凡 | 游戏牌 | 释放 | `gods:descend` | 唤醒 |
| 哈米吉多顿 | 游戏牌 | 释放 | `gods:armageddon` | 末世降临 |
| 神的旨意 | 游戏牌 | 释放 | `gods:divineWill` | 小型爆炸 |
| 吗哪雨 | 游戏牌 | 释放 | `gods:manna` | 治疗金光 |
| 坚守伊甸大门 | 游戏牌 | 释放 | `gods:eden` | 玄惑挑衅 |
| 禁果 | 游戏牌 | PLAY_CARD · 后 | `gods:forbiddenFruit` | 小型爆炸 |
| 洗礼 | 游戏牌 | PLAY_CARD · 时 | `gods:baptism` | 仅基础反馈 |
| 圣光庇佑 | 游戏牌 | ATTACK · 时 | `gods:protection` | 坚韧 |
| 烈焰之剑 | 游戏牌 | SPEND_ENERGY · 后 | `gods:flamingSword` | 喷火 |
| 仲裁之刻 | 游戏牌 | 释放 | `gods:arbitration` | 施加诅咒 |
| 烙印 | 游戏牌 | 释放 | `gods:brand` | 获得印记 |
| 烙印 | 游戏牌 | 释放 | `draw` | 仅基础反馈 |
| 神明的注视 | 游戏牌 | 释放 | `gods:divineGaze` | 施加诅咒 |
| 十一税 | 游戏牌 | RECEIVE_DAMAGE · 时 | `gods:tithe` | 仅基础反馈 |
| 神助 | 游戏牌 | PLAY_CARD · 后 | `gods:divineAid` | 连锁 |
| 瓶装精魄 | 游戏牌 | 释放 | `gods:bottledSpirit` | 治疗绿光 |
| 庇佑 | 游戏牌 | ATTACK · 时 | `gods:blessingEye` | 坚韧 |
| 恩泽 | 游戏牌 | RECEIVE_DAMAGE · 时 | `gods:graceEye` | 治疗金光 |
| 降罚 | 游戏牌 | DRAW · 时 | `gods:judgementEye` | 雷电 |
| 绝杀 | 游戏牌 | RECEIVE_DAMAGE · 数值处理 | `gods:executionEye` | 剑痕 |
| 路西法 | 随从 | 印记达标 | `gods:transformLucifer` | 仅基础反馈 |
| 路西法 | 随从 | DEATH · 后 | `addMarks` | 获得印记 |
| 利维坦 | 随从 | 印记达标 | `gods:leviathanBurst` | 半场毒雾 |
| 利维坦 | 随从 | PLAY_CARD · 后 | `gods:leviathanClaim` | 仅基础反馈 |
| 萨麦尔 | 随从 | HEAL · 时 | `gods:overheal` | 指向激光 |
| 贝尔芬格 | 随从 | PLAY_CARD · 时 | `gods:stunTarget` | 雷电 |
| 玛门 | 随从 | 主动 | `damage` | 刀痕 |
| 玛门 | 随从 | 主动 | `gods:bottle` | 仅基础反馈 |
| 别西卜 | 随从 | ATTACK · 后 | `gods:gluttony` | 爪痕 |
| 阿斯莫德 | 随从 | DEATH · 后 | `gods:betrayal` | 仅基础反馈 |
| 米迦勒 | 随从 | HEAL · 后 | `modifyStats` | 增益上箭头 |
| 加百列 | 随从 | 主动 | `gods:smiteEnemies` | 半场圣剑雨 |
| 乌列 | 随从 | DEATH · 后 | `gods:reduceOwnSleep` | 仅基础反馈 |
| 拉斐尔 | 随从 | TURN_END · 后 | `gods:healingRain` | 治疗金光 |
| 拉贵尔 | 随从 | DEATH · 后 | `gods:wakeShortest` | 唤醒 |
| 沙利叶 | 随从 | 印记达标 | `gods:eyes` | 仅基础反馈 |
| 沙利叶 | 随从 | RECEIVE_DAMAGE · 后 | `addMarks` | 获得印记 |
| 雷米尔 | 随从 | WAKE · 时 | `gods:remielWake` | 获得印记 |
| 雷米尔 | 随从 | DEATH · 后 | `gods:remielDeath` | 唤醒 |
| 魔王·路西法 | 随从 | 印记达标 | `gods:luciferStrike` | 指向激光 |
| 魔王·路西法 | 随从 | DEATH · 后 | `addMarks` | 获得印记 |
| 深海恐惧·利维坦 | 随从 | TURN_START · 时 | `gods:leviathanRelease` | 仅基础反馈 |
| 深海恐惧·利维坦 | 随从 | 光环启动 | `retainHealthRecord` | 仅基础反馈 |

### 资本的游戏

| 牌名 | 类型 | 时机 | 效果 | 默认特效 |
| --- | --- | --- | --- | --- |
| 风险投资 | 游戏牌 | 释放 | `capital:risk` | 仅基础反馈 |
| 天使投资 | 游戏牌 | 释放 | `capital:angel` | 仅基础反馈 |
| 牛市 | 游戏牌 | 释放 | `capital:bull` | 仅基础反馈 |
| 透支 | 游戏牌 | 释放 | `draw` | 仅基础反馈 |
| 透支 | 游戏牌 | 释放 | `capital:overdraft` | 施加诅咒 |
| 风向标 | 游戏牌 | 主动 | `capital:forecast` | 仅基础反馈 |
| 收盘 | 游戏牌 | 释放 | `capital:closingRefund` | 仅基础反馈 |
| 收盘 | 游戏牌 | 释放 | `capital:closingChoice` | 仅基础反馈 |
| 碰碰运气 | 游戏牌 | 释放 | `capital:gamble` | 仅基础反馈 |
| 机遇 | 游戏牌 | 释放 | `capital:opportunity` | 仅基础反馈 |
| 机遇 | 游戏牌 | 查看后释放 | `capital:opportunity` | 仅基础反馈 |
| 贿赂 | 游戏牌 | 释放 | `capital:bribe` | 偷取数值 |
| 泡沫 | 游戏牌 | PLAY_CARD · 后 | `capital:bubble` | 仅基础反馈 |
| 熊市 | 游戏牌 | 释放 | `capital:bear` | 仅基础反馈 |
| 熔断 | 游戏牌 | 释放 | `capital:haltClose` | 仅基础反馈 |
| 赊账 | 游戏牌 | 释放 | `capital:credit` | 仅基础反馈 |
| 蝶式价差 | 游戏牌 | 释放 | `capital:spread` | 仅基础反馈 |
| 资产重组 | 游戏牌 | 释放 | `capital:restructure` | 仅基础反馈 |
| 进入壁垒 | 游戏牌 | WAKE · 后 | `capital:barrier` | 坚韧 |
| 负债累累 | 游戏牌 | 释放 | `destroyUnit` | 小型爆炸 |
| 死猫反弹 | 游戏牌 | PLAYER_DEATH · 时 | `capital:deadCat` | 仅基础反馈 |
| 上涨 | 游戏牌 | TURN_START · 时 | `capital:marketStart` | 仅基础反馈 |
| 下跌 | 游戏牌 | TURN_START · 时 | `capital:marketStart` | 仅基础反馈 |
| 债务 | 游戏牌 | 释放 | `capital:debt` | 仅基础反馈 |
| 债务 | 游戏牌 | 抽到后释放 | `capital:debt` | 仅基础反馈 |
| 召回 | 游戏牌 | 释放 | `capital:recall` | 仅基础反馈 |
| 亨利 | 随从 | 主动 | `capital:durability` | 仅基础反馈 |
| 查理 | 随从 | 主动 | `capital:charlie` | 仅基础反馈 |
| 詹姆斯 | 随从 | 光环启动 | `burdenAttack` | 仅基础反馈 |
| 基尼 | 随从 | ATTACK · 后 | `capital:gini` | 仅基础反馈 |
| 沃伦 | 随从 | 光环启动 | `phantomDebt` | 仅基础反馈 |
| 伊芙琳 | 随从 | 光环启动 | `evelynSupport` | 仅基础反馈 |
| 伊丽莎白 | 随从 | 光环启动 | `warrenNeighbors` | 仅基础反馈 |
| 刘姐 | 随从 | 主动 | `capital:trade` | 仅基础反馈 |
| 詹妮弗 | 随从 | 光环启动 | `predictMarket` | 仅基础反馈 |
| 戈登 | 随从 | DRAW · 后 | `capital:gordon` | 仅基础反馈 |
| 鬼手·戈登 | 随从 | ROLL_DICE · 后 | `capital:loadedDie` | 仅基础反馈 |
| 神抽·戈登 | 随从 | DRAW · 时 | `capital:divineDraw` | 仅基础反馈 |
