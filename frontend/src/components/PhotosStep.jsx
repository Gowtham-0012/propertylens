import { useEffect, useRef, useState } from 'react'
import { UploadCloud, Trash2 } from 'lucide-react'
import { request, upload } from '../services/photos'
import StepFooter from './StepFooter'

const categories = ['Exterior', 'Roof', 'Exterior walls', 'Interior walls', 'Living room',
  'Bedroom', 'Kitchen', 'Bathroom', 'Ceiling', 'Flooring', 'Doors and windows',
  'Electrical panel', 'Plumbing', 'Visible defects', 'Other']
const accept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'

export function EvidenceImage({ session, photo, full, alt }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let active = true
    let url
    request(session, '/' + photo.id + (full ? '' : '?thumbnail=true'), 'GET', undefined, true)
      .then(blob => {
        if (active) {
          url = URL.createObjectURL(blob)
          setSrc(url)
        }
      }).catch(() => active && setSrc(null))
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [session, photo.id, full])
  if (!src) return <small>{src === null ? 'Preview unavailable' : 'Loading...'}</small>
  return <img src={src} alt={alt || photo.name} />
}

function ReplacePhoto({ disabled, onSelect }) {
  const picker = useRef(null)
  return <>
    <button className="inline-button" disabled={disabled} onClick={() => picker.current.click()}>Replace photo</button>
    <input hidden type="file" ref={picker} disabled={disabled} accept={accept} onChange={e => {
      onSelect(Array.from(e.target.files))
      e.target.value = ''
    }} />
  </>
}

