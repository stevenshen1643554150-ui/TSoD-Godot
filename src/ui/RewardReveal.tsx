import { useId, useLayoutEffect, useRef, useState } from 'react'
import { collectionEntries } from '../data/collection'
import { challengePrizes, type ChallengeReward } from '../data/challengeRewards'
import { defaultPlayerSkin, playerSkinArt } from '../data/playerSkins'
import { DisplayCardArt } from './CardPreview'
import { displayCardName } from './cardLanguage'
import { displayChallengeReward, displaySkinName } from './displayNames'
import { t } from './language'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import './reward-reveal.css'
import { TrailPreview } from './AvatarCosmetics'
import { PlayerSkinAvatar } from './PlayerSkin'

export function RewardReveal({ reward, dismiss, animate = true }: {
  reward: ChallengeReward; dismiss: () => void; animate?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const description = useId()
  const [skipReveal, setSkipReveal] = useState(false)
  const { registry } = usePlayerSkinRegistry()
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  const prizes = challengePrizes(reward)
  const multiple = prizes.length > 1
  return <dialog ref={dialog} className="reward-reveal" aria-labelledby={heading} aria-describedby={description}
    data-animate={animate && !skipReveal} onClick={dismiss} onCancel={event => { event.preventDefault(); dismiss() }}>
    <div className="reward-reveal-content" onClick={multiple ? event => { event.stopPropagation(); setSkipReveal(true) } : undefined}>
      <h2 id={heading}>{t('奖励已发放')}</h2>
      <div id={description} className="reward-reveal-prizes" data-multiple={multiple}>
        {prizes.map((prize, index) => {
          const name = prize.type === 'skin' ? displaySkinName(prize.id, registry)
            : prize.type === 'unit' || prize.type === 'card' ? displayCardName(collectionEntries.get(prize.id)?.name ?? prize.id, prize.id)
            : displayChallengeReward(prize, registry)
          return <div key={index} className="reward-reveal-prize" data-type={prize.type}>
            {prize.type === 'skin' && <DisplayCardArt art={playerSkinArt(prize.id, registry)} glyph="◇" />}
            {prize.type === 'unit' && <DisplayCardArt unitId={prize.id} glyph="◇" />}
            {prize.type === 'card' && <DisplayCardArt cardId={prize.id} glyph="◇" />}
            {prize.type === 'pack' && <span className="reward-reveal-pack-icon" aria-hidden="true">▤</span>}
            {prize.type === 'title' && <span className="reward-reveal-pack-icon" aria-hidden="true">✦</span>}
            {prize.type === 'trail' && <TrailPreview trail={prize.id} />}
            {prize.type === 'frame' && <span className="reward-reveal-avatar"><PlayerSkinAvatar skin={defaultPlayerSkin} frame={prize.id} /></span>}
            <p>{name}{prize.type === 'card' && ` ×${prize.amount}`}</p>
          </div>
        })}
      </div>
      <button type="button" className="reward-reveal-continue" onClick={multiple ? dismiss : undefined} autoFocus>
        {t(multiple ? '继续' : '点击任意处继续')}
      </button>
    </div>
  </dialog>
}
