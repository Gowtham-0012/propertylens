// Opt-in only. No provider URLs, response bodies or error objects in output.
const {chromium}=require('../.tools/browser/node_modules/playwright-core')
;(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
 const counts={}
 try {
 const p=await b.newPage({viewport:{width:1280,height:900}})
 await p.route('**/*',r=>{
   const h=new URL(r.request().url()).hostname
   if(process.argv[2]!=='services' && ['places-api.arcgis.com','elevation-api.arcgis.com'].includes(h))return r.fulfill({json:{results:[],result:{point:{z:0}}}})
   if(process.argv[2]!=='services' && h==='geocode-api.arcgis.com' && r.request().url().includes('/reverseGeocode'))return r.fulfill({json:{address:{LongLabel:'Synthetic adjusted'}}})
   if(process.argv[2]!=='services' && h==='geocode-api.arcgis.com')return r.fulfill({json:{candidates:[{address:'Synthetic map test',location:{x:-73.9857,y:40.7484}}]}})

   return h.endsWith('.arcgisonline.com')||h==='127.0.0.1'||h.endsWith('.arcgis.com')||h.endsWith('.esri.com')?r.continue():r.abort()
 })

 let mode='street'
 p.on('response',r=>{
   const u=new URL(r.url())
   if(!u.hostname.endsWith('.arcgis.com'))return
   const kind=u.hostname.split('.')[0]
   if(['geocode-api','places-api','elevation-api'].includes(kind) && process.argv[2]!=='services')return
   if(['geocode-api','elevation-api','places-api'].includes(kind))
      console.log(kind,u.pathname.split('/').pop(),r.status())
   else {
     const k=[mode,kind,r.status(),u.pathname.includes('/tile/')?'tiles':'resources'].join(' ')
     counts[k]=(counts[k]||0)+1
   }
 })
 // Keep the map harness independent of real local accounts and reports.
 await p.route('**/api/auth/me',r=>r.fulfill({json:{username:'maptest'}}))
 await p.route('**/api/library/maptest',r=>r.fulfill({json:{location:{},address:'',photos:[],step:1,revision:1}}))
 await p.goto('http://127.0.0.1:5181/assessment/maptest')
 if(process.argv[2]==='services'){
   console.log(await p.evaluate(async()=>{
     const {arc,key}=await import('/src/services/arcgis.js')
     const results={configured:Boolean(key)}
     if(!key)return results
     async function test(label,fn){
       try{const v=await fn();results[label]=Array.isArray(v)?v.length+' matches':v?'result':'empty';return v}
       catch(e){results[label]=e.message.startsWith('ArcGIS')?e.message:'No result'}
     }
     const usa='350 Fifth Avenue, New York, NY 10118, USA'
     await test('suggest',()=>arc.suggest(usa))
     const us=await test('USA',()=>arc.find(usa))
     const india=await test('India',()=>arc.find('India Gate, Kartavya Path, New Delhi, India'))
     const point=us||india
     if(point){
       await test('reverse',()=>arc.reverse(point))
       await test('elevation',()=>arc.elevation(point))

     }
     return results
   }))
 }else{
   console.log('webgl2',await p.evaluate(()=>!!document.createElement('canvas').getContext('webgl2')))
   p.on('console',m=>{if(m.type()==='error') console.log('SDK issue',m.text().match(/WebGL|basemap|unsupported|invalid|Failed to load|CORS|TypeError/i)?.[0]||'other')})
   p.setDefaultTimeout(32000)
   await p.getByText('Map ready',{exact:true}).waitFor()
   console.log('before address',await p.locator('.arc-view canvas').first().isVisible())
   const input=p.getByLabel('Search ArcGIS')
   await input.fill('350 Fifth Avenue, New York, NY 10118, USA')
   await input.press('Enter')
   await p.getByText(/Map ready|Map unavailable/).first().waitFor().catch(async()=>console.log('map failed',await p.locator('.arc-frame [role=status]').innerText()))
   await p.waitForTimeout(3500)
   if(await p.getByRole('button',{name:'Satellite',exact:true}).isDisabled()){
     console.log(await p.locator('.arc-frame [role=status]').innerText())
     throw Error()
   }
   await p.locator('.arc-view').scrollIntoViewIfNeeded()
   const box=await p.locator('.arc-view').boundingBox()
   const x=box.x+box.width/2, y=box.y+box.height/2
   await p.mouse.move(x,y)
   await p.mouse.down()
   await p.mouse.move(x+35,y+25,{steps:12})
   await p.mouse.up()
   await p.waitForTimeout(800)
   console.log('drag adjusted',await p.getByText('Synthetic adjusted').count())
   mode='satellite'
   await p.getByRole('button',{name:'Satellite',exact:true}).click()
   await p.waitForTimeout(5500)
   await p.setViewportSize({width:375,height:820})
   await p.waitForTimeout(1200)
   console.log('mobile fits',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   console.log('map visible',await p.locator('.arc-view canvas').first().isVisible())
 }
 }finally{console.log(counts);await b.close()}

})().catch(()=>{console.log('Verification incomplete');process.exitCode=1})
