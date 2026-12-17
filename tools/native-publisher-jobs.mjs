import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, releasesRoot, writeReleaseState } from './online-release-state.mjs'

export function nativePublisherJobStore(name, directory = releasesRoot) {
  const lock = join(directory, name + '.lock')
  const stateName = name + '-job'
  function alive(pid) {
    if (!Number.isSafeInteger(pid) || pid <= 0) return false
    try { process.kill(pid, 0); return true }
    catch (error) { return error.code !== 'ESRCH' }
  }
  function read() {
    const stored = readJson(join(directory, stateName + '.json'))
    if (!stored) return
    const { owner, job } = stored
    return job.phase === 'building' && !alive(owner.pid)
      ? { ...job, phase: 'error', error: '上次制作已停止，可以重新开始。' } : job
  }
  return {
    read,
    begin(job) {
      mkdirSync(directory, { recursive: true })
      const owner = { pid: process.pid, id: randomUUID() }
      const claim = () => writeFileSync(lock, JSON.stringify(owner), { flag: 'wx' })
      try { claim() }
      catch (error) {
        if (error.code !== 'EEXIST') throw error
        // The previous owner must be gone before its abandoned lock can be removed.
        const previous = readJson(lock)
        if (!previous || alive(previous.pid)) throw Error('已有原生客户端发行任务正在进行。')
        if (readJson(lock)?.id !== previous.id) throw Error('已有原生客户端发行任务正在进行。')
        rmSync(lock, { force: true })
        claim()
      }
      function save(next) { writeReleaseState(stateName, { owner, job: next }, directory) }
      function release() { if (readJson(lock)?.id === owner.id) rmSync(lock, { force: true }) }
      try { save(job) }
      catch (error) { release(); throw error }
      return next => {
        try { save(next) }
        finally { if (next.phase !== 'building') release() }
      }
    },
  }
}
