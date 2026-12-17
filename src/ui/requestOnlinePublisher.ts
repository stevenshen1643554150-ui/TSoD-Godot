export async function requestOnlinePublisher<T>(body: object, { timeoutMs = 5000, keepalive }: {
  timeoutMs?: number; keepalive?: boolean
} = {}): Promise<T> {
  const response = await fetch('/__local-publish-online', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs), keepalive,
  })
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('请用 start.bat 启动本地开发版。')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? '发布请求失败。')
  return data
}
