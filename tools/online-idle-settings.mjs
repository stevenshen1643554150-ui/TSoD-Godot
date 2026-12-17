import { readReleaseState } from './online-release-state.mjs'

export const defaultIdleSettings = { timeoutSeconds: 120, warningSeconds: 15 }

export function validateIdleSettings(input) {
  const { timeoutSeconds, warningSeconds } = input ?? {}
  if (!Number.isSafeInteger(timeoutSeconds) || timeoutSeconds < 1 || !Number.isSafeInteger(timeoutSeconds * 1000))
    return { error: '闲置退登时长必须是正整数秒。' }
  if (!Number.isSafeInteger(warningSeconds) || warningSeconds < 0)
    return { error: '倒计时提醒时长必须是非负整数秒。' }
  if (warningSeconds > timeoutSeconds)
    return { error: '倒计时提醒不能大于闲置退登时长。' }
  return { settings: { timeoutSeconds, warningSeconds } }
}

export function readIdleSettings() {
  return validateIdleSettings(readReleaseState('server-idle')).settings ?? defaultIdleSettings
}
