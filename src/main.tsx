import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { ClerkProvider, useAuth } from '@clerk/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import './index.css'
import App from './App.tsx'
import LandingPage from './pages/LandingPage.tsx'
import SignupPage from './pages/SignupPage.tsx'
import LoginPage from './pages/LoginPage.tsx'
import ProfilePage from './pages/ProfilePage.tsx'
import CloudSync from './sync/CloudSync.tsx'
import PlanSync from './billing/PlanSync.tsx'
import SharedSync from './sharing/SharedSync.tsx'

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
if (!PUBLISHABLE_KEY) throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY')

// The old sign-in kept accounts (with plain-text passwords) in this browser. Clerk
// replaces it, so remove them. Tasks ('timeblock-data') move into
// the first account that signs in here (src/sync/CloudSync.tsx).
localStorage.removeItem('timeblock-users')
localStorage.removeItem('timeblock-current-user')

const CLERK_APPEARANCE = { variables: { colorPrimary: '#9333ea' } }

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth()
  if (!isLoaded) return null
  if (!isSignedIn) return <Navigate to="/login" replace />
  return <>{children}</>
}

function ClerkWithRouter({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  return (
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl="/login"
      signUpUrl="/signup"
      afterSignOutUrl="/"
      appearance={CLERK_APPEARANCE}
    >
      {children}
    </ClerkProvider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ClerkWithRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/signup/*" element={<SignupPage />} />
          <Route path="/login/*" element={<LoginPage />} />
          {/* Signed-in pages share one CloudSync, so moving between them keeps saving without reloading */}
          <Route element={<ProtectedRoute><CloudSync><SharedSync><PlanSync><Outlet /></PlanSync></SharedSync></CloudSync></ProtectedRoute>}>
            <Route path="/app" element={<App />} />
            <Route path="/profile/*" element={<ProfilePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <SpeedInsights />
      </ClerkWithRouter>
    </BrowserRouter>
  </StrictMode>,
)
