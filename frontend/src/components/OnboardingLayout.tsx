import type { ReactNode } from 'react'

const tones = {
  indigo: 'bg-indigo-wash text-accent',
  green: 'bg-[#ecfdf5] text-[#047857]',
  amber: 'bg-[#fffbeb] text-[#d97706]',
  red: 'bg-[#fef2f2] text-[#b91c1c]',
}

export function Badge({ children, tone = 'indigo' }: { children: ReactNode; tone?: keyof typeof tones }) {
  return <span className={`inline-block self-start rounded-full px-2.5 py-1 font-semibold-face text-[11px] font-semibold ${tones[tone]}`}>{children}</span>
}

// The signed-in freelancer workspace menu, matching the dashboard header.
const workspaceLinks = [
  ['/dashboard', 'Dashboard'], ['/dashboard/board', 'Find Projects'], ['/dashboard/skills', 'My Skills'],
  ['/dashboard/contracts', 'Escrow'], ['/dashboard/earnings', 'Analytics'],
]

export default function OnboardingLayout({ credentials, signup = true, nav, children }: { credentials?: boolean; signup?: boolean; nav?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-dvh animate-dissolve bg-paper">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-line bg-white px-4 py-[14px] sm:px-[clamp(24px,5.55vw,80px)] md:py-[18px]">
        <a href={document.body.dataset.csrf ? credentials ? "/dashboard" : "/login" : "#sign-in"} className="flex items-center gap-2.5 rounded-[10px] font-bold-face text-[20px] font-bold">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-[10px] bg-accent font-extra-face text-[18px] font-extrabold text-white">V</span>
          VeriGig
        </a>
        {nav && (
          <nav aria-label="Main navigation" className="flex max-w-full gap-1 overflow-x-auto whitespace-nowrap max-md:order-last max-md:w-full md:mx-auto">
            {workspaceLinks.map(([href, label]) => (
              <a key={href} href={href}
                className="rounded-full px-3 py-1.5 font-medium-face text-[13px] font-medium text-muted hover:bg-indigo-wash hover:text-accent aria-[current=page]:bg-indigo-wash aria-[current=page]:font-semibold aria-[current=page]:text-accent">{label}</a>
            ))}
          </nav>
        )}
        {!nav && (credentials || signup) && <div><Badge tone={credentials ? 'amber' : 'indigo'}>{credentials ? <>Step 2 of 3<span className="max-sm:hidden"> · Credential Verification Required</span></> : <>Step 1 of 3<span className="max-sm:hidden"> · Email Verification</span></>}</Badge></div>}
      </header>
      {children}
    </div>
  )
}
