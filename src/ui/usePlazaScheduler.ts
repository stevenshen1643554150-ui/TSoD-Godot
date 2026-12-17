import { useEffect, useState } from 'react'
import { battleCatalog } from '../data/collection'
import { advancePlazaTable, emptyPlaza, plazaSeating, plazaTables, rotatePlazaTable, type PlazaRosterDeck, type PlazaTableId } from '../data/plaza'
import type { Economy } from '../data/economy'
import { createPresentationRecorder, type PresentationStep } from './presentation/records'
import { retainFinishMoments } from './presentation/finishPhoto'
import type { UpdateEconomy } from './useEconomy'

export function usePlazaScheduler(economy: Economy, updateEconomy: UpdateEconomy, roster: readonly PlazaRosterDeck[], watched?: PlazaTableId) {
  type TableFrame = { number: PlazaTableId; matchId: string; steps: PresentationStep[] }
  const [frame, setFrame] = useState<TableFrame & { finishMoments: PresentationStep[] }>()
  const [error, setError] = useState('')
  const nextActionAt = plazaTables.reduce((soonest, number) => {
    const table = economy.plaza?.tables[number]
    return table && !table.result ? Math.min(soonest, table.nextActionAt) : soonest
  }, Infinity)

  useEffect(() => {
    if (!Number.isFinite(nextActionAt) || error) return
    const timer = window.setTimeout(async () => {
      try {
        const shown = await updateEconomy(current => {
          const now = Date.now()
          let frame: TableFrame | undefined
          let next = current
          for (const number of plazaTables) {
            const table = next.plaza?.tables[number]
            if (!table || table.result || now < table.nextActionAt) continue
            const recorder = number === watched ? createPresentationRecorder(table.game, battleCatalog) : undefined
            const previousPlaza = next.plaza ?? emptyPlaza
            const advanced = advancePlazaTable(next, number, now, battleCatalog, recorder?.observe)
            next = advanced
            if (advanced.plaza?.tables[number]?.result) {
              const seatingOrder = rotatePlazaTable(plazaSeating(roster, previousPlaza), number)
              next = { ...advanced, plaza: { ...advanced.plaza, seatingOrder } }
            }
            if (recorder?.steps.length) frame = { number, matchId: table.id, steps: recorder.steps }
          }
          return { next, result: frame }
        })
        if (shown) setFrame(previous => ({
          ...shown,
          finishMoments: retainFinishMoments(previous?.matchId === shown.matchId ? previous.finishMoments : [], shown.steps),
        }))
      } catch (failure) { setError(failure instanceof Error ? failure.message : '广场进度保存失败。') }
    }, Math.max(0, nextActionAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [economy.plaza, nextActionAt, updateEconomy, roster, watched, error])
  const current = watched && frame?.number === watched && economy.plaza?.tables[watched]?.id === frame.matchId ? frame : undefined
  return { steps: current?.steps, finishMoments: current?.finishMoments, error, resume: () => setError('') }
}
