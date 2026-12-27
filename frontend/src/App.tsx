import { settings } from './lib/server'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import AccountPage from './pages/AccountPage'
import CredentialsPage from './pages/CredentialsPage'
import EmailPage from './pages/EmailPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import { morph } from './lib/motion'
import { sampleEmail, type AccountApi, type Role } from './lib/account'

const routes = ['sign-in', 'sign-up', 'client-sign-up', 'forgot-password', 'verify-email', 'reset-password', 'credentials'] as const
type Route = typeof routes[number]
const titles: Record<Route, string> = {
  'sign-in': 'Sign in',
  'sign-up': 'Freelancer sign up',
  'client-sign-up': 'Client sign up',
  'forgot-password': 'Reset password',
  'verify-email': 'Verify email',
  'reset-password': 'New password',
  credentials: 'Verify credentials',
}

function currentRoute(): Route {
  const hash = window.location.hash.slice(1)
  if (settings.csrf) {
    if (settings.screen === 'credentials' || settings.screen === 'verify-email' || settings.screen === 'reset-password') return settings.screen
    if (hash === 'sign-up' || hash === 'client-sign-up') {
      const roles = settings.roles?.split(',') ?? []
      if (roles.includes(hash)) return hash
      return roles.includes('client-sign-up') ? 'client-sign-up' : roles.includes('sign-up') ? 'sign-up' : 'sign-in'
    }
    if (hash === 'sign-in' || hash === 'forgot-password') return hash
    return settings.screen as Route
  }
  return routes.find(route => route === hash) ?? 'sign-in'
}

export default function App({ api }: { api?: AccountApi }) {
  const [location, setLocation] = useState(() => ({ route: currentRoute(), roleTransition: false }))
  const [registration, setRegistration] = useState<{ email: string; role: Role }>()
  const previous = useRef(location.route)
  const { route, roleTransition } = location

  useEffect(() => {
    function updateRoute() {
      const next = currentRoute(), current = previous.current
      if (current === next) return
      const roleTransition = (current === 'sign-up' && next === 'client-sign-up') || (current === 'client-sign-up' && next === 'sign-up')
      const change = () => setLocation({ route: next, roleTransition })
      // The role switch animates its own parts; between sign-in, sign-up and reset, the card changes shape.
      if (roleTransition) change()
      else morph(() => flushSync(change))
    }
    window.addEventListener('hashchange', updateRoute)
    return () => window.removeEventListener('hashchange', updateRoute)
  }, [])

  useEffect(() => {
    document.title = `${titles[route]} | VeriGig`
    if (previous.current === route) return
    previous.current = route
    if (!roleTransition) window.scrollTo({ top: 0, behavior: 'instant' })
    const target = roleTransition ? 'nav[aria-label="Account type"] [aria-current]' : 'main h1'
    document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
  }, [route, roleTransition])

  if (route === 'credentials') return <CredentialsPage api={api} />
  if (route === 'reset-password') return <ResetPasswordPage />
  if (route === 'verify-email') return <EmailPage api={api} email={settings.email || registration?.email || sampleEmail} role={settings.role === 'client' ? 'client' : registration?.role ?? 'freelancer'} />

  // One page for sign-in, sign-up and reset: what they share (email, Google button) stays in place.
  return <AccountPage page={route} api={api} roleTransition={roleTransition}
    emailDraft={registration && ((route === 'sign-up' && registration.role === 'freelancer') || (route === 'client-sign-up' && registration.role === 'client')) ? registration.email : undefined}
    onRegister={(email, role) => { setRegistration({ email, role }); window.location.hash = 'verify-email' }}
  />
}
