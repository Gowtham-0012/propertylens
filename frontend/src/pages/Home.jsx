import { Link } from 'react-router-dom'
import {
  ArrowDown, ArrowRight, ArrowUpRight, ClipboardCheck, FileSearch, House, ImagePlus,
  MapPin, ShieldCheck, Sparkles, Wrench,
} from 'lucide-react'

const workflow = [
  { number: '01', title: 'Locate property', body: 'Start with the address and build a clear property record.', icon: MapPin },
  { number: '02', title: 'Upload photos', body: 'Add focused photographs of the areas you want to assess.', icon: ImagePlus },
  { number: '03', title: 'AI analysis', body: 'AI-assisted observations will be prepared from your evidence.', icon: Sparkles },
  { number: '04', title: 'Review report', body: 'Review, edit and verify each finding before sharing.', icon: ClipboardCheck },
  { number: '05', title: 'Export', body: 'Create a useful report for your records and next steps.', icon: FileSearch },
]

const categories = ['Roof & exterior', 'Walls & structure', 'Living spaces', 'Kitchen & bathrooms', 'Flooring', 'Electrical & plumbing', 'Visible defects']

const audiences = [
  { title: 'Property inspectors', description: 'Organize visual evidence and prepare a structured starting point for on-site verification.', icon: ClipboardCheck },
  { title: 'Real estate professionals', description: 'Bring property observations into a clear, consistent format for client conversations.', icon: House },
  { title: 'Property managers', description: 'Keep condition notes and supporting photographs together for property follow-up.', icon: Wrench },
]

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot" /> PROPERTY CONDITION, MADE CLEAR</span>
          <h1>Understand Every Property <em>Beyond Its Appearance.</em></h1>
          <p className="hero-description">
            A thoughtful way to document property condition. Bring photographs and property details together in an evidence-led assessment, with AI assistance designed to support—not replace—professional judgment.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" to="/assessment">
              Start Assessment <ArrowUpRight size={17} />
            </Link>
            <a className="text-link" href="#how-it-works">Explore the process <ArrowDown size={15} /></a>
          </div>
          <div className="hero-note"><ShieldCheck size={16} /> External AI processing requires your consent.</div>
        </div>
        <div className="hero-art" role="img" aria-label="Architectural illustration of a carefully maintained home">
          <div className="art-topline"><span>PROPERTY NOTES</span><span className="art-status"><i /> EVIDENCE FIRST</span></div>
          <div className="house-illustration">
            <div className="illustration-sun" />
            <div className="hill hill-back" />
            <div className="hill hill-front" />
            <div className="house-shadow" />
            <div className="house-roof" />
            <div className="house-body">
              <div className="house-window window-left"><span /><span /></div>
              <div className="house-door"><i /></div>
              <div className="house-window window-right"><span /><span /></div>
            </div>
            <div className="house-wing"><div className="wing-window" /></div>
            <div className="pathway" />
            <div className="shrub shrub-one" /><div className="shrub shrub-two" />
          </div>
          <div className="art-caption">
            <div><span className="caption-kicker">A CLEARER PICTURE</span><strong>Every detail, in context.</strong></div>
            <span className="caption-mark"><ArrowUpRight size={17} /></span>
          </div>
        </div>
      </section>

      <section className="trust-strip" aria-label="Platform principles">
        <span><i /> Evidence-led by design</span><span><i /> Human review at every step</span><span><i /> No unsupported claims</span>
      </section>

      <section className="section section-features">
        <div className="section-intro">
          <span className="eyebrow">A BETTER WAY TO SEE THE DETAILS</span>
          <h2>Clarity for every property conversation.</h2>
          <p>PropertyLens helps turn visual observations into an organized, reviewable assessment—without overstating what a photograph can tell you.</p>
        </div>
        <div className="feature-grid">
          <article className="feature-card"><span className="feature-icon"><MapPin size={20} /></span><h3>One property record</h3><p>Keep the address, photographs and condition notes connected as you work through an assessment.</p></article>
          <article className="feature-card"><span className="feature-icon"><FileSearch size={20} /></span><h3>Structured observations</h3><p>Review key areas with a consistent framework, from exterior finishes to visible defects.</p></article>
          <article className="feature-card"><span className="feature-icon"><ShieldCheck size={20} /></span><h3>Human-led decisions</h3><p>AI assistance is designed as a draft. You remain in control of the report and its conclusions.</p></article>
        </div>
      </section>

      <section className="section workflow-section" id="how-it-works">
        <div className="section-intro section-intro-centered">
          <span className="eyebrow">HOW IT WORKS</span>
          <h2>From first look to useful next steps.</h2>
          <p>A simple workflow that keeps evidence and review at the center.</p>
        </div>
        <div className="workflow-grid">
          {workflow.map(({ number, title, body, icon: Icon }, index) => (
            <article className="workflow-item" key={number}>
              <div className="workflow-icon"><Icon size={20} /><span>{number}</span></div>
              {index < workflow.length - 1 && <div className="workflow-connector" aria-hidden="true" />}
              <h3>{title}</h3><p>{body}</p>
            </article>
          ))}
        </div>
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
            {categories.map((category, index) => <div className="category-row" key={category}><span className="category-index">0{index + 1}</span><span>{category}</span><ArrowUpRight size={15} /></div>)}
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
