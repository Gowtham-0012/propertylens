import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowUpRight, House, Menu, X } from 'lucide-react'

const navigation = [
  { label: 'Home', to: '/' },
  { label: 'New Assessment', to: '/assessment' },
  { label: 'Report History', to: '/history' },
  { label: 'About', to: '/about' },
  { label: 'Settings', to: '/settings' },
]

function Brand({ compact = false }) {
  return (
    <Link className="brand" to="/" aria-label="PropertyLens home">
      <span className="brand-mark" aria-hidden="true"><House size={18} strokeWidth={1.8} /></span>
      {!compact && <span>Property<span className="brand-accent">Lens</span></span>}
    </Link>
  )
}

export default function Layout({ backendStatus }) {
  const { pathname } = useLocation()
  useEffect(() => {
    const page = navigation.find(item => item.to === pathname)?.label || 'Assessment'
    const publicPage = pathname === '/' || pathname === '/about'
    document.title = (pathname === '/' ? 'Property condition assessment' : page) + ' | PropertyLens'
    document.querySelector('meta[name="robots"]').content = publicPage ? 'index,follow' : 'noindex,nofollow'
    document.querySelector('meta[name="description"]').content = publicPage
      ? 'Document visible property conditions, review evidence and prepare assessment reports with PropertyLens.'
      : 'Private PropertyLens workspace.'
    setMenuOpen(false)
  }, [pathname])
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <nav className="desktop-nav" aria-label="Main navigation">
            {navigation.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <Link className="button button-primary header-cta" to="/assessment">
            Start Assessment <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="mobile-menu-toggle"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
        {menuOpen && (
          <nav className="mobile-nav" aria-label="Mobile navigation">
            {navigation.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => `mobile-nav-link${isActive ? ' active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </NavLink>
            ))}
            <Link className="button button-primary" to="/assessment" onClick={() => setMenuOpen(false)}>
              Start Assessment <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </nav>
        )}
      </header>
      <main className="page-main" id="content" tabIndex={-1}><Suspense fallback={<p role="status">Loading workspace...</p>}><Outlet /></Suspense></main>
      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Brand />
            <p>A considered view of property condition, grounded in evidence.</p>
          </div>
          <div className="footer-links">
            <Link to="/about">About PropertyLens</Link>
            <Link to="/settings">Privacy & settings</Link>
            <Link to="/assessment">Start an assessment</Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} PropertyLens</span>
          <span className="footer-disclaimer">AI-assisted drafts are not a substitute for a licensed property inspection.</span>
          <span className="backend-indicator"><i className={backendStatus === 'Connected' ? 'indicator-on' : ''} /> API {backendStatus}</span>
        </div>
      </footer>
    </>
  )
}
