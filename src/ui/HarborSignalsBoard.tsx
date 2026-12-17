import { TableScenery } from './themes/TableScenery'
import type { ReactNode, RefObject } from 'react'
import { harborRounds, harborTarget, type HarborAction, type HarborView } from '../data/harborSignals'
import { PlayerSkinAvatar } from './PlayerSkin'
import { t } from './language'
import './harbor-signals.css'

export function HarborSignalsBoard({ screen, state, members, controls, alert, busy, host, timed, now, act, start }: {
  screen: RefObject<HTMLElement | null>; state: HarborView; members: readonly (null | { name: string; skin: string })[]
  controls: ReactNode; alert: ReactNode; busy: boolean; host: boolean; timed: boolean; now: number
  act: (action: HarborAction) => void; start: () => void
}) {
  const { actor, seat, stage, role, result } = state
  const canAct = actor === seat && !busy
  const name = (id: number) => members[id]?.name ?? t('{seat} 号座', { seat: id + 1 })
  const actionText = stage === 'nominate' ? '选择一名同伴' : stage === 'operate' ? '秘密下达指令' : '秘密指认潜伏者'
  return <section ref={screen} tabIndex={-1} className="four-symbol-screen harbor-screen" aria-label={t('雾港密令')}>
    <TableScenery game="harbor" />
    <div className="harbor-board">
      <header className="harbor-heading"><h1>{t('雾港密令')}</h1>{controls}</header>
      <ul className="harbor-seats">
        {members.map((member, id) => <li key={id} data-harbor-acting={actor === id || undefined}>
          {member?.skin && <PlayerSkinAvatar skin={member.skin} />}
          <strong>{name(id)}</strong>{id === seat && <small>{t(role === 'infiltrator' ? '潜伏者' : '守灯人')}</small>}
          {result?.infiltrator === id && id !== seat && <small>{t('潜伏者')}</small>}
        </li>)}
      </ul>
      <section className="harbor-panel">
        <div className="harbor-heading">
          <strong>{t('信标能量 {charge}/{target}', { charge: state.charge, target: harborTarget })}</strong>
          <span>{t('第 {round}/{total} 轮', { round: state.round + 1, total: harborRounds })}</span>
          {timed && actor !== undefined && <span>{t('{seconds} 秒', { seconds: Math.max(0, Math.ceil((state.deadline - now) / 1000)) })}</span>}
        </div>
        <progress value={Math.min(harborTarget, state.charge)} max={harborTarget} aria-label={t('信标能量')} />
        {result ? <p role="status">{t(result.winner === 'wardens' ? '守灯人获胜' : '潜伏者获胜')} · {t('潜伏者是 {player}', { player: name(result.infiltrator) })}</p>
          : <p role="status">{t('{player}正在', { player: name(actor!) })}{t(actionText)}</p>}
        <div className="online-actions">
          {canAct && (stage === 'nominate' || stage === 'accuse') && members.map((_, id) => id !== seat &&
            <button type="button" className="lobby-button" key={id}
              onClick={() => act({ kind: 'harbor', move: stage === 'nominate' ? 'partner' : 'accuse', seat: id })}>{name(id)}</button>)}
          {canAct && stage === 'operate' && <>{(['repair', 'watch', ...(role === 'infiltrator' ? ['sabotage'] as const : [])] as const)
            .map(order => <button type="button" className="lobby-button" key={order} onClick={() => act({ kind: 'harbor', move: 'operate', order })}>
              {t({ repair: '充能', watch: '戒备', sabotage: '破坏' }[order])}</button>)}</>}
          {result && host && <button type="button" className="lobby-button accent" disabled={busy} onClick={start}>{t('再来一局')}</button>}
        </div>
      </section>
      <section className="harbor-panel">
        <h2>{t('巡夜记录')}</h2>
        {state.crew && <p>{t('本轮值守')} · {state.crew.map(name).join(' / ')}</p>}
        <ol>{state.reports.map((report, index) => <li key={index}>
          <span>{report.crew.map(name).join(' / ')}</span>
          <strong>{report.charge >= 0 ? '+' : ''}{report.charge}</strong>
          <small>{t(report.blocked ? '破坏被阻止' : report.sabotage ? '发生破坏' : '无破坏')}</small>
        </li>)}</ol>
        {result && <p>{t('最终指认')} · {result.accusations.map(vote => name(vote.seat) + ' → ' + name(vote.target)).join(' · ')}</p>}
        <details><summary>{t('规则')}</summary>
          <p>{t('每轮两人值守，分别秘密选择充能或戒备。充能增加 1 点能量，潜伏者可改为扣除 1 点。戒备挡下破坏时，信标增加 1 点能量。')}</p>
          <p>{t('四轮结束后，能量达到 5 点，或至少三人指认同一名潜伏者，守灯人获胜。')}</p>
        </details>
      </section>
      {alert}
    </div>
  </section>
}
