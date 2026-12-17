import { resetOnlineAccountPassword, sendAccountCommand, sendPlayerManagement } from './online-account-console.mjs'
import { readConsolePassword, setConsolePassword } from './battle-console-access.mjs'

export async function localOnlineAccountRequest(request) {
  if (request.command === 'battle-console-status') return { configured: !!readConsolePassword() }
  if (request.command === 'battle-console-password') {
    setConsolePassword(request.password)
    return { configured: !!readConsolePassword() }
  }
  const username = typeof request.username === 'string' ? request.username.trim().toLowerCase() : ''
  if (request.command === 'player-management') return sendPlayerManagement(request.action, username, request)
  const result = request.command === 'reset-player-password'
    ? await resetOnlineAccountPassword(username, request.password)
    : await sendAccountCommand(username, request.line)
  return { username, result }
}
