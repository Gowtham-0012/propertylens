import Downloads from './Downloads'
import { useEffect, useRef, useState } from 'react'
import { EvidenceImage } from './PhotosStep'
import StepFooter from './StepFooter'
import './review.css'

async function request(session, method, path, body) {
  const response = await fetch('/api/assessments/' + session.id + '/report' + path, {
    method, headers: { ...(session.token ? { Authorization: 'Bearer ' + session.token } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(Array.isArray(result.detail) ?
    result.detail.map(d => d.msg).join(' ') : result.detail || 'Report unavailable.')
  return result
}

function Select({ label, options, value, change }) {
  return <label className="field-label">{label}
    <select value={value} onChange={e => change(e.target.value)}>
      {options.map(option => <option key={option}>{option}</option>)}
    </select>
  </label>
}

function Editor({ doc, selection, save, close, busy, error }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.showModal() }, [])
  const { row, component, reject } = selection
  const [reason, setReason] = useState('')
  const [data, set] = useState(row?.values || {
    component, suspected_defect: !!selection.defect, verified_on_site: false, condition: 'Unknown', severity: 'Unknown', urgency: 'Unknown',
    visible_observation: '', possible_defect: '', evidence_ids: [], recommended_next_action: '',
    onsite_verification_required: false, inspector_notes: '',
  })
  function field(key, value) {
    const next = { ...data, [key]: value }
    if (['Unknown', 'Not visible', 'Not applicable'].includes(next.condition)) {
      next.severity = next.urgency = 'Unknown'
    }
    if (next.condition.startsWith('Critical') || next.severity === 'Potentially serious') {
      next.urgency = 'Prompt professional review'
      next.onsite_verification_required = true
    }
    set(next)
  }
  const select = (label, key, options) => <Select label={label} value={data[key]} options={options} change={v => field(key, v)} />
  const text = (label, key) => <label className="field-label">{label}
    <textarea rows="2" maxLength={2000} required={key === 'visible_observation'} value={data[key]} onChange={e => field(key, e.target.value)} />
  </label>
  return <dialog className="review-editor" ref={ref} onCancel={close} aria-label="Observation editor">
    <form onSubmit={e => {
      e.preventDefault()
      save(row ? 'PATCH' : 'POST', '/observations' + (row ? '/' + row.id : ''),
        row ? { reason, action: reject ? 'Rejected' : 'Modified', values: reject ? null : data } : { values: data })
    }}>
      <h3>{reject ? 'Reject observation' : row ? 'Modify observation' : 'Add manual observation'}</h3>
      {!reject && <>
        {select('Component', 'component', doc.fields.map(f => f.component))}
        {text('Visible observation', 'visible_observation')}
        {text('Possible defect or interpretation', 'possible_defect')}
        {select('Condition', 'condition', Object.keys(doc.ratings))}
        <small>{doc.ratings[data.condition]}</small>
        {!['Unknown', 'Not visible', 'Not applicable'].includes(data.condition) && <>
          {select('Severity', 'severity', doc.severities)}
          {select('Urgency', 'urgency', doc.urgencies)}
        </>}
        <label><input type="checkbox" checked={data.onsite_verification_required}
          onChange={e => field('onsite_verification_required', e.target.checked)} /> Requires on-site verification</label>
        <fieldset><legend>Evidence · required for visual ratings</legend>
          {doc.photos.map(p => <label key={p.id}><input type="checkbox" checked={data.evidence_ids.includes(p.evidence_id)}
            onChange={e => field('evidence_ids', e.target.checked ? [...data.evidence_ids, p.evidence_id] :
              data.evidence_ids.filter(id => id !== p.evidence_id))} /> {p.evidence_id} / {p.category}</label>)}
        </fieldset>
        {text('Recommended next action', 'recommended_next_action')}
        <label><input type="checkbox" checked={data.suspected_defect}
          onChange={e => field('suspected_defect', e.target.checked)} /> Flag a suspected defect in the register</label>
        <label><input type="checkbox" checked={data.verified_on_site}
          onChange={e => field('verified_on_site', e.target.checked)} /> I confirmed the visible sign on site and recorded my checks below.</label>
        {text('Inspector notes', 'inspector_notes')}
      </>}
      {row && <label className="field-label">Reason for decision<input required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>}
      {error && <p role="alert">{error}</p>}
      <div className="review-actions">
        <button type="button" className="button button-outline" onClick={close}>Cancel</button>
        <button className="button button-primary" aria-busy={busy} disabled={busy}>{reject ? 'Confirm rejection' : 'Save observation'}</button>
      </div>
    </form>
  </dialog>
}

function Observation({ row, doc, assessment, open, save, enlarge, busy }) {
  const v = row.values
  const original = doc.original_ai?.observations.find(o => o.observation_id === row.id)
  const defect = doc.defect_register.find(d => d.id === row.id)
  return <article className="finding">
    <span className="eyebrow">{defect ? defect.defect_id + ' / ' + defect.designation : row.id} · {row.source} · {row.review_status === 'Modified' ? 'Human modification' : row.review_status}</span>
    <h4>{v.component} · {v.condition}</h4>
    <p>{v.visible_observation}</p>
    {v.possible_defect && <p><strong>Interpretation</strong> · {v.possible_defect}</p>}
    <p>Severity · {v.severity} / Urgency · {v.urgency}</p>
    {doc.verification_ids.includes(row.id) && <strong className="verification">Professional verification required</strong>}
    <div className="review-images">{v.evidence_ids.map(id => {
      const photo = assessment.photos.find(p => p.evidence_id === id)
      return photo && <button key={id} onClick={() => enlarge(photo)}>
        <EvidenceImage session={assessment.session} photo={photo} /><span>{id}</span>
      </button>
    })}</div>
    <p>{v.recommended_next_action}</p>
    {v.inspector_notes && <p>Inspector notes · {v.inspector_notes}</p>}
    {original && <details><summary>Original AI · {original.confidence} confidence · {row.original_ids.join(', ')}</summary>
      <p>{original.component} / {original.condition} / {original.severity} / {original.urgency}</p>
      <p>{original.visible_observation}</p><p>{original.possible_defect}</p>
      <p>{original.evidence_ids.join(', ')} · {original.evidence_explanation}</p>
      <p>{original.limitations}</p><p>{original.recommended_next_action}</p>
      <p>On-site verification · {original.onsite_verification_required ? 'Required' : 'Not requested'}</p>
    </details>}
    <div className="review-actions">
      {row.review_status === 'Pending' && <button className="button button-primary" disabled={busy}
        onClick={() => save('PATCH', '/observations/' + row.id, { action: 'Accepted' })}>Accept</button>}
      <button className="button button-outline" onClick={() => open({ row })}>Modify</button>
      {row.review_status !== 'Rejected' && <button className="button button-outline" onClick={() => open({ row, reject: true })}>Reject</button>}
    </div>
  </article>
}

export default function ReviewStep({ onPending, assessment, updateAssessment, onBack, onContinue }) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editor, setEditor] = useState(null)
  const [photo, setPhoto] = useState(null)
  const viewer = useRef(null)
  const [reviewer, setReviewer] = useState(assessment.session.owner || assessment.reviewer || '')
  const [notes, setNotes] = useState('')
  const [search, setSearch] = useState('')
  const [condition, setCondition] = useState('All ratings')
  const [severity, setSeverity] = useState('All severities')
  const [verify, setVerify] = useState(false)
  const [tab, setTab] = useState('Checklist')
  const [confirm, setConfirm] = useState(false)
  const { location, session } = assessment
  const arcgis = assessment.provider === 'arcgis' && !assessment.manual
  const property_info = {
    property_name: assessment.propertyName?.trim() || '',
    ...(assessment.manual && assessment.coordinates ? {coordinates:assessment.coordinates} : {}),
    address: assessment.manual || arcgis ? assessment.address.trim() : '',
    location_status: assessment.manual ? 'Manual (unverified)' : arcgis
      ? ((location?.manually_adjusted ?? assessment.savedLocation?.adjusted) ? 'ArcGIS adjusted marker confirmed' : 'ArcGIS marker confirmed')
      : (location?.manually_adjusted ?? assessment.savedLocation?.adjusted) ? 'Adjusted marker confirmed' : 'Google Maps marker confirmed' }

  async function load(replace_report_id) {
    setBusy(true)
    setError('')
    try {
      const result = await request(session, 'POST', '', { property_info, replace_report_id })
      setDoc(result)
      setNotes(result.inspector_notes || '')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { load() }, [])

  async function save(method, path, changes = {}) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await request(session, method, path, { report_id: doc.report_id, revision: doc.revision, reviewer, ...changes })
      setDoc(result)
      if (path !== '/notes') setEditor(null)
      setConfirm(false)
      updateAssessment({ reviewer })
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  function open(value) { setError(''); setEditor(value) }
  const dirty = !!doc?.statistics && notes !== doc.inspector_notes
  useEffect(() => {
    onPending(busy || dirty)
    return () => onPending(false)
  }, [busy, dirty, onPending])
  const alert = error && <p role="alert" className="upload-error">{error}</p>
  useEffect(() => {
    if (!session.owner || !doc?.statistics || notes === doc.inspector_notes || busy || error) return
    const timer = setTimeout(() => save('PATCH', '/notes', { notes }), 1200)
    return () => clearTimeout(timer)
  }, [doc, notes, busy, error])
  if (!doc || doc.status === 'Outdated') return <div className="step-content">
    {alert}
    {doc && <Downloads session={session} />}
    {doc && <p>Outdated report. Evidence, analysis or property details changed. {session.owner ? 'The previous version remains available in History.' : 'Regenerating replaces the earlier review and its edits.'}</p>}
    <StepFooter backDisabled={busy || dirty} onBack={onBack} onContinue={() => load(doc?.report_id)} continueDisabled={busy}
      continueLabel={busy ? 'Loading report...' : doc ? 'Regenerate report' : 'Retry'} />
  </div>

  const stats = doc.statistics
  const matches = row => (severity === 'All severities' || row.values.severity === severity) &&
    (!verify || doc.verification_ids.includes(row.id))
  const includes = text => text.toLowerCase().includes(search.trim().toLowerCase())
  const fields = doc.fields.filter(f => (condition === 'All ratings' || condition === f.condition) &&
    includes(f.category + ' ' + f.component) && ((!verify && severity === 'All severities') ||
    doc.observations.some(r => f.observation_ids.includes(r.id) && matches(r))))
  const groups = [...new Set(fields.map(f => f.category))]
  const rows = (tab === 'Defect register' ? doc.defect_register : doc.observations).filter(r =>
    matches(r) && (condition === 'All ratings' || r.values.condition === condition) &&
    includes([r.values.component, r.values.visible_observation, r.values.possible_defect, r.id, r.defect_id, r.category].join(' ')))
  const card = row => <Observation key={row.id} {...{ row, doc, assessment, open, save, busy }}
    enlarge={p => { setPhoto(p); viewer.current.showModal() }} />
  return <div className="step-content review">
    <div className="step-title-row"><div><span className="eyebrow">STEP 04 / HUMAN REVIEW</span>
      <h2>Assessment report</h2><p>{assessment.propertyName && <strong>{assessment.propertyName} / </strong>}{assessment.reportAddress || assessment.address || location?.formatted_address} · {property_info.location_status}</p>
    </div><span className="draft-badge">{doc.status}</span></div>
    <section className="ai-summary">
      <span className="eyebrow">{new Date(doc.assessment_date).toLocaleDateString()} · {doc.photos.length} PHOTOS</span>
      <h3>Visible condition summary</h3><p>{doc.summary}</p>
      {doc.original_ai && <details><summary>Original AI summary · {doc.original_ai.model_version} · {new Date(doc.original_ai.analyzed_at).toLocaleString()}</summary>
        <p>{doc.original_ai.summary}</p><p>{doc.original_ai.general_recommendations.join(' ')}</p></details>}
      <div className="review-metrics">{[[stats.coverage == null ? 'N/A' : stats.coverage + '%', 'Coverage'],
        [stats.total, 'Fields'], [stats.unknown, 'Unknown'], [stats.not_visible, 'Not visible'],
        [stats.not_applicable, 'Outside scope'], [stats.defects, 'Potential defects'],
        [stats.verification_required, 'Verify'], [stats.conflicts, 'Conflicts']].map(([n, label]) =>
        <div key={label}><strong>{n}</strong>{label}</div>)}</div>
      <p>Coverage measures visually rated fields among applicable fields. It does not measure condition or AI accuracy.</p>
      <details><summary>Condition distribution and definitions</summary>
        {Object.entries(doc.ratings).map(([name, definition]) => <p key={name}><strong>{name} ({stats.distribution[name]})</strong> · {definition}</p>)}
      </details>
      {doc.limitations.map((text, i) => <p key={i}>{text}</p>)}
    </section>
    <label className="field-label">{session.owner ? 'Signed-in reviewer' : 'Reviewer identifier (optional)'}<input readOnly={!!session.owner} maxLength={100} value={reviewer} onChange={e => setReviewer(e.target.value)} /></label>
    <div className="review-actions">{['Checklist', 'Observations', 'Defect register'].map(t =>
      <button key={t} className={'button ' + (tab === t ? 'button-primary' : 'button-outline')} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
    <div className="review-tools">
      <label className="field-label">Search<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a component" /></label>
      <Select label="Condition" options={['All ratings', ...Object.keys(doc.ratings)]} value={condition} change={setCondition} />
      <Select label="Severity" options={['All severities', ...doc.severities]} value={severity} change={setSeverity} />
      <label><input type="checkbox" checked={verify} onChange={e => setVerify(e.target.checked)} /> Verification required</label>
    </div>
    <div className="review-actions">
      <button className="button button-outline" onClick={() => open({ component: 'Other visible deterioration', defect: true })}>Add manual defect</button>
      <button className="inline-button" onClick={() => { setSearch(''); setVerify(false); setCondition('All ratings'); setSeverity('All severities') }}>Clear filters</button>
    </div>
    {tab === 'Checklist' ? groups.map(group => <details key={group} className="review-group" open={!!search || undefined}>
      <summary>{group} · {fields.filter(f => f.category === group).length}</summary>
      {fields.filter(f => f.category === group).map(f => <div className="review-field" key={f.component}>
        <div className="review-actions"><strong>{f.component}</strong><span>{f.condition}{f.conflict && ' / Conflict'}</span>
          <button className="inline-button" onClick={() => open({ component: f.component })}>Add observation</button></div>
        {doc.observations.filter(r => f.observation_ids.includes(r.id) && matches(r)).map(card)}
      </div>)}
    </details>) : rows.map(card)}
    {!(tab === 'Checklist' ? groups.length : rows.length) && <p>No matching items.</p>}
    <section className="review-signoff">
      <h3>Human review</h3>
      <p>Resolve pending AI decisions in Observations. Editing a reviewed or approved report returns it to Under review.</p>
      <label className="field-label">Inspector notes<textarea maxLength={4000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      <div className="review-actions">
        <button className="button button-outline" disabled={!dirty || busy} onClick={() => save('PATCH', '/notes', { notes })}>Save notes</button>
        {!['Reviewed','Approved'].includes(doc.status) && <button className="button button-outline" disabled={busy || dirty}
          onClick={() => save('POST', '/review')}>Mark reviewed</button>}
      </div>
      {doc.status === 'Reviewed' && <>
        <label><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} /> I approve this report with its stated limitations. This is not a licensed inspection.</label>
        <button className="button button-primary" disabled={!confirm || busy || dirty} onClick={() => save('POST', '/approve', { approve: true })}>Approve report</button>
      </>}
      <details><summary>Review activity ({doc.audit.length})</summary>
        {doc.audit.map(e => <p key={e.revision}>{new Date(e.timestamp).toLocaleString()} · {e.reviewer || 'Unnamed reviewer'} · {e.action} {e.target} {e.reason}</p>)}
      </details>
      {!editor && alert}
    </section>
    {editor && <Editor doc={doc} selection={editor} close={() => open(null)} {...{ save, busy, error }} />}
    <dialog ref={viewer} onClose={() => setPhoto(null)} aria-label="Evidence photograph">
      <button className="button button-outline" onClick={() => viewer.current.close()}>Close</button>
      {photo && <EvidenceImage session={assessment.session} photo={photo} full />}
    </dialog>
    {dirty && <p role="status">{error ? 'Notes not saved. Retry Save notes before leaving.' : session.owner ? 'Saving notes...' : 'Save notes before leaving to retain your changes.'}</p>}
    <StepFooter backDisabled={busy || dirty} onBack={onBack} continueDisabled={busy || dirty} onContinue={() => {
      updateAssessment({ preview: { status: doc.status, date: doc.assessment_date, summary: doc.summary } })
      onContinue()
    }} />
  </div>
}
