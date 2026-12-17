import { t } from "./language"
import { battleSoundLabels, clickSoundLabels, playBattleSound, playClickSound, playFourSymbolSound, playSkinRevealSound } from './clickSound'

function SoundGroup<Tone extends string>({ title, labels, play }: {
  title: string; labels: Record<Tone, string>; play: (tone: Tone) => void
}) {
  return <section className="sound-preview-group" aria-label={title}>
    <h3>{title}</h3>
    <div className="sound-preview-grid">
      {(Object.keys(labels) as Tone[]).map(tone =>
        <button key={tone} type="button" className="lobby-button quiet" aria-label={t('试听{name}', { name: t(labels[tone]) })}
          data-click-sound="none" onClick={() => play(tone)}>
          <span aria-hidden="true">▶</span>{t(labels[tone])}
        </button>)}
    </div>
  </section>
}

export function SoundPreview() {
  return <section className="lobby-panel sound-preview" aria-labelledby="sound-preview-title">
    <h2 id="sound-preview-title">{t("音效试听")}</h2>
    <SoundGroup title={t("战斗结算")} labels={battleSoundLabels} play={playBattleSound} />
    <SoundGroup title={t("界面操作")} labels={clickSoundLabels} play={playClickSound} />
    <SoundGroup title={t("四象数字博弈")} labels={{
      deal: '发牌', draw: '摸牌', replace: '换牌', discard: '弃牌', claim: '抢牌', win: '胡牌结算', drawnHand: '流局',
    }} play={playFourSymbolSound} />
    <SoundGroup title={t("抽奖")} labels={{ skin: '抽到牌手皮肤' }} play={playSkinRevealSound} />
  </section>
}
