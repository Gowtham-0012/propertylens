const {chromium}=require('../.tools/browser/node_modules/playwright-core')
const axe=require('../.tools/browser/node_modules/axe-core')
const base='http://127.0.0.1:'+Number(process.argv[2])+'/'
;(async()=>{
 const b=await chromium.launch({channel:'msedge'})
 try{
 const times=[]
 for(let i=0;i<5;i++){
   const p=await b.newPage()
   await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.fulfill({body:'',contentType:'text/css'}))
   await p.goto(base)
   await p.locator('h1').first().waitFor()
   await p.waitForTimeout(400)
   const [fcp,bytes]=await p.evaluate(()=>[performance.getEntriesByName('first-contentful-paint')[0]?.startTime,performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.js')).reduce((n,r)=>n+r.decodedBodySize,0)])
   times.push(fcp)
   if(i===4){
    console.log('JS bytes and FCP ms',bytes,times)
    for(const route of ['','about','settings','history','assessment']){
      if(route)await p.goto(base+route)
      await p.locator('h1').first().waitFor()
      await p.addScriptTag({content:axe.source})
      console.log(route||'home',await p.evaluate(async()=>{
        const a=await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})
        return [a.passes.length,a.violations.map(v=>[v.id,v.nodes.length,v.nodes.slice(0,3).map(n=>n.target.join()).join('|')].join(':'))]
      }))
    }
   }
   await p.close()
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
