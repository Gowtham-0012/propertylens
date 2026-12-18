const locator = 'https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer/'
const elevation = 'https://elevation-api.arcgis.com/arcgis/rest/services/elevation-service/v1/elevation/at-point'

export const key = import.meta.env?.VITE_ARCGIS_API_KEY?.trim()
export const defaultProvider = ['google','manual'].includes(import.meta.env?.VITE_MAP_PROVIDER)
  ? import.meta.env.VITE_MAP_PROVIDER : 'arcgis'

export function service(token, send = fetch) {
  let recent = []
  async function request(url, params, signal) {
    if (!token) throw Error('ArcGIS key missing. Enter the address manually.')
    recent = recent.filter(time => Date.now() - time < 60000)
    if (recent.length >= 30) throw Error('Search limit reached. Wait a minute.')
    recent.push(Date.now())
    let response, data
    try {
      response = await send(url + '?' + new URLSearchParams({ f:'json', ...params }), {
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
        cache:'no-store', credentials:'omit', headers:{ Authorization:'Bearer ' + token }
      })
      data = await response.json().catch(() => null)
    } catch { throw Error('ArcGIS is unreachable. Retry or enter the address manually.') }
    const code = Number(data?.error?.code || response.status)
    if (code === 429 || /quota|credit|rate limit/i.test(data?.error?.message || ''))
      throw Error('ArcGIS usage limit reached. Try later or enter the address manually.')
    if ([401,403,498,499].includes(code))
      throw Error('ArcGIS access denied. Check the key, privileges and allowed website.')
    if (!response.ok || !data || data.error) throw Error('ArcGIS service unavailable. Retry or enter the address manually.')
    return data
  }
  return {
    async suggest(text, signal) {
      const data = await request(locator+'suggest', {text,maxSuggestions:5}, signal)
      return (data.suggestions || []).filter(s => !s.isCollection && s.text).slice(0,5)
    },
    async find(SingleLine, magicKey='') {
      const data = await request(locator+'findAddressCandidates',
        {SingleLine,magicKey,maxLocations:1,outSR:4326,forStorage:false})
      const c = data.candidates?.[0]
      const {x,y} = c?.location || {}
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>180 || Math.abs(y)>90)
        throw Error('No match. Add the city and country or enter the address manually.')
      return {longitude:x,latitude:y,formatted_address:c.address,original:[y,x]}
    },
    async reverse({longitude,latitude}) {
      const data = await request(locator+'reverseGeocode',{location:[longitude,latitude],forStorage:false})
      return data.address?.LongLabel || data.address?.Match_addr || 'No nearby address found'
    },
    async elevation({longitude:lon,latitude:lat}) {
      const data = await request(elevation,{lon,lat})
      const z = data.result?.point?.z
      if (!Number.isFinite(z)) throw Error('No elevation available.')
      return z
    }
  }
}
export const arc = service(key)
