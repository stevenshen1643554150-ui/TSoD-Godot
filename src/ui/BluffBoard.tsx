import { TableScenery } from './themes/TableScenery'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { bluffPlayLimit, bluffRounds, type BluffAction, type BluffSuit, type BluffView } from '../data/bluffCards'
import type { PlazaGameView } from '../online/plazaGames'
import { BattleIcon } from './BattleIcon'
import { playFourSymbolSound } from './clickSound'
import { t } from './language'
import { PlayerSkinAvatar } from './PlayerSkin'
import { useCountdownTick } from './useCountdownTick'
import './bluff-board.css'

const suitIcons: Record<BluffSuit, string> = { 月: '☾', 焰: '✸', 羽: '❧' }
const suitLabel: Record<BluffSuit, string> = { 月: '月牌', 焰: '焰牌', 羽: '羽牌' }

function Face({ suit }: { suit?: BluffSuit }) {
  return <span className="bluff-face" data-suit={suit} aria-hidden="true">
    <b>{suit ? suitIcons[suit] : '◇'}</b>
    {suit && <small>{t(suitLabel[suit])}</small>}
  </span>
}

export function BluffBoard({ state, members, timed, now, host, busy, controls, alert, screen, act, start }: {
  state: BluffView; members: PlazaGameView['members']; timed: boolean; now: number; host: boolean; busy: boolean;
  controls: ReactNode; alert: ReactNode; screen: RefObject<HTMLElement | null>;
  act: (action: BluffAction | { kind: 'next' }) => void; start: () => void;
}) {
  const { actor, cards, claim, counts, deadline, phase, pile, result, round, scores, seat, suit } = state
  const [picked, setPicked] = useState<number[]>([])
  const sound = useRef<{ round: number; pile: number; phase: BluffView['phase'] }>(undefined)
  useEffect(() => {
    const previous = sound.current
    sound.current = { round, pile, phase }
    if (!previous) return
    if (previous.round !== round || previous.phase === 'finished' && phase === 'turn') playFourSymbolSound('deal')
    else if (previous.phase === 'turn' && phase !== 'turn') playFourSymbolSound(phase === 'finished' ? 'win' : 'claim')
    else if (previous.pile < pile) playFourSymbolSound('discard')
  }, [round, pile, phase])
  useEffect(() => { setPicked([]) }, [actor, phase, round])

  const name = (position: number) => members[position]?.name ?? t('空座')
  const spectator = seat < 0
  const yourTurn = phase === 'turn' && actor === seat
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  useCountdownTick(`bluff:${round}:${actor}:${deadline}`, seconds, timed && yourTurn)
  const leaderScore = Math.max(...scores)
  const leaders = scores.flatMap((score, position) => score === leaderScore ? [name(position)] : []).join(' / ')
  const positions = counts.map((_, offset) => (Math.max(0, seat) + offset) % counts.length)
  const play = () => act({ kind: 'bluff', move: 'play', cards: picked })

  return <section ref={screen} tabIndex={-1} className="four-symbol-screen bluff-screen" aria-label={t('诈牌桌')}>
    <TableScenery game="bluff" />
    <div className="bluff-shell">
      <header className="bluff-heading">
        <div>
          <h1>{t('诈牌桌')}</h1>
          <span>{spectator && t('观战') + ' · '}{t('第 {round} / {total} 轮', { round: round + 1, total: bluffRounds })}</span>
        </div>
        {controls}
      </header>
      {alert}
      <div className="bluff-seats">
        {positions.map(position => <section key={position} className="bluff-seat" data-active={position === actor || undefined}>
          {members[position]?.skin ? <PlayerSkinAvatar skin={members[position]!.skin} /> :
            <span className="bluff-seat-icon" aria-hidden="true"><BattleIcon name="spark" /></span>}
          <div className="bluff-identity">
            <strong title={name(position)}>{name(position)}{position === seat && ' · ' + t('你')}</strong>
            <small>{t('手牌 {count} 张', { count: counts[position] })}
              {members[position]?.ai && ' · AI'}
              {members[position]?.away && ' · ' + t('暂时离桌')}</small>
          </div>
          <b aria-label={t('积分 {score}', { score: scores[position] })}>{scores[position]}</b>
        </section>)}
      </div>
      <div className="bluff-felt">
        <div className="bluff-info">
          <span>{t('本轮指定牌')}</span>
          <strong><b data-suit={suit}>{suitIcons[suit]}</b> {t(suitLabel[suit])}</strong>
          <small>{t('桌上已扣 {count} 张', { count: pile })}</small>
        </div>
        <div className="bluff-center" aria-live="polite">
          <div className="bluff-packet">
            {result?.cards ? result.cards.map(card => <Face key={card.id} suit={card.suit} />)
              : Array.from({ length: claim?.count ?? 0 }, (_, index) => <Face key={index} />)}
            {!claim && <div className="bluff-empty" aria-hidden="true">◇</div>}
          </div>
          {result ? <>
            <strong>{result.challenger === undefined
              ? t('{player} 的最后一手无人质疑', { player: name(result.seat) })
              : t('{challenger} 质疑 {player} · {outcome}', {
                challenger: name(result.challenger), player: name(result.seat), outcome: t(result.truthful ? '全是真牌' : '夹有假牌'),
              })}</strong>
            <span>{result.challenger !== undefined && t('{player} 赢下质疑，+1 分', { player: name(result.winner) })}
              {result.bonus && (result.challenger !== undefined ? ' · ' : '') +
                t('{player} 出完手牌，+2 分', { player: name(result.winner) })}</span>
          </> : claim && <strong>{t('{player} 声称出了 {count} 张{card}', {
            player: name(claim.seat), count: claim.count, card: t(suitLabel[suit]),
          })}</strong>}
          {phase === 'turn' && <span>
            {yourTurn ? t(claim?.closes ? '质疑最后一手，或接受对方出完' : claim ? '扣牌跟出，或质疑上一手' : '选 1–3 张牌扣下') :
              t('等待 {player} 行动', { player: name(actor!) })}
          </span>}
          {phase === 'finished' && <strong>{t('本场最高分 · {players}', { players: leaders })}</strong>}
        </div>
        <div className="bluff-clock">
          {phase === 'turn' && timed && <span role="timer">{t('还剩 {seconds} 秒', { seconds })}</span>}
          {phase === 'result' && <span role="timer">{t('{seconds} 秒后发下一轮', { seconds })}</span>}
        </div>
      </div>
      <div className="bluff-actions">
        {yourTurn && claim && <button type="button" className="lobby-button online-match-surrender" disabled={busy}
          onClick={() => act({ kind: 'bluff', move: 'challenge' })}>{t('质疑')}</button>}
        {yourTurn && (claim?.closes ? <button type="button" className="lobby-button quiet" disabled={busy}
          onClick={() => act({ kind: 'bluff', move: 'accept' })}>{t('接受')}</button>
          : <button type="button" className="lobby-button accent" disabled={busy || !picked.length} onClick={play}>
            {t('扣下 {count} 张', { count: picked.length })}</button>)}
        {host && phase === 'result' && <button type="button" className="lobby-button accent" disabled={busy}
          onClick={() => act({ kind: 'next' })}>{t('发下一轮')}</button>}
        {host && phase === 'finished' && <button type="button" className="lobby-button accent" disabled={busy} onClick={start}>{t('再来一场')}</button>}
      </div>
      {!spectator && <section className="bluff-hand" aria-label={t('你的手牌')}>
        {cards.map(card => {
          const selected = picked.includes(card.id)
          return <button key={card.id} type="button" className="bluff-card-button" aria-label={t(suitLabel[card.suit])}
            aria-pressed={selected} disabled={!yourTurn || busy || claim?.closes || !selected && picked.length >= bluffPlayLimit}
            onClick={() => setPicked(current => current.includes(card.id) ? current.filter(id => id !== card.id) : [...current, card.id])}>
            <Face suit={card.suit} />
          </button>
        })}
      </section>}
      <details className="bluff-rules">
        <summary>{t('诈牌桌规则')}</summary>
        <p>{t('四人各发五张牌。每轮指定月、焰、羽中的一类。轮到你时，可扣下任意一至三张牌，声称它们都是指定牌；也可以质疑上一手。')}</p>
        <p>{t('质疑时只翻开上一手。全真则出牌者加一分，否则质疑者加一分。另一方扣一分，本轮结束。')}</p>
        <p>{t('有人出完手牌时，下家必须质疑或接受。若接受或质疑失败，出完的人再加两分。五轮后最高分获胜，可并列。')}</p>
      </details>
    </div>
  </section>
}
