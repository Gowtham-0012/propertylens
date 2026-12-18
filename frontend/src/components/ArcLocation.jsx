import PropertyDetails from './PropertyDetails'
import { useEffect, useRef, useState } from 'react'
import { Crosshair, MapPin, Search } from 'lucide-react'
import { arc, key } from '../services/arcgis'
import ArcMap from './ArcMap'
import StepFooter from './StepFooter'

function Details({point}) {
  const [height,setHeight]=useState('')
  const {latitude,longitude}=point
  useEffect(()=>{
    let active=true
    setHeight('')
    const timer=setTimeout(()=>{
      arc.elevation({latitude,longitude}).then(z=>{if(active)setHeight(z.toFixed(1)+' m')},
        ()=>{if(active)setHeight('Unavailable')})
    },650)
    return ()=>{active=false;clearTimeout(timer)}
  },[latitude,longitude])
  return <section className="arc-details" aria-label="Selected location">
    <h3><MapPin size={18}/>{point.formatted_address || 'Selected property marker'}</h3>
    <dl>
      <div><dt>Latitude</dt><dd>{latitude.toFixed(6)}</dd></div>
      <div><dt>Longitude</dt><dd>{longitude.toFixed(6)}</dd></div>
      <div><dt>Elevation</dt><dd>{height || 'Checking...'}</dd></div>
    </dl>
    {point.manually_adjusted && <small>Adjusted marker. Original coordinates {point.original.map(n=>n.toFixed(6)).join(', ')}</small>}
  </section>
}

function currentPosition() {
  return new Promise((resolve,reject)=>{
    if (!navigator.geolocation) return reject(Error('Location unavailable. Search or tap the map.'))
    navigator.geolocation.getCurrentPosition(({coords})=>{
      resolve({latitude:coords.latitude,longitude:coords.longitude})
    },e=>reject(Error(e.code===1?'Location permission denied. Search or tap the map.':'Location unavailable. Search or tap the map.')),
    {timeout:10000,maximumAge:30000,enableHighAccuracy:true})
  })
}

export default function ArcLocation({assessment:a,updateAssessment:update,onContinue,onManual}) {
  const [text,setText]=useState('')
  const [suggestions,setSuggestions]=useState([])
  const [error,setError]=useState('')
  const [busy,setBusy]=useState('')
  const generation=useRef(0)
  const point=a.location
  useEffect(()=>()=>{ generation.current++ },[])
  useEffect(()=>{
    if (!key || text.trim().length<4 || busy || point) return
    const cancel=new AbortController()
    const timer=setTimeout(async()=>{
      try {
        const items=await arc.suggest(text.trim(),cancel.signal)
        if (!cancel.signal.aborted) setSuggestions(items)
      } catch(e){if (!cancel.signal.aborted) setError(e.message)}
    },550)
    return ()=>{clearTimeout(timer); cancel.abort()}
  },[text,busy,point])
  function reset(location=null) {
    generation.current++
    setSuggestions([]);setError('');setBusy('')
    update({location,locationConfirmed:false,savedLocation:null})
  }
  async function run(label,request,success) {
    const id=++generation.current
    setError('');setBusy(label);setSuggestions([])
    try {
      const result=await request()
      if (generation.current===id) success(result)
    } catch(e){if (generation.current===id) setError(e.message)}
    finally {if (generation.current===id) setBusy('')}
  }
  function find(s) {
    const query=s?.text || text.trim()
    if (!query) return
    setText('')
    run('Finding address...',()=>arc.find(query,s?.magicKey),p=>reset(p))
  }
  function move(coords,original=point?.original) {
    const next={...coords,original:original || [coords.latitude,coords.longitude],manually_adjusted:!!original}
    setText('')
    reset(next)
    run('Checking nearest address...',()=>arc.reverse(next),formatted_address=>
      update({location:{...next,formatted_address}}))
  }
  function locateMe() {
    setText('')
    run('Waiting for device location...',currentPosition,coords=>move(coords,null))
  }
  return <div className="step-content arc-location">
    <div className="arc-heading">
      <h2>Property location</h2>
      <button type="button" className="location-link" onClick={onManual}>Enter address manually</button>
    </div>
    {!key ? <p role="alert">Map unavailable. Enter the address manually.</p> : <>
      <form className="arc-search" onSubmit={e=>{e.preventDefault();find()}}>
        <div className="arc-input">
          <Search size={19}/>
          <input aria-label="Search ArcGIS" autoComplete="off" placeholder="Search for a property address" maxLength={300} value={text}
            onKeyDown={e=>{if(e.key==='Escape')setSuggestions([])}}
            onChange={e=>{setText(e.target.value);reset()}} />
          {!!suggestions.length && <div className="arc-suggestions">
            {suggestions.map((s,i)=><button type="button" key={i} onClick={()=>find(s)}>{s.text}</button>)}
          </div>}
        </div>
        <button className="button button-primary" disabled={!text.trim() || !!busy}>Locate</button>
        <button type="button" className="button button-outline" disabled={!!busy} onClick={locateMe}>
          <Crosshair size={17}/>Use my current location
        </button>
      </form>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      <ArcMap point={point} move={move}/>
      <small>Tap the map to drop a marker, then drag to adjust. Searches and selected coordinates are shared with Esri for this view only.</small>
      {point && <Details point={point}/>}
    </>}
    <PropertyDetails assessment={a} updateAssessment={update} />
      <StepFooter onContinue={onContinue} continueLabel="Confirm location and Continue" continueDisabled={!point || !a.address.trim() || !!busy}/>
  </div>
}
