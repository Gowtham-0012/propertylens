import { key as arcKey, defaultProvider } from '../services/arcgis'
import { useGeminiStatus } from '../components/Analysis'
import { useLayoutEffect } from 'react'
import { ChevronRight, CircleHelp, Eye, KeyRound, Map, ShieldCheck, Sparkles } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import PageHeader from '../components/PageHeader'

function StatusBadge({ children, ready = false }) {
  return <span className={`status-badge${ready ? ' status-ready' : ''}`}><i />{children}</span>
}

export default function Settings({ backendStatus }) {
  const gemini = useGeminiStatus()
  const { key } = useLocation()

  // A client-side navigation can retain the previous page's scroll position.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [key])

  return (
    <div className="content-page settings-page">
      <PageHeader eyebrow="WORKSPACE" title="Settings" description="Check integration status and review how your data is handled." />
      <section className="settings-section">
        <div className="settings-section-title"><div><h2>Integrations</h2><p>Default location mode is {defaultProvider}. A configured key does not guarantee live access.</p></div></div>
        <div className="integration-row"><span className="integration-icon"><Map size={19} /></span><div className="integration-copy"><h3>ArcGIS</h3><p>Temporary map searches and imagery. Street-level imagery unavailable.</p></div><StatusBadge ready={!!arcKey}>{arcKey ? 'Key present' : 'Missing key'}</StatusBadge></div>
        <div className="integration-row"><span className="integration-icon"><Sparkles size={19} /></span><div className="integration-copy"><h3>Gemini AI</h3><p>{gemini.model} {gemini.message}</p></div><StatusBadge ready={gemini.configured}>{gemini.configured == null ? (gemini.message.startsWith('Checking') ? 'Checking' : 'Unavailable') : gemini.configured ? 'Configured' : 'Setup required'}</StatusBadge></div>
        <div className="integration-row"><span className="integration-icon"><ShieldCheck size={19} /></span><div className="integration-copy"><h3>PropertyLens API</h3><p>Backend health endpoint status.</p></div><StatusBadge ready={backendStatus === 'Connected'}>{backendStatus}</StatusBadge></div>
      </section>
      <section className="settings-section privacy-section">
        <div className="settings-section-title"><div><h2>Privacy & security</h2><p>What stays in your account and what goes to a provider.</p></div></div>
        <div className="privacy-message"><span className="privacy-icon"><KeyRound size={18} /></span><div><h3>API keys and external services</h3><p>The server key is never returned to the browser. The browser key is intentionally public and must be restricted by website referrer and allowed APIs. Property addresses and coordinates are sent to the selected map provider when you use location features; only separately authorized analysis sends optimized photos, categories, evidence IDs and descriptions to Gemini.</p></div></div>
        <div className="privacy-link"><span><Eye size={16} /> Read our assessment limitations</span><Link to="/about">About PropertyLens <ChevronRight size={15} /></Link></div>
      </section>
      <div className="settings-help"><CircleHelp size={18} /> <Link to="/history">Open Report History</Link> to manage assessments and earlier versions.</div>
    </div>
  )
}
