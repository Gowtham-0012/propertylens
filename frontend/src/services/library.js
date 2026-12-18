export async function api(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    cache: 'no-store', keepalive: method === 'PATCH', signal: AbortSignal.timeout(20000),
  })
  if (response.status === 204) return
  const result = await response.json()
  if (!response.ok) {
    const error = new Error(typeof result.detail === 'string' ? result.detail :
      'Check the supplied values and try again.')
    error.status = response.status
    if (error.status === 401 && !path.startsWith('auth/')) window.dispatchEvent(new Event('session-ended'))
    throw error
  }
  return result
}
