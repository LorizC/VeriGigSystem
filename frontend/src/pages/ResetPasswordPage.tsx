import { settings } from '../lib/server'
import { useState, type FormEvent } from 'react'
import AuthLayout from '../components/AuthLayout'
import { Feedback, Field, Submit, textLink } from '../components/Controls'
import { useStopped } from '../lib/motion'

// The last step of password recovery. The server only serves this screen after the
// six-digit reset code was verified; it posts the new password with the same session.
export default function ResetPasswordPage() {
  const minimum = Number(settings.minimum || 8)
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState(settings.message || '')
  useStopped(() => setPending(false))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    if (values.get('password') !== values.get('confirm')) {
      setMessage('Both passwords must match.')
      return
    }
    setMessage('')
    setPending(true)
    const form = document.createElement('form')
    form.method = 'post'
    form.action = '/reset-password'
    for (const [name, value] of [['password', password], ['confirm', String(values.get('confirm') || '')], ['csrf', settings.csrf || '']]) {
      const field = document.createElement('input')
      field.type = 'hidden'
      field.name = name
      field.value = value
      form.append(field)
    }
    document.body.append(form)
    form.submit()
  }

  return (
    <AuthLayout variant="sign-in" roleTransition={false}>
      <form onSubmit={submit} aria-busy={pending} className="auth-card flex w-full max-w-[444px] flex-col gap-[18px] rounded-3xl border border-[#efece7] bg-white px-5 pt-[34px] pb-8 shadow-[0_12px_36px_#0d0a1a12] sm:px-9">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ecfdf3] px-2.5 py-1 font-semibold-face text-[11px] font-semibold text-[#067647]">✓ Reset code verified</span>
          <h1 tabIndex={-1} className="font-extra-face text-[26px] font-extrabold tracking-[-0.7px]">Choose a new password</h1>
          <p className="text-[13px] leading-[19px] text-muted">
            {settings.email ? <>For <b className="font-semibold-face font-semibold text-ink">{settings.email}</b>. </> : null}
            Signing in with the new password ends your other sessions.
          </p>
        </div>
        <div className="flex flex-col gap-[5px]">
          <Field type="password" label="New password" name="password" icon="lock" autoComplete="new-password" placeholder={minimum + '-50: letter, digit, . ! @ ^ ~'}
            maxLength={50} minLength={minimum} value={password} onChange={event => setPassword(event.target.value)} required />
          <p className="font-medium-face text-[11px] font-medium text-muted">{minimum}-50 characters with a letter, digit and symbol (. ! @ ^ ~)</p>
        </div>
        <Field type="password" label="Repeat new password" name="confirm" icon="lock" autoComplete="new-password" placeholder="Repeat your new password" maxLength={50} match={password} required />
        <Submit pending={pending} waiting="Saving your new password…">Save new password</Submit>
        <p className="flex flex-wrap justify-center gap-x-[5px] pt-0.5 text-center text-[12px] text-muted">
          Changed your mind?<a href="/login" className={textLink}>Back to sign in</a>
        </p>
        <Feedback>{message}</Feedback>
      </form>
    </AuthLayout>
  )
}
