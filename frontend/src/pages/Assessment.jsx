import PropertyDetails from '../components/PropertyDetails'
import { Link } from 'react-router-dom'
import ArcLocation from '../components/ArcLocation'
import Downloads from '../components/Downloads'
import ReviewStep from '../components/Review'
import { AnalysisPanel } from '../components/Analysis'
import PhotosStep, { EvidenceImage } from '../components/PhotosStep'
import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle, Check, Download, FileJson,
  FileText, ImagePlus, MapPin, Printer, RotateCcw, Sparkles,
} from 'lucide-react'
import PageHeader from '../components/PageHeader'
import StepFooter from '../components/StepFooter'
import LocationStep from '../components/LocationStep'

const steps = [
  { title: 'Property location', caption: 'Start with the address' },
  { title: 'Photographs', caption: 'Add visual evidence' },
  { title: 'AI analysis', caption: 'Review the evidence' },
  { title: 'Review report', caption: 'Edit your assessment' },
  { title: 'Export report', caption: 'Prepare to share' },
]

function StepNavigation({ current, onSelect, pending }) {
  return (
    <nav className="assessment-steps" aria-label="Assessment steps">
      {steps.map((step, index) => (
        <button
          key={step.title}
          aria-label={`Step ${index + 1}: ${step.title}`}
          type="button"
          className={`assessment-step${current === index + 1 ? ' current' : ''}${current > index + 1 ? ' complete' : ''}`}
          aria-current={current === index + 1 ? 'step' : undefined}
          disabled={pending || index + 1 >= current}
          onClick={() => onSelect(index + 1)}
        >
          <span className="step-number">{current > index + 1 ? <Check size={14} /> : `0${index + 1}`}</span>
          <span className="step-label"><strong>{step.title}</strong><small>{step.caption}</small></span>
        </button>
      ))}
    </nav>
  )
}

function manualLabel(assessment) {
  return assessment.manual ? 'Manual (unverified) / ' : ''
}

function AnalysisStep({ assessment, updateAssessment, onBack, onContinue }) {
  const address = [assessment.address, assessment.city, assessment.state, assessment.postalCode, assessment.country].filter(Boolean).join(', ')
  return (
    <div className="step-content">
      <div className="step-title-row"><div><span className="eyebrow">STEP 03 / ANALYSIS</span><h2>Review before analysis</h2><p>Check the property record and the photographs selected for this assessment.</p></div><span className="step-title-icon"><SparkleIcon /></span></div>
      <AnalysisPanel assessment={assessment} updateAssessment={updateAssessment} onBack={onBack} onContinue={onContinue}>
        <section className="summary-card">
          <span className="card-overline">PROPERTY SUMMARY</span>
          <h3>{assessment.location?.formatted_address || address}</h3>
          <div className="summary-facts">
            <span><MapPin size={15} />{assessment.location
              ? (assessment.location.manually_adjusted ? 'Adjusted marker' : assessment.provider==='arcgis' ? 'ArcGIS' : 'Google Maps') +
                ' / ' + assessment.location.latitude.toFixed(6) + ', ' + assessment.location.longitude.toFixed(6)
              : assessment.manual ? 'Manual address (unverified)' : 'Previously confirmed map marker'}</span>
            <span><ImagePlus size={15} />{assessment.photos.length} photograph{assessment.photos.length === 1 ? '' : 's'}</span>
          </div>
          <div className="summary-divider" />
          <span className="card-overline">EVIDENCE FOR GEMINI</span>
          <div className="analysis-photo-strip evidence-manifest">
            {assessment.photos.map(photo => <figure key={photo.id}>
              <EvidenceImage session={assessment.session} photo={photo} alt={photo.evidence_id} />
              <figcaption><strong>{photo.evidence_id} / {photo.category}</strong>
                <p>{photo.description || 'No description'}</p>
              </figcaption>
            </figure>)}
          </div>
          <p className="photo-empty">Gemini does not receive the address, filenames or inspection notes during analysis.</p>
        </section>
      </AnalysisPanel>
    </div>
  )
}

function SparkleIcon() {
  return <Sparkles size={17} aria-hidden="true" />
}

function ExportStep({assessment,onBack,saveAssessment}) {
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  async function save() {
    setSaving(true)
    setMessage('')
    try {
      await saveAssessment()
      setMessage('Report saved successfully')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setSaving(false)
    }
  }
  return <div className="step-content">
    <span className="eyebrow">STEP 05 / EXPORT</span>
    <h2>Report preview</h2>
    <Downloads session={assessment.session} preview />
    {saveAssessment && <>
      <div className="workspace-strip">
        <button className="button button-primary" aria-busy={saving} disabled={saving} onClick={save}>Save Assessment</button>
        <Link className="button button-outline" to="/history">View Report History</Link>
      </div>
      {message && <p role="status">{message}</p>}
    </>}
    <p>Keep downloaded copies private. Use the PDF for printing.</p>
    <button className="button button-outline" onClick={onBack}>Back</button>
  </div>
}

