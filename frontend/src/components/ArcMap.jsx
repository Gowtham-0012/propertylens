import { useEffect, useRef, useState } from 'react'
import { key } from '../services/arcgis'

let sdk
function load() {
  if (!sdk) sdk = new Promise((resolve,reject) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = 'https://js.arcgis.com/5.2/esri/themes/light/main.css'
    const script = document.createElement('script')
    script.type = 'module'
    script.src = 'https://js.arcgis.com/5.2/'
    script.onerror = reject
    script.onload = async () => {
      try {
        resolve(await window.$arcgis.import([
          '@arcgis/core/config.js','@arcgis/core/Map.js','@arcgis/core/views/MapView.js',
          '@arcgis/core/Graphic.js','@arcgis/core/geometry/Point.js'
        ]))
      } catch (e) { reject(e) }
    }
    document.head.append(link,script)
  }).catch(e => { sdk=null; throw e })
  return sdk
}

function place(h, point) {
  h.marker.visible=!!point
  if (!point) return
  h.marker.geometry=h.geometry(point)
  h.view.center=h.marker.geometry
  if (!point.manually_adjusted) h.view.zoom=17
}

export default function ArcMap({point, move}) {
  const container = useRef(null)
  const handle = useRef(null)
  const current = useRef({point,move})
  current.current = {point,move}
  const [status,setStatus] = useState('Loading ArcGIS...')
  const [style,setStyle] = useState('streets')
  useEffect(() => {
    let gone=false, view, stage="SDK"
    const failed = () => {
      if (!gone) setStatus('Map unavailable (' + stage + '). Check WebGL, connectivity and basemap privileges or enter the address manually.')
    }
    const timer=setTimeout(failed,25000)
    load().then(async ([config,Map,MapView,Graphic,Point])=>{
      if (gone) return
      stage="configuration"
      if (config.log) config.log.level='none'
      config.apiKey=key
      const map=new Map({basemap:'arcgis/streets'})
      function geometry({latitude,longitude}) { return new Point({latitude,longitude}) }
      stage="graphic"
      const marker=new Graphic({visible:false,
        symbol:{type:'simple-marker',size:18,color:'#af401c',outline:{color:'white',width:3}}})
      stage="view creation"
      view=new MapView({map,container:container.current,center:[0,20],zoom:2})
      stage="view"
      await view.when()
      stage="marker"
      if (gone) return
      handle.current={view,marker,geometry}
      place(handle.current,current.current.point)
      view.graphics.add(marker)
      let dragging=false
      function select(p) {
        if (p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) &&
            Math.abs(p.longitude)<=180 && Math.abs(p.latitude)<=90)
          current.current.move({latitude:p.latitude,longitude:p.longitude})
      }
      view.on('click',e=>select(e.mapPoint))
      view.on('drag',e=>{
        if (e.action==='start') {
          if (!marker.visible) return
          const m=view.toScreen(marker.geometry)
          dragging=m && Math.hypot(e.origin.x-m.x,e.origin.y-m.y)<26
        }
        if (!dragging) return
        e.stopPropagation()
        const p=view.toMap({x:e.x,y:e.y})
        if (p) marker.geometry=p
        if (e.action==='end') { dragging=false; select(p) }
      })
      stage="basemap"
      await map.basemap.load()
      if (!gone) { clearTimeout(timer); setStatus('Map ready') }
    }).catch(e=>{
      if(e instanceof TypeError)stage+=' type error'
      failed()
    })
    return ()=>{gone=true; clearTimeout(timer); handle.current=null; view?.destroy()}
  },[])
  useEffect(()=>{
    const h=handle.current
    if (!h) return
    place(h,point)
  },[point?.latitude,point?.longitude,point?.manually_adjusted])
  function switchTo(next) {
    const h=handle.current
    if (!h || style===next) return
    setStyle(next)
    setStatus('Loading basemap...')
    h.view.map.basemap='arcgis/'+next
    const layer=h.view.map.basemap
    const finish=msg=>{if(handle.current===h && layer===h.view.map.basemap)setStatus(msg)}
    layer.load().then(()=>finish('Map ready'),()=>finish('Basemap unavailable. Try the other style or enter the address manually.'))
  }
  return <div className="arc-frame">
    <div ref={container} className="arc-view" aria-label="ArcGIS property map" />
    <div className="map-styles" role="group" aria-label="Map style">
      {['streets','imagery'].map(s=><button type="button" key={s}
        disabled={!handle.current} aria-pressed={s===style} onClick={()=>switchTo(s)}>{s==='streets'?'Map':'Satellite'}</button>)}
    </div>
    <div className="map-zoom">
      {[1,-1].map(delta=><button key={delta} type="button" disabled={!handle.current}
        aria-label={delta===1?'Zoom in':'Zoom out'}
        onClick={()=>{handle.current.view.zoom+=delta}}>{delta===1?'+':'-'}</button>)}
    </div>
    <span className={status==='Map ready'?'sr-only':'map-state'} role="status">{status}</span>
  </div>
}
