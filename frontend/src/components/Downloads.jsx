import { useEffect, useState } from 'react'

export default function Downloads({session, version, preview=false, compact=false}) {
  const base = version ? '/api/library/'+session.id+'/versions/'+version : '/api/assessments/'+session.id+'/report'
  const [doc,setDoc] = useState(null)
  const [busy,setBusy] = useState('')
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [retry,reload] = useState(0)
  const headers = session.token ? {Authorization:'Bearer '+session.token} : {}
  async function readPreview(){
    const response=await fetch(base+'/export/preview',{headers})
    const result=await response.json()
    if(!response.ok) throw Error(result.detail || 'Preview unavailable')
    return result
  }
  useEffect(()=>{
    if(compact) return
    let active=true
    setError('')
    setDoc(null)
    readPreview().then(result=>{
      if(active) setDoc(result)
    }).catch(e=>active && setError(e.message))
    return ()=>{active=false}
  },[base,retry,compact])
  async function download(format){
    setBusy(format)
    setMessage('')
    setError('')
    try {
      const current=compact ? await readPreview() : doc
      if(current.status!=='Approved' && !window.confirm(current.status+' - this copy is not approved for current use. Download anyway?')) return
      const response=await fetch(base+'/export/'+format+'?expected='+current.snapshot,{headers})
      if(!response.ok) throw Error((await response.json()).detail || 'Download failed.')
      const mime = format === 'pdf' ? 'application/pdf' : 'application/json'
      if (!response.headers.get('content-type')?.startsWith(mime) ||
          !response.headers.get('content-disposition')?.includes('attachment')) throw Error('Invalid download response. Retry shortly.')
      const url=URL.createObjectURL(await response.blob())
      const link=document.createElement('a')
      link.href=url
      link.download='PropertyLens_'+current.report_id+'_v'+current.report_version+'.'+format
      link.click()
      setTimeout(()=>URL.revokeObjectURL(url),60000)
      setMessage(format.toUpperCase()+' download started.')
    } catch(e){setError(e.message)} finally {setBusy('')}
  }
  const buttons = <div className="review-actions">{['pdf','json'].map(f=><button key={f} aria-busy={busy === f} disabled={!!busy}
        className={'button '+(f==='pdf'?'button-primary':'button-outline')} onClick={()=>download(f)}>
        {busy===f?'Preparing ':'Download '}{f.toUpperCase()}</button>)}</div>
  if(compact) return <>{buttons}{error && <p role="alert">{error}</p>}<span role="status">{message}</span></>
  return <section style={{overflowWrap:'anywhere',marginBlock:18}}>
    {error && <p role="alert">{error} <button className="inline-button" onClick={()=>reload(retry+1)}>Refresh preview</button></p>}
    {!doc && !error && <p role="status">Loading report...</p>}
    {doc && <>
      {preview && <div className="report-preview"><div className="preview-paper">
        <div className="preview-brand">PropertyLens / Property Condition Assessment Report</div>
        <div className="preview-rule" />
        <h3>{doc.property_info.property_name || doc.property_info.address || doc.report_id}</h3>
        {(doc.property_info.property_name || !doc.property_info.address) && <p>{doc.property_info.address || 'Address not provided'}</p>}
        <p>{doc.property_info.location_status}</p>
        <p>{doc.report_id} / {doc.assessment_date.slice(0,10)}</p>
        <p>{doc.summary}</p>
        <p>{doc.photo_count} photos / Coverage {doc.statistics.coverage == null ? 'N/A' : doc.statistics.coverage+'%'}</p>
      </div></div>}
      <strong>{doc.status} / v{doc.report_version}</strong>
      {doc.status!=='Approved' && <p>This copy is {doc.status==='Outdated'?'outdated':'unapproved'} and will be watermarked in PDF.</p>}
      {buttons}
      <p role="status">{message}</p>
    </>}
  </section>
}
