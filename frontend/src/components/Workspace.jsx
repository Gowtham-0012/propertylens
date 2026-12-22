import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../services/library'
import { lazy } from 'react'
const Assessment = lazy(() => import('../pages/Assessment'))

export function Account({ onUser, expired }) {
  const [register, setRegister] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget))
      const result = await api('auth/' + (register ? 'register' : 'login'), 'POST', data)
      onUser(result.username)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <section className="account-card">
    <span className="eyebrow">PropertyLens / Private workspace</span>
    <h1>{register ? 'Create your account' : 'Sign in to PropertyLens'}</h1>
    <p>Keep photos, notes and report versions together. Sign in to resume an assessment or open Report History.</p>
    {expired && <p role="alert">Your session ended. Sign in again to open your saved work.</p>}
    <form onSubmit={submit}>
      <label className="field-label">Username<input name="username" aria-describedby="username-guide" autoComplete="username" required pattern="[a-zA-Z0-9_.\-]{3,48}" minLength={3} maxLength={48} /></label>
      <small id="username-guide">3 to 48 letters, numbers, periods, underscores or hyphens.</small>
      <label className="field-label">Password<input name="password" aria-describedby="password-guide" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={12} maxLength={256} required /></label>
      <small id="password-guide">At least 12 characters. Local accounts have no password recovery.</small>
      {error && <p role="alert">{error}</p>}
      <button className="button button-primary" aria-busy={busy} disabled={busy}>{register ? 'Register' : 'Sign in'}</button>
    </form>
    <button className="inline-button" disabled={busy} onClick={() => { setRegister(!register); setError('') }}>{register ? 'Use an existing account' : 'Create account'}</button>
  </section>
}

export function NewSaved({ label = 'New saved assessment' }) {
  const navigate = useNavigate()
  const key = useRef(crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function create() {
    setBusy(true)
    try {
      const row = await api('library', 'POST', { client_id: key.current })
      navigate('/assessment/' + row.id)
    } catch (e) { setBusy(false); setError(e.message) }
  }
  return <><button className="button button-primary" aria-busy={busy} disabled={busy} onClick={create}>{label}</button>{error && <p role="alert">{error}</p>}</>
}

function serialize(a) {
  const property_name = a.propertyName?.trim() || ''
  if (!a.manual && a.provider === 'arcgis') {
    // Only the separate report address and confirmation flags cross this boundary.
    return JSON.stringify({address:a.address, step:a.step, location:{
      property_name, arcgis:true, manual:false, confirmed:!!a.locationConfirmed,
      adjusted:!!(a.location?.manually_adjusted ?? a.savedLocation?.adjusted)
    }})
  }
  const loc = a.location
  const entered = a.manual ? a : (a.entered || {})
  const prior = !a.manual && !loc && a.savedLocation?.confirmed ? a.savedLocation : null
  const location = { property_name, report_address: a.manual ? '' : a.reportAddress?.trim() || '',
    manual: a.manual, coordinates: a.manual ? a.coordinates || "" : "", confirmed: !!(a.locationConfirmed || prior),
    adjusted: !!(loc?.manually_adjusted || prior?.adjusted), place_id: loc?.place_id || prior?.place_id || '',
    city: entered.city || '', state: entered.state || '',
    postalCode: entered.postalCode || '', country: entered.country || '' }
  return JSON.stringify({ address: entered.address || '', location, step: a.step })
}

export function SavedAssessment({ id, user, initial }) {
  const [draft, setDraft] = useState(null)
  const [status, setStatus] = useState('Loading...')
  const [error, setError] = useState('')
  const revision = useRef()
  const previous = useRef('')
  const queue = useRef(Promise.resolve())
  const pending = useRef(null)
  useEffect(() => {
    const flush = () => pending.current?.()
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush() }
  }, [])
  const path = 'library/' + id
  useEffect(() => {
    let active = true
    api(path).then(async row => {
      if (!active) return
      if (row.archived) throw new Error('Restore this assessment in History before editing.')
      const location = row.location
      const item = { ...initial, address: row.address, step: row.step, photos: row.photos,
        propertyName: location.property_name || '', reportAddress: location.report_address || '',
        provider: location.arcgis ? 'arcgis' : location.manual === false ? 'google' : location.manual ? 'manual' : initial.provider,
        coordinates: location.coordinates || '',
        manual: location.manual ?? initial.manual, city: location.city || '', state: location.state || '',
        postalCode: location.postalCode || '', country: location.country || '',
        entered: { ...location, address: row.address },
        session: { id, owner: user }, savedLocation: location }
      if (!item.manual && location.confirmed) {
        // Reuse the user's own text and saved confirmation, never fabricate coordinates.
        item.locationConfirmed = true
        item.address = row.address || ''
      }
      if (item.manual ? !item.address : !location.confirmed) item.step = 1
      else if (!row.photos.length) item.step = Math.min(row.step, 2)
      else if (row.status === 'Outdated') item.step = Math.min(4, row.step)
      else if (row.step === 5) {
        const report = await api('assessments/' + id + '/report')
        if (!report.summary) item.step = 4
        else item.preview = { date: report.assessment_date, status: report.status, summary: report.summary }
      }
      if (!active) return
      revision.current = row.revision
      previous.current = serialize(item)
      setDraft(item)
      setStatus('Saved to account')
    }).catch(e => active && (setStatus("Unable to open assessment"), setError(e.message)))
    return () => { active = false }
  }, [id])

  const payload = draft && serialize(draft)
  useEffect(() => {
    pending.current = null
    if (!payload) return
    if (payload === previous.current) { setStatus(error ? "Save failed" : "Saved to account"); return }
    setStatus('Saving...')
    let sent = false
    function persist() {
      if (sent) return
      sent = true
      previous.current = payload
      queue.current = queue.current.then(async () => {
        const row = await api(path, 'PATCH', { ...JSON.parse(payload), revision: revision.current })
        revision.current = row.revision
        if (previous.current === payload) { setStatus('Saved to account'); setError('') }
      }).catch(e => { setStatus('Save failed'); setError(e.message) })
    }
    const timer = setTimeout(persist, 350)
    function flush() { clearTimeout(timer); persist() }
    pending.current = flush
    return () => clearTimeout(timer)
  }, [payload])

  async function saveAssessment() {
    pending.current?.()
    await queue.current
    const stored = await api(path)
    if (stored.archived || stored.step !== 5 || stored.revision !== revision.current) {
      throw new Error('Could not confirm the latest assessment. Reload before continuing.')
    }
  }

  function updateAssessment(updates) {
    setDraft(old => ({ ...old, ...updates, ...(updates.photos ? { report: null, preview: null } : {}) }))
  }
  return <>
    <div className="workspace-strip"><Link to="/history">Report history</Link>
      <span role="status">{draft?.busy ? 'Saving evidence...' : draft?.photos.some(p => p.dirty) ? 'Photo edits pending' : status}</span>
      <span>{user}</span></div>
    {error && <p role="alert" className="workspace-strip">{error} <button onClick={() => window.location.reload()}>Reload</button></p>}
    {draft?.savedLocation?.confirmed && !draft.location && !draft.manual && <p className="workspace-strip">Previously confirmed marker. Return to Location to refresh the map.</p>}
    {draft && <Assessment saveAssessment={saveAssessment} assessment={draft} updateAssessment={updateAssessment} />}
  </>
}
