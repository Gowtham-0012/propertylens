import { importLibrary, setOptions } from '@googlemaps/js-api-loader'

const browserApiKey = import.meta.env.VITE_GOOGLE_MAPS_BROWSER_API_KEY?.trim()
let configured = false

export class MapsClientError extends Error {
  constructor(message) {
    super(message)
    this.name = 'MapsClientError'
  }
}

export async function loadMapsLibrary(libraryName) {
  if (!browserApiKey) {
    throw new MapsClientError(
      'Address suggestions and the interactive map need VITE_GOOGLE_MAPS_BROWSER_API_KEY in the root .env file.',
    )
  }

  if (!configured) {
    setOptions({ key: browserApiKey, v: 'weekly' })
    configured = true
  }

  try {
    return await importLibrary(libraryName)
  } catch {
    throw new MapsClientError(
      'Google Maps could not load. Check the browser key, website restrictions, enabled APIs, and billing configuration.',
    )
  }
}

export async function requestMapsApi(path, body) {
  let response
  try {
    response = await fetch(`/api/maps/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    })
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new MapsClientError('The location request timed out. Please try again.')
    }
    throw new MapsClientError('The PropertyLens location service could not be reached.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new MapsClientError('The PropertyLens location service returned an unreadable response.')
  }
  if (!response.ok) {
    throw new MapsClientError(result.detail || 'The location request failed. Please try again.')
  }
  return result
}

export async function requestStaticMapReference(latitude, longitude) {
  const query = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude) })
  const response = await fetch(`/api/maps/static-map/reference?${query}`, {
    signal: AbortSignal.timeout(10000),
  })
  const result = await response.json()
  if (!response.ok) {
    throw new MapsClientError(result.detail || 'The static map reference could not be created.')
  }
  return result
}
