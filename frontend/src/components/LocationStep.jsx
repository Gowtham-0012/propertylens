import PropertyDetails from './PropertyDetails'
import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle, Check, LoaderCircle, MapPin, Search, ShieldCheck,
} from 'lucide-react'
import GooglePropertyMap from './GooglePropertyMap'
import StepFooter from './StepFooter'
import { loadMapsLibrary, MapsClientError, requestMapsApi } from '../services/maps'

function findAddressComponent(components, types, key = 'longText') {
  const component = components.find((item) => types.some((type) => item.types?.includes(type)))
  return component?.[key] || ''
}

function locationFromPlace(place) {
  const position = place.location
  const components = place.addressComponents || []
  const latitude = typeof position?.lat === 'function' ? position.lat() : position?.lat
  const longitude = typeof position?.lng === 'function' ? position.lng() : position?.lng
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new MapsClientError('The selected address did not include map coordinates. Choose another suggestion.')
  }
  return {
    formatted_address: place.formattedAddress || '',
    latitude,
    longitude,
    original_latitude: latitude,
    original_longitude: longitude,
    city: findAddressComponent(components, ['locality', 'postal_town', 'sublocality_level_1']),
    state: findAddressComponent(components, ['administrative_area_level_1']),
    postal_code: findAddressComponent(components, ['postal_code']),
    country: findAddressComponent(components, ['country']),
    country_code: findAddressComponent(components, ['country'], 'shortText'),
    place_id: place.id || null,
    partial_match: false,
    source: 'places',
    manually_adjusted: false,
  }
}

function unavailable(value) {
  return value || 'Unavailable'
}

function LocationFact({ label, value }) {
  return <div className="location-fact"><dt>{label}</dt><dd>{value}</dd></div>
}

