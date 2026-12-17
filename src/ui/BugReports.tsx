import { t } from './language'
import { useEffect, useState } from 'react'
import { faultReplay, type EventChainReport, type EventChainReportSummary } from '../data/bugReports'
import type { MatchReplay } from '../data/matchReplay'
import { queueModeName } from '../data/onlineProtocol'
import { useGameConfirm } from './GameConfirm'
import { requestOnlinePublisher } from './OnlinePublisher'

type ReportList = { reports: EventChainReportSummary[] }
const modeNames = { ...queueModeName, plaza: '广场', ai: '人机', challenge: '挑战', tutorial: '教学' }

export function BugReports({ open }: { open: (replay: MatchReplay) => void }) {
  const { confirm } = useGameConfirm()
  const [reports, setReports] = useState<EventChainReportSummary[]>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function refresh() {
      try {
        const { reports } = await requestOnlinePublisher<ReportList>({ command: 'bug-report-list' })
        if (active) setReports(reports)
      } catch (failure) {
        if (active) setError(String(failure))
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 8000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  async function review(id: string, action: 'play' | 'download' | 'fixed') {
    setPending(true)
    setError('')
    try {
      if (action === 'fixed') {
        if (await confirm({ title: t('将此故障标记为已修复？'), description: t('服务器上的这份故障报告和回放将被删除。'),
          confirmLabel: t('已修复并删除') })) {
          const result = await requestOnlinePublisher<ReportList>({ command: 'bug-report-fixed', id })
          setReports(result.reports)
        }
        return
      }
      const report = await requestOnlinePublisher<EventChainReport>({ command: 'bug-report-read', id })
      if (action === 'play') {
        open(faultReplay(report))
        return
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(report)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'event-chain-' + id + '.tsod-bug.json'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (failure) { setError(String(failure)) }
    finally { setPending(false) }
  }

  return <section className="lobby-panel">
    <h2>{t("事件链故障报告")}</h2>
    <p role="status">{reports === undefined ? t("正在读取服务器故障报告…") : reports.length ? t('{count} 份故障报告待处理', { count: reports.length }) : t("暂无待处理报告")}</p>
    {error && <p className="profile-error" role="alert">{error}</p>}
    {reports?.map(report => <div key={report.id}>
      <p><strong>{report.names.p1} {t("对阵")} {report.names.p2}</strong>{' · '}{new Date(report.time).toLocaleString()}
        {' · '}{t(modeNames[report.mode])} · {t('第 {round} 轮 · {steps}/{limit} 步', { round: Math.ceil(report.turn / 2), steps: report.steps, limit: report.limit })}</p>
      <button className="lobby-button" disabled={pending} onClick={() => void review(report.id, 'play')}>{t("查看故障回放")}</button>{' '}
      <button className="lobby-button quiet" disabled={pending} onClick={() => void review(report.id, 'download')}>{t("下载报告")}</button>{' '}
      <button className="lobby-button quiet" disabled={pending} onClick={() => void review(report.id, 'fixed')}>{t("已修复")}</button>
    </div>)}
  </section>
}
