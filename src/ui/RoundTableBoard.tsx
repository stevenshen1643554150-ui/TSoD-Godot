import { TableScenery } from './themes/TableScenery'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { animationSpeedFactors, storedAnimationSpeed } from '../data/animationSpeed'
import { currentGraphicsQuality } from '../data/graphicsQuality'
import { roundTableExpeditionCount, roundTableRoles, roundTableWinsNeeded, type RoundTableAction, type RoundTableView } from '../data/roundTable'
import type { PlazaGameView } from '../online/plazaGames'
import { t } from './language'
import { BattleIcon, type BattleIconName } from './BattleIcon'
import { playBattleSound, playRoundTableSound } from './clickSound'
import { PlayerSkinAvatar } from './PlayerSkin'
import { defeatSounds } from './presentation/battleAudio'
import { defeatDuration, pacedDefeat } from './presentation/defeat'
import { DefeatVisual } from './presentation/playback'
import { UnitArt } from './unitArt'
import './round-table.css'

const sideNames = { crown: '王庭', shadow: '暗盟' }
const orders = [
  { order: 'advance', name: '推进', explanation: '全员推进时，本场获得 1 点进度' },
  { order: 'sabotage', name: '破坏', explanation: '使本场远征进度归零' },
] as const
const stages = {
  nominate: { label: '提名队伍', icon: 'friends' },
  vote: { label: '秘密投票', icon: 'eventLog' },
  expedition: { label: '执行远征', icon: 'crossedSwords' },
  mark: { label: '刺客行动', icon: 'lock' },
  inspect: { label: '湖中查验', icon: 'eye' },
  allegiance: { label: '兰斯洛特抉择', icon: 'swap' },
} as const satisfies Record<RoundTableView['stage'], { label: string; icon: BattleIconName }>
const stageOrder = ['nominate', 'vote', 'expedition'] as const
const sideIcons = { crown: 'deploy', shadow: 'cipherSeal' } as const
const expeditions = Array.from({ length: roundTableExpeditionCount }, (_, index) => index)
type Expedition = RoundTableView['expeditions'][number]
type Reveal = { result: Expedition; votes: boolean[]; speed: number; final: boolean }

function ExpeditionTally({ result }: { result: Expedition }) {
  if (result.postponed) return <small>{t('未出发，未投票')}</small>
  if (result.failures == null) return null
  return <div className="rt-tally">
    <span>{t('{count} 票成功', { count: result.crew.length - result.failures })}</span>
    <span>{t('{count} 票失败', { count: result.failures })}</span>
  </div>
}

function ExpeditionReveal({ reveal, close, history }: { reveal: Reveal; close: () => void; history: Expedition[] }) {
  const { result, votes, speed, final } = reveal
  const [shown, show] = useState(0)
  const done = shown > votes.length
  useEffect(() => {
    if (done) playRoundTableSound(final ? 'match' : result.progress ? 'success' : 'setback')
    else if (shown) playRoundTableSound('seal')
    const pause = done ? 1550 : shown === votes.length ? 460 : shown === votes.length - 1 ? 820 : 440
    const timer = window.setTimeout(() => done ? close() : show(shown + 1), pause * speed)
    return () => window.clearTimeout(timer)
  }, [shown, done, close, final, result, speed, votes])
  return <button type="button" className="rt-reveal" style={{ '--rt-flip': 400 * speed + 'ms' } as React.CSSProperties}
    onClick={() => done ? close() : show(votes.length + 1)}>
    <span className="rt-route" aria-label={t('远征比分')}>{expeditions.map(i => {
      const side = i < result.round || (done && i === result.round) ? history[i]?.side : undefined
      return <span key={i} data-side={side} aria-current={i === result.round ? 'step' : undefined}>
        {side ? <BattleIcon name={sideIcons[side]} /> : i + 1}
      </span>
    })}</span>
    <span>{t('第 {round} 场远征', { round: result.round + 1 })}</span>
    <strong aria-live="polite">{t(done ? result.progress ? '远征成功' : '远征失败' : '匿名揭票')}</strong>
    <span className="rt-seals" aria-hidden="true">{votes.map((pass, i) =>
      <span className="rt-seal" key={i} data-open={i < shown}>
        <span><BattleIcon name="cipherSeal" /></span>
        <span data-pass={pass}><BattleIcon name={pass ? 'deploy' : 'crossedSwords'} />{t(pass ? '推进' : '破坏')}</span>
      </span>)}</span>
    {done ? <ExpeditionTally result={result} /> : <small>{t('跳过')}</small>}
  </button>
}
type Assassination = { seat: number; eventId: number; duration: number; to: DOMRect; anchored: boolean }

