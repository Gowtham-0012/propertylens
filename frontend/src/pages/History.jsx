import Downloads from '../components/Downloads'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Archive, ArchiveRestore, Building2, CircleCheck, Clock3, Files, FilePenLine, ListChecks, MapPin, Plus, RefreshCw, Trash2 } from 'lucide-react'
import '../components/review.css'
import './History.css'
import PageHeader from '../components/PageHeader'
import { NewSaved } from '../components/Workspace'
import { api } from '../services/library'

const states = ['Draft', 'AI-generated draft', 'Under review', 'Reviewed', 'Approved', 'Outdated']
const initial = { q: '', status: '', start: '', end: '', archived: false, page: 1, sort: 'recent' }
const when = time => new Date(time * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function DeleteConfirmation({ row, cancel, busy, remove, error }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby="delete-title" aria-describedby="delete-warning"
    className="delete-dialog" onCancel={event => { event.preventDefault(); if (!busy) cancel() }}>
    <h2 id="delete-title">Delete this assessment?</h2>
    <p>{row.property_name || row.report_address || row.id}</p>
    <p id="delete-warning">Permanently remove this assessment, all photos, approvals and versions? This cannot be undone.</p>
    {error && <p role="alert">{error}</p>}
    <div className="review-actions">
      <button className="button button-outline" disabled={busy} onClick={cancel}>Cancel</button>
      <button className="danger" disabled={busy} aria-busy={busy} onClick={remove}>Delete permanently</button>
    </div>
  </dialog>
}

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
  const { key } = useLocation()
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [key, view, filters.page])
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
    <div className="history-account">Signed in as <strong>{user}</strong>
      <button className="inline-button" onClick={() => logout().catch(e => fail(e.message))}>Sign out</button>
    </div>
    <PageHeader eyebrow="PRIVATE WORKSPACE" title="Report History" description="Resume assessments, review earlier versions and download approved reports.">
      <div><NewSaved label={<><Plus size={17} aria-hidden="true" />New Assessment</>} /></div>
    </PageHeader>
    {view ? <Versions row={view} close={() => show(null)} /> : <>
      {data && <dl className="history-summary" aria-label="Assessment totals">{[
        ['Total saved', count('total'), Files], ['Drafts', count('Draft') + count('AI-generated draft'), FilePenLine],
        ['Under review', count('Under review'), Clock3], ['Reviewed', count('Reviewed'), ListChecks],
        ['Approved', count('Approved'), CircleCheck], ['Outdated', count('Outdated'), RefreshCw], ['Archived', count('archived'), Archive],
      ].map(([label, n, Icon]) => <div key={label}><dt>{label}</dt><dd>{n}<Icon size={18} aria-hidden="true" /></dd></div>)}</dl>}
      <section className="history-panel" aria-label="Assessment filters">
        <div className="history-filters">
          <label className="field-label">Search<input type="search" value={filters.q} onChange={e => change({ q: e.target.value })} placeholder="Name, address or report ID" /></label>
          {['start','end'].map(key => <label className="field-label" key={key}>Created {key === 'start' ? 'from' : 'through'} (UTC)
            <input type="date" value={filters[key]} onChange={e => change({ [key]: e.target.value })} /></label>)}
          <label className="field-label">Review status<select value={filters.status} onChange={e => change({ status: e.target.value })}>
            <option value="">All statuses</option>{states.map(s => <option key={s}>{s}</option>)}</select></label>
          <label className="field-label">Sort by<select value={filters.sort} onChange={e => change({ sort: e.target.value })}>
            <option value="recent">Last modified</option><option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option><option value="address">Address</option></select></label>
        </div>
        <div className="history-results">
          <span role="status">{busy ? 'Loading…' : data && `${data.count} ${filters.archived ? 'archived' : 'active'} assessment${data.count === 1 ? '' : 's'}`}</span>
          <button className="inline-button" onClick={() => set({...initial})}>Reset filters</button>
          <button className="button button-outline" onClick={() => change({ archived: !filters.archived })}><Archive size={15} aria-hidden="true" />{filters.archived ? 'Show active' : 'Show archived'}</button>
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      {!busy && !error && !data?.items.length && <div className="empty-state"><h2>{filters.archived ? 'No archived assessments found' : count('total') ? 'No matching assessments' : 'No saved assessments yet'}</h2>
        <p>{filters.archived || count('total') ? 'Try changing your filters or switching between active and archived assessments.' : 'Select New Assessment to save your first property and its evidence.'}</p></div>}
      {data?.items.map(row => <article className="library-row" key={row.id}>
        <div className="history-property">
          <Building2 size={42} aria-hidden="true" />
          <div>
            <h2>{row.property_name || row.report_address || 'Untitled assessment'}</h2>
            {row.property_name && <p><MapPin size={14} aria-hidden="true" />{row.report_address || 'Address not provided'}</p>}
            <small>{row.report_id ? 'Report ID' : 'Draft ID'} · {row.report_id || row.id}</small>
          </div>
          <span className="history-status" data-status={row.status}>{row.archived && 'Archived · '}{row.status}</span>
        </div>
        <div className="history-details">
          <div><p>Created {when(row.created)}</p><p>Modified {when(row.modified)}</p></div>
          <dl>{[['Photos',row.photo_count], ['Coverage',row.coverage == null ? '—' : row.coverage + '%'], ['Defects',row.defects ?? '—'], ['Versions',row.versions]].map(([label,value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
        <div className="history-actions">
          <div className="history-primary">
            {row.status === 'Approved' && row.versions > 0 && <>
              <button className="button button-outline" onClick={() => show({...row, preview:true})}>View Report</button>
              <Downloads compact session={{id:row.id}} version={row.versions} />
            </>}
            {!row.archived && <Link className="button button-primary" to={'/assessment/' + row.id}>Resume</Link>}
            {!!row.versions && <button className="button button-outline" onClick={() => show(row)}>View versions</button>}
          </div>
          <div className="history-secondary">
            <button disabled={busy} onClick={() => action(row)}>{row.archived ? <><ArchiveRestore size={15} aria-hidden="true" />Restore</> : <><Archive size={15} aria-hidden="true" />Archive</>}</button>
            <button className="danger" disabled={busy} onClick={() => { fail(''); confirm(row.id) }}><Trash2 size={15} aria-hidden="true" />Delete</button>
          </div>
        </div>
        {deleting === row.id && <DeleteConfirmation row={row} busy={busy} error={error}
          cancel={() => confirm(null)} remove={() => action(row, true)} />}
      </article>)}
      {data?.count > 8 && <div className="history-pagination">
        <button disabled={filters.page === 1} onClick={() => change({page: filters.page-1})}>Previous</button>
        Page {filters.page} of {Math.ceil(data.count/8)}
        <button disabled={filters.page*8 >= data.count} onClick={() => change({page: filters.page+1})}>Next</button></div>}
      <p className="history-note">Archived assessments are read-only until restored. Your account retains saved evidence, including replaced photos, until you delete the assessment.</p>
    </>}
  </div>
}
