import { defaultProvider } from './services/arcgis'
import { api } from './services/library'
import { Account, SavedAssessment, NewSaved } from './components/Workspace'
import './library.css'
import { lazy, Suspense, useEffect, useState } from 'react'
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
  useEffect(() => {
    let active = true
    const check = () => api('auth/me').then(r => active && setUser(r.username)).catch(() => active && setUser(null))
    const clear = () => setUser(null)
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
  }, [])
  const gate = user === undefined ? <p>Checking session...</p> : <Account onUser={setUser} />
  async function logout() {
    await api('auth/logout', 'POST')
    setUser(null)
    setAssessment(initialAssessment)
  }
  const [backendStatus, setBackendStatus] = useState('Checking')
  const [assessment, setAssessment] = useState(initialAssessment)
  const [preferences, setPreferences] = useState({ reduceMotion: false, compactLayout: false })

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

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', preferences.reduceMotion)
    document.documentElement.classList.toggle('compact-layout', preferences.compactLayout)
    return () => document.documentElement.classList.remove('reduce-motion', 'compact-layout')
  }, [preferences])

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
        <Route element={<Layout backendStatus={backendStatus} />}>
          <Route index element={<Home />} />
          <Route
            path="/assessment"
            element={user ? <div className="workspace-strip"><span>{user}</span>
              <NewSaved label="Start Assessment" />
              <Link to="/history">Report history</Link>
            </div> : gate}
          />
          <Route path="/assessment/:id" element={user ? <SavedRoute key={user} user={user} /> : gate} />
          <Route path="/history" element={user ? <History key={user} user={user} logout={logout} /> : gate} />
          <Route path="/about" element={<About />} />
          <Route path="/settings" element={<Settings backendStatus={backendStatus} preferences={preferences} setPreferences={setPreferences} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default function App() {
  return <AppRoutes />
}
