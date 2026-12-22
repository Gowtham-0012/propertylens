import { defaultProvider } from './services/arcgis'
import { api } from './services/library'
import { Account, SavedAssessment, NewSaved } from './components/Workspace'
import './library.css'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BrowserRouter, useParams, Link, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Home from './pages/Home'
const Assessment = lazy(() => import('./pages/Assessment'))
const History = lazy(() => import('./pages/History'))
const About = lazy(() => import('./pages/About'))
const Settings = lazy(() => import('./pages/Settings'))

const initialAssessment = {
  provider: defaultProvider,
  manual: defaultProvider === 'manual',
  address: '',
  city: '',
  state: '',
  postalCode: '',
  country: '',
  location: null,
  locationConfirmed: false,
  photos: [],
  notes: '',
}

function SavedRoute({ user }) {
  const { id } = useParams()
  return <SavedAssessment key={id} id={id} user={user} initial={initialAssessment} />
}

function AppRoutes() {
  const [user, setUser] = useState(undefined)
  const [expired, setExpired] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const generation = useRef(0)
  function identify(name) {
    generation.current++
    setExpired(false)
    setUnavailable(false)
    setUser(name)
  }
  useEffect(() => {
    let active = true
    const clear = () => {
      generation.current++
      setExpired(true)
      setUser(null)
    }
    async function check() {
      const request = ++generation.current
      try {
        const { username } = await api('auth/me')
        if (!active || generation.current !== request) return
        setUnavailable(false)
        if (username) setExpired(false)
        else if (user) setExpired(true)
        setUser(username)
      } catch {
        if (active && generation.current === request) setUnavailable(true)
      }
    }
    check()
    const timer = setInterval(check, 30000)
    window.addEventListener('session-ended', clear)
    window.addEventListener('focus', check)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('session-ended', clear)
      window.removeEventListener('focus', check)
    }
  }, [user])
  const gate = user === undefined
    ? <div className="workspace-strip" role="status">{unavailable
      ? <>Unable to check your session. <button className="inline-button" onClick={() => window.location.reload()}>Retry</button></>
      : 'Checking your session…'}</div>
    : <Account onUser={identify} expired={expired} />
  async function logout() {
    await api('auth/logout', 'POST')
    identify(null)
    setAssessment(initialAssessment)
  }
  const [backendStatus, setBackendStatus] = useState('Checking')
  const [assessment, setAssessment] = useState(initialAssessment)

  useEffect(() => {
    let active = true
    async function checkHealth() {
      try {
        const response = await fetch('/api/health', { signal: AbortSignal.timeout(4000) })
        const data = await response.json()
        const connected = response.ok && data.service === 'PropertyLens' && data.status === 'ok'
        if (active) setBackendStatus(connected ? 'Connected' : 'Offline')
      } catch {
        if (active) setBackendStatus('Offline')
      }
    }

    checkHealth()
    const timer = window.setInterval(checkHealth, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  const updateAssessment = (updates) => {
    setAssessment(current => {
      const next = { ...current, ...updates }
      if (updates.photos) {
        next.report = null
        next.preview = null
      }
      return next
    })
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout backendStatus={backendStatus} user={user} logout={logout} />}>
          <Route index element={<Home />} />
          <Route
            path="/assessment"
            element={user ? <div className="workspace-strip assessment-start">
              <span className="eyebrow">Property workspace</span>
              <h1>Start a new assessment</h1>
              <p>Signed in as <strong>{user}</strong>. Start a saved draft with the property location, then add photos and review your findings.</p>
              <NewSaved label="Start Assessment" />
              <Link to="/history">Report history</Link>
            </div> : gate}
          />
          <Route path="/assessment/:id" element={user ? <SavedRoute key={user} user={user} /> : gate} />
          <Route path="/history" element={user ? <History key={user} user={user} logout={logout} /> : gate} />
          <Route path="/about" element={<About />} />
          <Route path="/settings" element={<Settings backendStatus={backendStatus} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default function App() {
  return <AppRoutes />
}
