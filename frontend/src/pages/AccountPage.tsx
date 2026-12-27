import { settings } from '../lib/server'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import AuthLayout from '../components/AuthLayout'
import Notification from '../components/Notification'
import TermsDialog, { type TermsKind } from '../components/TermsDialog'
import GoogleButton from '../components/GoogleButton'
import { Checkbox, Feedback, Field, Submit, textLink } from '../components/Controls'
import { useStopped } from '../lib/motion'
import { offlineMessage, type AccountApi, type Role } from '../lib/account'

type Props = {
  page: 'sign-in' | 'sign-up' | 'client-sign-up' | 'forgot-password' | 'reset-password'
  api?: AccountApi
  onRegister: (email: string, role: Role) => void
  roleTransition: boolean
  emailDraft?: string
}

export default function AccountPage({ page, api, onRegister, roleTransition, emailDraft }: Props) {
  const registration = page === 'sign-up' || page === 'client-sign-up'
  const client = page === 'client-sign-up'
  const reset = page === 'forgot-password'
  const role = client ? 'client' : 'freelancer'
  const [password, setPassword] = useState('')
  const minimum = Number(settings.minimum || 8)
  const leaving = useRef(false)
  useStopped(() => { leaving.current = false; setPending(false) })
  const [passwordEdited, setPasswordEdited] = useState(false)
  const [terms, setTerms] = useState<TermsKind | null>(null)
  const [message, setMessage] = useState(page === settings.screen ? settings.message || '' : '')
  const [pending, setPending] = useState(false)
  // Freelancer and client sign-up share this instance: drop the old role's message, keep what was typed.
  const [shownPage, setShownPage] = useState(page)
  if (shownPage !== page) {
    setShownPage(page)
    setMessage('')
    if (!roleTransition) { setPassword(''); setPasswordEdited(false) }
  }
  const names = useRef<Record<string, string>>({})
  const keep = (name: string) => ({ name, defaultValue: names.current[name], onChange: (event: ChangeEvent<HTMLInputElement>) => { names.current[name] = event.target.value } })
  const swap = roleTransition && registration ? `role-swap role-swap-${role}` : ''
  const tabs = ([['sign-up', 'Freelancer'], ['client-sign-up', 'Client']] as const).filter(([target]) => !api || settings.roles?.split(',').includes(target))
  const strength = !passwordEdited ? (api ? 0 : 4) : Math.min(4, Math.floor(password.length / 3))
  const email = emailDraft || ''
  const [enteredEmail, setEnteredEmail] = useState(email)

  async function run(action: () => Promise<void>) {
    if (pending) return
    setMessage('')
    setPending(true)
    try { await action() }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Please try again.') }
    finally { if (!leaving.current) setPending(false) }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const read = (name: string) => String(values.get(name) ?? '').trim()
    void run(async () => {
      if (registration) {
        const name = client ? { fullName: read('fullName'), business: read('business') } : { firstName: read('firstName'), lastName: read('lastName') }
        if (api) await api.register({ ...name, role, email: read('email'), password, confirm: read('confirm'), acceptedTerms: values.has('terms') })
        onRegister(read('email'), role)
      } else if (!api) {
        setMessage(offlineMessage)
      } else if (reset) {
        await api.requestPasswordReset(read('email'))
        setMessage('If the email is registered, a password reset link will be sent.')
      } else {
        const result = await api.signIn({ email: read('email'), password, remember: values.has('remember') })
        if (result.redirectTo) {
          // Keep the button busy until the next page takes over.
          leaving.current = true
          window.location.assign(result.redirectTo)
        }
        else setMessage('Signed in.')
      }
    })
  }

  return (
    <AuthLayout variant={registration ? role : 'sign-in'} roleTransition={roleTransition}>
      <form onSubmit={submit} aria-busy={pending} className={`auth-card flex w-full flex-col rounded-3xl border border-[#efece7] bg-white px-5 shadow-[0_12px_36px_#0d0a1a12] sm:px-9 ${registration ? 'max-w-[460px] gap-[15px] pt-[30px] pb-7' : 'max-w-[444px] gap-[18px] pt-[34px] pb-8'}`}>
        <div key={page} className={`${registration ? 'space-y-1' : 'space-y-1.5'} ${swap}`}>
          <h1 tabIndex={-1} className={`font-extra-face font-extrabold tracking-[-0.7px] ${registration ? 'text-[25px]' : 'text-[26px]'}`}>
            {reset ? 'Reset your password' : registration ? (client ? 'Create your Client account' : 'Create your VeriGig account') : 'Sign in to VeriGig'}
          </h1>
          <p className="text-[13px] leading-[19px] text-muted">
            {reset ? 'Enter your email address to request a password reset code.' : registration ? (client ? 'Create your client account and verify your email to hire with escrow.' : 'Create your account, verify your email, then upload credentials to post skills.') : 'Access your skill offerings, AI matches, escrow contracts & earnings.'}
          </p>
        </div>
        {registration && (
          <>
            <nav aria-label="Account type" className="role-toggle relative flex gap-1 rounded-full bg-paper p-1">
              {tabs.length > 1 && <span aria-hidden="true" className={`role-pill ${client ? 'role-pill-client' : ''} ${roleTransition ? `role-squash-${role}` : ''}`} />}
              {tabs.map(([target, label]) => (
                <a key={target} href={`#${target}`} aria-current={page === target ? 'page' : undefined} className={`relative grid flex-1 place-items-center rounded-full px-2 py-2 text-center text-[13px] max-sm:min-h-11 ${page === target ? `font-semibold-face font-semibold ${tabs.length > 1 ? '' : 'bg-white shadow-[0_2px_6px_#0d0a1a0d]'}` : 'font-medium-face font-medium text-muted hover:text-ink'}`}>{label}</a>
              ))}
            </nav>
            <div key={role} className={`grid gap-3 sm:grid-cols-2 ${swap}`}>
              <Field label={client ? 'Full name' : 'First name'} {...keep(client ? 'fullName' : 'firstName')} autoComplete={client ? 'name' : 'given-name'} placeholder={client ? 'e.g. Juan Dela Cruz' : 'e.g. Juan'} minLength={client ? 5 : 2} maxLength={client ? 101 : 50} required />
              <Field label={client ? 'Business (optional)' : 'Last name'} {...keep(client ? 'business' : 'lastName')} autoComplete={client ? 'organization' : 'family-name'} placeholder={client ? 'e.g. StudioHub PH' : 'e.g. Dela Cruz'} minLength={client ? undefined : 2} maxLength={client ? 120 : 50} required={!client} />
            </div>
          </>
        )}
        <Field type="email" label="Email address" name="email" icon="email" autoComplete="email" placeholder="juan@example.com" minLength={6} maxLength={254} value={enteredEmail} onChange={event => setEnteredEmail(event.target.value)} roomy={!registration} required />
        {!reset && (
          <div className="flex flex-col gap-[5px]">
            <Field key={registration ? 'new' : 'current'} type="password" label="Password" name="password" icon="lock" autoComplete={registration ? 'new-password' : 'current-password'} placeholder={registration ? minimum + '-50: letter, digit, . ! @ ^ ~' : 'Enter your account password'} roomy={!registration} maxLength={50} minLength={registration ? minimum : 8} value={password} onChange={event => { setPasswordEdited(true); setPassword(event.target.value) }} required extra={!registration && <a href="#forgot-password" className={textLink}>Forgot password?</a>} />
            {registration && (
              <div className="space-y-[5px] pt-[3px]" aria-hidden={!passwordEdited || undefined}>
                <div className="flex gap-[5px]" aria-hidden="true">{[1, 2, 3, 4].map(step => <span key={step} className={`h-1 flex-1 rounded-full ${strength >= step ? 'bg-[#10b981]' : 'bg-paper'}`} />)}</div>
                <p className={`font-medium-face text-[11px] font-medium ${strength === 4 ? 'text-[#059669]' : 'text-muted'}`}>{api ? settings.minimum + '-50 characters with a letter, digit and symbol (. ! @ ^ ~)' : strength === 4 ? 'Strong password  ·  12+ characters' : 'Use at least 12 characters'}</p>
              </div>
            )}
          </div>
        )}
        {registration && <Field type="password" label="Repeat password" name="confirm" autoComplete="new-password" icon="lock" placeholder="Repeat your new password" maxLength={50} match={password} required />}
        {!reset && (
          <Checkbox key={registration ? role : 'remember' /* each role has its own terms to accept */} name={registration ? 'terms' : 'remember'} required={registration}>
            <span className={swap}>{registration ? <>I agree to VeriGig&rsquo;s{' '}
              {/* A button inside the label: opening the terms doesn't tick the box. */}
              <button type="button" onClick={event => { event.preventDefault(); event.stopPropagation(); setTerms(client ? 'client' : 'freelancer') }}
                className="font-semibold-face font-semibold text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent">
                {client ? 'Client Terms & Escrow Policy' : 'Terms of Service & Privacy Policy'}</button></> : 'Keep me signed in'}</span>
          </Checkbox>
        )}
        {terms && <TermsDialog kind={terms} onClose={() => setTerms(null)} />}
        <Submit dark={!registration && !reset} pending={pending} waiting={reset ? 'Sending your code…' : registration ? 'Creating your account…' : 'Signing you in…'}>
          <span key={role} className={swap}>{reset ? 'Request password reset' : registration ? (client ? 'Create Client Account & Verify Email →' : 'Create Account & Verify Email →') : 'Sign In'}</span>
        </Submit>
        {!reset && (
            <div className="flex items-center gap-3 font-semibold-face text-[10px] font-semibold tracking-[0.6px] text-[#8a8a9a] before:h-px before:flex-1 before:bg-[#ece8e2] after:h-px after:flex-1 after:bg-[#ece8e2]">{registration ? 'OR SIGN UP WITH' : 'OR CONTINUE WITH'}</div>
        )}
        <GoogleButton hidden={reset} onCredential={(credential, form) => {
          const values = new FormData(form)
          if (registration && !values.has('terms')) {
            setMessage('Accept the terms before signing up with Google.')
            form.querySelector<HTMLInputElement>('[name=terms]')?.focus()
            return
          }
          if (api) void run(() => api.google({ credential, role: registration ? role : undefined,
            terms: values.has('terms'), remember: values.has('remember'), business: String(values.get('business') || '') }))
        }} />
        <p className="flex flex-wrap justify-center gap-x-[5px] pt-0.5 text-center text-[12px] text-muted">
          {!reset && (registration ? (client ? 'Already have a client account?' : 'Already have an account?') : "Don't have a VeriGig account?")}
          <a href={registration || reset ? '#sign-in' : api && !settings.roles ? '/signup' /* closed: the server explains */ : '#sign-up'} className={textLink}>{reset ? 'Back to sign in' : registration ? 'Sign in' : 'Sign up'}</a>
        </p>
        {settings.toast && message && message === settings.message ?
          <Notification error={settings.toast === 'error'}
            title={settings.toast === 'success' ? 'Account created' : message.startsWith('Google sign-in') ? 'Google sign-in failed' : registration ? 'Email already registered' : 'Sign-in failed'}
            message={settings.toast === 'success' ? 'You can now sign in to VeriGig.' : message}
            onClose={() => {
              setMessage('')
              document.querySelector<HTMLInputElement>('#root form input')?.focus()
            }} /> : <Feedback>{message}</Feedback>}
      </form>
    </AuthLayout>
  )
}
