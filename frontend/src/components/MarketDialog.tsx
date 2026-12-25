import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { money, type Offer } from '../data/offers'

// The Skill Offerings page's Book with Escrow dialog (from the Figma design). It collects the
// project details, then hands them to the freelancer's booking card in the dashboard. Signed-out
// visitors sign in first and come back to that card.

// The same characters public/listing-rules.js allows in listings; anything else is dropped as typed.
const blocked = /[^\p{L}\p{M}0-9\s.!@^~,'’&/]/gu
const plain = (value: string) => value.replace(blocked, '')
const field = 'w-full rounded-xl border border-[#cbc8d3] bg-white px-3 py-2.5 text-sm font-normal'
const button = 'min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-[#292933] disabled:opacity-60'

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element?.showModal()
    return () => {
      element?.close()
      if (trigger instanceof HTMLElement) trigger.focus()
    }
  }, [])
  return <dialog ref={dialog} aria-labelledby="market-dialog-title" onClose={event => { if (!event.currentTarget.open) onClose() }}
    onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}
    className="m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-lg overflow-y-auto rounded-[22px] border border-[#efece7] bg-white text-ink shadow-xl backdrop:bg-ink/45">
    <div className="space-y-4 p-5 sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <h2 id="market-dialog-title" className="font-extra text-xl font-extrabold">{title}</h2>
        <button autoFocus type="button" onClick={() => dialog.current?.close()} className="min-h-11 rounded-full px-3 text-sm font-semibold hover:bg-[#f4f2ee]">Close</button>
      </div>
      {children}
    </div>
  </dialog>
}

function Counted({ label, name, value, onChange, max, min, rows, required, placeholder }: {
  label: string; name: string; value: string; onChange: (value: string) => void; max: number; min?: number; rows?: number; required?: boolean; placeholder?: string
}) {
  const props = { name, value, required, minLength: min, maxLength: max, placeholder, className: field,
    onChange: (event: { target: { value: string } }) => onChange(plain(event.target.value)) }
  return <label className="grid gap-1.5">{label}
    {rows ? <textarea rows={rows} {...props} /> : <input {...props} />}
    <span className="justify-self-end text-xs text-muted">{value.length} / {max}</span>
  </label>
}

export function BookDialog({ offer, currency, onClose }: { offer: Offer; currency?: string; onClose: () => void }) {
  const [details, setDetails] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    const query = new URLSearchParams({ role: 'freelancer', id: offer.owner, book: offer.id, ...(details.trim() && { details: details.trim() }) })
    window.location.href = '/dashboard/member?' + query
  }
  return <Dialog title="Book with Escrow" onClose={onClose}>
    <div className="rounded-2xl bg-[#f4f2ee] p-4 text-sm">
      <p className="font-boldface font-bold">{offer.title}</p>
      <p className="mt-1 text-muted">{offer.name} · {offer.delivery} · from {money(offer.price, currency)}</p>
      <p className="mt-2 text-xs text-[#047857]">✓ {offer.credential} · {offer.milestones} escrow {offer.milestones === 1 ? 'milestone' : 'milestones'}</p>
    </div>
    <form onSubmit={submit} className="space-y-4 text-sm">
      <Counted label="Project details (optional)" name="details" rows={3} max={1000} value={details} onChange={setDetails}
        placeholder="What you need, by when, and anything the freelancer should know." />
      <p className="text-xs leading-5 text-muted">Next you&rsquo;ll sign in as a client and confirm the budget, start date and files on {offer.name}&rsquo;s booking card. Nothing is charged until they accept.</p>
      <button type="submit" className={button}>Continue to booking &rarr;</button>
    </form>
  </Dialog>
}