export default function Assessment({ assessment, updateAssessment, saveAssessment }) {
  const [currentStep, setLocalStep] = useState(assessment.step || 1)
  const stage = useRef(null)
  const previousStep = useRef(currentStep)
  useEffect(() => {
    if (previousStep.current !== currentStep) stage.current.focus({ preventScroll: true })
    previousStep.current = currentStep
  }, [currentStep])
  function setCurrentStep(step) {
    setLocalStep(step)
    if (assessment.session?.owner) updateAssessment({ step })
  }
  const [stepError, setStepError] = useState('')

  const [reviewPending, setReviewPending] = useState(false)
  const pending = assessment.busy || reviewPending || assessment.photos.some(photo => photo.dirty)
  const manual = assessment.manual

  const provider = manual ? 'manual' : assessment.provider
  const pair = (assessment.coordinates || '').split(',')
  const valid = !assessment.coordinates || (pair.length===2 && pair.every((v,i)=>
    v.trim() && Number.isFinite(Number(v)) && Math.abs(Number(v))<=(i?180:90) && !/[^0-9.+ -]/.test(v)))
  function choose(next) {
    if (provider===next) return
    const address = provider==='google' ? assessment.entered?.address || '' : assessment.address
    setStepError('')
    updateAssessment({provider:next,manual:next==='manual',address,entered:{address},
      city:'',state:'',postalCode:'',country:'',location:null,locationConfirmed:false,savedLocation:null})
  }
  function nextFromLocation() {
    if ((provider!=="arcgis" && !assessment.address.trim()) || (manual && !valid) || (!manual && !assessment.location)) {
      setStepError('Resolve the full property address before continuing.')
      return
    }
    if (provider==='arcgis') updateAssessment({locationConfirmed:true})
    else if (!manual && !assessment.locationConfirmed) {
      setStepError('Confirm the property marker before continuing.')
      return
    }
    setStepError('')
    setCurrentStep(2)
    window.scrollTo({ top: 0 })
  }

  function goTo(step) {
    setStepError('')
    setCurrentStep(step)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="content-page assessment-page">
      <PageHeader eyebrow="PROPERTY WORKSPACE" title={assessment.propertyName || 'Property assessment'} description="Create an evidence-led record of a property's visible condition." />
      <div className="assessment-grid">
      <StepNavigation current={currentStep} pending={pending} onSelect={goTo} />
      <div className="assessment-stage" ref={stage} tabIndex={-1} role="region" aria-label={steps[currentStep - 1].title}>
      {stepError && <p role="alert" className="step-error"><AlertCircle size={16} />{stepError}</p>}
      <div className="assessment-panel">
        <div hidden={currentStep !== 1}>
          {provider!=='arcgis' && <button className="location-link" onClick={()=>choose('arcgis')}>Back to map</button>}
          {manual ? <div className="step-content">
            <div className="step-title-row"><div><span className="eyebrow">STEP 01 / MANUAL ENTRY</span>
              <h2>Where is the property?</h2><p>No map requests. Only enter information from your own records.</p></div></div>
            <PropertyDetails assessment={assessment} updateAssessment={updateAssessment} />
            <label className="field-label">Your own coordinates (optional)
              <input maxLength={50} value={assessment.coordinates || ''} placeholder="Latitude, longitude" onChange={e=>updateAssessment({coordinates:e.target.value})}/>
            </label>
            {!valid && <p role="alert">Enter latitude from -90 to 90 and longitude from -180 to 180, separated by a comma.</p>}
            <StepFooter onContinue={nextFromLocation} continueDisabled={!assessment.address.trim() || !valid} />
          </div> : provider==='arcgis' ? currentStep===1 && <ArcLocation onManual={()=>choose('manual')} assessment={assessment} updateAssessment={updateAssessment} onContinue={nextFromLocation}/>
          : (currentStep === 1 || assessment.location) && <LocationStep
            assessment={assessment}
            updateAssessment={updateAssessment}
            onContinue={nextFromLocation}
          />}
        </div>
        {currentStep === 2 && <PhotosStep assessment={assessment} updateAssessment={updateAssessment} onBack={() => goTo(1)} onContinue={() => goTo(3)} />}
        {currentStep === 3 && <AnalysisStep assessment={assessment} updateAssessment={updateAssessment} onBack={() => goTo(2)} onContinue={() => goTo(4)} />}
        {currentStep === 4 && <ReviewStep onPending={setReviewPending} assessment={assessment} updateAssessment={updateAssessment} onBack={() => goTo(3)} onContinue={() => goTo(5)} />}
        {currentStep === 5 && <ExportStep saveAssessment={saveAssessment} assessment={assessment} onBack={() => goTo(4)} />}
      </div>
      </div>
      </div>
      <p className="assessment-footnote">{assessment.session?.owner
        ? 'Saved to your account until deletion. Earlier versions retain removed evidence.'
        : 'Temporary draft. Refreshing clears access. Guest photos expire after 24 hours of inactivity.'}</p>
    </div>
  )
}
