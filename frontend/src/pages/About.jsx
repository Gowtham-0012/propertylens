import { ArrowRight, BookOpenCheck, Eye, Fingerprint, ShieldCheck, UserRoundCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader'

const principles = [
  { title: 'Evidence before conclusions', body: 'Observations should be traceable to visible evidence. A photograph can provide context, but it does not reveal what is concealed behind surfaces.', icon: Eye },
  { title: 'A consistent method', body: 'A structured review across property areas helps organize what is visible, what needs attention and what cannot be assessed from the available evidence.', icon: BookOpenCheck },
  { title: 'Privacy by intention', body: 'Guest photos expire after 24 hours of inactivity. Saved assessments remain in your account until deleted. Sending evidence to Google Gemini requires separate consent.', icon: Fingerprint },
  { title: 'Professional verification', body: 'AI may miss context or misinterpret a scene. A qualified person should inspect the property and verify any findings before relying on them.', icon: UserRoundCheck },
]

export default function About() {
  return (
    <div className="content-page about-page">
      <PageHeader eyebrow="ABOUT PROPERTYLENS" title="A more considered way to assess what you can see." description="PropertyLens brings property details, visual evidence and structured review into one clear workspace." />
      <section className="about-lead">
        <div className="about-lead-mark"><ShieldCheck size={25} /></div>
        <div><span className="eyebrow">OUR APPROACH</span><h2>AI assistance should support good judgment—not stand in for it.</h2><p>PropertyLens is being built to help people document visible property conditions thoughtfully. The goal is a clear, editable draft with supporting photographs and a direct path to human review.</p></div>
      </section>
      <section className="section about-method">
        <div className="section-intro"><span className="eyebrow">THE METHODOLOGY</span><h2>Observations with the right context.</h2><p>Assessments begin with the property and its evidence. Each area can be recorded with a condition, notes and photographs, while unknown or not-visible conditions remain explicit.</p></div>
        <div className="principle-grid">
          {principles.map(({ title, body, icon: Icon }, index) => <article className="principle-card" key={title}><div className="principle-top"><Icon size={20} /><span>0{index + 1}</span></div><h3>{title}</h3><p>{body}</p></article>)}
        </div>
      </section>
      <section className="limitations-panel">
        <span className="eyebrow">IMPORTANT LIMITATIONS</span>
        <h2>Photographs have limits. So does AI.</h2>
        <p>Image-based assessment cannot confirm structural integrity, diagnose concealed defects, replace code review, or provide a comprehensive inspection. Lighting, image quality, camera angle and missing context may affect observations. Always verify on site and consult an appropriately licensed professional.</p>
        <blockquote>“PropertyLens provides AI-assisted property condition assessment drafts and is not a substitute for a licensed property inspection.”</blockquote>
      </section>
      <div className="about-bottom-link"><span>See how the workflow comes together.</span><Link className="text-link" to="/assessment">Start an assessment <ArrowRight size={15} /></Link></div>
    </div>
  )
}
