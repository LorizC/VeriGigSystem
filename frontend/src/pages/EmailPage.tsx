import { settings } from '../lib/server'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import OnboardingLayout, { Badge } from '../components/OnboardingLayout'
import { Feedback, Submit, textLink } from '../components/Controls'
import { useStopped } from '../lib/motion'
import type { AccountApi, Role } from '../lib/account'

export default function EmailPage({ email, role, api }: { email: string; role: Role; api?: AccountApi }) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''))
  const [deadline, setDeadline] = useState(() => Date.now() + 42000)
  const [seconds, setSeconds] = useState(42)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState(settings.message || '')
  const [canPreviewCredentials, setCanPreviewCredentials] = useState(false)
  useStopped(() => setPending(false))
  const fields = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [deadline])

  function fill(index: number, raw: string) {
    const clean = raw.replace(/\D/g, '').slice(0, 6)
    if (raw && !clean) return
    const start = clean.length === 6 ? 0 : index
    const next = [...digits]
    if (!clean) next[index] = ''
    else Array.from(clean).forEach((digit, offset) => { if (start + offset < 6) next[start + offset] = digit })
    setDigits(next)
    if (clean) fields.current[Math.min(5, start + clean.length)]?.focus()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = digits.join('')
    if (code.length !== 6) {
      setMessage('Enter all six digits to continue.')
      fields.current[digits.indexOf('')]?.focus()
      return
    }
    if (!api) {
      setMessage('No code was verified. Email verification needs a connected backend.')
      setCanPreviewCredentials(role === 'freelancer')
      return
    }
    setPending(true)
    setMessage('')
    try {
      const { next } = await api.verifyEmail({ email, code })
      window.location.hash = next
    } catch {
      setMessage('The code could not be verified. Check it and try again.')
    } finally { setPending(false) }
  }

  async function resend() {
    if (seconds || pending) return
    if (!api) {
      setMessage('No code was sent. Resending needs a connected backend.')
      return
    }
    setPending(true)
    try {
      await api.resendCode(email)
      setDeadline(Date.now() + 42000)
      setMessage('A new code was sent.')
    } catch {
      setMessage('Could not resend the code. Please try again.')
    } finally { setPending(false) }
  }

  return (
    <OnboardingLayout signup={!settings.purpose || settings.purpose === 'signup'}>
      <main className="flex justify-center px-4 pt-10 pb-16 sm:pt-20 sm:pb-24">
        <form onSubmit={submit} aria-busy={pending} className="auth-card flex w-full max-w-[480px] flex-col items-center gap-5 rounded-[26px] border border-line bg-white px-5 py-8 sm:p-10">
          <div><Badge tone="green">Security Check</Badge></div>
          <h1 tabIndex={-1} className="text-center font-bold-face text-[26px] font-bold">{settings.linking ? 'Link your Google account' : settings.purpose === 'login' ? 'Verify your sign-in' : settings.purpose === 'reset' ? 'Verify your reset code' : 'Verify your email address'}</h1>
          {settings.linking && <p className="text-sm">Your VeriGig account already uses {email}. Confirm the code to allow Google sign-in for this account. Your password will still work.</p>}
          <p className="w-full text-[14px] break-words text-muted">{settings.instructions || (api ? `We sent a 6-digit verification code to ${email}. Enter it below to continue.` : `Preview only. No code was sent to ${email}.`)}</p>
          <div role="group" aria-label="Six-digit verification code" className="grid w-full max-w-[374px] grid-cols-6 gap-[clamp(4px,1.6vw,10px)]">
            {digits.map((digit, index) => {
              const example = api ? '' : ('4829'[index] ?? '')
              const filled = digit || example
              return <input
                key={index}
                ref={node => { fields.current[index] = node }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                aria-label={`Digit ${index + 1}`}
                value={digit}
                placeholder="#" name={`digit${index}`} pattern="[0-9]" maxLength={1} required
                className={`h-[62px] w-full min-w-0 rounded-xl border-[1.5px] text-center font-bold-face text-[22px] font-bold ${filled ? 'border-accent bg-indigo-wash text-accent placeholder:text-accent' : 'border-line bg-paper text-ink placeholder:text-[#8e8e9e]'}`}
                onChange={event => fill(index, event.target.value)}
                onFocus={event => event.currentTarget.select()}
                onPaste={event => { event.preventDefault(); const code = event.clipboardData.getData('text').trim(); if (/^\d{6}$/.test(code)) fill(0, code) }}
                onKeyDown={event => {
                  if ((event.key === 'Backspace' && !digit) || event.key === 'ArrowLeft') fields.current[index - 1]?.focus()
                  if (event.key === 'ArrowRight') fields.current[index + 1]?.focus()
                }}
              />
            })}
          </div>
          <Submit square pending={pending} waiting="Checking your code…">{settings.linking ? 'Link Google and sign in' : settings.purpose === 'reset' ? 'Verify Code & Continue →' : 'Verify Email & Continue →'}</Submit>
          <div className="flex flex-wrap items-center justify-center gap-x-1.5 text-center font-medium-face text-[13px] font-medium text-muted">
            <span>Didn't receive the code?</span>
            <button type="button" onClick={() => void resend()} disabled={seconds > 0 || pending} className="enabled:text-accent enabled:hover:underline">{seconds > 0 ? `Resend in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'Resend code'}</button>
            <span aria-hidden="true">·</span>
            <a className="hover:underline" href={settings.back || (role === 'client' ? '#client-sign-up' : '#sign-up')}>Change email</a>
          </div>
          <Feedback>{message}</Feedback>
          {canPreviewCredentials && <a href="#credentials" className={`${textLink} text-[14px]`}>Preview credential verification →</a>}
        </form>
      </main>
    </OnboardingLayout>
  )
}