export default function PhotosStep({ assessment, updateAssessment, onBack, onContinue }) {
  const { photos, session, consent, busy } = assessment
  const [dragging, setDragging] = useState(false)
  const [preview, setPreview] = useState(null)
  const [progress, setProgress] = useState(null)
  const input = useRef(null)
  const dialog = useRef(null)

  async function run(action) {
    if (busy) return
    updateAssessment({ busy: true, photoError: '' })
    try {
      await action()
    } catch (error) {
      updateAssessment({ photoError: error.message })
    } finally {
      setProgress(null)
      updateAssessment({ busy: false })
    }
  }

  function add(files, replace) {
    if (!files.length || busy) return
    if (!consent) return updateAssessment({ photoError: 'Confirm permission before uploading.' })
    run(async () => {
      let current = photos
      let draft = session
      const errors = []
      for (const file of files) {
        if (!replace && current.length >= 10) {
          errors.push('Maximum of 10 photographs.')
          break
        }
        try {
          if (!/\.(jpe?g|png|webp)$/i.test(file.name)) throw new Error('Choose JPG, JPEG, PNG or WebP.')
          if (file.size > 10485760) throw new Error('Maximum file size is 10 MB.')
          if (!draft) {
            draft = await request(null, '', 'POST')
            updateAssessment({ session: draft })
          }
          const report = percent => setProgress({ name: file.name, percent })
          report(0)
          const saved = await upload(draft, file, replace, report)
          current = replace ? current.map(p => p.id === replace ? saved : p) : [...current, saved]
          updateAssessment({ photos: current })
        } catch (error) {
          errors.push(file.name + ' - ' + error.message)
        }
      }
      updateAssessment({ photoError: errors.join(' ') })
    })
  }

  function edit(photo, field, value) {
    updateAssessment({ photos: photos.map(p => p === photo ? { ...p, [field]: value, dirty: true } : p) })
  }

  useEffect(() => {
    if (!session?.owner || busy || assessment.photoError || !photos.some(p => p.dirty)) return
    const timer = setTimeout(() => save(), 1200)
    return () => clearTimeout(timer)
  }, [photos, busy, assessment.photoError])

  function save(next) {
    run(async () => {
      for (const { id, category, description, notes, dirty } of photos) {
        if (dirty) await request(session, '/' + id, 'PATCH', { category, description, notes })
      }
      const saved = await request(session)
      updateAssessment({ photos: saved })
      if (!saved.length) throw new Error('Add a processed photograph first.')
      next?.()
    })
  }

  return <div className="step-content">
    <div className="step-title-row"><div><span className="eyebrow">STEP 02 / EVIDENCE</span>
      <h2>Add photographs</h2><p>Choose clear views of the property and any visible defects.</p></div>
      <span className="photo-count">{photos.length}<small> / 10 photos</small></span></div>
    <fieldset disabled={busy}>
      <div className="privacy-box">
        <strong>Private evidence</strong>
        <p>Photographs may contain sensitive information. Avoid faces, personal documents and unnecessary private details.
          {session?.owner ? 'Saved photos and previous versions remain in your account until you delete the assessment.' : 'Guest photos expire after 24 hours of inactivity.'} Only separately authorized analysis sends optimized photos, evidence IDs, categories and descriptions to Google Gemini.</p>
        <label><input type="checkbox" checked={!!consent} onChange={e => updateAssessment({ consent: e.target.checked, photoError: '' })} /> I have permission to upload these photographs.</label>
      </div>
      <div className={'dropzone' + (dragging ? ' dragging' : '')}
        onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); add(Array.from(e.dataTransfer.files)) }}>
        <input hidden ref={input} disabled={!consent} type="file" accept={accept} multiple
          onChange={e => { add(Array.from(e.target.files)); e.target.value = '' }} />
        <span className="dropzone-icon"><UploadCloud size={22} /></span>
        <strong>Drag photographs here</strong>
        <button className="inline-button" disabled={!consent} onClick={() => input.current.click()}>Browse files</button>
        <small>JPG, JPEG, PNG or WebP · 10 MB each · 10 images maximum</small>
      </div>
      {progress && <div role="status" className="privacy-box">{progress.name} · {progress.percent === 100 ? 'Processing...' : progress.percent + '%'}
        <progress aria-label="Uploading photograph" value={progress.percent} max="100" /></div>}
      {assessment.photoError && <div className="upload-error" role="alert">{assessment.photoError}
        <p>Check the file and your connection, then retry. Successfully uploaded photos are listed below.</p>
        <button className="inline-button" onClick={() => updateAssessment({ photoError: '' })}>Dismiss</button>
      </div>}
      <div className="photo-grid">
        {photos.map(p => <article key={p.id} className="photo-card">
          <div className="photo-preview">
            <button className="zoom" aria-label={'Enlarge ' + p.name} onClick={() => { setPreview(p); dialog.current.showModal() }}>
              <EvidenceImage session={session} photo={p} />
            </button>
            <button className="photo-remove" aria-label={'Remove ' + p.name} onClick={() => run(async () => {
              await request(session, '/' + p.id, 'DELETE')
              updateAssessment({ photos: photos.filter(other => other !== p) })
            })}><Trash2 size={16} /></button>
          </div>
          <div className="evidence-fields">
            <strong>{p.evidence_id} · Processed</strong>
            <span>{p.name} · {p.width} × {p.height}</span>
            <label className="field-label">Category<select value={p.category} onChange={e => edit(p, 'category', e.target.value)}>
              {categories.map(c => <option key={c}>{c}</option>)}</select></label>
            <label className="field-label">Description<input maxLength={500} value={p.description} onChange={e => edit(p, 'description', e.target.value)} /></label>
            <label className="field-label">Inspection notes<textarea maxLength={1500} rows="2" value={p.notes} onChange={e => edit(p, 'notes', e.target.value)} /></label>
            <ReplacePhoto disabled={!consent} onSelect={files => add(files, p.id)} />
          </div>
        </article>)}
      </div>
      {photos.some(p => p.dirty) && <button className="button button-outline" onClick={() => save()}>Save details</button>}
    </fieldset>
    <dialog ref={dialog} onClose={() => setPreview(null)} aria-label="Enlarged photograph">
      <button className="button button-outline" onClick={() => dialog.current.close()}>Close</button>
      {preview && <EvidenceImage session={session} photo={preview} full />}
    </dialog>
    <p className="photo-empty">{photos.length ? 'Continue saves all details. Replacing a photo creates new evidence and clears its annotations.' : 'Add at least one processed photograph to continue.'}</p>
    <StepFooter backDisabled={busy} onBack={() => photos.some(p => p.dirty) ? save(onBack) : onBack()} onContinue={() => save(onContinue)} continueDisabled={busy || !photos.some(p => p.status === 'processed')} />
  </div>
}
