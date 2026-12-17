export type OnlineDeckTools = { evaluate: boolean; recommend: boolean }

export const onlineDeckToolsKey = 'dimension-summon.dev-online-deck-tools.v1'
export const defaultOnlineDeckTools: OnlineDeckTools = { evaluate: false, recommend: false }

export function readOnlineDeckTools(): OnlineDeckTools | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(onlineDeckToolsKey) ?? 'null')
    if (typeof value?.evaluate === 'boolean' && typeof value.recommend === 'boolean') return value
  } catch { /* Use the published configuration if local preferences cannot be read. */ }
}
