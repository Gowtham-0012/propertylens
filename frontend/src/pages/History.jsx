import Downloads from '../components/Downloads'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import { NewSaved } from '../components/Workspace'
import { api } from '../services/library'

const states = ['Draft', 'AI-generated draft', 'Under review', 'Reviewed', 'Approved', 'Outdated']
const initial = { q: '', status: '', start: '', end: '', archived: false, page: 1, sort: 'recent' }
const when = time => new Date(time * 1000).toLocaleString()

function Versions({ row, close }) {
  const [items, setItems] = useState([])
  const [number, select] = useState(row.versions)
  const [data, setData] = useState(null)
  const [error, fail] = useState('')
  const [zoom, setZoom] = useState(null)
  const path = 'library/' + row.id + '/versions'
  useEffect(() => {
    let active = true
    api(path).then(list => active && setItems(list)).catch(e => active && fail(e.message))
    return () => { active = false }
  }, [path])
  useEffect(() => {
    let active = true
    setData(null)
    setZoom(null)
    api(path + '/' + number).then(value => active && setData(value)).catch(e => active && fail(e.message))
    return () => { active = false }
  }, [number, path])
  const report = data?.report
  const ai = report?.original_ai || data?.analysis
  const photoUrl = id => '/api/' + path + '/' + number + '/photos/' + id
  return <section className="archive-view">
    <button className="button button-outline" onClick={close}>Back to history</button>
    <h2>{data?.location?.property_name || data?.address || report?.report_id || row.id}</h2>
    {data?.location?.property_name && <p>{data.location.report_address || data.address || 'Address not provided'}</p>}
    <label className="field-label">Historical version · read only
      <select value={number} onChange={e => select(Number(e.target.value))}>
        {items.map(i => <option key={i.number} value={i.number}>Version {i.number} · {i.reason} · {when(i.created)}</option>)}
      </select>
    </label>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading version...</p>}
    {data && <>
      <h3>{data.status} · Version {number}</h3>
      {report ? <Downloads preview={row.preview} key={number} session={{id:row.id}} version={number} /> : <p>Evidence snapshot only. Select a report version to download.</p>}
      {row.status==='Outdated' && <details><summary>Download outdated working report</summary><Downloads session={{id:row.id}} /></details>}
      <p>{report?.report_id || row.id}</p>
      <p>{report?.property_info.location_status}</p>
      <p>{report?.summary}</p>
      <div className="review-images">{data.photos.map(p => <button key={p.id} onClick={() => setZoom(p)}>
        <img src={photoUrl(p.id) + '?thumbnail=true'} alt={p.category} />{p.evidence_id}
      </button>)}</div>
      {zoom && <div><button className="inline-button" onClick={() => setZoom(null)}>Close image</button>
        <img className="historical-photo" src={photoUrl(zoom.id)} alt={zoom.category} /></div>}
      {report && <>
        <p>Coverage · {report.statistics.coverage ?? 'N/A'}{report.statistics.coverage != null && '%'} / Potential defects · {report.statistics.defects}</p>
        <p>Inspector notes · {report.inspector_notes || 'None'}</p>
        {report.approval && <p>Approved by {report.approval.reviewer} · {new Date(report.approval.timestamp).toLocaleString()}</p>}
        <details><summary>Condition fields ({report.fields.length})</summary>
          {report.fields.map(f => <p key={f.component}>{f.category} / {f.component} · {f.condition}</p>)}
        </details>
        {report.observations.map(({id, source, values: v, review_status}) => <article key={id} className="finding">
          <strong>{v.component} · {v.condition}</strong><p>{id} · {source} · {review_status}</p>
          <p>{v.visible_observation}</p><p>{v.possible_defect}</p>
          <p>{v.severity} · {v.urgency} · {v.evidence_ids.join(', ')}</p>
          <p>{v.recommended_next_action}</p><p>{v.inspector_notes}</p>
        </article>)}
        <details><summary>Review activity ({report.audit.length})</summary>
          {report.audit.map(e => <p key={e.revision}>{e.timestamp} · {e.reviewer} · {e.action} {e.target} {e.reason}</p>)}
        </details>
        {report.limitations.map((t, i) => <p key={i}>{t}</p>)}
      </>}
      {ai && <details><summary>Original AI · {ai.model_version}</summary><p>{ai.summary}</p>
        {ai.observations.map(o => <p key={o.observation_id}>{o.component} · {o.condition} · {o.visible_observation} / {o.possible_defect} · {o.evidence_ids.join(', ')}</p>)}
      </details>}
    </>}
  </section>
}

