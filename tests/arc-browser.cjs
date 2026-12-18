// Local Vite only. External network intercepted, including SDK and Google.
const {chromium}=require('../.tools/browser/node_modules/playwright-core')
const assert=require('node:assert/strict')
const mock=`
class View {
 constructor({container,map}){this.map=map;container.innerHTML='<canvas></canvas>';this.graphics={add(m){window.marker=m}}}
 when(){return Promise.resolve()}
 destroy(){}
 on(name,fn){window[name==='drag'?'drag':'pick']=fn}
 toScreen(){return {x:1,y:1}}
 toMap(){return {latitude:12,longitude:34}}
}
class Map {
 constructor({basemap}){this.basemap=basemap}
 set basemap(id){this.layer={load:async()=>{},id}}
 get basemap(){return this.layer}
}
class Shape {constructor(o){Object.assign(this,o)}}
window.$arcgis={import:async()=>[{},Map,View,Shape,Shape]}
`
module.exports=mock
if(require.main===module)(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try {
 for(const width of [375,1366]){
 const p=await b.newPage({viewport:{width,height:850},hasTouch:width<500,isMobile:width<500})
 p.setDefaultTimeout(7000)
 let n=0
 await p.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.hostname==='127.0.0.1')return r.continue()
   if(u.hostname==='js.arcgis.com' && !u.pathname.endsWith('css'))return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},body:mock,contentType:'text/javascript'})
   const op=u.pathname.split('/').pop()
   const json={
     suggest:{suggestions:[{text:'Provider result'}]},
     findAddressCandidates:{candidates:[{address:'Temporary address',location:{x:2,y:1}}]},
     reverseGeocode:{address:{LongLabel:'Adjusted result'}},
     'at-point':{result:{point:{z:18}}},

   }[op]
   if(op==='suggest')n++
   return json?r.fulfill({json}):r.fulfill({body:'',contentType:'text/css'})
 })
 await p.addInitScript(()=>{
   navigator.geolocation.getCurrentPosition=ok=>ok({coords:{latitude:22,longitude:78}})
 })
 // Keep the map harness independent of real local accounts and reports.
 await p.route('**/api/auth/me',r=>r.fulfill({json:{username:'maptest'}}))
 await p.route('**/api/library/maptest',r=>r.fulfill({json:{location:{},address:'',photos:[],step:1,revision:1}}))
 await p.goto('http://127.0.0.1:5181/assessment/maptest')
 const click=name=>p.getByRole('button',{name,exact:true}).click()
 await p.getByText('Map ready').waitFor()
 assert(await p.evaluate(()=>!window.marker.visible))
 const confirm='Confirm location and Continue'
 assert(await p.getByRole('button',{name:confirm}).isDisabled())
 await p.evaluate(()=>window.pick({mapPoint:{latitude:19,longitude:72}}))
 await p.getByText('19.000000').waitFor()
 await click('Use my current location')
 await p.getByText('22.000000').waitFor()
 await p.getByLabel('Search ArcGIS').pressSequentially('Sample')
 await click('Provider result')
 await p.getByText('Temporary address').waitFor()
 assert.equal(n,1)
 await click('Satellite')
 await click('Map')
 await p.evaluate(()=>{
   for(const action of ['start','update','end'])window.drag({action,origin:{x:1,y:1},stopPropagation(){}})
 })
 await p.getByText('Adjusted result').waitFor()
 assert(await p.evaluate(()=>window.marker.visible))

 await p.getByText(/18.0 m/).waitFor()

 assert.equal(await p.getByLabel('Amenity type').count(),0)
 assert(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('near-point'))))
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 const address=p.getByLabel('Property address for the report')
 assert.equal(await address.inputValue(),'')
 await p.getByLabel('Property name',{exact:true}).fill('Cedar House')
 await address.fill('Independent Street')
 await click(confirm)
 await p.locator('.dropzone').waitFor()
 await p.locator('.assessment-step').first().click()
 await click('Enter address manually')
 assert.equal(await p.getByPlaceholder('Street, city, state, postal code and country').inputValue(),'Independent Street')
 await click('Back to map')
 await p.getByLabel('Search ArcGIS').waitFor()
 console.log(width,'mock GIS passed')
 await p.close()
 }
 } finally {await b.close()}
})().catch(e=>{console.log(e.name,e.stack.match(/arc-browser.cjs:\d+/)?.[0]);process.exitCode=1})
