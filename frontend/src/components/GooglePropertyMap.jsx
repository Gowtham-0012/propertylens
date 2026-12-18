import { useEffect, useRef, useState } from 'react'
import { AlertCircle, MapPin } from 'lucide-react'
import { loadMapsLibrary } from '../services/maps'

function coordinate(value, key) {
  return typeof value?.[key] === 'function' ? value[key]() : value?.[key]
}

export default function GooglePropertyMap({
  location,
  streetView,
  streetViewLoading,
  streetViewError,
  viewMode,
  onViewModeChange,
  onMarkerAdjusted,
  onMapReadyChange,
}) {
  const mapElement = useRef(null)
  const mapRef = useRef(null)
  const propertyMarkerRef = useRef(null)
  const markerAdjustedRef = useRef(onMarkerAdjusted)
  const mapReadyRef = useRef(onMapReadyChange)
  const [loading, setLoading] = useState(false)
  const [mapError, setMapError] = useState('')
  const [initialized, setInitialized] = useState(false)
  const hasLocation = Boolean(location)

  useEffect(() => {
    markerAdjustedRef.current = onMarkerAdjusted
  }, [onMarkerAdjusted])

  useEffect(() => {
    mapReadyRef.current = onMapReadyChange
  }, [onMapReadyChange])

  useEffect(() => {
    if (!hasLocation) {
      setInitialized(false)
      setMapError('')
      mapReadyRef.current(false)
      return undefined
    }

    let active = true
    setLoading(true)
    setMapError('')
    mapReadyRef.current(false)
    Promise.all([loadMapsLibrary('maps'), loadMapsLibrary('marker')])
      .then(([mapsLibrary, markerLibrary]) => {
        if (!active || !mapElement.current) return
        const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID'
        const map = new mapsLibrary.Map(mapElement.current, {
          center: { lat: location.latitude, lng: location.longitude },
          zoom: 18,
          mapId,
          mapTypeControl: false,
          fullscreenControl: true,
          streetViewControl: false,
          zoomControl: true,
          clickableIcons: false,
        })
        const marker = new markerLibrary.AdvancedMarkerElement({
          map,
          position: { lat: location.latitude, lng: location.longitude },
          title: 'Property location — drag to adjust',
          gmpDraggable: true,
        })
        marker.addEventListener('gmp-dragend', () => {
          const position = marker.position
          const latitude = coordinate(position, 'lat')
          const longitude = coordinate(position, 'lng')
          if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
            markerAdjustedRef.current({ latitude, longitude })
          }
        })
        mapRef.current = map
        propertyMarkerRef.current = marker
        setInitialized(true)
        setLoading(false)
        mapReadyRef.current(true)
      })
      .catch((error) => {
        if (!active) return
        setMapError(error.message)
        setLoading(false)
        mapReadyRef.current(false)
      })

    return () => {
      active = false
      propertyMarkerRef.current?.map && (propertyMarkerRef.current.map = null)
      mapRef.current = null
      propertyMarkerRef.current = null
    }
  }, [hasLocation])

  useEffect(() => {
    if (!initialized || !location || !mapRef.current || !propertyMarkerRef.current) return
    const position = { lat: location.latitude, lng: location.longitude }
    mapRef.current.setCenter(position)
    propertyMarkerRef.current.position = position
  }, [initialized, location?.latitude, location?.longitude])

  useEffect(() => {
    if (!initialized || !mapRef.current) return
    const map = mapRef.current
    const panorama = map.getStreetView()
    if (viewMode === 'street-view') {
      map.setMapTypeId('roadmap')
      if (streetView?.available && streetView.pano_id) {
        panorama.setPano(streetView.pano_id)
        panorama.setVisible(true)
      } else {
        panorama.setVisible(false)
      }
      return
    }
    panorama.setVisible(false)
    map.setMapTypeId(viewMode === 'satellite' ? 'satellite' : 'roadmap')
  }, [initialized, streetView, viewMode])

  function chooseView(mode) {
    onViewModeChange(mode)
  }

  return (
    <div className="map-card">
      <div className="map-toolbar" role="group" aria-label="Map display options">
        <button type="button" className={viewMode === 'map' ? 'selected' : ''} aria-pressed={viewMode === 'map'} onClick={() => chooseView('map')}>Map</button>
        <button type="button" className={viewMode === 'satellite' ? 'selected' : ''} aria-pressed={viewMode === 'satellite'} onClick={() => chooseView('satellite')}>Satellite</button>
        <button type="button" className={viewMode === 'street-view' ? 'selected' : ''} aria-pressed={viewMode === 'street-view'} onClick={() => chooseView('street-view')}>Street View</button>
      </div>
      <div className="google-map-frame">
        <div ref={mapElement} className="google-map-canvas" aria-label="Google map of the selected property" />
        {!hasLocation && <div className="map-overlay map-empty"><MapPin size={22} /><strong>Search for a property to see its map</strong><span>Maps load after a location is selected.</span></div>}
        {loading && <div className="map-overlay" role="status"><span className="loading-spinner" />Loading Google Map…</div>}
        {mapError && <div className="map-overlay map-error" role="alert"><AlertCircle size={18} /><strong>Map unavailable</strong><span>{mapError}</span></div>}
        {viewMode === 'street-view' && !streetView?.available && !mapError && hasLocation && (
          <div className="street-view-empty" role="status">
            <strong>{streetViewError ? 'Street View could not be checked.' : streetViewLoading ? 'Checking Street View availability…' : 'Street View is unavailable here.'}</strong>
            <span>{streetViewError || 'Imagery can be missing or may show a nearby location rather than this exact property.'}</span>
          </div>
        )}
      </div>
      {viewMode === 'street-view' && streetView?.available && (
        <div className="street-view-caption">
          <span>Street View imagery{streetView.imagery_date ? ` · ${streetView.imagery_date}` : ''}</span>
          {streetView.copyright && <span>{streetView.copyright}</span>}
          <p>Imagery may be outdated or show a nearby location rather than the exact property. Google Maps attribution is shown on the image.</p>
        </div>
      )}
      <div className="location-info"><MapPin size={16} /><span><strong>Property marker</strong><small>Drag the marker to refine the location. Zoom and fullscreen controls are on the map.</small></span></div>
    </div>
  )
}
