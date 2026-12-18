export const SERVER_STARTUP_TIMEOUT_MS = 90_000

export async function checkServerHealth(baseUrl: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const url = new URL('/health', baseUrl)
    if (url.protocol === 'ws:') url.protocol = 'http:'
    if (url.protocol === 'wss:') url.protocol = 'https:'
    const response = await fetcher(url.toString(), { cache: 'no-store', credentials: 'omit', signal })
    if (!response.ok) return false
    const body: unknown = await response.json()
    return !!body && typeof body === 'object' && 'status' in body && body.status === 'ok'
  } catch {
    return false
  }
}

// Only retry the read-only readiness probe. A room creation must be sent once.
export async function waitForServer(baseUrl: string, signal: AbortSignal, onWaiting: () => void, fetcher: typeof fetch = fetch): Promise<boolean> {
  const deadline = Date.now() + SERVER_STARTUP_TIMEOUT_MS
  while (!signal.aborted && Date.now() < deadline) {
    const attempt = new AbortController()
    const timer = setTimeout(() => attempt.abort(), Math.min(15_000, deadline - Date.now()))
    const online = await checkServerHealth(baseUrl, AbortSignal.any([signal, attempt.signal]), fetcher)
    clearTimeout(timer)
    if (signal.aborted) return false
    if (online) return true
    if (Date.now() >= deadline) break
    onWaiting()
    await new Promise<void>((resolve) => setTimeout(resolve, Math.min(3_000, deadline - Date.now())))
  }
  return false
}
