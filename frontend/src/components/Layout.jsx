import { Suspense, useEffect, useRef, useState } from 'react'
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

export default function Layout({ backendStatus, user, logout }) {
  const { pathname, key } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')
  const toggle = useRef(null)
  const menu = useRef(null)
  const main = useRef(null)
  const previous = useRef(key)

  async function signOut() {
    setError('')
    setSigningOut(true)
    try { await logout() }
    catch (e) { setError(e.message) }
    finally { setSigningOut(false) }
  }

  useEffect(() => {
    if (previous.current === key) return
    previous.current = key
    setMenuOpen(false)
    setError('')
    window.scrollTo({ top: 0, behavior: 'instant' })
    main.current.focus({ preventScroll: true })
  }, [key])

  useEffect(() => {
    if (!menuOpen) return
    const breakpoint = window.matchMedia('(min-width: 960px)')
    const close = () => setMenuOpen(false)
    const outside = event => {
      if (!menu.current?.contains(event.target) && !toggle.current?.contains(event.target)) close()
    }
    const escape = event => {
      if (event.key === 'Escape') {
        close()
        toggle.current.focus()
      }
    }
    menu.current.querySelector('a').focus()
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    breakpoint.addEventListener('change', close)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      breakpoint.removeEventListener('change', close)
    }
  }, [menuOpen])

  useEffect(() => {
    const page = navigation.find(item => item.to === pathname)?.label || 'Assessment'
    const publicPage = pathname === '/' || pathname === '/about'
    document.title = (pathname === '/' ? 'Property condition assessment' : page) + ' | PropertyLens'
    document.querySelector('meta[name="robots"]').content = publicPage ? 'index,follow' : 'noindex,nofollow'
    document.querySelector('meta[name="description"]').content = publicPage
      ? 'Document visible property conditions, review evidence and prepare assessment reports with PropertyLens.'
      : 'Private PropertyLens workspace.'
  }, [pathname])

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
            className="mobile-menu-toggle" ref={toggle} aria-controls={menuOpen ? 'mobile-navigation' : undefined}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
        {menuOpen && (
          <nav className="mobile-nav" id="mobile-navigation" ref={menu} aria-label="Mobile navigation">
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
      <main ref={main} className="page-main" id="content" tabIndex={-1}><Suspense fallback={<p role="status">Loading workspace...</p>}><Outlet /></Suspense></main>
      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Brand />
            <p>A field record for property inspections.</p>
          </div>
          <div className="footer-links">
            <Link to="/about">About PropertyLens</Link>
            <Link to="/settings">Privacy & settings</Link>
            <Link to="/assessment">Start an assessment</Link>
            {user ? <>
              <Link to="/history" className="account-link">Signed in as {user}</Link>
              {pathname !== '/history' && <button className="inline-button" disabled={signingOut} aria-busy={signingOut} onClick={signOut}>Sign out</button>}
            </> : user === null && <Link to="/history">Account access</Link>}
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} PropertyLens</span>
          <span className="footer-disclaimer">A PropertyLens report is not a substitute for a licensed property inspection.</span>
          <span className="backend-indicator"><i className={backendStatus === 'Connected' ? 'indicator-on' : ''} /> API {backendStatus}</span>
        </div>
      </footer>
    </>
  )
}