export default function LocationStep({
  assessment,
  updateAssessment,
  onContinue,
}) {
  useEffect(() => () => {
    addressLookupRequestId.current += 1
    markerAdjustmentRequestId.current += 1
  }, [])

  const [suggestions, setSuggestions] = useState([])
  const [suggestionsLoading, setSuggestionsLoading] = useState(false)
  const [suggestionError, setSuggestionError] = useState('')
  const [locationError, setLocationError] = useState('')
  const [locating, setLocating] = useState(false)
  const [viewMode, setViewMode] = useState('map')
  const [mapReady, setMapReady] = useState(false)
  const [elevation, setElevation] = useState({ loading: false, value: null, error: '' })
  const [streetView, setStreetView] = useState({ loading: false, value: null, error: '' })
  const location = assessment.location
  const coordinateKey = location ? `${location.latitude},${location.longitude}` : ''
  const confirmed = Boolean(assessment.locationConfirmed)
  const sessionToken = useRef(null)
  const locationRequestId = useRef(0)
  const searchRequestId = useRef(0)
  const markerAdjustmentRequestId = useRef(0)
  const addressLookupRequestId = useRef(0)

  useEffect(() => {
    const query = assessment.address.trim()
    if (query.length < 4 || (location && query === location.formatted_address)) {
      setSuggestions([])
      setSuggestionsLoading(false)
      setSuggestionError('')
      return undefined
    }

    let active = true
    const requestId = ++searchRequestId.current
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true)
      setSuggestionError('')
      try {
        const places = await loadMapsLibrary('places')
        if (!sessionToken.current) {
          sessionToken.current = new places.AutocompleteSessionToken()
        }
        const result = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query,
          sessionToken: sessionToken.current,
        })
        if (!active || requestId !== searchRequestId.current) return
        setSuggestions((result.suggestions || []).map((suggestion) => suggestion.placePrediction).filter(Boolean))
      } catch (error) {
        if (active && requestId === searchRequestId.current) {
          setSuggestions([])
          setSuggestionError(error.message)
        }
      } finally {
        if (active && requestId === searchRequestId.current) setSuggestionsLoading(false)
      }
    }, 350)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [assessment.address, location])

  useEffect(() => {
    if (!location) {
      setElevation({ loading: false, value: null, error: '' })
      setStreetView({ loading: false, value: null, error: '' })
      return undefined
    }

    let active = true
    const requestId = ++locationRequestId.current
    const timer = window.setTimeout(() => {
      setElevation({ loading: true, value: null, error: '' })
      setStreetView({ loading: true, value: null, error: '' })
      Promise.allSettled([
        requestMapsApi('elevation', {
          latitude: location.latitude,
          longitude: location.longitude,
        }),
        requestMapsApi('street-view', {
          latitude: location.latitude,
          longitude: location.longitude,
        }),
      ]).then(([elevationResult, streetViewResult]) => {
        if (!active || requestId !== locationRequestId.current) return
        setElevation(
          elevationResult.status === 'fulfilled'
            ? { loading: false, value: elevationResult.value, error: '' }
            : { loading: false, value: null, error: elevationResult.reason.message },
        )
        setStreetView(
          streetViewResult.status === 'fulfilled'
            ? { loading: false, value: streetViewResult.value, error: '' }
            : { loading: false, value: null, error: streetViewResult.reason.message },
        )
      })
    }, 350)

    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [coordinateKey])

  function updateAddressField(field, value) {
    addressLookupRequestId.current += 1
    setLocating(false)
    setSuggestionsLoading(false)
    const key = field === 'postal_code' ? 'postalCode' : field
    updateAssessment({
      [key]: value,
      entered: { ...assessment.entered, [key]: value },
      savedLocation: null,
      location: null,
      locationConfirmed: false,
    })
    setLocationError('')
    setSuggestions([])
  }

  function applyLocation(result, fields = {}) {
    const resolved = {
      ...result,
      original_latitude: result.latitude,
      original_longitude: result.longitude,
      manually_adjusted: false,
    }
    updateAssessment({
      ...fields,
      location: resolved,
      locationConfirmed: false,
    })
    setLocationError('')
    setViewMode('map')
  }

  async function selectSuggestion(prediction) {
    const requestId = ++addressLookupRequestId.current
    setLocating(false)
    setSuggestions([])
    setSuggestionsLoading(true)
    setSuggestionError('')
    try {
      const place = prediction.toPlace()
      await place.fetchFields({
        fields: ['id', 'formattedAddress', 'location', 'addressComponents'],
      })
      if (requestId !== addressLookupRequestId.current) return
      const resolved = locationFromPlace(place)
      applyLocation(resolved, {
        address: resolved.formatted_address || assessment.address,
        city: resolved.city,
        state: resolved.state,
        postalCode: resolved.postal_code,
        country: resolved.country,
      })
      sessionToken.current = null
    } catch (error) {
      if (requestId === addressLookupRequestId.current) {
        setSuggestionError(error.message || 'The selected address could not be resolved.')
      }
    } finally {
      if (requestId === addressLookupRequestId.current) setSuggestionsLoading(false)
    }
  }

  async function locateProperty(event) {
    event.preventDefault()
    const requestId = ++addressLookupRequestId.current
    const searchAddress = [
      assessment.address,
      assessment.city,
      assessment.state,
      assessment.postalCode,
      assessment.country,
    ].filter(Boolean).join(', ')
    setLocationError('')
    setSuggestionError('')
    setSuggestions([])
    sessionToken.current = null
    setLocating(true)
    try {
      const result = await requestMapsApi('geocode', {
        address: searchAddress,
        country_code: /^[a-z]{2}$/i.test(assessment.country) ? assessment.country : undefined,
      })
      if (requestId !== addressLookupRequestId.current) return
      applyLocation(result, {
        address: result.formatted_address || assessment.address,
        city: result.city || '',
        state: result.state || '',
        postalCode: result.postal_code || '',
        country: result.country || '',
      })
    } catch (error) {
      if (requestId === addressLookupRequestId.current) setLocationError(error.message)
    } finally {
      if (requestId === addressLookupRequestId.current) setLocating(false)
    }
  }

  async function adjustMarker(coordinates) {
    if (!location) return
    const requestId = ++markerAdjustmentRequestId.current
    const original = location
    const adjusted = {
      ...original,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      manually_adjusted: true,
    }
    updateAssessment({ location: adjusted, locationConfirmed: false })
    setLocationError('')
    try {
      const reversed = await requestMapsApi('reverse-geocode', coordinates)
      if (requestId !== markerAdjustmentRequestId.current) return
      const updated = {
        ...adjusted,
        formatted_address: reversed.formatted_address || adjusted.formatted_address,
        city: reversed.city || '',
        state: reversed.state || '',
        postal_code: reversed.postal_code || '',
        country: reversed.country || '',
      }
      updateAssessment({
        address: updated.formatted_address || assessment.address,
        city: updated.city,
        state: updated.state,
        postalCode: updated.postal_code,
        country: updated.country,
        location: updated,
      })
    } catch (error) {
      if (requestId === markerAdjustmentRequestId.current) {
        setLocationError(`Marker position updated, but address details could not be refreshed: ${error.message}`)
      }
    }
  }

  const elevationMeters = elevation.value?.elevation_meters
  const elevationFeet = Number.isFinite(elevationMeters) ? elevationMeters * 3.28084 : null

  return (
    <div className="step-content">
      <div className="step-title-row">
        <div><span className="eyebrow">STEP 01 / PROPERTY</span><h2>Where is the property?</h2><p>Search an address, verify the map pin, then confirm the location.</p></div>
        <span className="step-title-icon"><MapPin size={20} /></span>
      </div>
      <div className="location-grid">
        <form className="form-card address-form" onSubmit={locateProperty}>
          <div className="form-card-heading"><h3>Property address</h3><span>Street address required</span></div>
          <label className="field-label autocomplete-label">Full property address <span>*</span>
            <div className="autocomplete-wrapper">
              <input
                required
                autoComplete="street-address"
                value={assessment.address}
                onChange={(event) => updateAddressField('address', event.target.value)}
                placeholder="Street address and unit"
                aria-autocomplete="list"
                aria-expanded={suggestions.length > 0}
                aria-controls="property-address-suggestions"
              />
              {suggestionsLoading && <LoaderCircle className="autocomplete-spinner" size={15} aria-label="Loading address suggestions" />}
              {suggestions.length > 0 && (
                <ul className="address-suggestions" id="property-address-suggestions" role="listbox" aria-label="Address suggestions">
                  {suggestions.map((prediction, index) => (
                    <li key={`${prediction.placeId || prediction.text}-${index}`} role="presentation">
                      <button type="button" role="option" aria-selected="false" onClick={() => selectSuggestion(prediction)}>
                        <MapPin size={14} /><span>{prediction.text.toString()}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </label>
          <div className="field-grid-two">
            <label className="field-label">City<input autoComplete="address-level2" value={assessment.city} onChange={(event) => updateAddressField('city', event.target.value)} placeholder="City" /></label>
            <label className="field-label">State / province<input autoComplete="address-level1" value={assessment.state} onChange={(event) => updateAddressField('state', event.target.value)} placeholder="State or province" /></label>
          </div>
          <div className="field-grid-two">
            <label className="field-label">ZIP / postal code<input autoComplete="postal-code" value={assessment.postalCode} onChange={(event) => updateAddressField('postal_code', event.target.value)} placeholder="Postal code" /></label>
            <label className="field-label">Country<input autoComplete="country-name" value={assessment.country} onChange={(event) => updateAddressField('country', event.target.value)} placeholder="Country" /></label>
          </div>
          {suggestionError && <p className="location-error" role="alert"><AlertCircle size={15} />{suggestionError}</p>}
          {locationError && <p className="location-error" role="alert"><AlertCircle size={15} />{locationError}</p>}
          <button type="submit" className="button button-primary" disabled={locating || Boolean(location)}>
            {locating ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />}
            {locating ? 'Locating property…' : location ? 'Location resolved' : 'Locate Property'}
          </button>
          {location?.partial_match && <p className="location-warning" role="status"><AlertCircle size={15} />Google returned a partial address match. Check the pin and address before confirming.</p>}
          {location && (
            <div className="location-confirmation">
              <div><Check size={16} /><span><strong>Resolved address</strong><small>{location.formatted_address || 'Unavailable'}</small></span></div>
              <label><input type="checkbox" checked={confirmed} disabled={!mapReady} onChange={(event) => updateAssessment({ locationConfirmed: event.target.checked })} /><span>{mapReady ? 'I confirm this marker identifies the property location.' : 'Wait for the interactive map before confirming this location.'}</span></label>
            </div>
          )}
        </form>

        <div className="location-map-column">
          <GooglePropertyMap
            location={location}
            streetView={streetView.value}
            streetViewLoading={streetView.loading}
            streetViewError={streetView.error}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onMarkerAdjusted={adjustMarker}
            onMapReadyChange={setMapReady}
          />
          {location?.manually_adjusted && (
            <div className="manual-coordinate-note"><AlertCircle size={15} /><span>Marker adjusted manually. Original resolved position: {location.original_latitude.toFixed(6)}, {location.original_longitude.toFixed(6)}.</span></div>
          )}
          {streetView.error && <p className="location-error" role="status"><AlertCircle size={15} />Street View availability could not be checked: {streetView.error}</p>}
        </div>
      </div>

      <section className="location-details-panel" aria-label="Resolved property location information">
        <div className="location-details-heading"><div><span className="eyebrow">PROPERTY LOCATION</span><h3>Geographic information</h3></div><span className={`location-source${location?.manually_adjusted ? ' manual' : ''}`}>{location ? location.manually_adjusted ? 'Manual marker position' : 'Resolved location' : 'Awaiting address'}</span></div>
        <dl className="location-facts-grid">
          <LocationFact label="Formatted address" value={unavailable(location?.formatted_address)} />
          <LocationFact label="Latitude" value={location ? location.latitude.toFixed(6) : 'Unavailable'} />
          <LocationFact label="Longitude" value={location ? location.longitude.toFixed(6) : 'Unavailable'} />
          <LocationFact label="City" value={unavailable(location?.city)} />
          <LocationFact label="State / province" value={unavailable(location?.state)} />
          <LocationFact label="ZIP / postal code" value={unavailable(location?.postal_code)} />
          <LocationFact label="Country" value={unavailable(location?.country)} />
          <LocationFact
            label="Elevation"
            value={elevation.loading ? 'Loading…' : elevationMeters !== null && elevationMeters !== undefined
              ? `${elevationMeters.toFixed(1)} m · ${elevationFeet.toFixed(1)} ft`
              : 'Unavailable'}
          />
        </dl>
        {elevation.error && <p className="location-muted-note" role="status">Elevation unavailable: {elevation.error}</p>}
        {streetView.value?.available && (
          <p className="location-muted-note">Street View imagery{streetView.value.imagery_date ? ` dated ${streetView.value.imagery_date}` : ''}. Imagery may be outdated or from a nearby location.</p>
        )}
      </section>

      {!location && (
        <div className="phase-note"><ShieldCheck size={16} /><span>Confirm a resolved property pin before continuing. Location, map and elevation are not available until a valid address is found.</span></div>
      )}
      <PropertyDetails assessment={assessment} updateAssessment={updateAssessment} />
      <StepFooter onContinue={onContinue} continueDisabled={!location || !confirmed || !mapReady} />
    </div>
  )
}
