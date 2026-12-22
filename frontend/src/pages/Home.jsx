import { useState } from 'react'
import house from '../assets/field-house-720.webp'
import largeHouse from '../assets/field-house-1440.webp'
import './Home.css'
import { Link } from 'react-router-dom'
import {
  ArrowDown, ArrowRight, ArrowUpRight, ClipboardCheck, FileSearch, House, ImagePlus,
  MapPin, ShieldCheck, Sparkles, Wrench,
} from 'lucide-react'

const workflow = [
  { number: '01', title: 'Locate property', body: 'Start with the address and build a clear property record.', icon: MapPin },
  { number: '02', title: 'Upload photos', body: 'Add focused photographs of the areas you want to assess.', icon: ImagePlus },
  { number: '03', title: 'AI analysis', body: 'Review manually or give consent to send selected evidence to Gemini for a draft.', icon: Sparkles },
  { number: '04', title: 'Review report', body: 'Review, edit and verify each finding before sharing.', icon: ClipboardCheck },
  { number: '05', title: 'Export', body: 'Create a useful report for your records and next steps.', icon: FileSearch },
]

const categories = [
  ['Roof & exterior', 'Include each visible slope, gutter and downpipe. Note any obscured areas.'],
  ['Walls & structure', 'Pair a wide view of the wall with details of cracks or staining.'],
  ['Living spaces', 'Capture room layout and the condition of ceilings and finishes.'],
  ['Kitchen & bathrooms', 'Include wet areas, fixtures and visible joints.'],
  ['Flooring', 'Show surface wear and transitions between rooms.'],
  ['Electrical & plumbing', 'Document visible fittings without opening covers or disturbing equipment.'],
  ['Visible defects', 'Include a wider view for location and a close view for detail.'],
]

const audiences = [
  { title: 'Property inspectors', description: 'Organize visual evidence and prepare a structured starting point for on-site verification.', icon: ClipboardCheck },
  { title: 'Real estate professionals', description: 'Bring property observations into a clear, consistent format for client conversations.', icon: House },
  { title: 'Property managers', description: 'Keep condition notes and supporting photographs together for property follow-up.', icon: Wrench },
]

const notes = [
  ['Roof line', 'The front gable is visible. The rear slope is outside the frame.', 27, 36],
  ['Front windows', 'White trim frames the windows. A closer view would show the seals.', 67, 45],
  ['Entrance', 'The porch shelters the front door. The threshold is in shadow.', 55, 66],
]

function SampleFile() {
  const [selected, select] = useState(0)
  return <figure className="sample-file">
    <div className="sample-label"><span className="eyebrow">Sample property file</span>Exterior survey</div>
    <div className="sample-image">
      <img src={house} srcSet={house + ' 720w, ' + largeHouse + ' 1440w'} sizes="(max-width: 800px) 100vw, 50vw"
        width="720" height="480" alt="White house with a dark gabled roof and a shaded porch" />
      {notes.map(([title, , x, y], i) => <button key={title} style={{left: x + '%', top: y + '%'}}
        aria-pressed={selected === i} aria-label={`${i + 1}. ${title}`} onClick={() => select(i)}>{i + 1}</button>)}
      <span>Fig. 0{selected + 1} / Front elevation</span>
    </div>
    <figcaption>
      <div aria-live="polite"><strong>{notes[selected][0]}</strong>{notes[selected][1]}</div>
      <button aria-label="Next sample observation" onClick={() => select((selected + 1) % notes.length)}><ArrowRight /></button>
    </figcaption>
    <details><summary>All sample observations</summary>
      <ol>{notes.map(([title, body]) => <li key={title}><b>{title}</b> — {body}</li>)}</ol>
    </details>
  </figure>
}

export default function Home() {
  const [step, choose] = useState(0)
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">The property condition workspace</span>
          <h1>See the property.<br /><em>Keep the evidence.</em></h1>
          <p className="hero-description">Bring site photos, condition notes, and property details together in a report you can review before you share.</p>
          <div className="hero-actions">
            <Link className="button button-primary" to="/assessment">Start an assessment <ArrowRight size={17} /></Link>
            <a className="text-link" href="#how-it-works">See how it works <ArrowDown size={15} /></a>
          </div>
          <div className="hero-note"><ShieldCheck size={18} /> Based on what you can see. Reviewed by you.</div>
        </div>
        <SampleFile />
      </section>
      <section className="record-band" aria-label="Platform principles">
        <article><MapPin /><h2>One property record</h2>Keep the address, photos and notes together.</article>
        <article><ImagePlus /><h2>Photos with context</h2>Connect each observation to the view that supports it.</article>
        <article><ShieldCheck /><h2>Your judgment comes first</h2>AI requires consent. You review every draft.</article>
      </section>
      <section className="section" id="how-it-works">
        <span className="eyebrow">How it works</span>
        <h2>From the first photo to the final report.</h2>
        <div className="process-steps">
          {workflow.map(({ number, title, icon: Icon }, i) => <button key={number} aria-pressed={i === step} onClick={() => choose(i)}>
            <Icon size={20} />{number} · {title}
          </button>)}
        </div>
        <p aria-live="polite">{workflow[step].body}</p>
      </section>

      <section className="section categories-section">
        <div className="category-panel">
          <div className="category-copy">
            <span className="eyebrow">ASSESSMENT CATEGORIES</span>
            <h2>Look closer, area by area.</h2>
            <p>Build a more complete visual record across the areas that matter to your visit.</p>
            <Link className="text-link" to="/assessment">Explore the assessment <ArrowRight size={15} /></Link>
          </div>
          <div className="category-list">
            {categories.map(([category, tip], index) => <details key={category}><summary className="category-row"><span className="category-index">0{index + 1}</span><span>{category}</span><ArrowDown size={15} /></summary><p>{tip}</p></details>)}
          </div>
        </div>
      </section>

      <section className="section audience-section">
        <div className="section-intro">
          <span className="eyebrow">MADE FOR PROPERTY PROFESSIONALS</span>
          <h2>Useful context for the people who care for places.</h2>
        </div>
        <div className="audience-grid">
          {audiences.map(({ title, description, icon: Icon }) => <article className="audience-card" key={title}><Icon size={21} /><h3>{title}</h3><p>{description}</p></article>)}
        </div>
      </section>

      <section className="closing-cta">
        <div><span className="eyebrow">START WITH WHAT YOU CAN SEE</span><h2>Make your next assessment more considered.</h2></div>
        <Link className="button button-light button-large" to="/assessment">Start Assessment <ArrowUpRight size={17} /></Link>
      </section>
    </>
  )
}
