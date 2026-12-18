import { useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import StepFooter from './StepFooter'
import { EvidenceImage } from './PhotosStep'

const stages = {
  queued: 'Waiting for a worker',
  analyzing: 'Requesting Gemini analysis',
  retrying: 'Retrying after a temporary failure',
  validating: 'Checking structure and evidence references',
}

async function api(session, suffix = '', body) {
  const path = session ? '/api/assessments/' + session.id + '/analysis' + suffix : '/api/gemini/status'
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: session ? { ...(session.token ? { Authorization: 'Bearer ' + session.token } : {}), 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(15000),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Check the analysis request.')
  return data
}

export function useGeminiStatus() {
  const [config, setConfig] = useState({ message: 'Checking configuration...' })
  useEffect(() => {
    let active = true
    api().then(value => active && setConfig(value))
      .catch(() => active && setConfig({ message: 'Cannot reach the configuration service.' }))
    return () => { active = false }
  }, [])
  return config
}

function Summary({ report }) {
  return <section className="ai-summary">
    <span className="eyebrow">AI-GENERATED · PRELIMINARY</span>
    <h3>Visible condition summary</h3>
    <p>{report.summary}</p>
    <p><strong>Coverage limits</strong> · {report.coverage_limitations.join(' ')}</p>
    {report.not_visible.length > 0 && <p><strong>Not visible</strong> · {report.not_visible.join(', ')}</p>}
    <p><strong>Suggested next steps</strong> · {report.general_recommendations.join(' ')}</p>
    <small>{report.model_version} · {new Date(report.analyzed_at).toLocaleString()} · {report.photo_count} photos · {report.observations.length} observations</small>
    <p>AI can make mistakes. Confidence is an uncalibrated estimate. This is not a certified inspection. Verify findings on site.</p>
  </section>
}

export function AnalysisPanel({ assessment, updateAssessment, onBack, onContinue, children }) {
  const config = useGeminiStatus()
  const { session, report } = assessment
  const [job, setJob] = useState({})
  const [consent, setConsent] = useState(false)
  const [problem, setProblem] = useState('')
  const [pending, setPending] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    let active = true
    let timer
    async function poll() {
      try {
        const next = await api(session)
        if (!active) return
        const matches = next.manifest && Object.keys(next.manifest).length === assessment.photos.length &&
          assessment.photos.every(photo => {
            const label = next.manifest[photo.id]
            return label && label[0] === photo.evidence_id && label[1] === photo.category && label[2] === photo.description
          })
        if (!matches) throw new Error('Evidence changed. Go back to Photographs and continue again.')
        if (next.status === 'completed') {
          const saved = await api(session, '/result')
          if (!active) return
          if (saved.evidence_version !== next.evidence_version || saved.assessment_id !== session.id)
            throw new Error('Evidence changed. Return to photographs.')
          updateAssessment({ report: saved })
        }
        setJob(next)
        setProblem('')
        if (stages[next.status]) timer = setTimeout(poll, 1500)
      } catch (error) {
        if (active) {
          setConsent(false)
          setProblem(error.message)
        }
      }
    }
    poll()
    return () => { mounted.current = active = false; clearTimeout(timer) }
  }, [session, refresh])

  async function start() {
    if (!consent || pending) return
    setPending(true)
    setConsent(false)
    try {
      const next = await api(session, '', { consent: true, evidence_version: job.evidence_version })
      if (mounted.current) {
        setJob(next)
        setRefresh(n => n + 1)
      }
    } catch (error) {
      if (mounted.current) setProblem(error.message)
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  const busy = pending || Boolean(stages[job.status])
  const complete = job.status === 'completed' && report && !problem
  return <>
    <div className="analysis-grid">
    {children}
    <section className="ai-panel">
      <span className="eyebrow">GOOGLE GEMINI</span>
      <h3>{config.model || 'Photo analysis'}</h3>
      <small>{config.message}</small>
      {problem ? <>
        <p role="alert">{problem}</p>
        <button className="button button-outline" onClick={() => setRefresh(n => n + 1)}>Refresh status</button>
      </> : busy ? <p role="status">{pending ? 'Submitting request...' : stages[job.status]}</p>
        : complete ? <p role="status">Analysis complete · Evidence references checked</p>
        : <>
          {job.error && <p role="alert">{job.error}</p>}
          {job.status === 'outdated' && <p>Evidence changed. Earlier results are no longer available.</p>}
          <p>Google receives optimized photos, evidence IDs, categories and descriptions. Exclude personal, confidential and client-sensitive content. Unpaid services may use submissions for improvement and human review.</p>
          <p>Check your account terms and costs first. Requests and retries may incur charges.</p>
          <label><input type="checkbox" checked={consent} disabled={!config.configured || !job.evidence_version}
            onChange={e => setConsent(e.target.checked)} /> I have permission and authorize external Gemini processing of this evidence.</label>
          <button className="button button-primary" disabled={!consent || !config.configured || !job.evidence_version} onClick={start}>
            <Sparkles size={16} /> {job.status === 'failed' ? 'Retry analysis' : 'Run AI Analysis'}
          </button>
        </>}
    </section>
    </div>
    {complete && <Summary report={report} />}
    <StepFooter onBack={onBack} onContinue={onContinue} continueDisabled={busy || !job.status || !!problem}
      continueLabel={complete ? 'Review assessment' : 'Review manually'} />
  </>
}