// The server has already dealt the roles. The selected index is only an animation origin.
function IdentityDeal({ state, remaining, enter }: {
  state: RoundTableView; remaining?: number; enter: () => void
}) {
  const [picked, pick] = useState<number>()
  const face = useRef<HTMLDivElement>(null)
  const origin = useRef<DOMRect>(undefined)
  const confirm = useRef<HTMLButtonElement>(null)
  const role = roundTableRoles[state.role!]
  const side = state.side!
  useLayoutEffect(() => {
    if (picked === undefined) return
    const node = face.current
    const start = origin.current
    if (!node || !start) return
    confirm.current?.focus({ preventScroll: true })
    const speed = animationSpeedFactors[storedAnimationSpeed()]
    if (!speed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const end = node.getBoundingClientRect()
    const dx = start.x + start.width / 2 - end.x - end.width / 2
    const dy = start.y + start.height / 2 - end.y - end.height / 2
    const flip = node.animate([
      { transform: `translate(${dx}px,${dy}px) scale(${start.width / end.width}) rotateY(180deg)` },
      { transform: 'translateY(-8px) scale(1.04) rotateY(65deg)', offset: .55 },
      { transform: 'none' },
    ], { duration: 640 * speed, easing: 'cubic-bezier(.23,.66,.28,1)' })
    return () => flip.cancel()
  }, [picked])
  return <main className="rt-deal" data-side={picked === undefined ? undefined : side}>
    <h2 aria-live="polite">{t(picked === undefined ? '抽取你的身份牌' : '你的身份')}</h2>
    {picked === undefined ? <div className="rt-deck" data-large={state.roster.length > 5 || undefined}
      style={{ '--columns': Math.ceil(state.roster.length / (state.roster.length > 5 ? 2 : 1)) } as React.CSSProperties}>
      {state.roster.map((_, i) => <button key={i} type="button" className="rt-back"
        aria-label={t('抽取第 {index} 张身份牌', { index: i + 1 })}
        style={{ animationDelay: i * 48 + 'ms' }} onClick={event => {
          origin.current = event.currentTarget.getBoundingClientRect()
          playRoundTableSound('seal')
          pick(i)
        }}><BattleIcon name="cipherSeal" /></button>)}
    </div> : <>
      <div className="rt-flip" ref={face}>
        <div className="rt-back"><BattleIcon name="cipherSeal" /></div>
        <div className="rt-face">
          <div className="round-table-portrait"><UnitArt unitId={role.art} surface="detail"
            fallback={<BattleIcon name={sideIcons[side]} />} /></div>
          <strong>{t(role.name)}</strong><span>{t(sideNames[side])}</span>
        </div>
      </div>
      <div className="rt-invitation">
        <p>{t(role.ability)}</p>
        <button className="round-table-action" data-intent="primary" type="button" ref={confirm}
          onClick={() => { playRoundTableSound('select'); enter() }}>{t('进入圆桌')}</button>
      </div>
    </>}
    {remaining !== undefined && <small role="timer">{t('还剩 {seconds} 秒', { seconds: remaining })}</small>}
  </main>
}

type Phase = Pick<RoundTableView, 'round' | 'stage' | 'phase' | 'attempt'>
function PhaseRibbon({ state, paused }: { state: Phase; paused: boolean }) {
  const { round, stage, phase, attempt } = state
  const [beat, setBeat] = useState<{ current: Phase; previous?: Phase }>({ current: state })
  useLayoutEffect(() => {
    if (paused) return
    setBeat(old => {
      const current = old.current
      if (current.round === round && current.stage === stage && current.phase === phase && current.attempt === attempt) return old
      return { current: { round, stage, phase, attempt }, previous: current }
    })
  }, [paused, round, stage, phase, attempt])
  const { previous, current } = beat
  const ended = previous && t('第 {round} 轮 · {stage}结束', {
    round: previous.round + 1, stage: t(stages[previous.stage].label),
  })
  const start = current.phase === 'finished' ? t('对局结束') : t('第 {round} 轮 · {stage}开始', {
    round: current.round + 1, stage: t(stages[current.stage].label),
  })
  return <div className="rt-phase" aria-live="polite" aria-atomic="true">
    <div key={[current.round, current.stage, current.phase, current.attempt].join('-')}>
      {ended && <small>{ended}</small>}
      <strong><BattleIcon name={stages[current.stage].icon} />{start}</strong>
    </div>
  </div>
}

export function RoundTableBoard({ screen, state, members, timed, now, host, busy, controls, alert, act, start, configure }: {
  screen: RefObject<HTMLElement | null>; state: RoundTableView; members: PlazaGameView['members']; timed: boolean; now: number
  host: boolean; busy: boolean; controls: ReactNode; alert: ReactNode; act: (action: RoundTableAction) => void
  start: () => void; configure?: () => void
}) {
  const [selection, setSelection] = useState<{ revision: number; crew: number[] }>()
  const [assassination, setAssassination] = useState<Assassination>()
  const [reveal, setReveal] = useState<Reveal>()
  const closeReveal = useCallback(() => setReveal(undefined), [])
  const previousCount = useRef(state.expeditions.length)
  const pendingReveal = state.expeditions.length > previousCount.current
  useLayoutEffect(() => {
    const count = state.expeditions.length
    const previous = previousCount.current
    previousCount.current = count
    if (count < previous) setReveal(undefined)
    if (count <= previous) return
    const result = state.expeditions[count - 1]
    const speed = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : animationSpeedFactors[storedAnimationSpeed()]
    if (!speed || result.postponed || result.failures == null) {
      playRoundTableSound(state.result ? 'match' : result.progress ? 'success' : 'setback')
      return
    }
    // Shuffle anonymous tokens locally, independently of the crew list.
    let remaining = result.failures
    const votes = Array.from({ length: result.crew.length }, (_, i) => {
      const fail = Math.random() < remaining / (result.crew.length - i)
      if (fail) remaining--
      return !fail
    })
    setReveal({ result, votes, speed, final: !!state.result })
  }, [state.expeditions, state.expeditions.length, state.result])
  // The target is public. Rejoining an already marked table should not replay the animation.
  const previousMark = useRef(state.marked)
  useEffect(() => {
    const target = state.marked
    const changed = target !== previousMark.current
    previousMark.current = target
    if (!changed || target === undefined) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = reduced ? 0 : pacedDefeat(defeatDuration('slash'), animationSpeedFactors[storedAnimationSpeed()])
    const avatar = screen.current?.querySelector('[data-round-table-seat="' + target + '"] .round-table-seat-portrait')
    const rect = avatar?.getBoundingClientRect()
    const { innerWidth: width, innerHeight: height } = window
    const anchored = !!rect && rect.width > 0 && rect.top >= 0 && rect.left >= 0 && rect.bottom <= height && rect.right <= width
    const size = Math.min(120, width * .26, height * .32)
    const to = anchored ? rect : new DOMRect((width - size) / 2, (height - size) / 2, size, size)
    setAssassination({ seat: target, eventId: state.revision, duration, to, anchored })
  }, [screen, state.marked, state.revision])
  useEffect(() => {
    if (!assassination) return
    const { duration } = assassination
    const style = currentGraphicsQuality() === 'smooth' ? 'burst' : 'slash'
    const timers = defeatSounds(style, duration).map(sound => window.setTimeout(
      () => playBattleSound(sound.tone, 0, sound.sustainedSeconds), sound.position,
    ))
    timers.push(window.setTimeout(() => setAssassination(undefined), duration))
    return () => timers.forEach(timer => window.clearTimeout(timer))
  }, [assassination])
  const soundView = useRef<{ phase: RoundTableView['phase']; revision: number; expeditions: number; ballots: number }>(undefined)
  useEffect(() => {
    const previous = soundView.current
    soundView.current = { phase: state.phase, revision: state.revision, expeditions: state.expeditions.length, ballots: state.ballots.length }
    if (!previous || previous.phase === 'finished' || previous.revision === state.revision) return
    if (state.expeditions.length > previous.expeditions) return
    if (state.result) playRoundTableSound('match')
    else if (state.ballots.length > previous.ballots) {
      playRoundTableSound(state.stage === 'expedition' ? 'approved' : 'rejected')
    }
  }, [state])
  const picked = selection?.revision === state.revision ? selection.crew : []
  const ownTurn = state.actor === state.seat
  const picking = ownTurn && state.stage === 'nominate'
  const privatePicking = ownTurn && (state.stage === 'mark' || state.stage === 'inspect')
  const role = state.role && roundTableRoles[state.role]
  const name = (seat: number) => members[seat]?.name || t('{seat} 号座', { seat: seat + 1 })
  const changePick = (seat: number) => {
    const crew = picked.includes(seat) ? picked.filter(member => member !== seat) : privatePicking ? [seat] : [...picked, seat]
    if (crew.length <= state.crewSize) {
      playRoundTableSound('select')
      setSelection({ revision: state.revision, crew })
    }
  }
  const submit = (action: RoundTableAction) => {
    playRoundTableSound('seal')
    act(action)
  }
  const seconds = Math.max(0, Math.ceil((state.deadline - now) / 1000))
  const finished = state.phase === 'finished'
  const opening = !finished && !!role && !!state.side && state.round === 0 && state.stage === 'nominate' && state.attempt === 1
  const [dealing, setDealing] = useState(opening)
  const previousFinished = useRef(finished)
  useLayoutEffect(() => {
    if (previousFinished.current && opening) setDealing(true)
    previousFinished.current = finished
  }, [opening, finished])
  const urgent = timed && ownTurn && seconds <= 15
  const showDeal = dealing && !!role && !!state.side && !finished && state.round === 0 && !urgent
  useLayoutEffect(() => {
    if (!showDeal) setDealing(false)
    if (urgent && reveal) closeReveal()
  }, [showDeal, urgent, reveal, closeReveal])
  const stageIndex = stageOrder.findIndex(stage => stage === state.stage)
  const actor = state.actor === undefined ? undefined : name(state.actor)
  const nomination = t('领队 {player} · 第 {attempt} 次提名', { player: name(state.captain), attempt: state.attempt })
  const status = state.result ? t('{side}获胜', { side: t(sideNames[state.result.winner]) })
    : ownTurn ? t('轮到你') : actor ? t('等待 {player} 行动', { player: actor }) : t(stages[state.stage].label)
  const instructions = {
    nominate: t('请从席位中选出 {count} 名远征队员。', { count: state.crewSize }),
    vote: t('决定是否让选中的队伍出发。至少 {count} 票赞成才通过。', { count: state.votesNeeded }),
    expedition: t('秘密选择本场远征指令。'),
    mark: t('选择一席封锁，或跳过。被封锁者仍可提名和投票。'),
    inspect: t('查验一席的阵营，并把湖中仙女传给对方。'),
    allegiance: t('秘密选择留在王庭，或倒向暗盟。'),
  }

  return <section ref={screen} tabIndex={-1} className="four-symbol-screen round-table-screen" aria-label={t('阿瓦隆：圆桌密议')}>
    <TableScenery game="court" />
    <div className="round-table-board" inert={!!reveal}>
      <header className="round-table-header">
        <div className="round-table-brand"><BattleIcon name="cipherSeal" /><h1>{t('阿瓦隆：圆桌密议')}</h1></div>
        {controls}
      </header>
      {alert}
      {showDeal ? <IdentityDeal state={state} remaining={timed && ownTurn ? seconds : undefined}
        enter={() => setDealing(false)} /> : <div className="round-table-grid">
        <section className="round-table-score round-table-panel" aria-label={t('远征比分')}>
          <div className="round-table-side-score" data-side="crown">
            <BattleIcon name={sideIcons.crown} /><span>{t(sideNames.crown)}</span><strong>{state.score.crown}</strong>
          </div>
          <ol className="round-table-expeditions" aria-label={t('远征')}>
            {expeditions.map(round => {
              const result = state.expeditions[round]
              const current = !finished && state.round === round
              return <li key={round} aria-current={current ? 'step' : undefined} data-side={result?.side}>
                <span className="rt-waypoint" aria-hidden="true">{result ? <BattleIcon name={sideIcons[result.side]} /> : round + 1}</span>
                <strong>{t('第 {round} 场', { round: round + 1 })}</strong>
                <small>{result ? t('{side}获胜', { side: t(sideNames[result.side]) }) : t(current ? '进行中' : '未进行')}</small>
              </li>
            })}
          </ol>
          <div className="round-table-side-score" data-side="shadow">
            <BattleIcon name={sideIcons.shadow} /><span>{t(sideNames.shadow)}</span><strong>{state.score.shadow}</strong>
          </div>
        </section>
        <aside className="round-table-private round-table-panel">
          {role && state.side ? <div className="round-table-identity" data-side={state.side}>
            <div className="round-table-portrait">
              <UnitArt unitId={role.art} surface="detail" fallback={<BattleIcon name={sideIcons[state.side]} />} />
            </div>
            <div className="round-table-role">
              <small>{t('你的身份')}</small>
              <h2>{t(role.name)}</h2>
              <span className="round-table-faction">{t(sideNames[state.side])}</span>
              <p className="round-table-clue">{t(role.ability)}</p>
              {state.contacts && state.contacts.length > 0 && <p className="round-table-clue">
                <strong>{t(state.role === 'percival' ? '先知候选' : state.role === 'merlin' ? '已知暗盟' : '已知同伴')}</strong>
                {' · '}{state.contacts.map(name).join(' / ')}
              </p>}
              {state.markHit !== undefined && <p className="round-table-clue">{t(state.markHit ? '封锁命中梅林。' : '封锁未命中梅林。')}</p>}
              {state.holdsLake && <p className="round-table-clue"><strong>{t('你持有湖中仙女')}</strong></p>}
              {state.inspections?.map(({ target, side }) => <p key={target} className="round-table-clue">
                {t('查验发现 {player} 当时属于{side}。', { player: name(target), side: t(sideNames[side]) })}
              </p>)}
            </div>
          </div> : <h2 className="round-table-watching"><BattleIcon name="eye" />{t('观战中')}</h2>}
          <details className="round-table-rules">
            <summary>{t('规则')}</summary>
            <p>{t('最多 {total} 场远征，先赢 {wins} 场的一方获胜。出发需要过半票数，两次提名被否决则暗盟拿下本场。', {
              total: roundTableExpeditionCount, wins: roundTableWinsNeeded,
            })}</p>
            <p>{t('王庭队员只能推进，暗盟队员可以选择推进或破坏。全员推进时，本场获得 1 点进度，王庭获胜。只要有一人选择破坏，本场进度为 0，暗盟获胜。')}</p>
            <p>{state.roster.map(role => t(roundTableRoles[role].name)).join(' · ')}</p>
            {state.lake && <p>{t('第二、第四场结算后，持有人可以私下查验并传递湖中仙女。')}</p>}
          </details>
        </aside>
        <main className="round-table-match round-table-panel">
          <PhaseRibbon state={state} paused={pendingReveal || !!reveal || !!assassination} />
          {!finished && stageIndex >= 0 && <ol className="round-table-stages">
            {stageOrder.map((stage, index) => <li key={stage} aria-current={stage === state.stage ? 'step' : undefined}
              data-complete={index < stageIndex || undefined}>
              <BattleIcon name={stages[stage].icon} /><span>{t(stages[stage].label)}</span>
            </li>)}
          </ol>}
          <div className="round-table-turn" data-own-turn={ownTurn || undefined} data-side={state.result?.winner}>
            <div>
              <h2 role="status">{status}</h2>
              {!finished && <>
                {stageIndex >= 0 && <p>{nomination}</p>}
                {ownTurn && <p>{instructions[state.stage]}</p>}
              </>}
            </div>
            {!finished && timed && <time dateTime={'PT' + seconds + 'S'}>{t('{seconds} 秒', { seconds })}</time>}
          </div>
          <ol className="round-table-seats" data-large={members.length > 5 || undefined}>
            {members.map((member, seat) => {
              const revealed = state.result && roundTableRoles[state.result.roles[seat]]
              const revealedSide = state.result?.sides[seat]
              const inCrew = picking ? picked.includes(seat) : state.crew.includes(seat)
              const marked = state.marked === seat
              const label = <>
                <span className="round-table-seat-number">{seat + 1}</span>
                <span className="round-table-seat-portrait">
                  {member?.skin ? <PlayerSkinAvatar skin={member.skin} /> : <BattleIcon name="playerObject" />}
                </span>
                <strong title={name(seat)}>{name(seat)}</strong>
                <span className="round-table-seat-meta">
                  {revealed && revealedSide ? <small>{t(revealed.name)} · {t(sideNames[revealedSide])}</small> : <>
                    {inCrew && <small className="round-table-crew-tag">{t('远征队员')}</small>}
                    {marked && <small className="round-table-marked-tag">{t('本场封锁')}</small>}
                    {!finished && state.actor === seat && <small className="round-table-acting-tag">{t('行动中')}</small>}
                  </>}
                </span>
              </>
              return <li key={seat} data-round-table-seat={seat} data-side={revealedSide}
                data-assassination-playback={assassination?.seat === seat && assassination.anchored && assassination.duration > 0 || undefined}
                data-acting={state.actor === seat || undefined} data-crew={inCrew || undefined}>
                {picking || privatePicking ? <button type="button" aria-pressed={privatePicking ? picked.includes(seat) : inCrew}
                  disabled={busy || (privatePicking ? !state.privateTargets?.includes(seat) : marked || !inCrew && picked.length >= state.crewSize)}
                  onClick={() => changePick(seat)}>{label}</button> : <div>{label}</div>}
              </li>
            })}
          </ol>
          {picking && <div className="round-table-actions">
            <button className="round-table-action" data-intent="primary" type="button" disabled={busy || picked.length !== state.crewSize}
              onClick={() => submit({ kind: 'round-table', move: 'nominate', crew: picked })}>
              <strong>{t('确认提名')} · {picked.length}/{state.crewSize}</strong>
            </button>
          </div>}
          {ownTurn && state.stage === 'vote' && <div className="round-table-actions">
            {[true, false].map(approve => <button key={String(approve)} className="round-table-action" data-intent={approve ? 'positive' : 'negative'}
              type="button" disabled={busy} onClick={() => submit({ kind: 'round-table', move: 'vote', approve })}>
              <strong>{t(approve ? '赞成' : '反对')}</strong>
            </button>)}
          </div>}
          {ownTurn && state.stage === 'expedition' && <div className="round-table-actions">
            {orders.filter(({ order }) => order !== 'sabotage' || state.side === 'shadow').map(({ order, name, explanation }) =>
              <button key={order} className="round-table-action" data-intent={order === 'advance' ? 'positive' : 'negative'} type="button" disabled={busy}
                onClick={() => submit({ kind: 'round-table', move: 'expedition', order })}>
                <strong>{t(name)}</strong><small>{t(explanation)}</small>
              </button>)}
          </div>}
          {privatePicking && <div className="round-table-actions">
            <button type="button" className="round-table-action" disabled={busy || picked.length !== 1}
              onClick={() => submit(state.stage === 'mark' ? { kind: 'round-table', move: 'mark', target: picked[0] }
                : { kind: 'round-table', move: 'inspect', target: picked[0] })}>
              <strong>{t(state.stage === 'mark' ? '确认封锁' : '确认查验')}</strong>
            </button>
            {state.stage === 'mark' && <button type="button" className="round-table-action" disabled={busy}
              onClick={() => submit({ kind: 'round-table', move: 'mark', target: null })}><strong>{t('跳过')}</strong></button>}
          </div>}
          {ownTurn && state.stage === 'allegiance' && <div className="round-table-actions">
            {[false, true].map(betray => <button key={String(betray)} className="round-table-action"
              data-intent={betray ? 'negative' : 'positive'} type="button" disabled={busy}
              onClick={() => submit({ kind: 'round-table', move: 'allegiance', betray })}>
              <strong>{t(betray ? '倒向暗盟' : '留在王庭')}</strong>
            </button>)}
          </div>}
          {finished && host && <div className="round-table-actions">
            <button className="round-table-action" data-intent="primary" type="button" disabled={busy} onClick={() => {
              playRoundTableSound('seal')
              start()
            }}><strong>{t('再来一局')}</strong></button>
            {configure && <button className="round-table-action" type="button" disabled={busy} onClick={configure}>
              <strong>{t('调整开局配置')}</strong>
            </button>}
          </div>}
        </main>
        {(state.expeditions.length > 0 || state.ballots.length > 0) && <section className="round-table-history round-table-panel">
          <h2><BattleIcon name="eventLog" />{t('远征记录')}</h2>
          {state.expeditions.length > 0 && <ul className="round-table-records">
            {state.expeditions.map(result => <li key={result.round} data-side={result.side}>
              <strong>{t('第 {round} 场远征', { round: result.round + 1 })} · {t(sideNames[result.side])}</strong>
              <ExpeditionTally result={result} />
              <p>{result.postponed ? t('两次提名均被否决') : t('{players} · 进度 {progress}', {
                players: result.crew.map(name).join(' / '), progress: result.progress,
              })}</p>
            </li>)}
          </ul>}
          {state.ballots.length > 0 && <details className="round-table-ballots">
            <summary>{t('投票记录')} · {state.ballots.length}</summary>
            <ol className="round-table-records">{state.ballots.map((ballot, index) => <li key={index}>
              <strong>{t('第 {round} 场远征', { round: ballot.round + 1 })} · {name(ballot.captain)}</strong>
              <p>{t('远征队员')} · {ballot.crew.map(name).join(' / ')}</p>
              <div className="round-table-votes">{ballot.votes.map((approved, seat) => <span key={seat} data-approved={approved}>
                {name(seat)} · {t(approved ? '赞成' : '反对')}
              </span>)}</div>
            </li>)}</ol>
          </details>}
        </section>}
      </div>}
    </div>
    {reveal && <ExpeditionReveal key={reveal.result.round} reveal={reveal} history={state.expeditions} close={closeReveal} />}
    {assassination && assassination.duration > 0 && <div className="battle-effects" aria-hidden="true">
      <DefeatVisual duration={assassination.duration} item={{ to: assassination.to, cue: {
        eventId: assassination.eventId, defeatStyle: 'slash',
      } }} skin={members[assassination.seat]?.skin || ''}
        portrait={members[assassination.seat]?.skin ? undefined : <span className="round-table-defeat-placeholder">
          <BattleIcon name="playerObject" />
        </span>} />
    </div>}
  </section>
}
