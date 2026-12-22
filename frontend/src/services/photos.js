const base = '/api/assessments'

export async function request(session, path = '', method = 'GET', details, binary = false) {
  const headers = session?.token ? { Authorization: 'Bearer ' + session.token } : {}
  if (details) headers['Content-Type'] = 'application/json'
  const url = session ? base + '/' + session.id + '/photos' + path : base
  const response = await fetch(url, {
    method, headers, body: JSON.stringify(details), signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(typeof result.detail === 'string' ? result.detail : 'Could not complete the photo request.')
  }
  if (response.status === 204) return
  return binary ? response.blob() : response.json()
}

export function upload(session, file, replace, progress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const data = new FormData()
    data.append('file', file)
    xhr.open('POST', base + '/' + session.id + '/photos' + (replace ? '?replace=' + replace : ''))
    if (session.token) xhr.setRequestHeader('Authorization', 'Bearer ' + session.token)
    xhr.setRequestHeader('X-Photo-Consent', 'yes')
    xhr.responseType = 'json'
    xhr.timeout = 60000
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) progress(Math.round(event.loaded * 100 / event.total))
    }
    xhr.onload = () => xhr.status === 201 ? resolve(xhr.response)
      : reject(new Error(xhr.response?.detail || 'Upload rejected.'))
    xhr.onerror = xhr.ontimeout = () => reject(new Error('Check the server connection and try again.'))
    xhr.send(data)
  })
}
