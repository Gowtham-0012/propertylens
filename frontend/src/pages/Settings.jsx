import { key as arcKey, defaultProvider } from '../services/arcgis'
import { useGeminiStatus } from '../components/Analysis'
import { useEffect, useState } from 'react'
import { Check, ChevronRight, CircleHelp, Eye, KeyRound, Map, ShieldCheck, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader'

function StatusBadge({ children, ready = false }) {
  return <span className={`status-badge${ready ? ' status-ready' : ''}`}><i />{children}</span>
}

export default function Settings({ backendStatus, preferences, setPreferences }) {
  const gemini = useGeminiStatus()
  const [mapsStatus, setMapsStatus] = useState(null)
  const [mapsStatusError, setMapsStatusError] = useState('')
  const toggle = (key) => setPreferences((current) => ({ ...current, [key]: !current[key] }))

  useEffect(() => {
    let active = true
    fetch('/api/maps/status', { signal: AbortSignal.timeout(4000) })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Maps configuration status is unavailable.')
        if (active) setMapsStatus(result)
      })
      .catch((error) => {
        if (active) setMapsStatusError(error.message || 'Maps configuration status is unavailable.')
      })
    return () => { active = false }
  }, [])

  const mapsKeysConfigured = mapsStatus?.server_key_configured && mapsStatus?.browser_key_configured
  const mapsBadge = mapsStatusError ? 'Status unavailable' : mapsStatus
    ? mapsKeysConfigured ? 'Keys configured · not live tested' : 'API keys required'
    : 'Checking…'

  return (
    <div className="content-page settings-page">
      <PageHeader eyebrow="WORKSPACE PREFERENCES" title="Settings" description="Manage integrations, accessibility and privacy for this workspace." />
      <section className="settings-section">
        <div className="settings-section-title"><div><h2>Integrations</h2><p>Default location mode is {defaultProvider}. Key presence does not verify Cloud restrictions or live access.</p></div></div>
        <div className="integration-row"><span className="integration-icon"><Map size={19} /></span><div className="integration-copy"><h3>ArcGIS</h3><p>Temporary map searches and imagery. Street-level imagery unavailable.</p></div><StatusBadge>{arcKey ? 'Key present' : 'Missing key'}</StatusBadge></div>
        <div className="integration-row"><span className="integration-icon"><Map size={19} /></span><div className="integration-copy"><h3>Google Maps</h3><p>{mapsStatusError || (mapsStatus ? `Server key ${mapsStatus.server_key_configured ? 'present' : 'missing'} · browser key ${mapsStatus.browser_key_configured ? 'present' : 'missing'} · map ID ${mapsStatus.map_id_configured ? 'present' : 'demo fallback'}.` : 'Checking local configuration…')}</p></div><StatusBadge>{mapsBadge}</StatusBadge></div>
        <div className="integration-row"><span className="integration-icon"><Sparkles size={19} /></span><div className="integration-copy"><h3>Gemini AI</h3><p>{gemini.model} {gemini.message}</p></div><StatusBadge ready={gemini.configured}>{gemini.configured ? 'Configured' : 'Setup required'}</StatusBadge></div>
        <div className="integration-row"><span className="integration-icon"><ShieldCheck size={19} /></span><div className="integration-copy"><h3>PropertyLens API</h3><p>Backend health endpoint status.</p></div><StatusBadge ready={backendStatus === 'Connected'}>{backendStatus}</StatusBadge></div>
      </section>
      <section className="settings-section preferences-section">
        <div className="settings-section-title"><div><h2>Application preferences</h2><p>Choose how this workspace behaves.</p></div></div>
        <label className="preference-row"><span><strong>Reduce motion</strong><small>Limit decorative transitions and movement.</small></span><button className={`toggle${preferences.reduceMotion ? ' on' : ''}`} role="switch" aria-checked={preferences.reduceMotion} aria-label="Reduce motion" onClick={() => toggle('reduceMotion')} type="button"><i /></button></label>
        <label className="preference-row"><span><strong>Compact assessment layout</strong><small>Reduce spacing in assessment forms while this tab is open.</small></span><button className={`toggle${preferences.compactLayout ? ' on' : ''}`} role="switch" aria-checked={preferences.compactLayout} aria-label="Compact assessment layout" onClick={() => toggle('compactLayout')} type="button"><i /></button></label>
      </section>
      <section className="settings-section privacy-section">
        <div className="settings-section-title"><div><h2>Privacy & security</h2><p>Understand how your data is handled in this phase.</p></div></div>
        <div className="privacy-message"><span className="privacy-icon"><KeyRound size={18} /></span><div><h3>Separate, restricted API keys</h3><p>The server key is never returned to the browser. The browser key is intentionally public and must be restricted by website referrer and allowed APIs. Property addresses and coordinates are sent to the selected map provider when you use location features; only separately authorized analysis sends optimized photos, categories, evidence IDs and descriptions to Gemini.</p></div></div>
        <div className="privacy-link"><span><Eye size={16} /> Read our assessment limitations</span><Link to="/about">About PropertyLens <ChevronRight size={15} /></Link></div>
      </section>
      <div className="settings-saved"><Check size={15} /> Preferences apply to this browser tab only.</div>
      <div className="settings-help"><CircleHelp size={15} /> Manage saved assessments and previous versions in Report History.</div>
    </div>
  )
}
