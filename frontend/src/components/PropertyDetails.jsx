export default function PropertyDetails({ assessment, updateAssessment }) {
  const google = !assessment.manual && assessment.provider === 'google'
  const field = google ? 'reportAddress' : 'address'
  return <>
    <label className="field-label">Property name
      <input maxLength={150} placeholder="Building or property name" value={assessment.propertyName || ''}
        onChange={e => updateAssessment({ propertyName: e.target.value })} />
    </label>
    <label className="field-label">Property address for the report
      <input maxLength={400} placeholder="Street, city, state, postal code and country" value={assessment[field] || ''}
        onChange={e => updateAssessment({ [field]: e.target.value })} />
    </label>
    <small>Enter details from your own records. Do not copy map results.</small>
  </>
}
