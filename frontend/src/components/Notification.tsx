import { useEffect, useId, useRef, useState } from 'react'
import { Badge } from './OnboardingLayout'

export default function Notification({ title, message, error = false, onClose, action = 'Continue' }: {
  title: string; message: string; error?: boolean; onClose: () => void; action?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [remaining, setRemaining] = useState(3)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    const unlockAt = Date.now() + 3000
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((unlockAt - Date.now()) / 1000))
      setRemaining(seconds)
      if (!seconds) window.clearInterval(timer)
    }, 250)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <dialog ref={dialog} aria-labelledby={id} aria-describedby={id + '-message'} onClose={onClose}
      onCancel={event => { if (remaining) event.preventDefault() }}
      className="m-auto w-[min(92%,392px)] animate-dissolve rounded-[26px] border border-line bg-white px-6 py-8 text-center text-ink shadow-[0_12px_36px_#0d0a1a12] backdrop:bg-[#120f1d]/55 sm:px-9">
      <Badge tone={error ? 'amber' : 'green'}>{error ? 'Action required' : 'Success'}</Badge>
      <h2 id={id} className="mt-4 font-extra-face text-[23px] font-extrabold tracking-[-0.7px]">{title}</h2>
      <p id={id + '-message'} role={error ? 'alert' : 'status'} className="mt-2 text-[14px] leading-[21px] text-muted">{message}</p>
      <button type="button" disabled={remaining > 0} className="mt-6 min-h-11 w-full rounded-full bg-accent px-4 font-semibold-face text-sm font-semibold text-white enabled:hover:bg-[#4138d1] disabled:cursor-wait disabled:opacity-60"
        onClick={() => dialog.current?.close()}>{action}{remaining > 0 && ` (${remaining}s)`}</button>
    </dialog>
  )
}
