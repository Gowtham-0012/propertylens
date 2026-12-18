import { ArrowLeft, ArrowRight } from 'lucide-react'

export default function StepFooter({
  onBack,
  onContinue,
  continueLabel = 'Continue',
  continueDisabled = false,
}) {
  return (
    <div className="step-footer">
      {onBack
        ? <button type="button" className="button button-outline" onClick={onBack}><ArrowLeft size={16} /> Back</button>
        : <span />}
      <button
        type="button"
        className="button button-primary"
        onClick={onContinue}
        disabled={continueDisabled}
      >
        {continueLabel}<ArrowRight size={16} />
      </button>
    </div>
  )
}