export default function History({ user, logout }) {
  const [filters, set] = useState(initial)
  const [data, setData] = useState(null)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(true)
  const [view, show] = useState(null)
  const [deleting, confirm] = useState(null)
  function change(next) { set(old => ({ ...old, page: 1, ...next })) }
  useEffect(() => {
    let active = true
    setBusy(true)
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ''))
    const timer = setTimeout(() => api('library?' + new URLSearchParams(params)).then(value => {
      if (!active) return
      if (!value.items.length && filters.page > 1) return change({page: filters.page - 1})
      setData(value)
      fail('')
    }).catch(e => active && fail(e.message)).finally(() => active && setBusy(false)), 180)
    return () => { active = false; clearTimeout(timer) }
  }, [filters])
  async function action(row, remove = false) {
    setBusy(true)
    try {
      if (remove) await api('library/' + row.id, 'DELETE', { confirm_id: row.id })
      else await api('library/' + row.id + '/archive', 'PATCH', { archived: !row.archived })
      confirm(null)
      change({ page: filters.page })
    } catch (e) { fail(e.message); setBusy(false) }
  }
  const count = name => data?.stats[name] || 0
  return <div className="content-page library">
    <PageHeader eyebrow="PRIVATE WORKSPACE" title="Report history" description="Review saved assessments and their earlier versions on this computer." />
    <div className="review-actions"><NewSaved /><span>Signed in as <strong>{user}</strong></span>
      <button className="inline-button" onClick={() => logout().catch(e => fail(e.message))}>Sign out</button></div>
    {view ? <Versions row={view} close={() => show(null)} /> : <>
      {data && <div className="review-metrics">{[
        ['Total saved', count('total')], ['Drafts', count('Draft') + count('AI-generated draft')],
        ['Under review', count('Under review')], ['Reviewed', count('Reviewed')], ['Approved', count('Approved')],
        ['Outdated', count('Outdated')], ['Archived', count('archived')],
      ].map(([label, n]) => <div key={label}><strong>{n}</strong>{label}</div>)}</div>}
      <div className="review-tools">
        <label className="field-label">Search<input type="search" value={filters.q} onChange={e => change({ q: e.target.value })} placeholder="Name, address or report ID" /></label>
        {['start','end'].map(key => <label className="field-label" key={key}>Created {key === 'start' ? 'from' : 'through'} (UTC)
          <input type="date" value={filters[key]} onChange={e => change({ [key]: e.target.value })} /></label>)}
        <label className="field-label">Review status<select value={filters.status} onChange={e => change({ status: e.target.value })}>
          <option value="">All statuses</option>{states.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="field-label">Sort by<select value={filters.sort} onChange={e => change({ sort: e.target.value })}>
          <option value="recent">Last modified</option><option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option><option value="address">Address</option></select></label>
      </div>
      <div className="review-actions">
        <button className="button button-outline" onClick={() => change({ archived: !filters.archived })}>{filters.archived ? 'Show active' : 'Show archived'}</button>
        <button className="inline-button" onClick={() => set({...initial})}>Reset filters</button>
        <span role="status">{busy ? 'Loading...' : data?.count + ' assessments'}</span>
      </div>
      {error && <p role="alert">{error}</p>}
      {!busy && !error && !data?.items.length && <div className="empty-state"><h2>{count('total') ? 'No matching assessments' : 'No saved assessments yet'}</h2>
        <p>Start a saved assessment here to keep evidence and review decisions.</p></div>}
      {data?.items.map(row => <article className="library-row" key={row.id}>
        <div><span className="eyebrow">{row.archived && 'ARCHIVED / '}{row.status}</span>
          <h2>{row.property_name || row.report_address || row.report_id || 'Assessment ' + row.id.slice(0,8)}</h2>
          {row.property_name && <p>{row.report_address || 'Address not provided'}</p>}
          <small>{row.report_id ? 'Report' : 'Draft'} · {row.report_id || row.id}</small>
          <p>Created {when(row.created)} · Modified {when(row.modified)}</p>
          <p>{row.photo_count} photos · Coverage {row.coverage == null ? '—' : row.coverage + '%'} · Defects {row.defects ?? '—'} · {row.versions} versions</p>
        </div>
        <div className="review-actions">
          {row.status === 'Approved' && row.versions > 0 && <>
            <button className="button button-outline" onClick={() => show({...row, preview:true})}>View Report</button>
            <Downloads compact session={{id:row.id}} version={row.versions} />
          </>}
          {!row.archived && <Link className="button button-primary" to={'/assessment/' + row.id}>Resume</Link>}
          {!!row.versions && <button className="button button-outline" onClick={() => show(row)}>View versions</button>}
          <button className="inline-button" disabled={busy} onClick={() => action(row)}>{row.archived ? 'Restore' : 'Archive'}</button>
          <button className="danger" onClick={() => confirm(row.id)}>Delete</button>
        </div>
        {deleting === row.id && <section role="alert">
          <p>Permanently remove this assessment, all photos, approvals and versions? This cannot be undone.</p>
          <div className="review-actions"><button className="button button-outline" onClick={() => confirm(null)}>Cancel</button>
            <button className="danger" disabled={busy} onClick={() => action(row, true)}>Delete permanently</button></div>
        </section>}
      </article>)}
      {data?.count > 8 && <div className="review-actions">
        <button disabled={filters.page === 1} onClick={() => change({page: filters.page-1})}>Previous</button>
        Page {filters.page} of {Math.ceil(data.count/8)}
        <button disabled={filters.page*8 >= data.count} onClick={() => change({page: filters.page+1})}>Next</button></div>}
      <p>Archived assessments stay private and read-only until restored. Saved evidence, including replaced photos, stays on this computer until the assessment is deleted.</p>
    </>}
  </div>
}
