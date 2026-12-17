import { Initiative } from './Initiative'
import { Astrolabe } from './themes/Astrolabe'
import { t, useLanguage } from "./language"
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { matchIntroMs, queueModeName, type MatchIntro as MatchIntroData, type QueueMatchPlayer } from '../data/onlineProtocol'
import { rankName } from '../data/rank'
import { playerTitleName } from '../data/playerTitles'
import { challengeLabels, isPuzzleKind } from '../data/challenges'
import { PlayerSkinAvatar } from './PlayerSkin'
import { playBattleSound } from './clickSound'
import { displayAiPlayerName, displayTableName } from './displayNames'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import './queue-match-intro.css'

export function MatchVersus() {
  return <div className="queue-match-center" aria-hidden="true">
    <svg className="queue-match-lightning" viewBox="0 0 360 96" preserveAspectRatio="none">
      <path pathLength="1" d="M0 45 55 39 73 58 107 37 123 51 145 41 158 56 180 48" />
      <path pathLength="1" d="M360 50 309 57 286 37 255 53 239 33 215 50 201 40 180 48" />
    </svg>
    <span className="queue-match-vs"><span>VS</span></span>
  </div>
}

function MatchFighter({ player, left, label, showStats }: {
  player: QueueMatchPlayer; left?: boolean; label: string; showStats: boolean
}) {
  const { registry } = usePlayerSkinRegistry()
  const rank = t(player.rank === null ? '未参与排位' : rankName(player.rank))
  const winRate = player.winRate === null ? t('暂无战绩') : (player.winRate / 100).toFixed(2) + '%'

  return <div className={'queue-match-fighter ' + (left ? 'queue-match-self' : 'queue-match-opponent')}>
    <div className="queue-match-portrait"><PlayerSkinAvatar skin={player.skin} frame={player.avatarFrame} /></div>
    <div className="queue-match-fighter-details">
      <p>{label}</p>
      <h2>{player.computer ? displayAiPlayerName(player.name, player.skin, registry) : player.name}</h2>
      <small className="match-fighter-title">{t(playerTitleName(player.title))}</small>
      {showStats && <dl className="queue-match-stats">
        <div><dt>{t("本模式胜率")}</dt><dd>{winRate}</dd></div>
        <div><dt>{t("排位段位")}</dt><dd>{rank}</dd></div>
      </dl>}
    </div>
  </div>
}

export function MatchIntro({ intro, error, controls, spectatorMode, onSkip }: {
  intro: MatchIntroData; error?: string; controls?: ReactNode; spectatorMode?: string; onSkip?: () => void
}) {
  useLanguage()
  const { registry } = usePlayerSkinRegistry()
  const [skipped, setSkipped] = useState(false)
  const [{ timeline, playEntranceSound }] = useState(() => {
    const remaining = Math.max(0, Math.min(matchIntroMs, intro.deadline - intro.serverTime))
    // Keep the fly-in on match discovery. Late reconnects enter at the current phase.
    const skip = remaining >= 3500 ? 0 : matchIntroMs - remaining
    return {
      timeline: {
        '--queue-arrival-delay': -skip + 'ms',
        '--queue-blackout-at': remaining - 1500 + 'ms',
      } as CSSProperties,
      playEntranceSound: skip === 0,
    }
  })
  const source = intro.source
  const subtitle = source === 'challenge' ? t(intro.title)
    : source === 'plaza' ? displayTableName(intro.tableName) : t(queueModeName[intro.mode])
  const title = source === 'challenge' ? t(isPuzzleKind(intro.kind) ? challengeLabels[intro.kind] : '挑战开始')
    : t(source === 'plaza' ? '对局开始' : '已找到对局')
  const entranceSoundPlayed = useRef(false)
  useEffect(() => {
    if (skipped || !playEntranceSound || entranceSoundPlayed.current) return
    const timer = window.setTimeout(() => {
      entranceSoundPlayed.current = true
      playBattleSound('match-thunder')
    }, 100)
    return () => window.clearTimeout(timer)
  }, [playEntranceSound, skipped])
  const firstPlayer = intro.first ? intro.self : intro.opponent
  function skip() {
    if (onSkip) onSkip()
    else setSkipped(true)
  }

  return <main className="queue-match-intro" aria-labelledby="queue-match-intro-title" style={timeline}
    data-intro-skipped={skipped || undefined} onClick={event => {
      if (!skipped && event.target instanceof Element && !event.target.closest('button, a, .queue-match-controls')) skip()
    }}>
    <section className="queue-match-stage">
        <Astrolabe />
      <header>
        <p>{spectatorMode ? t('观战 · {mode}', { mode: t(spectatorMode) }) : subtitle}
          {spectatorMode && source === 'plaza' && ' · ' + subtitle}</p>
        <h1 id="queue-match-intro-title">{title}</h1>
      </header>
      <div className="queue-match-duel">
        <MatchFighter player={intro.self} left showStats={source !== 'challenge'} label={intro.spectator ? t('左席') : t('己方')} />
        <MatchVersus />
        <MatchFighter player={intro.opponent} showStats={source !== 'challenge'}
          label={intro.spectator ? t('右席') : intro.opponent.computer ? t('AI 对手') : t('对手')} />
      </div>
    </section>
    <div className="queue-match-curtain">
      <Astrolabe />
      <Initiative first={!!intro.spectator || intro.first} name={!intro.spectator ? undefined
        : firstPlayer.computer ? displayAiPlayerName(firstPlayer.name, firstPlayer.skin, registry) : firstPlayer.name} />
    </div>
    {controls && <div className="queue-match-controls">{controls}</div>}
    {!skipped && <button type="button" className="lobby-button quiet animation-skip" onClick={skip}>{t('跳过动画')}</button>}
    {(error || skipped) && <p className="queue-match-connection" role={error ? 'alert' : 'status'}>
      {t(error ? '连接中断，正在尝试接回对局…' : '等待对局开始…')}</p>}
  </main>
}
