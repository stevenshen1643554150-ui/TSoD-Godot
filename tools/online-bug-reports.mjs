import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { readJson, releasesRoot } from './online-release-state.mjs'

export const validBugReportId = id => typeof id === 'string' && /^[a-f0-9]{36}$/.test(id)

export function createBugReportStore(root = path.join(releasesRoot, 'bug-reports')) {
  const fileFor = id => {
    if (!validBugReportId(id)) throw new Error('故障报告编号无效。')
    return path.join(root, id + '.json')
  }
  const read = id => readJson(fileFor(id))
  const summaries = new Map()
  return {
    save(report) {
      const file = fileFor(report.id)
      if (statSync(file, { throwIfNoEntry: false })) return
      mkdirSync(root, { recursive: true })
      const temp = path.join(root, randomUUID() + '.tmp')
      try {
        writeFileSync(temp, JSON.stringify(report), { flag: 'wx' })
        renameSync(temp, file)
      } finally { rmSync(temp, { force: true }) }
    },
    read,
    list() {
      let files
      try { files = readdirSync(root, { withFileTypes: true }) }
      catch (error) { if (error.code !== 'ENOENT') throw error; files = [] }
      files = files.filter(file => file.isFile() && file.name.endsWith('.json') && validBugReportId(file.name.slice(0, -5)))
      const present = new Set(files.map(file => file.name.slice(0, -5)))
      for (const id of summaries.keys()) if (!present.has(id)) summaries.delete(id)
      for (const id of present) if (!summaries.has(id)) {
        const report = read(id)
        if (report) {
          const { time, mode, names, turn, steps, limit } = report
          summaries.set(id, { id, time, mode, names, turn, steps, limit })
        }
      }
      return [...summaries.values()].sort((a, b) => b.time - a.time)
    },
    remove(id) {
      rmSync(fileFor(id), { force: true })
      summaries.delete(id)
    },
  }
}
