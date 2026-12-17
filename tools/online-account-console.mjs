import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { readJson, readReleaseState, releasesRoot } from './online-release-state.mjs'
import { hashAccountPassword } from './online-accounts.mjs'
import { accountDirectoryActions } from './online-account-retirement.mjs'

const directory = path.join(releasesRoot, 'account-console')
const commandLifetime = 8000
const targetFile = (id, suffix) => path.join(directory, id + '.' + suffix)

function validateUsername(username) {
  if (typeof username !== 'string' || !/^[a-z0-9_]{3,24}$/.test(username)) throw new Error('请输入有效的联机注册账号。')
}

function validateLine(line) {
  if (typeof line !== 'string' || !line.trim() || line.length > 512) throw new Error('请输入有效的账户命令。')
}

function writeJson(file, data) {
  const temp = file + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 })
    renameSync(temp, file)
  } finally { rmSync(temp, { force: true }) }
}

export async function sendAccountCommand(username, line) {
  validateUsername(username)
  validateLine(line)
  return sendAccountRequest(username, { line })
}

export async function resetOnlineAccountPassword(username, password) {
  validateUsername(username)
  return sendAccountRequest(username, { credentials: await hashAccountPassword(password) })
}

export async function sendPlayerManagement(action, username, details = {}) {
  const directoryAction = accountDirectoryActions.includes(action)
  if (!directoryAction && !['list', 'kick', 'ban', 'unban', 'announce', 'set-administrator'].includes(action)) {
    throw new Error('玩家管理操作无效。')
  }
  if (requiresUsername(action) || action === 'retirement-preview' && username) validateUsername(username)
  const { reason, seconds, beforeDate, token, query, page, administrator } = details
  return sendAccountRequest(username, { playerManagement: directoryAction
    ? { action, beforeDate, token, query, page } : { action, reason, seconds, administrator } })
}

const requiresUsername = action => !['list', 'announce', ...accountDirectoryActions].includes(action)

async function sendAccountRequest(username, payload) {
  const running = readReleaseState('running')
  if (payload.playerManagement && (!running?.playerManagement || Date.now() - running.time > 7500)) {
    throw new Error('请先启动支持玩家管理的联机服。')
  }
  if (!running?.accountConsole || Date.now() - running.time > 7500) {
    throw new Error('请先启动或发布支持账户控制台的联机版本。')
  }
  if (payload.credentials && !running.accountPasswordReset) throw new Error('请先更新联机服，以启用登录密码重设。')
  if (accountDirectoryActions.includes(payload.playerManagement?.action) && !running.accountRetirement) {
    throw new Error('请先更新联机服，以启用注册账号管理。')
  }
  if (payload.playerManagement?.action === 'set-administrator' && !running.administratorRoles) {
    throw new Error('请先更新联机服，以启用管理员设置。')
  }
  mkdirSync(directory, { recursive: true })
  const id = randomUUID()
  const request = targetFile(id, 'request')
  const response = targetFile(id, 'response')
  const until = Date.now() + commandLifetime
  try {
    writeJson(request, { username, ...payload, until })
    while (Date.now() < until) {
      const result = readJson(response)
      if (result) {
        if (result.error) throw new Error(result.error)
        return result.result
      }
      await setTimeout(100)
    }
    throw new Error(payload.playerManagement ? '未收到联机服的玩家管理结果，请刷新列表后再试。'
      : payload.credentials ? '未收到联机服的重设结果，请确认后再试。'
      : '未收到联机服的结果。请先用 show 核对，再决定是否重试。')
  } finally {
    rmSync(request, { force: true })
    rmSync(response, { force: true })
  }
}

export function processAccountCommands(accounts, administer, managePlayers) {
  let names
  try { names = readdirSync(directory) }
  catch (error) { if (error.code === 'ENOENT') return; throw error }
  for (const name of names) {
    const match = /^([a-f\d-]{36})\.(request|response)$/.exec(name)
    if (!match) continue
    const [_, id, kind] = match
    const file = targetFile(id, kind)
    if (kind === 'response') {
      const lastWrite = statSync(file, { throwIfNoEntry: false })?.mtimeMs
      if (lastWrite && Date.now() - lastWrite > 60000) rmSync(file, { force: true })
      continue
    }
    const request = readJson(file)
    if (!request) continue
    try { rmSync(file) }
    catch (error) { if (error.code === 'ENOENT') continue; throw error }
    if (Date.now() >= request.until) continue
    let result
    try {
      if (request.playerManagement && managePlayers) {
        if (requiresUsername(request.playerManagement.action) || request.playerManagement.action === 'retirement-preview' && request.username) {
          validateUsername(request.username)
        }
        result = managePlayers(request.username, request.playerManagement)
      } else if (request.credentials) {
        validateUsername(request.username)
        accounts.resetPassword(request.username, request.credentials)
        result = '登录密码已重设，旧登录会话已失效。'
      } else {
        validateUsername(request.username)
        validateLine(request.line)
        accounts.update(request.username, data => {
          const change = administer(data, request.line)
          result = change.result
          return change.data
        }, '未找到该联机账号。')
      }
    } catch (error) {
      writeJson(targetFile(id, 'response'), { error: error.message })
      continue
    }
    writeJson(targetFile(id, 'response'), { result })
  }
}
