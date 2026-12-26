import { useEffect, useId, useRef, useState } from 'react'

// The terms behind the sign-up checkbox: freelancers see the Terms of Service & Privacy Policy,
// clients the Client Terms & Escrow Policy. Opens with a pop-in and closes with the reverse.
export type TermsKind = 'freelancer' | 'client'
type Section = [heading: string, points: string[]]

const documents: Record<TermsKind, { title: string; intro: string; sections: Section[] }> = {
  freelancer: {
    title: 'Terms of Service & Privacy Policy',
    intro: 'These terms cover how you use VeriGig as a freelancer and how we handle your information.',
    sections: [
      ['Your account', [
        'Give your real name and a working email. You verify the email with a one-time code before the account is active.',
        'Keep your password private. You are responsible for activity on your account.',
        'One account per person. You can switch between freelancer and client views in Settings.',
      ]],
      ['Verified credentials', [
        'Upload only genuine documents that belong to you. A moderator reviews each one before it is verified.',
        'False or altered documents are rejected and can lead to suspension.',
        'A verified credential shows as a public badge. Clients allowed to open your profile can view the verified file.',
      ]],
      ['Skill offerings and proposals', [
        'Describe your services, prices and delivery times honestly.',
        'Keep contact details out of listings and proposals, so bookings and payment stay protected by escrow.',
      ]],
      ['Escrow and payments', [
        'Clients fund each milestone into escrow. It is released to you when the client approves the work.',
        'Disputes are reviewed by a moderator, who decides whether to release or refund the milestone.',
        'Escrow currently uses test credits with no cash value. A service fee set by the platform may apply.',
      ]],
      ['Conduct', [
        'No harassment, spam, fraud or attempts to take payment outside escrow.',
        'Reports are reviewed by moderators, who can suspend accounts that break these terms.',
      ]],
      ['Privacy: what we collect', [
        'Your name, email, contact number, city, profile details, skills, uploaded credentials, messages, and sign-in and activity records.',
      ]],
      ['Privacy: how it is used', [
        'To verify your identity and credentials, match your skills to projects, keep escrow records, and protect accounts.',
        'Your privacy settings decide who sees your profile, city, contact details and work history. We do not sell your data.',
        'You can edit your profile at any time, and request account deletion from Settings.',
      ]],
    ],
  },
  client: {
    title: 'Client Terms & Escrow Policy',
    intro: 'These terms cover how you hire on VeriGig and how escrow protects both you and the freelancer.',
    sections: [
      ['Your account', [
        'Give your real name and a working email. You verify the email with a one-time code before the account is active.',
        'Keep your password private. You are responsible for activity on your account.',
      ]],
      ['Posting projects and booking', [
        'Describe each project honestly, with a clear deliverable and acceptance criteria.',
        'Keep contact details out of listings, so hiring and payment stay protected by escrow.',
        'Review proposals fairly, and rate freelancers honestly once work is complete.',
      ]],
      ['How escrow works', [
        'You fund each milestone into escrow before the freelancer starts it. You can also prefund the first milestone when you post.',
        'Escrowed funds are held until you approve the submitted work. You can ask for a revision first.',
        'If you and the freelancer disagree, either of you can open a dispute. A moderator reviews it and decides whether to release or refund.',
        'A prefunded deposit is refunded if the listing closes or expires without a hire.',
      ]],
      ['Payments', [
        'Escrow currently uses test credits with no cash value.',
        'Linking a MetaMask wallet proves you own the address. No real funds or gas are used.',
      ]],
      ['Conduct and privacy', [
        'No harassment, spam, fraud or requests to pay outside escrow. Moderators can suspend accounts that break these terms.',
        'We keep your profile, projects, messages and escrow records to run the service and protect accounts. We do not sell your data.',
        'Your privacy settings decide what freelancers see, and you can request account deletion from Settings.',
      ]],
    ],
  },
}

export default function TermsDialog({ kind, onClose }: { kind: TermsKind; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [closing, setClosing] = useState(false)
  const doc = documents[kind]
  useEffect(() => { dialog.current?.showModal() }, [])
  // Play the closing animation, then close for real.
  function close() {
    if (closing) return
    setClosing(true)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => dialog.current?.close(), reduced ? 0 : 180)
  }
  return (
    <dialog ref={dialog} aria-labelledby={id} onClose={onClose}
      onCancel={event => { event.preventDefault(); close() }}
      onClick={event => { if (event.target === event.currentTarget) close() }}
      className={`terms-card m-auto max-h-[min(86dvh,680px)] w-[min(92%,560px)] overflow-hidden rounded-[26px] border border-line bg-white p-0 text-ink shadow-[0_18px_48px_#0d0a1a24] ${closing ? 'is-closing' : ''}`}>
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 pt-6 pb-4 sm:px-8">
          <div>
            <p className="font-semibold-face text-[11px] font-semibold tracking-[0.8px] text-accent">VERIGIG {kind === 'client' ? 'FOR CLIENTS' : 'FOR FREELANCERS'}</p>
            <h2 id={id} className="mt-1 font-extra-face text-[22px] leading-tight font-extrabold tracking-[-0.6px]">{doc.title}</h2>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-[20px] leading-none hover:bg-paper">×</button>
        </header>
        <div className="terms-body overflow-y-auto px-6 py-5 text-[13px] leading-[20px] text-[#4a4a58] sm:px-8">
          <p>{doc.intro}</p>
          {doc.sections.map(([heading, points]) => <section key={heading} className="mt-4">
            <h3 className="font-bold-face text-[14px] font-bold text-ink">{heading}</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 marker:text-accent">{points.map(point => <li key={point}>{point}</li>)}</ul>
          </section>)}
        </div>
        <footer className="border-t border-line px-6 py-4 sm:px-8">
          <button type="button" onClick={close} className="min-h-11 w-full rounded-full bg-accent px-4 font-semibold-face text-sm font-semibold text-white hover:bg-[#4138d1]">Close</button>
        </footer>
      </div>
    </dialog>
  )
}
